import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { InvalidClientNotesError, validateClientNotes } from "../_shared/clientNotes.ts";
import { bookingMaintenanceGate, maintenanceHeaders } from "../_shared/bookingMaintenance.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { enqueueSpineEvent, extractUtm } from "../_shared/spine.ts";
import { checkRateLimit, getClientIp } from "../_shared/rateLimit.ts";
import { isServiceRoleRequest, unauthorized } from "../_shared/auth.ts";
import { upsertCrmContact } from "../_shared/crm.ts";
import { escapeHtml, sendSystemEmail } from "../_shared/resend.ts";
import { sendOwnerAlert } from "../_shared/ownerAlert.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SQUARE_ACCESS_TOKEN = Deno.env.get('SQUARE_ACCESS_TOKEN');
const SQUARE_LOCATION_ID = Deno.env.get('SQUARE_LOCATION_ID');
const SQUARE_BASE_URL = 'https://connect.squareup.com/v2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BOOKING_FEES_CENTS: Record<string, number> = {
  consultation: 0,
  coaching: 15000,
  'crisis-coaching': 15000,
  'readiness-intensive': 250000,
};
// Server-authoritative session lengths. Never trust client-supplied durationMinutes:
// a paid session must always get its full allotted time.
const BOOKING_DURATION_MINUTES: Record<string, number> = {
  consultation: 15,
  coaching: 60,
  'crisis-coaching': 60,
  'readiness-intensive': 90,
  'aftercare-planning': 30,
  'intervention-contract': 60,
};

// Canonical length for a known session type, else undefined (never trusts other input).
function knownBookingDurationMinutes(bookingType: unknown): number | undefined {
  if (typeof bookingType !== 'string' || !Object.prototype.hasOwnProperty.call(BOOKING_DURATION_MINUTES, bookingType)) return undefined;
  return BOOKING_DURATION_MINUTES[bookingType];
}

function resolveBookingDurationMinutes(bookingType: string, requested: unknown): number {
  const canonical = BOOKING_DURATION_MINUTES[bookingType];
  if (typeof canonical === 'number') return canonical;
  if (typeof requested === 'number' && Number.isFinite(requested)) {
    return Math.min(Math.max(requested, 15), 180);
  }
  return 60;
}
const SITE_URL = 'https://freedominterventions.com';
const PACIFIC_TZ = 'America/Los_Angeles';
// A pending (checkout-in-progress) booking holds its slot for this long.
const PENDING_HOLD_MS = 30 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;
const ABANDONED_CART_TYPES = ['crisis-coaching', 'readiness-intensive'];
const CHECKOUT_TRACKING_ERROR = 'We could not start checkout. Please try again, or call (458) 298-8000.';
// contract_metadata keys only the server may set (contracts ensureReadinessBooking).
const SERVER_OWNED_CONTRACT_METADATA_KEYS = ['contract_id', 'follow_up_included'];
// Appended to bookings.notes when a paid booking is confirmed into a taken or past slot
// (send-booking-confirmation keeps it when it writes the Zoom details).
const SLOT_CONFLICT_MARKER = '⚠️ SLOT CONFLICT – needs reschedule';
const OWNER_ALERT_EMAIL = 'matt@freedominterventions.com';

function sanitizeClientContractMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const cleaned: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const key of SERVER_OWNED_CONTRACT_METADATA_KEYS) delete cleaned[key];
  return cleaned;
}

// Only redirect Square checkout back to our own site (or a Lovable preview / local dev).
function resolveRedirectOrigin(req: Request): string {
  const origin = req.headers.get('origin');
  if (!origin) return SITE_URL;
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    if (url.protocol === 'https:' && (
      host === 'freedominterventions.com' ||
      host === 'www.freedominterventions.com' ||
      host.endsWith('.lovable.app') ||
      host.endsWith('.lovableproject.com')
    )) return url.origin;
    if (url.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) return url.origin;
  } catch {
    // fall through
  }
  return SITE_URL;
}

// A client-supplied redirect must be a same-site path, never an absolute/protocol-relative URL.
function safeRedirectPath(path: unknown, fallback: string): string {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return fallback;
  }
  return path;
}

// Minutes Pacific time is offset from UTC at the given instant (e.g. -420 during PDT).
function pacificOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TZ,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return Math.round((asUtc - at.getTime()) / 60000);
}

// Bookings store Pacific wall-clock date/time; convert to the real instant (DST-aware).
function pacificWallTimeToInstant(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wallAsUtc = Date.UTC(y, m - 1, d, hh, mm);
  let offset = pacificOffsetMinutes(new Date(wallAsUtc));
  let instant = wallAsUtc - offset * 60000;
  const corrected = pacificOffsetMinutes(new Date(instant));
  if (corrected !== offset) {
    offset = corrected;
    instant = wallAsUtc - offset * 60000;
  }
  return new Date(instant);
}

function normalizeSlotTime(time: string): string {
  return time.slice(0, 5);
}

// Rejects a slot that is malformed, in the past, outside availability, or already
// held by a confirmed booking / recent pending checkout. Holds created by the same
// email are ignored so a customer can retry their own abandoned checkout.
async function assertSlotAvailable(
  supabase: any,
  date: unknown,
  time: unknown,
  opts: { excludeBookingId?: string; holderEmail?: string; durationMinutes?: number } = {},
) {
  if (typeof date !== 'string' || !DATE_RE.test(date) || typeof time !== 'string' || !TIME_RE.test(time)) {
    throw new Error('Invalid booking date or time');
  }
  const slots = await generateTimeSlots(date, supabase, opts);
  if (!slots.includes(normalizeSlotTime(time))) {
    throw new Error('That time is no longer available. Please choose another time.');
  }
}

