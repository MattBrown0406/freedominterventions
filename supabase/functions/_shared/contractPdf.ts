// Builds the signed-agreement PDF on the server, from text the server has already verified,
// so the stored document never depends on what a browser chose to upload. Every line of the
// agreement is laid out with real pagination (nothing can run off the bottom of a page) and
// the last page carries the signature block and an audit record.

export type SignedContractPdfInput = {
  title: string;
  version: string;
  contractId: string;
  /** Summary rows shown at the top, e.g. ["Client", "Jane Doe"]. */
  details: Array<[string, string]>;
  agreementText: string;
  signerName: string;
  /** ISO timestamp set by the server at signing. */
  signedAtIso: string;
  consentStatement: string;
  /** Audit rows shown under the signature, e.g. ["IP address", "203.0.113.7"]. */
  audit: Array<[string, string]>;
  /** Lines at or after this marker are never styled as headings (client-entered text). */
  plainAfterMarker?: string;
};

const PAGE_WIDTH = 612; // US Letter, points
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const FOOTER_SPACE = 28;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

export function formatSignedAt(iso: string): { utc: string; pacific: string } {
  const date = new Date(iso);
  const pacific = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric", month: "long", day: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit",
    timeZoneName: "short",
  }).format(date);
  return { utc: `${date.toISOString().replace("T", " ").replace(/\.\d+Z$/, "")} UTC`, pacific };
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A short line with no closing punctuation, followed by body text, is a section heading
// ("Fees and Payment", "7. What Consultant Expects From Client and the Family", ...). List
// items ("a. ...", "• ...") never are.
function isHeading(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 60) return false;
  if (/^(?:[a-z]\.|[•*-])\s/.test(trimmed)) return false;
  return !/[.;:,]$/.test(trimmed);
}

