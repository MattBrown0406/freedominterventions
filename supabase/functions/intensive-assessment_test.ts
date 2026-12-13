// The pre-session family assessment for Family Readiness Intensive clients: the link is
// emailed when they purchase, and their submitted assessment is handled as session prep,
// not as a new sales lead. Everything external is simulated: the database is an in-memory
// fake and every outbound request (Zoom, email, hub) is intercepted.
import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  INTENSIVE_ASSESSMENT_FLAG,
  INTENSIVE_ASSESSMENT_URL,
  intensiveAssessmentEmailBlock,
} from "./_shared/intensiveAssessment.ts";

Deno.env.set("SUPABASE_URL", "https://test.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
Deno.env.set("RESEND_API_KEY", "test-resend");
Deno.env.set("SENDGRID_API_KEY", "test-sendgrid");
Deno.env.set("ZOOM_ACCOUNT_ID", "test-zoom-account");
Deno.env.set("ZOOM_CLIENT_ID", "test-zoom-client");
Deno.env.set("ZOOM_CLIENT_SECRET", "test-zoom-secret");
const { handler: bookingConfirmation } = await import("./send-booking-confirmation/index.ts");
const { handler: contractNotification } = await import("./send-contract-notification/index.ts");
const { handler: submitAssessment } = await import("./submit-assessment/index.ts");

type Row = Record<string, any>;

function fakeBackend(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    booking_maintenance_control: [{ id: true, enabled: false }],
    bookings: [],
    contracts: [],
    assessments: [],
    crm_contacts: [],
    freedom_followup_queue: [],
    spine_outbox: [],
    ...seed,
  };
  const invoked: string[] = [];
  const query = (table: string) => {
    const rows = () => (tables[table] ??= []);
    let mode: "select" | "insert" | "update" = "select";
    let payload: any = null;
    const filters: Array<(row: Row) => boolean> = [];
    const run = () => {
      const matched = () => rows().filter((row) => filters.every((f) => f(row)));
      if (mode === "insert") {
        const inserted = (Array.isArray(payload) ? payload : [payload]).map((row: Row) => ({
          id: row.id ?? crypto.randomUUID(),
          created_at: new Date().toISOString(),
          ...row,
        }));
        rows().push(...inserted);
        return inserted;
      }
      if (mode === "update") {
        const hit = matched();
        hit.forEach((row) => Object.assign(row, payload));
        return hit;
      }
      return matched();
    };
    const q: any = {
      select: () => q,
      insert: (value: any) => ((mode = "insert"), (payload = value), q),
      update: (value: any) => ((mode = "update"), (payload = value), q),
      eq: (key: string, value: any) => (filters.push((row) => row[key] === value), q),
      neq: (key: string, value: any) => (filters.push((row) => row[key] !== value), q),
      in: (key: string, values: any[]) => (filters.push((row) => values.includes(row[key])), q),
      is: (key: string, value: any) => (filters.push((row) => (row[key] ?? null) === value), q),
      gte: (key: string, value: any) => (filters.push((row) => row[key] >= value), q),
      or: () => q,
      lt: () => q,
      order: () => q,
      limit: () => q,
      abortSignal: () => q,
      maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
      single: () => {
        const first = run()[0];
        return Promise.resolve(first ? { data: first, error: null } : { data: null, error: { message: "no rows" } });
      },
      then: (resolve: (value: any) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
    };
    return q;
  };
  const client: any = {
    from: (table: string) => query(table),
    rpc: () => Promise.resolve({ data: true, error: null }),
    storage: {
      from: () => ({
        download: () => Promise.resolve({ data: null, error: { message: "no file" } }),
        createSignedUrl: () => Promise.resolve({ data: null, error: null }),
      }),
    },
    functions: {
      invoke: (name: string) => {
        invoked.push(name);
        return Promise.resolve({ data: {}, error: null });
      },
    },
  };
  return { tables, invoked, factory: (() => client) as any };
}

type SentEmail = { to: string; subject: string; html: string };

// Simulated Zoom, Resend and SendGrid. Every email that would have been sent is recorded.
function fakeOutside() {
  const emails: SentEmail[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url;
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
    if (url.includes("zoom.us/oauth/token")) return json({ access_token: "zoom-token" });
    if (url.includes("api.zoom.us/v2/users/me/meetings")) return json({ id: 987654321, join_url: "https://zoom.test/j/987654321" }, 201);
    if (url.includes("api.resend.com/emails")) {
      const body = JSON.parse(init.body);
      emails.push({ to: body.to[0], subject: body.subject, html: body.html });
      return json({ id: `email-${emails.length}` });
    }
    if (url.includes("api.sendgrid.com/v3/mail/send")) {
      const body = JSON.parse(init.body);
      emails.push({ to: body.personalizations[0].to[0].email, subject: body.subject, html: body.content[0].value });
      return new Response(null, { status: 202 });
    }
    return json({});
  }) as typeof fetch;
  return { emails, restore: () => (globalThis.fetch = original) };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://test.invalid/functions/v1/x", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", ...headers },
    body: JSON.stringify(body),
  });
}
const SERVICE = { authorization: "Bearer test-service" };
const CLIENT_EMAIL = "jane@example.com";
const LINK_IN_HTML = INTENSIVE_ASSESSMENT_URL.replace(/&/g, "&amp;");

