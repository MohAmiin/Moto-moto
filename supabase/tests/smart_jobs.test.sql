-- Smart jobs (20261014000000_smart_jobs.sql): optional drop-off, GPS auto-confirm rules, "Did it arrive?",
-- distance, rider Call taps, history and My stats. 0.009° of latitude is about 1 km.

create function pg_temp.place(p_id uuid, p_km_north double precision) returns void language sql as $$
  update public.profiles set is_online = true, lat = 9.5600 + p_km_north * 0.009, lng = 44.0650, last_seen_at = now(), busy_until = null
  where id = p_id;
$$;

-- A request accepted by the rider; with or without a drop-off (1 km north of the pickup).
create function pg_temp.job(p_customer uuid, p_rider uuid, p_dropoff boolean) returns uuid language plpgsql as $$
declare v uuid;
begin
  update public.profiles set is_online = false where role = 'rider' and id <> p_rider;
  perform pg_temp.place(p_rider, 0.3);
  perform pg_temp.act_as(p_customer);
  if p_dropoff then
    v := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', 9.5690, 44.0650, 'Hospital', null);
  else
    v := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', null, null, 'ignored', '');
  end if;
  perform pg_temp.act_as(p_rider);
  perform pg_temp.eq(accept_moto_request(v), 'ok', 'rider accepts');
  perform pg_temp.act_as_owner();
  update moto_requests set accepted_at = now() - interval '5 minutes', created_at = now() - interval '6 minutes' where id = v;
  return v;
end;
$$;

do $$
declare
  customer uuid; rider uuid; other uuid; admin uuid; req uuid; r moto_requests; h record; s jsonb;
