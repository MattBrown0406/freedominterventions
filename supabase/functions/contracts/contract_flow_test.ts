// End-to-end tests for the private-agreement flow: quote a price with a personal code, sign,
// pay through Square, and get marked paid. Everything external is simulated: the database is
// an in-memory fake and every outbound request (Square, email, alerts) is intercepted, so no
// real contract, charge or email is ever created.
import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  buildInterventionAgreementText,
  buildInterventionContractBody,
  formatUsdFromCents,
  interventionFeeClause,
  INTERVENTION_CONTRACT_VERSION,
  LEGACY_INTERVENTION_CONTRACT_TEXT,
  LEGACY_INTERVENTION_CONTRACT_VERSION,
  verifyInterventionAgreementText,
} from "../_shared/interventionAgreement.ts";
import {
  buildReadinessIntensiveAgreementText,
  formatSessionLabel,
  LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT,
  LEGACY_READINESS_INTENSIVE_AGREEMENT_VERSION,
  READINESS_INTENSIVE_AGREEMENT_VERSION,
  READINESS_INTENSIVE_FEE_CENTS,
} from "../_shared/readinessIntensiveAgreement.ts";

// The functions read their settings when they load, so set them first and import after.
Deno.env.set("SUPABASE_URL", "https://test.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
Deno.env.set("SQUARE_ACCESS_TOKEN", "test-square-token");
Deno.env.set("SQUARE_LOCATION_ID", "test-location");
Deno.env.set("SQUARE_WEBHOOK_SIGNATURE_KEY", "test-signature");
Deno.env.set("SQUARE_WEBHOOK_NOTIFICATION_URL", "https://test.invalid/hook");
const { handler: contracts } = await import("./index.ts");
const { handler: webhook } = await import("../square-webhook/index.ts");

type Row = Record<string, any>;

// A small in-memory stand-in for the Supabase client: enough of the query builder, storage
// and functions.invoke for the contracts and square-webhook functions.
function fakeBackend() {
  const tables: Record<string, Row[]> = {
    booking_maintenance_control: [{ id: true, enabled: false }],
    contracts: [],
    discount_codes: [],
    crm_contacts: [],
    spine_outbox: [],
    bookings: [],
    abandoned_carts: [],
  };
  const files = new Map<string, Uint8Array>();
  const invoked: Array<{ name: string; body: any }> = [];

  const query = (table: string) => {
    const rows = () => (tables[table] ??= []);
    let mode: "select" | "insert" | "update" | "delete" = "select";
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
      if (mode === "delete") {
        const hit = matched();
        tables[table] = rows().filter((row) => !hit.includes(row));
        return hit;
      }
      return matched();
    };
    const q: any = {
      select: () => q,
      insert: (value: any) => ((mode = "insert"), (payload = value), q),
      update: (value: any) => ((mode = "update"), (payload = value), q),
      delete: () => ((mode = "delete"), q),
      eq: (key: string, value: any) => (filters.push((row) => row[key] === value), q),
      neq: (key: string, value: any) => (filters.push((row) => row[key] !== value), q),
      in: (key: string, values: any[]) => (filters.push((row) => values.includes(row[key])), q),
      is: (key: string, value: any) => (filters.push((row) => (row[key] ?? null) === value), q),
      contains: (key: string, value: Row) => (
        filters.push((row) => Object.entries(value).every(([k, v]) => row[key]?.[k] === v)), q
      ),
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
        upload: (path: string, bytes: Uint8Array) => {
          files.set(path, bytes);
          return Promise.resolve({ error: null });
        },
        remove: (paths: string[]) => {
          paths.forEach((path) => files.delete(path));
          return Promise.resolve({ error: null });
        },
        createSignedUrl: (path: string) => Promise.resolve({ data: { signedUrl: `https://test.invalid/${path}` }, error: null }),
      }),
    },
    functions: {
      invoke: async (name: string, options: { body: any }) => {
        invoked.push({ name, body: options.body });
        // The webhook hands paid contracts to the contracts function, as in production.
        if (name === "contracts") {
          const response = await contracts(call(options.body, { authorization: "Bearer test-service" }), factory);
          return response.ok ? { data: await response.json(), error: null } : { data: null, error: { message: "failed" } };
        }
        // The session-slot check for the Readiness Intensive: the slot is free.
        if (name === "square-booking" && options.body?.action === "check-slot") return { data: { available: true }, error: null };
        return { data: {}, error: null };
      },
    },
  };
  const factory = (() => client) as any;
  return { tables, files, invoked, factory };
}

