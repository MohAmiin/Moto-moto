-- Retention (20261026000000_retention.sql): unlinked requests and staff logs go after 2 years, payment
-- records after 5; nothing under review or kept as evidence is deleted; the logs stay append-only otherwise.

-- A request with the given people and timestamps, inserted directly (as the database owner).
create function pg_temp.req(p_customer uuid, p_rider uuid, p_at timestamptz) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into moto_requests (customer_id, rider_id, status, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
                             created_at, expired_at)
  values (p_customer, p_rider, 'expired', 9.56, 44.065, 9.569, 44.065, p_at, p_at + interval '5 minutes')
  returning id into v;
  return v;
end;
$$;

do $$
declare
  customer uuid; rider uuid;
  old_gone uuid; recent_gone uuid; disputed uuid; evidence uuid; flagged uuid; resolved uuid; linked uuid;
  linked_recent uuid; linked_review uuid;
  result jsonb; n int;
  y3 timestamptz := now() - interval '3 years';
begin
  perform pg_temp.act_as_owner();
  customer := pg_temp.new_user('252634320001', 'customer');
  rider := pg_temp.new_rider('252634320011');

  -- Requests nobody is linked to any more (both accounts deleted).
  old_gone := pg_temp.req(null, null, y3);
  recent_gone := pg_temp.req(null, null, now() - interval '1 year');
  disputed := pg_temp.req(null, null, y3);
  update moto_requests set customer_disputed_at = y3 + interval '1 hour' where id = disputed;
  evidence := pg_temp.req(null, null, y3);
  update moto_requests set evidence_kept_at = y3 + interval '1 hour' where id = evidence;
  flagged := pg_temp.req(null, null, y3);
  update moto_requests set review_flagged_at = y3 + interval '1 hour' where id = flagged;
  resolved := pg_temp.req(null, null, y3);
  update moto_requests set customer_disputed_at = y3 + interval '1 hour', dispute_resolved_at = y3 + interval '2 days' where id = resolved;
  -- Old, but the customer's account still exists: it's in their history.
  linked := pg_temp.req(customer, null, y3);
  -- Linked to the rider: recent, and old but under review.
  linked_recent := pg_temp.req(null, rider, now() - interval '1 year');
  linked_review := pg_temp.req(null, rider, y3);
  update moto_requests set customer_disputed_at = y3 + interval '1 hour' where id = linked_review;
  insert into request_events (request_id, event, actor_kind, at)
  values (linked, 'test_step', 'system', y3), (linked_recent, 'test_step', 'system', now() - interval '1 year'),
         (linked_review, 'test_step', 'system', y3);
  insert into job_points (request_id, at, lat, lng)
  values (linked, y3, 9.56, 44.065), (linked_recent, now() - interval '1 year', 9.56, 44.065), (linked_review, y3, 9.56, 44.065);

  -- Step history and GPS points of the old request.
  insert into request_events (request_id, event, actor_kind, at) values (old_gone, 'test_step', 'system', y3);
  insert into job_points (request_id, at, lat, lng) values (old_gone, y3, 9.56, 44.065);
  -- A call tap that pointed at it stays, unlinked.
  insert into customer_calls (rider_id, customer_id, request_id) values (rider, customer, old_gone);

  -- Staff logs and payments, old and recent.
  insert into admin_events (event, actor_kind, at) values ('old_event', 'system', y3), ('recent_event', 'system', now() - interval '1 year');
  insert into phone_changes (old_phone, new_phone, changed_at) values ('252630000001', '252630000002', y3), ('252630000003', '252630000004', now() - interval '1 year');
  insert into membership_payments (kind, amount_usd, method, period_start, period_end, confirmed_at)
  values ('payment', 6, 'cash', now() - interval '6 years', now() - interval '6 years' + interval '30 days', now() - interval '6 years'),
         ('payment', 6, 'cash', now() - interval '4 years', now() - interval '4 years' + interval '30 days', now() - interval '4 years');

  -- Outside the retention job the logs stay append-only.
  perform pg_temp.throws(format('delete from request_events where request_id = %L', old_gone), 'append-only', 'request_events: no delete outside the job');
  perform pg_temp.throws($q$update admin_events set event = 'x'$q$, 'append-only', 'admin_events: no update');

  -- Customers can't run the job.
  perform pg_temp.act_as(customer);
  perform pg_temp.throws('select public.purge_old_records()', 'permission denied', 'customers cannot purge');
  perform pg_temp.act_as_owner();

  result := purge_old_records();

  -- Old, unlinked: deleted with its steps and points.
  perform pg_temp.eq((select count(*) from moto_requests where id = old_gone), 0::bigint, 'old unlinked request deleted');
  perform pg_temp.eq((select count(*) from request_events where request_id = old_gone), 0::bigint, 'its step history deleted');
  perform pg_temp.eq((select count(*) from job_points where request_id = old_gone), 0::bigint, 'its GPS points deleted');
  perform pg_temp.eq((select count(*) from customer_calls where customer_id = customer and request_id is null), 1::bigint, 'call tap kept, unlinked');
  perform pg_temp.eq((select count(*) from moto_requests where id = resolved), 0::bigint, 'old request with a resolved dispute deleted');

  -- Kept: recent, under review, evidence, still linked.
  perform pg_temp.eq((select count(*) from moto_requests where id = recent_gone), 1::bigint, 'recent unlinked request kept');
  perform pg_temp.eq((select count(*) from moto_requests where id = disputed), 1::bigint, 'open dispute kept');
  perform pg_temp.eq((select count(*) from moto_requests where id = evidence), 1::bigint, 'request kept as evidence kept');
  perform pg_temp.eq((select count(*) from moto_requests where id = flagged), 1::bigint, 'flagged for review kept');
  perform pg_temp.eq((select count(*) from moto_requests where id = linked), 1::bigint, 'old request still linked to a customer kept');
  perform pg_temp.eq((select count(*) from request_events where request_id = disputed) > 0, true, 'history of a request under review kept');

  -- Step history and GPS points: 2 years for every request, linked or not; the request itself stays.
  perform pg_temp.eq((select count(*) from request_events where request_id = linked), 0::bigint, 'old step history of a linked request deleted');
  perform pg_temp.eq((select count(*) from job_points where request_id = linked), 0::bigint, 'old GPS points of a linked request deleted');
  perform pg_temp.eq((select customer_id from moto_requests where id = linked), customer, 'the linked request stays in the customer''s history');
  perform pg_temp.eq((select count(*) from request_events where request_id = linked_recent and event = 'test_step'), 1::bigint, 'recent step history kept');
  perform pg_temp.eq((select count(*) from job_points where request_id = linked_recent), 1::bigint, 'recent GPS points kept');
  perform pg_temp.eq((select count(*) from request_events where request_id = linked_review and event = 'test_step'), 1::bigint, 'step history under review kept');
  perform pg_temp.eq((select count(*) from job_points where request_id = linked_review), 1::bigint, 'GPS points under review kept');
  perform pg_temp.eq((select rider_id from moto_requests where id = linked_review), rider, 'request under review stays linked');

  -- Logs and payments.
  perform pg_temp.eq((select count(*) from admin_events where event = 'old_event'), 0::bigint, 'admin log older than 2 years deleted');
  perform pg_temp.eq((select count(*) from admin_events where event = 'recent_event'), 1::bigint, 'recent admin log kept');
  perform pg_temp.eq((select count(*) from phone_changes where old_phone = '252630000001'), 0::bigint, 'old phone change deleted');
  perform pg_temp.eq((select count(*) from phone_changes where old_phone = '252630000003'), 1::bigint, 'recent phone change kept');
  perform pg_temp.eq((select count(*) from membership_payments where confirmed_at < now() - interval '5 years'), 0::bigint, 'payment older than 5 years deleted');
  perform pg_temp.eq((select count(*) from membership_payments where confirmed_at between now() - interval '5 years' and now() - interval '3 years'), 1::bigint, '4-year-old payment kept');

  perform pg_temp.eq((result ->> 'requests')::int, 2, 'job reports 2 requests');

  -- The exception ends with the job: deletes are refused again afterwards.
  perform pg_temp.throws(format('delete from request_events where request_id = %L', disputed), 'append-only', 'append-only again after the job');

  -- Running it again deletes nothing more.
  result := purge_old_records();
  perform pg_temp.eq((result ->> 'requests')::int, 0, 'second run: nothing left to delete');
end $$;
