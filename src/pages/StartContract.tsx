import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import { BreadcrumbSchema, OrganizationSchema, ServiceSchema } from "@/components/StructuredData";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { ArrowRight, BadgeDollarSign, CheckCircle2, Clock3, FileSignature, Loader2, Lock, ShieldCheck, TriangleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { getFunnelAttribution } from "@/lib/funnelAttribution";
import { useToast } from "@/hooks/use-toast";
import {
  buildInterventionAgreementText,
  formatUsdFromCents,
  INTERVENTION_CONTRACT_VERSION,
  MAX_CASE_NOTES_LENGTH,
  normalizeDiscountCode,
  STANDARD_INTERVENTION_FEE_CENTS,
} from "@/lib/contracts";
import { generateContractPdf } from "@/utils/generateContractPdf";

const MAX_NOTES_LENGTH = MAX_CASE_NOTES_LENGTH;
const SUPPORT_PHONE_DISPLAY = "(458) 298-8000";
const SUPPORT_PHONE_HREF = "tel:+14582988000";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_ERROR = "Please try again. If this keeps happening, copy the browser console error and the exact step where it failed.";
const CODE_NOT_APPLIED = `We couldn't apply that code. Check the code and the email address your agreement was sent to, or call ${SUPPORT_PHONE_DISPLAY}.`;
const CODE_CHECK_FAILED = `We couldn't check your code just now. Check your connection and try again, or call ${SUPPORT_PHONE_DISPLAY}.`;
// After Square sends the family back, its payment record can take a few seconds to appear.
const PAYMENT_CHECK_ATTEMPTS = 6;
const PAYMENT_CHECK_DELAY_MS = 3000;

// supabase-js reports any non-2xx Edge Function response as a generic FunctionsHttpError;
// surface the function's own { error } message instead.
const getFunctionErrorMessage = async (error: unknown, fallback: string): Promise<string> => {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body && typeof body.error === "string" && body.error) return body.error;
    } catch {
      // Non-JSON error body
    }
    return fallback;
  }
  return error instanceof Error ? error.message : fallback;
};

const contractSchema = z.object({
  clientName: z.string().trim().min(2, "Client name is required").max(100, "Keep the name under 100 characters"),
  clientEmail: z.string().trim().email("Enter a valid email address"),
  clientPhone: z.string().trim().min(7, "Phone is required").max(25, "Keep the phone number under 25 characters"),
  lovedOneName: z.string().trim().min(2, "Loved one name is required").max(100, "Keep the name under 100 characters"),
  lovedOneDateOfBirth: z.string().trim().optional(),
  relationship: z.string().trim().min(2, "Relationship is required").max(80, "Keep this under 80 characters"),
  referralSource: z.string().trim().max(120, "Keep this under 120 characters").optional(),
  discountCode: z.string().trim().max(40, "Keep the discount code under 40 characters").optional(),
  signerName: z.string().trim().min(2, "Type your full legal name to sign").max(100, "Keep the signer name under 100 characters"),
  notes: z.string().trim().max(MAX_NOTES_LENGTH, `Keep notes under ${MAX_NOTES_LENGTH} characters`).optional(),
  accepted: z.boolean().refine((value) => value === true, { message: "You must accept the agreement before continuing." }),
});

type ContractFormData = z.infer<typeof contractSchema>;

type Amounts = { baseAmountCents: number; discountCents: number; finalAmountCents: number };

const STANDARD_AMOUNTS: Amounts = {
  baseAmountCents: STANDARD_INTERVENTION_FEE_CENTS,
  discountCents: 0,
  finalAmountCents: STANDARD_INTERVENTION_FEE_CENTS,
};

// The server's verdict on a private code, for one exact code + email combination.
type CodeCheck = Amounts & {
  code: string;
  emailKey: string;
  valid: boolean;
  message: string | null;
};

type PaymentReturn = "verifying" | "paid" | "pending" | "inactive" | null;

