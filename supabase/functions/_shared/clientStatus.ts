// Is this person already working with Matt? Used to keep "book a free consultation"
// follow-ups away from families who have already booked or paid.

const DAY_MS = 24 * 60 * 60 * 1000;

const pacificDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(date);

/**
 * True when the email has a confirmed session that is still ahead or happened in the last
 * 30 days, or an agreement signed or paid in the last 90 days. Throws if a lookup fails,
 * so callers decide whether to retry or to carry on as if the person were a new lead.
 */
export async function isCurrentClient(supabase: any, email: string): Promise<boolean> {
  const normalized = String(email ?? "").toLowerCase().trim();
  if (!normalized) return false;
  const results = await Promise.all([
    supabase
      .from("bookings")
      .select("id")
      .eq("customer_email", normalized)
      .eq("status", "confirmed")
      .gte("booking_date", pacificDate(new Date(Date.now() - 30 * DAY_MS)))
      .limit(1),
    supabase
      .from("contracts")
      .select("id")
      .eq("client_email", normalized)
      .in("status", ["signed-awaiting-payment", "paid"])
      .gte("created_at", new Date(Date.now() - 90 * DAY_MS).toISOString())
      .limit(1),
  ]);
  const failed = results.find((result: any) => result.error);
  if (failed) throw new Error(`Client status check failed: ${failed.error.message}`);
  return results.some((result: any) => Array.isArray(result.data) && result.data.length > 0);
}