function booking(type: string): Row {
  return {
    id: crypto.randomUUID(),
    customer_name: "Jane Doe",
    customer_email: CLIENT_EMAIL,
    booking_type: type,
    booking_date: "2027-01-12",
    booking_time: "10:00:00",
    duration_minutes: 90,
    status: "confirmed",
    notes: null,
    client_notes: null,
  };
}

function contract(type: string, status: string, daysAgo = 1): Row {
  return {
    id: crypto.randomUUID(),
    created_at: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString(),
    contract_type: type,
    status,
    client_name: "Jane Doe",
    client_email: CLIENT_EMAIL,
    client_phone: null,
    signer_name: "Jane Q. Doe",
    signed_at: "2026-12-12T18:00:00Z",
    amount_cents: type === "intervention" ? 750000 : 250000,
    discount_code: null,
    discount_cents: 0,
    payment_id: "pay-1",
    contract_pdf_path: null,
    contract_pdf_url: null,
  };
}

const ANSWERS = {
  contact_name: "Jane Doe",
  contact_email: "Jane@Example.com",
  contact_phone: "(555) 555-0100",
  loved_one_name: "Sam Doe",
  treatment_goals: "Wants from the session: A plan we can all follow\nTop questions: Do we need an intervention?",
  boundaries_assessment: "Family currently provides: Housing, Phone plan\nWilling to change or stop: Paying his rent",
  family_communication_patterns: "Reacts to the subject with: Anger, Leaves or shuts down\nListens to: His grandfather",
  treatment_preferences: "Open to: Residential (30 to 90 days)",
  geographic_preferences: "Where treatment could happen: Out of state is fine",
  financial_details: "Who would pay for treatment, and how: Parents, savings",
  additional_information: "Completed for: Family Readiness Intensive session\nJoining the session: Both parents",
};

Deno.test("link: goes to the intensive version of the assessment and carries nobody's details", () => {
  const url = new URL(INTENSIVE_ASSESSMENT_URL);
  assertEquals(url.origin + url.pathname, "https://freedominterventions.com/assessment");
  assertEquals(url.searchParams.get("for"), "intensive");
  assertEquals([...url.searchParams.keys()].sort(), ["for", "utm_campaign", "utm_medium", "utm_source"]);
  const block = intensiveAssessmentEmailBlock();
  assertStringIncludes(block, `href="${LINK_IN_HTML}"`);
  assertStringIncludes(block, "at least 24 hours before your session");
  assertStringIncludes(block, "https://freedominterventions.com/assessment?for=intensive</span>");
});

Deno.test("purchase: the intensive's Zoom confirmation carries the assessment link", async () => {
  const outside = fakeOutside();
  try {
    const row = booking("readiness-intensive");
    const backend = fakeBackend({ bookings: [row] });
    const response = await bookingConfirmation(post({ bookingId: row.id }, SERVICE), backend.factory);
    assertEquals(response.status, 200);
    const toClient = outside.emails.find((email) => email.to === CLIENT_EMAIL);
    assert(toClient, "the client should receive a confirmation");
    assertStringIncludes(toClient.subject, "Family Readiness Intensive is Confirmed");
    assertStringIncludes(toClient.html, `href="${LINK_IN_HTML}"`);
    assertStringIncludes(toClient.html, "Complete Your Family Assessment");
    assertStringIncludes(toClient.html, "https://zoom.test/j/987654321");
    // The owner's copy of the booking does not need the client's to-do.
    const others = outside.emails.filter((email) => email.to !== CLIENT_EMAIL);
    assert(others.length > 0 && others.every((email) => !email.html.includes("/assessment?for=intensive")));
  } finally {
    outside.restore();
  }
});

Deno.test("purchase: other session types are not sent the intensive assessment", async () => {
  for (const type of ["consultation", "crisis-coaching", "aftercare-planning"]) {
    const outside = fakeOutside();
    try {
      const row = booking(type);
      const backend = fakeBackend({ bookings: [row] });
      const response = await bookingConfirmation(post({ bookingId: row.id }, SERVICE), backend.factory);
      assertEquals(response.status, 200);
      assert(outside.emails.length > 0);
      assert(outside.emails.every((email) => !email.html.includes("/assessment?for=intensive")), type);
    } finally {
      outside.restore();
    }
  }
});

