// The follow-up email sender: who still gets a queued email, and what happens when a send
// fails. Everything external is simulated: the database is an in-memory fake and the email
// provider is intercepted.
import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.190.0/testing/asserts.ts";

Deno.env.set("SUPABASE_URL", "https://test.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
Deno.env.set("RESEND_API_KEY", "test-resend");
const { handler } = await import("./process-freedom-followups/index.ts");

type Row = Record<string, any>;
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const dateIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const LEAD = "lead@example.com";

function fakeBackend(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    freedom_followup_queue: [],
    crm_contacts: [],
    bookings: [],
    contracts: [],
    assessments: [],
    ...seed,
  };
  const query = (table: string) => {
    const rows = () => (tables[table] ??= []);
    let payload: any = null;
    const filters: Array<(row: Row) => boolean> = [];
    const run = () => {
      const hit = rows().filter((row) => filters.every((f) => f(row)));
      if (payload) hit.forEach((row) => Object.assign(row, payload));
      return hit.map((row) => ({ ...row }));
    };
    const q: any = {
      select: () => q,
      update: (value: any) => ((payload = value), q),
      eq: (key: string, value: any) => (filters.push((row) => row[key] === value), q),
      in: (key: string, values: any[]) => (filters.push((row) => values.includes(row[key])), q),
      gte: (key: string, value: any) => (filters.push((row) => row[key] >= value), q),
      lte: (key: string, value: any) => (filters.push((row) => row[key] <= value), q),
      not: (key: string, _op: string, _value: any) => (filters.push((row) => (row[key] ?? null) !== null), q),
      order: () => q,
      limit: () => q,
      maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
      then: (resolve: (value: any) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
    };
    return q;
  };
  return { tables, factory: (() => ({ from: (table: string) => query(table) })) as any };
}

function fakeEmail(failing = false) {
  const sent: Array<{ to: string; subject: string }> = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.includes("api.resend.com/emails")) {
      if (failing) return new Response(JSON.stringify({ message: "provider down" }), { status: 503 });
      const body = JSON.parse(init.body);
      sent.push({ to: body.to[0], subject: body.subject });
      return new Response(JSON.stringify({ id: `email-${sent.length}` }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  return { sent, restore: () => (globalThis.fetch = original) };
}

const run = (backend: ReturnType<typeof fakeBackend>, body: unknown = {}) =>
  handler(
    new Request("https://test.invalid/functions/v1/process-freedom-followups", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer test-service" },
      body: JSON.stringify(body),
    }),
    backend.factory,
  );

function followup(reason: string, extra: Row = {}): Row {
  return {
    id: crypto.randomUUID(),
    lead_type: reason.startsWith("pipeline_") ? "pipeline" : "assessment",
    lead_id: crypto.randomUUID(),
    contact_email: LEAD,
    contact_name: "Lee Lead",
    recipient_type: "lead",
    followup_reason: reason,
    priority: "normal",
    status: "pending",
    due_at: ago(0.01),
    created_at: ago(2),
    subject: `Subject for ${reason}`,
    body_html: "<p>Hello</p>",
    error_message: null,
    sent_at: null,
    replied_at: null,
    ...extra,
  };
}

Deno.test("follow-ups: only service or admin callers can run the sender", async () => {
  const backend = fakeBackend({ freedom_followup_queue: [followup("assessment_next_step")] });
  const email = fakeEmail();
  try {
    const response = await handler(new Request("https://test.invalid/x", { method: "POST", body: "{}" }), backend.factory);
    assertEquals(response.status, 401);
    assertEquals(email.sent.length, 0);
  } finally {
    email.restore();
  }
});

Deno.test("follow-ups: a due email to a lead who has not booked is sent once", async () => {
  const backend = fakeBackend({ freedom_followup_queue: [followup("assessment_next_step"), followup("assessment_escalation", { due_at: new Date(Date.now() + DAY).toISOString() })] });
  const email = fakeEmail();
  try {
    assertEquals((await (await run(backend)).json()).sent, 1);
    assertEquals((await (await run(backend)).json()).sent, 0);
    assertEquals(email.sent.map((e) => e.to), [LEAD]);
    assertEquals(backend.tables.freedom_followup_queue.map((r) => r.status), ["done", "pending"]);
  } finally {
    email.restore();
  }
});

Deno.test("follow-ups: invitations to book are not sent to someone already working with Matt", async () => {
  const cases: Array<[string, Record<string, Row[]>]> = [
    ["session booked before the enquiry, still ahead", { bookings: [{ customer_email: LEAD, status: "confirmed", booking_date: dateIn(3), created_at: ago(5) }] }],
    ["session held last week", { bookings: [{ customer_email: LEAD, status: "confirmed", booking_date: dateIn(-7), created_at: ago(20) }] }],
    ["agreement paid last month", { contracts: [{ client_email: LEAD, status: "paid", created_at: ago(30) }] }],
    ["booked after the enquiry", { bookings: [{ customer_email: LEAD, status: "confirmed", booking_date: dateIn(-45), created_at: ago(1) }] }],
  ];
  for (const [label, seed] of cases) {
    for (const reason of ["assessment_next_step", "contact_message_second_touch", "lead_magnet_consult", "self_assessment_next_step"]) {
      const backend = fakeBackend({ freedom_followup_queue: [followup(reason)], ...seed });
      const email = fakeEmail();
      try {
        const result = await (await run(backend)).json();
        assertEquals(result.skipped, 1, `${label} / ${reason}`);
        assertEquals(email.sent.length, 0, `${label} / ${reason}`);
        assertEquals(backend.tables.freedom_followup_queue[0].status, "skipped");
      } finally {
        email.restore();
      }
    }
  }
});

Deno.test("follow-ups: an abandoned or cancelled checkout does not stop the sequence", async () => {
  const seeds: Array<Record<string, Row[]>> = [
    { bookings: [{ customer_email: LEAD, status: "pending", booking_date: dateIn(3), created_at: ago(1) }] },
    { bookings: [{ customer_email: LEAD, status: "cancelled", booking_date: dateIn(3), created_at: ago(1) }] },
    { contracts: [{ client_email: LEAD, status: "cancelled", created_at: ago(1) }] },
    { bookings: [{ customer_email: "someone-else@example.com", status: "confirmed", booking_date: dateIn(3), created_at: ago(1) }] },
  ];
  for (const seed of seeds) {
    const backend = fakeBackend({ freedom_followup_queue: [followup("assessment_next_step")], ...seed });
    const email = fakeEmail();
    try {
      assertEquals((await (await run(backend)).json()).sent, 1, JSON.stringify(seed));
    } finally {
      email.restore();
    }
  }
});

Deno.test("follow-ups: emails the site promised are sent even after the person books", async () => {
  for (const reason of ["self_assessment_results", "lead_magnet_checklist_confirmation", "contact_message_confirmation", "assessment_confirmation"]) {
    const backend = fakeBackend({
      freedom_followup_queue: [followup(reason)],
      bookings: [{ customer_email: LEAD, status: "confirmed", booking_date: dateIn(3), created_at: ago(1) }],
    });
    const email = fakeEmail();
    try {
      assertEquals((await (await run(backend)).json()).sent, 1, reason);
    } finally {
      email.restore();
    }
  }
});

Deno.test("follow-ups: owner reminders about a paying client are not suppressed by that client's earlier payment", async () => {
  const backend = fakeBackend({
    freedom_followup_queue: [followup("pipeline_paid_owner_onboarding", { recipient_type: "owner" })],
    contracts: [{ client_email: LEAD, status: "paid", created_at: ago(10) }],
  });
  const email = fakeEmail();
  try {
    assertEquals((await (await run(backend)).json()).sent, 1);
    assert(email.sent[0].to !== LEAD);
  } finally {
    email.restore();
  }
});

Deno.test("follow-ups: unsubscribed contacts and people who replied to any recent follow-up are skipped", async () => {
  const unsubscribed = fakeBackend({
    freedom_followup_queue: [followup("assessment_next_step")],
    crm_contacts: [{ email: LEAD, unsubscribed: true, unsubscribe_token: "t" }],
  });
  const repliedElsewhere = fakeBackend({
    freedom_followup_queue: [
      followup("assessment_next_step"),
      followup("contact_message_second_touch", { lead_type: "contact_message", status: "done", sent_at: ago(3), replied_at: ago(2) }),
    ],
  });
  const repliedLongAgo = fakeBackend({
    freedom_followup_queue: [
      followup("assessment_next_step"),
      followup("contact_message_second_touch", { lead_type: "contact_message", status: "done", sent_at: ago(90), replied_at: ago(80) }),
    ],
  });
  const email = fakeEmail();
  try {
    assertEquals((await (await run(unsubscribed)).json()).skipped, 1);
    assertEquals((await (await run(repliedElsewhere)).json()).skipped, 1);
    assertEquals((await (await run(repliedLongAgo)).json()).sent, 1);
  } finally {
    email.restore();
  }
});

Deno.test("follow-ups: a failed send is retried later, then marked failed, and can be retried by hand", async () => {
  const backend = fakeBackend({ freedom_followup_queue: [followup("assessment_next_step")] });
  const row = backend.tables.freedom_followup_queue[0];
  let email = fakeEmail(true);
  try {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const result = await (await run(backend)).json();
      assertEquals(result.failed, 1, `attempt ${attempt}`);
      assertEquals(row.status, "pending");
      assertStringIncludes(row.error_message, `Retry ${attempt} of 3`);
      assert(new Date(row.due_at).getTime() > Date.now(), "the retry is scheduled for later");
      // Nothing is re-sent before the retry time.
      assertEquals((await (await run(backend)).json()).processed, 0);
      row.due_at = ago(0.01);
    }
    await run(backend);
    assertEquals(row.status, "failed");
    assertEquals(row.sent_at, null);
    // The hourly run leaves a failed row alone.
    assertEquals((await (await run(backend)).json()).processed, 0);
  } finally {
    email.restore();
  }
  email = fakeEmail();
  try {
    const result = await (await run(backend, { manual: true, followupId: row.id })).json();
    assertEquals(result.sent, 1);
    assertEquals(row.status, "done");
    assertEquals(email.sent.length, 1);
    // A second click does not send it again.
    assertEquals((await (await run(backend, { manual: true, followupId: row.id })).json()).sent, 0);
  } finally {
    email.restore();
  }
});
