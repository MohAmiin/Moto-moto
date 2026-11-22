-- Membership plans (phase A of the payments plan): several plans the admin configures (name in English and
-- Somali, length, price, on/off), "paid until" dates that extend from the current end, a launch free
-- period ending on a date the admin sets, reminders before the end, and expired riders taken offline.
--
-- Payments are still confirmed by an admin (statement upload is phase B, in-app payment phase C).
--  * Plans: Daily 24 h $0.40 (off, and can't be turned on until in-app payment exists: needs_gateway),
--    Weekly 7 days $2.00, Monthly 30 days $6.00. Prices and lengths are edited in admin Settings.
--  * A confirmation names a plan and a number of periods (e.g. 2 weeks). New end = later of now and the
--    current end, plus the plan's length × periods. The plan's name and length are kept on the payment.
--  * Free period: membership_settings.free_until. Until then everyone counts as free (as with the switch
--    off); afterwards riders without paid time are blocked. Empty by default.
--  * The one-time 30 days' grace of 20261010000000 is not given by the new settings function. The old
--    function (still called by the app version already on phones) is left as it was.
--  * Every 5 minutes: reminders by push (3 days and 1 day before the end; 6 hours for a Daily plan; once
--    when it ends), each sent once per end date; and riders whose membership has ended are taken offline,
--    except during a job (they finish it; they already get no new offers).

-- ---------------------------------------------------------------------------------------------------
-- Plans
-- ---------------------------------------------------------------------------------------------------
create table if not exists public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{1,19}$'),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 30),
  name_so text not null check (char_length(btrim(name_so)) between 1 and 30),
  duration_hours int not null check (duration_hours between 1 and 8784),
  price_usd numeric(10, 2) not null check (price_usd > 0 and price_usd <= 1000),
  active boolean not null default false,
  -- Only sold through in-app payment (phase C): can't be turned on before that exists.
  needs_gateway boolean not null default false,
  sort int not null default 0,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.membership_plans (code, name_en, name_so, duration_hours, price_usd, active, needs_gateway, sort) values
  ('daily', 'Daily', 'Maalinle', 24, 0.40, false, true, 1),
  ('weekly', 'Weekly', 'Toddobaadle', 168, 2.00, true, false, 2),
  ('monthly', 'Monthly', 'Bille', 720, 6.00, true, false, 3)
on conflict (code) do nothing;

alter table public.membership_plans enable row level security;
-- Everyone signed in reads the plans on sale (riders see the prices); admins read all of them.
drop policy if exists "read plans" on public.membership_plans;
create policy "read plans" on public.membership_plans for select to authenticated using (active or public.is_admin());
revoke insert, update, delete, truncate on public.membership_plans from anon, authenticated;
revoke all on public.membership_plans from anon;

-- ---------------------------------------------------------------------------------------------------
-- Settings and payments
-- ---------------------------------------------------------------------------------------------------
alter table public.membership_settings add column if not exists free_until timestamptz;
-- Set by the phase C migration once in-app payment works; not changeable from the app.
alter table public.membership_settings add column if not exists gateway_ready boolean not null default false;

alter table public.membership_payments add column if not exists plan_id uuid references public.membership_plans (id) on delete set null;
alter table public.membership_payments add column if not exists plan_name_en text;
alter table public.membership_payments add column if not exists plan_name_so text;
alter table public.membership_payments add column if not exists duration_hours int;
alter table public.membership_payments add column if not exists periods int not null default 1 check (periods between 1 and 12);
alter table public.membership_payments add column if not exists source text not null default 'manual'
  check (source in ('manual', 'statement', 'gateway'));

-- ---------------------------------------------------------------------------------------------------
-- Status
-- ---------------------------------------------------------------------------------------------------
create or replace function public.membership_free_period()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select free_until > now() from membership_settings), false);
$$;

