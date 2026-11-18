-- Receiver name and phone (20261020000000_receiver.sql): who may set and read it, when the rider sees it,
-- the audit events, "Call receiver" taps, and removal when the customer deletes their account.

do $$
declare
  admin uuid; cust uuid; other uuid; rider uuid; req uuid; req2 uuid; v record; n int;
begin
  admin := pg_temp.new_user('252634370099', 'admin');
  cust := pg_temp.new_user('252634370001', 'customer');
  other := pg_temp.new_user('252634370002', 'customer');
  rider := pg_temp.new_rider('252634370011');
  update profiles set is_online = false where role = 'rider';
  update profiles set is_online = true, lat = 9.5610, lng = 44.0650, last_seen_at = now() where id = rider;

  perform pg_temp.act_as(cust);
  req := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', null, null, null, null);

  -- Setting it: own open request only, valid Somaliland number.
  perform pg_temp.throws(format('select set_request_receiver(%L, %L, %L)', req, 'Amina', '12345'), 'receiver phone is invalid', 'a short number is refused');
  perform set_request_receiver(req, '  Amina  ', '63 412 3456');
  perform pg_temp.act_as(other);
  perform pg_temp.throws(format('select set_request_receiver(%L, %L, %L)', req, 'X', '634000000'), 'request not found', 'another customer cannot set it');
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 0, 'another customer cannot read it');

  -- Nobody reads the table directly.
  perform pg_temp.act_as(cust);
  perform pg_temp.throws('select * from request_receivers', 'permission denied', 'no direct table access for customers');
  select * into v from request_receiver(req);
  perform pg_temp.eq(v.name, 'Amina', 'the customer reads the name (trimmed)');
  perform pg_temp.eq(v.phone, '252634123456', 'stored as 252 + 9 digits');

  -- The rider: not before accepting, yes during the job.
  perform pg_temp.act_as(rider);
  perform pg_temp.throws('select * from request_receivers', 'permission denied', 'no direct table access for riders');
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 0, 'an offered rider does not see it before accepting');
  perform pg_temp.throws(format('select log_customer_call(%L, %L)', req, 'receiver'), 'request not found', 'no receiver call before accepting');
  perform accept_moto_request(req);
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 1, 'the assigned rider sees it during the job');
  perform log_customer_call(req, 'receiver');
  perform log_customer_call(req);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from customer_calls where request_id = req and target = 'receiver'), 1, 'receiver call tap counted');
  perform pg_temp.eq((select count(*)::int from customer_calls where request_id = req), 2, 'both taps count as calls from the app');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'call_receiver'), 1, 'receiver call in the audit trail');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'receiver_added' and actor_kind = 'customer' and actor_id = cust), 1, 'who added it is recorded');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and details::text like '%Amina%'), 0, 'the audit trail does not copy the name');

  -- Changing it is recorded too.
  perform pg_temp.act_as(cust);
  perform set_request_receiver(req, 'Amina Ali', null);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'receiver_changed'), 1, 'a change is recorded');

  -- After delivery: hidden from the rider, still visible to the customer and admins; can't be changed.
  update moto_requests set status = 'delivered', picked_up_at = now(), delivered_at = now() where id = req;
  perform pg_temp.act_as(rider);
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 0, 'hidden from the rider after delivery');
  perform pg_temp.throws(format('select log_customer_call(%L, %L)', req, 'receiver'), 'no receiver to call', 'no receiver call after delivery');
  perform pg_temp.act_as(admin);
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 1, 'admins see it');
  perform pg_temp.eq((admin_audit_bundle(req) -> 'receiver' ->> 'name'), 'Amina Ali', 'the audit letter data includes the receiver');
  perform pg_temp.eq((admin_audit_bundle(req) ->> 'calls_to_receiver')::int, 1, 'the audit letter data counts receiver calls');
  perform pg_temp.act_as(cust);
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 1, 'the customer still sees it');
  perform pg_temp.throws(format('select set_request_receiver(%L, %L, %L)', req, 'B', null), 'request is closed', 'cannot change a closed request');

  -- A second request held as evidence ("didn't arrive" flag, unresolved).
  req2 := create_moto_request(9.5600, 44.0650, 'Jigjiga Yar', null, null, null, null);
  perform set_request_receiver(req2, 'Hodan', null);
  perform pg_temp.act_as_owner();
  update moto_requests set status = 'cancelled', cancelled_at = now() where id = req2;

  -- Account deletion: removed with the customer's data, unless evidence is held.
  update moto_requests set status = 'delivered', customer_disputed_at = now() where id = req2;
  update moto_requests set customer_disputed_at = null where id = req;
  delete from profiles where id = cust;
  perform pg_temp.eq((select count(*)::int from request_receivers where request_id = req), 0, 'removed when the customer is deleted');
  perform pg_temp.eq((select count(*)::int from request_receivers where request_id = req2), 1, 'kept while the request is held as evidence');
end $$;
