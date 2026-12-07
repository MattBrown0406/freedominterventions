import { useState, useCallback, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { PrepChecklist } from "@/components/BookingNextSteps";
import { RESPONSE_PROMISE } from "@/components/ResponsePromise";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Clock, DollarSign, Calendar as CalendarIcon, User, Mail, Lock, Phone, CheckCircle, Sparkles, ExternalLink } from "lucide-react";
import { format } from "date-fns";
import { z } from "zod";
import { trackEvent } from "@/lib/analytics";
import { getFunnelAttribution } from "@/lib/funnelAttribution";
import { bookingDateTime } from "@/lib/bookingTime";

// Square credentials
const SQUARE_APPLICATION_ID = 'sq0idp-34je5bVBSLY-rwjmh47qrw';
const SQUARE_LOCATION_ID = '3CJ7Z2V1KEZR5';

type BookingType = 'consultation' | 'crisis-coaching' | 'readiness-intensive' | 'aftercare-planning';
type PaidReturnType = BookingType | 'fri-contract';

interface OfferConfig {
  label: string;
  durationMinutes: number;
  priceCents: number; // 0 for free
  priceLabel: string;
  description: string;
  shortName: string; // used in summaries
}

const OFFERS: Record<BookingType, OfferConfig> = {
  'consultation': {
    label: 'Free Consultation',
    durationMinutes: 15,
    priceCents: 0,
    priceLabel: 'Free',
    description: "A 15-minute Zoom call. Not every family needs an intervention—we'll assess your situation and explore the right next step.",
    shortName: 'Free Consultation (15 min)',
  },
  'crisis-coaching': {
    label: 'Crisis Coaching Session',
    durationMinutes: 60,
    priceCents: 15000,
    priceLabel: '$150',
    description: "A 60-minute Zoom session with you and any concerned loved ones. Walk away with an actionable plan to change your family's circumstances.",
    shortName: 'Crisis Coaching Session (60 min)',
  },
  'aftercare-planning': {
    label: 'Aftercare Planning Call',
    durationMinutes: 30,
    priceCents: 0,
    priceLabel: 'Free',
    description: "A free 30-minute call for families whose loved one is entering or leaving treatment. We map the aftercare structure your family needs and discuss ongoing support options.",
    shortName: 'Aftercare Planning Call (30 min)',
  },
  'readiness-intensive': {
    label: 'Family Readiness Intensive',
    durationMinutes: 90,
    priceCents: 250000,
    priceLabel: '$2,500',
    description: "A 90-minute Zoom intensive plus 7 days of follow-up support by Zoom, phone, text, or email. The complete family readiness package.",
    shortName: 'Family Readiness Intensive (90 min)',
  },
};

const customerInfoSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100, "Name must be less than 100 characters"),
  email: z.string().trim().email("Please enter a valid email address").max(255, "Email must be less than 255 characters"),
  phone: z.string().max(20, "Phone number must be less than 20 characters").optional().or(z.literal("")),
});

const getErrorMessage = (error: unknown, fallback: string) => {
  return error instanceof Error ? error.message : fallback;
};

// supabase-js reports any non-2xx Edge Function response as a generic FunctionsHttpError;
// surface the function's own { error } message (slot taken, past time, ...) instead.
const getFunctionErrorMessage = async (error: unknown, fallback: string): Promise<string> => {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body && typeof body.error === 'string' && body.error) return body.error;
    } catch {
      // Non-JSON error body
    }
    return fallback;
  }
  return getErrorMessage(error, fallback);
};

const FRI_AGREEMENT_VERSION = "fri-v1";
const FRI_AGREEMENT_TEXT = `FAMILY READINESS INTENSIVE AGREEMENT

Freedom Interventions
Matt Brown
FreedomInterventions.com
(458) 298-8000

This Family Readiness Intensive Agreement ("Agreement") is entered into by and between Freedom Interventions ("Consultant") and the undersigned client ("Client").

1. Services
Client is engaging Consultant for a Family Readiness Intensive focused on evaluating the family system, current crisis dynamics, intervention readiness, communication strategy, boundary guidance, and immediate next-step recommendations relating to a loved one struggling with substance use or related behavioral health concerns.

The Family Readiness Intensive includes:
• one 90-minute consultation session, typically by Zoom unless otherwise arranged
• review of the family situation and relevant background shared by Client
• strategic guidance and recommendations
• up to 7 days of reasonable follow-up support by phone, Zoom, text, or email, at Consultant’s discretion and subject to scheduling availability

2. Fee
The fee for the Family Readiness Intensive is $2,500.00.

Client understands and agrees that this fee is earned in exchange for Consultant reserving time, providing specialized professional guidance, and making availability and follow-up support available to Client.

3. Payment Terms
Payment is due in full at the time of signing unless otherwise stated in writing by Consultant.

No services are guaranteed to begin until this Agreement is signed and payment has been successfully processed.

4. No Guarantee of Outcome
Client understands that Consultant does not and cannot guarantee any specific outcome, including but not limited to:
• that a loved one will accept help
• that a loved one will enter treatment
• that a family intervention will occur
• that any particular relationship, treatment, or recovery result will follow

Consultant agrees only to provide professional guidance, experience-based recommendations, and agreed support services.

5. Nonrefundable Fee
Client acknowledges that the Family Readiness Intensive requires Consultant to reserve time, prepare for the matter, provide specialized advisory services, and make follow-up availability available.

Accordingly, all fees paid under this Agreement are nonrefundable once the Agreement is signed and payment is processed, including in circumstances where:
• Client later decides not to proceed
• Client does not attend or fully participate
• Client believes the family is not ready
• the loved one refuses help or treatment
• the family elects not to move forward with any further services

Client agrees not to initiate a chargeback, payment dispute, or reversal based on dissatisfaction with outcome alone where Consultant has made the agreed professional time, guidance, and support available.

6. Scheduling and Rescheduling
Consultant will make reasonable efforts to schedule the session promptly. If Client needs to reschedule, Client agrees to provide as much notice as possible. Consultant will make reasonable efforts to accommodate a rescheduled session, but availability is not guaranteed on Client’s preferred timeline.

7. Client Responsibility
Client agrees to provide accurate information to the best of their knowledge and to participate honestly and in good faith. Client understands that the quality of strategic guidance may depend in part on the completeness and accuracy of the information provided.

8. Not Medical or Legal Advice
Consultant does not provide medical care, psychiatric treatment, legal advice, or emergency services. If there is an immediate safety risk, medical emergency, overdose concern, or psychiatric crisis, Client should contact 911 or appropriate emergency services immediately.

9. Confidentiality
Consultant will use reasonable discretion regarding information shared by Client, subject to legal, ethical, safety, and practical limitations. Electronic communications and virtual meetings carry inherent privacy and security risks that cannot be entirely eliminated.

10. Entire Agreement
This Agreement reflects the entire understanding between the parties regarding the Family Readiness Intensive and supersedes prior discussions relating to this specific service, unless modified in writing.

11. Acceptance
By signing below, Client acknowledges that Client has read this Agreement, understands it, and agrees to its terms, including the nonrefundable nature of the fee.`;

