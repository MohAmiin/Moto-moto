// Mirrors supabase/migrations. Regenerate with `npx supabase gen types typescript` once the project is linked.

export type UserRole = 'customer' | 'rider' | 'admin';
export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export type Profile = {
  id: string;
  role: UserRole;
  full_name: string;
  phone: string | null;
  district: string | null;
  is_online: boolean;
  lat: number | null;
  lng: number | null;
  last_seen_at: string | null;
  /** Face photo in the public rider-photos bucket. */
  photo_path: string | null;
  /** While in the future, the driver is on a delivery and hidden from customers. */
  busy_until: string | null;
  created_at: string;
  /** Set by an admin: the person sees "Your account is disabled" and can do nothing else. */
  disabled_at?: string | null;
  /** News & offers switched off: only Important notifications reach this person. */
  news_off?: boolean;
};

export type RiderApplication = {
  user_id: string;
  /** Optional during the pilot. */
  id_number: string | null;
  plate: string;
  district: string;
  id_photo_path: string | null;
  /** Jareeye number, given on first approval (shown as JRY-001). */
  rider_number: number | null;
  status: ApplicationStatus;
  reviewed_at: string | null;
  /** The admin who called the rider's number and confirmed it, when, and which number. */
  phone_verified_by: string | null;
  phone_verified_at: string | null;
  phone_verified_number: string | null;
  created_at: string;
};

/** A row from the nearby_riders() database function. */
export type NearbyRider = {
  id: string;
  full_name: string;
  phone: string | null;
  plate: string;
  area: string | null;
  lat: number | null;
  lng: number | null;
  distance_km: number | null;
  last_seen_at: string;
  photo_path: string | null;
  rider_number: number | null;
  /** Average stars (one current rating per customer), or null before the first rating. */
  rating: number | null;
  rating_count: number;
  /** Only admins see busy drivers. */
  is_busy: boolean;
};

/** A row from call_to_rate(): the caller's latest call still waiting for a rating. */
export type CallToRate = {
  call_id: string;
  rider_id: string;
  full_name: string;
  photo_path: string | null;
  rider_number: number | null;
  called_at: string;
};

/** Rider membership (20261010000000_rider_membership.sql). `free` while the admin switch is off. */
export type MembershipStatus = 'free' | 'active' | 'expiring' | 'expired' | 'unpaid';

/** A row from my_membership() or admin_rider_memberships(). */
export type Membership = {
  status: MembershipStatus;
  expires_at: string | null;
  /** Whole days left, rounded up; null without a membership. */
  days_left: number | null;
  /** The plan of the latest payment (20261023000000_membership_plans.sql); null before any. */
  plan_name_en?: string | null;
  plan_name_so?: string | null;
};

/** A plan riders can buy (membership_plans). Riders only read the ones on sale. */
export type MembershipPlan = {
  id: string;
  code: string;
  name_en: string;
  name_so: string;
  duration_hours: number;
  price_usd: number;
  active: boolean;
  /** Only sold with in-app payment, which doesn't exist yet: can't be turned on. */
  needs_gateway: boolean;
  sort: number;
};

/** A row from my_membership_payments(): the rider's own payments. */
export type MyMembershipPayment = {
  id: string;
  kind: 'payment' | 'grace';
  amount_usd: number;
  method: string | null;
  plan_name_en: string | null;
  plan_name_so: string | null;
  periods: number;
  confirmed_at: string;
  period_start: string;
  period_end: string;
};

export type MembershipSettings = {
  required: boolean;
  price_usd: number | null;
  instructions: string | null;
  first_enabled_at: string | null;
  /** The launch free period's end; null for none. */
  free_until: string | null;
  updated_at: string;
};

/** A row from admin_membership_history(). */
export type MembershipPayment = {
  id: string;
  kind: 'payment' | 'grace';
  amount_usd: number;
  /** null for grace periods. */
  method: string | null;
  reference: string | null;
  received_into: string | null;
  confirmed_at: string;
  confirmed_by_name: string | null;
  previous_expires_at: string | null;
  period_start: string;
  period_end: string;
  plan_name_en?: string | null;
  plan_name_so?: string | null;
  periods?: number;
  source?: 'manual' | 'statement' | 'gateway';
};

/** Request a moto (20261012000000_moto_requests.sql). */
export type RequestStatus = 'searching' | 'accepted' | 'picked_up' | 'delivered' | 'cancelled' | 'expired';

