-- Faster opening: the customer's open request (or a delivered one still to rate) with its status in ONE
-- call, instead of my_moto_request() followed by moto_request_detail(). Same rules as my_moto_request().
-- Safe to run more than once.
create or replace function public.my_moto_request_status()
returns table (id uuid, status public.request_status)
language sql stable security definer set search_path = public as $$
  select r.id, r.status from moto_requests r
  where r.customer_id = auth.uid()
    and (r.status in ('searching', 'accepted', 'picked_up')
         or (r.status = 'delivered' and r.rated_at is null and r.delivered_at > now() - interval '3 days'))
  order by (r.status in ('searching', 'accepted', 'picked_up')) desc, r.created_at desc
  limit 1;
$$;

revoke execute on function public.my_moto_request_status() from public, anon, authenticated;
grant execute on function public.my_moto_request_status() to authenticated;
