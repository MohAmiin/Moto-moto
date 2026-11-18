-- Past requests by role (20261015000000_history_by_role.sql): riders see only their jobs, customers only
-- their requests, and an account that switches from customer to rider no longer sees its old requests
-- in the list (they stay in the database).

create function pg_temp.delivered_job(p_customer uuid, p_rider uuid) returns uuid language plpgsql as $$
declare v uuid;
begin
  update public.profiles set is_online = false where role = 'rider' and id <> p_rider;
  update public.profiles set is_online = true, lat = 9.5627, lng = 44.0650, last_seen_at = now(), busy_until = null where id = p_rider;
  perform pg_temp.act_as(p_customer);
  v := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', null, null, null, null);
  perform pg_temp.act_as(p_rider);
  perform accept_moto_request(v);
  perform advance_job(v, 'picked_up');
  perform pg_temp.act_as_owner();
  update moto_requests set picked_up_at = now() - interval '5 minutes' where id = v;
  perform pg_temp.act_as(p_rider);
  perform advance_job(v, 'delivered');
  perform pg_temp.act_as_owner();
  return v;
end;
$$;

do $$
declare
  switcher uuid; other_customer uuid; rider uuid; admin uuid; old_req uuid; job uuid; h record;
begin
  switcher := pg_temp.new_user('252634330001', 'customer');
  other_customer := pg_temp.new_user('252634330002', 'customer');
  admin := pg_temp.new_user('252634330003', 'admin');
  rider := pg_temp.new_rider('252634330011');

  -- As a customer: their own request, with the rider's name.
  old_req := pg_temp.delivered_job(switcher, rider);
  perform pg_temp.act_as(switcher);
  perform pg_temp.eq((select array_agg(id) from my_request_history()), array[old_req], 'customer sees their request');
  perform pg_temp.eq((select other_name from my_request_history()), 'Test rider', 'customer sees the rider name');

  -- The rider sees the job, with the customer's name; other customers see nothing.
  perform pg_temp.act_as(rider);
  perform pg_temp.eq((select array_agg(id) from my_request_history()), array[old_req], 'rider sees the job');
  perform pg_temp.eq((select other_name from my_request_history()), 'Test customer', 'rider sees the customer name');
  perform pg_temp.act_as(other_customer);
  perform pg_temp.eq((select count(*)::int from my_request_history()), 0, 'another customer sees nothing');
  perform pg_temp.act_as(admin);
  perform pg_temp.eq((select count(*)::int from my_request_history()), 0, 'admins get no list here');

  -- The customer becomes a rider (as done on staging): old requests leave the list, not the database.
  perform pg_temp.act_as_owner();
  update profiles set role = 'rider' where id = switcher;
  insert into rider_applications (user_id, plate, district, status) values (switcher, 'TEST', 'Koodbuur', 'approved');
  perform pg_temp.act_as(switcher);
  perform pg_temp.eq((select count(*)::int from my_request_history()), 0, 'old customer requests are not shown as jobs');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from moto_requests where customer_id = switcher), 1, 'old request still stored');

  -- Their first job as a rider shows, with the customer's name.
  job := pg_temp.delivered_job(other_customer, switcher);
  perform pg_temp.act_as(switcher);
  perform pg_temp.eq((select array_agg(id) from my_request_history()), array[job], 'only the new job is listed');
  select * into h from my_request_history();
  perform pg_temp.eq(h.other_name, 'Test customer', 'job shows the customer');
  perform pg_temp.act_as_owner();
end $$;