/** One request as moto_request_detail() shows it to the customer, the assigned rider or an admin. */
export type MotoRequestDetail = {
  id: string;
  status: RequestStatus;
  wave: number;
  pickup_lat: number;
  pickup_lng: number;
  pickup_label: string | null;
  /** null when the customer sent just a pickup. */
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  dropoff_label: string | null;
  note: string | null;
  created_at: string;
  accepted_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  expired_at: string | null;
  expires_at: string;
  rated_at: string | null;
  offered_count: number;
  wave1_count: number;
  wave2_count: number;
  rider_id: string | null;
  rider_name: string | null;
  rider_phone: string | null;
  rider_photo_path: string | null;
  rider_number: number | null;
  rider_plate: string | null;
  rider_rating: number | null;
  rider_rating_count: number | null;
  rider_lat: number | null;
  rider_lng: number | null;
  rider_seen_at: string | null;
  /** Only for the rider and admins; the number only once accepted. */
  customer_name: string | null;
  customer_phone: string | null;
  can_rate: boolean;
  picked_up_by: StepBy | null;
  delivered_by: StepBy | null;
  /** No drop-off: when the rider stopped and the customer was asked "Did it arrive?". */
  arrival_asked_at: string | null;
  customer_confirmed_at: string | null;
  customer_disputed_at: string | null;
  dispute_resolved_at: string | null;
  distance_km: number | null;
  distance_source: 'gps' | 'estimate' | null;
  number: number;
};

/** Who confirmed a job step: the rider's tap, the app from GPS, or the customer's "Yes". */
export type StepBy = 'rider' | 'auto' | 'customer';

/** A request offered to the signed-in rider (my_request_offers). No customer details before accepting. */
export type RequestOffer = {
  request_id: string;
  wave: number;
  distance_km: number;
  /** null without a drop-off. */
  trip_km: number | null;
  pickup_label: string | null;
  dropoff_label: string | null;
  note: string | null;
  offered_at: string;
  expires_at: string;
  closed_at: string | null;
  outcome: 'won' | 'taken' | 'expired' | 'cancelled' | null;
};

export type AdminRequestRow = {
  id: string;
  status: RequestStatus;
  wave: number;
  created_at: string;
  accepted_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  expired_at: string | null;
  customer_id: string;
  customer_name: string;
  rider_id: string | null;
  rider_name: string | null;
  rider_number: number | null;
  pickup_label: string | null;
  dropoff_label: string | null;
  offered_count: number;
  has_dropoff: boolean;
  picked_up_by: StepBy | null;
  delivered_by: StepBy | null;
  distance_km: number | null;
  distance_source: 'gps' | 'estimate' | null;
  customer_confirmed_at: string | null;
  customer_disputed_at: string | null;
  dispute_resolved_at: string | null;
  number: number;
  evidence_held: boolean;
  /** Flagged for review by Jareeye (e.g. emergency disable), with the reason. */
  review_flagged_at?: string | null;
  review_reason?: string | null;
};

/** One row of "Past requests" (my_request_history), for a customer or a rider. */
export type HistoryRow = {
  id: string;
  status: RequestStatus;
  created_at: string;
  ended_at: string | null;
  pickup_label: string | null;
  dropoff_label: string | null;
  has_dropoff: boolean;
  note: string | null;
  /** The rider (for a customer) or the customer (for a rider). */
  other_name: string | null;
  rider_number: number | null;
  distance_km: number | null;
  distance_source: 'gps' | 'estimate' | null;
  stars: number | null;
  delivered_by: StepBy | null;
  customer_confirmed: boolean;
  customer_disputed: boolean;
};

export type CustomerStats = {
  role: 'customer';
  sent: number;
  delivered: number;
  riders: number;
  top_rider_name: string | null;
  top_rider_number: number | null;
  top_rider_uses: number | null;
};

export type RiderStats = {
  role: 'rider';
  delivered: number;
  distance_km: number;
  /** Deliveries whose distance is an estimate (straight line) or missing. */
  distance_estimated: number;
  customers: number;
  calls: number;
  rating: number | null;
  rating_count: number;
};

/** GPS prompt timings (admin Settings → Request a moto). */
export type JobSettingsRow = {
  stop_radius_m: number;
  stop_prompt_seconds: number;
  auto_confirm_seconds: number;
  away_m: number;
  still_seconds: number;
  snooze_seconds: number;
  /** Admin-only column (not in job_settings()). */
  point_retention_days?: number;
};

export type RequestStats = {
  sent: number;
  accepted: number;
  delivered: number;
  expired: number;
  cancelled: number;
  open: number;
  avg_accept_seconds: number | null;
};

export type RequestSettings = {
  first_radius_km: number;
  second_radius_km: number;
  riders_per_wave: number;
  wave_seconds: number;
  expire_seconds: number;
};