type Step = 'type' | 'date' | 'time' | 'details' | 'agreement' | 'payment' | 'confirmation';

// Contact details survive the Square redirect in sessionStorage instead of the URL.
const CHECKOUT_CONTACT_KEY = 'fi_checkout_contact';
// Set by the inline script in index.html, which strips name/email/phone from follow-up
// links before analytics loads.
const BOOKING_PREFILL_KEY = 'fi_booking_prefill';

// Reads and clears the prefill the index.html script moved out of the URL.
const takeBookingPrefill = (): { name: string; email: string; phone: string } | null => {
  try {
    const raw = sessionStorage.getItem(BOOKING_PREFILL_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(BOOKING_PREFILL_KEY);
    const parsed = JSON.parse(raw);
    return {
      name: typeof parsed?.name === 'string' ? parsed.name : '',
      email: typeof parsed?.email === 'string' ? parsed.email : '',
      phone: typeof parsed?.phone === 'string' ? parsed.phone : '',
    };
  } catch {
    return null;
  }
};

const saveCheckoutContact = (contact: { name: string; email: string; phone: string }) => {
  try {
    sessionStorage.setItem(CHECKOUT_CONTACT_KEY, JSON.stringify(contact));
  } catch {
    // storage unavailable; the confirmation screen just omits the email
  }
};

const readCheckoutContact = (): { name: string; email: string; phone: string } | null => {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_CONTACT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      name: typeof parsed?.name === 'string' ? parsed.name : '',
      email: typeof parsed?.email === 'string' ? parsed.email : '',
      phone: typeof parsed?.phone === 'string' ? parsed.phone : '',
    };
  } catch {
    return null;
  }
};

// Current date (yyyy-MM-dd) and minutes-past-midnight in Pacific time, where slots are defined.
const getPacificNow = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
  };
};

interface BookingCalendarProps {
  defaultBookingType?: BookingType;
}

