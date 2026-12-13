export interface FunnelAttribution {
  session_id: string;
  source: string;
  source_detail: string | null;
  first_landing_page: string;
  first_landing_url: string;
  first_referrer: string | null;
  first_touch_at: string;
  landing_page: string;
  current_url: string;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  gclid: string | null;
  fbclid: string | null;
  last_touch_at: string;
}

const ATTRIBUTION_KEY = "freedom_funnel_attribution";
const SESSION_KEY = "freedom_funnel_session_id";

const isBrowser = () => typeof window !== "undefined";

type StorageKind = "localStorage" | "sessionStorage";

// When a browser is set to block site data, merely reading window.localStorage throws.
// Resolve the storage object inside the try so tracking can never take the page down.
const safeStorageGet = (kind: StorageKind, key: string) => {
  try {
    return window[kind].getItem(key);
  } catch {
    return null;
  }
};

const safeStorageSet = (kind: StorageKind, key: string, value: string) => {
  try {
    window[kind].setItem(key, value);
  } catch {
    // Attribution should never block a family from getting help.
  }
};

/** A random id; crypto.randomUUID is missing on older Safari and on non-secure origins. */
export const newSessionId = () => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

// With storage blocked there is nowhere to keep the id, so keep one per page load.
let memorySessionId: string | null = null;

const readStoredAttribution = (): FunnelAttribution | null => {
  if (!isBrowser()) return null;
  const raw = safeStorageGet("localStorage", ATTRIBUTION_KEY);
  if (!raw) return null;

  try {
    return JSON.parse(raw) as FunnelAttribution;
  } catch {
    return null;
  }
};

const getSessionId = () => {
  if (!isBrowser()) return "server";
  const stored = safeStorageGet("sessionStorage", SESSION_KEY);
  if (stored) return stored;

  memorySessionId ??= newSessionId();
  safeStorageSet("sessionStorage", SESSION_KEY, memorySessionId);
  return memorySessionId;
};

const getParam = (params: URLSearchParams, key: string) => {
  const value = params.get(key);
  return value && value.trim().length > 0 ? value.trim().slice(0, 200) : null;
};

const sourceFromKnownPath = (pathname: string) => {
  if (pathname === "/from-sober-helpline") return "sober_helpline";
  if (pathname === "/from-no-more-enabling") return "no_more_enabling";
  return null;
};

const normalizeSource = (source: string | null) => {
  if (!source) return null;
  const key = source.toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (["nomoreenabling", "no_more_enabling", "nme"].includes(key)) return "no_more_enabling";
  if (["soberhelpline", "sober_helpline", "sh", "family_squares"].includes(key)) return "sober_helpline";
  if (["partywreckers", "party_wreckers", "party_wreckera", "pw"].includes(key)) return "party_wreckers";
  if (["freedominterventions", "freedom_interventions", "fi"].includes(key)) return "freedom_interventions";
  return key;
};

const sourceFromReferrer = (referrer: string | null) => {
  if (!referrer) return null;
  try {
    const rawHost = new URL(referrer).hostname.toLowerCase();
    const host = rawHost.replace(/^www\./, "");
    // Internal navigation and returns from Square checkout must not overwrite the original source.
    const isHost = (domain: string) => host === domain || host.endsWith(`.${domain}`);
    if (
      isHost("freedominterventions.com") ||
      (isBrowser() && rawHost === window.location.hostname.toLowerCase()) ||
      isHost("squareup.com") ||
      isHost("squareupsandbox.com") ||
      isHost("square.link")
    ) {
      return null;
    }
    if (host.includes("soberhelpline.com")) return "sober_helpline";
    if (host.includes("nomoreenabling.com")) return "no_more_enabling";
    if (host.includes("familybridgeapp.com")) return "family_bridge";
    if (host.includes("partywreckers.com")) return "party_wreckers";
    if (host.includes("google.")) return "organic_google";
    if (host.includes("bing.")) return "organic_bing";
    if (host.includes("facebook.") || host.includes("instagram.")) return "social_meta";
    return "referral";
  } catch {
    return "referral";
  }
};

const resolveSource = (params: URLSearchParams, pathname: string, referrer: string | null, stored: FunnelAttribution | null) => {
  const explicitSource = getParam(params, "source") || getParam(params, "utm_source");
  if (explicitSource) return normalizeSource(explicitSource) || explicitSource;

  const pathSource = sourceFromKnownPath(pathname);
  if (pathSource) return pathSource;

  // In an SPA document.referrer stays the original external referrer for the
  // whole visit, so only trust it on the session's landing capture; otherwise it
  // would overwrite an explicit utm_source captured on landing.
  const isSessionLanding = !stored || stored.session_id !== getSessionId();
  const referrerSource = isSessionLanding ? sourceFromReferrer(referrer) : null;
  if (referrerSource) return referrerSource;

  return normalizeSource(stored?.source || null) || "direct";
};

export const captureFunnelAttribution = (): FunnelAttribution | null => {
  if (!isBrowser()) return null;
  try {
    return captureAttribution();
  } catch (error) {
    // Tracking is never worth breaking the page for.
    console.error("Attribution capture failed:", error);
    return null;
  }
};

const captureAttribution = (): FunnelAttribution => {

  const stored = readStoredAttribution();
  const params = new URLSearchParams(window.location.search);
  const now = new Date().toISOString();
  const referrer = document.referrer || null;
  const source = resolveSource(params, window.location.pathname, referrer, stored);
  const attribution: FunnelAttribution = {
    session_id: getSessionId(),
    source,
    source_detail: sourceFromKnownPath(window.location.pathname) || sourceFromReferrer(referrer),
    first_landing_page: stored?.first_landing_page || window.location.pathname,
    first_landing_url: stored?.first_landing_url || window.location.href,
    first_referrer: stored?.first_referrer || referrer,
    first_touch_at: stored?.first_touch_at || now,
    landing_page: window.location.pathname,
    current_url: window.location.href,
    referrer,
    utm_source: getParam(params, "utm_source") || stored?.utm_source || null,
    utm_medium: getParam(params, "utm_medium") || stored?.utm_medium || null,
    utm_campaign: getParam(params, "utm_campaign") || stored?.utm_campaign || null,
    utm_content: getParam(params, "utm_content") || stored?.utm_content || null,
    utm_term: getParam(params, "utm_term") || stored?.utm_term || null,
    gclid: getParam(params, "gclid") || stored?.gclid || null,
    fbclid: getParam(params, "fbclid") || stored?.fbclid || null,
    last_touch_at: now,
  };

  safeStorageSet("localStorage", ATTRIBUTION_KEY, JSON.stringify(attribution));
  return attribution;
};

export const getFunnelAttribution = (): FunnelAttribution | null => {
  return captureFunnelAttribution() || readStoredAttribution();
};

export const getAnalyticsAttributionParams = () => {
  const attribution = getFunnelAttribution();
  if (!attribution) return {};

  return {
    attribution_source: attribution.source,
    attribution_session_id: attribution.session_id,
    attribution_landing_page: attribution.first_landing_page,
    attribution_current_page: attribution.landing_page,
    utm_source: attribution.utm_source || undefined,
    utm_medium: attribution.utm_medium || undefined,
    utm_campaign: attribution.utm_campaign || undefined,
  };
};