function call(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://test.invalid/functions/v1/contracts", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://freedominterventions.com",
      "x-forwarded-for": "203.0.113.7",
      "user-agent": "TestBrowser/1.0",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

// Simulated Square: remembers every payment link it is asked for, and reports the order as
// paid or unpaid on demand.
function fakeSquare() {
  const links: Array<{ amount: number; redirect: string; orderId: string }> = [];
  const paidOrders = new Map<string, number>();
  const unexpected: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url;
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
    if (url.endsWith("/online-checkout/payment-links")) {
      const body = JSON.parse(init.body);
      const orderId = `order-${links.length + 1}`;
      links.push({ amount: body.quick_pay.price_money.amount, redirect: body.checkout_options.redirect_url, orderId });
      return json({ payment_link: { id: `link-${links.length}`, order_id: orderId, url: `https://square.test/pay/${orderId}` } });
    }
    const order = url.match(/\/orders\/(.+)$/);
    if (order) {
      const paid = paidOrders.get(order[1]);
      const link = links.find((l) => l.orderId === order[1]);
      return json({
        order: {
          id: order[1],
          state: paid === undefined ? "OPEN" : "COMPLETED",
          total_money: { amount: paid ?? link?.amount ?? 0 },
          tenders: paid === undefined ? [] : [{ payment_id: `pay-${order[1]}` }],
        },
      });
    }
    unexpected.push(url);
    return json({});
  }) as typeof fetch;
  return { links, paidOrders, unexpected, restore: () => (globalThis.fetch = original) };
}

const CLIENT = {
  clientName: "Jane Doe",
  clientEmail: "jane@example.com",
  clientPhone: "(555) 555-0100",
  signerName: "Jane Q. Doe",
};

function agreementFor(
  amounts: { base: number; discount: number; final: number; code: string | null },
  overrides: Row = {},
  version: string = INTERVENTION_CONTRACT_VERSION,
) {
  return buildInterventionAgreementText({
    ...CLIENT,
    lovedOneName: "John Doe",
    relationship: "Mother",
    lovedOneDateOfBirth: "",
    referralSource: "",
    baseAmountCents: amounts.base,
    discountCode: amounts.code,
    discountCents: amounts.discount,
    finalAmountCents: amounts.final,
    notes: "",
    ...overrides,
  }, version);
}

const QUOTE_5000 = { base: 500000, discount: 0, final: 500000, code: "FREEDOM-TEST-CODE" };

function signRequest(agreementText: string, extra: Row = {}) {
  return call({
    action: "create-contract",
    contractType: "intervention",
    ...CLIENT,
    agreementText,
    agreementVersion: INTERVENTION_CONTRACT_VERSION,
    discountCode: "FREEDOM-TEST-CODE",
    metadata: { lovedOneName: "John Doe" },
    ...extra,
  });
}

function seedCode(backend: ReturnType<typeof fakeBackend>, overrides: Row = {}) {
  const code = {
    id: "code-1",
    code: "FREEDOM-TEST-CODE",
    base_amount_cents: 500000,
    amount_cents: 0,
    issued_to_email: "jane@example.com",
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    used_at: null,
    used_by_email: null,
    used_by_contract_id: null,
    ...overrides,
  };
  backend.tables.discount_codes.push(code);
  return code;
}

async function quote(backend: ReturnType<typeof fakeBackend>, discountCode: string, clientEmail?: string) {
  const response = await contracts(call({ action: "validate-discount-code", discountCode, clientEmail }), backend.factory);
  return await response.json();
}

Deno.test("agreement text: formatting keeps whole-dollar amounts as before and never rounds cents", () => {
  assertEquals(formatUsdFromCents(950000), "$9,500");
  assertEquals(formatUsdFromCents(0), "$0");
  assertEquals(formatUsdFromCents(499950), "$4,999.50");
});

