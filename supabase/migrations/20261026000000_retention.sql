-- Retention (docs/privacy-policy.html "How long we keep it", docs/delete-account.html):
--   * the step history (request_events) and the rider's GPS points (job_points) of every request:
--     2 years after the request's last activity. A request whose customer or rider still has an account
--     stays in their history; only its step records and points go;
--   * requests no longer linked to anyone (customer and rider accounts both deleted), with their offers
--     and contacts: 2 years after their last activity;
--   * staff and admin logs (admin_events, phone_changes): 2 years;
--   * riders' membership payment records: 5 years after they were confirmed.
-- Nothing under review is ever deleted: an open dispute or rider review, or evidence being kept.
-- Runs daily at 03:30 UTC (pg_cron), after the job-point purge.

-- request_events and admin_events stay append-only for everyone. The one exception is this retention job:
-- it marks its own transaction (a transaction-local setting) and the triggers then let its DELETEs
-- through. Updates and TRUNCATE are always refused. API roles can't delete these tables at all (revoked).
create or replace function public.request_events_append_only()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('jareeye.retention_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'request_events is append-only';
end;
$$;

create or replace function public.admin_events_append_only()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('jareeye.retention_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'admin_events is append-only';
end;
$$;

-- Under review: a customer said it didn't arrive, or staff flagged the rider, and it isn't resolved yet;
-- or staff are keeping the request as evidence.
create or replace function public.under_review(r public.moto_requests)
returns boolean language sql immutable as $$
  select evidence_held(r)
      or ((r.customer_disputed_at is not null or r.review_flagged_at is not null) and r.dispute_resolved_at is null);
$$;

-- The last thing that happened to a request, from its own timestamps.
create or replace function public.request_last_activity(r public.moto_requests)
returns timestamptz language sql immutable as $$
  select greatest(r.created_at, r.accepted_at, r.picked_up_at, r.delivered_at, r.cancelled_at, r.expired_at,
                  r.rated_at, r.customer_confirmed_at, r.customer_disputed_at, r.dispute_resolved_at,
                  r.evidence_kept_at, r.evidence_released_at, r.review_flagged_at);
$$;

-- Deletes what is past retention and returns how many rows of each kind went. p_now is for tests.
create or replace function public.purge_old_records(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[];
  v_requests int := 0; v_events int := 0; v_points int := 0; n int;
  v_admin int := 0; v_phone int := 0; v_payments int := 0;
begin
  perform set_config('jareeye.retention_purge', 'on', true);

  -- Step history and GPS points of every request quiet for 2 years (linked or not), unless under review.
  select coalesce(array_agg(r.id), '{}') into v_ids
  from moto_requests r
  where not under_review(r)
    and request_last_activity(r) < p_now - interval '2 years';
  if cardinality(v_ids) > 0 then
    delete from job_points where request_id = any (v_ids);
    get diagnostics v_points = row_count;
    delete from request_events where request_id = any (v_ids);
    get diagnostics v_events = row_count;
  end if;

  -- The requests themselves only when nobody is linked to them any more.
  select coalesce(array_agg(r.id), '{}') into v_ids
  from moto_requests r
  where r.customer_id is null and r.rider_id is null
    and not under_review(r)
    and request_last_activity(r) < p_now - interval '2 years';

  if cardinality(v_ids) > 0 then
    -- Their steps and points went above; recount in case any arrived since (there shouldn't be any).
    delete from job_points where request_id = any (v_ids);
    get diagnostics n = row_count;
    v_points := v_points + n;
    delete from request_events where request_id = any (v_ids);
    get diagnostics n = row_count;
    v_events := v_events + n;
    -- Offers, contacts and the old receiver rows go with the request (on delete cascade); call taps and
    -- ratings that pointed at it are kept, unlinked (on delete set null).
    delete from moto_requests where id = any (v_ids);
    get diagnostics v_requests = row_count;
  end if;

  delete from admin_events where at < p_now - interval '2 years';
  get diagnostics v_admin = row_count;
  delete from phone_changes where changed_at < p_now - interval '2 years';
  get diagnostics v_phone = row_count;
  delete from membership_payments where confirmed_at < p_now - interval '5 years';
  get diagnostics v_payments = row_count;

  perform set_config('jareeye.retention_purge', 'off', true);
  return jsonb_build_object('requests', v_requests, 'request_events', v_events, 'job_points', v_points,
                            'admin_events', v_admin, 'phone_changes', v_phone, 'membership_payments', v_payments);
end;
$$;

revoke all on function public.purge_old_records(timestamptz) from public, anon, authenticated;
revoke all on function public.under_review(public.moto_requests) from public, anon;
revoke all on function public.request_last_activity(public.moto_requests) from public, anon;

-- Daily at 03:30 UTC (skipped on a database without pg_cron).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('purge-old-records', '30 3 * * *', 'select public.purge_old_records()');
  end if;
end $$;