Deno.test("purchase: the paid receipt for an intensive carries the link; an intervention receipt does not", async () => {
  for (const [type, expected] of [["readiness-intensive", true], ["intervention", false]] as const) {
    const outside = fakeOutside();
    try {
      const row = contract(type, "paid");
      const backend = fakeBackend({ contracts: [row] });
      const response = await contractNotification(post({ contractId: row.id, event: "paid" }, SERVICE), backend.factory);
      assertEquals(response.status, 200);
      const receipt = outside.emails.find((email) => email.to === CLIENT_EMAIL);
      assert(receipt, "the client should receive a receipt");
      assertEquals(receipt.html.includes(`href="${LINK_IN_HTML}"`), expected, type);
    } finally {
      outside.restore();
    }
  }
});

Deno.test("purchase: signing alone (before payment) does not send the assessment link", async () => {
  const outside = fakeOutside();
  try {
    const row = contract("readiness-intensive", "signed");
    const backend = fakeBackend({ contracts: [row] });
    const response = await contractNotification(post({ contractId: row.id, event: "signed" }, SERVICE), backend.factory);
    assertEquals(response.status, 200);
    assert(outside.emails.every((email) => email.to !== CLIENT_EMAIL));
  } finally {
    outside.restore();
  }
});

Deno.test("assessment: a general enquiry is still handled as a lead, with the consultation follow-ups", async () => {
  const outside = fakeOutside();
  try {
    const backend = fakeBackend();
    const response = await submitAssessment(post(ANSWERS), backend.factory);
    assertEquals(response.status, 200);
    assertEquals(backend.tables.assessments.length, 1);
    assertEquals(backend.tables.freedom_followup_queue.length, 3);
    const toClient = outside.emails.find((email) => email.to === CLIENT_EMAIL);
    assert(toClient);
    assertStringIncludes(toClient.html, "Book a free consultation");
    const toOwner = outside.emails.find((email) => email.to !== CLIENT_EMAIL);
    assert(toOwner);
    assertStringIncludes(toOwner.subject, "New Assessment: Sam Doe");
  } finally {
    outside.restore();
  }
});

Deno.test("assessment: an intensive client is told it is session prep and gets no sales follow-ups", async () => {
  const outside = fakeOutside();
  try {
    const backend = fakeBackend();
    const response = await submitAssessment(post({ ...ANSWERS, intake_for: INTENSIVE_ASSESSMENT_FLAG }), backend.factory);
    assertEquals(response.status, 200);

    // Saved with the answers on the existing columns; the flag itself is not a column.
    const saved = backend.tables.assessments[0];
    assertEquals(saved.contact_email, CLIENT_EMAIL);
    assertEquals(saved.boundaries_assessment, ANSWERS.boundaries_assessment);
    assertEquals(saved.treatment_goals, ANSWERS.treatment_goals);
    assert(!("intake_for" in saved));

    assertEquals(backend.tables.freedom_followup_queue.length, 0);
    assertEquals(backend.tables.crm_contacts.length, 1);
    assertStringIncludes(backend.tables.crm_contacts[0].next_action, "Family Readiness Intensive");

    const toClient = outside.emails.find((email) => email.to === CLIENT_EMAIL);
    assert(toClient);
    assertStringIncludes(toClient.html, "before your Family Readiness Intensive session");
    assert(!toClient.html.includes("free consultation"));

    const toOwner = outside.emails.find((email) => email.to !== CLIENT_EMAIL);
    assert(toOwner);
    assertStringIncludes(toOwner.subject, "Intensive prep assessment: Sam Doe");
    // The new answers reach the owner, one per line.
    assertStringIncludes(toOwner.html, "Family currently provides: Housing, Phone plan<br>Willing to change or stop: Paying his rent");
    assertStringIncludes(toOwner.html, "Wants from the session: A plan we can all follow<br>Top questions: Do we need an intervention?");
    assertStringIncludes(toOwner.html, "Reacts to the subject with: Anger, Leaves or shuts down<br>Listens to: His grandfather");
    assertStringIncludes(toOwner.html, "Who would pay for treatment, and how: Parents, savings");
    assertStringIncludes(toOwner.html, "Completed for: Family Readiness Intensive session<br>Joining the session: Both parents");
  } finally {
    outside.restore();
  }
});