Deno.test("quote: a personal code shows that family's price before any email is typed", async () => {
  const backend = fakeBackend();
  seedCode(backend);
  const result = await quote(backend, "freedom-test-code");
  assertEquals(result.codeStatus, "valid");
  assertEquals(result.finalAmountCents, 500000);
  assertEquals(result.baseAmountCents, 500000);
});

Deno.test("quote: the wrong email is reported clearly instead of silently quoting $9,500", async () => {
  const backend = fakeBackend();
  seedCode(backend);
  const result = await quote(backend, "FREEDOM-TEST-CODE", "someone.else@example.com");
  assertEquals(result.codeStatus, "email_mismatch");
  assertEquals(result.discountCode, null);
  assertMatch(result.codeMessage, /different email address \(j\*\*\*@e\*\*\*\.com\)/);
});

Deno.test("quote: expired, unknown and standard codes each get their own status", async () => {
  const backend = fakeBackend();
  seedCode(backend, { expires_at: new Date(Date.now() - 1000).toISOString() });
  assertEquals((await quote(backend, "FREEDOM-TEST-CODE")).codeStatus, "expired");
  assertEquals((await quote(backend, "NOT-A-CODE")).codeStatus, "invalid");
  const standard = await quote(backend, "save500");
  assertEquals(standard.codeStatus, "valid");
  assertEquals(standard.finalAmountCents, 900000);
  assertEquals((await quote(backend, "")).codeStatus, "none");
});

Deno.test("full flow: sign at the quoted price, Square is asked for exactly that amount, payment marks it paid", async () => {
  const backend = fakeBackend();
  const square = fakeSquare();
  try {
    seedCode(backend);
    const signed = await contracts(signRequest(agreementFor(QUOTE_5000)), backend.factory);
    assertEquals(signed.status, 200);
    const contractId = (await signed.json()).contract.id;

    const row = backend.tables.contracts[0];
    assertEquals(row.amount_cents, 500000);
    assertEquals(row.status, "signed-awaiting-payment");
    assertEquals(row.agreement_text, agreementFor(QUOTE_5000));
    // The family's own fee is written into the fee clause, and it is the amount charged.
    assert(row.agreement_text.startsWith(buildInterventionContractBody({ baseAmountCents: 500000, discountCents: 0, finalAmountCents: 500000 })));
    assert(row.agreement_text.includes('1. The fee for the intervention services under this Agreement is $5,000.00 (the "Intervention Fee").'));
    assert(!row.agreement_text.includes("9,500"));
    assertEquals(row.agreement_version, INTERVENTION_CONTRACT_VERSION);
    // Signing record
    assertEquals(row.metadata.audit.ip, "203.0.113.7");
    assertEquals(row.metadata.audit.user_agent, "TestBrowser/1.0");
    assertEquals(row.metadata.audit.pdf_source, "server");
    assertMatch(row.metadata.audit.agreement_sha256, /^[0-9a-f]{64}$/);
    assertMatch(row.metadata.audit.pdf_sha256, /^[0-9a-f]{64}$/);
    assertEquals(row.signed_at, row.metadata.audit.signed_at);
    // Signed PDF stored at the server-chosen path
    const pdf = backend.files.get(`intervention/${contractId}.pdf`)!;
    assertEquals(new TextDecoder().decode(pdf.slice(0, 4)), "%PDF");
    // The one-time code now belongs to this contract
    assertEquals(backend.tables.discount_codes[0].used_by_contract_id, contractId);
    assert(backend.invoked.some((i) => i.name === "send-contract-notification" && i.body.event === "signed"));

    const link = await contracts(call({
      action: "create-payment-link",
      contractId,
      customerEmail: CLIENT.clientEmail,
      customerName: CLIENT.clientName,
      redirectPath: `/start-contract?contract_status=success&contract_id=${contractId}`,
    }), backend.factory);
    assertEquals(link.status, 200);
    assertEquals((await link.json()).checkoutUrl, "https://square.test/pay/order-1");
    assertEquals(square.links[0].amount, 500000);
    assert(square.links[0].redirect.startsWith("https://freedominterventions.com/start-contract?"));
    assertEquals(row.square_order_id, "order-1");

    // Returning before Square has the payment: not marked paid.
    const early = await contracts(call({ action: "mark-paid", contractId }), backend.factory);
    assertEquals(early.status, 402);
    assertEquals(row.status, "signed-awaiting-payment");

    square.paidOrders.set("order-1", 500000);
    const paid = await contracts(call({ action: "mark-paid", contractId }), backend.factory);
    assertEquals(paid.status, 200);
    assertEquals(row.status, "paid");
    assertEquals(row.payment_id, "pay-order-1");
    assertEquals(backend.invoked.filter((i) => i.name === "send-contract-notification" && i.body.event === "paid").length, 1);

    // A second confirmation (webhook + browser both arrive) changes nothing and re-sends nothing.
    const again = await contracts(call({ action: "mark-paid", contractId }), backend.factory);
    assertEquals((await again.json()).alreadyPaid, true);
    assertEquals(backend.invoked.filter((i) => i.body?.event === "paid").length, 1);
    assertEquals(square.unexpected, []);
  } finally {
    square.restore();
  }
});