begin
  customer := pg_temp.new_user('252634310001', 'customer');
  other := pg_temp.new_user('252634310002', 'customer');
  admin := pg_temp.new_user('252634310003', 'admin');
  rider := pg_temp.new_rider('252634310011');

  -- 1. Pickup only.
  req := pg_temp.job(customer, rider, false);
  select * into r from moto_requests where id = req;
  perform pg_temp.eq(r.dropoff_lat, null::double precision, 'no drop-off stored');
  perform pg_temp.eq(r.dropoff_label, null::text, 'no drop-off label without a drop-off point');
  perform pg_temp.eq(request_summary(r, 'en'), 'Jigjiga Yar', 'push text has no arrow without a drop-off');
  perform pg_temp.act_as(customer);
  perform pg_temp.throws($q$select create_moto_request(9.56, 44.065, 'x', 9.57, null, 'y', null)$q$, 'drop-off is invalid', 'half a drop-off is refused');
  perform pg_temp.act_as(rider);
  perform pg_temp.eq((select trip_km from my_request_offers() where request_id = req), null::double precision, 'offer has no trip length');

  -- Auto pickup: refused far from the pickup, accepted near it.
  perform pg_temp.throws(format('select advance_job(%L, %L, true, 9.5700, 44.0650)', req, 'picked_up'), 'not at the stop', 'auto pickup 1 km away refused');
  perform pg_temp.throws(format('select advance_job(%L, %L, true)', req, 'picked_up'), 'not at the stop', 'auto pickup without a position refused');
  perform pg_temp.eq(advance_job(req, 'picked_up', true, 9.5603, 44.0650), 'ok', 'auto pickup 33 m away');
  perform pg_temp.eq(advance_job(req, 'picked_up'), 'already', 'a second pickup tap is harmless');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select picked_up_by from moto_requests where id = req), 'auto', 'pickup recorded as automatic');
  update moto_requests set picked_up_at = now() - interval '10 minutes' where id = req;

  -- No drop-off: never auto-delivered; the rider's stop asks the customer; Yes delivers.
  perform pg_temp.act_as(rider);
  perform pg_temp.throws(format('select advance_job(%L, %L, true, 9.5700, 44.0650)', req, 'delivered'), 'needs a tap', 'no auto delivery without a drop-off');
  perform report_job_stop(req);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select arrival_asked_at is not null from moto_requests where id = req), true, 'stop recorded, customer asked');
  perform pg_temp.act_as(other);
  perform pg_temp.throws(format('select confirm_arrival(%L, true)', req), 'not found', 'another customer cannot answer');
  perform pg_temp.act_as(customer);
  perform pg_temp.eq(confirm_arrival(req, false), 'noted', 'Not yet changes nothing');
  perform pg_temp.eq((select status::text from moto_requests where id = req), 'picked_up', 'still picked up');
  perform pg_temp.eq(confirm_arrival(req, true), 'delivered', 'Yes delivers it');
  perform pg_temp.act_as_owner();
  select * into r from moto_requests where id = req;
  perform pg_temp.eq(r.delivered_by, 'customer', 'delivered by the customer');
  perform pg_temp.eq(r.distance_km, null::numeric, 'no estimate without a drop-off');
  perform pg_temp.act_as(rider);
  perform report_job_distance(req, 2.345);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select distance_km from moto_requests where id = req), 2.35, 'rider sends the measured distance afterwards');
  perform pg_temp.eq((select distance_source from moto_requests where id = req), 'gps', 'measured');

  -- 2. With a drop-off: auto delivery near it, distance from the phone; "too soon" guard.
  req := pg_temp.job(customer, rider, true);
  perform pg_temp.act_as(rider);
  perform pg_temp.eq(advance_job(req, 'picked_up'), 'ok', 'tap pickup');
  perform pg_temp.throws(format('select advance_job(%L, %L, true, 9.5690, 44.0650)', req, 'delivered'), 'too soon', 'auto delivery within a minute of pickup refused');
  perform pg_temp.act_as_owner();
  update moto_requests set picked_up_at = now() - interval '8 minutes' where id = req;
  perform pg_temp.act_as(rider);
  perform log_customer_call(req);
  perform pg_temp.eq(advance_job(req, 'delivered', true, 9.5691, 44.0651, 1.84), 'ok', 'auto delivery at the drop-off');
  perform pg_temp.act_as_owner();
  select * into r from moto_requests where id = req;
  perform pg_temp.eq(r.delivered_by, 'auto', 'delivered automatically');
  perform pg_temp.eq(r.distance_km, 1.84, 'distance from the phone');

  -- Did it arrive? No → flagged for admins; answering again changes nothing.
  perform pg_temp.act_as(customer);
  perform pg_temp.eq(confirm_arrival(req, false), 'disputed', 'No flags it');
  perform pg_temp.eq(confirm_arrival(req, true), 'disputed', 'the first answer stands');
  perform pg_temp.act_as(admin);
  perform pg_temp.eq((select a.id from admin_requests(10) a limit 1), req, 'unresolved flag listed first for admins');
  perform admin_resolve_dispute(req);
  perform pg_temp.eq((select a.dispute_resolved_at is not null from admin_requests(10) a where a.id = req), true, 'admin resolves it');
  perform pg_temp.act_as(customer);
  perform pg_temp.throws($q$select admin_resolve_dispute(gen_random_uuid())$q$, 'admins only', 'customers cannot resolve');

  -- 3. Delivered by tap without a phone distance: straight-line estimate.
  req := pg_temp.job(customer, rider, true);
  perform pg_temp.act_as(rider);
  perform update_request_status(req, 'picked_up');
  perform update_request_status(req, 'delivered');
  perform pg_temp.act_as_owner();
  select * into r from moto_requests where id = req;
  perform pg_temp.eq(r.delivered_by, 'rider', 'old call still works as a tap');
  perform pg_temp.eq(r.distance_source, 'estimate', 'estimate when the phone sent nothing');
  perform pg_temp.eq(r.distance_km between 0.95 and 1.05, true, 'estimate is the 1 km straight line');
  perform pg_temp.act_as(customer);
  perform pg_temp.eq(confirm_arrival(req, true), 'confirmed', 'Yes recorded');

  -- History and stats.
  perform pg_temp.act_as(customer);
  perform pg_temp.eq((select count(*)::int from my_request_history()), 3, 'customer sees their 3 requests');
  select * into h from my_request_history() where id = req;
  perform pg_temp.eq(h.other_name, 'Test rider', 'customer sees the rider name');
  s := my_stats(null);
  perform pg_temp.eq(s->>'sent', '3', 'customer: sent');
  perform pg_temp.eq(s->>'delivered', '3', 'customer: delivered');
  perform pg_temp.eq(s->>'riders', '1', 'customer: one rider used');
  perform pg_temp.eq(s->>'top_rider_name', 'Test rider', 'customer: most-used rider');
  perform pg_temp.eq((my_stats(now() + interval '1 hour'))->>'sent', '0', 'period filter');
  perform pg_temp.act_as(other);
  perform pg_temp.eq((select count(*)::int from my_request_history()), 0, 'others see nothing');
  perform pg_temp.act_as(rider);
  perform pg_temp.eq((select count(*)::int from my_request_history()), 3, 'rider sees their 3 jobs');
  s := my_stats(null);
  perform pg_temp.eq(s->>'delivered', '3', 'rider: delivered');
  perform pg_temp.eq((s->>'distance_km')::numeric, round(2.35 + 1.84 + (select distance_km from moto_requests where id = req), 1), 'rider: distance');
  perform pg_temp.eq(s->>'distance_estimated', '1', 'rider: one estimate');
  perform pg_temp.eq(s->>'customers', '1', 'rider: one customer');
  perform pg_temp.eq(s->>'calls', '1', 'rider: calls from the app');
  perform pg_temp.eq((select count(*)::int from job_settings()), 1, 'riders can read the prompt timings');
  perform pg_temp.eq((select away_m from job_settings()), 300, 'default: 300 m away before the no-drop-off prompt');
  perform pg_temp.throws($q$select admin_set_job_settings(60, 60, 300, 300, 120, 300, 30)$q$, 'admins only', 'riders cannot change timings');
  perform pg_temp.act_as(admin);
  perform admin_set_job_settings(70, 60, 240, 400, 150, 600, 30);
  perform pg_temp.eq((select snooze_seconds from job_settings()), 600, 'admin changes the snooze');
  perform pg_temp.act_as_owner();
end $$;
