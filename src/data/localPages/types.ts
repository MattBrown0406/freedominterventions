// Content contract for data-driven local (city) intervention pages.
// Each page has its own content file in this folder so every city page carries
// unique, locally specific copy on top of the shared LocalInterventionPage layout.

export interface LocalPageSection {
  heading: string;
  paragraphs: string[];
}

export interface LocalPageFAQ {
  question: string;
  answer: string;
}

export interface LocalPageLink {
  label: string;
  path: string;
}

export interface LocalPageContent {
  /** Route path, e.g. "/san-diego-california". */
  path: string;
  /** City or metro name, e.g. "San Diego". */
  name: string;
  /** Parent state or province, e.g. "California" or "British Columbia". */
  regionName: string;
  /** Parent state or province page path, e.g. "/california". */
  regionPath: string;
  /** Two-letter state or province code, e.g. "CA" or "BC". */
  regionCode: string;
  country: "US" | "CA";
  /** <title> text before the brand suffix; keep it 60 characters or fewer. */
  title: string;
  /** Meta description; keep it 160 characters or fewer. */
  description: string;
  keywords: string;
  /** Small label above the H1. */
  eyebrow: string;
  h1: string;
  intro: string[];
  localContext: LocalPageSection;
  /** Situations local families commonly call about. */
  situations: string[];
  /** Neighborhoods, suburbs and nearby communities served. */
  communities: string[];
  /** Treatment landscape, travel and logistics for this area. */
  careAndLogistics: LocalPageSection;
  faqs: LocalPageFAQ[];
  /** Related existing pages (nearby cities, the region page, relevant guides). */
  related: LocalPageLink[];
  /** Offer the Spanish-language page prominently. */
  spanishCallout?: boolean;
}
