-- Contacts at both ends of a request: a pickup contact (e.g. the shop) and a drop-off contact (the
-- receiver). Both optional, both with the same rules as the receiver had (20261020000000_receiver.sql):
-- read only by the customer, the assigned rider while the job is open, and admins; no table access;
-- adding/changing/removing is audited (who and when, not the values); "Call" taps counted; removed with
-- the customer's data on account deletion unless the request is held as evidence.
--
-- request_receivers becomes request_contacts (kind 'dropoff'); set_request_receiver() and
-- request_receiver() stay as thin wrappers so the app version already on phones keeps working.

create table if not exists public.request_contacts (
  request_id uuid not null references public.moto_requests (id) on delete cascade,
  kind text not null check (kind in ('pickup', 'dropoff')),
  name text check (name is null or char_length(name) between 1 and 60),
  phone text check (phone is null or phone ~ '^252[1-9][0-9]{8}$'),
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (request_id, kind),
  check (name is not null or phone is not null)
);
alter table public.request_contacts enable row level security;
-- No policies: nobody reads or writes the table directly.
revoke all on table public.request_contacts from public, anon, authenticated;

insert into public.request_contacts (request_id, kind, name, phone, added_by, added_at, updated_at)
select request_id, 'dropoff', name, phone, added_by, added_at, updated_at from public.request_receivers
on conflict (request_id, kind) do nothing;

-- The customer sets (or clears, with both empty) one contact on their own open request.
create or replace function public.set_request_contact(p_request_id uuid, p_kind text, p_name text, p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r moto_requests;
  v_name text := left(nullif(btrim(p_name), ''), 60);
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '');
  v_had boolean;
  v_event text := case when p_kind = 'pickup' then 'pickup_contact' else 'receiver' end;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_kind not in ('pickup', 'dropoff') then raise exception 'unknown contact'; end if;
  select * into r from moto_requests where id = p_request_id and customer_id = v_uid for update;
  if not found then raise exception 'request not found'; end if;
  if r.status not in ('searching', 'accepted', 'picked_up') then raise exception 'request is closed'; end if;
  -- Accept the local 9 digits (with or without a leading 0) or 252 + 9 digits.
  if v_phone ~ '^0[1-9][0-9]{8}$' then v_phone := substr(v_phone, 2); end if;
  if v_phone is not null and v_phone !~ '^252' then v_phone := '252' || v_phone; end if;
  if v_phone is not null and v_phone !~ '^252[1-9][0-9]{8}$' then raise exception 'contact phone is invalid'; end if;

  v_had := exists (select 1 from request_contacts where request_id = r.id and kind = p_kind);
  if v_name is null and v_phone is null then
    if v_had then
      delete from request_contacts where request_id = r.id and kind = p_kind;
      perform log_request_event(r.id, v_event || '_removed', 'customer', v_uid, r.rider_id);
    end if;
    return;
  end if;

  insert into request_contacts (request_id, kind, name, phone, added_by)
  values (r.id, p_kind, v_name, v_phone, v_uid)
  on conflict (request_id, kind) do update set name = excluded.name, phone = excluded.phone, updated_at = now();
  perform log_request_event(r.id, v_event || case when v_had then '_changed' else '_added' end, 'customer', v_uid, r.rider_id,
                            jsonb_build_object('has_name', v_name is not null, 'has_phone', v_phone is not null));
end;
$$;

-- Both contacts, for whoever may see them (nothing for anyone else).
create or replace function public.request_contacts(p_request_id uuid)
returns table (kind text, name text, phone text, added_at timestamptz, updated_at timestamptz)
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
  return query select c.kind, c.name, c.phone, c.added_at, c.updated_at from request_contacts c
               where c.request_id = r.id order by c.kind desc;
end;
$$;

-- Compatibility with the app already on phones: the receiver is the drop-off contact.
create or replace function public.set_request_receiver(p_request_id uuid, p_name text, p_phone text)
returns void language sql security definer set search_path = public as $$
  select set_request_contact(p_request_id, 'dropoff', p_name, p_phone);
