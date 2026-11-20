-- Admin account controls: disable / enable any rider or customer, an emergency disable for a rider on a
-- job, and delete. Plus the support number shown on the "Your account is disabled" screen.
--
-- Disable: the person can still sign in but sees "Your account is disabled" and can do nothing else.
--   Riders go offline, can't go online, get no offers and are hidden from customers; customers can't send
--   requests or log calls. Enforced here in the database, so an old app can't get around it. Refused
--   while the person has an open job or request (emergency disable below for riders).
-- Emergency disable (riders): disables the rider, cancels the open job, flags it for review, keeps the
--   evidence, and tells the customer by push that Jareeye cancelled it and they can request again.
-- Delete: as "Delete my account" (requests stay without the name and number), refused while a request
--   they're part of is flagged and not resolved, or while they have an open job or request.
-- All: admins only, never on another admin or yourself, a reason for disabling, the phone number typed
--   to confirm emergency disable and delete, and one append-only admin_events entry per action.

-- ---------------------------------------------------------------------------------------------------
-- Disabled accounts
-- ---------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists disabled_at timestamptz;

-- Only the admin functions below may change it (people can update their own profile otherwise).
create or replace function public.guard_disabled_at()
returns trigger language plpgsql as $$
begin
  if new.disabled_at is distinct from old.disabled_at
     and coalesce(current_setting('jareeye.account_control', true), '') <> 'on' then
    raise exception 'not allowed';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_disabled on public.profiles;
create trigger profiles_guard_disabled before update of disabled_at on public.profiles
  for each row execute function public.guard_disabled_at();

create or replace function public.account_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select disabled_at is null from profiles where id = p_user_id), true);
$$;

