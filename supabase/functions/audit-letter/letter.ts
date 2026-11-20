// Builds the audit letter PDF for one request from admin_audit_bundle(). No Deno or network code: the
// pdf-lib module is passed in, so this can be checked from Node (tests/audit-letter.test.mjs).
// Text uses the PDF standard fonts, so anything outside Latin-1 is replaced with "?".

export type Bundle = {
  id: string;
  number: number;
  status: string;
  created_at: string;
  accepted_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  expired_at: string | null;
  picked_up_by: string | null;
  delivered_by: string | null;
  pickup: { label: string | null; lat: number; lng: number };
  dropoff: { label: string | null; lat: number; lng: number } | null;
  note: string | null;
  customer: { name: string | null; phone: string | null; deleted: boolean };
  rider: { name: string | null; phone: string | null; number: number | null; plate: string | null; deleted: boolean } | null;
  distance_km: number | null;
  distance_source: 'gps' | 'estimate' | null;
  customer_confirmed_at: string | null;
  customer_disputed_at: string | null;
  dispute_resolved_at: string | null;
  evidence_kept_at: string | null;
  evidence_released_at: string | null;
  calls_from_rider: number;
  /** Older bundles (before 20261020000000_receiver.sql) don't have these. */
  calls_to_receiver?: number;
  receiver?: { name: string | null; phone: string | null; added_at: string; updated_at: string } | null;
  pickup_contact?: { name: string | null; phone: string | null; added_at: string; updated_at: string } | null;
  calls_to_pickup_contact?: number;
  calls_from_customer: number;
  stars: number | null;
  timeline: {
    event: string;
    actor_kind: string;
    actor_name: string | null;
    at: string;
    rider_name: string | null;
    rider_lat: number | null;
    rider_lng: number | null;
    rider_pos_at: string | null;
    details: Record<string, unknown>;
  }[];
  points: [number, number][];
  point_retention_days: number;
};

// The parts of pdf-lib this file uses.
type Rgb = unknown;
type Font = { widthOfTextAtSize(text: string, size: number): number };
type Page = {
  drawText(text: string, o: { x: number; y: number; size: number; font: Font; color?: Rgb }): void;
  drawLine(o: { start: { x: number; y: number }; end: { x: number; y: number }; thickness: number; color?: Rgb }): void;
  drawCircle(o: { x: number; y: number; size: number; color?: Rgb; borderColor?: Rgb; borderWidth?: number }): void;
  drawRectangle(o: { x: number; y: number; width: number; height: number; color?: Rgb; borderColor?: Rgb; borderWidth?: number }): void;
};
export type PdfLib = {
  PDFDocument: {
    create(): Promise<{
      addPage(size: [number, number]): Page;
      embedFont(name: string): Promise<Font>;
      setTitle(t: string): void;
      setAuthor(t: string): void;
      setCreationDate(d: Date): void;
      save(): Promise<Uint8Array>;
    }>;
  };
  StandardFonts: { Helvetica: string; HelveticaBold: string };
  rgb(r: number, g: number, b: number): Rgb;
};

const W = 595.28; // A4
const H = 841.89;
const M = 48;

export const requestCode = (n: number) => `REQ-${String(n).padStart(6, '0')}`;
const riderCode = (n: number | null) => (n == null ? null : `JRY-${String(n).padStart(3, '0')}`);

/** Hargeisa time (UTC+3, no daylight saving): "2026-11-18 14:05:09 EAT". */
export function eat(iso: string | null) {
  if (!iso) return '-';
  const d = new Date(new Date(iso).getTime() + 3 * 3_600_000);
  return `${d.toISOString().slice(0, 19).replace('T', ' ')} EAT`;
}

/** Latin-1 only (what the standard PDF fonts can show). */
export function clean(text: string | null | undefined) {
  return String(text ?? '')
    .replace(/[⁦-⁩‎‏]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/→/g, '->')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}

const phone = (p: string | null) => (p ? `+${p.replace(/\D/g, '')}` : '-');

