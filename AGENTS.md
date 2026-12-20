# Project rules

- Booking/payment edge functions (send-booking-confirmation, square-booking, contracts, square-webhook) must pass `_shared/bookingMaintenance.ts` gate before business work; it fails closed, so `public.booking_maintenance_control` must exist with enabled=false before deploying them. Why: lets old and new versions be kept from processing bookings concurrently during rollouts.
- Ecosystem Spine hub events are sent at enqueue time (`_shared/spineSend.ts`, called from `_shared/spine.ts`); the drain-spine-outbox cron is only a backup, because the Vault secret it authenticates with may be missing on the managed backend.
- Every article ends with the free Monday meeting invitation (`MondayMeetingInvite`, next date from `src/lib/mondayMeeting.ts`), linking to soberhelpline.com/family-squares with this site's tracking; keep it on new article templates so readers always have one free next step.
