-- Rider approval without a phone check, bulk approval, and an admin audit log.
--   1. "Require phone check for riders" (rider_settings.require_phone_check), OFF by default. OFF: riders
--      apply with their details and number and wait for approval; admins approve without confirming the
--      number by a call. ON: approval needs the confirmed call, as before. (An SMS one-time code will
--      replace the call later.) Admin approval stays in both cases.
--   2. admin_approve_riders(): approves several pending riders, each on its own (one failure doesn't stop
--      the others), with a result per rider.
--   3. admin_events: append-only log of admin actions (every approval / rejection, one row per rider,
--      and changes to the switch). Admins read; nobody edits or deletes.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------------------------------
create table if not exists public.rider_settings (
  id boolean primary key default true check (id),
  require_phone_check boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.rider_settings (id) values (true) on conflict (id) do nothing;

alter table public.rider_settings enable row level security;
-- Riders' apps read the switch (to show or hide the phone-check step); only admins change it.
drop policy if exists "signed-in users read rider settings" on public.rider_settings;
create policy "signed-in users read rider settings" on public.rider_settings for select to authenticated using (true);
revoke all on public.rider_settings from anon;
revoke insert, update, delete, truncate on public.rider_settings from authenticated;

-- ---------------------------------------------------------------------------------------------------
-- Admin audit log (append-only)
-- ---------------------------------------------------------------------------------------------------
create table if not exists public.admin_events (
  id bigint generated always as identity primary key,
  -- rider_approved, rider_rejected, setting_changed
  event text not null,
  -- 'admin' when done in the app by an admin; 'system' for changes made outside the app (SQL editor).
  actor_kind text not null check (actor_kind in ('admin', 'system')),
  admin_id uuid,
  -- The rider (or other account) the action was about. Account ids only, no names or numbers.
  subject_id uuid,
  at timestamptz not null default clock_timestamp(),
  details jsonb not null default '{}'::jsonb
);
create index if not exists admin_events_subject on public.admin_events (subject_id, at);
create index if not exists admin_events_at on public.admin_events (at desc);

alter table public.admin_events enable row level security;
drop policy if exists "admins read admin events" on public.admin_events;
create policy "admins read admin events" on public.admin_events for select to authenticated using (public.is_admin());
revoke all on public.admin_events from anon;
revoke insert, update, delete, truncate on public.admin_events from authenticated;

create or replace function public.admin_events_append_only()
returns trigger language plpgsql as $$
begin
  raise exception 'admin_events is append-only';
end;
$$;
drop trigger if exists admin_events_no_change on public.admin_events;
create trigger admin_events_no_change before update or delete on public.admin_events
  for each row execute function public.admin_events_append_only();
drop trigger if exists admin_events_no_truncate on public.admin_events;
create trigger admin_events_no_truncate before truncate on public.admin_events
  for each statement execute function public.admin_events_append_only();

-- One row per approval or rejection, however it happened (single, bulk, or SQL editor).
create or replace function public.audit_rider_review()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_admin uuid := auth.uid(); v_is_admin boolean;
begin
  if new.status is not distinct from old.status or new.status not in ('approved', 'rejected') then return null; end if;
  v_is_admin := v_admin is not null and exists (select 1 from profiles where id = v_admin and role = 'admin');
  insert into admin_events (event, actor_kind, admin_id, subject_id, details)
  values (
    case when new.status = 'approved' then 'rider_approved' else 'rider_rejected' end,
    case when v_is_admin then 'admin' else 'system' end,
    case when v_is_admin then v_admin end,
    new.user_id,
    jsonb_build_object(
      'rider_number', new.rider_number,
      'from', old.status,
      'via', coalesce(nullif(current_setting('jareeye.review_via', true), ''), 'single'),
      'phone_check_required', (select require_phone_check from rider_settings),
      'phone_confirmed', new.phone_verified_at is not null)
  );
  return null;
end;
$$;
drop trigger if exists rider_applications_audit_review on public.rider_applications;
create trigger rider_applications_audit_review after update of status on public.rider_applications
  for each row execute function public.audit_rider_review();

-- ---------------------------------------------------------------------------------------------------
-- Approving
-- ---------------------------------------------------------------------------------------------------
/** True when this rider's current number was confirmed by a call. */
create or replace function public.rider_phone_confirmed(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from rider_applications a join profiles p on p.id = a.user_id
    where a.user_id = p_user_id and a.phone_verified_at is not null and p.phone is not null and a.phone_verified_number = p.phone
  );
$$;

-- Approve or reject one rider. Approval needs the confirmed call only while the switch is on.
create or replace function public.review_rider(p_user_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if p_approve and (select require_phone_check from rider_settings) and not rider_phone_confirmed(p_user_id) then
    raise exception 'phone not verified';
  end if;
  update rider_applications
  set status = case when p_approve then 'approved'::application_status else 'rejected'::application_status end,
      reviewed_by = auth.uid(), reviewed_at = now(),
      rider_number = case when p_approve then coalesce(rider_number, nextval('rider_number_seq')::int) else rider_number end
  where user_id = p_user_id;
  if not found then raise exception 'application not found'; end if;
end;
$$;

-- Approves several pending riders (at most 50), each on its own. One row per rider asked for:
-- ok, or why not: not_found, not_pending, phone_not_confirmed, failed.
create or replace function public.admin_approve_riders(p_user_ids uuid[])
returns table (user_id uuid, ok boolean, reason text, rider_number int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_id uuid; v_status application_status; v_number int;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if coalesce(array_length(p_user_ids, 1), 0) = 0 then return; end if;
  if array_length(p_user_ids, 1) > 50 then raise exception 'at most 50 riders at a time'; end if;
  perform set_config('jareeye.review_via', 'bulk', true);

  foreach v_id in array (select array_agg(distinct x) from unnest(p_user_ids) x) loop
    select a.status into v_status from rider_applications a where a.user_id = v_id;
    if not found then
      user_id := v_id; ok := false; reason := 'not_found'; rider_number := null; return next; continue;
    end if;
    if v_status <> 'pending' then
      user_id := v_id; ok := false; reason := 'not_pending';
      rider_number := (select a.rider_number from rider_applications a where a.user_id = v_id); return next; continue;
    end if;
    begin
      perform review_rider(v_id, true);
      select a.rider_number into v_number from rider_applications a where a.user_id = v_id;
      user_id := v_id; ok := true; reason := null; rider_number := v_number; return next;
    exception when others then
      user_id := v_id; ok := false;
      reason := case when sqlerrm like '%phone not verified%' then 'phone_not_confirmed' else 'failed' end;
      rider_number := (select a.rider_number from rider_applications a where a.user_id = v_id);
      return next;
    end;
  end loop;
  perform set_config('jareeye.review_via', '', true);
end;
$$;

create or replace function public.admin_set_rider_settings(p_require_phone_check boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_old boolean;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  select require_phone_check into v_old from rider_settings;
  if v_old is not distinct from p_require_phone_check then return; end if;
  update rider_settings set require_phone_check = p_require_phone_check, updated_at = now(), updated_by = auth.uid() where id;
  insert into admin_events (event, actor_kind, admin_id, details)
  values ('setting_changed', 'admin', auth.uid(),
          jsonb_build_object('setting', 'require_phone_check', 'from', v_old, 'to', p_require_phone_check));
end;
$$;

-- What admins did about one rider, with the admin's name (admins only).
create or replace function public.admin_rider_history(p_user_id uuid)
returns table (id bigint, event text, actor_kind text, admin_name text, at timestamptz, details jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select e.id, e.event, e.actor_kind, p.full_name, e.at, e.details
    from admin_events e left join profiles p on p.id = e.admin_id
    where e.subject_id = p_user_id
    order by e.at desc, e.id desc;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------------------------------
revoke execute on function
  public.admin_events_append_only(),
  public.audit_rider_review(),
  public.rider_phone_confirmed(uuid),
  public.review_rider(uuid, boolean),
  public.admin_approve_riders(uuid[]),
  public.admin_set_rider_settings(boolean),
  public.admin_rider_history(uuid)
from public, anon, authenticated;
grant execute on function
  public.review_rider(uuid, boolean),
  public.admin_approve_riders(uuid[]),
  public.admin_set_rider_settings(boolean),
  public.admin_rider_history(uuid)
to authenticated;