$$;

create or replace function public.request_receiver(p_request_id uuid)
returns table (name text, phone text, added_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.name, c.phone, c.added_at, c.updated_at from request_contacts(p_request_id) c where c.kind = 'dropoff';
$$;

-- "Call pickup contact" taps, alongside customer and receiver taps.
alter table public.customer_calls drop constraint if exists customer_calls_target_check;
alter table public.customer_calls add constraint customer_calls_target_check check (target in ('customer', 'receiver', 'pickup'));

create or replace function public.log_customer_call(p_request_id uuid, p_target text default 'customer')
returns void language plpgsql security definer set search_path = public as $$
declare r moto_requests;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_target not in ('customer', 'receiver', 'pickup') then raise exception 'unknown call target'; end if;
  select * into r from moto_requests where id = p_request_id and rider_id = auth.uid();
  if not found then raise exception 'request not found'; end if;
  if p_target <> 'customer' and (r.status not in ('accepted', 'picked_up')
     or not exists (select 1 from request_contacts c where c.request_id = r.id and c.phone is not null
                    and c.kind = case when p_target = 'pickup' then 'pickup' else 'dropoff' end)) then
    raise exception 'no contact to call';
  end if;
  insert into customer_calls (rider_id, customer_id, request_id, target) values (r.rider_id, r.customer_id, r.id, p_target);
end;
$$;

create or replace function public.audit_customer_call()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.request_id is not null then
    perform log_request_event(new.request_id,
      case new.target when 'receiver' then 'call_receiver' when 'pickup' then 'call_pickup_contact' else 'call_customer' end,
      'rider', new.rider_id, new.rider_id);
  end if;
  return null;
end;
$$;

-- Account deletion and the daily cleanup now cover both contacts.
create or replace function public.drop_receivers_of_deleted_customer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from request_contacts c using moto_requests r
  where c.request_id = r.id and r.customer_id = old.id and not evidence_held(r);
  return old;
end;
$$;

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
  delete from request_contacts c using moto_requests r
  where c.request_id = r.id and r.customer_id is null and not evidence_held(r)
    and coalesce(greatest(r.dispute_resolved_at, r.evidence_released_at), c.updated_at) < now() - make_interval(days => v_days);
  return v_count;
end;
$$;

-- The audit letter's data: both contacts and the pickup-contact call count.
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
                 from request_contacts x where x.request_id = r.id and x.kind = 'dropoff'),
    'pickup_contact', (select jsonb_build_object('name', x.name, 'phone', x.phone, 'added_at', x.added_at, 'updated_at', x.updated_at)
                       from request_contacts x where x.request_id = r.id and x.kind = 'pickup'),
    'distance_km', r.distance_km, 'distance_source', r.distance_source,
    'customer_confirmed_at', r.customer_confirmed_at, 'customer_disputed_at', r.customer_disputed_at,
    'dispute_resolved_at', r.dispute_resolved_at,
    'evidence_kept_at', r.evidence_kept_at, 'evidence_released_at', r.evidence_released_at,
    'calls_from_rider', (select count(*) from request_events e where e.request_id = r.id and e.event = 'call_customer'),
    'calls_to_receiver', (select count(*) from request_events e where e.request_id = r.id and e.event = 'call_receiver'),
    'calls_to_pickup_contact', (select count(*) from request_events e where e.request_id = r.id and e.event = 'call_pickup_contact'),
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

drop table if exists public.request_receivers;

revoke execute on function
  public.set_request_contact(uuid, text, text, text),
  public.request_contacts(uuid),
  public.set_request_receiver(uuid, text, text),
  public.request_receiver(uuid)
from public, anon, authenticated;
grant execute on function
  public.set_request_contact(uuid, text, text, text),
  public.request_contacts(uuid),
  public.set_request_receiver(uuid, text, text),
  public.request_receiver(uuid)
to authenticated;