const buildAgreementText = (data: Partial<ContractFormData>, amounts: Amounts, discountCode: string) =>
  buildInterventionAgreementText({
    clientName: (data.clientName ?? "").trim(),
    clientEmail: (data.clientEmail ?? "").trim().toLowerCase(),
    clientPhone: (data.clientPhone ?? "").trim(),
    lovedOneName: (data.lovedOneName ?? "").trim(),
    relationship: (data.relationship ?? "").trim(),
    lovedOneDateOfBirth: data.lovedOneDateOfBirth,
    referralSource: data.referralSource,
    baseAmountCents: amounts.baseAmountCents,
    discountCode,
    discountCents: amounts.discountCents,
    finalAmountCents: amounts.finalAmountCents,
    signerName: (data.signerName ?? "").trim(),
    notes: data.notes,
  });

// Asks the server what a private code is worth for this email. Never guesses: a code that
// cannot be confirmed is reported as not valid, so it can't quietly become the standard fee.
const checkCode = async (code: string, emailKey: string): Promise<CodeCheck> => {
  const failed = (message: string): CodeCheck => ({ ...STANDARD_AMOUNTS, code, emailKey, valid: false, message });
  const { data, error } = await supabase.functions.invoke("contracts", {
    body: {
      action: "validate-discount-code",
      contractType: "intervention",
      discountCode: code,
      clientEmail: emailKey || undefined,
    },
  });
  if (error) return failed(await getFunctionErrorMessage(error, CODE_CHECK_FAILED));
  if (!data?.success) return failed(CODE_CHECK_FAILED);
  const valid = data.codeStatus ? data.codeStatus === "valid" : data.discountCode === code;
  if (!valid) return failed(typeof data.codeMessage === "string" && data.codeMessage ? data.codeMessage : CODE_NOT_APPLIED);
  return {
    code,
    emailKey,
    valid: true,
    message: null,
    baseAmountCents: data.baseAmountCents,
    discountCents: data.discountCents,
    finalAmountCents: data.finalAmountCents,
  };
};