async function markAbandonedCartsRecovered(supabase: any, email: string, bookingType: string) {
  const { error } = await supabase
    .from('abandoned_carts')
    .update({ status: 'recovered', recovered_at: new Date().toISOString() })
    .eq('customer_email', email.toLowerCase().trim())
    .eq('booking_type', bookingType)
    .in('status', ['pending', 'recovery_sent']);
  if (error) console.error('Failed to mark abandoned carts recovered:', error);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// What the payment-return page should tell the client: 'paid_needs_reschedule' when the
// paid slot turned out to be taken or already past (see flagSlotConflict).
const fulfillmentStateFromNotes = (notes: unknown) =>
  String(notes ?? '').includes(SLOT_CONFLICT_MARKER) ? 'paid_needs_reschedule' : 'ready';

// A session whose start time has passed cannot be moved by the client: otherwise one
// payment could be rescheduled into new sessions forever. The exception is a paid booking
// that landed in an unusable slot and is waiting for a new time.
function sessionAlreadyStarted(booking: { booking_date: unknown; booking_time: unknown; notes?: unknown }): boolean {
  if (String(booking.notes ?? '').includes(SLOT_CONFLICT_MARKER)) return false;
  if (typeof booking.booking_date !== 'string' || !DATE_RE.test(booking.booking_date) ||
      typeof booking.booking_time !== 'string' || !TIME_RE.test(booking.booking_time)) return false;
  return pacificWallTimeToInstant(booking.booking_date, normalizeSlotTime(booking.booking_time)).getTime() <= Date.now();
}
const SESSION_PASSED_MESSAGE = 'This session\'s scheduled time has already passed, so it can no longer be rescheduled online. Please call Freedom Interventions at (458) 298-8000.';

// Two people can pass the availability check for the same time within the same instant.
// After writing a booking, look again: if another booking for an overlapping time was
// there first, this one gives the time up.
async function lostSlotRace(
  supabase: any,
  booking: { id: string; booking_type: string; booking_date: string; booking_time: string; duration_minutes: number | null; created_at?: string | null },
  holderEmail: string,
): Promise<boolean> {
  const { data: others, error } = await supabase
    .from('bookings')
    .select('id, booking_type, booking_time, duration_minutes, status, created_at, customer_email')
    .eq('booking_date', booking.booking_date)
    .in('status', ['confirmed', 'pending'])
    .neq('id', booking.id);
  if (error) {
    console.error('Post-booking slot check failed:', booking.id, error);
    return false;
  }
  const range = (b: { booking_type: string; booking_time: string; duration_minutes: number | null }): [number, number] => {
    const [h, m] = b.booking_time.split(':').map(Number);
    const start = h * 60 + m;
    return [start, start + Math.max(resolveBookingDurationMinutes(b.booking_type, b.duration_minutes), 1)];
  };
  const [start, end] = range(booking);
  const mine = booking.created_at ? new Date(booking.created_at).getTime() : Date.now();
  const holdCutoffMs = Date.now() - PENDING_HOLD_MS;
  return ((others || []) as Array<{ id: string; booking_type: string; booking_time: string; duration_minutes: number | null; status: string; created_at: string; customer_email: string | null }>).some((other) => {
    if (typeof other.booking_time !== 'string' || !TIME_RE.test(other.booking_time)) return false;
    const created = new Date(other.created_at).getTime();
    // Same rules as the availability check: an expired checkout hold, or this person's own
    // unfinished checkout, does not take the time away from them.
    if (other.status === 'pending' && (created < holdCutoffMs || other.customer_email?.toLowerCase() === holderEmail)) return false;
    const [otherStart, otherEnd] = range(other);
    if (!(otherStart < end && start < otherEnd)) return false;
    // The earlier booking keeps the time; an exact tie goes to the lower id so that
    // exactly one of the two gives way.
    return created < mine || (created === mine && other.id < booking.id);
  });
}

type SlotBooking = {
  id: string;
  booking_type: string;
  booking_date: string;
  booking_time: string;
  duration_minutes: number | null;
  customer_name: string | null;
  customer_email: string | null;
};

// A paid booking can be confirmed after its pending hold expired (the Square link stays
// payable), so by then the slot may belong to another confirmed booking or be in the past.
async function findSlotConflicts(supabase: any, booking: SlotBooking): Promise<{ inPast: boolean; overlapping: SlotBooking[] }> {
  if (typeof booking.booking_date !== 'string' || !DATE_RE.test(booking.booking_date) ||
      typeof booking.booking_time !== 'string' || !TIME_RE.test(booking.booking_time)) {
    return { inPast: false, overlapping: [] };
  }
  const inPast = pacificWallTimeToInstant(booking.booking_date, normalizeSlotTime(booking.booking_time)).getTime() <= Date.now();
  const minuteRange = (b: SlotBooking): [number, number] => {
    const [h, m] = b.booking_time.split(':').map(Number);
    const start = h * 60 + m;
    return [start, start + Math.max(resolveBookingDurationMinutes(b.booking_type, b.duration_minutes), 1)];
  };
  const { data: others, error } = await supabase
    .from('bookings')
    .select('id, booking_type, booking_date, booking_time, duration_minutes, customer_name, customer_email')
    .eq('booking_date', booking.booking_date)
    .eq('status', 'confirmed')
    .neq('id', booking.id);
  if (error) throw error;
  const [start, end] = minuteRange(booking);
  const overlapping = ((others || []) as SlotBooking[]).filter((b) => {
    if (typeof b.booking_time !== 'string' || !TIME_RE.test(b.booking_time)) return false;
    const [otherStart, otherEnd] = minuteRange(b);
    return otherStart < end && start < otherEnd;
  });
  return { inPast, overlapping };
}

// Keeps the paid booking (the customer paid), but marks it for reschedule and tells Matt.
async function flagSlotConflict(
  supabase: any,
  booking: SlotBooking,
  conflict: { inPast: boolean; overlapping: SlotBooking[] },
) {
  // Compare-and-swap on notes so a concurrent Zoom claim/write is never clobbered.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: current, error: readError } = await supabase
      .from('bookings')
      .select('notes')
      .eq('id', booking.id)
      .maybeSingle();
    if (readError || !current) {
      console.error('Failed to read booking notes for slot-conflict flag:', booking.id, readError);
      break;
    }
    const notes: string | null = current.notes ?? null;
    if (notes?.includes(SLOT_CONFLICT_MARKER)) break;
    let flagQuery = supabase
      .from('bookings')
      .update({ notes: notes ? `${notes}\n${SLOT_CONFLICT_MARKER}` : SLOT_CONFLICT_MARKER, updated_at: new Date().toISOString() })
      .eq('id', booking.id);
    flagQuery = notes == null ? flagQuery.is('notes', null) : flagQuery.eq('notes', notes);
    const { data: flagged, error: flagError } = await flagQuery.select('id');
    if (flagError) {
      console.error('Failed to flag slot conflict on booking:', booking.id, flagError);
      break;
    }
    if (flagged && flagged.length > 0) break;
  }

  const describe = (b: SlotBooking) => `
    <li>
      <strong>Booking ID:</strong> ${escapeHtml(b.id)}<br>
      <strong>Name:</strong> ${escapeHtml(b.customer_name)}<br>
      <strong>Email:</strong> ${escapeHtml(b.customer_email)}<br>
      <strong>Type:</strong> ${escapeHtml(b.booking_type)}<br>
      <strong>Date/time (Pacific):</strong> ${escapeHtml(b.booking_date)} ${escapeHtml(normalizeSlotTime(String(b.booking_time)))}
      (${escapeHtml(resolveBookingDurationMinutes(b.booking_type, b.duration_minutes))} min)
    </li>`;
  const reasons = [
    conflict.inPast ? '<li>The booked time had already passed when payment was confirmed.</li>' : '',
    conflict.overlapping.length > 0 ? '<li>The slot overlaps another confirmed booking (the pending hold expired before payment).</li>' : '',
  ].join('');
  try {
    await sendSystemEmail({
      to: OWNER_ALERT_EMAIL,
      subject: `Slot conflict: paid booking needs reschedule - ${String(booking.customer_name ?? '').replace(/[\r\n]+/g, ' ')}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h1 style="color: #b91c1c;">${escapeHtml(SLOT_CONFLICT_MARKER)}</h1>
          <p>A paid booking was confirmed (payment kept, confirmation sent as usual) but its slot is no longer valid:</p>
          <ul>${reasons}</ul>
          <h2>Paid booking</h2>
          <ul>${describe(booking)}</ul>
          ${conflict.overlapping.length > 0 ? `<h2>Conflicting confirmed booking(s)</h2><ul>${conflict.overlapping.map(describe).join('')}</ul>` : ''}
          <p>Please contact the customer to reschedule.</p>
        </div>
      `,
    });
  } catch (alertError) {
    console.error('Failed to send slot-conflict alert:', booking.id, alertError);
  }
}

// The full run happens exactly once, by whichever path (browser verify or Square webhook)
// actually flipped a paid booking from pending to confirmed. `idempotentOnly` re-runs just
// the retry-safe parts (Zoom confirmation, which claims/skips per booking, and abandoned-cart
// recovery) so a Square webhook retry can finish a fulfillment that failed; the Spine
// payment event is never repeated.
async function fulfillPaidBooking(
  supabase: any,
  bookingId: string,
  opts: { idempotentOnly?: boolean } = {},
): Promise<{ confirmationError: string | null }> {
  const { data: booking, error } = await supabase
    .from('bookings')
    .select('id, booking_type, booking_date, booking_time, duration_minutes, customer_name, customer_email, customer_phone, amount_cents, status, notes')
    .eq('id', bookingId)
    .maybeSingle();
  if (error || !booking) {
    console.error('fulfillPaidBooking: booking not found', bookingId, error);
    return { confirmationError: 'Booking not found' };
  }
  if (booking.status !== 'confirmed') {
    console.log('fulfillPaidBooking: booking is not confirmed; nothing to fulfill', bookingId, booking.status);
    return { confirmationError: null };
  }

  // Before the confirmation, so the conflict marker is on the row when the Zoom details are
  // written. Never blocks fulfillment.
  const checkSlotConflict = async () => {
    try {
      const conflict = await findSlotConflicts(supabase, booking as SlotBooking);
      if (conflict.inPast || conflict.overlapping.length > 0) {
        console.warn('Paid booking confirmed into a taken or past slot; flagging for reschedule:', booking.id, {
          inPast: conflict.inPast,
          overlapping: conflict.overlapping.map((b) => b.id),
        });
        await flagSlotConflict(supabase, booking as SlotBooking, conflict);
      }
    } catch (conflictError) {
      console.error('Slot conflict check failed:', booking.id, conflictError);
    }
  };

  if (opts.idempotentOnly) {
    // A first run that died before sending the confirmation (no Zoom details yet) may also
    // have died before the slot check; a row that already has its Zoom details was checked.
    const notes = String(booking.notes ?? '');
    if (!notes.includes('Join URL:') && !notes.includes(SLOT_CONFLICT_MARKER)) await checkSlotConflict();
    let retryError: string | null = null;
    const { error: retryInvokeError } = await supabase.functions.invoke('send-booking-confirmation', {
      body: { bookingId: booking.id },
    });
    if (retryInvokeError) {
      retryError = retryInvokeError.message || 'Confirmation failed';
      console.error('Retry of booking confirmation failed:', booking.id, retryInvokeError);
    }
    await markAbandonedCartsRecovered(supabase, booking.customer_email, booking.booking_type);
    return { confirmationError: retryError };
  }

  await checkSlotConflict();

  let confirmationError: string | null = null;
  const { error: invokeError } = await supabase.functions.invoke('send-booking-confirmation', {
    body: { bookingId: booking.id },
  });
  if (invokeError) {
    confirmationError = invokeError.message || 'Confirmation failed';
    console.error('Failed to send booking confirmation:', booking.id, invokeError);
  }

  try {
    await enqueueSpineEvent(
      "payment",
      {
        email: booking.customer_email ?? null,
        phone: booking.customer_phone ?? null,
        name: booking.customer_name ?? null,
        props: { source: "booking", booking_type: booking.booking_type },
        payment: { processor: "square", amount_cents: booking.amount_cents ?? 0, kind: "intervention" },
      },
      supabase,
    );
  } catch (spineError) {
    console.error("Spine enqueue failed (payment/booking):", spineError);
  }

  await markAbandonedCartsRecovered(supabase, booking.customer_email, booking.booking_type);
  return { confirmationError };
}

