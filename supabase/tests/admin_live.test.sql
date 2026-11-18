-- Admin "Live" (20261017000000_admin_live.sql): admin only, rider statuses, positions only while
-- reporting, customers' last activity and open requests, and the counts.

do $$
declare
  admin uuid; on_job uuid; online uuid; busy uuid; silent uuid; offline uuid; pending uuid;
  c_req uuid; c_today uuid; c_old uuid; req uuid; v jsonb; r jsonb;
begin
  admin := pg_temp.new_user('252634350099', 'admin');
  on_job := pg_temp.new_rider('252634350011');
  online := pg_temp.new_rider('252634350012');
  busy := pg_temp.new_rider('252634350013');
  silent := pg_temp.new_rider('252634350014');
  offline := pg_temp.new_rider('252634350015');
  pending := pg_temp.new_user('252634350016', 'rider');
  insert into rider_applications (user_id, plate, district) values (pending, 'P1', 'Koodbuur');
  c_req := pg_temp.new_user('252634350021', 'customer');
  c_today := pg_temp.new_user('252634350022', 'customer');
  c_old := pg_temp.new_user('252634350023', 'customer');
  update profiles set is_online = false where role = 'rider';

  -- A customer's request taken by on_job (the only rider online when it was made).
  update profiles set is_online = true, lat = 9.5610, lng = 44.0650, last_seen_at = now() where id = on_job;
  perform pg_temp.act_as(c_req);
  req := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', null, null, null, null);
  perform pg_temp.act_as(on_job);
  perform accept_moto_request(req);
  perform pg_temp.act_as_owner();

  update profiles set is_online = true, lat = 9.5620, lng = 44.0660, last_seen_at = now() - interval '1 minute' where id = online;
  update profiles set is_online = true, lat = 9.5630, lng = 44.0670, last_seen_at = now(), busy_until = now() + interval '20 minutes' where id = busy;
  update profiles set is_online = true, lat = 9.5640, lng = 44.0680, last_seen_at = now() - interval '30 minutes' where id = silent;
  update profiles set is_online = false, lat = null, lng = null, last_seen_at = now() - interval '2 days' where id = offline;
  update auth.users set last_sign_in_at = now() - interval '1 hour' where id = c_today;
  update auth.users set last_sign_in_at = now() - interval '9 days' where id = c_old;
  insert into auth.sessions (user_id, updated_at) values (c_old, now() - interval '8 days');

  -- Only admins.
  perform pg_temp.act_as(c_req);
  perform pg_temp.throws('select admin_live()', 'admins only', 'customers cannot see Live');
  perform pg_temp.act_as(online);
  perform pg_temp.throws('select admin_live()', 'admins only', 'riders cannot see Live');

  perform pg_temp.act_as(admin);
  v := admin_live();

  -- Riders: approved only, with the right status; positions only while reporting.
  perform pg_temp.eq(jsonb_array_length(v->'riders'), 5, 'approved riders only (pending left out)');
  select e into r from jsonb_array_elements(v->'riders') e where e->>'id' = on_job::text;
  perform pg_temp.eq(r->>'status', 'on_job', 'rider with an accepted request is on a job');
  perform pg_temp.eq(r->>'job_request_id', req::text, 'with the request');
  select e into r from jsonb_array_elements(v->'riders') e where e->>'id' = busy::text;
  perform pg_temp.eq(r->>'status', 'on_job', '"I''m on a delivery" counts as on a job');
  perform pg_temp.eq(r->>'manual_busy', 'true', 'marked as manual');
  select e into r from jsonb_array_elements(v->'riders') e where e->>'id' = online::text;
  perform pg_temp.eq(r->>'status', 'online', 'reporting rider is online');
  perform pg_temp.eq(r->>'lat' is not null, true, 'online rider has a position');
  select e into r from jsonb_array_elements(v->'riders') e where e->>'id' = silent::text;
  perform pg_temp.eq(r->>'status', 'not_reporting', 'online but silent 30 min is not reporting');
  perform pg_temp.eq(r->'lat', 'null'::jsonb, 'no position when not reporting');
  select e into r from jsonb_array_elements(v->'riders') e where e->>'id' = offline::text;
  perform pg_temp.eq(r->>'status', 'offline', 'offline rider');
  perform pg_temp.eq((v->'riders'->0->>'status'), 'on_job', 'on-job riders listed first');

  -- Customers: open request, last activity, order.
  select e into r from jsonb_array_elements(v->'customers') e where e->>'id' = c_req::text;
  perform pg_temp.eq(r->>'open_request_id', req::text, 'customer with an open request');
  perform pg_temp.eq(r->>'last_active_at' is not null, true, 'a request counts as activity');
  select e into r from jsonb_array_elements(v->'customers') e where e->>'id' = c_old::text;
  perform pg_temp.eq(r->'open_request_id', 'null'::jsonb, 'no open request');
  perform pg_temp.eq((r->>'last_active_at')::timestamptz > now() - interval '8 days 1 minute', true, 'session refresh counts as activity');
  perform pg_temp.eq(v->'customers'->-1->>'id', c_old::text, 'least recently active last');

  -- Counts.
  perform pg_temp.eq((v->'counts'->>'riders_online')::int, 3, 'riders online (online + on a job)');
  perform pg_temp.eq((v->'counts'->>'riders_on_job')::int, 2, 'riders on a job');
  perform pg_temp.eq((v->'counts'->>'open_requests')::int, 1, 'open requests');
  perform pg_temp.eq((v->'counts'->>'customers_active_today')::int >= 1, true, 'customers active today');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from jsonb_array_elements(v->'customers') e where e->>'id' = c_old::text
                      and (e->>'last_active_at')::timestamptz >= hargeisa_today_start()), 0, 'old customer not active today');
end $$;
