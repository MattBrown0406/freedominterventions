// Sends queued hub events right away, so leads reach the Ecosystem Spine hub (and HubSpot)
// without waiting on the 5-minute drain-spine-outbox job. That job authenticates with a Vault
// secret that a managed (Lovable Cloud) backend may not have; when it's missing every run is
// refused and leads sit in spine_outbox. Sending at enqueue time removes that dependency; the
// scheduled job still runs as a backup when it can.
//
// Each call sends the newest unsent rows first (the lead that just arrived), then works through
// any backlog, a few rows per call, so leads stuck since an earlier outage go out as new leads
// arrive. Rows are claimed with the same conditional update the drain job uses, so the two never
// send the same row twice. occurred_at is the row's created_at, so a retry is idempotent at the hub.
//
// Needs the secret HUB_INGEST_KEY (Lovable: Cloud → Secrets). HUB_INGEST_URL is optional. If the
// key is missing, the hub refuses the request and records "missing key" for this site, which is
// how to diagnose it from the hub's side.

const HUB_URL_DEFAULT = "https://jputymrlujnpwhsmhxnm.supabase.co/functions/v1/ingest";
const BATCH_SIZE = 10;
const MAX_TRIES = 20; // the drain job gives up at 6; rows it abandoned get another chance here
const HUB_TIMEOUT_MS = 8_000;
const STALE_CLAIM_MS = 15 * 60 * 1000;

type OutboxRow = {
  id: string;
  event_name: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number | null;
  created_at: string;
};

// deno-lint-ignore no-explicit-any
export async function sendOutboxNow(supabase: any): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  const url = Deno.env.get("HUB_INGEST_URL") || HUB_URL_DEFAULT;
  const key = Deno.env.get("HUB_INGEST_KEY") ?? "";
  if (!key) console.error("[spine] HUB_INGEST_KEY is not set: the hub will refuse these leads");

  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString();
  const { data: rows, error } = await supabase
    .from("spine_outbox")
    .select("id, event_name, payload, status, attempts, created_at")
    .or(
      `status.eq.pending,and(status.eq.failed,attempts.lt.${MAX_TRIES}),` +
        `and(status.eq.sending,sent_at.lt."${staleBefore}")`,
    )
    .order("created_at", { ascending: false })
    .limit(BATCH_SIZE);
  if (error) {
    console.error("[spine] outbox read failed:", error.message);
    return result;
  }

  for (const row of (rows ?? []) as OutboxRow[]) {
    const attempts = (row.attempts ?? 0) + 1;
    const { data: claimed } = await supabase
      .from("spine_outbox")
      .update({ status: "sending", attempts, sent_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("status", row.status)
      .eq("attempts", row.attempts ?? 0)
      .select("id");
    if (!claimed || claimed.length === 0) continue; // the drain job (or another call) has it

    let lastError: string | null = null;
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          event: row.event_name,
          ...row.payload,
          occurred_at: (row.payload?.occurred_at as string | undefined) ?? row.created_at,
        }),
        signal: AbortSignal.timeout(HUB_TIMEOUT_MS),
      });
      if (!resp.ok) lastError = `HTTP ${resp.status}: ${(await resp.text().catch(() => "")).slice(0, 500)}`;
    } catch (err) {
      lastError = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    }

    if (lastError === null) {
      await supabase.from("spine_outbox")
        .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
        .eq("id", row.id);
      result.sent++;
    } else {
      await supabase.from("spine_outbox")
        .update({ status: "failed", sent_at: null, last_error: lastError })
        .eq("id", row.id);
      result.failed++;
      console.error("[spine] hub send failed:", lastError);
    }
  }
  return result;
}

/** Start sendOutboxNow without making the visitor wait (finishes in the background). */
// deno-lint-ignore no-explicit-any
export function sendOutboxSoon(supabase: any): Promise<void> {
  const job = sendOutboxNow(supabase).then(() => {}, (err) => {
    console.error("[spine] send exception:", err instanceof Error ? err.message : err);
  });
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) {
    runtime.waitUntil(job);
    return Promise.resolve();
  }
  return job;
}
