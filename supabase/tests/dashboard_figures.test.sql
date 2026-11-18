-- Dashboard figures (20261019000000_dashboard_figures.sql): the average accept time (last 7 days, at
-- least 3 accepted, signed-in users only) and the admin-only rider completion rate.

do $$
declare
  c uuid; r1 uuid; r2 uuid; r3 uuid; old uuid;
begin
  c := pg_temp.new_user('252634360001', 'customer');
  delete from moto_requests;

  -- Signed out: refused.
  perform pg_temp.act_as(null, 'anon');
  perform pg_temp.throws('select avg_accept_seconds()', 'permission denied', 'signed-out callers cannot read it');
  perform pg_temp.act_as_owner();

  perform pg_temp.act_as(c);
  perform pg_temp.eq(avg_accept_seconds(), null::integer, 'no accepted requests: no average');
  perform pg_temp.act_as_owner();

  -- Two accepted this week (30 s and 90 s): still too few.
  insert into moto_requests (customer_id, status, pickup_lat, pickup_lng, created_at, accepted_at)
  values (c, 'delivered', 9.56, 44.06, now() - interval '1 day', now() - interval '1 day' + interval '30 seconds'),
         (c, 'delivered', 9.56, 44.06, now() - interval '2 days', now() - interval '2 days' + interval '90 seconds');
  perform pg_temp.act_as(c);
  perform pg_temp.eq(avg_accept_seconds(), null::integer, 'fewer than 3 accepted requests: no average');
  perform pg_temp.act_as_owner();

  -- A third this week (60 s), one older than 7 days (600 s, ignored) and one never accepted (ignored).
  insert into moto_requests (customer_id, status, pickup_lat, pickup_lng, created_at, accepted_at)
  values (c, 'delivered', 9.56, 44.06, now() - interval '3 hours', now() - interval '3 hours' + interval '60 seconds'),
         (c, 'delivered', 9.56, 44.06, now() - interval '9 days', now() - interval '9 days' + interval '600 seconds'),
         (c, 'expired', 9.56, 44.06, now() - interval '1 hour', null);
  perform pg_temp.act_as(c);
  perform pg_temp.eq(avg_accept_seconds(), 60, 'average of the 3 accepted in the last 7 days (30, 90, 60 s)');
  perform pg_temp.act_as_owner();
end $$;

do $$
declare
  admin uuid; c uuid; rider uuid; other uuid; v record;
begin
  admin := pg_temp.new_user('252634360099', 'admin');
  c := pg_temp.new_user('252634360011', 'customer');
  rider := pg_temp.new_rider('252634360012');
  other := pg_temp.new_rider('252634360013');

  -- rider: 3 delivered, 1 cancelled after accepting, 1 still on the way (not counted), 1 cancelled before
  -- anyone accepted (not counted); other rider: 1 delivered (not counted for rider).
  insert into moto_requests (customer_id, rider_id, status, pickup_lat, pickup_lng, created_at, accepted_at)
  values (c, rider, 'delivered', 9.56, 44.06, now() - interval '5 days', now() - interval '5 days'),
         (c, rider, 'delivered', 9.56, 44.06, now() - interval '4 days', now() - interval '4 days'),
         (c, rider, 'delivered', 9.56, 44.06, now() - interval '3 days', now() - interval '3 days'),
         (c, rider, 'cancelled', 9.56, 44.06, now() - interval '2 days', now() - interval '2 days'),
         (c, other, 'delivered', 9.56, 44.06, now() - interval '1 day', now() - interval '1 day');
  insert into moto_requests (customer_id, rider_id, status, pickup_lat, pickup_lng, created_at, accepted_at)
  values (c, rider, 'accepted', 9.56, 44.06, now(), now());
  insert into moto_requests (customer_id, status, pickup_lat, pickup_lng, created_at, cancelled_at)
  values (c, 'cancelled', 9.56, 44.06, now() - interval '6 days', now() - interval '6 days');

  perform pg_temp.act_as(c);
  perform pg_temp.throws(format('select admin_rider_completion(%L)', rider), 'admins only', 'customers cannot read the completion rate');
  perform pg_temp.act_as(rider);
  perform pg_temp.throws(format('select admin_rider_completion(%L)', rider), 'admins only', 'riders cannot read their own completion rate');

  perform pg_temp.act_as(admin);
  select * into v from admin_rider_completion(rider);
  perform pg_temp.eq(v.accepted, 4, 'accepted = finished jobs the rider accepted (open job and never-accepted request left out)');
  perform pg_temp.eq(v.delivered, 3, 'delivered = 3 of those');
  select * into v from admin_rider_completion(other);
  perform pg_temp.eq(v.accepted, 1, 'another rider counts only their own jobs');
  perform pg_temp.act_as_owner();
end $$;
