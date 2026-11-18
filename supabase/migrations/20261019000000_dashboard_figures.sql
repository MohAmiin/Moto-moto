-- Figures for the redesigned dashboards.
--
-- 1. Customer Home "~1 min avg. accept": the average time from sending a request to a rider accepting it,
-- over requests accepted in the last 7 days. Read-only and anonymous (one number, no request or person
-- details). Null when fewer than 3 requests were accepted, so a single lucky or slow job isn't shown as
-- the average.
create or replace function public.avg_accept_seconds()
returns integer
language sql stable security definer set search_path = public as $$
  select case when count(*) >= 3
              then round(avg(extract(epoch from (r.accepted_at - r.created_at))))::integer
         end
  from moto_requests r
  where r.accepted_at is not null
    and r.accepted_at > now() - interval '7 days'
    and r.accepted_at >= r.created_at;
$$;

revoke execute on function public.avg_accept_seconds() from public, anon, authenticated;
grant execute on function public.avg_accept_seconds() to authenticated;

-- 2. Admin rider page: completion rate = delivered ÷ accepted, over the rider's finished jobs.
--    accepted  = jobs this rider accepted that are finished (delivered, or cancelled after accepting);
--                a job still in progress isn't counted yet.
--    delivered = those that were delivered.
--    Admins only; the rider's own screens don't show it.
create or replace function public.admin_rider_completion(p_rider_id uuid)
returns table (accepted integer, delivered integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select count(*)::integer,
           count(*) filter (where r.status = 'delivered')::integer
    from moto_requests r
    where r.rider_id = p_rider_id
      and r.accepted_at is not null
      and r.status in ('delivered', 'cancelled');
end;
$$;

revoke execute on function public.admin_rider_completion(uuid) from public, anon, authenticated;
grant execute on function public.admin_rider_completion(uuid) to authenticated;
