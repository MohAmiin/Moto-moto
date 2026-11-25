-- Notifications for everyone (riders and customers), sent by an admin with "Send notification".
--   * Two categories: 'important' (always delivered) and 'news' (News & offers: skipped for people who
--     switched it off in Account, profiles.news_off).
--   * Audiences: everyone, riders, customers, online riders, riders whose membership ends within 7 days.
--     Disabled accounts and admins never receive them.
--   * An optional screen to open, from a fixed list that must fit the audience.
--   * One function with a count-only mode (the confirm step shows the real number of recipients).
--   * At most 3 sends in any 24 hours across all admins; each send is logged in admin_events.
--   * send_push now sends in batches of 100 (Expo's limit per request).

alter table public.profiles add column if not exists news_off boolean not null default false;

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  category text not null check (category in ('important', 'news')),
  title_en text check (char_length(title_en) between 1 and 80),
  body_en text check (char_length(body_en) between 1 and 500),
  title_so text check (char_length(title_so) between 1 and 80),
  body_so text check (char_length(body_so) between 1 and 500),
  audience text not null check (audience in ('everyone', 'riders', 'customers', 'online_riders', 'riders_ending')),
  target text check (target in ('request', 'membership', 'messages')),
  sent_by uuid references public.profiles (id) on delete set null,
  sent_at timestamptz not null default clock_timestamp(),
  recipients int not null default 0,
  check ((title_en is not null and body_en is not null) or (title_so is not null and body_so is not null))
);
create index if not exists notifications_sent_at on public.notifications (sent_at desc);

create table if not exists public.notification_recipients (
  notification_id bigint not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz,
  primary key (user_id, notification_id)
);
create index if not exists notification_recipients_notification on public.notification_recipients (notification_id);

alter table public.notifications enable row level security;
alter table public.notification_recipients enable row level security;
drop policy if exists "recipients or admins read notifications" on public.notifications;
create policy "recipients or admins read notifications" on public.notifications for select to authenticated
  using (public.is_admin() or exists (select 1 from public.notification_recipients r where r.notification_id = notifications.id and r.user_id = auth.uid()));
drop policy if exists "own or admin recipient rows" on public.notification_recipients;
create policy "own or admin recipient rows" on public.notification_recipients for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
revoke all on public.notifications, public.notification_recipients from public, anon;
revoke insert, update, delete, truncate on public.notifications, public.notification_recipients from authenticated;

-- ---------------------------------------------------------------------------------------------------
-- Push in batches of 100
-- ---------------------------------------------------------------------------------------------------

/** The Expo messages for these people's phones, in batches of at most 100. `channel` in p_data picks the Android channel. */
create or replace function public.push_batches(p_user_ids uuid[], p_title_so text, p_body_so text, p_title_en text, p_body_en text, p_data jsonb)
returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_agg(m order by n)
  from (
    select row_number() over (order by t.token) as n,
           jsonb_build_object(
             'to', t.token,
             'title', case when t.language = 'so' then p_title_so else p_title_en end,
             'body', case when t.language = 'so' then p_body_so else p_body_en end,
             'data', coalesce(p_data, '{}'::jsonb) - 'channel',
             'sound', 'default',
             'priority', 'high',
             'channelId', coalesce(p_data ->> 'channel', 'requests')) as m
    from push_tokens t where t.user_id = any (p_user_ids)
  ) x
  group by (n - 1) / 100
  order by (n - 1) / 100;
$$;

/** Sends push notifications to these people's phones through Expo. Never fails the caller. */
create or replace function public.send_push(p_user_ids uuid[], p_title_so text, p_body_so text, p_title_en text, p_body_en text, p_data jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare v_batch jsonb; v_count int := 0;
begin
  if to_regnamespace('net') is null then return 0; end if;
  for v_batch in select * from push_batches(p_user_ids, p_title_so, p_body_so, p_title_en, p_body_en, p_data) loop
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_batch,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
      );
      v_count := v_count + jsonb_array_length(v_batch);
    exception when others then
      raise warning 'send_push failed: %', sqlerrm;
    end;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Audience
-- ---------------------------------------------------------------------------------------------------