export const BookingCalendar = ({ defaultBookingType }: BookingCalendarProps) => {
  const [bookingType, setBookingType] = useState<BookingType | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [selectedTime, setSelectedTime] = useState<string>("");
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const slotRequestRef = useRef(0);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [step, setStep] = useState<Step>("type");
  const [customerInfo, setCustomerInfo] = useState({ name: "", email: "", phone: "" });
  const [clientNotes, setClientNotes] = useState("");
  const [friAgreementAccepted, setFriAgreementAccepted] = useState(false);
  const [friSignerName, setFriSignerName] = useState("");
  const [friAgreementError, setFriAgreementError] = useState<string | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [contractId, setContractId] = useState<string | null>(null);
  // The booking is saved but the server could not send the Zoom confirmation email.
  const [confirmationFailed, setConfirmationFailed] = useState(false);
  const [paymentIssue, setPaymentIssue] = useState<'reschedule' | 'review' | null>(null);
  const [validationErrors, setValidationErrors] = useState<{ name?: string; email?: string; phone?: string }>({});
  const [abandonedCartId, setAbandonedCartId] = useState<string | null>(null);
  const [skippedTypeChooser, setSkippedTypeChooser] = useState(false);
  const location = useLocation();
  const initializedRef = useRef(false);
  const bookingSectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const requestedType = new URLSearchParams(location.search).get('type');
    if (location.hash !== '#booking' && !(requestedType && Object.prototype.hasOwnProperty.call(OFFERS, requestedType))) return;
    // This instance owns readiness; a global hash handler may still see the
    // previous route's calendar while a lazy destination is mounting.
    let active = true;
    let frame = 0;
    let focused = false;
    const reveal = () => {
      if (!active) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const section = bookingSectionRef.current;
        if (!active || !section?.isConnected) return;
        section.scrollIntoView({ behavior: 'instant', block: 'start' });
        if (!focused) {
          section.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
          focused = true;
        }
      });
    };
    // Prerender hydration and images above the calendar can change its offset
    // after mount. Re-anchor briefly as layout settles, but never fight a user.
    const observer = new ResizeObserver(reveal);
    observer.observe(document.body);
    const stop = () => {
      active = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    const events = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const;
    events.forEach(event => window.addEventListener(event, stop, { once: true, passive: true }));
    const timeout = window.setTimeout(stop, 2000);
    void document.fonts.ready.then(reveal);
    reveal();
    return () => {
      stop();
      clearTimeout(timeout);
      events.forEach(event => window.removeEventListener(event, stop));
    };
  }, [location.key, location.hash, location.search]);

  // Strip handled query params from the address bar without a router navigation
  // (a navigation would log an extra page view).
  const clearQueryParams = () => {
    const url = new URL(window.location.href);
    ['type', 'date', 'time', 'name', 'email', 'phone', 'square_status', 'booking_id', 'contract_status', 'contract_id'].forEach(key => url.searchParams.delete(key));
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  };

  // Runs on mount and on every in-app navigation (location.key changes even when the
  // same URL is clicked again), e.g. the mobile "Consult" CTA linking to
  // ?type=consultation#booking while this page is already open. Reads the real address
  // bar, since clearQueryParams() bypasses the router.
  useEffect(() => {
    const isFirstRun = !initializedRef.current;
    initializedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const squareStatus = params.get("square_status");
    const returnedBookingId = params.get("booking_id");
    const returnedType = params.get("type") as PaidReturnType | null;
    const returnedDate = params.get("date");
    const returnedTime = params.get("time");

    if (squareStatus === 'success' && returnedBookingId) {
      if (returnedType && (returnedType === 'consultation' || returnedType === 'crisis-coaching' || returnedType === 'readiness-intensive' || returnedType === 'fri-contract')) {
        setBookingType(returnedType === 'fri-contract' ? 'readiness-intensive' : returnedType);
      }
      if (returnedDate) {
        const [y, m, d] = returnedDate.split('-').map(Number);
        const date = new Date(y, m - 1, d);
        if (!isNaN(date.getTime())) setSelectedDate(date);
      }
      if (returnedTime) setSelectedTime(returnedTime);
      const savedContact = readCheckoutContact();
      if (savedContact) setCustomerInfo(savedContact);
      setLoading(true);
      const invokeVerify = () => returnedType === 'fri-contract'
        ? supabase.functions.invoke('contracts', {
            body: {
              action: 'mark-paid',
              contractId: returnedBookingId,
            }
          })
        : supabase.functions.invoke('square-booking', {
            body: {
              action: 'verify-booking-payment',
              bookingId: returnedBookingId,
            }
          });
      // Square can take a few seconds to confirm a just-completed checkout (the
      // server answers 402 until then). Both actions are idempotent, so retry with
      // backoff instead of dropping a customer who already paid back on the picker.
      const verifyPayment = (async () => {
        const delaysMs = [2000, 4000, 6000];
        let result = await invokeVerify();
        for (const delay of delaysMs) {
          if (!result.error) break;
          await new Promise((resolve) => setTimeout(resolve, delay));
          result = await invokeVerify();
        }
        return result;
      })();

      verifyPayment.then(async ({ data, error }) => {
        if (error) {
          throw new Error(await getFunctionErrorMessage(error, 'Square did not confirm the payment yet. If you completed checkout, please do not pay again; contact Freedom Interventions and we will confirm it.'));
        }
        if (data?.success !== true) throw new Error('Payment status could not be confirmed. Do not pay again; contact us.');
        // Legacy contract success responses omit booking/fulfillment projections.
        // Missing optional fields are not evidence that a valid booking failed.
        const paymentIssue = data?.booking?.fulfillmentState === 'paid_needs_reschedule'
          ? 'reschedule' : data?.error || (data?.booking?.status && data.booking.status !== 'confirmed') ? 'review' : null;
        setPaymentIssue(paymentIssue);
        const confirmationDidFail = Boolean(data?.confirmationError);
        setConfirmationFailed(confirmationDidFail);
        trackEvent('booking_payment_completed', {
          booking_id: returnedBookingId,
          booking_type: returnedType,
        });
        if (returnedType === 'fri-contract') {
          setContractId(returnedBookingId);
          if (data?.booking?.id) setBookingId(data.booking.id);
        } else {
          setBookingId(returnedBookingId);
        }
        setStep('confirmation');
        if (!paymentIssue) toast.success('Payment completed successfully.');
        if (confirmationDidFail && data?.booking?.fulfillmentState !== 'paid_needs_reschedule') {
          toast.error('Payment received, but the confirmation email failed to send. We will follow up shortly with your meeting details.');
        }
        if (!paymentIssue) clearQueryParams();
      }).catch((error) => {
        setPaymentIssue('review');
        setStep('confirmation');
        console.error('Failed to verify Square payment:', error);
        toast.error(getErrorMessage(error, 'Square did not confirm the payment yet. If you completed checkout, please do not pay again; contact Freedom Interventions and we will confirm it.'));
      }).finally(() => {
        setLoading(false);
      });
      return;
    }

    const type = params.get("type") as BookingType | null;
    if (type && (type === "consultation" || type === "crisis-coaching" || type === "readiness-intensive" || type === "aftercare-planning")) {
      // name/email/phone normally arrive via sessionStorage (index.html strips them from the URL).
      const storedPrefill = takeBookingPrefill();
      const hasPrefill = Boolean(storedPrefill) || ["name", "email", "phone", "date", "time"].some((key) => params.has(key));
      if (!isFirstRun && type === bookingType && !hasPrefill && step !== 'confirmation') {
        // Same type while a booking is mid-entry: keep the visitor's progress.
        clearQueryParams();
        return;
      }
      if (!isFirstRun) {
        setSelectedDate(undefined);
        setSelectedTime('');
        setAvailableSlots([]);
        setBookingId(null);
        setContractId(null);
        setConfirmationFailed(false);
        setPaymentIssue(null);
      }
      setBookingType(type);
      setSkippedTypeChooser(type === "consultation");
      const name = params.get("name") || storedPrefill?.name || "";
      const email = params.get("email") || storedPrefill?.email || "";
      const phone = params.get("phone") || storedPrefill?.phone || "";
      if (name || email || phone) {
        setCustomerInfo({ name, email, phone });
      }
      const dateStr = params.get("date");

      if (dateStr) {
        const [y, m, d] = dateStr.split("-").map(Number);
        const date = new Date(y, m - 1, d);
        if (!isNaN(date.getTime())) {
          setSelectedDate(date);
          fetchAvailableSlots(date, type);
          // Recovery links must recheck availability before a time is selected.
          setStep("time");
        } else {
          setStep("date");
        }
      } else {
        setStep("date");
      }
      clearQueryParams();
    } else if (isFirstRun && defaultBookingType) {
      setBookingType(defaultBookingType);
      setStep("date");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  const offer = bookingType ? OFFERS[bookingType] : null;
  const isPaid = !!offer && offer.priceCents > 0;

  // Slots are Pacific wall-clock times, so compare against "now" in Pacific time,
  // not the visitor's local clock.
  const filterSameDaySlots = (slots: string[], date: Date) => {
    const pacificNow = getPacificNow();
    if (format(date, 'yyyy-MM-dd') !== pacificNow.date) return slots;
    return slots.filter(slot => {
      const [hours, minutes] = slot.split(':').map(Number);
      return hours * 60 + minutes >= pacificNow.minutes + 60;
    });
  };

  // sessionType lets the server hide start times whose full session length would overlap a booking.
  const fetchAvailableSlots = async (date: Date, sessionType: BookingType | null = bookingType) => {
    // Ignore responses from an earlier date request that resolve after a newer one,
    // so slots for date A are never shown under date B.
    const requestId = ++slotRequestRef.current;
    setAvailableSlots([]);
    setAvailabilityError(false);
    setSelectedTime('');
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('square-booking', {
        body: { action: 'get-available-slots', date: format(date, 'yyyy-MM-dd'), bookingType: sessionType ?? undefined }
      });
      if (requestId !== slotRequestRef.current) return;
      if (error) throw new Error(await getFunctionErrorMessage(error, 'Failed to load available times'));
      if (data?.error || !Array.isArray(data?.slots) || !data.slots.every((slot: unknown) => typeof slot === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(slot))) throw new Error('Invalid availability response');
      const filteredSlots = filterSameDaySlots(data.slots, date);
      setAvailableSlots(filteredSlots);
    } catch (error: unknown) {
      if (requestId !== slotRequestRef.current) return;
      console.error('Error fetching slots:', error);
      setAvailabilityError(true);
      toast.error(getErrorMessage(error, 'Failed to load available times'));
    } finally {
      if (requestId === slotRequestRef.current) setLoading(false);
    }
  };

  const handleTypeSelect = (type: BookingType) => {
    setBookingType(type);
    trackEvent('booking_type_selected', {
      booking_type: type,
      price_cents: OFFERS[type].priceCents,
    });
    setStep('date');
  };

  const handleDateSelect = (date: Date | undefined) => {
    setSelectedDate(date);
    setSelectedTime('');
    if (date) {
      fetchAvailableSlots(date);
      setStep('time');
    }
  };

  const handleTimeSelect = (time: string) => {
    if (loading || availabilityError || !availableSlots.includes(time)) return;
    setSelectedTime(time);
    setStep('details');
  };

  const handleDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationErrors({});
    const sourceAttribution = getFunnelAttribution();
    const validation = customerInfoSchema.safeParse(customerInfo);
    if (!validation.success) {
      const errors: { name?: string; email?: string; phone?: string } = {};
      validation.error.errors.forEach((err) => {
        const field = err.path[0] as 'name' | 'email' | 'phone';
        errors[field] = err.message;
      });
      setValidationErrors(errors);
      trackEvent('booking_details_validation_failed', {
        booking_type: bookingType,
      });
      toast.error('Please correct the errors in the form');
      return;
    }
    if (bookingType === 'consultation' && !customerInfo.phone?.trim()) {
      setValidationErrors({ phone: 'Phone is required for consultations' });
      toast.error('Phone number is required for consultations');
      return;
    }
    if (!isPaid) {
      await bookFreeConsultation();
    } else {
      // Disable "Continue to Payment" while capturing so double clicks don't burn
      // the server's per-email cart-capture limit.
      setLoading(true);
      try {
        // Captured server-side (the browser cannot insert into abandoned_carts directly).
        const { data: cartData, error: cartError } = await supabase.functions.invoke('square-booking', {
          body: {
            action: 'capture-abandoned-cart',
            customerName: customerInfo.name,
            customerEmail: customerInfo.email,
            customerPhone: customerInfo.phone || null,
            bookingType: bookingType!,
            bookingDate: selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null,
            bookingTime: selectedTime || null,
            sourceAttribution,
          }
        });
        if (cartError) throw cartError;
        if (cartData?.cartId) setAbandonedCartId(cartData.cartId);
        trackEvent('booking_lead_captured', {
          booking_type: bookingType,
          amount_cents: offer!.priceCents,
          cart_id: cartData?.cartId,
        });
      } catch (err) {
        console.warn('Cart capture failed:', err);
      } finally {
        setLoading(false);
      }
      setStep(bookingType === 'readiness-intensive' ? 'agreement' : 'payment');
    }
  };

  const bookFreeConsultation = async () => {
    if (!selectedDate || !selectedTime || !bookingType || !offer) return;
    setLoading(true);
    try {
      const bookingDate = format(selectedDate, 'yyyy-MM-dd');
      const { data, error } = await supabase.functions.invoke('square-booking', {
        body: {
          action: 'create-booking',
          clientNotes,
          bookingType,
          customerName: customerInfo.name,
          customerEmail: customerInfo.email,
          customerPhone: customerInfo.phone || null,
          bookingDate,
          bookingTime: selectedTime,
          durationMinutes: offer.durationMinutes,
          sourceAttribution: getFunnelAttribution(),
        }
      });
      if (error) throw new Error(await getFunctionErrorMessage(error, 'Failed to book consultation. Please try again.'));
      if (data?.error) throw new Error(data.error);
      setBookingId(data.booking.id);
      setConfirmationFailed(Boolean(data.confirmationError));
      setStep('confirmation');
      trackEvent('consultation_booked', {
        booking_id: data.booking.id,
        booking_type: bookingType,
        booking_date: bookingDate,
      });
      toast.success('Consultation booked successfully!');
      // The confirmation email + Zoom link are sent server-side by create-booking.
      if (data.confirmationError) {
        toast.error('Booking saved, but the confirmation email failed to send. We will follow up with your meeting link.');
      }
    } catch (error: unknown) {
      console.error('Booking error:', error);
      toast.error(getErrorMessage(error, 'Failed to book consultation. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleHostedCheckout = useCallback(async () => {
    if (!selectedDate || !selectedTime || !bookingType || !offer) return;
    if (bookingType === 'readiness-intensive') {
      const signerName = friSignerName.trim();
      if (!friAgreementAccepted || !signerName) {
        setFriAgreementError('Please sign and accept the Family Readiness Intensive agreement before payment.');
        toast.error('Agreement signature is required before payment.');
        return;
      }
    }

    setLoading(true);
    try {
      const bookingDate = format(selectedDate, 'yyyy-MM-dd');
      const agreementSignedAt = new Date().toISOString();
      let checkoutContractId: string | null = null;
      let data;
      let error;

      if (bookingType === 'readiness-intensive') {
        const { generateContractPdf } = await import("@/utils/generateContractPdf");
        const pdfBlob = generateContractPdf({
          contractTitle: 'Family Readiness Intensive Agreement',
          contractVersion: FRI_AGREEMENT_VERSION,
          clientName: customerInfo.name,
          clientEmail: customerInfo.email,
          clientPhone: customerInfo.phone || '',
          signerName: friSignerName.trim(),
          signedAt: agreementSignedAt,
          bookingTypeLabel: 'Family Readiness Intensive',
          amountLabel: offer.priceLabel,
          metadata: {
            'Your Appointment': formatTimeInUserTz(selectedTime, selectedDate),
            'Provider Appointment': bookingDateTime(format(selectedDate, 'yyyy-MM-dd'), selectedTime, 'America/Los_Angeles'),
          },
          agreementText: FRI_AGREEMENT_TEXT,
        });

        const pdfBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const result = reader.result as string;
            resolve(result.split(',')[1] || '');
          };
          reader.onerror = () => reject(new Error('Failed to encode FRI contract PDF.'));
          reader.readAsDataURL(pdfBlob);
        });

        const contractResponse = await supabase.functions.invoke('contracts', {
          body: {
            action: 'create-contract',
            clientNotes,
            contractType: 'readiness-intensive',
            clientName: customerInfo.name,
            clientEmail: customerInfo.email,
            clientPhone: customerInfo.phone || null,
            signerName: friSignerName.trim(),
            agreementText: FRI_AGREEMENT_TEXT,
            agreementVersion: FRI_AGREEMENT_VERSION,
            amountCents: offer.priceCents,
            contractPdfBase64: pdfBase64,
          metadata: {
            bookingDate,
            bookingTime: selectedTime,
            durationMinutes: offer.durationMinutes,
            followUpIncluded: true,
            sourceAttribution: getFunnelAttribution(),
          },
          sourceAttribution: getFunnelAttribution(),
        }
      });
        error = contractResponse.error;
        data = contractResponse.data;
        if (error) {
        if (error.context instanceof Response && error.context.status === 409) {
          setPaymentIssue('review');
          setStep('confirmation');
        }
        throw new Error(await getFunctionErrorMessage(error, 'Failed to start payment. Please try again.'));
      }
        if (!data?.contract?.id) throw new Error('FRI contract record was not created.');

        setContractId(data.contract.id);
        checkoutContractId = data.contract.id;
        trackEvent('contract_signed', {
          contract_id: data.contract.id,
          contract_type: 'readiness-intensive',
          amount_cents: offer.priceCents,
        });

        const paymentResponse = await supabase.functions.invoke('contracts', {
          body: {
            action: 'create-payment-link',
            contractId: data.contract.id,
            customerEmail: customerInfo.email,
            customerName: customerInfo.name,
            // No name/email/phone in the URL; contact details are restored from sessionStorage.
            redirectPath: `/?square_status=success&contract_status=success&contract_id=${data.contract.id}&booking_id=${data.contract.id}&type=fri-contract&date=${bookingDate}&time=${encodeURIComponent(selectedTime)}#booking`,
            note: `Family Readiness Intensive for ${customerInfo.name}`,
          }
        });
        error = paymentResponse.error;
        data = paymentResponse.data;
      } else {
        const response = await supabase.functions.invoke('square-booking', {
          body: {
            action: 'create-checkout-link',
            clientNotes,
            amount: offer.priceCents,
            customerEmail: customerInfo.email,
            customerName: customerInfo.name,
            customerPhone: customerInfo.phone || null,
            bookingDate,
            bookingTime: selectedTime,
            bookingType,
            durationMinutes: offer.durationMinutes,
            sourceAttribution: getFunnelAttribution(),
          }
        });
        error = response.error;
        data = response.data;
      }
      if (error) {
        if (error.context instanceof Response && error.context.status === 409) {
          setPaymentIssue('review');
          setStep('confirmation');
        }
        throw new Error(await getFunctionErrorMessage(error, 'Failed to start payment. Please try again.'));
      }
      if (data?.error) throw new Error(data.error);
      // Abandoned carts are marked recovered server-side once payment is confirmed.
      if (data?.checkoutUrl) {
        saveCheckoutContact({ name: customerInfo.name, email: customerInfo.email, phone: customerInfo.phone || '' });
        trackEvent('checkout_started', {
          booking_type: bookingType,
          amount_cents: offer.priceCents,
          contract_id: checkoutContractId,
          abandoned_cart_id: abandonedCartId,
        });
        window.location.href = data.checkoutUrl;
        return;
      }
      throw new Error('Hosted checkout link was not returned.');
    } catch (error: unknown) {
      console.error('Hosted checkout error:', error);
      toast.error(getErrorMessage(error, 'Failed to start payment. Please try again.'));
      setLoading(false);
    }
  }, [selectedDate, selectedTime, bookingType, offer, customerInfo, clientNotes, friAgreementAccepted, friSignerName, abandonedCartId]);

  const resetForm = () => {
    setPaymentIssue(null);
    setStep('type');
    setBookingType(null);
    setSelectedDate(undefined);
    setSelectedTime('');
    setCustomerInfo({ name: '', email: '', phone: '' });
    setClientNotes('');
    setFriAgreementAccepted(false);
    setFriSignerName('');
    setFriAgreementError(null);
    setBookingId(null);
    setContractId(null);
    setConfirmationFailed(false);
    setAbandonedCartId(null);
    setSkippedTypeChooser(false);
  };

  const formatTime = (time: string) => {
    const [hours, minutes = '00'] = time.split(':');
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;


  const formatTimeInUserTz = (time: string, date?: Date) => {
    if (!date) return '';
    return bookingDateTime(format(date, 'yyyy-MM-dd'), time, userTimeZone);
  };

  const isUserInPacific = userTimeZone === 'America/Los_Angeles';

  const getStepTitle = () => {
    switch (step) {
      case 'type': return 'Choose Session Type';
      case 'date': return 'Select a Date';
      case 'time': return 'Choose a Time';
      case 'details': return 'Your Information';
      case 'agreement': return 'Review and Sign Agreement';
      case 'payment': return 'Secure Payment';
      case 'confirmation': return paymentIssue === 'reschedule' ? 'Payment received — choose a new time' : paymentIssue === 'review' ? 'Payment needs review' : confirmationFailed ? 'Booking saved — details pending' : 'Booking Confirmed!';
    }
  };

  const getStepDescription = () => {
    switch (step) {
      case 'type': return 'Select the type of session you\'d like to book';
      case 'date': return offer ? `Pick a Pacific-time date for your ${offer.label}. Your local date and time appear with each available slot.` : '';
      case 'time': return selectedDate ? `Provider date: ${format(selectedDate, 'MMMM d, yyyy')} (Pacific). Local dates appear with each time.` : '';
      case 'details': return 'Enter your contact details';
      case 'agreement': return 'Review the Family Readiness Intensive agreement before payment';
      case 'payment': return 'You will complete payment securely on Square-hosted checkout';
      case 'confirmation': return 'Your appointment has been scheduled';
    }
  };

  return (
    <section ref={bookingSectionRef} id="booking" data-live-region="booking" className="py-20 bg-muted/30 scroll-mt-24">
      <div className="container mx-auto px-4">
        <div className="text-center mb-12">
          <h2 tabIndex={-1} className="text-3xl md:text-4xl font-bold text-foreground mb-4 focus-visible:outline focus-visible:outline-primary">
            Schedule an Appointment
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            Choose the level of support that fits your family's situation.
          </p>
          <p className="text-sm text-muted-foreground mt-3 max-w-2xl mx-auto">
            Optional prep: a short <a href="/assessment" className="text-primary hover:underline font-medium">family assessment</a> can help organize what&apos;s happening before you meet. It is not required to book.
          </p>
          {skippedTypeChooser && bookingType === 'consultation' && step !== 'type' && (
            <p className="text-sm text-muted-foreground mt-3">
              <button
                type="button"
                className="text-primary hover:underline font-medium"
                onClick={() => setStep('type')}
              >
                Looking for coaching or a readiness intensive?
              </button>
            </p>
          )}
        </div>

        <div className="max-w-5xl mx-auto">
          <Card className="border-primary/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-primary" />
                {getStepTitle()}
              </CardTitle>
              <CardDescription>{getStepDescription()}</CardDescription>
              {offer && step !== 'type' && <div className="rounded-lg bg-primary/5 p-3 text-sm" data-testid="selected-offer">
                <p className="font-semibold">{offer.label} · {offer.durationMinutes} minutes · {offer.priceLabel}</p>
                {bookingType === 'readiness-intensive' && <p>Includes 7 days of follow-up support.</p>}
                {(step === 'date' || step === 'time') && <Button type="button" variant="link" className="px-0" onClick={() => setStep('type')}>Change session / free consultation</Button>}
              </div>}
            </CardHeader>
            <CardContent>
              {step === 'type' && (
                <div className="grid md:grid-cols-3 gap-4">
                  <button onClick={() => handleTypeSelect('consultation')} className="p-6 rounded-lg border-2 border-primary/20 hover:border-primary hover:bg-primary/5 transition-all text-left flex flex-col">
                    <div className="flex items-center gap-2 mb-3"><Phone className="w-6 h-6 text-primary" /><span className="text-lg font-semibold">Free Consultation</span></div>
                    <p className="text-muted-foreground text-sm mb-3 flex-1">{OFFERS.consultation.description}</p>
                    <div className="text-2xl font-bold text-primary">Free</div>
                    <p className="text-xs text-muted-foreground mt-1">15-minute Zoom call</p>
                  </button>
                  <button onClick={() => handleTypeSelect('crisis-coaching')} className="p-6 rounded-lg border-2 border-primary/20 hover:border-primary hover:bg-primary/5 transition-all text-left flex flex-col">
                    <div className="flex items-center gap-2 mb-3"><DollarSign className="w-6 h-6 text-primary" /><span className="text-lg font-semibold">Crisis Coaching Session</span></div>
                    <p className="text-muted-foreground text-sm mb-3 flex-1">{OFFERS['crisis-coaching'].description}</p>
                    <div className="text-2xl font-bold text-primary">$150</div>
                    <p className="text-xs text-muted-foreground mt-1">60-minute Zoom session</p>
                  </button>
                  <button onClick={() => handleTypeSelect('readiness-intensive')} className="p-6 rounded-lg border-2 border-accent/60 bg-accent/5 hover:border-primary hover:bg-primary/5 transition-all text-left flex flex-col relative">
                    <span className="absolute -top-3 right-4 text-xs font-semibold bg-primary text-primary-foreground px-2 py-1 rounded-full">Premium</span>
                    <div className="flex items-center gap-2 mb-3"><Sparkles className="w-6 h-6 text-primary" /><span className="text-lg font-semibold">Family Readiness Intensive</span></div>
                    <p className="text-muted-foreground text-sm mb-3 flex-1">{OFFERS['readiness-intensive'].description}</p>
                    <div className="text-2xl font-bold text-primary">$2,500</div>
                    <p className="text-xs text-muted-foreground mt-1">90-min Zoom + 7 days follow-up support</p>
                  </button>
                </div>
              )}

              {step === 'date' && (
                <div>
                  <div className="flex justify-center">
                    <Calendar mode="single" required selected={selectedDate} onSelect={handleDateSelect} disabled={(date) => format(date, 'yyyy-MM-dd') < getPacificNow().date} className="rounded-md border" />
                  </div>
                  <div className="flex justify-between mt-6">
                    {skippedTypeChooser && bookingType === 'consultation' ? (
                      <button
                        type="button"
                        className="text-sm text-muted-foreground hover:text-primary underline underline-offset-4"
                        onClick={() => setStep('type')}
                      >
                        Looking for coaching or a readiness intensive?
                      </button>
                    ) : (
                      <Button variant="ghost" onClick={() => setStep('type')}>← Back</Button>
                    )}
                  </div>
                </div>
              )}

              {step === 'time' && selectedDate && (
                <div className="space-y-6">
                  <div className="text-center">
                    <p className="text-sm text-muted-foreground">Times shown in your timezone ({userTimeZone})</p>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {availableSlots.map((slot) => (
                      <Button key={slot} variant="outline" onClick={() => handleTimeSelect(slot)} className="h-auto py-4 flex flex-col gap-1 whitespace-normal text-center">
                        <span className="font-semibold">{formatTimeInUserTz(slot, selectedDate)}</span>
                        {!isUserInPacific && <span className="text-xs text-muted-foreground">{formatTime(slot)} Pacific</span>}
                      </Button>
                    ))}
                  </div>
                  {loading && <p role="status">Loading available times…</p>}
                  {availabilityError && <div role="alert" className="space-y-3"><p>We couldn't check availability. Your date is still selected. Please retry before choosing a time.</p><Button onClick={() => fetchAvailableSlots(selectedDate)}>Retry availability</Button><a className="ml-3 underline" href="/contact">Contact us</a></div>}
                  {availableSlots.length === 0 && !loading && !availabilityError && <p role="status" className="text-center text-muted-foreground">No available times for this date. Please choose another date.</p>}
                  <div className="flex justify-between"><Button variant="ghost" onClick={() => setStep('date')}>← Back</Button></div>
                </div>
              )}

              {step === 'details' && selectedDate && offer && (
                <form onSubmit={handleDetailsSubmit} className="max-w-md mx-auto space-y-6">
                  <div className="bg-muted p-4 rounded-lg space-y-2">
                    <h4 className="font-semibold">Booking Summary</h4>
                    <p><strong>Session:</strong> {offer.shortName}</p>
                    <p><strong>Your appointment:</strong> {formatTimeInUserTz(selectedTime, selectedDate)}</p>
                    {!isUserInPacific && <p className="text-sm text-muted-foreground">Provider time: {bookingDateTime(format(selectedDate, 'yyyy-MM-dd'), selectedTime, 'America/Los_Angeles')} (Pacific)</p>}
                    <div className="border-t pt-2 mt-2"><p className="text-lg font-bold">Total: {offer.priceLabel}</p></div>
                  </div>
                  <div className="space-y-2"><Label htmlFor="name" className="flex items-center gap-2"><User className="w-4 h-4" /> Full Name *</Label><Input id="name" value={customerInfo.name} onChange={(e) => { setCustomerInfo({ ...customerInfo, name: e.target.value }); if (validationErrors.name) setValidationErrors({ ...validationErrors, name: undefined }); }} placeholder="John Smith" maxLength={100} required className={validationErrors.name ? 'border-destructive' : ''} />{validationErrors.name && <p className="text-sm text-destructive">{validationErrors.name}</p>}</div>
                  <div className="space-y-2"><Label htmlFor="email" className="flex items-center gap-2"><Mail className="w-4 h-4" /> Email *</Label><Input id="email" type="email" value={customerInfo.email} onChange={(e) => { setCustomerInfo({ ...customerInfo, email: e.target.value }); if (validationErrors.email) setValidationErrors({ ...validationErrors, email: undefined }); }} placeholder="john@example.com" maxLength={255} required className={validationErrors.email ? 'border-destructive' : ''} />{validationErrors.email && <p className="text-sm text-destructive">{validationErrors.email}</p>}</div>
                  <div className="space-y-2"><Label htmlFor="phone" className="flex items-center gap-2"><Phone className="w-4 h-4" /> Phone {bookingType === 'consultation' ? '*' : '(optional)'}</Label><Input id="phone" type="tel" value={customerInfo.phone} onChange={(e) => { setCustomerInfo({ ...customerInfo, phone: e.target.value }); if (validationErrors.phone) setValidationErrors({ ...validationErrors, phone: undefined }); }} placeholder="(555) 123-4567" maxLength={20} required={bookingType === 'consultation'} className={validationErrors.phone ? 'border-destructive' : ''} />{validationErrors.phone && <p className="text-sm text-destructive">{validationErrors.phone}</p>}</div>
                  <div className="space-y-2">
                    <Label htmlFor="client-notes">What would you like Matt to know? (optional)</Label>
                    <Textarea id="client-notes" name="client-notes" value={clientNotes} onChange={(e) => setClientNotes(e.target.value)} maxLength={5000} rows={5} aria-describedby="client-notes-help" autoComplete="off" className="ph-no-capture fs-exclude" data-private="true" data-hj-suppress data-clarity-mask="true" />
                    <p id="client-notes-help" className="text-sm text-muted-foreground">Share any background or questions for your session. These notes are saved with your booking and included in Matt&apos;s notification email. Up to 5,000 characters. Please do not include passwords or payment details.</p>
                  </div>
                  <div className="flex gap-2 pt-4"><Button type="button" variant="ghost" onClick={() => setStep('time')}>← Back</Button><Button type="submit" disabled={loading} className="flex-1">{loading ? 'Booking...' : !isPaid ? (bookingType === 'aftercare-planning' ? 'Book Planning Call' : 'Book Consultation') : 'Continue to Payment'}</Button></div>
                </form>
              )}

              {step === 'agreement' && selectedDate && offer && bookingType === 'readiness-intensive' && (
                <div className="max-w-3xl mx-auto space-y-6">
                  <div className="bg-muted p-4 rounded-lg space-y-2">
                    <h4 className="font-semibold">Booking Summary</h4>
                    <p><strong>Session:</strong> {offer.shortName}</p>
                    <p><strong>Your appointment:</strong> {formatTimeInUserTz(selectedTime, selectedDate)}</p>
                    {!isUserInPacific && <p className="text-sm text-muted-foreground">Provider time: {bookingDateTime(format(selectedDate, 'yyyy-MM-dd'), selectedTime, 'America/Los_Angeles')} (Pacific)</p>}
                    <p><strong>Name:</strong> {customerInfo.name}</p>
                    <p><strong>Email:</strong> {customerInfo.email}</p>
                    <div className="border-t pt-2 mt-2"><p className="text-lg font-bold">Total: {offer.priceLabel}</p></div>
                  </div>
                  <div className="rounded-lg border bg-background p-5 space-y-4">
                    <h4 className="font-semibold text-lg">Family Readiness Intensive Agreement</h4>
                    <Textarea value={FRI_AGREEMENT_TEXT} readOnly className="min-h-[360px] text-sm leading-6 bg-muted/40" />
                    <div className="space-y-2"><Label htmlFor="fri-signer-name">Type your full legal name</Label><Input id="fri-signer-name" value={friSignerName} onChange={(e) => { setFriSignerName(e.target.value); if (friAgreementError) setFriAgreementError(null); }} placeholder="Full legal name" maxLength={100} /></div>
                    <div className="flex items-start gap-3 rounded-lg border p-4"><Checkbox id="fri-agreement-accepted" checked={friAgreementAccepted} onCheckedChange={(checked) => { setFriAgreementAccepted(checked === true); if (friAgreementError) setFriAgreementError(null); }} /><Label htmlFor="fri-agreement-accepted" className="leading-6 font-normal">I have read this agreement, understand it, and agree to its terms, including the nonrefundable nature of the fee.</Label></div>
                    {friAgreementError && <p className="text-sm text-destructive">{friAgreementError}</p>}
                    <div className="flex gap-2"><Button variant="ghost" onClick={() => setStep('details')}>← Back</Button><Button onClick={() => { const signerName = friSignerName.trim(); if (!friAgreementAccepted || !signerName) { setFriAgreementError('Please type your full name and accept the agreement before continuing.'); return; } setFriAgreementError(null); setStep('payment'); }} className="flex-1">Continue to Payment</Button></div>
                  </div>
                </div>
              )}

              {step === 'payment' && selectedDate && offer && (
                <div className="max-w-xl mx-auto space-y-6">
                  <div className="bg-muted p-4 rounded-lg space-y-2">
                    <h4 className="font-semibold">Booking Summary</h4>
                    <p><strong>Session:</strong> {offer.shortName}</p>
                    <p><strong>Your appointment:</strong> {formatTimeInUserTz(selectedTime, selectedDate)}</p>
                    {!isUserInPacific && <p className="text-sm text-muted-foreground">Provider time: {bookingDateTime(format(selectedDate, 'yyyy-MM-dd'), selectedTime, 'America/Los_Angeles')} (Pacific)</p>}
                    <p><strong>Name:</strong> {customerInfo.name}</p>
                    <p><strong>Email:</strong> {customerInfo.email}</p>
                    {bookingType === 'readiness-intensive' && <p className="text-sm text-primary pt-1">✓ Includes 7 days of follow-up support by Zoom, phone, text, or email</p>}
                    <div className="border-t pt-2 mt-2"><p className="text-lg font-bold">Total: {offer.priceLabel}</p></div>
                  </div>
                  <div className="rounded-lg border bg-card p-6 space-y-4">
                    <div className="flex items-center gap-3"><div className="rounded-full bg-primary/10 p-2"><ExternalLink className="w-5 h-5 text-primary" /></div><div><h4 className="font-semibold">Complete payment on Square</h4><p className="text-sm text-muted-foreground">You’ll be redirected to Square’s secure hosted checkout page to enter card details and complete payment.</p></div></div>
                    <div className="rounded-lg bg-muted p-4 text-sm text-muted-foreground space-y-2">
                      <div className="flex items-center gap-2"><Lock className="w-4 h-4" /><span>Secure hosted checkout powered by Square</span></div>
                      <p>You’ll return here after payment. This gives you a more professional payment experience than the embedded card field.</p>
                    </div>
                  </div>
                  <div className="flex gap-2"><Button variant="ghost" onClick={() => setStep(bookingType === 'readiness-intensive' ? 'agreement' : 'details')}>← Back</Button><Button onClick={handleHostedCheckout} disabled={loading} className="flex-1 flex items-center gap-2">{loading ? 'Redirecting...' : `Continue to Square Checkout`}</Button></div>
                </div>
              )}

              {step === 'confirmation' && paymentIssue && (
                <div className="max-w-md mx-auto space-y-4" role="status">
                  <p>{paymentIssue === 'reschedule' ? 'Your payment was received, but your requested appointment is not confirmed. That time is no longer available.' : 'We could not safely complete payment verification. Your appointment is not confirmed yet.'}</p>
                  <p>Do not pay again. Contact us to resolve your booking.</p>
                  <a href="/contact" className="underline">Contact Freedom Interventions</a>
                  {paymentIssue === 'reschedule' && bookingId && <Button asChild><a href={`/reschedule?bookingId=${encodeURIComponent(bookingId)}`}>Choose a new time</a></Button>}
                </div>
              )}
              {step === 'confirmation' && !paymentIssue && selectedDate && offer && (
                <div className="max-w-md mx-auto text-center space-y-6">
                  <div className="flex justify-center"><div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center"><CheckCircle className="w-10 h-10 text-green-600" /></div></div>
                  <div><h3 className="text-xl font-semibold mb-2">{!isPaid ? 'Consultation Booked!' : 'Payment Successful!'}</h3><p className="text-muted-foreground">{confirmationFailed ? "Your booking is saved, but meeting details and confirmation delivery are still pending. Contact us if you need help; do not pay again." : customerInfo.email ? `We've sent a confirmation email to ${customerInfo.email}` : "We've sent a confirmation email with your meeting details."}</p></div>
                  <div className="bg-muted p-4 rounded-lg space-y-2 text-left">
                    <p><strong>Session:</strong> {offer.shortName}</p>
                    <p><strong>Your appointment:</strong> {formatTimeInUserTz(selectedTime, selectedDate)}</p>
                    {!isUserInPacific && <p className="text-sm text-muted-foreground">Provider time: {bookingDateTime(format(selectedDate, 'yyyy-MM-dd'), selectedTime, 'America/Los_Angeles')} (Pacific)</p>}
                    {bookingType === 'readiness-intensive' && <p className="text-sm text-primary pt-2">Your booking includes 7 days of follow-up support by Zoom, phone, text, or email.</p>}
                  </div>
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-5 text-left space-y-3">
                    <h4 className="font-semibold text-foreground flex items-center gap-2">
                      <CheckCircle className="w-5 h-5 text-primary" />
                      Before your appointment
                    </h4>
                    <div className="space-y-2 text-sm text-muted-foreground">
                      <p>{confirmationFailed ? "We'll follow up shortly with your meeting details." : 'Watch for the confirmation email with your date, time, and Zoom link. A phone call works too if video is hard.'}</p>
                      <p className="font-medium text-foreground">Helpful to have nearby (all optional):</p>
                      <PrepChecklist />
                      <p>If you have time, the confidential family intake organizes the facts before you talk. It is optional, and your answers are saved on your device as you go.</p>
                      <p>If the situation changes before your appointment, call directly instead of waiting: <a href="tel:+14582988000" className="font-medium text-primary hover:underline">(458) 298-8000</a>. {RESPONSE_PROMISE}</p>
                    </div>
                    <Button asChild className="w-full" variant={bookingType === 'readiness-intensive' ? 'outline' : 'default'}>
                      <a href="/assessment">Optional: Complete Assessment</a>
                    </Button>
                  </div>
                  {bookingType === 'readiness-intensive' ? (
                    <div className="bg-primary/10 border-2 border-primary/30 rounded-lg p-5 text-left space-y-3"><h4 className="font-semibold text-primary flex items-center gap-2"><Sparkles className="w-5 h-5" />Readiness Intensive reminder</h4><p className="text-sm text-foreground">Your intensive includes the session plus 7 days of follow-up support. Use the assessment to organize the facts that matter most.</p></div>
                  ) : null}
                  <div className="flex gap-2 justify-center"><Button variant="outline" onClick={resetForm}>Book Another Session</Button>{bookingId && <Button variant="secondary" asChild><a href={`/reschedule?bookingId=${encodeURIComponent(bookingId)}`}>Manage Booking</a></Button>}</div>
                  {contractId && bookingType === 'readiness-intensive' ? <p className="text-xs text-muted-foreground">Contract ID: {contractId}</p> : null}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
};
