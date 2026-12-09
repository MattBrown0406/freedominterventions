import type { LocalPageFAQ, LocalPageLink } from "@/data/localPages/types";

export interface TopicHubSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  steps?: { title: string; body: string }[];
  links?: LocalPageLink[];
}

export interface TopicHubContent {
  path: string;
  breadcrumbName: string;
  /** <title> text before the brand suffix; 60 characters or fewer. */
  title: string;
  /** Meta description; 160 characters or fewer. */
  description: string;
  keywords: string;
  serviceName: string;
  serviceType: string;
  eyebrow: string;
  h1: string;
  intro: string[];
  /** A direct two-to-four sentence answer near the top, for answer engines. */
  shortAnswer: { question: string; answer: string };
  sections: TopicHubSection[];
  faqs: LocalPageFAQ[];
  guides: LocalPageLink[];
  related: LocalPageLink[];
  ctaHeading: string;
  ctaBody: string;
}
