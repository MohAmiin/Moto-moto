-- Receiver name and phone (optional) on a request.
--
-- Who can read it: the customer who made the request, the assigned rider only while the job is open
-- (accepted or picked up: hidden again after delivery or cancellation), and admins. Kept in its own
-- table with no table access at all; only the functions below read or write it.
-- Audit: adding, changing or removing it is recorded (who and when; the values themselves stay out of
-- the append-only trail). "Call receiver" taps are counted like other call taps.
-- Deleting the customer's account removes it, unless the request is held as evidence (flagged or kept),
-- like the customer's own name and number; the daily cleanup removes it once that hold ends.

create table if not exists public.request_receivers (
  request_id uuid primary key references public.moto_requests (id) on delete cascade,
  name text check (name is null or char_length(name) between 1 and 60),
  -- Stored as 252 + the 9-digit local number, the same form as account phones.
  phone text check (phone is null or phone ~ '^252[1-9][0-9]{8}$'),
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (name is not null or phone is not null)
);
alter table public.request_receivers enable row level security;
-- No policies: nobody reads or writes the table directly.
revoke all on table public.request_receivers from public, anon, authenticated;

-- The customer sets (or clears, with both empty) the receiver on their own open request.
create or replace function public.set_request_receiver(p_request_id uuid, p_name text, p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r moto_requests;
  v_name text := left(nullif(btrim(p_name), ''), 60);
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '');
  v_had boolean;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  select * into r from moto_requests where id = p_request_id and customer_id = v_uid for update;
  if not found then raise exception 'request not found'; end if;
  if r.status not in ('searching', 'accepted', 'picked_up') then raise exception 'request is closed'; end if;
  -- Accept the local 9 digits or 252 + 9 digits.
  if v_phone is not null and v_phone !~ '^252' then v_phone := '252' || v_phone; end if;
  if v_phone is not null and v_phone !~ '^252[1-9][0-9]{8}$' then raise exception 'receiver phone is invalid'; end if;

  v_had := exists (select 1 from request_receivers where request_id = r.id);
  if v_name is null and v_phone is null then
    if v_had then
      delete from request_receivers where request_id = r.id;
      perform log_request_event(r.id, 'receiver_removed', 'customer', v_uid, r.rider_id);
    end if;
    return;
  end if;

  insert into request_receivers (request_id, name, phone, added_by)
  values (r.id, v_name, v_phone, v_uid)
  on conflict (request_id) do update set name = excluded.name, phone = excluded.phone, updated_at = now();
  perform log_request_event(r.id, case when v_had then 'receiver_changed' else 'receiver_added' end, 'customer', v_uid, r.rider_id,
                            jsonb_build_object('has_name', v_name is not null, 'has_phone', v_phone is not null));
end;
$$;

-- The receiver, for whoever may see it (nothing for anyone else).
create or replace function public.request_receiver(p_request_id uuid)
returns table (name text, phone text, added_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); r moto_requests;
begin
  if v_uid is null then return; end if;
  select * into r from moto_requests where id = p_request_id;
  if not found then return; end if;
  if not (is_admin()
          or r.customer_id = v_uid
          or (r.rider_id = v_uid and r.status in ('accepted', 'picked_up'))) then
    return;
  end if;
  return query select x.name, x.phone, x.added_at, x.updated_at from request_receivers x where x.request_id = r.id;
end;
$$;

-- "Call receiver" taps: counted with the rider's other call taps, and recorded in the audit trail.
alter table public.customer_calls add column if not exists target text not null default 'customer'
  check (target in ('customer', 'receiver'));

drop function if exists public.log_customer_call(uuid);
create or replace function public.log_customer_call(p_request_id uuid, p_target text default 'customer')
returns void language plpgsql security definer set search_path = public as $$
declare r moto_requests;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_target not in ('customer', 'receiver') then raise exception 'unknown call target'; end if;
  select * into r from moto_requests where id = p_request_id and rider_id = auth.uid();
  if not found then raise exception 'request not found'; end if;
  if p_target = 'receiver' and (r.status not in ('accepted', 'picked_up')
                                or not exists (select 1 from request_receivers x where x.request_id = r.id and x.phone is not null)) then
    raise exception 'no receiver to call';
  end if;
  insert into customer_calls (rider_id, customer_id, request_id, target) values (r.rider_id, r.customer_id, r.id, p_target);
end;
$$;

create or replace function public.audit_customer_call()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.request_id is not null then
    perform log_request_event(new.request_id, case when new.target = 'receiver' then 'call_receiver' else 'call_customer' end,
                              'rider', new.rider_id, new.rider_id);
  end if;
  return null;
end;
$$;

-- Account deletion: the receiver goes with the customer's other personal data, unless evidence is held.
create or replace function public.drop_receivers_of_deleted_customer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from request_receivers x using moto_requests r
  where x.request_id = r.id and r.customer_id = old.id and not evidence_held(r);
  return old;
