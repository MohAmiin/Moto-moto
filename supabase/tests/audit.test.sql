-- Audit (20261014000000_smart_jobs.sql): the append-only event log, who sees it, job GPS points,
-- retention and evidence, the audit-letter data, and what happens when an account is deleted.

create function pg_temp.job(p_customer uuid, p_rider uuid) returns uuid language plpgsql as $$
declare v uuid;
begin
  update public.profiles set is_online = false where role = 'rider' and id <> p_rider;
  update public.profiles set is_online = true, lat = 9.5627, lng = 44.0650, last_seen_at = now() where id = p_rider;
  perform pg_temp.act_as(p_customer);
  v := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', 9.5690, 44.0650, 'Hospital', 'Small box');
  perform pg_temp.act_as(p_rider);
  perform accept_moto_request(v);
  perform pg_temp.act_as_owner();
  update moto_requests set accepted_at = now() - interval '5 minutes' where id = v;
  return v;
end;
$$;

do $$
declare
  customer uuid; rider uuid; other_rider uuid; admin uuid; req uuid; req2 uuid; e record; b jsonb; n int;
begin
  customer := pg_temp.new_user('252634320001', 'customer');
  admin := pg_temp.new_user('252634320003', 'admin');
  rider := pg_temp.new_rider('252634320011');
  other_rider := pg_temp.new_rider('252634320012');

  req := pg_temp.job(customer, rider);
  perform pg_temp.eq((select number is not null from moto_requests where id = req), true, 'request has a number');

  -- Rider sends GPS points: only their job, only times after Accept, at most 60.
  perform pg_temp.act_as(rider);
  n := add_job_points(req, jsonb_build_array(
    jsonb_build_object('t', now() - interval '30 seconds', 'lat', 9.5605, 'lng', 44.0650, 'acc', 8),
    jsonb_build_object('t', now() - interval '15 seconds', 'lat', 9.5603, 'lng', 44.0650, 'acc', 9),
    jsonb_build_object('t', now() - interval '1 hour', 'lat', 9.0, 'lng', 44.0, 'acc', 5),
    jsonb_build_object('t', now(), 'lat', 9.5601, 'lng', 44.0650, 'acc', 500)));
  perform pg_temp.eq(n, 2, 'points before Accept and very inaccurate points are dropped');
  perform pg_temp.eq((select count(*)::int from job_points where request_id = req), 2, 'rider on the job reads their points');
  perform pg_temp.act_as(other_rider);
  perform pg_temp.throws(format('select add_job_points(%L, %L)', req, '[]'), 'not found', 'another rider cannot add points');
  perform pg_temp.eq((select count(*)::int from job_points), 0, 'another rider reads no points');
  perform pg_temp.act_as(customer);
  perform pg_temp.eq((select count(*)::int from job_points), 0, 'the customer reads no points');
  perform pg_temp.eq((select count(*)::int from request_events), 0, 'the customer reads no audit events');
  perform pg_temp.throws($q$select admin_request_timeline(gen_random_uuid())$q$, 'admins only', 'customers cannot read a timeline');
  perform pg_temp.throws($q$select admin_audit_bundle(gen_random_uuid())$q$, 'admins only', 'customers cannot read a letter');
  perform pg_temp.throws($q$insert into request_events (request_id, event, actor_kind) values (gen_random_uuid(), 'x', 'system')$q$,
                         'permission denied', 'nobody writes events directly');
  perform pg_temp.act_as(rider);
  perform pg_temp.eq((select count(*)::int from request_events), 0, 'riders read no audit events');

  -- The job runs: pickup (auto), call, delivery, the customer's No, rating.
  perform advance_job(req, 'picked_up', true, 9.5602, 44.0650);
  perform log_customer_call(req);
  perform pg_temp.act_as_owner();
  update moto_requests set picked_up_at = now() - interval '5 minutes' where id = req;
  perform pg_temp.act_as(rider);
  perform advance_job(req, 'delivered', false, 9.5688, 44.0650, 1.2);
  perform pg_temp.eq(add_job_points(req, jsonb_build_array(jsonb_build_object('t', now() + interval '5 minutes', 'lat', 9.56, 'lng', 44.06))),
                     0, 'no points from after the job ended');
  perform pg_temp.act_as(customer);
  perform confirm_arrival(req, false);
  perform rate_request(req, 2);

  perform pg_temp.act_as(admin);
  perform pg_temp.eq(
    (select array_agg(event order by at, id) from admin_request_timeline(req)),
    array['requested', 'offered', 'accepted', 'picked_up', 'call_customer', 'delivered', 'distance_recorded', 'arrival_no', 'rated'],
    'every step is in the timeline, in order');
  select * into e from admin_request_timeline(req) where event = 'picked_up';
  perform pg_temp.eq(e.actor_kind, 'auto', 'auto pickup recorded as auto');
  perform pg_temp.eq(e.rider_lat is not null and e.rider_pos_at is not null, true, 'rider position recorded with its time');
  select * into e from admin_request_timeline(req) where event = 'delivered';
  perform pg_temp.eq(e.actor_kind, 'rider', 'tapped delivery recorded as rider');
  perform pg_temp.eq(abs(e.rider_lat - 9.5688) < 0.0001, true, 'position at delivery is the one sent with it');
  perform pg_temp.eq((select details->>'stars' from admin_request_timeline(req) where event = 'rated'), '2', 'stars in the rating event');

  b := admin_audit_bundle(req);
  perform pg_temp.eq(b->'customer'->>'phone', '252634320001', 'letter has the customer number');
  perform pg_temp.eq(b->'rider'->>'phone', '252634320011', 'letter has the rider number');
  perform pg_temp.eq(jsonb_array_length(b->'points'), 2, 'letter has the route points');
  perform pg_temp.eq(b->>'calls_from_rider', '1', 'letter counts calls from the app');
  perform admin_log_letter(req, 'x.pdf');
  perform pg_temp.eq((select event from admin_request_timeline(req) order by at desc, id desc limit 1), 'letter_created', 'letter logged');

  -- Append-only, even for the database owner.
  perform pg_temp.act_as_owner();
  perform pg_temp.throws(format('update request_events set event = %L where request_id = %L', 'x', req), 'append-only', 'events cannot be edited');
  perform pg_temp.throws(format('delete from request_events where request_id = %L', req), 'append-only', 'events cannot be deleted');
  perform pg_temp.throws('truncate request_events', 'append-only', 'events cannot be truncated');

  -- Retention: old points go, unless the request is flagged and unresolved, or kept.
  update job_points set at = now() - interval '40 days' where request_id = req;
  perform purge_job_points();
  perform pg_temp.eq((select count(*)::int from job_points where request_id = req), 2, 'flagged request keeps its points');

  -- Flagged: neither the customer nor the rider can delete their account.
  perform pg_temp.act_as(customer);
  perform pg_temp.throws('select delete_my_account()', 'flagged request is open', 'customer on a flagged request cannot delete');
  perform pg_temp.act_as(rider);
  perform pg_temp.throws('select delete_my_account()', 'flagged request is open', 'rider on a flagged request cannot delete');

  -- Admin keeps the evidence, then resolves the flag: points stay while kept.
  perform pg_temp.act_as(admin);
  perform admin_keep_evidence(req, true);
  perform admin_resolve_dispute(req);
  perform pg_temp.act_as_owner();
  perform purge_job_points();
  perform pg_temp.eq((select count(*)::int from job_points where request_id = req), 2, 'kept evidence keeps its points');

  -- Customer deletes their account while evidence is kept: request stays with the name and number.
  perform pg_temp.act_as(customer);
  perform delete_my_account();
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select customer_id from moto_requests where id = req), null::uuid, 'request unlinked from the deleted account');
  perform pg_temp.eq((select customer_phone_kept from moto_requests where id = req), '252634320001', 'number kept (evidence held)');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'customer_account_deleted'), 1, 'deletion logged');

  -- Released: still kept for the retention days from release, then purged.
  perform pg_temp.act_as(admin);
  perform admin_keep_evidence(req, false);
  perform pg_temp.act_as_owner();
  perform purge_job_points();
  perform pg_temp.eq((select count(*)::int from job_points where request_id = req), 2, 'retention restarts at release');
  update moto_requests set evidence_released_at = now() - interval '31 days', dispute_resolved_at = now() - interval '31 days' where id = req;
  perform purge_job_points();
  perform pg_temp.eq((select count(*)::int from job_points where request_id = req), 0, 'purged 30 days after release');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req) > 10, true, 'events stay forever');

  -- A normal request: the rider deletes their account, no evidence held: no name or number kept.
  customer := pg_temp.new_user('252634320002', 'customer');
  req2 := pg_temp.job(customer, other_rider);
  perform pg_temp.act_as(other_rider);
  perform advance_job(req2, 'picked_up');
  perform pg_temp.act_as_owner();
  update moto_requests set picked_up_at = now() - interval '5 minutes' where id = req2;
  perform pg_temp.act_as(other_rider);
  perform advance_job(req2, 'delivered');
  perform delete_my_account();
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select rider_id from moto_requests where id = req2), null::uuid, 'rider unlinked');
  perform pg_temp.eq((select rider_phone_kept from moto_requests where id = req2), null::text, 'no number kept without evidence');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req2 and event = 'rider_account_deleted'), 1, 'rider deletion logged');
  perform pg_temp.act_as(admin);
  perform pg_temp.eq((select rider_name from admin_requests(50) where id = req2), null::text, 'admin list shows no name for the deleted rider');
  perform pg_temp.act_as_owner();
end $$;
