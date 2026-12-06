import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

const clone = (value) => JSON.parse(JSON.stringify(value));
const fictional = {
  question_id: "fictional_question",
  response: "fictional_answer",
  result_category: "fictional_category",
  safety_flag: true,
  urgency_level: "fictional_urgency",
  family_ready_intervention: "fictional_readiness",
  dsm_yes_count: 3,
  target_href: "https://example.invalid/fictional",
};
const counters = [
  "self_assessment_section_complete",
  "self_assessment_lead_captured",
  "self_assessment_results_viewed",
  "self_assessment_cta",
  "assessment_submitted",
];
const retired = ["self_assessment_safety_interstitial", "self_assessment_safety_continue"];
const counterPath = (event) => event === "assessment_submitted" ? "/assessment" : "/self-assessment";

function source(path) {
  return readFileSync(new URL(path, import.meta.url), "utf8").replace(/^import .*;\s*$/gm, "");
}

function loadClient() {
  const google = [], funnel = [];
  const js = stripTypeScriptTypes(source("../src/lib/analytics.ts")
    .replaceAll("import.meta.env", "mockEnv")
    .replace(/^export /gm, ""));
  const trackEvent = runInNewContext(js + "\ntrackEvent", {
    mockEnv: {},
    window: { gtag: (...args) => google.push(clone(args)), location: { pathname: "/untrusted" } },
    document: { title: "fictional title", referrer: "https://example.invalid/fictional" },
    getAnalyticsAttributionParams: () => ({ attribution_session_id: "fictional_session" }),
    supabase: { functions: { invoke: async (name, { body }) => funnel.push([name, clone(body)]) } },
  });
  return { trackEvent, google, funnel };
}

function loadEdge() {
  const rows = [];
  let handler;
  runInNewContext(stripTypeScriptTypes(source("../supabase/functions/track-freedom-event/index.ts")), {
    serve: (fn) => { handler = fn; },
    Deno: { env: { get: () => "mock" } },
    createClient: () => ({ from: () => ({ insert: async (row) => { rows.push(clone(row)); return {}; } }) }),
    checkRateLimit: async () => true,
    getClientIp: () => "test",
    Response, TextEncoder,
  });
  const post = (event_name, metadata = fictional) => handler({
    method: "POST",
    json: async () => ({
      event_name, metadata,
      page_path: "/fictional",
      page_title: "fictional title",
      referrer: "https://example.invalid/fictional",
      source: "fictional_source",
      target_href: "https://example.invalid/fictional",
    }),
  });
  return { post, rows };
}

test("browser tracker sends quiz counters without answers or custom attribution", () => {
  const { trackEvent, google, funnel } = loadClient();
  for (const event of counters) trackEvent(event, fictional);
  assert.deepEqual(google, counters.map((event) => ["event", event, {}]));
  assert.deepEqual(funnel, counters.map((event_name) => ["track-freedom-event", {
    event_name, page_path: counterPath(event_name),
    page_title: null, referrer: null, target_href: null, metadata: {},
  }]));
});

test("browser tracker drops safety signals and preserves ordinary contact tracking", () => {
  const { trackEvent, google, funnel } = loadClient();
  for (const event of retired) trackEvent(event, fictional);
  assert.deepEqual(google, []);
  assert.deepEqual(funnel, []);
  trackEvent("contact_message_sent", { location: "contact_form" });
  const expected = { attribution_session_id: "fictional_session", location: "contact_form" };
  assert.deepEqual(google, [["event", "contact_message_sent", expected]]);
  assert.deepEqual(funnel[0][1].metadata, expected);
});

test("funnel endpoint stores only generic counters even from an older quiz client", async () => {
  const { post, rows } = loadEdge();
  for (const event of counters) assert.equal((await post(event)).status, 200);
  assert.deepEqual(rows, counters.map((event_name) => ({
    event_name, page_path: counterPath(event_name),
    page_title: null, referrer: null, source: null, target_href: null, metadata: {},
  })));
});

test("funnel endpoint drops retired safety events without changing ordinary tracking", async () => {
  const { post, rows } = loadEdge();
  for (const event of retired) assert.equal((await post(event)).status, 200);
  assert.deepEqual(rows, []);
  assert.equal((await post("not_an_event")).status, 400);
  assert.equal((await post("contact_message_sent", { location: "contact_form" })).status, 200);
  assert.deepEqual(rows[0].metadata, { location: "contact_form" });
  assert.equal(rows[0].source, "fictional_source");
});