Deno.test("payment: a Square order for a different amount never marks the contract paid", async () => {
  const backend = fakeBackend();
  const square = fakeSquare();
  try {
    seedCode(backend);
    const signed = await contracts(signRequest(agreementFor(QUOTE_5000)), backend.factory);
    const contractId = (await signed.json()).contract.id;
    await contracts(call({ action: "create-payment-link", contractId, customerEmail: CLIENT.clientEmail, customerName: CLIENT.clientName }), backend.factory);
    square.paidOrders.set("order-1", 100);
    const response = await contracts(call({ action: "mark-paid", contractId }), backend.factory);
    assertEquals(response.status, 402);
    assertEquals(backend.tables.contracts[0].status, "signed-awaiting-payment");
  } finally {
    square.restore();
  }
});

Deno.test("payment: the Square webhook alone marks the contract paid and sends one receipt", async () => {
  const backend = fakeBackend();
  const square = fakeSquare();
  try {
    seedCode(backend);
    const signed = await contracts(signRequest(agreementFor(QUOTE_5000)), backend.factory);
    const contractId = (await signed.json()).contract.id;
    await contracts(call({ action: "create-payment-link", contractId, customerEmail: CLIENT.clientEmail, customerName: CLIENT.clientName }), backend.factory);

    const body = JSON.stringify({
      data: { object: { payment: { id: "pay-9", order_id: "order-1", status: "COMPLETED", amount_money: { amount: 500000 } } } },
    });
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("test-signature"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`https://test.invalid/hook${body}`));
    const send = () => webhook(new Request("https://test.invalid/hook", {
      method: "POST",
      body,
      headers: { "x-square-hmacsha256-signature": btoa(String.fromCharCode(...new Uint8Array(signature))) },
    }), backend.factory);

    assertEquals((await send()).status, 200);
    assertEquals(backend.tables.contracts[0].status, "paid");
    assertEquals(backend.tables.contracts[0].payment_id, "pay-9");
    // Square retries the same event: still paid, still exactly one receipt.
    assertEquals((await send()).status, 200);
    assertEquals(backend.invoked.filter((i) => i.name === "send-contract-notification" && i.body.event === "paid").length, 1);
  } finally {
    square.restore();
  }
});

Deno.test("signing: a code used with the wrong email is refused, not charged at the standard fee", async () => {
  const backend = fakeBackend();
  seedCode(backend);
  const text = agreementFor(QUOTE_5000, { clientEmail: "other@example.com" });
  const response = await contracts(signRequest(text, { clientEmail: "other@example.com" }), backend.factory);
  assertEquals(response.status, 400);
  assertMatch((await response.json()).error, /different email address/);
  assertEquals(backend.tables.contracts.length, 0);
  assertEquals(backend.files.size, 0);
});

