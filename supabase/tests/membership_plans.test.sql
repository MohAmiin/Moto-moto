-- Membership plans (20261023000000_membership_plans.sql): plans the admin edits, Daily locked until in-app
-- payment, "paid until" extended by the plan's length × periods, the free period, reminders and the
-- expiry block. now() is fixed inside the test transaction, so dates are set relative to it.

create function pg_temp.plan(p_code text) returns uuid language sql as $$
  select id from membership_plans where code = p_code;
$$;

create function pg_temp.expiry(p_rider uuid) returns timestamptz language sql as $$
  select expires_at from rider_memberships where user_id = p_rider;
$$;

create function pg_temp.set_expiry(p_rider uuid, p_at timestamptz) returns void language sql as $$
  insert into rider_memberships (user_id, expires_at) values (p_rider, p_at)
  on conflict (user_id) do update set expires_at = excluded.expires_at;
$$;

create function pg_temp.reminder(p_rider uuid) returns text language sql as $$
  select string_agg(kind, ',' order by kind) from membership_reminders where user_id = p_rider;
$$;

do $$
declare
  admin_id uuid := pg_temp.new_user('252634600099', 'admin');
  customer uuid := pg_temp.new_user('252634600001', 'customer');
  a uuid := pg_temp.new_rider('252634600011');
  b uuid := pg_temp.new_rider('252634600012');
  c uuid := pg_temp.new_rider('252634600013');
  d uuid := pg_temp.new_rider('252634600014');
  e uuid := pg_temp.new_rider('252634600015');
  f uuid := pg_temp.new_rider('252634600016');
  r record;
  req uuid;
  n int;