const EVENT_LABEL: Record<string, string> = {
  requested: 'Request sent',
  offered: 'Offered to rider',
  skipped: 'Rider skipped',
  accepted: 'Accepted',
  picked_up: 'Picked up',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  expired: 'Expired (nobody accepted)',
  rider_stopped: 'Rider stopped, customer asked',
  arrival_yes: 'Customer: it arrived',
  arrival_no: 'Customer: it did NOT arrive',
  rated: 'Rated',
  rating_skipped: 'Rating skipped',
  call_customer: 'Rider tapped Call (customer)',
  call_receiver: 'Rider tapped Call (receiver)',
  receiver_added: 'Receiver details added by the customer',
  receiver_changed: 'Receiver details changed by the customer',
  receiver_removed: 'Receiver details removed by the customer',
  call_pickup_contact: 'Rider tapped Call (pickup contact)',
  review_flagged: 'Flagged for review by Jareeye',
  pickup_contact_added: 'Pickup contact added by the customer',
  pickup_contact_changed: 'Pickup contact changed by the customer',
  pickup_contact_removed: 'Pickup contact removed by the customer',
  call_rider: 'Customer tapped Call (rider)',
  distance_recorded: 'Distance recorded',
  dispute_resolved: 'Flag resolved by admin',
  evidence_kept: 'Evidence kept by admin',
  evidence_released: 'Evidence released by admin',
  letter_created: 'Audit letter created',
  customer_account_deleted: 'Customer deleted their account',
  rider_account_deleted: 'Rider deleted their account',
};

const BY: Record<string, string> = { customer: 'Customer', rider: 'Rider', auto: 'App (GPS)', admin: 'Admin', system: 'System' };

function eventDetail(e: Bundle['timeline'][number]) {
  const d = e.details ?? {};
  if (e.event === 'offered') return `wave ${d.wave}, ${d.distance_km} km away${e.rider_name ? `, ${e.rider_name}` : ''}`;
  if (e.event === 'rated') return `${d.stars} of 5 stars`;
  if (e.event === 'distance_recorded') return `${d.km} km (${d.source === 'gps' ? 'GPS' : 'estimate'})`;
  if (e.event === 'cancelled') return d.from ? `was ${d.from}` : '';
  return '';
}

/** Metres between two points. */
function metres(a: [number, number], b: [number, number]) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.sqrt(h));
}