// Rate limiting is handled via shared durable limiter (public.check_rate_limit RPC).

// Input validation helpers
function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 255;
}

function validateString(value: string, maxLength: number): boolean {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

function sanitizeString(value: string): string {
  return value.trim().slice(0, 255);
}

function normalizeAttribution(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function upsertBookingCrm(
  supabase: any,
  booking: { id: string },
  payload: {
    customerName: string;
    customerEmail: string;
    customerPhone: string | null;
    bookingType: string;
    sourceAttribution: Record<string, unknown>;
  }
) {
  const nameParts = payload.customerName.trim().split(/\s+/);
  const firstName = nameParts[0] || null;
  const lastName = nameParts.slice(1).join(' ') || null;
  // Free bookings (consultation, aftercare planning) must not be filed as paid sessions.
  const isFreeBooking = payload.bookingType === 'consultation' || payload.bookingType === 'aftercare-planning';
  const revenuePath = payload.bookingType === 'consultation'
    ? 'free_consultation'
    : payload.bookingType === 'aftercare-planning'
    ? 'aftercare_planning'
    : payload.bookingType === 'readiness-intensive'
    ? 'family_readiness_intensive'
    : 'crisis_coaching';
  const leadScore = payload.bookingType === 'consultation' ? 50 : payload.bookingType === 'aftercare-planning' ? 60 : payload.bookingType === 'readiness-intensive' ? 95 : 70;

  try {
    const { error } = await upsertCrmContact(supabase, {
      email: payload.customerEmail,
      first_name: firstName,
      last_name: lastName,
      phone: payload.customerPhone,
      source: 'booking',
      source_id: booking.id,
      source_attribution: payload.sourceAttribution,
      lead_score: leadScore,
      revenue_path: revenuePath,
      pipeline_status: isFreeBooking ? 'consultation_booked' : 'paid_booking_started',
      next_action: payload.bookingType === 'consultation'
        ? 'Review source, assessment status, and prepare for consultation'
        : payload.bookingType === 'aftercare-planning'
        ? 'Review treatment history and prepare aftercare planning session'
        : 'Confirm payment and prepare paid session',
      next_action_due_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    if (error) console.error('CRM upsert failed for booking', booking.id, error);
  } catch (crmError) {
    console.error('CRM upsert threw for booking', booking.id, crmError);
  }
}

async function queueConsultationPrep(
  supabase: any,
  booking: { id: string },
  payload: {
    customerName: string;
    customerEmail: string;
    customerPhone: string | null;
    sourceAttribution: Record<string, unknown>;
  }
) {
  const firstName = payload.customerName.trim().split(/\s+/)[0] || 'there';
  const assessmentUrl = `${SITE_URL}/assessment`;
  const { error } = await supabase.from('freedom_followup_queue').insert({
    lead_type: 'consultation',
    lead_id: booking.id,
    contact_email: payload.customerEmail,
    contact_name: payload.customerName,
    contact_phone: payload.customerPhone,
    followup_reason: 'consultation_assessment_prompt',
    priority: 'high',
    sequence_step: 1,
    subject: `${firstName}, one thing before our consultation`,
    body_html: `
      <p>Hi ${escapeHtml(firstName)},</p>
      <p>Before our consultation, please complete the family assessment if you have not already. It gives me the clearest picture of urgency, safety, treatment history, leverage, and family alignment before we talk.</p>
      <p><a href="${assessmentUrl}">Complete the family assessment</a></p>
      <p>If things escalate before our call, you can call me directly at <a href="tel:+14582988000">458-298-8000</a>.</p>
      <p>- Matt Brown<br>Freedom Interventions</p>
    `,
    source_attribution: payload.sourceAttribution,
    due_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  });
  if (error) console.error('Failed to queue consultation prep followup:', error);
}

function resolveBookingAmountCents(bookingType: string): number {
  return BOOKING_FEES_CENTS[bookingType] ?? -1;
}

async function verifySquareOrderPaid(orderId: string, expectedAmountCents: number) {
  if (!SQUARE_ACCESS_TOKEN) throw new Error('Square access token is not configured');
  if (!SQUARE_LOCATION_ID) throw new Error('Square location ID is not configured');

  const orderResponse = await fetch(`${SQUARE_BASE_URL}/orders/${orderId}`, {
    headers: {
      'Authorization': `Bearer ${SQUARE_ACCESS_TOKEN}`,
      'Square-Version': '2024-01-18',
    },
  });
  const orderData = await orderResponse.json();
  if (!orderResponse.ok || orderData.errors) {
    throw new Error(orderData.errors?.[0]?.detail || 'Could not verify Square order');
  }

  const order = orderData.order;
  const orderAmount = order?.total_money?.amount;
  const locationMatches = !order?.location_id || order.location_id === SQUARE_LOCATION_ID;
  const amountMatches = typeof orderAmount === 'number' && orderAmount === expectedAmountCents;
  const isComplete = order?.state === 'COMPLETED';

  if (locationMatches && amountMatches && isComplete) {
    return { paid: true, order, paymentId: order?.tenders?.[0]?.payment_id ?? order?.tenders?.[0]?.id ?? null };
  }

  // Payment-link orders can stay OPEN even after the payment COMPLETED.
  // Fall back to the order's own payments: completed, full amount, not refunded, same location.
  console.log('Square order not COMPLETED; checking payments', { orderId, state: order?.state, tenders: order?.tenders?.length ?? 0 });
  if (locationMatches && amountMatches && order?.state !== 'CANCELED') {
    for (const tender of order?.tenders ?? []) {
      const paymentId = tender?.payment_id ?? tender?.id;
      if (!paymentId) continue;
      const res = await fetch(`${SQUARE_BASE_URL}/payments/${paymentId}`, {
        headers: { 'Authorization': `Bearer ${SQUARE_ACCESS_TOKEN}`, 'Square-Version': '2024-01-18' },
      });
      const pd = await res.json();
      const p = pd?.payment;
      if (
        res.ok && p && p.status === 'COMPLETED' && p.order_id === orderId &&
        p.amount_money?.amount === expectedAmountCents &&
        !(p.refunded_money?.amount > 0) &&
        (!p.location_id || p.location_id === SQUARE_LOCATION_ID)
      ) {
        return { paid: true, order, paymentId: p.id };
      }
    }
  }

  return { paid: false, order, paymentId: null };
}

export const handler = async (req: Request, clientFactory = createClient): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: { ...corsHeaders, ...maintenanceHeaders } });
  }

  const maintenance = await bookingMaintenanceGate(
    () => clientFactory(supabaseUrl, supabaseServiceKey), corsHeaders);
  if (maintenance) return maintenance;

  try {
    const { action, ...params } = await req.json();
    console.log(`Square booking action: ${action}`, { action, timestamp: new Date().toISOString() });

    const supabase = clientFactory(supabaseUrl, supabaseServiceKey);

    switch (action) {
      case 'get-available-slots': {
        const { date, bookingType, bookingId: ownBookingId, email: ownEmail } = params;
        if (!date || typeof date !== 'string' || !DATE_RE.test(date)) {
          throw new Error('Valid date is required');
        }
        // Optional: with a known session type, hide start times whose full length would
        // run into an already-taken hour.
        let slotDuration = knownBookingDurationMinutes(bookingType);
        // Rescheduling: the client's own session must not hide the times next to it. Only
        // honoured for a booking ID and email that match, as for the reschedule itself.
        let excludeBookingId: string | undefined;
        if (typeof ownBookingId === 'string' && UUID_RE.test(ownBookingId) && typeof ownEmail === 'string' && validateEmail(ownEmail)) {
          const { data: own } = await supabase
            .from('bookings')
            .select('id, booking_type, duration_minutes')
            .eq('id', ownBookingId)
            .eq('customer_email', ownEmail.toLowerCase().trim())
            .eq('status', 'confirmed')
            .maybeSingle();
          if (own) {
            excludeBookingId = own.id;
            slotDuration = resolveBookingDurationMinutes(own.booking_type, own.duration_minutes);
          }
        }
        const slots = await generateTimeSlots(date, supabase, { durationMinutes: slotDuration, excludeBookingId });
        return new Response(JSON.stringify({ slots }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'lookup-booking': {
        const { bookingId, email } = params;
        
        if (!bookingId || !email) {
          throw new Error('Booking ID and email are required');
        }

        // Validate inputs
        if (!validateString(bookingId, 100) || !validateEmail(email)) {
          throw new Error('Invalid booking ID or email format');
        }

        // A mistyped ID is "not found", not a server error.
        if (!UUID_RE.test(String(bookingId).trim())) {
          return new Response(JSON.stringify({ booking: null }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        const { data: found, error } = await supabase
          .from('bookings')
          .select('id, booking_type, booking_date, booking_time, customer_name, customer_email, status, notes')
          .eq('id', String(bookingId).trim())
          .eq('customer_email', email.toLowerCase().trim())
          .eq('status', 'confirmed')
          .maybeSingle();

        if (error) {
          console.error('Error looking up booking:', error);
          throw new Error('Failed to lookup booking');
        }
        if (found && sessionAlreadyStarted(found)) throw new Error(SESSION_PASSED_MESSAGE);
        // Internal notes (Zoom details) are not part of the answer.
        const booking = found ? (({ notes: _notes, ...rest }) => rest)(found) : null;

        return new Response(JSON.stringify({ booking }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'reschedule-booking': {
        const { bookingId, email, newDate, newTime } = params;
        
        if (!bookingId || !email || !newDate || !newTime) {
          throw new Error('Missing required fields for rescheduling');
        }

        // Validate inputs
        if (!validateString(bookingId, 100) || !validateEmail(email)) {
          throw new Error('Invalid booking ID or email format');
        }

        if (!validateString(newDate, 20) || !validateString(newTime, 10)) {
          throw new Error('Invalid date or time format');
        }

        // First verify the booking exists and email matches
        const { data: existingBooking, error: lookupError } = await supabase
          .from('bookings')
          .select('id, customer_email, customer_name, booking_type, duration_minutes, booking_date, booking_time, notes')
          .eq('id', bookingId)
          .eq('customer_email', email.toLowerCase().trim())
          .eq('status', 'confirmed')
          .maybeSingle();

        if (lookupError || !existingBooking) {
          console.error('Booking not found or email mismatch:', lookupError);
          throw new Error('Booking not found or email does not match');
        }

        if (sessionAlreadyStarted(existingBooking)) throw new Error(SESSION_PASSED_MESSAGE);

        // Server-side slot check: not in the past, inside availability, not held by someone else.
        await assertSlotAvailable(supabase, newDate, newTime, {
          excludeBookingId: existingBooking.id,
          durationMinutes: resolveBookingDurationMinutes(existingBooking.booking_type, existingBooking.duration_minutes),
        });

        // Update the booking (conditional on it still being confirmed). A new time needs a new reminder.
        const { data: updatedBooking, error: updateError } = await supabase
          .from('bookings')
          .update({
            booking_date: newDate,
            booking_time: normalizeSlotTime(newTime),
            reminder_sent: false,
            updated_at: new Date().toISOString()
          })
          .eq('id', bookingId)
          .eq('status', 'confirmed')
          .select('id, booking_type, booking_date, booking_time, status')
          .single();

        if (updateError || !updatedBooking) {
          console.error('Error updating booking:', updateError);
          throw new Error('Failed to reschedule booking');
        }

        console.log('Booking rescheduled successfully:', { bookingId: updatedBooking.id });

        // Send reschedule confirmation email (moves the Zoom meeting). Don't fail the reschedule if it fails.
        let confirmationError = false;
        const { data: emailResult, error: emailError } = await supabase.functions.invoke('send-booking-confirmation', {
          body: {
            bookingId: updatedBooking.id,
            isReschedule: true,
          }
        });
        if (emailError) {
          confirmationError = true;
          console.error('Failed to send reschedule confirmation email:', updatedBooking.id, emailError);
        } else if (emailResult?.pending === true) {
          // Another confirmation for this booking was still being sent (a reschedule within
          // moments of booking), so nothing went out for the new time.
          confirmationError = true;
          console.error('Reschedule confirmation skipped: an earlier confirmation was still in flight:', updatedBooking.id);
        }

        return new Response(JSON.stringify({
          success: true,
          booking: updatedBooking,
          confirmationError,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'create-checkout-link':
      case 'create-contract-payment-link': {
        const clientIP = getClientIp(req);
        const allowed = await checkRateLimit(supabase, `payment:${clientIP}`, 5, 3600);

        if (!allowed) {
          console.warn(`Rate limit exceeded for IP: ${clientIP}`);
          return new Response(JSON.stringify({
            error: 'Too many payment attempts. Please try again later.'
          }), {
            status: 429,
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json',
              'Retry-After': '3600'
            },
          });
        }

        const {
          amount,
          customerEmail,
          customerName,
          customerPhone,
          bookingDate,
          bookingTime,
          bookingType: paymentBookingType,
          durationMinutes,
          agreementAccepted,
          agreementSignerName,
          agreementSignedAt,
          agreementText,
          agreementVersion,
          discountCode,
          discountCents,
          contractMetadata,
          sourceAttribution,
        } = params;
        const normalizedSourceAttribution = normalizeAttribution(sourceAttribution);
        const clientNotes = validateClientNotes(params.clientNotes);

        if (!validateEmail(customerEmail)) {
          throw new Error('Invalid email address');
        }

        if (!validateString(customerName, 100)) {
          throw new Error('Invalid customer name');
        }

        const isContractPaymentLink = action === 'create-contract-payment-link';

        if (!isContractPaymentLink && (!validateString(bookingDate, 20) || !validateString(bookingTime, 10))) {
          throw new Error('Invalid booking date or time');
        }

        if (!isContractPaymentLink && (!paymentBookingType || !['consultation', 'crisis-coaching', 'readiness-intensive', 'coaching', 'intervention-contract'].includes(paymentBookingType))) {
          throw new Error('Valid booking type is required');
        }

        const normalizedBookingType = isContractPaymentLink ? 'intervention-contract' : paymentBookingType === 'coaching' ? 'crisis-coaching' : paymentBookingType;
        if (!isContractPaymentLink && normalizedBookingType === 'intervention-contract') {
          throw new Error('Intervention contract payments must be created from a signed contract');
        }
        // The Readiness Intensive is paid through the signed-agreement contract flow
        // (contracts create-payment-link); never sell it here without a signed agreement.
        if (!isContractPaymentLink && normalizedBookingType === 'readiness-intensive') {
          throw new Error('Readiness Intensive payments must be created from a signed agreement');
        }
        if (!isContractPaymentLink && (typeof amount !== 'number' || amount <= 0 || amount > 500000)) {
          throw new Error('Invalid payment amount');
        }
        const resolvedAmount = normalizedBookingType === 'intervention-contract'
          ? amount
          : resolveBookingAmountCents(normalizedBookingType);
        if (resolvedAmount <= 0 || resolvedAmount > 500000) {
          throw new Error('Invalid payment amount for booking type');
        }
        if (!isContractPaymentLink && amount !== resolvedAmount) {
          throw new Error('Payment amount does not match booking type');
        }
        const sanitizedName = sanitizeString(customerName);
        const sanitizedEmail = customerEmail.toLowerCase().trim();
        const sanitizedPhone = customerPhone ? sanitizeString(customerPhone).slice(0, 20) : null;

        const sessionLabel = normalizedBookingType === 'readiness-intensive'
          ? 'Family Readiness Intensive'
          : normalizedBookingType === 'crisis-coaching'
          ? 'Crisis Coaching Session'
          : normalizedBookingType === 'intervention-contract'
          ? 'Intervention Agreement'
          : 'Coaching session';

        if (action === 'create-contract-payment-link') {
          const { contractId, redirectPath, note } = params;
          if (!validateString(contractId, 100)) {
            throw new Error('Valid contract ID is required');
          }
          const { data: contract, error: contractError } = await supabase
            .from('contracts')
            .select('id, contract_type, amount_cents, client_email, status')
            .eq('id', contractId)
            .single();
          if (contractError || !contract) throw contractError || new Error('Contract not found');
          if (contract.status === 'paid') throw new Error('Contract has already been paid');
          if (contract.status === 'cancelled') throw new Error('This agreement is no longer active. Please contact Freedom Interventions.');
          if (contract.client_email !== sanitizedEmail) throw new Error('Customer email does not match this contract');
          if (typeof contract.amount_cents !== 'number' || contract.amount_cents <= 0) throw new Error('Contract amount is invalid');

          const origin = resolveRedirectOrigin(req);
          const successUrl = new URL(safeRedirectPath(redirectPath, '/start-contract?contract_status=success'), origin);
          successUrl.searchParams.set('contract_id', contractId);

          const checkoutResponse = await fetch(`${SQUARE_BASE_URL}/online-checkout/payment-links`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${SQUARE_ACCESS_TOKEN}`,
              'Content-Type': 'application/json',
              'Square-Version': '2024-01-18',
            },
            body: JSON.stringify({
              idempotency_key: crypto.randomUUID(),
              quick_pay: {
                name: contract.contract_type === 'readiness-intensive' ? 'Family Readiness Intensive' : sessionLabel,
                price_money: {
                  amount: contract.amount_cents,
                  currency: 'USD',
                },
                location_id: SQUARE_LOCATION_ID,
              },
              checkout_options: {
                redirect_url: successUrl.toString(),
                ask_for_shipping_address: false,
              },
              pre_populated_data: {
                buyer_email: sanitizedEmail,
              },
              description: note || `${sessionLabel} for ${sanitizedName}`,
            }),
          });

          const checkoutData = await checkoutResponse.json();
          console.log('Square contract checkout response status:', checkoutResponse.status);

          if (checkoutData.errors) {
            console.error('Square contract checkout link error:', checkoutData.errors);
            throw new Error(checkoutData.errors[0]?.detail || 'Failed to create contract payment link');
          }

          const paymentLinkId = checkoutData.payment_link?.id ?? null;
          const squareOrderId = checkoutData.payment_link?.order_id ?? null;
          // Without a stored order id the payment can never be verified, so never hand out the link.
          if (!squareOrderId || !checkoutData.payment_link?.url) {
            console.error('Square contract checkout link missing order id or url:', contractId);
            throw new Error(CHECKOUT_TRACKING_ERROR);
          }
          const { data: trackedContract, error: trackError } = await supabase
            .from('contracts')
            .update({
              payment_link_id: paymentLinkId,
              square_order_id: squareOrderId,
              updated_at: new Date().toISOString(),
            })
            .eq('id', contractId)
            .select('id');
          if (trackError || !trackedContract || trackedContract.length === 0) {
            console.error('Failed to store Square order id on contract:', contractId, trackError);
            throw new Error(CHECKOUT_TRACKING_ERROR);
          }

          return new Response(JSON.stringify({
            success: true,
            contractId,
            checkoutUrl: checkoutData.payment_link?.url,
            paymentLinkId,
            squareOrderId,
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Server-side slot check before holding the slot with a pending booking.
        await assertSlotAvailable(supabase, bookingDate, bookingTime, {
          holderEmail: sanitizedEmail,
          durationMinutes: resolveBookingDurationMinutes(normalizedBookingType, durationMinutes),
        });

        const requiresAgreementStorage = normalizedBookingType === 'readiness-intensive' || normalizedBookingType === 'intervention-contract';

        // A family who just tried to pay saw an error: tell Matt so he can reach them.
        const alertCheckoutFailure = (reason: string) => sendOwnerAlert(supabase, {
          key: `checkout-fail:${sanitizedEmail}:${normalizedBookingType}`,
          subject: "A family tried to pay online but checkout failed",
          details: {
            Session: normalizedBookingType,
            Name: sanitizedName,
            Email: sanitizedEmail,
            Phone: sanitizedPhone,
            "Requested time": `${bookingDate} ${bookingTime} (Pacific)`,
            Reason: reason,
          },
          action: "They saw an error at checkout. Call or email them to help them book.",
        });
        const bookingPayload = {
          booking_type: normalizedBookingType,
          customer_name: sanitizedName,
          customer_email: sanitizedEmail,
          customer_phone: sanitizedPhone,
          client_notes: clientNotes,
          booking_date: bookingDate,
          booking_time: normalizeSlotTime(bookingTime),
          duration_minutes: resolveBookingDurationMinutes(normalizedBookingType, durationMinutes),
          status: 'pending',
          payment_id: null,
          amount_cents: resolvedAmount,
          agreement_accepted: requiresAgreementStorage ? agreementAccepted === true : false,
          agreement_signer_name: requiresAgreementStorage && validateString(agreementSignerName, 100) ? sanitizeString(agreementSignerName) : null,
          agreement_signed_at: requiresAgreementStorage ? (typeof agreementSignedAt === 'string' ? agreementSignedAt : new Date().toISOString()) : null,
          agreement_text: requiresAgreementStorage && validateString(agreementText, 30000) ? agreementText.trim() : null,
          agreement_version: requiresAgreementStorage && validateString(agreementVersion, 50) ? agreementVersion.trim() : null,
          discount_code: typeof discountCode === 'string' && discountCode.trim().length > 0 ? sanitizeString(discountCode).slice(0, 40) : null,
          discount_cents: typeof discountCents === 'number' && discountCents >= 0 ? discountCents : null,
          contract_metadata: sanitizeClientContractMetadata(contractMetadata),
          source_attribution: normalizedSourceAttribution,
        };

        const { data: booking, error: bookingError } = await supabase
          .from('bookings')
          .insert(bookingPayload)
          .select()
          .single();

        if (bookingError) {
          console.error('Error creating booking for checkout link:', bookingError);
          throw new Error('Failed to create booking before checkout');
        }

        await upsertBookingCrm(supabase, booking, {
          customerName: sanitizedName,
          customerEmail: sanitizedEmail,
          customerPhone: sanitizedPhone,
          bookingType: normalizedBookingType,
          sourceAttribution: normalizedSourceAttribution,
        });

        // No PII (name/email/phone) in the redirect URL; the success page only needs these ids.
        const origin = resolveRedirectOrigin(req);
        const successUrl = new URL(normalizedBookingType === 'intervention-contract' ? '/start-contract' : '/#booking', origin);
        successUrl.searchParams.set('square_status', 'success');
        successUrl.searchParams.set('booking_id', booking.id);
        successUrl.searchParams.set('type', normalizedBookingType);
        successUrl.searchParams.set('date', bookingDate);
        successUrl.searchParams.set('time', normalizeSlotTime(bookingTime));

        // The pending row already holds the slot: on any checkout failure, release it
        // (conditional on it still being pending) instead of blocking the slot for 30 minutes.
        const releasePendingHold = async () => {
          const { error: releaseError } = await supabase
            .from('bookings')
            .update({ status: 'cancelled', updated_at: new Date().toISOString() })
            .eq('id', booking.id)
            .eq('status', 'pending');
          if (releaseError) console.error('Failed to release pending booking:', booking.id, releaseError);
        };

        let checkoutData: any;
        try {
          const checkoutResponse = await fetch(`${SQUARE_BASE_URL}/online-checkout/payment-links`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${SQUARE_ACCESS_TOKEN}`,
              'Content-Type': 'application/json',
              'Square-Version': '2024-01-18',
            },
            body: JSON.stringify({
              idempotency_key: crypto.randomUUID(),
              quick_pay: {
                name: sessionLabel,
                price_money: {
                  amount: resolvedAmount,
                  currency: 'USD',
                },
                location_id: SQUARE_LOCATION_ID,
              },
              checkout_options: {
                redirect_url: successUrl.toString(),
                ask_for_shipping_address: false,
              },
              pre_populated_data: {
                buyer_email: sanitizedEmail,
              },
              description: `${sessionLabel} for ${sanitizedName} on ${bookingDate} at ${bookingTime}`,
            }),
          });

          checkoutData = await checkoutResponse.json();
          console.log('Square checkout response status:', checkoutResponse.status);
        } catch (squareError) {
          console.error('Square checkout link request failed:', booking.id, squareError);
          await releasePendingHold();
          await alertCheckoutFailure('Square payment-link request failed');
          throw new Error('Failed to create Square Checkout link');
        }

        if (checkoutData?.errors) {
          console.error('Square checkout link error:', checkoutData.errors);
          await releasePendingHold();
          await alertCheckoutFailure(`Square error: ${checkoutData.errors[0]?.detail ?? 'unknown'}`);
          throw new Error(checkoutData.errors[0]?.detail || 'Failed to create Square Checkout link');
        }

        const paymentLinkId = checkoutData?.payment_link?.id ?? null;
        const squareOrderId = checkoutData?.payment_link?.order_id ?? null;
        // Without a stored order id the payment can never be verified, so never hand out the
        // link; release the pending slot hold instead.
        const { data: trackedBooking, error: trackError } = squareOrderId && checkoutData?.payment_link?.url
          ? await supabase
            .from('bookings')
            .update({
              payment_link_id: paymentLinkId,
              square_order_id: squareOrderId,
              updated_at: new Date().toISOString(),
            })
            .eq('id', booking.id)
            .select('id')
          : { data: null, error: null };
        if (trackError || !trackedBooking || trackedBooking.length === 0) {
          console.error('Failed to store Square order id on booking:', booking.id, trackError);
          await releasePendingHold();
          await alertCheckoutFailure('Payment link created but could not be saved on the booking');
          throw new Error(CHECKOUT_TRACKING_ERROR);
        }

        return new Response(JSON.stringify({
          success: true,
          bookingId: booking.id,
          checkoutUrl: checkoutData?.payment_link?.url,
          paymentLinkId,
          squareOrderId,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'verify-booking-payment': {
        const { bookingId } = params;
        if (!validateString(bookingId, 100)) {
          throw new Error('Valid booking ID is required');
        }
        if (!UUID_RE.test(bookingId.trim())) throw new Error('Booking not found');

        const { data: booking, error: bookingError } = await supabase
          .from('bookings')
          .select('id, booking_type, booking_date, booking_time, amount_cents, payment_id, square_order_id, status, notes')
          .eq('id', bookingId.trim())
          .maybeSingle();
        if (bookingError) throw bookingError;
        if (!booking) throw new Error('Booking not found');
        // Only what the success page needs; never return customer PII or the Zoom link here.
        const publicBooking = (b: { id: string; booking_type: string; booking_date: string; booking_time: string; status: string; notes?: unknown }) => ({
          id: b.id,
          booking_type: b.booking_type,
          booking_date: b.booking_date,
          booking_time: b.booking_time,
          status: b.status,
          fulfillmentState: fulfillmentStateFromNotes(b.notes),
        });
        if (booking.status === 'confirmed' && booking.payment_id) {
          let missingConfirmationError = false;
          if (!booking.notes || !String(booking.notes).includes('Join URL:')) {
            console.log('Confirmed paid booking is missing Zoom details; sending confirmation now:', booking.id);
            const { error: emailError } = await supabase.functions.invoke('send-booking-confirmation', {
              body: { bookingId: booking.id }
            });
            if (emailError) {
              missingConfirmationError = true;
              console.error('Failed to send missing booking confirmation:', booking.id, emailError);
            }
          }
          return new Response(JSON.stringify({ success: true, paid: true, booking: publicBooking(booking), confirmationError: missingConfirmationError }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        if (!booking.square_order_id) throw new Error('Square order ID is missing for this booking');
        if (typeof booking.amount_cents !== 'number' || booking.amount_cents <= 0) throw new Error('Booking amount is invalid');

        const verification = await verifySquareOrderPaid(booking.square_order_id, booking.amount_cents);
        if (!verification.paid) {
          return new Response(JSON.stringify({ success: false, paid: false }), {
            status: 402,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        const verifiedPaymentId = verification.paymentId;
        // Conditional flip, only from the checkout's pending status: a cancelled/completed
        // booking is never revived, and only the path that actually moves it to confirmed
        // runs fulfillment (the Square webhook may be racing us).
        const { data: flipped, error: updateError } = await supabase
          .from('bookings')
          .update({
            status: 'confirmed',
            payment_id: typeof verifiedPaymentId === 'string' ? sanitizeString(verifiedPaymentId).slice(0, 200) : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', booking.id)
          .eq('status', 'pending')
          .select('id, booking_type, booking_date, booking_time, status');
        if (updateError) throw updateError;

        let confirmationError = false;
        let currentBooking = flipped?.[0] ?? null;
        if (currentBooking) {
          const result = await fulfillPaidBooking(supabase, booking.id);
          confirmationError = Boolean(result.confirmationError);
        } else {
          // Not flipped here: either the webhook confirmed it first, or the booking is no
          // longer active (cancelled/completed).
          const { data: latest, error: latestError } = await supabase
            .from('bookings')
            .select('id, booking_type, booking_date, booking_time, status')
            .eq('id', booking.id)
            .maybeSingle();
          if (latestError) throw latestError;
          if (!latest || latest.status !== 'confirmed') {
            return new Response(JSON.stringify({
              success: false,
              paid: true,
              error: 'This booking is no longer active. Please contact Freedom Interventions at (458) 298-8000.',
            }), {
              status: 409,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
          currentBooking = latest;
        }

        // The slot check during fulfilment may have just flagged this booking as needing a
        // new time, so read that fresh rather than from the row as it was before.
        const { data: afterFulfilment } = await supabase
          .from('bookings')
          .select('notes')
          .eq('id', booking.id)
          .maybeSingle();

        return new Response(JSON.stringify({
          success: true,
          paid: true,
          booking: publicBooking({ ...currentBooking, notes: afterFulfilment?.notes }),
          confirmationError,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Service-only: the Square webhook calls this after it flips a booking to confirmed
      // (or with idempotentOnly when the booking was already confirmed, to finish a retry).
      case 'fulfill-paid-booking': {
        if (!(await isServiceRoleRequest(req))) return unauthorized(corsHeaders);
        const { bookingId, idempotentOnly } = params;
        if (!validateString(bookingId, 100)) throw new Error('Valid booking ID is required');
        const result = await fulfillPaidBooking(supabase, bookingId, { idempotentOnly: idempotentOnly === true });
        return new Response(JSON.stringify({ success: !result.confirmationError, ...result }), {
          status: result.confirmationError ? 502 : 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Service-only: lets other functions (contracts) run the same slot check.
      case 'check-slot': {
        if (!(await isServiceRoleRequest(req))) return unauthorized(corsHeaders);
        const { date, time, holderEmail, bookingType } = params;
        let available = true;
        try {
          await assertSlotAvailable(supabase, date, time, {
            holderEmail: typeof holderEmail === 'string' ? holderEmail.toLowerCase().trim() : undefined,
            durationMinutes: knownBookingDurationMinutes(bookingType),
          });
        } catch (slotError) {
          available = false;
          console.log('Slot unavailable:', { date, time, reason: slotError instanceof Error ? slotError.message : slotError });
        }
        return new Response(JSON.stringify({ available }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Captures a paid-booking lead before checkout (the browser can no longer insert directly).
      case 'capture-abandoned-cart': {
        const clientIP = getClientIp(req);
        const allowed = await checkRateLimit(supabase, `cart:${clientIP}`, 10, 3600);
        if (!allowed) {
          return new Response(JSON.stringify({ error: 'Too many requests. Please try again later.' }), {
            status: 429,
            headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '3600' },
          });
        }

        const { customerName, customerEmail, customerPhone, bookingType, bookingDate, bookingTime, sourceAttribution } = params;
        if (!validateString(customerName, 100)) throw new Error('Valid customer name is required');
        if (!validateEmail(customerEmail)) throw new Error('Valid email address is required');
        if (customerPhone && !validateString(customerPhone, 20)) throw new Error('Invalid phone number');
        if (!ABANDONED_CART_TYPES.includes(bookingType)) throw new Error('Valid booking type is required');
        if (bookingDate != null && (typeof bookingDate !== 'string' || !DATE_RE.test(bookingDate))) throw new Error('Invalid booking date');
        if (bookingTime != null && (typeof bookingTime !== 'string' || !TIME_RE.test(bookingTime))) throw new Error('Invalid booking time');

        // This endpoint is anonymous and the recovery cron later emails the address, so also
        // cap captures per email address (not just per IP).
        const emailAllowed = await checkRateLimit(supabase, `cart-email:${customerEmail.toLowerCase().trim()}`, 2, 86400);
        if (!emailAllowed) {
          return new Response(JSON.stringify({ error: 'Too many requests. Please try again later.' }), {
            status: 429,
            headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '86400' },
          });
        }

        const { data: cart, error: cartError } = await supabase
          .from('abandoned_carts')
          .insert({
            customer_name: sanitizeString(customerName),
            customer_email: customerEmail.toLowerCase().trim(),
            customer_phone: customerPhone ? sanitizeString(customerPhone).slice(0, 20) : null,
            booking_type: bookingType,
            booking_date: bookingDate ?? null,
            booking_time: bookingTime ? normalizeSlotTime(bookingTime) : null,
            amount_cents: resolveBookingAmountCents(bookingType),
            source_attribution: normalizeAttribution(sourceAttribution),
          })
          .select('id')
          .single();
        if (cartError || !cart) {
          console.error('Failed to capture abandoned cart:', cartError);
          throw new Error('Failed to save booking details');
        }
        return new Response(JSON.stringify({ success: true, cartId: cart.id }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'create-booking': {
        // Rate limit check for booking creation
        const clientIP = getClientIp(req);
        const allowed = await checkRateLimit(supabase, `booking:${clientIP}`, 5, 3600);

        if (!allowed) {
          console.warn(`Booking rate limit exceeded for IP: ${clientIP}`);
          return new Response(JSON.stringify({
            error: 'Too many booking attempts. Please try again later.'
          }), {
            status: 429,
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json',
              'Retry-After': '3600'
            },
          });
        }

        const { bookingType, customerName, customerEmail, customerPhone, bookingDate, bookingTime, durationMinutes, agreementAccepted, agreementSignerName, agreementSignedAt, agreementText, agreementVersion, discountCode, discountCents, contractMetadata, sourceAttribution } = params;
        const normalizedSourceAttribution = normalizeAttribution(sourceAttribution);
        const clientNotes = validateClientNotes(params.clientNotes);

        // Validate required fields
        if (!validateString(customerName, 100)) {
          throw new Error('Valid customer name is required');
        }

        if (!validateEmail(customerEmail)) {
          throw new Error('Valid email address is required');
        }

        if (!validateString(bookingDate, 20) || !validateString(bookingTime, 10)) {
          throw new Error('Valid booking date and time are required');
        }

        if (!bookingType || !['consultation', 'crisis-coaching', 'readiness-intensive', 'aftercare-planning', 'coaching', 'intervention-contract'].includes(bookingType)) {
          throw new Error('Valid booking type is required');
        }

        // Normalize legacy 'coaching' -> 'crisis-coaching'
        const normalizedBookingType = bookingType === 'coaching' ? 'crisis-coaching' : bookingType;
        if (resolveBookingAmountCents(normalizedBookingType) > 0 || normalizedBookingType === 'intervention-contract') {
          throw new Error('Paid bookings must be created through verified Square checkout');
        }

        if (normalizedBookingType === 'readiness-intensive' || normalizedBookingType === 'intervention-contract') {
          if (agreementAccepted !== true) {
            throw new Error('Agreement acceptance is required for this contract flow');
          }
          if (!validateString(agreementSignerName, 100)) {
            throw new Error('Agreement signer name is required for this contract flow');
          }
          if (!validateString(agreementText, 30000)) {
            throw new Error('Agreement text is required for this contract flow');
          }
          if (!validateString(agreementVersion, 50)) {
            throw new Error('Agreement version is required for this contract flow');
          }
        }

        // Server-side slot check: reject past, unavailable, or already-held slots.
        await assertSlotAvailable(supabase, bookingDate, bookingTime, {
          holderEmail: customerEmail.toLowerCase().trim(),
          durationMinutes: resolveBookingDurationMinutes(normalizedBookingType, durationMinutes),
        });

        const requiresAgreementStorage = normalizedBookingType === 'readiness-intensive' || normalizedBookingType === 'intervention-contract';

        const sanitizedData = {
          booking_type: normalizedBookingType,
          customer_name: sanitizeString(customerName),
          customer_email: customerEmail.toLowerCase().trim(),
          customer_phone: customerPhone ? sanitizeString(customerPhone).slice(0, 20) : null,
          client_notes: clientNotes,
          booking_date: bookingDate,
          booking_time: normalizeSlotTime(bookingTime),
          duration_minutes: resolveBookingDurationMinutes(normalizedBookingType, durationMinutes),
          status: 'confirmed',
          // create-booking only accepts free booking types; never trust client-sent payment data.
          payment_id: null,
          amount_cents: null,
          agreement_accepted: requiresAgreementStorage ? agreementAccepted === true : false,
          agreement_signer_name: requiresAgreementStorage ? sanitizeString(agreementSignerName) : null,
          agreement_signed_at: requiresAgreementStorage ? (typeof agreementSignedAt === 'string' ? agreementSignedAt : new Date().toISOString()) : null,
          agreement_text: requiresAgreementStorage ? agreementText.trim() : null,
          agreement_version: requiresAgreementStorage ? agreementVersion.trim() : null,
          discount_code: typeof discountCode === 'string' && discountCode.trim().length > 0 ? sanitizeString(discountCode).slice(0, 40) : null,
          discount_cents: typeof discountCents === 'number' && discountCents >= 0 ? discountCents : null,
          contract_metadata: sanitizeClientContractMetadata(contractMetadata),
          source_attribution: normalizedSourceAttribution,
        };

        console.log('Creating booking:', { 
          type: sanitizedData.booking_type,
          date: sanitizedData.booking_date,
          time: sanitizedData.booking_time,
        });

        const { data: booking, error: bookingError } = await supabase
          .from('bookings')
          .insert(sanitizedData)
          .select("id, booking_type, booking_date, booking_time, duration_minutes, status, amount_cents, created_at")
          .single();

        if (bookingError) {
          console.error('Error creating booking:', bookingError);
          throw new Error('Failed to create booking');
        }

        // Someone else took this time in the same instant: give it up before anything is
        // sent, rather than confirm two families for one slot.
        if (await lostSlotRace(supabase, booking, sanitizedData.customer_email)) {
          const { error: backOutError } = await supabase
            .from('bookings')
            .update({ status: 'cancelled', updated_at: new Date().toISOString() })
            .eq('id', booking.id);
          if (backOutError) console.error('Failed to back out a double booking:', booking.id, backOutError);
          else throw new Error('That time is no longer available. Please choose another time.');
        }

        console.log('Booking created successfully:', { bookingId: booking.id });

        await upsertBookingCrm(supabase, booking, {
          customerName: sanitizedData.customer_name,
          customerEmail: sanitizedData.customer_email,
          customerPhone: sanitizedData.customer_phone,
          bookingType: sanitizedData.booking_type,
          sourceAttribution: normalizedSourceAttribution,
        });

        if (sanitizedData.booking_type === 'consultation') {
          await queueConsultationPrep(supabase, booking, {
            customerName: sanitizedData.customer_name,
            customerEmail: sanitizedData.customer_email,
            customerPhone: sanitizedData.customer_phone,
            sourceAttribution: normalizedSourceAttribution,
          });
        }

        // Send Zoom confirmation immediately for free consultations (server-side only).
        // functions.invoke resolves with { error } instead of throwing, so check it explicitly.
        // The booking already exists, so report the failure instead of failing the request
        // (failing would invite a duplicate rebooking).
        let confirmationError = false;
        const { error: confirmationInvokeError } = await supabase.functions.invoke('send-booking-confirmation', {
          body: { bookingId: booking.id }
        });
        if (confirmationInvokeError) {
          confirmationError = true;
          console.error('Failed to send booking confirmation with Zoom link:', booking.id, confirmationInvokeError);
        } else {
          console.log('Successfully sent booking confirmation with Zoom link');
        }

        // Sync booking to Notion CRM (async, don't block response)
        try {
          const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
          const syncResponse = await fetch(`${supabaseUrl}/functions/v1/sync-booking-to-notion`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`
            },
            body: JSON.stringify({
              customerName: sanitizedData.customer_name,
              customerEmail: sanitizedData.customer_email,
              customerPhone: sanitizedData.customer_phone,
              bookingType: sanitizedData.booking_type,
              bookingDate: sanitizedData.booking_date,
              bookingTime: sanitizedData.booking_time,
              durationMinutes: sanitizedData.duration_minutes,
              paymentId: sanitizedData.payment_id,
              amountCents: sanitizedData.amount_cents
            })
          });
          
          if (syncResponse.ok) {
            console.log('Successfully synced booking to Notion CRM');
          } else {
            console.error('Failed to sync booking to Notion:', await syncResponse.text());
          }
        } catch (syncError) {
          console.error('Error syncing booking to Notion:', syncError);
          // Don't fail the booking if Notion sync fails
        }

        // Sync contact to Mailchimp (async, don't block response)
        try {
          const supabaseUrl2 = Deno.env.get('SUPABASE_URL')!;
          const nameParts = (sanitizedData.customer_name || '').trim().split(/\s+/);
          const firstName = nameParts[0] || '';
          const lastName = nameParts.slice(1).join(' ') || '';

          const mcResponse = await fetch(`${supabaseUrl2}/functions/v1/add-to-mailchimp`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`
            },
            body: JSON.stringify({
              email: sanitizedData.customer_email,
              firstName,
              lastName
            })
          });

          if (mcResponse.ok) {
            console.log('Successfully synced contact to Mailchimp');
          } else {
            console.error('Failed to sync to Mailchimp:', await mcResponse.text());
          }
        } catch (mcError) {
          console.error('Error syncing to Mailchimp:', mcError);
        }

        // Spine: forward session_booked (additive — never blocks).
        try {
          await enqueueSpineEvent(
            "session_booked",
            {
              email: sanitizedData.customer_email ?? null,
              phone: sanitizedData.customer_phone ?? null,
              name: sanitizedData.customer_name ?? null,
              utm: extractUtm(params ?? {}),
              props: {
                booking_type: sanitizedData.booking_type,
                booking_date: sanitizedData.booking_date,
                booking_time: sanitizedData.booking_time,
                amount_cents: booking?.amount_cents ?? null,
              },
            },
            supabase,
          );
        } catch (spineError) {
          console.error("Spine enqueue failed (session_booked):", spineError);
        }

        return new Response(JSON.stringify({ 
          success: true, 
          booking,
          confirmationError,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error in square-booking function:', errorMessage);
    // Validation errors are short and safe; surface only those, otherwise return generic message
    const safeMessage = errorMessage.length < 200 && !/\b(sql|database|relation|column|stack|at .+:\d+:\d+)\b/i.test(errorMessage)
      ? errorMessage
      : 'Unable to process booking request. Please try again later.';
    return new Response(JSON.stringify({ error: safeMessage }), {
      status: error instanceof InvalidClientNotesError ? 400 : 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
};

if (import.meta.main) serve((req) => handler(req));

async function generateTimeSlots(
  dateStr: string,
  supabase: any,
  opts: { excludeBookingId?: string; holderEmail?: string; durationMinutes?: number } = {},
): Promise<string[]> {
  const slots: string[] = [];
  if (!DATE_RE.test(dateStr)) return slots;
  // Parse as a calendar date (noon UTC) so the weekday never depends on server timezone.
  const dayOfWeek = new Date(`${dateStr}T12:00:00Z`).getUTCDay(); // 0 = Sunday, 6 = Saturday
  
  // 1. Fetch availability for this day of week
  const { data: availability, error: availabilityError } = await supabase
    .from('availability_settings')
    .select('start_time, end_time, is_available')
    .eq('day_of_week', dayOfWeek)
    .single();
  
  if (availabilityError || !availability || !availability.is_available) {
    return slots;
  }
  
  // 2. Fetch bookings that hold a slot on this date: confirmed ones, plus pending
  //    checkouts created within the hold window.
  const holdCutoffMs = Date.now() - PENDING_HOLD_MS;
  const holderEmail = opts.holderEmail?.toLowerCase().trim();
  const { data: existingBookings, error: bookingsError } = await supabase
    .from('bookings')
    .select('id, booking_type, booking_time, duration_minutes, status, created_at, customer_email')
    .eq('booking_date', dateStr)
    .in('status', ['confirmed', 'pending']);

  if (bookingsError) {
    console.error('Error fetching existing bookings:', bookingsError);
    throw new Error('Unable to check availability. Please try again.');
  }

  // Every hourly slot a session overlaps is taken (a 90-minute session at 10:00 also
  // blocks 11:00), not just its start hour.
  const takenHours = new Set<number>();
  const markTaken = (time: unknown, durationMinutes: number) => {
    if (typeof time !== 'string' || !TIME_RE.test(time)) return;
    // Postgres time might come back as "10:00:00"
    const [h, m] = time.split(':').map(Number);
    const startMin = h * 60 + m;
    const endMin = startMin + Math.max(durationMinutes, 1);
    for (let hour = Math.floor(startMin / 60); hour * 60 < endMin; hour++) takenHours.add(hour);
  };
  for (const b of (existingBookings || []) as Array<{ id: string; booking_type: string; booking_time: string; duration_minutes: number | null; status: string; created_at: string; customer_email: string | null }>) {
    if (opts.excludeBookingId && b.id === opts.excludeBookingId) continue;
    if (b.status === 'pending') {
      if (new Date(b.created_at).getTime() < holdCutoffMs) continue;
      if (holderEmail && b.customer_email?.toLowerCase() === holderEmail) continue;
    }
    markTaken(b.booking_time, resolveBookingDurationMinutes(b.booking_type, b.duration_minutes));
  }

  // Family Readiness Intensive checkouts run through signed contracts (no booking row until
  // paid), so recent unpaid FRI contracts hold their selected slot too.
  const { data: heldContracts, error: contractsError } = await supabase
    .from('contracts')
    .select('metadata, client_email')
    .eq('contract_type', 'readiness-intensive')
    .eq('status', 'signed-awaiting-payment')
    .gte('created_at', new Date(holdCutoffMs).toISOString())
    .eq('metadata->>bookingDate', dateStr);
  if (contractsError) {
    console.error('Error fetching held FRI contracts:', contractsError);
  }
  for (const c of (heldContracts || []) as Array<{ metadata: Record<string, unknown> | null; client_email: string | null }>) {
    if (holderEmail && c.client_email?.toLowerCase() === holderEmail) continue;
    markTaken(c.metadata?.bookingTime, BOOKING_DURATION_MINUTES['readiness-intensive']);
  }
  
  // 3. Generate hourly slots based on availability settings, skipping past times.
  const startHour = parseInt(availability.start_time.split(':')[0]);
  const endHour = parseInt(availability.end_time.split(':')[0]);
  const now = Date.now();
  // The requested session must not run into a taken hour either (e.g. a 90-minute
  // Intensive at 10:00 when 11:00 is booked).
  const hoursNeeded = Math.max(1, Math.ceil((opts.durationMinutes ?? 60) / 60));
  
  // The whole session must fit before the end of the available window.
  for (let hour = startHour; hour + hoursNeeded <= endHour; hour++) {
    const timeStr = `${hour.toString().padStart(2, '0')}:00`;
    let overlaps = false;
    for (let i = 0; i < hoursNeeded; i++) {
      if (takenHours.has(hour + i)) { overlaps = true; break; }
    }
    if (overlaps) continue;
    if (pacificWallTimeToInstant(dateStr, timeStr).getTime() <= now) continue;
    slots.push(timeStr);
  }
  
  return slots;
}