begin
  update profiles set is_online = false where role = 'rider';

  -- The plans as decided: Daily $0.40 off (needs in-app payment), Weekly $2.00, Monthly $6.00.
  perform pg_temp.eq((select string_agg(code || ':' || duration_hours || ':' || price_usd || ':' || active, ' ' order by sort) from membership_plans),
    'daily:24:0.40:false weekly:168:2.00:true monthly:720:6.00:true', 'default plans');
  perform pg_temp.eq((select needs_gateway from membership_plans where code = 'daily'), true, 'Daily needs in-app payment');
  perform pg_temp.eq((select name_so from membership_plans where code = 'weekly'), 'Toddobaadle', 'Somali names');
  perform pg_temp.eq((select free_until from membership_settings), null::timestamptz, 'no free period by default');

  -- Riders and customers read the plans on sale, nothing else, and can't change them.
  perform pg_temp.act_as(a);
  perform pg_temp.eq((select count(*)::int from membership_plans), 2, 'riders see the 2 plans on sale');
  perform pg_temp.throws('update membership_plans set price_usd = 0.01', 'permission denied', 'riders cannot change prices');
  perform pg_temp.throws(format('select admin_save_membership_plan(%L, %L, %L, 168, 0.5, true)', pg_temp.plan('weekly'), 'W', 'W'), 'admins only', 'riders cannot edit plans');
  perform pg_temp.throws('select admin_save_membership_settings(true, null, null)', 'admins only', 'riders cannot turn membership on');
  perform pg_temp.throws('select count(*) from membership_reminders', 'permission denied', 'reminders are internal');
  perform pg_temp.act_as(customer);
  perform pg_temp.eq((select count(*)::int from membership_plans), 2, 'customers see the plans on sale too');

  -- Admins edit plans; every change is logged; Daily stays off until in-app payment exists.
  perform pg_temp.act_as(admin_id);
  perform pg_temp.eq((select count(*)::int from membership_plans), 3, 'admins see every plan');
  perform pg_temp.throws(format('select admin_save_membership_plan(%L, %L, %L, 24, 0.40, true)', pg_temp.plan('daily'), 'Daily', 'Maalinle'),
    'plan needs in-app payment', 'Daily cannot be turned on yet');
  perform admin_save_membership_plan(pg_temp.plan('daily'), 'Daily', 'Maalinle', 24, 0.30, false);
  perform pg_temp.eq((select price_usd from membership_plans where code = 'daily'), 0.30, 'Daily price edited while off');
  perform pg_temp.throws(format('select admin_save_membership_plan(%L, %L, %L, 168, 0, true)', pg_temp.plan('weekly'), 'Weekly', 'Toddobaadle'), 'invalid price', 'price above 0');
  perform pg_temp.throws(format('select admin_save_membership_plan(%L, %L, %L, 0, 2, true)', pg_temp.plan('weekly'), 'Weekly', 'Toddobaadle'), 'plan length is invalid', 'length above 0');
  perform pg_temp.throws(format('select admin_save_membership_plan(%L, %L, %L, 168, 2, true)', pg_temp.plan('weekly'), ' ', 'Toddobaadle'), 'plan name is invalid', 'a name in both languages');
  perform admin_save_membership_plan(pg_temp.plan('weekly'), 'Weekly', 'Toddobaadle', 168, 2.50, true);
  perform admin_save_membership_plan(pg_temp.plan('weekly'), 'Weekly', 'Toddobaadle', 168, 2.50, true);  -- unchanged: no log
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'membership_plan_changed'), 2, 'one log per real change');
  perform pg_temp.eq((select (details -> 'from' ->> 'price_usd') || '>' || (details -> 'to' ->> 'price_usd') from admin_events
                      where event = 'membership_plan_changed' and details ->> 'plan' = 'weekly'), '2.00>2.50', 'logged old and new price');
  perform pg_temp.act_as(admin_id);
  perform admin_save_membership_plan(pg_temp.plan('weekly'), 'Weekly', 'Toddobaadle', 168, 2.00, true);

  -- Turning membership on, the free period, and their checks.
  perform pg_temp.throws(format('select admin_save_membership_settings(true, null, %L)', now() - interval '1 hour'), 'invalid free period', 'free period must end in the future');
  perform pg_temp.throws(format('select admin_save_membership_settings(true, null, %L)', now() + interval '3 years'), 'invalid free period', 'within two years');
  perform admin_save_membership_settings(true, 'Pay to ZAAD merchant 000', now() + interval '10 days');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from membership_payments where kind = 'grace'), 0, 'no grace is given any more');
  perform pg_temp.eq((select first_enabled_at is not null from membership_settings), true, 'first turned on is recorded');
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'setting_changed' and details ->> 'setting' like 'membership%'), 3, 'switch, free period and instructions logged');
  perform pg_temp.eq((select status from membership_status_of(a)), 'free', 'free during the free period');
  perform pg_temp.act_as(a);
  update profiles set is_online = true, last_seen_at = now(), lat = 9.56, lng = 44.07 where id = a;
  perform pg_temp.eq((select is_online from profiles where id = a), true, 'unpaid rider goes online during the free period');
  select * into r from my_membership();
  perform pg_temp.eq((r.status, r.required, r.free_until), ('free'::text, true, now() + interval '10 days'), 'rider sees the free period end');
  perform pg_temp.eq(r.price_usd, 6.00, 'the old app gets the Monthly price');
  update profiles set is_online = false where id = a;

  -- Free period cleared: riders without paid time are blocked.
  perform pg_temp.act_as(admin_id);
  perform admin_save_membership_settings(true, 'Pay to ZAAD merchant 000', null);
  perform pg_temp.act_as(a);
  perform pg_temp.throws(format('update profiles set is_online = true where id = %L', a), 'membership required', 'unpaid rider blocked after the free period');
  select * into r from my_membership();
  perform pg_temp.eq((r.status, r.free_until), ('unpaid'::text, null::timestamptz), 'unpaid, no free period shown');

  -- Confirming plans: length × periods, from now or from the current end; the plan is kept on the payment.
  perform pg_temp.act_as(admin_id);
  select * into r from admin_confirm_membership_payment(a, pg_temp.plan('weekly'), 2, 4.00, 'zaad', 'ZD-1', null, gen_random_uuid());
  perform pg_temp.eq((r.period_start, r.period_end), (now(), now() + interval '14 days'), '2 weeks from now');
  select * into r from admin_confirm_membership_payment(a, pg_temp.plan('monthly'), 1, 6.00, 'edahab', 'ED-1', null, gen_random_uuid());
  perform pg_temp.eq((r.period_start, r.period_end), (now() + interval '14 days', now() + interval '44 days'), 'buying while active extends from the current end');
  perform pg_temp.eq(pg_temp.expiry(a), now() + interval '44 days', 'paid until');
  perform pg_temp.throws(format('select admin_confirm_membership_payment(%L, %L, 1, 0.40, %L, null, null, gen_random_uuid())', a, pg_temp.plan('daily'), 'cash'),
    'plan not on sale', 'plans off sale cannot be confirmed');
  perform pg_temp.throws(format('select admin_confirm_membership_payment(%L, %L, 13, 26, %L, null, null, gen_random_uuid())', a, pg_temp.plan('weekly'), 'cash'),
    'invalid periods', '1 to 12 periods');
  perform pg_temp.throws(format('select admin_confirm_membership_payment(%L, %L, 1, 2, %L, %L, null, gen_random_uuid())', b, pg_temp.plan('weekly'), 'zaad', 'zd 1'),
    'reference already used', 'references are still credited once');
  -- The old app's 6-argument call is one Monthly period.
  select * into r from admin_confirm_membership_payment(b, 6.00, 'cash', null, null, gen_random_uuid());
  perform pg_temp.eq(r.period_end, now() + interval '30 days', 'old app: 30 days');
  perform pg_temp.eq((select plan_name_en || '/' || plan_name_so || '/' || periods || '/' || source
                      from admin_membership_history(a) order by period_start limit 1), 'Weekly/Toddobaadle/2/manual', 'plan kept on the payment');
  perform pg_temp.eq((select duration_hours from membership_payments where reference = 'ZD-1'), 168, 'and its length at the time');
  perform pg_temp.eq((select plan_name_en from admin_rider_memberships() where user_id = a), 'Monthly', 'admin list shows the last plan');

  -- The rider's own history: theirs only, without admin names.
  perform pg_temp.act_as(a);
  perform pg_temp.eq((select count(*)::int from my_membership_payments()), 2, 'rider sees their 2 payments');
  perform pg_temp.eq((select string_agg(plan_name_en, ',' order by confirmed_at, period_start) from my_membership_payments()), 'Weekly,Monthly', 'with plan names');
  perform pg_temp.act_as(customer);
  perform pg_temp.eq((select count(*)::int from my_membership_payments()), 0, 'others see none');

  -- The last plan on sale can't be taken off while membership is required; with none, it can't be turned on.
  perform pg_temp.act_as(admin_id);
  perform admin_save_membership_plan(pg_temp.plan('weekly'), 'Weekly', 'Toddobaadle', 168, 2.00, false);
  perform pg_temp.throws(format('select admin_save_membership_plan(%L, %L, %L, 720, 6, false)', pg_temp.plan('monthly'), 'Monthly', 'Bille'), 'last plan on sale', 'one plan stays on sale');
  perform admin_save_membership_settings(false, null, null);
  perform admin_save_membership_plan(pg_temp.plan('monthly'), 'Monthly', 'Bille', 720, 6.00, false);
  perform pg_temp.throws('select admin_save_membership_settings(true, null, null)', 'no plan on sale', 'turning on needs a plan on sale');
  perform admin_save_membership_plan(pg_temp.plan('weekly'), 'Weekly', 'Toddobaadle', 168, 2.00, true);
  perform admin_save_membership_plan(pg_temp.plan('monthly'), 'Monthly', 'Bille', 720, 6.00, true);
  perform admin_save_membership_settings(true, null, null);
  perform pg_temp.act_as_owner();

  -- Reminders and the expiry block. e is on a job when its membership ends: it stays online.
  perform pg_temp.set_expiry(e, now() + interval '20 days');
  update profiles set is_online = true, last_seen_at = now(), lat = 9.5610, lng = 44.0650 where id = e;
  perform pg_temp.act_as(customer);
  req := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', null, null, null, null);
  perform pg_temp.act_as(e);
  perform accept_moto_request(req);
  perform pg_temp.act_as_owner();

  perform pg_temp.set_expiry(d, now() + interval '20 days');
  update profiles set is_online = true, last_seen_at = now(), lat = 9.56, lng = 44.07 where id = d;
  perform pg_temp.set_expiry(a, now() + interval '2 days');          -- 3 days' notice
  perform pg_temp.set_expiry(b, now() + interval '12 hours');        -- 1 day's notice
  perform pg_temp.set_expiry(c, now() + interval '5 hours');         -- Daily: 6 hours' notice
  insert into membership_payments (user_id, kind, amount_usd, method, period_start, period_end, duration_hours, plan_name_en, plan_name_so)
  values (c, 'payment', 0.40, 'cash', now() - interval '19 hours', now() + interval '5 hours', 24, 'Daily', 'Maalinle');
  perform pg_temp.set_expiry(d, now() - interval '1 hour');          -- ended, online, no job
  perform pg_temp.set_expiry(e, now() - interval '1 hour');          -- ended, online, on a job
  perform pg_temp.set_expiry(f, now() - interval '3 days');          -- ended long ago: no reminder

  perform pg_temp.eq(run_membership_reminders(), 5, 'five reminders');
  perform pg_temp.eq((pg_temp.reminder(a), pg_temp.reminder(b), pg_temp.reminder(c), pg_temp.reminder(d), pg_temp.reminder(e), pg_temp.reminder(f)),
    ('3d'::text, '1d'::text, '6h'::text, 'ended'::text, 'ended'::text, null::text), 'the right reminder for each');
  perform pg_temp.eq((select is_online from profiles where id = d), false, 'ended membership: taken offline');
  perform pg_temp.eq((select lat from profiles where id = d), null::double precision, 'position cleared as when going offline');
  perform pg_temp.eq((select is_online from profiles where id = e), true, 'during a job: stays online to finish it');
  perform pg_temp.eq(run_membership_reminders(), 0, 'each reminder is sent once');

  -- A renewal moves the end date: the new end gets its own reminders.
  perform pg_temp.set_expiry(a, now() + interval '2 days 6 hours');
  perform pg_temp.eq(run_membership_reminders(), 1, 'reminder for the new end date');

  -- The free period ending counts as the end for riders without paid time.
  update membership_settings set free_until = now() + interval '2 days';
  delete from rider_memberships where user_id = f;
  -- b, d, e and f now end with the free period (2 days); a's paid time runs later and was already
  -- reminded; c's last plan is Daily, so its notice comes 6 hours before.
  perform pg_temp.eq(run_membership_reminders(), 4, 'free period ends: reminders for riders whose time ends with it');
  perform pg_temp.eq(pg_temp.reminder(f), '3d', 'unpaid rider told 3 days before the free period ends');

  -- Membership off: nobody is reminded or taken offline.
  update membership_settings set required = false, free_until = null;
  perform pg_temp.set_expiry(b, now() - interval '30 minutes');
  update profiles set is_online = true, last_seen_at = now(), lat = 9.56, lng = 44.07 where id = b;
  perform pg_temp.eq(run_membership_reminders(), 0, 'no reminders while off');
  perform pg_temp.eq((select is_online from profiles where id = b), true, 'nobody taken offline while off');
end $$;
