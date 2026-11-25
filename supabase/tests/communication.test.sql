-- Office messages (20261024000000) and notifications (20261025000000): who can read and write a thread,
-- unread counts, audiences, News & offers, screens that fit the audience, the limit of 3 a day, the log,
-- and push batches of 100.

do $$
declare
  admin_id uuid := pg_temp.new_user('252634700099', 'admin');
  admin2 uuid := pg_temp.new_user('252634700098', 'admin');
  cust uuid := pg_temp.new_user('252634700001', 'customer');
  cust_news_off uuid := pg_temp.new_user('252634700002', 'customer');
  cust_disabled uuid := pg_temp.new_user('252634700003', 'customer');
  a uuid := pg_temp.new_rider('252634700011');
  b uuid := pg_temp.new_rider('252634700012');
  pending uuid := pg_temp.new_user('252634700013', 'rider');
  r record;
  n int;
begin
  insert into rider_applications (user_id, plate, district, status) values (pending, 'XY1', 'Koodbuur', 'pending');
  update profiles set is_online = false where role = 'rider';
  update rider_applications set rider_number = 912 where user_id = a;
  perform set_config('jareeye.account_control', 'on', true);
  update profiles set disabled_at = now() where id = cust_disabled;

  -- ---------------------------------------------------------------- messages
  -- Nobody writes to the table directly.
  perform pg_temp.act_as(a);
  perform pg_temp.throws(format('insert into office_messages (rider_id, from_office, body) values (%L, true, %L)', a, 'x'),
    'permission denied', 'riders cannot insert directly');
  perform pg_temp.throws('select send_office_message(''   '')', 'message is invalid', 'empty message refused');
  perform pg_temp.throws(format('select send_office_message(%L)', repeat('x', 1001)), 'message is invalid', 'too long refused');
  perform send_office_message('  Salaan, telefoonku wuu jabay  ');
  perform pg_temp.eq((select body from my_office_messages() limit 1), 'Salaan, telefoonku wuu jabay', 'message trimmed and saved');
  perform pg_temp.throws(format('select admin_office_inbox()'), 'admins only', 'riders cannot read the inbox');
  perform pg_temp.throws(format('select * from admin_office_thread(%L)', b), 'admins only', 'riders cannot read other threads');

  -- Customers have no thread.
  perform pg_temp.act_as(cust);
  perform pg_temp.throws('select send_office_message(''hi'')', 'riders only', 'customers cannot message the office');

  -- Rider B can't see A's messages.
  perform pg_temp.act_as(b);
  perform pg_temp.eq((select count(*)::int from office_messages), 0, 'other riders see nothing');
  perform pg_temp.eq((select count(*)::int from my_office_messages()), 0, 'B has an empty thread');

  -- The office sees the thread as unread, answers, and that marks it read.
  perform pg_temp.act_as(admin_id);
  perform pg_temp.eq(admin_office_unread(), 1, 'one rider waiting');
  select * into r from admin_office_inbox() limit 1;
  perform pg_temp.eq(r.rider_id, a, 'inbox lists A');
  perform pg_temp.eq(r.unread, 1, 'A has 1 unread');
  perform pg_temp.eq(r.rider_code, 'JRY-912', 'inbox shows the JRY number');
  perform pg_temp.throws(format('select admin_send_office_message(%L, ''hi'')', cust), 'not a rider', 'no threads with customers');
  perform admin_send_office_message(a, 'Waan ku caawin doonaa');
  perform pg_temp.eq(admin_office_unread(), 0, 'answering marks it read');
  perform pg_temp.eq((select sender_name from admin_office_thread(a) where from_office), 'Test admin', 'admins see who answered');

  -- The rider sees one unread office message, then reads it.
  perform pg_temp.act_as(a);
  perform pg_temp.eq((select messages from my_unread()), 1, 'rider has 1 unread office message');
  perform mark_office_messages_read();
  perform pg_temp.eq((select messages from my_unread()), 0, 'read');
  perform pg_temp.eq((select count(*)::int from office_messages), 2, 'rider reads own thread through RLS');

  -- Rate limit: 20 an hour.
  for n in 1..19 loop perform send_office_message('m' || n); end loop;
  perform pg_temp.throws('select send_office_message(''one more'')', 'too many messages', '20 an hour');

  -- A disabled rider can't send.
  perform pg_temp.act_as_owner();
  update profiles set disabled_at = now() where id = b;
  perform pg_temp.act_as(b);
  perform pg_temp.throws('select send_office_message(''hi'')', 'account disabled', 'disabled riders cannot send');
  perform pg_temp.act_as_owner();
  update profiles set disabled_at = null where id = b;

  -- ---------------------------------------------------------------- notifications
  perform pg_temp.act_as(cust_news_off);
  perform set_news_off(true);
  perform pg_temp.eq((select news_off from profiles where id = cust_news_off), true, 'News & offers switched off');

  perform pg_temp.act_as(cust);
  perform pg_temp.throws('select admin_send_notification(''important'', ''T'', ''B'', null, null, ''everyone'', null, true)',
    'admins only', 'customers cannot send');

  perform pg_temp.act_as(admin_id);
  -- Audiences (count only): disabled people, pending riders and admins never count.
  perform pg_temp.eq(admin_send_notification('important', 'T', 'B', null, null, 'everyone', null, true), 4, 'everyone: 2 customers + 2 riders');
  perform pg_temp.eq(admin_send_notification('news', 'T', 'B', null, null, 'everyone', null, true), 3, 'news skips the switched-off customer');
  perform pg_temp.eq(admin_send_notification('important', 'T', 'B', null, null, 'customers', null, true), 2, 'customers');
  perform pg_temp.eq(admin_send_notification('important', 'T', 'B', null, null, 'riders', null, true), 2, 'approved riders');
  perform pg_temp.eq(admin_send_notification('important', 'T', 'B', null, null, 'online_riders', null, true), 0, 'nobody online');
  perform pg_temp.act_as_owner();
  update profiles set is_online = true, last_seen_at = now() where id = a;
  insert into rider_memberships (user_id, expires_at) values (b, now() + interval '3 days')
    on conflict (user_id) do update set expires_at = excluded.expires_at;
  perform pg_temp.act_as(admin_id);
  perform pg_temp.eq(admin_send_notification('important', 'T', 'B', null, null, 'online_riders', null, true), 1, 'online riders');
  perform pg_temp.eq(admin_send_notification('important', 'T', 'B', null, null, 'riders_ending', null, true), 1, 'membership ending this week');

  -- Text and screen checks.
  perform pg_temp.throws('select admin_send_notification(''important'', ''T'', null, null, null, ''everyone'', null, true)',
    'notification text is invalid', 'title without message');
  perform pg_temp.throws('select admin_send_notification(''important'', null, null, null, null, ''everyone'', null, true)',
    'notification text is invalid', 'no language');
  perform pg_temp.throws('select admin_send_notification(''important'', ''T'', ''B'', null, null, ''everyone'', ''request'', true)',
    'screen does not fit audience', 'Request a moto is for customers only');
  perform pg_temp.throws('select admin_send_notification(''important'', ''T'', ''B'', null, null, ''customers'', ''membership'', true)',
    'screen does not fit audience', 'Membership is for riders only');
  perform pg_temp.throws('select admin_send_notification(''important'', ''T'', ''B'', null, null, ''online_riders'', ''x'', true)',
    'screen does not fit audience', 'unknown screen');
  perform pg_temp.throws('select admin_send_notification(''news'', ''T'', ''B'', null, null, ''nobody'', null, true)',
    'invalid audience', 'unknown audience');

  -- Send: recipients saved, logged, Somali-only text works.
  perform pg_temp.eq(admin_send_notification('news', null, null, 'Dalab cusub', 'Codso moto maanta', 'customers', 'request', false), 1, 'sent to 1 customer');
  perform pg_temp.eq((select recipients from notifications order by id desc limit 1), 1, 'count saved');
  perform pg_temp.eq((select details ->> 'recipients' from admin_events where event = 'notification_sent' order by id desc limit 1), '1', 'logged');
  perform pg_temp.eq((select e.admin_id from admin_events e where e.event = 'notification_sent' order by e.id desc limit 1), admin_id, 'logged who sent it');
  perform admin_send_notification('important', 'Update', 'Please update', null, null, 'riders', 'membership', false);
  perform pg_temp.act_as(admin2);
  perform admin_send_notification('important', 'Third', 'Third one', null, null, 'everyone', null, false);
  -- The limit is shared by all admins and checked even when only counting.
  perform pg_temp.throws('select admin_send_notification(''important'', ''T'', ''B'', null, null, ''everyone'', null, true)',
    'notification limit reached', 'limit counts');
  perform pg_temp.throws('select admin_send_notification(''important'', ''T'', ''B'', null, null, ''everyone'', null, false)',
    'notification limit reached', 'at most 3 a day');
  perform pg_temp.eq((select count(*)::int from admin_notifications()), 3, 'history');

  -- The customer: bell count, list with the screen to open, mark read.
  perform pg_temp.act_as(cust);
  perform pg_temp.eq((select notifications from my_unread()), 2, 'customer has 2 unread');
  perform pg_temp.eq((select url from my_notifications() where title_so = 'Dalab cusub'), '/request/new', 'opens Request a moto');
  perform pg_temp.eq((select count(*)::int from notifications), 2, 'customers see only their notifications');
  perform mark_notifications_read();
  perform pg_temp.eq((select notifications from my_unread()), 0, 'marked read');
  perform pg_temp.eq((select count(*)::int from notification_recipients where user_id <> cust), 0, 'no other recipient rows');
  perform pg_temp.throws('select * from admin_notifications()', 'admins only', 'history is for admins');

  perform pg_temp.act_as(a);
  perform pg_temp.eq((select url from my_notifications() where title_en = 'Update'), '/rider/membership', 'rider opens Membership');
  perform pg_temp.act_as(cust_news_off);
  perform pg_temp.eq((select count(*)::int from my_notifications()), 1, 'switched-off customer still gets Important only');
  perform pg_temp.act_as(cust_disabled);
  perform pg_temp.eq((select count(*)::int from my_notifications()), 0, 'disabled accounts get nothing');

  -- ---------------------------------------------------------------- push batches
  perform pg_temp.act_as_owner();
  insert into push_tokens (token, user_id, language)
  select 'ExponentPushToken[' || lpad(g::text, 6, '0') || ']', case when g % 2 = 0 then a else cust end, case when g % 3 = 0 then 'en' else 'so' end
  from generate_series(1, 250) g;
  perform pg_temp.eq((select count(*)::int from push_batches(array[a, cust], 'S', 'sb', 'E', 'eb', '{"url":"/x","channel":"news"}')), 3, '250 phones = 3 batches');
  perform pg_temp.eq((select string_agg(jsonb_array_length(x)::text, ',') from push_batches(array[a, cust], 'S', 'sb', 'E', 'eb', '{}') x), '100,100,50', 'batch sizes');
  select x -> 0 as m into r from push_batches(array[a], 'S', 'sb', 'E', 'eb', '{"url":"/x","channel":"news"}') x limit 1;
  perform pg_temp.eq(r.m ->> 'channelId', 'news', 'channel from data');
  perform pg_temp.eq(r.m -> 'data' ? 'channel', false, 'channel not sent in data');
  perform pg_temp.eq((select count(*)::int from push_batches(array[b], 'S', 'sb', 'E', 'eb', '{}')), 0, 'no phones, no batches');
  perform pg_temp.act_as(cust);
  perform pg_temp.throws('select push_batches(array[]::uuid[], '''', '''', '''', '''', ''{}'')', 'permission denied', 'push_batches is internal');
  perform pg_temp.throws('select send_push(array[]::uuid[], '''', '''', '''', '''', ''{}'')', 'permission denied', 'send_push is internal');
end;
$$;
