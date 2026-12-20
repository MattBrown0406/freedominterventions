import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextMondayMeetingAt, isFamilySquaresPopupDay, isFamilySquaresDismissed, familySquaresCountdown } from '../src/lib/mondayMeeting.ts';
const at = (iso) => new Date(iso);
test('only Friday through Monday before 7 PM Pacific', () => {
  for (const day of [18, 19, 20, 21]) assert.equal(isFamilySquaresPopupDay(at(`2026-12-${day}T20:00:00Z`)), true);
  for (const day of [22, 23, 24]) assert.equal(isFamilySquaresPopupDay(at(`2026-12-${day}T20:00:00Z`)), false);
  assert.equal(isFamilySquaresPopupDay(at('2026-12-18T07:59:59Z')), false);
  assert.equal(isFamilySquaresPopupDay(at('2026-12-18T08:00:00Z')), true);
  assert.equal(isFamilySquaresPopupDay(at('2026-12-22T02:59:59Z')), true);
  assert.equal(isFamilySquaresPopupDay(at('2026-12-22T03:00:00Z')), false);
});
test('next meeting follows Pacific daylight saving, not visitor timezone', () => {
  assert.equal(nextMondayMeetingAt(at('2026-12-20T19:25:00Z')).toISOString(), '2026-12-22T03:00:00.000Z');
  assert.equal(nextMondayMeetingAt(at('2026-12-22T03:00:00Z')).toISOString(), '2026-12-29T03:00:00.000Z');
  assert.equal(nextMondayMeetingAt(at('2026-03-06T20:00:00Z')).toISOString(), '2026-03-10T02:00:00.000Z');
  assert.equal(nextMondayMeetingAt(at('2026-10-30T20:00:00Z')).toISOString(), '2026-11-03T03:00:00.000Z');
});
test('countdown has accurate days hours and minutes and no premature zero', () => {
  assert.deepEqual(familySquaresCountdown(at('2026-12-20T19:25:00Z')), { days: 1, hours: 7, minutes: 35 });
  assert.deepEqual(familySquaresCountdown(at('2026-12-22T02:59:59Z')), { days: 0, hours: 0, minutes: 1 });
});
test('dismissal persists through the meeting but returns the following Friday', () => {
  const dismissal = String(at('2026-12-18T20:00:00Z').getTime());
  assert.equal(isFamilySquaresDismissed(dismissal, at('2026-12-21T20:00:00Z')), true);
  assert.equal(isFamilySquaresDismissed(dismissal, at('2026-12-25T20:00:00Z')), false);
  assert.equal(isFamilySquaresDismissed('invalid', at('2026-12-20T19:25:00Z')), false);
  assert.equal(isFamilySquaresDismissed(null, at('2026-12-20T19:25:00Z')), false);
});
