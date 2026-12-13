// Edge cases around a paid or confirmed booking, run against the real edge functions with
// synthetic IO (no live services): a slot that is gone by the time payment lands,
// rescheduling, and two families choosing the same time at once.
import { harness, assert } from './lib/booking-harness.mjs';
import { randomUUID } from 'node:crypto';

const future = '2099-10-14'; // a Wednesday
const MARKER = 'SLOT CONFLICT';
const base = (action, extra = {}) => ({ action, bookingType: 'consultation', customerName: 'Fixture Person', customerEmail: 'a@example.invalid', customerPhone: '5551234567', bookingDate: future, bookingTime: '10:00', amount: 15000, ...extra });
const confirmed = (extra = {}) => ({ id: randomUUID(), booking_type: 'crisis-coaching', customer_name: 'Fixture Person', customer_email: 'client@example.invalid', booking_date: future, booking_time: '10:00:00', duration_minutes: 60, status: 'confirmed', payment_id: 'pay-1', amount_cents: 15000, notes: 'Zoom Meeting ID: 111, Join URL: https://zoom.invalid/old', client_notes: null, reminder_sent: false, created_at: new Date().toISOString(), ...extra });
let count = 0;
const test = async (name, fn) => { await fn(); count++; console.log(`PASS ${name}`); };

await test('a session that already happened cannot be rescheduled or looked up for rescheduling', async () => {
  const h = harness();
  const past = confirmed({ booking_date: '2020-01-06' });
  h.tables.bookings.push(past);
  const lookup = await h.call('square-booking', { action: 'lookup-booking', bookingId: past.id, email: past.customer_email });
  assert.notEqual(lookup.status, 200);
  assert.match(lookup.body.error, /already passed/);
  const moved = await h.call('square-booking', { action: 'reschedule-booking', bookingId: past.id, email: past.customer_email, newDate: future, newTime: '13:00' });
  assert.notEqual(moved.status, 200);
  assert.match(moved.body.error, /already passed/);
  assert.equal(past.booking_date, '2020-01-06');
  assert.equal(h.emails.length, 0);
});

await test('an upcoming session can still be looked up and rescheduled, and the answer carries no internal notes', async () => {
  const h = harness();
  const row = confirmed();
  h.tables.bookings.push(row);
  const lookup = await h.call('square-booking', { action: 'lookup-booking', bookingId: row.id, email: row.customer_email });
  assert.equal(lookup.status, 200, JSON.stringify(lookup.body));
  assert.equal(lookup.body.booking.id, row.id);
  assert.equal('notes' in lookup.body.booking, false);
  const moved = await h.call('square-booking', { action: 'reschedule-booking', bookingId: row.id, email: row.customer_email, newDate: future, newTime: '13:00' });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(row.booking_time, '13:00');
});

await test('a mistyped booking ID is "not found", not a server error', async () => {
  const h = harness();
  const lookup = await h.call('square-booking', { action: 'lookup-booking', bookingId: 'not-an-id', email: 'client@example.invalid' });
  assert.equal(lookup.status, 200);
  assert.equal(lookup.body.booking, null);
  const verify = await h.call('square-booking', { action: 'verify-booking-payment', bookingId: 'not-an-id' });
  assert.match(verify.body.error, /Booking not found/);
});

await test('payment for a slot that was taken meanwhile: the client is told to choose a new time and the owner is alerted', async () => {
  const h = harness();
  await h.call('square-booking', base('create-checkout-link', { bookingType: 'crisis-coaching', customerEmail: 'payer@example.invalid' }));
  const paidRow = h.tables.bookings[0];
  paidRow.created_at = new Date(Date.now() - 45 * 60 * 1000).toISOString(); // hold expired
  const other = await h.call('square-booking', base('create-booking', { customerEmail: 'other@example.invalid', customerName: 'Other Family' }));
  assert.equal(other.status, 200, JSON.stringify(other.body));
  h.emails.length = 0;
  const verify = await h.call('square-booking', { action: 'verify-booking-payment', bookingId: paidRow.id });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  assert.equal(verify.body.paid, true);
  assert.equal(verify.body.booking.fulfillmentState, 'paid_needs_reschedule');
  assert.ok(String(paidRow.notes).includes(MARKER));
  assert.ok(h.emails.some(e => /Slot conflict/.test(e.subject)), 'owner alert');
  const toPayer = h.emails.find(e => e.to === 'payer@example.invalid');
  assert.ok(toPayer, 'the payer still hears from us');
  assert.match(toPayer.subject, /please choose a new time/);
  assert.match(toPayer.html, /no longer open/);
  assert.ok(toPayer.html.includes(`/reschedule?bookingId=${paidRow.id}`));
  // Asking again gives the same answer.
  const again = await h.call('square-booking', { action: 'verify-booking-payment', bookingId: paidRow.id });
  assert.equal(again.body.booking.fulfillmentState, 'paid_needs_reschedule');
  // The client can move it, which clears the flag.
  const moved = await h.call('square-booking', { action: 'reschedule-booking', bookingId: paidRow.id, email: 'payer@example.invalid', newDate: future, newTime: '14:00' });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(String(paidRow.notes).includes(MARKER), false);
});

await test('payment that lands after the session time has passed is flagged too, and can still be moved', async () => {
  const h = harness();
  await h.call('square-booking', base('create-checkout-link', { bookingType: 'crisis-coaching', customerEmail: 'late@example.invalid' }));
  const row = h.tables.bookings[0];
  row.booking_date = '2020-01-06';
  const verify = await h.call('square-booking', { action: 'verify-booking-payment', bookingId: row.id });
  assert.equal(verify.body.booking.fulfillmentState, 'paid_needs_reschedule');
  const moved = await h.call('square-booking', { action: 'reschedule-booking', bookingId: row.id, email: 'late@example.invalid', newDate: future, newTime: '14:00' });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(row.booking_date, future);
});