Deno.test("signing: edited clauses, edited amounts and smuggled lines are all rejected", async () => {
  const good = agreementFor(QUOTE_5000);
  const tampered: Record<string, string> = {
    "refund clause rewritten": good.replace("is non-refundable once this Agreement is signed", "is fully refundable at any time"),
    "lower amount written in": good.replace("Final Intervention Fee Due: $5,000", "Final Intervention Fee Due: $50"),
    "amount with extra digits": good.replace("Final Intervention Fee Due: $5,000", "Final Intervention Fee Due: $5,000.50"),
    "extra term smuggled in": good.replace("Signed By: Jane Q. Doe", "Special Term: fee refundable\nSigned By: Jane Q. Doe"),
    "different signer": good.replace("Signed By: Jane Q. Doe", "Signed By: Somebody Else"),
    "client terms removed": buildInterventionContractBody({ baseAmountCents: 500000, discountCents: 0, finalAmountCents: 500000 }),
    "lower fee written into the fee clause": good.replace("this Agreement is $5,000.00", "this Agreement is $500.00"),
    "another family's wording (their fee, this family's lines)": agreementFor(QUOTE_5000).replace(
      buildInterventionContractBody({ baseAmountCents: 500000, discountCents: 0, finalAmountCents: 500000 }),
      buildInterventionContractBody({ baseAmountCents: 250000, discountCents: 0, finalAmountCents: 250000 }),
    ),
    "earlier wording passed off as the current version": agreementFor(QUOTE_5000, {}, LEGACY_INTERVENTION_CONTRACT_VERSION),
  };
  for (const [name, text] of Object.entries(tampered)) {
    const backend = fakeBackend();
    seedCode(backend);
    const response = await contracts(signRequest(text), backend.factory);
    assertEquals(response.status, 400, name);
    assertEquals(backend.tables.contracts.length, 0, name);
    assertEquals(backend.tables.discount_codes[0].used_at, null, name);
  }
});

Deno.test("signing: a browser cannot plant its own signing record", async () => {
  const backend = fakeBackend();
  seedCode(backend);
  const response = await contracts(signRequest(agreementFor(QUOTE_5000), {
    metadata: { lovedOneName: "John Doe", audit: { ip: "1.1.1.1", pdf_source: "forged" } },
  }), backend.factory);
  assertEquals(response.status, 200);
  assertEquals(backend.tables.contracts[0].metadata.audit.ip, "203.0.113.7");
  assertEquals(backend.tables.contracts[0].metadata.audit.pdf_source, "server");
  assertEquals(backend.tables.contracts[0].metadata.lovedOneName, "John Doe");
});

Deno.test("signing: pages published before this change still sign successfully", async () => {
  // The previous page capitalised the email exactly as typed and sent a browser-made PDF.
  const backend = fakeBackend();
  seedCode(backend);
  // It also showed the earlier wording, which is stored exactly as that family read it.
  const text = agreementFor(QUOTE_5000, { clientEmail: "Jane@Example.com", notes: "First line\nSecond line" }, LEGACY_INTERVENTION_CONTRACT_VERSION);
  const response = await contracts(signRequest(text, {
    agreementVersion: LEGACY_INTERVENTION_CONTRACT_VERSION,
    contractPdfBase64: btoa("%PDF-1.4 legacy"),
  }), backend.factory);
  assertEquals(response.status, 200);
  const row = backend.tables.contracts[0];
  assertEquals(row.client_email, "jane@example.com");
  assertEquals(row.metadata.audit.pdf_source, "server");
  assertEquals(row.agreement_version, LEGACY_INTERVENTION_CONTRACT_VERSION);
  assert(row.agreement_text.startsWith(LEGACY_INTERVENTION_CONTRACT_TEXT));
  assertEquals(row.amount_cents, 500000);
});

Deno.test("fee clause: states the family's own fee, and spells out a discount when there is one", () => {
  assertEquals(
    interventionFeeClause({ baseAmountCents: 250000, discountCents: 0, finalAmountCents: 250000 }),
    'The fee for the intervention services under this Agreement is $2,500.00 (the "Intervention Fee").',
  );
  assertEquals(
    interventionFeeClause({ baseAmountCents: 950000, discountCents: 200000, finalAmountCents: 750000 }),
    'The fee for the intervention services is $9,500.00. A discount of $2,000.00 has been applied, so the total fee due under this Agreement is $7,500.00 (the "Intervention Fee").',
  );
  // Nothing about a "standard" fee is left in the current wording.
  const body = buildInterventionContractBody({ baseAmountCents: 250000, discountCents: 0, finalAmountCents: 250000 });
  assert(!/standard intervention fee/i.test(body));
  assert(!body.includes("9,500"));
});