-- The rider gate used by nearby_riders(), request_candidates() and going online: now also "not disabled".
create or replace function public.membership_ok(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select account_active(p_user_id)
     and (not coalesce((select required from membership_settings), false)
          or exists (select 1 from rider_memberships m where m.user_id = p_user_id and m.expires_at > now()));
$$;

create or replace function public.guard_rider_membership()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_online and not coalesce(old.is_online, false) and new.role = 'rider' then
    if new.disabled_at is not null then raise exception 'account disabled'; end if;
    if not membership_ok(new.id) then raise exception 'membership required'; end if;
  end if;
  return new;
end;
$$;

-- Customers: no new requests, no call taps; riders: can't take a job.
create or replace function public.guard_disabled_requests()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and not account_active(new.customer_id) then raise exception 'account disabled'; end if;
  if tg_op = 'UPDATE' and new.rider_id is not null and new.rider_id is distinct from old.rider_id
     and not account_active(new.rider_id) then
    raise exception 'account disabled';
  end if;
  return new;
end;
$$;
drop trigger if exists moto_requests_guard_disabled on public.moto_requests;
create trigger moto_requests_guard_disabled before insert or update of rider_id on public.moto_requests
  for each row execute function public.guard_disabled_requests();

create or replace function public.guard_disabled_calls()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not account_active(new.caller_id) then raise exception 'account disabled'; end if;
  return new;
end;
$$;
drop trigger if exists calls_guard_disabled on public.calls;
create trigger calls_guard_disabled before insert on public.calls
  for each row execute function public.guard_disabled_calls();

-- ---------------------------------------------------------------------------------------------------
-- Support number (shown on the disabled screen, with a WhatsApp button)
-- ---------------------------------------------------------------------------------------------------
create table if not exists public.support_settings (
  id boolean primary key default true check (id),
  phone text not null default '252659740002' check (phone ~ '^252[1-9][0-9]{8}$'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.support_settings (id) values (true) on conflict (id) do nothing;
alter table public.support_settings enable row level security;
revoke all on table public.support_settings from public, anon, authenticated;

create or replace function public.support_phone()
returns text language sql stable security definer set search_path = public as $$
  select phone from support_settings where id;
$$;

create or replace function public.admin_set_support_phone(p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'); v_old text;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if v ~ '^0[1-9][0-9]{8}$' then v := substr(v, 2); end if;
  if v !~ '^252' then v := '252' || v; end if;
  if v !~ '^252[1-9][0-9]{8}$' then raise exception 'phone is invalid'; end if;
  select phone into v_old from support_settings where id;
  if v_old = v then return; end if;
  update support_settings set phone = v, updated_at = now(), updated_by = auth.uid() where id;
  insert into admin_events (event, actor_kind, admin_id, details)
  values ('setting_changed', 'admin', auth.uid(), jsonb_build_object('setting', 'support_phone', 'from', v_old, 'to', v));
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Review flag raised by Jareeye (separate from the customer's "didn't arrive")
-- ---------------------------------------------------------------------------------------------------
alter table public.moto_requests add column if not exists review_flagged_at timestamptz;
alter table public.moto_requests add column if not exists review_reason text check (char_length(review_reason) <= 300);

-- "Mark resolved" clears either kind of flag.
create or replace function public.admin_resolve_dispute(p_request_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  update moto_requests set dispute_resolved_at = now(), dispute_resolved_by = auth.uid()
  where id = p_request_id and (customer_disputed_at is not null or review_flagged_at is not null) and dispute_resolved_at is null;
end;
$$;

-- An unresolved flag of either kind blocks deleting an account that's part of the request.
create or replace function public.has_open_flag(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from moto_requests where (customer_id = p_user_id or rider_id = p_user_id)
                 and (customer_disputed_at is not null or review_flagged_at is not null) and dispute_resolved_at is null);
$$;

-- delete_my_account as in 20261014000000_smart_jobs.sql, with the review flag counted too.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if is_admin() then raise exception 'admins cannot delete their own account in the app'; end if;
  if has_open_flag(v_uid) then raise exception 'a flagged request is open'; end if;
  perform remove_account(v_uid);
end;
$$;

-- What deleting an account removes (shared by "Delete my account" and the admin's Delete).
create or replace function public.remove_account(p_user_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_phone text := account_phone(p_user_id);
begin
  -- Links that would otherwise block the delete (orders are from the earlier marketplace version).
  update rider_applications set reviewed_by = null where reviewed_by = p_user_id;
  update pin_resets set reviewed_by = null where reviewed_by = p_user_id;
  update orders set rider_id = null where rider_id = p_user_id;
  delete from orders where customer_id = p_user_id;
  update moto_requests set cancelled_by = null where cancelled_by = p_user_id;
  if v_phone is not null then delete from pin_login_guard where phone = v_phone; end if;
  -- Cascades to profiles, rider_applications, calls, pin_credentials and reset requests. Requests stay,
  -- unlinked (names and numbers kept only where evidence is held: see keep_party_details).
  delete from auth.users where id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Admin actions
-- ---------------------------------------------------------------------------------------------------
-- The account an admin may act on: exists, not an admin, not yourself.
create or replace function public.controllable_account(p_user_id uuid)
returns profiles language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  select * into p from profiles where id = p_user_id for update;
  if not found then raise exception 'account not found'; end if;
  if p.id = auth.uid() then raise exception 'not on your own account'; end if;
  if p.role = 'admin' then raise exception 'not on an admin account'; end if;
  return p;
end;
$$;

-- The phone number typed to confirm must be the account's (any of 63…, 063…, 25263…, +252 63…).
create or replace function public.phone_matches(p_user_id uuid, p_typed text)
returns boolean language sql stable security definer set search_path = public as $$
  select right(regexp_replace(coalesce(p_typed, ''), '[^0-9]', '', 'g'), 9) <> ''
     and right(regexp_replace(coalesce(p_typed, ''), '[^0-9]', '', 'g'), 9)
       = right(regexp_replace(coalesce((select phone from profiles where id = p_user_id), account_phone(p_user_id), ''), '[^0-9]', '', 'g'), 9);
$$;

-- Turns the account off (the shared part of disable and emergency disable).
create or replace function public.apply_disable(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('jareeye.account_control', 'on', true);
  update profiles set disabled_at = now(), is_online = false, busy_until = null where id = p_user_id;
  perform set_config('jareeye.account_control', '', true);
  -- Offers still waiting for this rider are withdrawn.
  update request_offers set closed_at = now(), outcome = 'cancelled'
  where rider_id = p_user_id and closed_at is null and skipped_at is null;
end;
$$;

create or replace function public.admin_set_account_disabled(p_user_id uuid, p_disabled boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p profiles := controllable_account(p_user_id); v_reason text := left(nullif(btrim(p_reason), ''), 300);
begin
  if p_disabled then
    if v_reason is null or char_length(v_reason) < 3 then raise exception 'a reason is required'; end if;
    if p.disabled_at is not null then return; end if;
    if exists (select 1 from moto_requests where rider_id = p.id and status in ('accepted', 'picked_up')) then
      raise exception 'rider has an open job';
    end if;
    if exists (select 1 from moto_requests where customer_id = p.id and status in ('searching', 'accepted', 'picked_up')) then
      raise exception 'customer has an open request';
    end if;
    perform apply_disable(p.id);
    insert into admin_events (event, actor_kind, admin_id, subject_id, details)
    values ('account_disabled', 'admin', auth.uid(), p.id, jsonb_build_object('role', p.role, 'reason', v_reason));
  else
    if p.disabled_at is null then return; end if;
    perform set_config('jareeye.account_control', 'on', true);
    update profiles set disabled_at = null where id = p.id;
    perform set_config('jareeye.account_control', '', true);
    insert into admin_events (event, actor_kind, admin_id, subject_id, details)
    values ('account_enabled', 'admin', auth.uid(), p.id, jsonb_build_object('role', p.role, 'reason', v_reason));
  end if;
end;
$$;

-- Emergency disable: for a rider who must be stopped now, even mid-job.
create or replace function public.admin_emergency_disable_rider(p_user_id uuid, p_reason text, p_phone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p profiles := controllable_account(p_user_id);
  v_reason text := left(nullif(btrim(p_reason), ''), 300);
  r moto_requests;
begin
  if p.role <> 'rider' then raise exception 'riders only'; end if;
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'a reason is required'; end if;
  if not phone_matches(p.id, p_phone) then raise exception 'phone number does not match'; end if;

  select * into r from moto_requests where rider_id = p.id and status in ('accepted', 'picked_up') for update;
  if found then
    -- Cancelled by Jareeye (the audit trail records the admin), flagged for review, evidence kept.
    update moto_requests
    set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
        review_flagged_at = now(), review_reason = v_reason,
        evidence_kept_at = now(), evidence_kept_by = auth.uid(), evidence_released_at = null
    where id = r.id;
    perform log_request_event(r.id, 'review_flagged', 'admin', auth.uid(), p.id,
                              jsonb_build_object('reason', v_reason, 'via', 'emergency_disable'));
    perform send_push(array[r.customer_id],
      'Jareeye ayaa joojiyay codsigaaga', 'Mootadii waa la joojiyay. Waxaad dalban kartaa mooto kale hadda.',
      'Jareeye cancelled your request', 'The rider was stopped. You can request another moto now.',
      jsonb_build_object('type', 'request_cancelled', 'request_id', r.id, 'url', '/'));
  end if;

  perform apply_disable(p.id);
  insert into admin_events (event, actor_kind, admin_id, subject_id, details)
  values ('rider_emergency_disabled', 'admin', auth.uid(), p.id,
          jsonb_build_object('role', p.role, 'reason', v_reason, 'request_id', r.id));
  return r.id;
end;
$$;

-- Delete an account as an admin (same result as "Delete my account").
create or replace function public.admin_delete_account(p_user_id uuid, p_phone text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare p profiles := controllable_account(p_user_id);
begin
  if not phone_matches(p.id, p_phone) then raise exception 'phone number does not match'; end if;
  if has_open_flag(p.id) then raise exception 'a flagged request is open'; end if;
  if exists (select 1 from moto_requests where (rider_id = p.id and status in ('accepted', 'picked_up'))
                                            or (customer_id = p.id and status in ('searching', 'accepted', 'picked_up'))) then
    raise exception 'open job or request';
  end if;
  -- Logged first: account ids only, so nothing personal stays in the log.
  insert into admin_events (event, actor_kind, admin_id, subject_id, details)
  values ('account_deleted', 'admin', auth.uid(), p.id, jsonb_build_object('role', p.role, 'was_disabled', p.disabled_at is not null));
  perform remove_account(p.id);
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Admin request list: the review flag too ("Needs review" = either flag, not yet resolved)
-- ---------------------------------------------------------------------------------------------------
drop function if exists public.admin_requests(int);
create function public.admin_requests(p_limit int default 100)
returns table (
  id uuid, status public.request_status, wave smallint, created_at timestamptz, accepted_at timestamptz,
  picked_up_at timestamptz, delivered_at timestamptz, cancelled_at timestamptz, expired_at timestamptz,
  customer_id uuid, customer_name text, rider_id uuid, rider_name text, rider_number int,
  pickup_label text, dropoff_label text, offered_count int,
  has_dropoff boolean, picked_up_by text, delivered_by text, distance_km numeric, distance_source text,
  customer_confirmed_at timestamptz, customer_disputed_at timestamptz, dispute_resolved_at timestamptz,
  number bigint, evidence_held boolean, review_flagged_at timestamptz, review_reason text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select r.id, r.status, r.wave, r.created_at, r.accepted_at, r.picked_up_at, r.delivered_at, r.cancelled_at, r.expired_at,
           r.customer_id, coalesce(c.full_name, r.customer_name_kept, '—'), r.rider_id, coalesce(rp.full_name, r.rider_name_kept), a.rider_number,
           r.pickup_label, r.dropoff_label,
           (select count(*)::int from request_offers o where o.request_id = r.id),
           r.dropoff_lat is not null, r.picked_up_by, r.delivered_by, r.distance_km, r.distance_source,
           r.customer_confirmed_at, r.customer_disputed_at, r.dispute_resolved_at,
           r.number, evidence_held(r), r.review_flagged_at, r.review_reason
    from moto_requests r
    left join profiles c on c.id = r.customer_id
    left join profiles rp on rp.id = r.rider_id
    left join rider_applications a on a.user_id = r.rider_id
    -- Unresolved flags first, then newest.
    order by ((r.customer_disputed_at is not null or r.review_flagged_at is not null) and r.dispute_resolved_at is null) desc, r.created_at desc
    limit least(greatest(p_limit, 1), 500);
end;
$$;

-- The review flag for one request (admin request page).
create or replace function public.admin_request_flag(p_request_id uuid)
returns table (review_flagged_at timestamptz, review_reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query select r.review_flagged_at, r.review_reason from moto_requests r where r.id = p_request_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------------------------------
revoke execute on function
  public.account_active(uuid),
  public.remove_account(uuid),
  public.controllable_account(uuid),
  public.phone_matches(uuid, text),
  public.apply_disable(uuid),
  public.has_open_flag(uuid),
  public.support_phone(),
  public.admin_set_support_phone(text),
  public.admin_set_account_disabled(uuid, boolean, text),
  public.admin_emergency_disable_rider(uuid, text, text),
  public.admin_delete_account(uuid, text),
  public.admin_requests(int),
  public.admin_request_flag(uuid)
from public, anon, authenticated;
grant execute on function
  public.support_phone(),
  public.admin_set_support_phone(text),
  public.admin_set_account_disabled(uuid, boolean, text),
  public.admin_emergency_disable_rider(uuid, text, text),
  public.admin_delete_account(uuid, text),
  public.admin_requests(int),
  public.admin_request_flag(uuid)
to authenticated;