await test('an ordinary paid booking reports that it is ready', async () => {
  const h = harness();
  await h.call('square-booking', base('create-checkout-link', { bookingType: 'crisis-coaching', customerEmail: 'payer@example.invalid' }));
  const row = h.tables.bookings[0];
  const verify = await h.call('square-booking', { action: 'verify-booking-payment', bookingId: row.id });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  assert.equal(verify.body.booking.fulfillmentState, 'ready');
  assert.equal(String(row.notes).includes(MARKER), false);
  const toPayer = h.emails.find(e => e.to === 'payer@example.invalid');
  assert.match(toPayer.subject, /is Confirmed/);
  assert.equal(toPayer.html.includes('no longer open'), false);
});

await test('a payment-notice retry after a half-finished first run still checks the slot', async () => {
  const h = harness();
  const taken = confirmed({ customer_email: 'first@example.invalid' });
  // Confirmed by the payment notice, but the first run died before anything else happened.
  const half = confirmed({ customer_email: 'second@example.invalid', notes: null });
  h.tables.bookings.push(taken, half);
  const retry = await h.call('square-booking', { action: 'fulfill-paid-booking', bookingId: half.id, idempotentOnly: true });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.ok(String(half.notes).includes(MARKER));
  assert.ok(h.emails.some(e => /Slot conflict/.test(e.subject)));
  // A booking that already has its meeting details is not re-flagged on a retry.
  const done = harness();
  const a = confirmed({ customer_email: 'first@example.invalid' });
  const b = confirmed({ customer_email: 'second@example.invalid' });
  done.tables.bookings.push(a, b);
  await done.call('square-booking', { action: 'fulfill-paid-booking', bookingId: b.id, idempotentOnly: true });
  assert.equal(String(b.notes).includes(MARKER), false);
});

await test('two families choosing the same free time at the same instant: only one is confirmed', async () => {
  const h = harness();
  const [a, b] = await Promise.all([
    h.call('square-booking', base('create-booking', { customerEmail: 'a@example.invalid' })),
    h.call('square-booking', base('create-booking', { customerEmail: 'b@example.invalid', customerName: 'Other Person' })),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 500].sort(), JSON.stringify([a.body, b.body]));
  const loser = a.status === 200 ? b : a;
  assert.match(loser.body.error, /no longer available/);
  assert.equal(h.tables.bookings.filter(x => x.status === 'confirmed').length, 1);
  // Only the family that kept the time is sent a confirmation.
  const clientEmails = h.emails.filter(e => /@example\.invalid$/.test(String(e.to)));
  assert.equal(new Set(clientEmails.map(e => e.to)).size, 1);
  // One after the other still works as before.
  const seq = harness();
  assert.equal((await seq.call('square-booking', base('create-booking', { customerEmail: 'a@example.invalid' }))).status, 200);
  const second = await seq.call('square-booking', base('create-booking', { customerEmail: 'b@example.invalid' }));
  assert.match(second.body.error, /no longer available/);
  const later = await seq.call('square-booking', base('create-booking', { customerEmail: 'b@example.invalid', bookingTime: '12:00' }));
  assert.equal(later.status, 200, JSON.stringify(later.body));
});

await test('a person\'s own unfinished checkout does not stop them booking that time another way', async () => {
  const h = harness();
  const started = await h.call('square-booking', base('create-checkout-link', { bookingType: 'crisis-coaching', customerEmail: 'same@example.invalid' }));
  assert.equal(started.status, 200, JSON.stringify(started.body));
  assert.equal(h.tables.bookings[0].status, 'pending');
  const free = await h.call('square-booking', base('create-booking', { customerEmail: 'same@example.invalid' }));
  assert.equal(free.status, 200, JSON.stringify(free.body));
  // Someone else is still kept out of a time held by a checkout in progress.
  const other = await h.call('square-booking', base('create-booking', { customerEmail: 'other@example.invalid', bookingTime: '10:00' }));
  assert.match(other.body.error, /no longer available/);
});

await test('rescheduling: the client\'s own session does not hide the times next to it', async () => {
  const h = harness();
  const fri = confirmed({ booking_type: 'readiness-intensive', duration_minutes: 90, amount_cents: 250000, customer_email: 'fri@example.invalid' });
  h.tables.bookings.push(fri);
  const anonymous = await h.call('square-booking', { action: 'get-available-slots', date: future, bookingType: 'readiness-intensive' });
  assert.equal(anonymous.body.slots.includes('09:00'), false);
  assert.equal(anonymous.body.slots.includes('11:00'), false);
  const own = await h.call('square-booking', { action: 'get-available-slots', date: future, bookingType: 'readiness-intensive', bookingId: fri.id, email: 'fri@example.invalid' });
  assert.ok(own.body.slots.includes('09:00') && own.body.slots.includes('10:00') && own.body.slots.includes('11:00'), JSON.stringify(own.body.slots));
  // Someone else's email with this booking ID gets no such view.
  const wrong = await h.call('square-booking', { action: 'get-available-slots', date: future, bookingType: 'readiness-intensive', bookingId: fri.id, email: 'someone@example.invalid' });
  assert.deepEqual(wrong.body.slots, anonymous.body.slots);
});

console.log(`${count} booking edge-case tests passed (synthetic IO; no live services).`);