/** Who gets a notification: active customers and riders only; News & offers skips people who said no. */
create or replace function public.notification_audience(p_audience text, p_category text)
returns table (user_id uuid, is_rider boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.role = 'rider'
  from profiles p
  left join rider_applications a on a.user_id = p.id
  where p.disabled_at is null
    and p.role in ('customer', 'rider')
    and (p_category = 'important' or not p.news_off)
    and case p_audience
      when 'everyone' then p.role = 'customer' or a.status = 'approved'
      when 'customers' then p.role = 'customer'
      when 'riders' then p.role = 'rider' and a.status = 'approved'
      when 'online_riders' then p.role = 'rider' and a.status = 'approved' and p.is_online
                                and p.last_seen_at > now() - interval '10 minutes'
      when 'riders_ending' then p.role = 'rider' and a.status = 'approved'
                                and exists (select 1 from rider_memberships m where m.user_id = p.id
                                            and m.expires_at > now() and m.expires_at <= now() + interval '7 days')
      else false
    end;
$$;

/** The screen a notification opens, per role (null: the Notifications list). */
create or replace function public.notification_url(p_target text, p_rider boolean)
returns text language sql immutable as $$
  select case
    when p_target = 'request' and not p_rider then '/request/new'
    when p_target = 'membership' and p_rider then '/rider/membership'
    when p_target = 'messages' and p_rider then '/rider/messages'
    when p_rider then '/rider/notifications'
    else '/notifications'
  end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Admin: send (or count) and history
-- ---------------------------------------------------------------------------------------------------

/**
 * Sends a notification, or with p_count_only only returns how many people would get it. Returns the
 * number of recipients. Either language may be left empty; it is then shown in the other one.
 */
create or replace function public.admin_send_notification(
  p_category text, p_title_en text, p_body_en text, p_title_so text, p_body_so text,
  p_audience text, p_target text, p_count_only boolean)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_title_en text := nullif(btrim(coalesce(p_title_en, '')), '');
  v_body_en text := nullif(btrim(coalesce(p_body_en, '')), '');
  v_title_so text := nullif(btrim(coalesce(p_title_so, '')), '');
  v_body_so text := nullif(btrim(coalesce(p_body_so, '')), '');
  v_target text := nullif(p_target, '');
  v_riders uuid[]; v_customers uuid[]; v_count int; v_id bigint; v_data jsonb;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if p_category not in ('important', 'news') then raise exception 'invalid category'; end if;
  if p_audience not in ('everyone', 'riders', 'customers', 'online_riders', 'riders_ending') then raise exception 'invalid audience'; end if;
  -- A title needs its message and the other way round; at least one language.
  if (v_title_en is null) <> (v_body_en is null) or (v_title_so is null) <> (v_body_so is null)
     or (v_title_en is null and v_title_so is null) then
    raise exception 'notification text is invalid';
  end if;
  if char_length(coalesce(v_title_en, '')) > 80 or char_length(coalesce(v_title_so, '')) > 80
     or char_length(coalesce(v_body_en, '')) > 500 or char_length(coalesce(v_body_so, '')) > 500 then
    raise exception 'notification text is invalid';
  end if;
  if v_target is not null and not (
       (v_target = 'request' and p_audience = 'customers')
    or (v_target in ('membership', 'messages') and p_audience in ('riders', 'online_riders', 'riders_ending'))) then
    raise exception 'screen does not fit audience';
  end if;

  -- One send at a time, so two admins can't both pass the limit.
  perform pg_advisory_xact_lock(hashtext('admin_send_notification'));
  if (select count(*) from notifications where sent_at > now() - interval '24 hours') >= 3 then
    raise exception 'notification limit reached';
  end if;

  select array_agg(user_id) filter (where is_rider), array_agg(user_id) filter (where not is_rider)
    into v_riders, v_customers
  from notification_audience(p_audience, p_category);
  v_count := coalesce(cardinality(v_riders), 0) + coalesce(cardinality(v_customers), 0);
  if p_count_only then return v_count; end if;
  if v_count = 0 then raise exception 'no recipients'; end if;

  insert into notifications (category, title_en, body_en, title_so, body_so, audience, target, sent_by, recipients)
  values (p_category, v_title_en, v_body_en, v_title_so, v_body_so, p_audience, v_target, auth.uid(), v_count)
  returning id into v_id;
  insert into notification_recipients (notification_id, user_id)
  select v_id, u from unnest(coalesce(v_riders, '{}') || coalesce(v_customers, '{}')) u;

  insert into admin_events (event, actor_kind, admin_id, details)
  values ('notification_sent', 'admin', auth.uid(), jsonb_build_object(
    'notification_id', v_id, 'category', p_category, 'audience', p_audience, 'target', v_target, 'recipients', v_count));

  v_data := jsonb_build_object('kind', 'notification', 'notification_id', v_id,
                               'channel', case when p_category = 'news' then 'news' else 'requests' end);
  if v_riders is not null then
    perform send_push(v_riders,
      coalesce(v_title_so, v_title_en), coalesce(v_body_so, v_body_en),
      coalesce(v_title_en, v_title_so), coalesce(v_body_en, v_body_so),
      v_data || jsonb_build_object('url', notification_url(v_target, true)));
  end if;
  if v_customers is not null then
    perform send_push(v_customers,
      coalesce(v_title_so, v_title_en), coalesce(v_body_so, v_body_en),
      coalesce(v_title_en, v_title_so), coalesce(v_body_en, v_body_so),
      v_data || jsonb_build_object('url', notification_url(v_target, false)));
  end if;
  return v_count;
end;
$$;

/** The last 30 notifications, with who sent them and how many recipients opened their list since. */
create or replace function public.admin_notifications()
returns table (id bigint, category text, title_en text, body_en text, title_so text, body_so text, audience text,
               target text, sent_at timestamptz, sent_by_name text, recipients int, read_count int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select n.id, n.category, n.title_en, n.body_en, n.title_so, n.body_so, n.audience, n.target, n.sent_at,
           s.full_name, n.recipients,
           (select count(*)::int from notification_recipients r where r.notification_id = n.id and r.read_at is not null)
    from notifications n left join profiles s on s.id = n.sent_by
    order by n.sent_at desc limit 30;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Everyone: my notifications, unread counts, News & offers
-- ---------------------------------------------------------------------------------------------------

/** My last 100 notifications, newest first. `url` is the screen it opens for me (null: none). */
create or replace function public.my_notifications()
returns table (id bigint, category text, title_en text, body_en text, title_so text, body_so text,
               url text, sent_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.category, n.title_en, n.body_en, n.title_so, n.body_so,
         case when n.target is null then null else notification_url(n.target, p.role = 'rider') end,
         n.sent_at, r.read_at
  from notification_recipients r
  join notifications n on n.id = r.notification_id
  join profiles p on p.id = r.user_id
  where r.user_id = auth.uid()
  order by n.sent_at desc limit 100;
$$;

create or replace function public.mark_notifications_read()
returns void language sql security definer set search_path = public as $$
  update notification_recipients set read_at = now() where user_id = auth.uid() and read_at is null;
$$;

/** The bell's badge, and for riders the office messages they haven't read. */
create or replace function public.my_unread()
returns table (notifications int, messages int)
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from notification_recipients where user_id = auth.uid() and read_at is null),
         (select count(*)::int from office_messages where rider_id = auth.uid() and from_office and read_by_rider_at is null);
$$;

create or replace function public.set_news_off(p_off boolean)
returns void language sql security definer set search_path = public as $$
  update profiles set news_off = coalesce(p_off, false) where id = auth.uid();
$$;

-- ---------------------------------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------------------------------
revoke execute on function
  public.push_batches(uuid[], text, text, text, text, jsonb),
  public.send_push(uuid[], text, text, text, text, jsonb),
  public.notification_audience(text, text),
  public.notification_url(text, boolean),
  public.admin_send_notification(text, text, text, text, text, text, text, boolean),
  public.admin_notifications(),
  public.my_notifications(),
  public.mark_notifications_read(),
  public.my_unread(),
  public.set_news_off(boolean)
from public, anon, authenticated;
grant execute on function
  public.admin_send_notification(text, text, text, text, text, text, text, boolean),
  public.admin_notifications(),
  public.my_notifications(),
  public.mark_notifications_read(),
  public.my_unread(),
  public.set_news_off(boolean)
to authenticated;