-- The rider gate (nearby_riders, request_candidates, going online): account active, and the switch off,
-- the free period running, or paid time left.
create or replace function public.membership_ok(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select account_active(p_user_id)
     and (not coalesce((select required from membership_settings), false)
          or membership_free_period()
          or exists (select 1 from rider_memberships m where m.user_id = p_user_id and m.expires_at > now()));
$$;

-- As before; "free" also during the free period.
create or replace function public.membership_status_of(p_user_id uuid)
returns table (status text, expires_at timestamptz, days_left int)
language sql stable security definer set search_path = public as $$
  select
    case
      when not coalesce((select required from membership_settings), false) or membership_free_period() then 'free'
      when m.expires_at is null then 'unpaid'
      when m.expires_at <= now() then 'expired'
      when m.expires_at <= now() + interval '3 days' then 'expiring'
      else 'active'
    end,
    m.expires_at,
    case when m.expires_at is null then null
         else greatest(0, ceil(extract(epoch from (m.expires_at - now())) / 86400))::int end
  from (select 1) one
  left join rider_memberships m on m.user_id = p_user_id;
$$;

-- The plan of the rider's latest payment (for the Daily reminder and the screens).
create or replace function public.membership_last_plan(p_user_id uuid)
returns table (plan_name_en text, plan_name_so text, duration_hours int)
language sql stable security definer set search_path = public as $$
  select mp.plan_name_en, mp.plan_name_so, mp.duration_hours from membership_payments mp
  where mp.user_id = p_user_id and mp.kind = 'payment'
  order by mp.confirmed_at desc, mp.period_end desc limit 1;
$$;

-- The signed-in rider's membership. New: whether the switch is on, the free period's end while it runs,
-- and the plan of the last payment. price_usd stays for the app version already on phones (it shows the
-- Monthly price as "per 30 days").
drop function if exists public.my_membership();
create function public.my_membership()
returns table (
  status text, expires_at timestamptz, days_left int, price_usd numeric, instructions text,
  required boolean, free_until timestamptz, plan_name_en text, plan_name_so text
)
language sql stable security definer set search_path = public as $$
  select st.status, st.expires_at, st.days_left,
         coalesce((select p.price_usd from membership_plans p where p.code = 'monthly' and p.active), s.price_usd),
         s.instructions, s.required,
         case when s.free_until > now() then s.free_until end,
         lp.plan_name_en, lp.plan_name_so
  from membership_status_of(auth.uid()) st
  cross join membership_settings s
  left join lateral membership_last_plan(auth.uid()) lp on true
  where auth.uid() is not null;
$$;

-- The signed-in rider's own payments, newest first (no admin names or receiving accounts).
create or replace function public.my_membership_payments()
returns table (
  id uuid, kind text, amount_usd numeric, method text, plan_name_en text, plan_name_so text, periods int,
  confirmed_at timestamptz, period_start timestamptz, period_end timestamptz
)
language sql stable security definer set search_path = public as $$
  select mp.id, mp.kind, mp.amount_usd, mp.method, mp.plan_name_en, mp.plan_name_so, mp.periods,
         mp.confirmed_at, mp.period_start, mp.period_end
  from membership_payments mp
  where auth.uid() is not null and mp.user_id = auth.uid()
  order by mp.confirmed_at desc, mp.period_end desc
  limit 50;
$$;

-- Every rider's membership, for the admin screens, now with the plan of the last payment.
drop function if exists public.admin_rider_memberships();
create function public.admin_rider_memberships()
returns table (user_id uuid, status text, expires_at timestamptz, days_left int, plan_name_en text, plan_name_so text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select a.user_id, st.status, st.expires_at, st.days_left, lp.plan_name_en, lp.plan_name_so
    from rider_applications a
    cross join lateral membership_status_of(a.user_id) st
    left join lateral membership_last_plan(a.user_id) lp on true;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Admin actions
-- ---------------------------------------------------------------------------------------------------

-- Saves the switch, the payment instructions and the free period's end (null for none). Turning the
-- switch on needs a plan on sale. No grace is given. Logged in admin_events.
create or replace function public.admin_save_membership_settings(p_required boolean, p_instructions text, p_free_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  s membership_settings;
  v_instructions text := nullif(btrim(coalesce(p_instructions, '')), '');
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if p_required is null then raise exception 'invalid settings'; end if;
  if v_instructions is not null and length(v_instructions) > 1000 then raise exception 'instructions too long'; end if;
  select * into s from membership_settings for update;
  -- A new end date must be in the future and within two years; the saved one may be sent back unchanged.
  if p_free_until is not null and p_free_until is distinct from s.free_until
     and (p_free_until <= now() or p_free_until > now() + interval '2 years') then
    raise exception 'invalid free period';
  end if;
  if p_required and not exists (select 1 from membership_plans where active) then raise exception 'no plan on sale'; end if;

  update membership_settings
  set required = p_required,
      instructions = v_instructions,
      free_until = p_free_until,
      first_enabled_at = case when p_required then coalesce(first_enabled_at, now()) else first_enabled_at end,
      updated_by = auth.uid(),
      updated_at = now()
  where id;

  if p_required is distinct from s.required then
    insert into admin_events (event, actor_kind, admin_id, details)
    values ('setting_changed', 'admin', auth.uid(), jsonb_build_object('setting', 'membership_required', 'from', s.required, 'to', p_required));
  end if;
  if p_free_until is distinct from s.free_until then
    insert into admin_events (event, actor_kind, admin_id, details)
    values ('setting_changed', 'admin', auth.uid(), jsonb_build_object('setting', 'membership_free_until', 'from', s.free_until, 'to', p_free_until));
  end if;
  if v_instructions is distinct from s.instructions then
    insert into admin_events (event, actor_kind, admin_id, details)
    values ('setting_changed', 'admin', auth.uid(), jsonb_build_object('setting', 'membership_instructions'));
  end if;
end;
$$;

-- Edits a plan. A plan that needs in-app payment can't be put on sale before it exists; the last plan
-- on sale can't be taken off while membership is required. Logged with what changed.
create or replace function public.admin_save_membership_plan(
  p_plan_id uuid, p_name_en text, p_name_so text, p_duration_hours int, p_price_usd numeric, p_active boolean
) returns void language plpgsql security definer set search_path = public as $$
declare
  p membership_plans;
  v_en text := btrim(coalesce(p_name_en, ''));
  v_so text := btrim(coalesce(p_name_so, ''));
begin
  if not is_admin() then raise exception 'admins only'; end if;
  select * into p from membership_plans where id = p_plan_id for update;
  if not found then raise exception 'plan not found'; end if;
  if char_length(v_en) not between 1 and 30 or char_length(v_so) not between 1 and 30 then raise exception 'plan name is invalid'; end if;
  if p_duration_hours is null or p_duration_hours not between 1 and 8784 then raise exception 'plan length is invalid'; end if;
  if p_price_usd is null or p_price_usd <= 0 or p_price_usd > 1000 then raise exception 'invalid price'; end if;
  if p_active is null then raise exception 'invalid settings'; end if;
  if p_active and not p.active and p.needs_gateway and not coalesce((select gateway_ready from membership_settings), false) then
    raise exception 'plan needs in-app payment';
  end if;
  -- Taking plans off sale waits for each other, so two admins can't remove the last two at once.
  perform pg_advisory_xact_lock(hashtextextended('membership-plans', 0));
  if not p_active and p.active and coalesce((select required from membership_settings), false)
     and not exists (select 1 from membership_plans where active and id <> p.id) then
    raise exception 'last plan on sale';
  end if;

  update membership_plans
  set name_en = v_en, name_so = v_so, duration_hours = p_duration_hours, price_usd = round(p_price_usd, 2),
      active = p_active, updated_by = auth.uid(), updated_at = now()
  where id = p.id;

  if (v_en, v_so, p_duration_hours, round(p_price_usd, 2), p_active) is distinct from (p.name_en, p.name_so, p.duration_hours, p.price_usd, p.active) then
    insert into admin_events (event, actor_kind, admin_id, details)
    values ('membership_plan_changed', 'admin', auth.uid(), jsonb_build_object(
      'plan', p.code,
      'from', jsonb_build_object('name_en', p.name_en, 'name_so', p.name_so, 'hours', p.duration_hours, 'price_usd', p.price_usd, 'active', p.active),
      'to', jsonb_build_object('name_en', v_en, 'name_so', v_so, 'hours', p_duration_hours, 'price_usd', round(p_price_usd, 2), 'active', p_active)));
  end if;
end;
$$;

-- Records a payment taken outside the app for a plan on sale, for 1–12 periods of it. Same protections as
-- before (20261010000000): the request id makes retries harmless, a reference is credited once, and a
-- second cash payment of the same amount within 2 minutes is refused. Does not put the rider online.
create or replace function public.admin_confirm_membership_payment(
  p_user_id uuid, p_plan_id uuid, p_periods int, p_amount_usd numeric, p_method text, p_reference text, p_received_into text, p_request_id uuid
) returns table (payment_id uuid, period_start timestamptz, period_end timestamptz, duplicate boolean)
language plpgsql security definer set search_path = public as $$
declare
  pay membership_payments;
  plan membership_plans;
  v_prev timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_ref_key text := nullif(upper(regexp_replace(coalesce(p_reference, ''), '[^A-Za-z0-9]', '', 'g')), '');
  v_into text := nullif(btrim(coalesce(p_received_into, '')), '');
  v_into_key text := nullif(upper(regexp_replace(coalesce(p_received_into, ''), '[^A-Za-z0-9]', '', 'g')), '');
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if p_request_id is null then raise exception 'request id required'; end if;

  -- One confirmation at a time per rider.
  perform pg_advisory_xact_lock(hashtextextended('membership:' || p_user_id::text, 0));

  -- A retry of a confirmation that went through: the original result, nothing more.
  select * into pay from membership_payments where request_id = p_request_id;
  if found then
    if pay.user_id is distinct from p_user_id then raise exception 'request id already used'; end if;
    return query select pay.id, pay.period_start, pay.period_end, true;
    return;
  end if;

  select * into plan from membership_plans where id = p_plan_id;
  if not found then raise exception 'plan not found'; end if;
  if not plan.active then raise exception 'plan not on sale'; end if;
  if p_periods is null or p_periods not between 1 and 12 then raise exception 'invalid periods'; end if;
  if p_amount_usd is null or p_amount_usd <= 0 or p_amount_usd > 10000 then raise exception 'invalid amount'; end if;
  if p_method is null or p_method not in ('cash', 'zaad', 'edahab', 'evc_plus', 'sahal', 'bank', 'other') then raise exception 'invalid method'; end if;
  if p_method <> 'cash' and v_ref_key is null then raise exception 'reference required'; end if;
  if p_method in ('bank', 'other') and v_into_key is null then raise exception 'receiving account required'; end if;
  if v_ref is not null and length(v_ref) > 120 then raise exception 'reference too long'; end if;
  if v_into is not null and length(v_into) > 60 then raise exception 'receiving account too long'; end if;
  if not exists (select 1 from rider_applications a join profiles p on p.id = a.user_id where a.user_id = p_user_id and p.role = 'rider') then
    raise exception 'not a rider';
  end if;

  if v_ref_key is not null then
    -- Two confirmations with the same reference (for any riders) wait for each other.
    perform pg_advisory_xact_lock(hashtextextended('membership-ref:' || p_method || ':' || v_ref_key, 0));
    if exists (
      select 1 from membership_payments mp
      where mp.method = p_method and mp.reference_key = v_ref_key
        and (p_method not in ('bank', 'other') or mp.received_key = v_into_key)
    ) then
      raise exception 'reference already used';
    end if;
  elsif exists (
    select 1 from membership_payments mp
    where mp.user_id = p_user_id and mp.kind = 'payment' and mp.amount_usd = p_amount_usd
      and mp.reference_key is null and mp.confirmed_at > now() - interval '2 minutes'
  ) then
    raise exception 'possible duplicate';
  end if;

  select m.expires_at into v_prev from rider_memberships m where m.user_id = p_user_id for update;
  v_start := greatest(now(), coalesce(v_prev, now()));
  v_end := v_start + make_interval(hours => plan.duration_hours * p_periods);

  insert into rider_memberships as m (user_id, expires_at) values (p_user_id, v_end)
  on conflict (user_id) do update set expires_at = excluded.expires_at, updated_at = now();

  begin
    insert into membership_payments (
      user_id, kind, amount_usd, method, reference, received_into, request_id, confirmed_by, previous_expires_at,
      period_start, period_end, plan_id, plan_name_en, plan_name_so, duration_hours, periods, source
    ) values (
      p_user_id, 'payment', p_amount_usd, p_method, v_ref, v_into, p_request_id, auth.uid(), v_prev,
      v_start, v_end, plan.id, plan.name_en, plan.name_so, plan.duration_hours, p_periods, 'manual'
    ) returning * into pay;
  exception when unique_violation then
    -- The unique index is the last word, even against a race the locks above missed.
    raise exception 'reference already used';
  end;

  return query select pay.id, pay.period_start, pay.period_end, false;
end;
$$;

-- The app version already on phones: "Renew 30 days" is one Monthly period.
create or replace function public.admin_confirm_membership_payment(
  p_user_id uuid, p_amount_usd numeric, p_method text, p_reference text, p_received_into text, p_request_id uuid
) returns table (payment_id uuid, period_start timestamptz, period_end timestamptz, duplicate boolean)
language sql security definer set search_path = public as $$
  select * from admin_confirm_membership_payment(
    p_user_id, (select id from membership_plans where code = 'monthly'), 1, p_amount_usd, p_method, p_reference, p_received_into, p_request_id);
$$;

-- A rider's payments for the admin screen, now with the plan.
drop function if exists public.admin_membership_history(uuid);
create function public.admin_membership_history(p_user_id uuid)
returns table (
  id uuid, kind text, amount_usd numeric, method text, reference text, received_into text, confirmed_at timestamptz,
  confirmed_by_name text, previous_expires_at timestamptz, period_start timestamptz, period_end timestamptz,
  plan_name_en text, plan_name_so text, periods int, source text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select mp.id, mp.kind, mp.amount_usd, mp.method, mp.reference, mp.received_into, mp.confirmed_at, p.full_name,
           mp.previous_expires_at, mp.period_start, mp.period_end, mp.plan_name_en, mp.plan_name_so, mp.periods, mp.source
    from membership_payments mp left join profiles p on p.id = mp.confirmed_by
    where mp.user_id = p_user_id
    order by mp.confirmed_at desc;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Reminders and the expiry block (every 5 minutes)
-- ---------------------------------------------------------------------------------------------------
create table if not exists public.membership_reminders (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The end date the reminder was about: a renewal moves it, so the next end gets its own reminders.
  ends_at timestamptz not null,
  kind text not null check (kind in ('3d', '1d', '6h', 'ended')),
  sent_at timestamptz not null default now(),
  primary key (user_id, ends_at, kind)
);
alter table public.membership_reminders enable row level security;
-- No policies: only the scheduled function below uses it.
revoke all on table public.membership_reminders from public, anon, authenticated;

create or replace function public.run_membership_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  s membership_settings;
  rec record;
  v_sent int := 0;
begin
  -- Riders whose membership has ended go offline (lat/lng cleared as when they go offline themselves),
  -- except during a job. They were already hidden from customers and offers.
  update profiles p set is_online = false, lat = null, lng = null, busy_until = null
  where p.role = 'rider' and p.is_online and not membership_ok(p.id) and not on_active_request(p.id);

  delete from membership_reminders where sent_at < now() - interval '60 days';

  select * into s from membership_settings;
  if not coalesce(s.required, false) then return 0; end if;

  for rec in
    select p.id, e.ends_at, k.kind
    from profiles p
    join rider_applications a on a.user_id = p.id and a.status = 'approved'
    left join rider_memberships m on m.user_id = p.id
    -- The end of the paid time or the free period, whichever is later.
    cross join lateral (select greatest(m.expires_at, s.free_until) as ends_at) e
    cross join lateral (select coalesce((select lp.duration_hours from membership_last_plan(p.id) lp), 720) <= 24 as daily) d
    cross join lateral (select case
        when e.ends_at <= now() then case when e.ends_at > now() - interval '1 day' then 'ended' end
        when d.daily then case when e.ends_at <= now() + interval '6 hours' then '6h' end
        when e.ends_at <= now() + interval '1 day' then '1d'
        when e.ends_at <= now() + interval '3 days' then '3d'
      end as kind) k
    where p.role = 'rider' and p.disabled_at is null and e.ends_at is not null and k.kind is not null
      and not exists (select 1 from membership_reminders r where r.user_id = p.id and r.ends_at = e.ends_at and r.kind = k.kind)
  loop
    insert into membership_reminders (user_id, ends_at, kind) values (rec.id, rec.ends_at, rec.kind) on conflict do nothing;
    perform send_push(
      array[rec.id],
      case rec.kind
        when '3d' then 'Xubinnimadu waxay dhammaanaysaa 3 maalmood gudahood'
        when '1d' then 'Xubinnimadu waxay dhammaanaysaa berri'
        when '6h' then 'Xubinnimadu waxay dhammaanaysaa 6 saacadood gudahood'
        else 'Xubinnimadaadu way dhammaatay' end,
      case rec.kind
        when 'ended' then 'Online ma noqon kartid ilaa Jareeye xaqiijiyo lacagtaada. Fur Xubinnimada si aad u aragto qiimaha.'
        else 'Cusboonaysii si aad codsiyo u hesho. Fur Xubinnimada si aad u aragto qiimaha.' end,
      case rec.kind
        when '3d' then 'Membership ends in 3 days'
        when '1d' then 'Membership ends tomorrow'
        when '6h' then 'Membership ends in 6 hours'
        else 'Your membership has ended' end,
      case rec.kind
        when 'ended' then 'You can''t go online until Jareeye confirms your payment. Open Membership to see the prices.'
        else 'Renew to keep getting requests. Open Membership to see the prices.' end,
      jsonb_build_object('url', '/rider/membership', 'kind', 'membership_' || rec.kind));
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('membership-reminders', '*/5 * * * *', 'select public.run_membership_reminders()');
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------------------------------
revoke execute on function
  public.membership_free_period(),
  public.membership_ok(uuid),
  public.membership_status_of(uuid),
  public.membership_last_plan(uuid),
  public.my_membership(),
  public.my_membership_payments(),
  public.admin_rider_memberships(),
  public.admin_save_membership_settings(boolean, text, timestamptz),
  public.admin_save_membership_plan(uuid, text, text, int, numeric, boolean),
  public.admin_confirm_membership_payment(uuid, uuid, int, numeric, text, text, text, uuid),
  public.admin_confirm_membership_payment(uuid, numeric, text, text, text, uuid),
  public.admin_membership_history(uuid),
  public.run_membership_reminders()
from public, anon, authenticated;
grant execute on function
  public.my_membership(),
  public.my_membership_payments(),
  public.admin_rider_memberships(),
  public.admin_save_membership_settings(boolean, text, timestamptz),
  public.admin_save_membership_plan(uuid, text, text, int, numeric, boolean),
  public.admin_confirm_membership_payment(uuid, uuid, int, numeric, text, text, text, uuid),
  public.admin_confirm_membership_payment(uuid, numeric, text, text, text, uuid),
  public.admin_membership_history(uuid)
to authenticated;