export async function buildLetter(lib: PdfLib, b: Bundle, meta: { generatedAt: Date; generatedBy: string | null }) {
  const doc = await lib.PDFDocument.create();
  const font = await doc.embedFont(lib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const ink = lib.rgb(0.1, 0.1, 0.12);
  const grey = lib.rgb(0.42, 0.42, 0.46);
  const blue = lib.rgb(0, 0.27, 0.71);
  const orange = lib.rgb(1, 0.42, 0.04);
  const line = lib.rgb(0.85, 0.85, 0.88);
  const code = requestCode(b.number);
  doc.setTitle(`Jareeye audit letter ${code}`);
  doc.setAuthor('Jareeye');
  doc.setCreationDate(meta.generatedAt);

  let page = doc.addPage([W, H]);
  let y = H - M;
  let pageNo = 1;

  const footer = () => {
    page.drawText(clean(`Jareeye - ${code} - page ${pageNo}`), { x: M, y: 24, size: 8, font, color: grey });
  };
  const ensure = (space: number) => {
    if (y - space < M) {
      footer();
      page = doc.addPage([W, H]);
      pageNo += 1;
      y = H - M;
    }
  };
  /** Text wrapped to `width`; returns nothing, moves y down. */
  const text = (s: string, o: { x?: number; size?: number; f?: Font; color?: Rgb; width?: number; gap?: number } = {}) => {
    const size = o.size ?? 10;
    const f = o.f ?? font;
    const x = o.x ?? M;
    const width = o.width ?? W - M - x;
    const words = clean(s).split(' ');
    let current = '';
    const lines: string[] = [];
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width && current) {
        lines.push(current);
        current = w;
      } else current = next;
    }
    lines.push(current);
    for (const l of lines) {
      ensure(size + 4);
      page.drawText(l, { x, y: y - size, size, font: f, color: o.color ?? ink });
      y -= size + (o.gap ?? 4);
    }
  };
  const row = (label: string, value: string) => {
    ensure(16);
    const top = y;
    page.drawText(clean(label), { x: M, y: y - 10, size: 10, font: bold, color: grey });
    text(value, { x: M + 130 });
    y = Math.min(y, top - 14);
  };
  const heading = (s: string) => {
    y -= 10;
    ensure(30);
    text(s, { size: 13, f: bold });
    page.drawLine({ start: { x: M, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.6, color: line });
    y -= 6;
  };

  // Header
  text('Jareeye', { size: 22, f: bold, color: blue, gap: 2 });
  text('Delivery audit letter', { size: 13, color: grey, gap: 10 });
  row('Request', code);
  row('Created', eat(b.created_at));
  row('Status', b.status.replace('_', ' '));
  row('Generated', `${eat(meta.generatedAt.toISOString())}${meta.generatedBy ? ` by ${meta.generatedBy} (admin)` : ''}`);

  heading('People');
  row('Customer', b.customer.name ? `${b.customer.name}, ${phone(b.customer.phone)}` : b.customer.deleted ? 'Account deleted (details removed)' : '-');
  if (b.rider) {
    row(
      'Rider',
      b.rider.name
        ? [b.rider.name, riderCode(b.rider.number), b.rider.plate ? `plate ${b.rider.plate}` : null, phone(b.rider.phone)].filter(Boolean).join(', ')
        : b.rider.deleted
          ? 'Account deleted (details removed)'
          : '-',
    );
  } else row('Rider', 'None (nobody accepted)');
  if (b.pickup_contact) {
    row(
      'Pickup contact',
      `${[b.pickup_contact.name, b.pickup_contact.phone ? phone(b.pickup_contact.phone) : null].filter(Boolean).join(', ')} (added by the customer ${eat(b.pickup_contact.added_at)}${
        b.pickup_contact.updated_at !== b.pickup_contact.added_at ? `, last changed ${eat(b.pickup_contact.updated_at)}` : ''
      })`,
    );
  }
  if (b.receiver) {
    row(
      'Receiver',
      `${[b.receiver.name, b.receiver.phone ? phone(b.receiver.phone) : null].filter(Boolean).join(', ')} (added by the customer ${eat(b.receiver.added_at)}${
        b.receiver.updated_at !== b.receiver.added_at ? `, last changed ${eat(b.receiver.updated_at)}` : ''
      })`,
    );
  }

  heading('Trip');
  row('Pickup', `${b.pickup.label || 'Not named'} (${b.pickup.lat.toFixed(5)}, ${b.pickup.lng.toFixed(5)})`);
  row('Drop-off', b.dropoff ? `${b.dropoff.label || 'Not named'} (${b.dropoff.lat.toFixed(5)}, ${b.dropoff.lng.toFixed(5)})` : 'None set (agreed on the call)');
  if (b.note) row('Note', `"${b.note}"`);
  row(
    'Distance',
    b.distance_km == null
      ? 'Not recorded'
      : `${Number(b.distance_km).toFixed(2)} km (${b.distance_source === 'gps' ? "measured by the rider's phone GPS from Accept to Delivered" : 'straight-line estimate pickup to drop-off'})`,
  );
  row('Picked up', b.picked_up_at ? `${eat(b.picked_up_at)} (${b.picked_up_by === 'auto' ? 'confirmed automatically from GPS' : 'rider tapped'})` : '-');
  row(
    'Delivered',
    b.delivered_at
      ? `${eat(b.delivered_at)} (${b.delivered_by === 'auto' ? 'confirmed automatically from GPS' : b.delivered_by === 'customer' ? 'customer confirmed' : 'rider tapped'})`
      : '-',
  );
  row(
    'Customer answer',
    b.customer_disputed_at
      ? `NO, it did not arrive (${eat(b.customer_disputed_at)})${b.dispute_resolved_at ? `; resolved by admin ${eat(b.dispute_resolved_at)}` : '; not resolved'}`
      : b.customer_confirmed_at
        ? `Yes, it arrived (${eat(b.customer_confirmed_at)})`
        : 'No answer',
  );
  row(
    'Calls from the app',
    `Rider to customer: ${b.calls_from_rider}.${b.calls_to_receiver ? ` Rider to receiver: ${b.calls_to_receiver}.` : ''}${b.calls_to_pickup_contact ? ` Rider to pickup contact: ${b.calls_to_pickup_contact}.` : ''} Customer to rider: ${b.calls_from_customer}. (Taps on Call; whether the call connected is not known.)`,
  );
  row('Rating', b.stars ? `${b.stars} of 5` : 'None');

  heading('Timeline');
  for (const e of b.timeline) {
    const by = [BY[e.actor_kind] ?? e.actor_kind, e.actor_name].filter(Boolean).join(': ');
    const pos =
      e.rider_lat != null && e.rider_lng != null
        ? `rider at ${e.rider_lat.toFixed(5)}, ${e.rider_lng.toFixed(5)}${
            e.rider_pos_at ? ` (position ${Math.max(0, Math.round((new Date(e.at).getTime() - new Date(e.rider_pos_at).getTime()) / 1000))} s old)` : ''
          }`
        : null;
    ensure(30);
    const top = y;
    page.drawText(clean(eat(e.at).replace(' EAT', '')), { x: M, y: y - 9, size: 9, font, color: grey });
    text([EVENT_LABEL[e.event] ?? e.event, eventDetail(e)].filter(Boolean).join(' - '), { x: M + 112, size: 9.5, f: bold, gap: 2 });
    text([`By ${by}`, pos].filter(Boolean).join('. '), { x: M + 112, size: 8.5, color: grey, gap: 2 });
    y = Math.min(y, top - 14) - 4;
  }
  text('Times are Hargeisa time (EAT, UTC+3). Events are written by the database as they happen and cannot be edited or deleted.', {
    size: 8.5,
    color: grey,
  });

  // Route sketch (heading and drawing kept on one page)
  const pts = b.points;
  if (pts.length >= 2) ensure(300 + 90);
  heading('Route');
  if (pts.length < 2) {
    text(
      pts.length === 0
        ? `No GPS points are stored for this job (points are kept ${b.point_retention_days} days, longer for flagged or kept requests).`
        : 'Only one GPS point is stored, so no route can be drawn.',
      { color: grey },
    );
  } else {
    const box = { w: W - 2 * M, h: 300 };
    ensure(box.h + 40);
    const stops: [number, number][] = [[b.pickup.lat, b.pickup.lng], ...(b.dropoff ? [[b.dropoff.lat, b.dropoff.lng] as [number, number]] : [])];
    const all = [...pts, ...stops];
    const lat0 = all.reduce((s, p) => s + p[0], 0) / all.length;
    const kx = Math.cos((lat0 * Math.PI) / 180);
    const xs = all.map((p) => p[1] * kx);
    const ys = all.map((p) => p[0]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, (maxY - minY) * (box.w / box.h), 1e-4);
    const scale = (box.w - 40) / span; // points per degree (of latitude)
    const ox = M + 20 + (box.w - 40 - (maxX - minX) * scale) / 2;
    const top = y;
    const oy = top - box.h + 20 + (box.h - 40 - (maxY - minY) * scale) / 2;
    const at = (p: [number, number]) => ({ x: ox + (p[1] * kx - minX) * scale, y: oy + (p[0] - minY) * scale });
    page.drawRectangle({ x: M, y: top - box.h, width: box.w, height: box.h, borderColor: line, borderWidth: 0.8 });
    for (let i = 1; i < pts.length; i++) page.drawLine({ start: at(pts[i - 1]), end: at(pts[i]), thickness: 2, color: ink });
    const start = at(pts[0]);
    const end = at(pts[pts.length - 1]);
    page.drawCircle({ x: start.x, y: start.y, size: 3, color: grey });
    page.drawCircle({ x: end.x, y: end.y, size: 3, color: ink });
    const p1 = at(stops[0]);
    page.drawCircle({ x: p1.x, y: p1.y, size: 6, color: blue, borderColor: lib.rgb(1, 1, 1), borderWidth: 1.5 });
    if (stops[1]) {
      const p2 = at(stops[1]);
      page.drawCircle({ x: p2.x, y: p2.y, size: 6, color: orange, borderColor: lib.rgb(1, 1, 1), borderWidth: 1.5 });
    }
    // Scale bar: a round length close to a fifth of the box.
    const metresPerPoint = metres([lat0, 0], [lat0 + 1, 0]) / scale;
    const target = (box.w / 5) * metresPerPoint;
    const nice = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000].reduce((best, n) => (Math.abs(n - target) < Math.abs(best - target) ? n : best));
    const barW = nice / metresPerPoint;
    const by = top - box.h + 12;
    page.drawLine({ start: { x: M + 12, y: by }, end: { x: M + 12 + barW, y: by }, thickness: 2, color: ink });
    page.drawText(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, { x: M + 16 + barW, y: by - 3, size: 8, font, color: ink });
    y = top - box.h - 8;
    text(
      `Blue: pickup. Orange: drop-off${b.dropoff ? '' : ' (none set)'}. Line: the rider's GPS points (${pts.length}, about one every 15 seconds while the app was open), grey dot = first, black dot = last. North is up. No street map.`,
      { size: 8.5, color: grey },
    );
  }

  footer();
  return doc.save();
}