export async function buildSignedContractPdf(input: SignedContractPdfInput): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("https://esm.sh/pdf-lib@1.17.1");

  const doc = await PDFDocument.create();
  doc.setTitle(input.title);
  doc.setAuthor("Freedom Interventions");
  doc.setSubject(`Signed agreement ${input.contractId}`);
  doc.setCreationDate(new Date(input.signedAtIso));

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const script = await doc.embedFont(StandardFonts.TimesRomanItalic);
  type Font = typeof regular;

  // The built-in fonts only cover Western characters. Anything else is reduced to its base
  // letter where possible, otherwise shown as "?", instead of failing the whole document.
  const charsets = new Map<Font, Set<number>>();
  const safe = (text: string, font: Font): string => {
    let set = charsets.get(font);
    if (!set) {
      set = new Set(font.getCharacterSet());
      charsets.set(font, set);
    }
    let out = "";
    for (const ch of String(text ?? "").replace(/\t/g, "    ")) {
      const cp = ch.codePointAt(0)!;
      if (set.has(cp)) {
        out += ch;
        continue;
      }
      const base = [...ch.normalize("NFKD")].filter((c) => set!.has(c.codePointAt(0)!)).join("");
      out += base || "?";
    }
    return out;
  };

  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;
  const bottom = MARGIN + FOOTER_SPACE;
  const ensureSpace = (needed: number) => {
    if (y - needed < bottom) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
    }
  };

  // Word-wraps to `width`; a single over-long word (a hash, a browser string) is split by character.
  const wrap = (text: string, font: Font, size: number, width: number): string[] => {
    const lines: string[] = [];
    let current = "";
    const push = () => {
      lines.push(current);
      current = "";
    };
    for (const word of text.split(/ +/)) {
      if (!word) continue;
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        current = candidate;
        continue;
      }
      if (current) push();
      if (font.widthOfTextAtSize(word, size) <= width) {
        current = word;
        continue;
      }
      for (const ch of word) {
        if (current && font.widthOfTextAtSize(current + ch, size) > width) push();
        current += ch;
      }
    }
    if (current || lines.length === 0) push();
    return lines;
  };

  const write = (
    text: string,
    opts: { font?: Font; size?: number; x?: number; width?: number; lineHeight?: number; color?: ReturnType<typeof rgb> } = {},
  ) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 10;
    const x = opts.x ?? MARGIN;
    const width = opts.width ?? CONTENT_WIDTH - (x - MARGIN);
    const lineHeight = opts.lineHeight ?? size * 1.4;
    for (const line of wrap(safe(text, font), font, size, width)) {
      ensureSpace(lineHeight);
      y -= lineHeight;
      page.drawText(line, { x, y, size, font, color: opts.color ?? rgb(0.08, 0.08, 0.08) });
    }
  };

  const labelled = (label: string, value: string, labelWidth = 118) => {
    const size = 10;
    const lineHeight = size * 1.4;
    const lines = wrap(safe(value || "-", regular), regular, size, CONTENT_WIDTH - labelWidth);
    lines.forEach((line, index) => {
      ensureSpace(lineHeight);
      y -= lineHeight;
      if (index === 0) page.drawText(safe(`${label}:`, bold), { x: MARGIN, y, size, font: bold });
      page.drawText(line, { x: MARGIN + labelWidth, y, size, font: regular });
    });
  };

  const rule = () => {
    ensureSpace(20);
    y -= 10;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.75,
      color: rgb(0.82, 0.82, 0.82),
    });
    y -= 6;
  };

  // Header
  write(input.title, { font: bold, size: 18, lineHeight: 24 });
  write(`Version ${input.version}   |   Contract ID ${input.contractId}`, { size: 9, color: rgb(0.35, 0.35, 0.35) });
  y -= 8;
  for (const [label, value] of input.details) labelled(label, value);
  rule();

  // Agreement text, line by line, so page breaks can fall anywhere.
  write("Agreement", { font: bold, size: 12, lineHeight: 20 });
  const lines = input.agreementText.replace(/\r\n?/g, "\n").split("\n");
  let plain = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (input.plainAfterMarker && line.trim() === input.plainAfterMarker) plain = true;
    if (!line.trim()) {
      y -= 7;
      continue;
    }
    const next = lines[i + 1] ?? "";
    const heading = (!plain || line.trim() === input.plainAfterMarker) && isHeading(line) && next.trim() !== "";
    if (heading) {
      // Keep a heading with at least the first line that follows it.
      ensureSpace(40);
      write(line.trim(), { font: bold, size: 10.5 });
    } else if (/^\d+\.\s/.test(line.trim())) {
      write(line.trim(), { x: MARGIN + 12 });
    } else {
      write(line);
    }
  }

  // Signature block + audit record: kept together on one page.
  const auditLineEstimate = input.audit.length * 16 + 190;
  ensureSpace(Math.min(auditLineEstimate, PAGE_HEIGHT - MARGIN - bottom));
  rule();
  write("Electronic Signature", { font: bold, size: 12, lineHeight: 20 });
  y -= 6;
  const signature = safe(input.signerName, script);
  ensureSpace(40);
  y -= 26;
  page.drawText(signature, { x: MARGIN + 4, y, size: 22, font: script, color: rgb(0.05, 0.1, 0.35) });
  y -= 6;
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: MARGIN + 280, y },
    thickness: 0.75,
    color: rgb(0.2, 0.2, 0.2),
  });
  write(`Signed electronically by ${input.signerName}`, { size: 9, color: rgb(0.3, 0.3, 0.3) });
  y -= 6;
  write(input.consentStatement, { size: 9, color: rgb(0.3, 0.3, 0.3) });
  y -= 10;
  write("Signing Record", { font: bold, size: 11, lineHeight: 18 });
  const signedAt = formatSignedAt(input.signedAtIso);
  labelled("Signed (Pacific)", signedAt.pacific);
  labelled("Signed (UTC)", signedAt.utc);
  for (const [label, value] of input.audit) labelled(label, value);

  // Footer on every page.
  const pages = doc.getPages();
  pages.forEach((p, index) => {
    const footer = safe(
      `Freedom Interventions  |  Contract ${input.contractId}  |  Page ${index + 1} of ${pages.length}`,
      regular,
    );
    p.drawText(footer, { x: MARGIN, y: MARGIN - 6, size: 8, font: regular, color: rgb(0.45, 0.45, 0.45) });
  });

  return await doc.save();
}
