-- Messages between a rider and "Jareeye office" (any admin). One thread per rider, text only.
--   * Only that rider and admins can read a thread; nobody writes to the table directly (functions only).
--   * Office → rider: a push "Jareeye office: …" that opens the thread. Rider → office: a push to every
--     admin "Message from JRY-012".
--   * Disabled riders can't send (they keep WhatsApp / Call on the disabled screen).
--   * Messages are deleted with the rider's account.

create table if not exists public.office_messages (
  id bigint generated always as identity primary key,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  -- true: written by an admin as "Jareeye office"; false: written by the rider.
  from_office boolean not null,
  sender_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp(),
  read_by_rider_at timestamptz,
  read_by_office_at timestamptz
);
create index if not exists office_messages_thread on public.office_messages (rider_id, created_at desc);
create index if not exists office_messages_unread_office on public.office_messages (rider_id)
  where not from_office and read_by_office_at is null;

alter table public.office_messages enable row level security;
drop policy if exists "rider or admin reads thread" on public.office_messages;
create policy "rider or admin reads thread" on public.office_messages for select to authenticated
  using (rider_id = auth.uid() or public.is_admin());
revoke all on public.office_messages from public, anon;
revoke insert, update, delete, truncate on public.office_messages from authenticated;

/** "JRY-012", or null before approval. */
create or replace function public.rider_code(p_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select 'JRY-' || lpad(rider_number::text, 3, '0') from rider_applications where user_id = p_user_id and rider_number is not null;
$$;

create or replace function public.clean_message(p_body text)
returns text language plpgsql immutable as $$
declare v text := btrim(coalesce(p_body, ''), E' \t\r\n');
begin
  if char_length(v) < 1 or char_length(v) > 1000 then raise exception 'message is invalid'; end if;
  return v;
end;
$$;

/** A short preview of a message for a push (first line, at most 120 characters). */
create or replace function public.message_preview(p_body text)
returns text language sql immutable as $$
  select case when char_length(x) > 120 then left(x, 119) || '…' else x end
  from (select regexp_replace(p_body, '\s+', ' ', 'g') as x) s;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Rider side
-- ---------------------------------------------------------------------------------------------------

/** The rider's own thread, oldest first (the last 200 messages). Admins show as "Jareeye office". */
create or replace function public.my_office_messages()
returns table (id bigint, from_office boolean, body text, created_at timestamptz, read_by_office_at timestamptz)
language sql stable security definer set search_path = public as $$
  select * from (
    select m.id, m.from_office, m.body, m.created_at, m.read_by_office_at
    from office_messages m where m.rider_id = auth.uid()
    order by m.created_at desc, m.id desc limit 200
  ) x order by created_at, id;
$$;

/** The rider writes to the office. At most 20 messages an hour. */
create or replace function public.send_office_message(p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_body text := clean_message(p_body); v_id bigint; v_code text; v_admins uuid[];
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'rider') then raise exception 'riders only'; end if;
  if not account_active(auth.uid()) then raise exception 'account disabled'; end if;
  if (select count(*) from office_messages where rider_id = auth.uid() and not from_office
        and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too many messages';
  end if;
  insert into office_messages (rider_id, from_office, sender_id, body)
  values (auth.uid(), false, auth.uid(), v_body) returning id into v_id;
  -- Writing to the office means the rider has seen the office's messages.
  update office_messages set read_by_rider_at = now()
  where rider_id = auth.uid() and from_office and read_by_rider_at is null;

  v_code := coalesce(rider_code(auth.uid()), (select full_name from profiles where id = auth.uid()));
  select array_agg(id) into v_admins from profiles where role = 'admin';
  if v_admins is not null then
    perform send_push(v_admins,
      'Fariin ka timid ' || v_code, message_preview(v_body),
      'Message from ' || v_code, message_preview(v_body),
      jsonb_build_object('url', '/admin/messages/' || auth.uid(), 'kind', 'message'));
  end if;
  return v_id;
end;
$$;

create or replace function public.mark_office_messages_read()
returns void language sql security definer set search_path = public as $$
  update office_messages set read_by_rider_at = now()
  where rider_id = auth.uid() and from_office and read_by_rider_at is null;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Office (admin) side
-- ---------------------------------------------------------------------------------------------------

/** One row per thread: the last message and how many of the rider's messages no admin has read yet. */
create or replace function public.admin_office_inbox()
returns table (rider_id uuid, full_name text, rider_code text, phone text, last_body text, last_at timestamptz,
               last_from_office boolean, unread int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select p.id, p.full_name, public.rider_code(p.id), p.phone, l.body, l.created_at, l.from_office,
           (select count(*)::int from office_messages u where u.rider_id = p.id and not u.from_office and u.read_by_office_at is null)
    from (select distinct on (m.rider_id) m.rider_id, m.body, m.created_at, m.from_office
          from office_messages m order by m.rider_id, m.created_at desc, m.id desc) l
    join profiles p on p.id = l.rider_id
    order by (exists (select 1 from office_messages u where u.rider_id = p.id and not u.from_office and u.read_by_office_at is null)) desc,
             l.created_at desc
    limit 300;
end;
$$;

/** How many riders are waiting for an answer (threads with unread messages), for the dashboard. */
create or replace function public.admin_office_unread()
returns int language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return (select count(distinct rider_id)::int from office_messages where not from_office and read_by_office_at is null);
end;
$$;

/** A rider's thread, oldest first (the last 300). Admins see which admin wrote each office message. */
create or replace function public.admin_office_thread(p_rider_id uuid)
returns table (id bigint, from_office boolean, sender_name text, body text, created_at timestamptz, read_by_rider_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select * from (
      select m.id, m.from_office, case when m.from_office then s.full_name end, m.body, m.created_at, m.read_by_rider_at
      from office_messages m left join profiles s on s.id = m.sender_id
      where m.rider_id = p_rider_id
      order by m.created_at desc, m.id desc limit 300
    ) x order by x.created_at, x.id;
end;
$$;

create or replace function public.admin_mark_thread_read(p_rider_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  update office_messages set read_by_office_at = now()
  where rider_id = p_rider_id and not from_office and read_by_office_at is null;
end;
$$;

/** An admin writes to a rider as "Jareeye office". The rider gets a push that opens the thread. */
create or replace function public.admin_send_office_message(p_rider_id uuid, p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_body text := clean_message(p_body); v_id bigint;
begin
  if not is_admin() then raise exception 'admins only'; end if;
  if not exists (select 1 from profiles where id = p_rider_id and role = 'rider') then raise exception 'not a rider'; end if;
  insert into office_messages (rider_id, from_office, sender_id, body)
  values (p_rider_id, true, auth.uid(), v_body) returning id into v_id;
  -- Answering means the office has read the rider's messages.
  update office_messages set read_by_office_at = now()
  where rider_id = p_rider_id and not from_office and read_by_office_at is null;
  perform send_push(array[p_rider_id],
    'Xafiiska Jareeye', message_preview(v_body),
    'Jareeye office', message_preview(v_body),
    jsonb_build_object('url', '/rider/messages', 'kind', 'message'));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------------------------------
revoke execute on function
  public.rider_code(uuid),
  public.clean_message(text),
  public.message_preview(text),
  public.my_office_messages(),
  public.send_office_message(text),
  public.mark_office_messages_read(),
  public.admin_office_inbox(),
  public.admin_office_unread(),
  public.admin_office_thread(uuid),
  public.admin_mark_thread_read(uuid),
  public.admin_send_office_message(uuid, text)
from public, anon, authenticated;
grant execute on function
  public.my_office_messages(),
  public.send_office_message(text),
  public.mark_office_messages_read(),
  public.admin_office_inbox(),
  public.admin_office_unread(),
  public.admin_office_thread(uuid),
  public.admin_mark_thread_read(uuid),
  public.admin_send_office_message(uuid, text)
to authenticated;