Deno.test("signing: a discounted quote is written into the agreement and charged at the reduced fee", async () => {
  const backend = fakeBackend();
  seedCode(backend, { base_amount_cents: 950000, amount_cents: 200000 });
  const quoted = { base: 950000, discount: 200000, final: 750000, code: "FREEDOM-TEST-CODE" };
  const response = await contracts(signRequest(agreementFor(quoted)), backend.factory);
  assertEquals(response.status, 200);
  const row = backend.tables.contracts[0];
  assertEquals(row.amount_cents, 750000);
  assert(row.agreement_text.includes("so the total fee due under this Agreement is $7,500.00"));
});

// ---- Family Readiness Intensive ----

const SESSION = { bookingDate: "2027-01-05", bookingTime: "14:30" };

function intensiveText(overrides: Row = {}) {
  return buildReadinessIntensiveAgreementText({
    clientName: CLIENT.clientName,
    clientEmail: CLIENT.clientEmail,
    signerName: CLIENT.signerName,
    sessionDate: SESSION.bookingDate,
    sessionTime: SESSION.bookingTime,
    ...overrides,
  });
}

function intensiveRequest(agreementText: string, extra: Row = {}) {
  return call({
    action: "create-contract",
    contractType: "readiness-intensive",
    ...CLIENT,
    agreementText,
    agreementVersion: READINESS_INTENSIVE_AGREEMENT_VERSION,
    metadata: { ...SESSION, durationMinutes: 90 },
    ...extra,
  });
}

Deno.test("intensive: the agreement names the client, session and fee, and lists what is and is not included", () => {
  const text = intensiveText();
  assertEquals(formatSessionLabel("2027-01-05", "14:30"), "January 5, 2027 at 2:30 PM Pacific Time");
  assertEquals(formatSessionLabel("2027-12-31", "00:05:00"), "December 31, 2027 at 12:05 AM Pacific Time");
  assertEquals(READINESS_INTENSIVE_FEE_CENTS, 250000);
  for (const expected of [
    "2. What Is Included",
    "3. What Is Not Included",
    "7. What Consultant Expects From Client and the Family",
    "h. Access to a recording of the Session",
    "11. Recording of the Session",
    "Client consents to Consultant making an audio and video recording of the Session.",
    "including that the fee is nonrefundable and that the Session will be recorded.",
    "The fee for the Family Readiness Intensive is $2,500.00",
    "Client Name: Jane Doe",
    "Client Email: jane@example.com",
    "Session Selected at Signing: January 5, 2027 at 2:30 PM Pacific Time",
    "Fee: $2,500.00",
    "Signed By: Jane Q. Doe",
  ]) assert(text.includes(expected), expected);
});

Deno.test("intensive: signing stores the verified agreement, a server-built PDF and the fixed fee", async () => {
  const backend = fakeBackend();
  const response = await contracts(intensiveRequest(intensiveText()), backend.factory);
  assertEquals(response.status, 200);
  const row = backend.tables.contracts[0];
  assertEquals(row.contract_type, "readiness-intensive");
  assertEquals(row.amount_cents, 250000);
  assertEquals(row.agreement_text, intensiveText());
  assertEquals(row.agreement_version, READINESS_INTENSIVE_AGREEMENT_VERSION);
  assertEquals(row.metadata.audit.pdf_source, "server");
  assertMatch(row.metadata.audit.agreement_sha256, /^[0-9a-f]{64}$/);
  assertEquals(backend.files.size, 1);
});

