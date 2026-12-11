import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Copy, FileSignature, MailCheck, RefreshCw, Search, ExternalLink } from "lucide-react";
import { formatUsdFromCents } from "@/lib/contracts";
import { useToast } from "@/hooks/use-toast";

type ContractRow = {
  id: string;
  contract_type: string;
  client_name: string;
  client_email: string;
  client_phone: string | null;
  status: string;
  amount_cents: number | null;
  payment_id: string | null;
  signer_name: string;
  signed_at: string;
  agreement_version: string;
  agreement_text: string;
  contract_pdf_path?: string | null;
  contract_pdf_url?: string | null;
  discount_code?: string | null;
  discount_cents?: number | null;
  created_at: string;
  metadata?: { audit?: Record<string, unknown> } | null;
};

// An agreement that was emailed to a family (a personal code) but has not been signed yet.
type SentAgreement = {
  id: string;
  code: string;
  base_amount_cents: number;
  amount_cents: number;
  issued_to_name: string | null;
  issued_to_email: string | null;
  expires_at: string | null;
  created_at: string;
};

const SITE_URL = "https://freedominterventions.com";

const statusBadge = (status: string) => {
  if (status === "paid") return { label: "Paid", className: "bg-emerald-100 text-emerald-900 hover:bg-emerald-100" };
  if (status === "cancelled") return { label: "Cancelled", className: "bg-muted text-muted-foreground hover:bg-muted" };
  return { label: "Signed - awaiting payment", className: "bg-amber-100 text-amber-900 hover:bg-amber-100" };
};

const typeLabel = (type: string) => {
  if (type === "intervention") return "Intervention Contract";
  if (type === "readiness-intensive") return "FRI Contract";
  return type;
};

export default function ContractsManager() {
  const { toast } = useToast();
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [sent, setSent] = useState<SentAgreement[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  const fetchContracts = async () => {
    setLoading(true);
    const [contractsResult, sentResult] = await Promise.all([
      supabase
        .from("contracts")
        .select("id, contract_type, client_name, client_email, client_phone, status, amount_cents, payment_id, signer_name, signed_at, agreement_version, agreement_text, contract_pdf_path, contract_pdf_url, discount_code, discount_cents, created_at, metadata")
        .order("signed_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }),
      // Agreements emailed from Outreach that nobody has signed yet.
      supabase
        .from("discount_codes")
        .select("id, code, base_amount_cents, amount_cents, issued_to_name, issued_to_email, expires_at, created_at")
        .is("used_at", null)
        .not("issued_to_email", "is", null)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (contractsResult.error) {
      toast({ title: "Error", description: "Failed to load signed contracts.", variant: "destructive" });
      setContracts([]);
    } else {
      setContracts((contractsResult.data ?? []) as ContractRow[]);
    }
    // The signed list is still useful if this second list fails to load.
    setSent(sentResult.error ? [] : ((sentResult.data ?? []) as SentAgreement[]));
    setLoading(false);
  };

  const copySigningLink = async (code: string) => {
    const link = `${SITE_URL}/start-contract?code=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copied", description: "Paste it into a text or email to the family." });
    } catch {
      toast({ title: "Copy this link", description: link });
    }
  };

  useEffect(() => {
    fetchContracts();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contracts;
    return contracts.filter((row) =>
      [row.client_name, row.client_email, row.contract_type, row.signer_name || "", row.discount_code || ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [contracts, query]);

  const handleOpenPdf = async (row: ContractRow) => {
    if (!row.contract_pdf_path) {
      toast({ title: "No PDF stored", description: "This contract does not have a stored PDF yet.", variant: "destructive" });
      return;
    }

    const { data, error } = await supabase.storage
      .from("contracts")
      .createSignedUrl(row.contract_pdf_path, 60);

    if (error || !data?.signedUrl) {
      toast({ title: "Open failed", description: "Could not open stored contract PDF.", variant: "destructive" });
      return;
    }

    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-6">
      {sent.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MailCheck className="w-4 h-4" /> Sent - waiting for signature
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {sent.map((row) => {
              const expired = row.expires_at ? new Date(row.expires_at).getTime() < Date.now() : false;
              return (
                <div key={row.id} className="flex flex-col gap-3 rounded-md border p-3 text-sm md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-foreground">{row.issued_to_name || "No name"}</p>
                      <Badge variant="outline">{formatUsdFromCents(Math.max(row.base_amount_cents - row.amount_cents, 0))}</Badge>
                      {expired
                        ? <Badge className="bg-muted text-muted-foreground hover:bg-muted">Link expired</Badge>
                        : <Badge className="bg-sky-100 text-sky-900 hover:bg-sky-100">Not signed yet</Badge>}
                    </div>
                    <p className="text-muted-foreground">
                      {row.issued_to_email} • sent {new Date(row.created_at).toLocaleDateString()}
                      {row.expires_at ? ` • ${expired ? "expired" : "expires"} ${new Date(row.expires_at).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                  {expired ? null : (
                    <Button variant="outline" size="sm" onClick={() => copySigningLink(row.code)}>
                      <Copy className="mr-2 h-4 w-4" /> Copy signing link
                    </Button>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSignature className="w-4 h-4" /> Signed Contracts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative w-full md:max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by family, email, type, signer, code" className="pl-9" />
            </div>
            <Button variant="outline" size="sm" onClick={fetchContracts} disabled={loading}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading signed contracts...</p>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No signed contracts found yet.</p>
          ) : (
            <div className="space-y-3">
              {filtered.map((row) => (
                <Card key={row.id}>
                  <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-foreground">{row.client_name}</p>
                        <Badge className={statusBadge(row.status).className}>{statusBadge(row.status).label}</Badge>
                        <Badge variant="secondary">{typeLabel(row.contract_type)}</Badge>
                        <Badge variant="outline">{formatUsdFromCents(row.amount_cents ?? 0)}</Badge>
                        {row.discount_cents ? <Badge variant="outline">-{formatUsdFromCents(row.discount_cents)}</Badge> : null}
                        {row.discount_code ? <Badge>{row.discount_code}</Badge> : null}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        <p>{row.client_email}{row.client_phone ? ` • ${row.client_phone}` : ""}</p>
                        <p>Signed by {row.signer_name || "Unknown signer"}{row.signed_at ? ` • ${new Date(row.signed_at).toLocaleString()}` : ""}</p>
                        <p>Version: {row.agreement_version || "—"}{row.payment_id ? ` • Square payment: ${row.payment_id}` : ""}</p>
                        {row.metadata?.audit?.ip ? (
                          <p className="break-all">
                            Signing record: IP {String(row.metadata.audit.ip)}
                            {row.metadata.audit.pdf_sha256 ? ` • PDF fingerprint ${String(row.metadata.audit.pdf_sha256).slice(0, 16)}…` : ""}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button variant="outline" size="sm">View Text</Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-3xl">
                          <DialogHeader>
                            <DialogTitle>{typeLabel(row.contract_type)} — {row.client_name}</DialogTitle>
                          </DialogHeader>
                          <ScrollArea className="h-[65vh] rounded-md border p-4">
                            <pre className="whitespace-pre-wrap text-sm leading-6">{row.agreement_text || "No agreement text stored."}</pre>
                          </ScrollArea>
                        </DialogContent>
                      </Dialog>
                      <Button variant="outline" size="sm" onClick={() => handleOpenPdf(row)}>
                        <ExternalLink className="mr-2 h-4 w-4" /> Open PDF
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
