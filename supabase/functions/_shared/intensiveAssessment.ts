// The pre-session family assessment link sent to Family Readiness Intensive clients.
//
// The link never carries a name, email or booking id: the assessment page asks for
// those itself, and a URL with personal details in it would end up in mail logs,
// browser history and analytics.

export const INTENSIVE_ASSESSMENT_FLAG = "readiness-intensive";

export const INTENSIVE_ASSESSMENT_URL =
  "https://freedominterventions.com/assessment?for=intensive" +
  "&utm_source=intensive_confirmation&utm_medium=email&utm_campaign=readiness_intensive_prep";

const htmlUrl = INTENSIVE_ASSESSMENT_URL.replace(/&/g, "&amp;");
// The address shown for copying by hand: the same page without the tracking tags.
const plainUrl = "https://freedominterventions.com/assessment?for=intensive";

// Boxed call-to-action for the Zoom confirmation email.
export function intensiveAssessmentEmailBlock(): string {
  return `
        <div style="background-color: #eff6ff; border-left: 4px solid #1e40af; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
          <h3 style="color: #1e3a8a; margin: 0 0 8px;">Before Your Session: Complete Your Family Assessment</h3>
          <p style="margin: 0 0 12px; font-size: 14px; color: #1e3a8a;">
            This is how I prepare for our 90 minutes together. Your answers let me build your family's
            plan around what is actually happening: your loved one's history, the boundaries and support
            in place today, how your family communicates, and the treatment options that fit your
            situation and budget.
          </p>
          <p style="margin: 0 0 12px; font-size: 14px; color: #1e3a8a;">
            It takes about 20 to 30 minutes. Please complete it <strong>at least 24 hours before your session</strong>
            so I have time to review it.
          </p>
          <a href="${htmlUrl}" style="display: inline-block; background-color: #1e40af; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;">Complete the Family Assessment</a>
          <p style="margin: 12px 0 0; font-size: 13px; color: #475569;">
            Or copy this link: <span style="word-break: break-all;">${plainUrl}</span><br>
            Already completed it? You do not need to do it again.
          </p>
        </div>`;
}

// Short version for the payment receipt, which is a plain, unstyled email.
export function intensiveAssessmentReceiptHtml(): string {
  return `
        <p><strong>Next step: complete your family assessment.</strong> It is how Matt prepares for your
        90-minute session and builds your family's plan. It takes about 20 to 30 minutes; please finish it
        at least 24 hours before your session.</p>
        <p><a href="${htmlUrl}">Complete the Family Assessment</a></p>
        <p>If you have already completed it, you do not need to do it again.</p>`;
}

// What the family receives after submitting the assessment for their intensive. Unlike the
// general confirmation it does not invite them to book a free consultation: they already
// have a paid session on the calendar.
export function intensiveAssessmentConfirmationHtml(safeFirstName: string): string {
  return `
          <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; padding: 20px; color: #1f2937; line-height: 1.6;">
            <h1 style="color: #1e3a5f;">I received your family assessment</h1>
            <p>Hi ${safeFirstName},</p>
            <p>I received your assessment. Thank you for taking the time to lay out what is happening. I will review it personally before your Family Readiness Intensive session and use it to prepare your family's plan.</p>
            <p>You do not need to do anything else before we meet. Your Zoom link and session time are in your confirmation email.</p>
            <p>If something important changes before your session, reply to this email or call or text me at <a href="tel:+14582988000">458-298-8000</a>.</p>
            <p>If there is immediate danger, call 911 or local emergency services.</p>
            <p>- Matt Brown<br>Freedom Interventions</p>
          </div>
        `;
}
