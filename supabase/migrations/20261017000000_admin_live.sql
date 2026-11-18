-- Admin "Live" screen: who is online, on a job or offline, and how recently customers were active, in
-- one admin-only call. Reads only what is already stored (no new tracking):
--   riders: is_online, last_seen_at and last position (kept only while online, as before), open jobs;
--   customers: last sign-in, the app's sign-in session refreshes (about hourly while the app is open),
--   requests and Call taps. So a customer's "last active" is approximate (to about an hour).
-- Safe to run more than once.

/** Start of today in Hargeisa (EAT, UTC+3). */
create or replace function public.hargeisa_today_start()
returns timestamptz language sql stable as $$
  select date_trunc('day', now() at time zone 'Africa/Mogadishu') at time zone 'Africa/Mogadishu';
$$;

create or replace function public.admin_live()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare v_riders jsonb; v_customers jsonb; v_counts jsonb; v_today timestamptz := hargeisa_today_start();
begin
  if not is_admin() then raise exception 'admins only'; end if;

  -- Approved riders. Status: on_job (accepted / picked-up request, or "I'm on a delivery"), online
  -- (reporting in the last 10 minutes, as customers' lists use), not_reporting (marked online but silent
  -- for over 10 minutes: app closed), offline. Positions only for riders reporting now.
  with r as (
    select p.id, p.full_name, a.rider_number, p.last_seen_at,
           p.is_online and p.last_seen_at > now() - interval '10 minutes' as reporting,
           p.is_online, p.lat, p.lng,
           (select m.id from moto_requests m where m.rider_id = p.id and m.status in ('accepted', 'picked_up') limit 1) as job_id,
           coalesce(p.busy_until > now(), false) as busy
    from profiles p join rider_applications a on a.user_id = p.id
    where p.role = 'rider' and a.status = 'approved'
  ), s as (
    select r.*,
           case when r.job_id is not null or (r.reporting and r.busy) then 'on_job'
                when r.reporting then 'online'
                when r.is_online then 'not_reporting'
                else 'offline' end as status
    from r
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.full_name, 'rider_number', s.rider_number, 'status', s.status,
           'last_seen_at', s.last_seen_at, 'job_request_id', s.job_id, 'manual_busy', s.busy and s.job_id is null,
           'lat', case when s.reporting then s.lat end, 'lng', case when s.reporting then s.lng end)
         order by array_position(array['on_job', 'online', 'not_reporting', 'offline'], s.status), s.last_seen_at desc nulls last), '[]'::jsonb)
    into v_riders
  from s;

  -- Customers, most recently active first (latest 100).
  with c as (
    select p.id, p.full_name, p.phone, u.last_sign_in_at,
           (select max(x.updated_at) from auth.sessions x where x.user_id = p.id) as session_at,
           (select max(m.created_at) from moto_requests m where m.customer_id = p.id) as request_at,
           (select max(k.created_at) from calls k where k.caller_id = p.id) as call_at,
           (select m.id from moto_requests m where m.customer_id = p.id and m.status in ('searching', 'accepted', 'picked_up')
             order by m.created_at desc limit 1) as open_request_id
    from profiles p join auth.users u on u.id = p.id
    where p.role = 'customer'
  ), a as (
    select c.*, greatest(c.last_sign_in_at, c.session_at, c.request_at, c.call_at) as last_active_at from c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'name', t.full_name, 'phone', t.phone, 'last_sign_in_at', t.last_sign_in_at,
           'last_active_at', t.last_active_at, 'open_request_id', t.open_request_id)
         order by t.last_active_at desc nulls last), '[]'::jsonb)
    into v_customers
  from (select * from a order by last_active_at desc nulls last limit 100) t;

  select jsonb_build_object(
    'riders_online', (select count(*) from jsonb_array_elements(v_riders) e where e->>'status' in ('online', 'on_job')),
    'riders_on_job', (select count(*) from jsonb_array_elements(v_riders) e where e->>'status' = 'on_job'),
    'open_requests', (select count(*) from moto_requests where status in ('searching', 'accepted', 'picked_up')),
    'customers_active_today', (
      select count(*) from profiles p join auth.users u on u.id = p.id
      where p.role = 'customer' and greatest(
        u.last_sign_in_at,
        (select max(x.updated_at) from auth.sessions x where x.user_id = p.id),
        (select max(m.created_at) from moto_requests m where m.customer_id = p.id),
        (select max(k.created_at) from calls k where k.caller_id = p.id)) >= v_today))
    into v_counts;

  return jsonb_build_object('at', now(), 'counts', v_counts, 'riders', v_riders, 'customers', v_customers);
end;
$$;

revoke execute on function public.hargeisa_today_start(), public.admin_live() from public, anon, authenticated;
grant execute on function public.admin_live() to authenticated;