Deno.test("intensive: edited clauses, a different fee, session or signer are all rejected", async () => {
  const good = intensiveText();
  const tampered: Record<string, string> = {
    "refund clause rewritten": good.replace("is nonrefundable once this Agreement is signed", "is refundable at any time"),
    "lower fee": good.replaceAll("$2,500.00", "$25.00"),
    "extra support promised": good.replace("7 consecutive calendar days", "90 consecutive calendar days"),
    "different session": intensiveText({ sessionTime: "09:00" }),
    "different signer": intensiveText({ signerName: "Somebody Else" }),
    "extra term smuggled in": `${good}\nSpecial Term: fee refundable`,
    "client lines removed": good.slice(0, good.indexOf("--- CLIENT-SPECIFIC TERMS ---")).trim(),
    "earlier wording passed off as the current version": LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT,
  };
  for (const [name, text] of Object.entries(tampered)) {
    assert(text !== good, name);
    const backend = fakeBackend();
    const response = await contracts(intensiveRequest(text), backend.factory);
    assertEquals(response.status, 400, name);
    assertEquals(backend.tables.contracts.length, 0, name);
    assertEquals(backend.files.size, 0, name);
  }
});

Deno.test("intensive: a page published before this change still signs, and only with the exact earlier wording", async () => {
  const backend = fakeBackend();
  const legacy = { agreementVersion: LEGACY_READINESS_INTENSIVE_AGREEMENT_VERSION, contractPdfBase64: btoa("%PDF-1.4 legacy") };
  const ok = await contracts(intensiveRequest(LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT, legacy), backend.factory);
  assertEquals(ok.status, 200);
  assertEquals(backend.tables.contracts[0].agreement_text, LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT);
  assertEquals(backend.tables.contracts[0].agreement_version, LEGACY_READINESS_INTENSIVE_AGREEMENT_VERSION);

  const edited = LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT.replace("are nonrefundable", "are refundable");
  assert(edited !== LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT);
  const refused = await contracts(intensiveRequest(edited, legacy), backend.factory);
  assertEquals(refused.status, 400);
  assertEquals(backend.tables.contracts.length, 1);
});

Deno.test("signing: an abandoned checkout can be signed again with the same code; a paid one cannot", async () => {
  const backend = fakeBackend();
  const square = fakeSquare();
  try {
    seedCode(backend);
    const first = await contracts(signRequest(agreementFor(QUOTE_5000)), backend.factory);
    const firstId = (await first.json()).contract.id;
    // The family comes back to the emailed link later: the quote is still theirs.
    assertEquals((await quote(backend, "FREEDOM-TEST-CODE")).codeStatus, "valid");
    assertEquals((await quote(backend, "FREEDOM-TEST-CODE", "jane@example.com")).finalAmountCents, 500000);

    const second = await contracts(signRequest(agreementFor(QUOTE_5000)), backend.factory);
    assertEquals(second.status, 200);
    const secondId = (await second.json()).contract.id;
    assert(firstId !== secondId);
    assertEquals(backend.tables.discount_codes[0].used_by_contract_id, secondId);

    await contracts(call({ action: "create-payment-link", contractId: secondId, customerEmail: CLIENT.clientEmail, customerName: CLIENT.clientName }), backend.factory);
    square.paidOrders.set("order-1", 500000);
    assertEquals((await contracts(call({ action: "mark-paid", contractId: secondId }), backend.factory)).status, 200);

    assertEquals((await quote(backend, "FREEDOM-TEST-CODE", "jane@example.com")).codeStatus, "used");
    const third = await contracts(signRequest(agreementFor(QUOTE_5000)), backend.factory);
    assertEquals(third.status, 400);
    assertMatch((await third.json()).error, /already been used/);
    assertEquals(backend.tables.contracts.length, 2);
  } finally {
    square.restore();
  }
});

Deno.test("signing: no code means the standard agreement at the standard fee", async () => {
  const backend = fakeBackend();
  const text = agreementFor({ base: 950000, discount: 0, final: 950000, code: null });
  const response = await contracts(signRequest(text, { discountCode: null }), backend.factory);
  assertEquals(response.status, 200);
  assertEquals(backend.tables.contracts[0].amount_cents, 950000);
});

Deno.test("verifier: accepts exactly what the builder produces", () => {
  const result = verifyInterventionAgreementText(agreementFor(QUOTE_5000), {
    clientName: CLIENT.clientName,
    clientEmail: CLIENT.clientEmail,
    signerName: CLIENT.signerName,
    baseAmountCents: 500000,
    discountCode: "FREEDOM-TEST-CODE",
    discountCents: 0,
    finalAmountCents: 500000,
  });
  assert(result.ok);
});
