-- Rider approval (20261016000000_rider_approval.sql): the "Require phone check" switch (OFF by default),
-- bulk approval with a result per rider, and the append-only admin log (one row per rider).

create function pg_temp.applicant(p_phone text) returns uuid language plpgsql as $$
declare v uuid := pg_temp.new_user(p_phone, 'rider');
begin
  insert into public.rider_applications (user_id, plate, district) values (v, 'HG' || right(p_phone, 3), 'Koodbuur');
  return v;
end;
$$;

do $$
declare
  admin uuid; r1 uuid; r2 uuid; r3 uuid; r4 uuid; done uuid; rejected uuid; rider uuid; res record; n int; e record;
  many uuid[];
begin
  admin := pg_temp.new_user('252634340099', 'admin');
  r1 := pg_temp.applicant('252634340001');
  r2 := pg_temp.applicant('252634340002');
  r3 := pg_temp.applicant('252634340003');
  r4 := pg_temp.applicant('252634340004');
  done := pg_temp.applicant('252634340005');
  rejected := pg_temp.applicant('252634340006');
  update rider_applications set status = 'approved', rider_number = 900 where user_id = done;
  update rider_applications set status = 'rejected' where user_id = rejected;
  perform pg_temp.eq((select count(*)::int from admin_events where actor_kind = 'system'), 2, 'changes outside the app are logged as system');

  -- OFF by default: one approval without a phone check.
  perform pg_temp.eq((select require_phone_check from rider_settings), false, 'phone check is off by default');
  perform pg_temp.act_as(admin);
  perform review_rider(r1, true);
  perform pg_temp.eq((select status::text from rider_applications where user_id = r1), 'approved', 'approved without a phone check');
  perform pg_temp.eq((select rider_number is not null from rider_applications where user_id = r1), true, 'got a JRY code');
  select * into e from admin_rider_history(r1) limit 1;
  perform pg_temp.eq(e.event, 'rider_approved', 'single approval logged');
  perform pg_temp.eq(e.actor_kind, 'admin', 'logged as admin');
  perform pg_temp.eq(e.admin_name, 'Test admin', 'with the admin');
  perform pg_temp.eq(e.details->>'via', 'single', 'logged as single');

  -- Riders: no access to the switch's changes, the log, or bulk approval.
  perform pg_temp.act_as(r2);
  perform pg_temp.eq((select require_phone_check from rider_settings), false, 'riders can read the switch');
  perform pg_temp.eq((select count(*)::int from admin_events), 0, 'riders read no admin log');
  perform pg_temp.throws(format('select * from admin_approve_riders(%L)', array[r2]), 'admins only', 'riders cannot bulk approve');
  perform pg_temp.throws('select admin_set_rider_settings(true)', 'admins only', 'riders cannot change the switch');
  perform pg_temp.throws(format('select * from admin_rider_history(%L)', r2), 'admins only', 'riders cannot read the history');

  -- Bulk: pending ones approved (each logged), others reported with a reason.
  perform pg_temp.act_as(admin);
  n := 0;
  for res in select * from admin_approve_riders(array[r2, r3, done, rejected, gen_random_uuid(), r2]) loop
    n := n + 1;
    if res.user_id in (r2, r3) then
      perform pg_temp.eq(res.ok, true, 'pending rider approved in bulk');
      perform pg_temp.eq(res.rider_number is not null, true, 'bulk approval gives a JRY code');
    elsif res.user_id = done then
      perform pg_temp.eq(res.reason, 'not_pending', 'already approved is reported');
      perform pg_temp.eq(res.rider_number, 900, 'with its code');
    elsif res.user_id = rejected then
      perform pg_temp.eq(res.reason, 'not_pending', 'rejected is reported');
    else
      perform pg_temp.eq(res.reason, 'not_found', 'unknown account is reported');
    end if;
  end loop;
  perform pg_temp.eq(n, 5, 'one result per rider (duplicates once)');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'rider_approved' and subject_id in (r2, r3)
                        and details->>'via' = 'bulk' and admin_id = admin), 2, 'one log row per rider approved in bulk');
  perform pg_temp.eq((select count(*)::int from admin_events where subject_id = done and event = 'rider_approved' and actor_kind = 'admin'), 0,
                     'nothing logged for riders not approved');

  -- Switch ON (logged): unconfirmed riders fail with a reason, confirmed ones pass, in the same batch.
  perform pg_temp.act_as(admin);
  perform admin_set_rider_settings(true);
  perform admin_set_rider_settings(true);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'setting_changed'), 1, 'switch change logged once');
  update rider_applications set phone_verified_at = now(), phone_verified_number = '252634340004' where user_id = r4;
  rider := pg_temp.applicant('252634340007');
  perform pg_temp.act_as(admin);
  perform pg_temp.throws(format('select review_rider(%L, true)', rider), 'phone not verified', 'switch on: single approval needs the check');
  for res in select * from admin_approve_riders(array[r4, rider]) loop
    if res.user_id = r4 then perform pg_temp.eq(res.ok, true, 'confirmed rider approved with the switch on');
    else perform pg_temp.eq(res.reason, 'phone_not_confirmed', 'unconfirmed rider reported'); end if;
  end loop;
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select status::text from rider_applications where user_id = rider), 'pending', 'unconfirmed rider stays pending');

  -- Limits.
  perform pg_temp.act_as(admin);
  many := array(select gen_random_uuid() from generate_series(1, 51));
  perform pg_temp.throws(format('select * from admin_approve_riders(%L)', many), 'at most 50', 'at most 50 at a time');
  perform pg_temp.eq((select count(*)::int from admin_approve_riders('{}')), 0, 'empty list does nothing');

  -- Append-only.
  perform pg_temp.act_as_owner();
  perform pg_temp.throws('update admin_events set event = event', 'append-only', 'log cannot be edited');
  perform pg_temp.throws('delete from admin_events', 'append-only', 'log cannot be deleted');
  perform pg_temp.throws('truncate admin_events', 'append-only', 'log cannot be truncated');
end $$;
