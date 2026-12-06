import { getAnalyticsAttributionParams } from "@/lib/funnelAttribution";
import { supabase } from "@/integrations/supabase/client";

let scriptLoaded = false;
const privatePage = () => typeof window !== "undefined" && /^\/(admin(?:-login)?|family-portal)(\/|$)/i.test(window.location.pathname);

export const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID || "G-HQ53XPK2Z9";

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export const initAnalytics = () => {
  if (typeof window === "undefined" || scriptLoaded || privatePage()) {
    return;
  }

  if (typeof window.gtag === "function") {
    scriptLoaded = true;
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer.push(args);
  };

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);

  window.gtag("js", new Date());
  window.gtag("config", GA_MEASUREMENT_ID, { send_page_view: true });

  scriptLoaded = true;
};

export const trackEvent = (action: string, params: Record<string, unknown> = {}) => {
  if (typeof window === "undefined" || privatePage()) return;

  // Safety-screen events disclose an answer even with no parameters.
  if (action === "self_assessment_safety_interstitial" || action === "self_assessment_safety_continue") return;
  const countOnly = action.startsWith("self_assessment_") || action === "assessment_submitted";
  // The assessment measures steps, not answers, classifications, or visitor identifiers.
  const enrichedParams: Record<string, unknown> = countOnly ? {} : {
    ...getAnalyticsAttributionParams(),
    ...params,
  };

  if (typeof window.gtag === "function") {
    window.gtag("event", action, enrichedParams);
  } else if (import.meta.env.DEV) {
    console.debug(`[analytics] ${action}`, enrichedParams);
  }

  supabase.functions.invoke("track-freedom-event", {
    body: {
      event_name: action,
      page_path: countOnly ? (action === "assessment_submitted" ? "/assessment" : "/self-assessment") : window.location.pathname,
      page_title: countOnly ? null : document.title,
      referrer: countOnly ? null : document.referrer || null,
      target_href: typeof enrichedParams.target_href === "string" ? enrichedParams.target_href : null,
      metadata: enrichedParams,
    },
  }).catch(() => {
    // Event tracking should never interrupt calls, booking, or public page behavior.
  });
};