end;
$$;
drop trigger if exists profiles_drop_receivers on public.profiles;
create trigger profiles_drop_receivers before delete on public.profiles
  for each row execute function public.drop_receivers_of_deleted_customer();

-- Daily cleanup: also removes receivers kept as evidence once the customer's account is gone and the
-- hold has ended.
create or replace function public.purge_job_points()
returns int language plpgsql security definer set search_path = public as $$
declare v_days int; v_count int;
begin
  select point_retention_days into v_days from request_settings;
  delete from job_points p using moto_requests r
  where p.request_id = r.id
    and not evidence_held(r)
    and greatest(p.at, r.dispute_resolved_at, r.evidence_released_at) < now() - make_interval(days => v_days);
  get diagnostics v_count = row_count;
  delete from request_receivers x using moto_requests r
  where x.request_id = r.id and r.customer_id is null and not evidence_held(r)
    and coalesce(greatest(r.dispute_resolved_at, r.evidence_released_at), x.updated_at) < now() - make_interval(days => v_days);
  return v_count;
end;
$$;

-- The audit letter's data: adds the receiver and the "Call receiver" count.
create or replace function public.admin_audit_bundle(p_request_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r moto_requests; v jsonb;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  select * into r from moto_requests where id = p_request_id;
  if not found then raise exception 'request not found'; end if;
  select jsonb_build_object(
    'id', r.id, 'number', r.number, 'status', r.status, 'created_at', r.created_at,
    'accepted_at', r.accepted_at, 'picked_up_at', r.picked_up_at, 'delivered_at', r.delivered_at,
    'cancelled_at', r.cancelled_at, 'expired_at', r.expired_at,
    'picked_up_by', r.picked_up_by, 'delivered_by', r.delivered_by,
    'pickup', jsonb_build_object('label', r.pickup_label, 'lat', r.pickup_lat, 'lng', r.pickup_lng),
    'dropoff', case when r.dropoff_lat is null then null else jsonb_build_object('label', r.dropoff_label, 'lat', r.dropoff_lat, 'lng', r.dropoff_lng) end,
    'note', r.note,
    'customer', jsonb_build_object('name', coalesce(c.full_name, r.customer_name_kept), 'phone', coalesce(c.phone, r.customer_phone_kept),
                                   'deleted', r.customer_id is null),
    'rider', case when r.rider_id is null and r.rider_name_kept is null and r.accepted_at is null then null else
             jsonb_build_object('name', coalesce(rp.full_name, r.rider_name_kept), 'phone', coalesce(rp.phone, r.rider_phone_kept),
                                'number', a.rider_number, 'plate', a.plate, 'deleted', r.rider_id is null) end,
    'receiver', (select jsonb_build_object('name', x.name, 'phone', x.phone, 'added_at', x.added_at, 'updated_at', x.updated_at)
                 from request_receivers x where x.request_id = r.id),
    'distance_km', r.distance_km, 'distance_source', r.distance_source,
    'customer_confirmed_at', r.customer_confirmed_at, 'customer_disputed_at', r.customer_disputed_at,
    'dispute_resolved_at', r.dispute_resolved_at,
    'evidence_kept_at', r.evidence_kept_at, 'evidence_released_at', r.evidence_released_at,
    'calls_from_rider', (select count(*) from request_events e where e.request_id = r.id and e.event = 'call_customer'),
    'calls_to_receiver', (select count(*) from request_events e where e.request_id = r.id and e.event = 'call_receiver'),
    'calls_from_customer', (select count(*) from request_events e where e.request_id = r.id and e.event = 'call_rider'),
    'stars', (select stars from rider_ratings where request_id = r.id limit 1),
    'timeline', coalesce((select jsonb_agg(jsonb_build_object('event', t.event, 'actor_kind', t.actor_kind, 'actor_name', t.actor_name,
                                   'at', t.at, 'rider_name', t.rider_name, 'rider_lat', t.rider_lat, 'rider_lng', t.rider_lng,
                                   'rider_pos_at', t.rider_pos_at, 'details', t.details) order by t.at, t.id)
                          from admin_request_timeline(r.id) t), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(jsonb_build_array(p.lat, p.lng) order by p.at)
                        from job_points p where p.request_id = r.id), '[]'::jsonb),
    'point_retention_days', (select point_retention_days from request_settings)
  ) into v
  from (select 1) one
  left join profiles c on c.id = r.customer_id
  left join profiles rp on rp.id = r.rider_id
  left join rider_applications a on a.user_id = r.rider_id;
  return v;
end;
$$;

revoke execute on function
  public.set_request_receiver(uuid, text, text),
  public.request_receiver(uuid),
  public.log_customer_call(uuid, text),
  public.drop_receivers_of_deleted_customer()
from public, anon, authenticated;
grant execute on function
  public.set_request_receiver(uuid, text, text),
  public.request_receiver(uuid),
  public.log_customer_call(uuid, text)
to authenticated;
