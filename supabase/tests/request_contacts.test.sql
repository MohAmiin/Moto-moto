-- Request contacts (20261020000000_receiver.sql, 20261021000000_request_contacts.sql): the receiver
-- (drop-off contact) and the pickup contact: who may set and read them, when the rider sees them, the audit
-- events, "Call" taps, removal when the customer deletes their account, and riders ranked from the pickup.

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
  perform pg_temp.throws(format('select set_request_receiver(%L, %L, %L)', req, 'Amina', '12345'), 'contact phone is invalid', 'a short number is refused');
  perform set_request_receiver(req, '  Amina  ', '63 412 3456');
  perform pg_temp.act_as(other);
  perform pg_temp.throws(format('select set_request_receiver(%L, %L, %L)', req, 'X', '634000000'), 'request not found', 'another customer cannot set it');
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 0, 'another customer cannot read it');

  -- Nobody reads the table directly.
  perform pg_temp.act_as(cust);
  perform pg_temp.throws('select * from request_contacts', 'permission denied', 'no direct table access for customers');
  select * into v from request_receiver(req);
  perform pg_temp.eq(v.name, 'Amina', 'the customer reads the name (trimmed)');
  perform pg_temp.eq(v.phone, '252634123456', 'stored as 252 + 9 digits');

  -- The rider: not before accepting, yes during the job.
  perform pg_temp.act_as(rider);
  perform pg_temp.throws('select * from request_contacts', 'permission denied', 'no direct table access for riders');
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

  -- The pickup contact (e.g. the shop): same rules, its own call button and events.
  perform pg_temp.act_as(cust);
  perform set_request_contact(req, 'pickup', 'Sample Shop', '0634000111');
  perform pg_temp.throws(format('select set_request_contact(%L, %L, %L, %L)', req, 'middle', 'X', null), 'unknown contact', 'only pickup or drop-off');
  perform pg_temp.act_as(rider);
  perform pg_temp.eq((select count(*)::int from request_contacts(req)), 2, 'the rider sees both contacts during the job');
  perform pg_temp.eq((select phone from request_contacts(req) where kind = 'pickup'), '252634000111', 'pickup phone stored as 252 + 9 digits (leading 0 dropped)');
  perform log_customer_call(req, 'pickup');
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from customer_calls where request_id = req and target = 'pickup'), 1, 'pickup contact call tap counted');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'call_pickup_contact'), 1, 'pickup contact call audited');
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'pickup_contact_added'), 1, 'pickup contact added is audited');
  -- The old receiver functions (the app already on phones) still work on the new table.
  perform pg_temp.act_as(cust);
  perform pg_temp.eq((select name from request_receiver(req)), 'Amina', 'request_receiver() still returns the drop-off contact');

  -- Changing it is recorded too.
  perform pg_temp.act_as(cust);
  perform set_request_receiver(req, 'Amina Ali', null);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from request_events where request_id = req and event = 'receiver_changed'), 1, 'a change is recorded');

  -- After delivery: hidden from the rider, still visible to the customer and admins; can't be changed.
  update moto_requests set status = 'delivered', picked_up_at = now(), delivered_at = now() where id = req;
  perform pg_temp.act_as(rider);
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 0, 'hidden from the rider after delivery');
  perform pg_temp.eq((select count(*)::int from request_contacts(req)), 0, 'both contacts hidden from the rider after delivery');
  perform pg_temp.throws(format('select log_customer_call(%L, %L)', req, 'receiver'), 'no contact to call', 'no receiver call after delivery');
  perform pg_temp.act_as(admin);
  perform pg_temp.eq((select count(*)::int from request_receiver(req)), 1, 'admins see it');
  perform pg_temp.eq((admin_audit_bundle(req) -> 'receiver' ->> 'name'), 'Amina Ali', 'the audit letter data includes the receiver');
  perform pg_temp.eq((admin_audit_bundle(req) ->> 'calls_to_receiver')::int, 1, 'the audit letter data counts receiver calls');
  perform pg_temp.eq((admin_audit_bundle(req) -> 'pickup_contact' ->> 'name'), 'Sample Shop', 'the audit letter data includes the pickup contact');
  perform pg_temp.eq((admin_audit_bundle(req) ->> 'calls_to_pickup_contact')::int, 1, 'the audit letter data counts pickup contact calls');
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
  perform pg_temp.eq((select count(*)::int from request_contacts where request_id = req), 0, 'both contacts removed when the customer is deleted');
  perform pg_temp.eq((select count(*)::int from request_contacts where request_id = req2), 1, 'kept while the request is held as evidence');
end $$;

-- Riders are ranked from the PICKUP point, not from where the requester is (a buyer asking for a moto to
-- collect from a shop across town).
do $$
declare
  cust uuid; near_pickup uuid; near_customer uuid; req uuid;
begin
  cust := pg_temp.new_user('252634370201', 'customer');
  near_pickup := pg_temp.new_rider('252634370211');
  near_customer := pg_temp.new_rider('252634370212');
  update profiles set is_online = false where role = 'rider';
  -- The requester is in the east of the city; the shop (pickup) is about 5 km west.
  update profiles set lat = 9.5600, lng = 44.1100 where id = cust;
  update profiles set is_online = true, lat = 9.5600, lng = 44.0640, last_seen_at = now() where id = near_pickup;
  update profiles set is_online = true, lat = 9.5600, lng = 44.1110, last_seen_at = now() where id = near_customer;

  perform pg_temp.act_as(cust);
  req := create_moto_request(9.5600, 44.0650, 'Sample Shop', 9.5600, 44.1100, 'Home', null);
  perform pg_temp.act_as_owner();
  perform pg_temp.eq((select count(*)::int from request_offers where request_id = req and rider_id = near_pickup and wave = 1), 1,
                     'the rider near the pickup gets the first wave');
  perform pg_temp.eq((select count(*)::int from request_offers where request_id = req and rider_id = near_customer and wave = 1), 0,
                     'a rider near the requester but 5 km from the pickup is not in the first wave');
  perform pg_temp.eq((select round(distance_km::numeric, 1) from request_offers where request_id = req and rider_id = near_pickup), 0.1,
                     'the distance shown to the rider is from the pickup');
end $$;