const StartContract = () => {
  const { toast } = useToast();
  const [isLaunching, setIsLaunching] = useState(false);
  const [paymentReturn, setPaymentReturn] = useState<PaymentReturn>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("contract_status") === "success" && params.get("contract_id") ? "verifying" : null;
  });
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const [codeCheck, setCodeCheck] = useState<CodeCheck | null>(null);

  const form = useForm<ContractFormData>({
    resolver: zodResolver(contractSchema),
    defaultValues: {
      clientName: "",
      clientEmail: "",
      clientPhone: "",
      lovedOneName: "",
      relationship: "",
      lovedOneDateOfBirth: "",
      referralSource: "",
      discountCode: new URLSearchParams(window.location.search).get("code") || "",
      signerName: "",
      notes: "",
      accepted: false,
    },
  });

  // Watch every field so the agreement the signer reads always shows what they have typed.
  const values = form.watch();
  const normalizedDiscountCode = normalizeDiscountCode(values.discountCode || "");
  const typedEmail = (values.clientEmail || "").trim().toLowerCase();
  // Only a complete email is sent with the code check; a half-typed one must not change the quote.
  const emailKey = EMAIL_RE.test(typedEmail) ? typedEmail : "";
  const codeEntered = normalizedDiscountCode !== "";
  const activeCheck = codeCheck && codeCheck.code === normalizedDiscountCode && codeCheck.emailKey === emailKey ? codeCheck : null;
  const codeChecking = codeEntered && !activeCheck;
  const codeProblem = codeEntered && activeCheck && !activeCheck.valid ? activeCheck.message ?? CODE_NOT_APPLIED : null;
  // The amount is known when there is no code (standard fee) or the server confirmed the code.
  const amounts: Amounts | null = !codeEntered ? STANDARD_AMOUNTS : activeCheck?.valid ? activeCheck : null;
  const hasPrivateAmount = Boolean(codeEntered && activeCheck?.valid);

  useEffect(() => {
    if (!normalizedDiscountCode) {
      setCodeCheck(null);
      return;
    }

    let cancelled = false;
    const timeout = window.setTimeout(() => {
      checkCode(normalizedDiscountCode, emailKey)
        .then((result) => {
          if (!cancelled) setCodeCheck(result);
        })
        .catch(() => {
          if (!cancelled) setCodeCheck({ ...STANDARD_AMOUNTS, code: normalizedDiscountCode, emailKey, valid: false, message: CODE_CHECK_FAILED });
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [normalizedDiscountCode, emailKey]);

  const verifyPayment = useCallback(async (contractId: string) => {
    setPaymentReturn("verifying");
    setPaymentMessage(null);
    for (let attempt = 1; attempt <= PAYMENT_CHECK_ATTEMPTS; attempt++) {
      const { error } = await supabase.functions.invoke("contracts", {
        body: { action: "mark-paid", contractId },
      });
      if (!error) {
        setPaymentReturn("paid");
        // Clear the return parameters so a reload doesn't re-check a finished payment.
        window.history.replaceState({}, "", window.location.pathname);
        return;
      }
      const status = error instanceof FunctionsHttpError ? error.context.status : 0;
      if (status === 409) {
        setPaymentMessage(await getFunctionErrorMessage(error, "This agreement is no longer active."));
        setPaymentReturn("inactive");
        return;
      }
      console.error("Contract payment not confirmed yet:", error);
      if (attempt < PAYMENT_CHECK_ATTEMPTS) await new Promise((resolve) => window.setTimeout(resolve, PAYMENT_CHECK_DELAY_MS));
    }
    // Keep the return parameters in the address so reloading the page checks again.
    setPaymentReturn("pending");
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const returnedContractId = params.get("contract_id");
    if (params.get("contract_status") === "success" && returnedContractId) {
      void verifyPayment(returnedContractId);
    }
  }, [verifyPayment]);

  // If the visitor comes back from Square via the back button (bfcache restore),
  // re-enable the checkout button that was left disabled during the redirect.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsLaunching(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const onSubmit = async (data: ContractFormData) => {
    setIsLaunching(true);
    const agreementSignedAt = new Date().toISOString();

    try {
      const clientEmail = data.clientEmail.trim().toLowerCase();
      let signedAmounts: Amounts = STANDARD_AMOUNTS;
      let signedCode = "";

      if (normalizedDiscountCode) {
        // Confirm the code against the final email right before signing. If it can't be
        // applied, stop here: the family must never be sent to pay a different amount.
        const confirmed = await checkCode(normalizedDiscountCode, clientEmail);
        setCodeCheck(confirmed);
        if (!confirmed.valid) throw new Error(confirmed.message ?? CODE_NOT_APPLIED);
        signedAmounts = confirmed;
        signedCode = normalizedDiscountCode;
      }

      const agreementText = buildAgreementText(data, signedAmounts, signedCode);
      const pdfBlob = generateContractPdf({
        contractTitle: "Freedom Interventions Services Agreement",
        contractVersion: INTERVENTION_CONTRACT_VERSION,
        clientName: data.clientName.trim(),
        clientEmail,
        clientPhone: data.clientPhone.trim(),
        signerName: data.signerName.trim(),
        signedAt: agreementSignedAt,
        bookingTypeLabel: "Intervention Contract",
        amountLabel: formatUsdFromCents(signedAmounts.finalAmountCents),
        discountCode: signedCode || undefined,
        discountLabel: signedAmounts.discountCents > 0 ? formatUsdFromCents(signedAmounts.discountCents) : undefined,
        metadata: {
          "Loved One": data.lovedOneName.trim(),
          "Loved One DOB": data.lovedOneDateOfBirth?.trim() || "Not provided",
          "Relationship": data.relationship.trim(),
          "Referral Source": data.referralSource?.trim() || "Not provided",
        },
        agreementText,
      });

      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          resolve(result.split(",")[1] || "");
        };
        reader.onerror = () => reject(new Error("Failed to encode contract PDF."));
        reader.readAsDataURL(pdfBlob);
      });

      const contractResponse = await supabase.functions.invoke("contracts", {
        body: {
          action: "create-contract",
          contractType: "intervention",
          clientEmail,
          clientName: data.clientName.trim(),
          clientPhone: data.clientPhone.trim(),
          signerName: data.signerName.trim(),
          agreementText,
          agreementVersion: INTERVENTION_CONTRACT_VERSION,
          amountCents: signedAmounts.finalAmountCents,
          discountCode: signedCode || null,
          discountCents: signedAmounts.discountCents,
          contractPdfBase64: pdfBase64,
          metadata: {
            lovedOneName: data.lovedOneName.trim(),
            lovedOneDateOfBirth: data.lovedOneDateOfBirth?.trim() || null,
            relationship: data.relationship.trim(),
            referralSource: data.referralSource?.trim() || null,
            notes: data.notes?.trim() || null,
            baseFeeCents: signedAmounts.baseAmountCents,
            createdDate: new Date().toISOString().slice(0, 10),
            sourceAttribution: getFunnelAttribution(),
          },
          sourceAttribution: getFunnelAttribution(),
        },
      });
      if (contractResponse.error) throw new Error(await getFunctionErrorMessage(contractResponse.error, GENERIC_ERROR));

      const savedContractId = contractResponse.data?.contract?.id;
      if (!savedContractId) throw new Error("Contract record was created without an ID.");
      // The server decides the amount; if it ever differs from what was shown, do not charge.
      if (contractResponse.data.contract.amount_cents !== signedAmounts.finalAmountCents) {
        throw new Error(`The agreement amount changed while you were signing. Please refresh the page and try again, or call ${SUPPORT_PHONE_DISPLAY}.`);
      }

      const checkoutResponse = await supabase.functions.invoke("contracts", {
        body: {
          action: "create-payment-link",
          customerEmail: clientEmail,
          customerName: data.clientName.trim(),
          contractId: savedContractId,
          redirectPath: `/start-contract?contract_status=success&contract_id=${savedContractId}`,
          note: `Intervention Agreement for ${data.clientName.trim()}`,
        },
      });

      if (checkoutResponse.error) throw new Error(await getFunctionErrorMessage(checkoutResponse.error, GENERIC_ERROR));
      if (!checkoutResponse.data?.checkoutUrl) throw new Error("Hosted payment link was not returned.");

      // Leave the button disabled while the browser navigates to Square, so a
      // second click can't create a duplicate contract / payment link.
      window.location.href = checkoutResponse.data.checkoutUrl;
    } catch (error) {
      console.error("Contract checkout error:", error);
      toast({
        title: "Couldn’t start checkout",
        description: error instanceof Error ? error.message : GENERIC_ERROR,
        variant: "destructive",
      });
      setIsLaunching(false);
    }
  };

  const seo = (
    <SEOHead
      title="Start Your Agreement | Freedom Interventions"
      description="Review and sign the Freedom Interventions agreement online, apply an approved discount code, and complete payment securely through Square checkout."
      canonical="https://freedominterventions.com/start-contract"
      noindex
    />
  );

  // Back from Square: show one clear answer instead of the empty form.
  if (paymentReturn) {
    const returnedContractId = new URLSearchParams(window.location.search).get("contract_id");
    return (
      <div className="min-h-screen bg-background">
        {seo}
        <Navbar />
        <main id="main-content">
          <section className="bg-card pb-24 pt-36">
            <div className="container px-6">
              <div className="mx-auto max-w-2xl rounded-3xl border border-border bg-background p-8 text-center shadow-sm md:p-12" role="status" aria-live="polite">
                {paymentReturn === "verifying" ? (
                  <>
                    <Loader2 className="mx-auto mb-5 h-10 w-10 animate-spin text-primary" aria-hidden="true" />
                    <h1 className="mb-3 font-serif text-3xl font-bold text-foreground">Confirming your payment…</h1>
                    <p className="text-muted-foreground">This usually takes a few seconds. Please keep this page open.</p>
                  </>
                ) : paymentReturn === "paid" ? (
                  <>
                    <CheckCircle2 className="mx-auto mb-5 h-12 w-12 text-emerald-600" aria-hidden="true" />
                    <h1 className="mb-3 font-serif text-3xl font-bold text-foreground">Agreement signed and payment received</h1>
                    <p className="text-muted-foreground">
                      Thank you. Your signed agreement is on file, and a copy is on its way to your email.
                      Freedom Interventions will contact you about next steps.
                    </p>
                    <p className="mt-6 text-sm text-muted-foreground">
                      Questions? Call <a className="font-medium text-primary underline" href={SUPPORT_PHONE_HREF}>{SUPPORT_PHONE_DISPLAY}</a>.
                    </p>
                  </>
                ) : paymentReturn === "pending" ? (
                  <>
                    <TriangleAlert className="mx-auto mb-5 h-12 w-12 text-amber-600" aria-hidden="true" />
                    <h1 className="mb-3 font-serif text-3xl font-bold text-foreground">We’re still confirming your payment</h1>
                    <p className="text-muted-foreground">
                      Your agreement is signed. If you completed checkout on Square, please do not pay again: your
                      payment is safe and we will confirm it by email. If you did not finish paying, call us and we
                      will help you complete it.
                    </p>
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      {returnedContractId ? (
                        <Button onClick={() => void verifyPayment(returnedContractId)}>Check again</Button>
                      ) : null}
                      <Button variant="outline" asChild>
                        <a href={SUPPORT_PHONE_HREF}>Call {SUPPORT_PHONE_DISPLAY}</a>
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <TriangleAlert className="mx-auto mb-5 h-12 w-12 text-amber-600" aria-hidden="true" />
                    <h1 className="mb-3 font-serif text-3xl font-bold text-foreground">Please contact us about this agreement</h1>
                    <p className="text-muted-foreground">{paymentMessage ?? "This agreement is no longer active."} Please do not pay again.</p>
                    <div className="mt-6">
                      <Button variant="outline" asChild>
                        <a href={SUPPORT_PHONE_HREF}>Call {SUPPORT_PHONE_DISPLAY}</a>
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {seo}
      <OrganizationSchema />
      <ServiceSchema
        name="Freedom Interventions Standard Agreement"
        description="A private agreement and payment flow for Freedom Interventions clients to sign online and complete payment through Square checkout."
        url="https://freedominterventions.com/start-contract"
        serviceType="Intervention agreement"
      />
      <BreadcrumbSchema
        items={[
          { name: "Home", url: "https://freedominterventions.com/" },
          { name: "Start Contract", url: "https://freedominterventions.com/start-contract" },
        ]}
      />
      <Navbar />

      <main id="main-content">
        <section className="relative bg-card pb-20 pt-32">
          <div className="container px-6">
            <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
              <div>
                <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-medium text-primary">
                  <FileSignature className="h-4 w-4" aria-hidden="true" />
                  Private client agreement portal
                </div>
                <h1 className="mb-6 font-serif text-4xl font-bold leading-tight text-foreground md:text-5xl lg:text-6xl">
                  Sign the Intervention Agreement and Pay Online
                </h1>
                <p className="max-w-2xl text-lg text-muted-foreground md:text-xl">
                  Families can review the full intervention agreement here, sign electronically, and complete payment through secure Square-hosted checkout.
                </p>
                <div className="mt-8 grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-border bg-background p-5">
                    <BadgeDollarSign className="mb-3 h-5 w-5 text-primary" />
                    <p className="font-semibold text-foreground">{codeEntered ? "Your agreement amount" : "Standard fee"}</p>
                    <p className="text-sm text-muted-foreground">
                      {amounts ? formatUsdFromCents(amounts.finalAmountCents) : codeChecking ? "Checking your code…" : "Shown once your code is confirmed"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-background p-5">
                    <ShieldCheck className="mb-3 h-5 w-5 text-primary" />
                    <p className="font-semibold text-foreground">Signed before checkout</p>
                    <p className="text-sm text-muted-foreground">The signed agreement text is stored with the booking record</p>
                  </div>
                  <div className="rounded-2xl border border-border bg-background p-5">
                    <Clock3 className="mb-3 h-5 w-5 text-primary" />
                    <p className="font-semibold text-foreground">One clean flow</p>
                    <p className="text-sm text-muted-foreground">Review, sign, and pay without leaving the process</p>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-border bg-background p-8 shadow-sm">
                <p className="mb-3 text-sm font-medium uppercase tracking-[0.18em] text-primary">What this page does</p>
                <ul className="space-y-4 text-muted-foreground">
                  <li className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />Collects the core client and case details before payment</li>
                  <li className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />Lets the signer review the full agreement before continuing</li>
                  <li className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />Generates and stores a signed PDF contract for admin review</li>
                </ul>
                <div className="mt-8 rounded-2xl border border-primary/20 bg-primary/5 p-5 text-sm text-muted-foreground">
                  Square processes payment on its secure hosted checkout page. Freedom Interventions does not collect card details directly on this page.
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="py-16 md:py-24">
          <div className="container px-6">
            <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1.15fr_0.85fr]">
              <div className="rounded-3xl border border-border bg-card p-8 md:p-10">
                <div className="mb-8">
                  <h2 className="mb-3 font-serif text-3xl font-semibold text-foreground">Start the contract process</h2>
                  <p className="text-muted-foreground">
                    Fill in the family details, review the agreement in full, sign electronically, and continue to Square checkout.
                  </p>
                </div>

                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                    <div className="grid gap-6 md:grid-cols-2">
                      <FormField control={form.control} name="clientName" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Client full name</FormLabel>
                          <FormControl><Input placeholder="Full legal name" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="clientEmail" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Client email</FormLabel>
                          <FormControl><Input type="email" placeholder="client@email.com" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>

                    <div className="grid gap-6 md:grid-cols-2">
                      <FormField control={form.control} name="clientPhone" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Client phone</FormLabel>
                          <FormControl><Input type="tel" placeholder="(555) 555-5555" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="relationship" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Relationship to loved one</FormLabel>
                          <FormControl><Input placeholder="Mother, spouse, brother, etc." {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>

                    <div className="grid gap-6 md:grid-cols-3">
                      <FormField control={form.control} name="lovedOneName" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Loved one’s name</FormLabel>
                          <FormControl><Input placeholder="Person needing help" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="lovedOneDateOfBirth" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Loved one’s date of birth (optional)</FormLabel>
                          <FormControl><Input type="date" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="referralSource" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Referral source (optional)</FormLabel>
                          <FormControl><Input placeholder="Therapist, former client, Google, etc." {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>

                    <div className="grid gap-6 md:grid-cols-2">
                      <FormField control={form.control} name="discountCode" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Private code (if provided)</FormLabel>
                          <FormControl><Input placeholder="Enter code" {...field} /></FormControl>
                          <p className="text-xs text-muted-foreground">Leave blank unless you were given a code directly.</p>
                          {codeProblem ? (
                            <p className="text-sm font-medium text-destructive" role="alert">{codeProblem}</p>
                          ) : hasPrivateAmount ? (
                            <p className="text-sm font-medium text-emerald-700">Code applied.</p>
                          ) : null}
                          <FormMessage />
                        </FormItem>
                      )} />
                      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5">
                        <p className="mb-2 text-sm font-medium uppercase tracking-[0.18em] text-primary">Amount due</p>
                        {amounts ? (
                          <>
                            <p className="text-3xl font-bold text-foreground">{formatUsdFromCents(amounts.finalAmountCents)}</p>
                            <p className="mt-2 text-sm text-muted-foreground">
                              {amounts.discountCents > 0
                                ? `${formatUsdFromCents(amounts.baseAmountCents)} less your ${formatUsdFromCents(amounts.discountCents)} adjustment.`
                                : hasPrivateAmount
                                ? "The amount on your personal agreement."
                                : "Standard intervention fee."}
                            </p>
                          </>
                        ) : codeChecking ? (
                          <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Checking your code…</p>
                        ) : (
                          <p className="text-sm text-muted-foreground">The amount will show here once your code is confirmed.</p>
                        )}
                      </div>
                    </div>

                    <FormField control={form.control} name="notes" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Case notes for the contract (optional)</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Anything the contract or intake flow should know before payment"
                            className="min-h-[140px] resize-none"
                            {...field}
                          />
                        </FormControl>
                        <div className="text-right text-xs text-muted-foreground">{(field.value?.length ?? 0)}/{MAX_NOTES_LENGTH}</div>
                        <FormMessage />
                      </FormItem>
                    )} />

                    <div className="rounded-2xl border border-border bg-background p-5 text-sm text-muted-foreground">
                      <p className="font-medium text-foreground">Review the agreement</p>
                      <p className="mt-2">Please read the full agreement below before signing and continuing to payment.</p>
                    </div>

                    <div className="rounded-2xl border border-border bg-background p-5">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-foreground">Intervention Services Agreement</p>
                          <p className="text-sm text-muted-foreground">Version {INTERVENTION_CONTRACT_VERSION}</p>
                        </div>
                      </div>
                      {amounts ? (
                        <Textarea
                          value={buildAgreementText(values, amounts, hasPrivateAmount ? normalizedDiscountCode : "")}
                          readOnly
                          aria-label="Agreement text"
                          className="min-h-[420px] resize-none text-sm leading-6 bg-muted/40"
                        />
                      ) : (
                        <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">
                          {codeProblem ?? "Your agreement will appear here as soon as your code is confirmed."}
                        </p>
                      )}
                    </div>

                    <div className="rounded-2xl border border-border bg-background p-5 text-sm text-muted-foreground">
                      <p className="font-medium text-foreground">Electronic signature</p>
                      <p className="mt-2">Type your full legal name exactly as you want it recorded on the agreement.</p>
                    </div>

                    <FormField control={form.control} name="signerName" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Signer full legal name</FormLabel>
                        <FormControl><Input placeholder="Type full legal name to sign" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />

                    <FormField control={form.control} name="accepted" render={({ field }) => (
                      <FormItem>
                        <div className="flex items-start gap-3 rounded-2xl border border-border p-5">
                          <FormControl>
                            <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
                          </FormControl>
                          <div>
                            <FormLabel className="font-medium text-foreground">
                              I have reviewed this agreement, understand the fee is non-refundable after signing, and agree to continue to Square checkout.
                            </FormLabel>
                            <FormMessage />
                          </div>
                        </div>
                      </FormItem>
                    )} />

                    {codeProblem ? (
                      <p className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm font-medium text-destructive" role="alert">
                        {codeProblem}
                      </p>
                    ) : null}

                    <Button type="submit" size="lg" className="w-full md:w-auto" disabled={isLaunching || !amounts}>
                      {isLaunching
                        ? "Opening Square checkout..."
                        : amounts
                        ? `Sign and continue to pay ${formatUsdFromCents(amounts.finalAmountCents)}`
                        : "Continue to secure signature + payment"}
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                    </Button>
                  </form>
                </Form>
              </div>

              <div className="space-y-6">
                <div className="rounded-3xl border border-border bg-card p-8">
                  <h2 className="mb-5 font-serif text-2xl font-semibold text-foreground">Agreement summary</h2>
                  <ul className="space-y-3 text-muted-foreground">
                    <li>• {codeEntered ? "Your agreement amount" : "Standard intervention fee"}: {amounts ? formatUsdFromCents(amounts.finalAmountCents) : "shown once your code is confirmed"}</li>
                    <li>• The full agreement is reviewed before signature and payment</li>
                    <li>• Agreement becomes part of the stored contract record after signing</li>
                    <li>• Payment is completed on secure Square-hosted checkout</li>
                  </ul>
                </div>

                <div className="rounded-3xl border border-border bg-card p-8">
                  <div className="mb-4 flex items-center gap-3">
                    <div className="rounded-full bg-primary/10 p-2"><Lock className="h-5 w-5 text-primary" /></div>
                    <div>
                      <h3 className="font-semibold text-foreground">Square hosted checkout</h3>
                      <p className="text-sm text-muted-foreground">Card details are entered on Square’s secure payment page.</p>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    After you sign and continue, you’ll be redirected to Square to complete the payment. Once payment is complete, Freedom Interventions can review the signed agreement in the admin dashboard.
                  </p>
                </div>

              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};

export default StartContract;