Deno.test("assessment: a paid intensive on file is recognized without the link; a signed-but-unpaid one is not", async () => {
  for (const [status, intensive] of [["paid", true], ["signed", false]] as const) {
    const outside = fakeOutside();
    try {
      const backend = fakeBackend({ contracts: [contract("readiness-intensive", status)] });
      const response = await submitAssessment(post(ANSWERS), backend.factory);
      assertEquals(response.status, 200);
      assertEquals(backend.tables.freedom_followup_queue.length, intensive ? 0 : 3, status);
      const toClient = outside.emails.find((email) => email.to === CLIENT_EMAIL);
      assert(toClient);
      assertEquals(toClient.html.includes("free consultation"), !intensive, status);
    } finally {
      outside.restore();
    }
  }
});

Deno.test("assessment: an intensive paid for long ago does not turn a new enquiry into session prep", async () => {
  const outside = fakeOutside();
  try {
    const backend = fakeBackend({ contracts: [contract("readiness-intensive", "paid", 200)] });
    const response = await submitAssessment(post(ANSWERS), backend.factory);
    assertEquals(response.status, 200);
    assertEquals(backend.tables.freedom_followup_queue.length, 3);
    const toOwner = outside.emails.find((email) => email.to !== CLIENT_EMAIL);
    assert(toOwner);
    assertStringIncludes(toOwner.subject, "New Assessment: Sam Doe");
  } finally {
    outside.restore();
  }
});

Deno.test("assessment: a family that already has a session booked is not invited to book a consultation", async () => {
  const outside = fakeOutside();
  try {
    const upcoming = { ...booking("consultation"), booking_date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) };
    const backend = fakeBackend({ bookings: [upcoming] });
    const response = await submitAssessment(post(ANSWERS), backend.factory);
    assertEquals(response.status, 200);
    assertEquals(backend.tables.freedom_followup_queue.length, 0);
    const toClient = outside.emails.find((email) => email.to === CLIENT_EMAIL);
    assert(toClient);
    assert(!toClient.html.includes("free consultation"));
    assertStringIncludes(toClient.html, "when we next talk");
    assertEquals(backend.tables.crm_contacts.length <= 1, true);
  } finally {
    outside.restore();
  }
});

Deno.test("assessment: a cancelled or unpaid booking does not count as already being a client", async () => {
  for (const status of ["pending", "cancelled"]) {
    const outside = fakeOutside();
    try {
      const row = { ...booking("crisis-coaching"), status, booking_date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) };
      const backend = fakeBackend({ bookings: [row] });
      const response = await submitAssessment(post(ANSWERS), backend.factory);
      assertEquals(response.status, 200);
      assertEquals(backend.tables.freedom_followup_queue.length, 3, status);
    } finally {
      outside.restore();
    }
  }
});

Deno.test("assessment: answers in an unexpected shape are not stored where the admin screen expects lists", async () => {
  const outside = fakeOutside();
  try {
    const backend = fakeBackend();
    const response = await submitAssessment(
      post({ ...ANSWERS, contact_email: "  Jane@Example.com ", substances_used: "x", treatment_history: { a: 1 }, dsm_behaviors: "yes", relapse_triggers: ["Stress"], homicidal_ideation: "yes" }),
      backend.factory,
    );
    assertEquals(response.status, 200);
    const saved = backend.tables.assessments[0];
    assertEquals(saved.contact_email, CLIENT_EMAIL);
    assertEquals(saved.substances_used, null);
    assertEquals(saved.treatment_history, null);
    assertEquals(saved.dsm_behaviors, {});
    assertEquals(saved.relapse_triggers, ["Stress"]);
    // Thoughts of harming others are flagged to the owner as high priority.
    const toOwner = outside.emails.find((email) => email.to !== CLIENT_EMAIL);
    assert(toOwner);
    assertStringIncludes(toOwner.subject, "URGENT");
    assertStringIncludes(toOwner.html, "Thoughts of harming others reported");
    assertStringIncludes(toOwner.html, "Pacific</p>");
  } finally {
    outside.restore();
  }
});

Deno.test("assessment: answers typed by the family cannot inject markup into the owner's email", async () => {
  const outside = fakeOutside();
  try {
    const backend = fakeBackend();
    const response = await submitAssessment(
      post({ ...ANSWERS, boundaries_assessment: "Boundaries tried: <script>alert(1)</script>\nWorries: <b>none</b>" }),
      backend.factory,
    );
    assertEquals(response.status, 200);
    const toOwner = outside.emails.find((email) => email.to !== CLIENT_EMAIL);
    assert(toOwner);
    assert(!toOwner.html.includes("<script>alert(1)</script>"));
    assertStringIncludes(toOwner.html, "&lt;script&gt;alert(1)&lt;/script&gt;<br>Worries: &lt;b&gt;none&lt;/b&gt;");
  } finally {
    outside.restore();
  }
});
