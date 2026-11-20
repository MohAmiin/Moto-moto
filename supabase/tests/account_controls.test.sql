-- Admin account controls (20261022000000_account_controls.sql): disable / enable, emergency disable,
-- delete, the support number, and the database enforcement behind them.

do $$
declare
  admin uuid; admin2 uuid; rider uuid; rider2 uuid; cust uuid; cust2 uuid; req uuid; v jsonb; n int;
begin
  admin := pg_temp.new_user('252634380099', 'admin');
  admin2 := pg_temp.new_user('252634380098', 'admin');
  rider := pg_temp.new_rider('252634380011');
  rider2 := pg_temp.new_rider('252634380012');
  cust := pg_temp.new_user('252634380001', 'customer');
  cust2 := pg_temp.new_user('252634380002', 'customer');
  update profiles set is_online = false where role = 'rider';
  update profiles set is_online = true, lat = 9.5610, lng = 44.0650, last_seen_at = now() where id in (rider, rider2);

  -- Who may act.
  perform pg_temp.act_as(cust);
  perform pg_temp.throws(format('select admin_set_account_disabled(%L, true, %L)', rider, 'test'), 'admins only', 'customers cannot disable anyone');
  perform pg_temp.act_as(rider);
  perform pg_temp.throws(format('select admin_delete_account(%L, %L)', cust, '634380001'), 'admins only', 'riders cannot delete anyone');
  perform pg_temp.act_as(admin);
  perform pg_temp.throws(format('select admin_set_account_disabled(%L, true, %L)', admin2, 'test'), 'not on an admin account', 'no admin-on-admin');
  perform pg_temp.throws(format('select admin_set_account_disabled(%L, true, %L)', admin, 'test'), 'not on your own account', 'not on yourself');
  perform pg_temp.throws(format('select admin_set_account_disabled(%L, true, %L)', rider, ' '), 'a reason is required', 'a reason is required');

  -- Disable a rider: offline, hidden, no offers, can't go online, can't undo it themselves.
  perform admin_set_account_disabled(rider, true, 'Reported for rude behaviour');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select is_online from profiles where id = rider), false, 'a disabled rider is taken offline');
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'account_disabled' and subject_id = rider and admin_id = admin
                      and details ->> 'reason' = 'Reported for rude behaviour'), 1, 'logged with the admin and reason');
  perform pg_temp.act_as(cust);
  perform pg_temp.eq((select count(*)::int from nearby_riders(9.5600, 44.0650, null) where id = rider), 0, 'hidden from customers');
  perform pg_temp.eq((select count(*)::int from nearby_riders(9.5600, 44.0650, null) where id = rider2), 1, 'other riders still shown');
  req := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', null, null, null, null);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from request_offers where request_id = req and rider_id = rider), 0, 'no offers for a disabled rider');
  perform pg_temp.eq((select count(*)::int from request_offers where request_id = req and rider_id = rider2), 1, 'offers go to other riders');
  perform pg_temp.act_as(rider);
  perform pg_temp.throws(format('update profiles set is_online = true where id = %L', rider), 'account disabled', 'cannot go online');
  perform pg_temp.throws(format('update profiles set disabled_at = null where id = %L', rider), 'not allowed', 'cannot re-enable themselves');
  perform pg_temp.throws(format('select accept_moto_request(%L)', req), '', 'cannot accept a job');

  -- A customer with an open request can't be disabled (they have one now); a rider on a job neither.
  perform pg_temp.act_as(admin);
  perform pg_temp.throws(format('select admin_set_account_disabled(%L, true, %L)', cust, 'test'), 'customer has an open request', 'refused during an open request');
  perform pg_temp.act_as(rider2);
  perform accept_moto_request(req);
  perform pg_temp.act_as(admin);
  perform pg_temp.throws(format('select admin_set_account_disabled(%L, true, %L)', rider2, 'test'), 'rider has an open job', 'refused during an open job');

  -- Emergency disable: phone must match; cancels the job, flags it, keeps evidence, logs everything.
  perform pg_temp.throws(format('select admin_emergency_disable_rider(%L, %L, %L)', rider2, 'Unsafe driving reported', '634000000'), 'phone number does not match', 'phone must match');
  perform pg_temp.throws(format('select admin_emergency_disable_rider(%L, %L, %L)', cust, 'x x x', '634380001'), 'riders only', 'emergency is for riders only');
  perform pg_temp.eq(admin_emergency_disable_rider(rider2, 'Unsafe driving reported', '+252 63 438 0012'), req, 'returns the cancelled request');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select status::text from moto_requests where id = req), 'cancelled', 'the job is cancelled');
  perform pg_temp.eq((select cancelled_by from moto_requests where id = req), admin, 'cancelled by the admin');
  perform pg_temp.eq((select review_flagged_at is not null and review_reason = 'Unsafe driving reported' from moto_requests where id = req), true, 'flagged for review with the reason');
  perform pg_temp.eq((select evidence_kept_at is not null from moto_requests where id = req), true, 'evidence kept');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'cancelled' and actor_kind = 'admin'), 1, 'cancel audited as admin');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'review_flagged'), 1, 'review flag audited');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'evidence_kept'), 1, 'evidence kept audited');
  perform pg_temp.eq((select disabled_at is not null and not is_online from profiles where id = rider2), true, 'the rider is disabled and offline');
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'rider_emergency_disabled' and subject_id = rider2
                      and (details ->> 'request_id')::uuid = req), 1, 'emergency logged with the request');

  -- The disabled customer can't send requests or log calls; enabling restores them.
  perform pg_temp.act_as(admin);
  perform admin_set_account_disabled(cust, true, 'Fake requests');
  perform pg_temp.act_as(cust);
  perform pg_temp.throws('select create_moto_request(9.56, 44.065, ''x'', null, null, null, null)', 'account disabled', 'a disabled customer cannot send requests');
  perform pg_temp.throws(format('select log_call(%L)', rider2), 'account disabled', 'a disabled customer cannot log calls');
  perform pg_temp.act_as(admin);
  perform admin_set_account_disabled(cust, false, null);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select disabled_at from profiles where id = cust), null::timestamptz, 'enabled again');
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'account_enabled' and subject_id = cust), 1, 'enable logged');

  -- Delete: phone must match; refused while the flagged request is unresolved; allowed after resolving.
  perform pg_temp.act_as(admin);
  perform pg_temp.throws(format('select admin_delete_account(%L, %L)', rider2, '634380099'), 'phone number does not match', 'delete needs the right phone');
  perform pg_temp.throws(format('select admin_delete_account(%L, %L)', rider2, '0634380012'), 'a flagged request is open', 'refused while flagged');
  perform pg_temp.eq((select count(*)::int from admin_requests(100) where id = req and review_flagged_at is not null), 1, 'the admin list shows the review flag');
  perform pg_temp.eq((select review_reason from admin_request_flag(req)), 'Unsafe driving reported', 'the request page reads the flag');
  perform admin_resolve_dispute(req);
  perform pg_temp.eq((select dispute_resolved_at is not null from moto_requests where id = req), true, 'Mark resolved clears a Jareeye flag too');
  perform admin_delete_account(rider2, '0634380012');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from profiles where id = rider2), 0, 'the account is deleted');
  perform pg_temp.eq((select count(*)::int from moto_requests where id = req), 1, 'its requests stay');
  perform pg_temp.eq((select rider_name_kept from moto_requests where id = req), 'Test rider', 'name kept on the request held as evidence');
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'account_deleted' and subject_id = rider2 and details ? 'role'), 1, 'delete logged');

  -- Support number: default, admins change it, everyone signed in reads it.
  perform pg_temp.act_as(cust2);
  perform pg_temp.eq(support_phone(), '252659740002', 'default support number');
  perform pg_temp.throws(format('select admin_set_support_phone(%L)', '634000000'), 'admins only', 'only admins change it');
  perform pg_temp.act_as(admin);
  perform pg_temp.throws(format('select admin_set_support_phone(%L)', '123'), 'phone is invalid', 'checked');
  perform admin_set_support_phone('063 400 0001');
  perform pg_temp.eq(support_phone(), '252634000001', 'changed (leading 0 accepted)');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from admin_events where event = 'setting_changed' and details ->> 'setting' = 'support_phone'), 1, 'setting change logged');
end $$;
