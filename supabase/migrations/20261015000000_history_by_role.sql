-- Past requests by role: a rider sees only the jobs they took, a customer only the requests they made.
-- Before, the list mixed both, so an account that changed role (customer -> rider) saw its old customer
-- requests among its jobs. Nothing is deleted: old requests stay in the database, the admin screens and
-- the audit trail. Admins (not a list in the app) see nothing here. Safe to run more than once.

create or replace function public.my_request_history(p_limit int default 30, p_before timestamptz default null)
returns table (
  id uuid, status public.request_status, created_at timestamptz, ended_at timestamptz,
  pickup_label text, dropoff_label text, has_dropoff boolean, note text,
  other_name text, rider_number int, distance_km numeric, distance_source text,
  stars smallint, delivered_by text, customer_confirmed boolean, customer_disputed boolean
) language sql stable security definer set search_path = public as $$
  with me as (select p.id, p.role from profiles p where p.id = auth.uid())
  select r.id, r.status, r.created_at, coalesce(r.delivered_at, r.cancelled_at, r.expired_at),
         r.pickup_label, r.dropoff_label, r.dropoff_lat is not null, r.note,
         case when me.role = 'rider' then cp.full_name else rp.full_name end,
         ra.rider_number, r.distance_km, r.distance_source,
         (select rr.stars from rider_ratings rr where rr.request_id = r.id limit 1),
         r.delivered_by, r.customer_confirmed_at is not null, r.customer_disputed_at is not null
  from me
  join moto_requests r on (me.role = 'rider' and r.rider_id = me.id) or (me.role = 'customer' and r.customer_id = me.id)
  left join profiles rp on rp.id = r.rider_id
  left join profiles cp on cp.id = r.customer_id
  left join rider_applications ra on ra.user_id = r.rider_id
  where p_before is null or r.created_at < p_before
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

revoke execute on function public.my_request_history(int, timestamptz) from public, anon, authenticated;
grant execute on function public.my_request_history(int, timestamptz) to authenticated;
