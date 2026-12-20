import { useEffect, useState } from "react";
import { ArrowRight, CalendarCheck } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { MONDAY_MEETING_TIME, nextMondayMeetingLabel } from "@/lib/mondayMeeting";

const REGISTER_URL =
  "https://soberhelpline.com/family-squares?utm_source=freedominterventions&utm_medium=referral&utm_campaign=article_end_monday_meeting";

/**
 * For readers who aren't ready to call: Matt's free Monday family meeting (Family Squares,
 * hosted by Sober Helpline), with the next date. Shown at the end of blog articles.
 */
const MondayMeetingInvite = ({ location }: { location: string }) => {
  // Worked out after load, so prerendered pages and the browser always agree.
  const [when, setWhen] = useState("Every Monday");
  useEffect(() => setWhen(nextMondayMeetingLabel()), []);

  return (
    <aside aria-label="Free Monday family meeting" className="rounded-2xl border border-primary/25 bg-background p-6 text-left" data-testid="monday-invite">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
            <CalendarCheck className="h-4 w-4" aria-hidden="true" />
            Free · {when}, {MONDAY_MEETING_TIME}
          </p>
          <h3 className="mt-1 font-serif text-xl font-bold text-foreground md:text-2xl">Not ready to call yet? Sit in this Monday.</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
            Family Squares is Matt's free support meeting for families, on Zoom. Listen with your camera off or
            bring your question. There's no cost and nothing to commit to.
          </p>
        </div>
        <a
          href={REGISTER_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackEvent("family_squares_click", { location })}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-primary/30 px-6 py-3 font-semibold text-primary transition-colors hover:bg-primary/10"
        >
          Save my free spot
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
};

export default MondayMeetingInvite;
