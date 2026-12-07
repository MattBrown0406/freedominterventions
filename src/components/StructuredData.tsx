import { Helmet } from "react-helmet";

// Organization and WebSite entities are emitted once in index.html so every
// route has a stable pre-hydration identity graph without duplicate nodes.
export const OrganizationSchema = () => null;

type ServiceAreaType = "City" | "AdministrativeArea" | "State" | "Province" | "Place";

interface LocalBusinessSchemaProps {
  location: string;
  state: string;
  country?: "US" | "CA";
  areaType?: ServiceAreaType;
  areaServedName?: string;
  url?: string;
}

const COUNTRY_NAMES = { US: "United States", CA: "Canada" } as const;
const US_STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee",
  TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

/** A served place nested in its state/country (schema.org Place has no addressCountry). */
const servedPlace = (type: ServiceAreaType, name: string, country: "US" | "CA", state?: string) => {
  const countryNode = { "@type": "Country", name: COUNTRY_NAMES[country] };
  const stateName = state ? US_STATE_NAMES[state.toUpperCase()] ?? state : undefined;
  return {
    "@type": type,
    name,
    containedInPlace: type === "City" && stateName && stateName !== name
      ? { "@type": "State", name: stateName, containedInPlace: countryNode }
      : countryNode,
  };
};

// Legacy name kept for compatibility with existing pages. Emits a Service of the
// one Organization for this area: no per-city LocalBusiness without an address.
export const LocalBusinessSchema = ({
  location,
  state,
  country = "US",
  areaType = "City",
  areaServedName,
  url = "https://freedominterventions.com",
}: LocalBusinessSchemaProps) => {
  const servedName = areaServedName || location;
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `Addiction intervention in ${servedName}${areaType === "City" ? `, ${state}` : ""}`,
    description: `Professional addiction intervention services for families in ${servedName}${areaType === "City" ? `, ${state}` : ""}. Helping loved ones move toward treatment and recovery.`,
    url,
    areaServed: servedPlace(areaType, servedName, country, state),
    provider: {
      "@id": "https://freedominterventions.com/#organization",
    },
    serviceType: [
      "Addiction Intervention",
      "Family Intervention",
      "Crisis Support",
      "Treatment Planning",
      "Aftercare Guidance",
    ],
    audience: {
      "@type": "Audience",
      audienceType: "Families dealing with addiction",
    },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

export const ServiceAreaSchema = ({
  areaName,
  url,
  description,
  country = "US",
  areaType = "AdministrativeArea",
}: {
  areaName: string;
  url: string;
  description: string;
  country?: "US" | "CA";
  areaType?: ServiceAreaType;
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `Addiction intervention services in ${areaName}`,
    description,
    url,
    provider: {
      "@id": "https://freedominterventions.com/#organization",
    },
    areaServed: servedPlace(areaType, areaName, country),
    audience: {
      "@type": "Audience",
      audienceType: "Families dealing with addiction",
    },
    serviceType: "Addiction Intervention",
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// FAQ Schema
interface FAQItem {
  question: string;
  answer: string;
}

export const FAQSchema = ({ faqs }: { faqs: FAQItem[] }) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

export const QAPageSchema = ({
  question,
  answer,
  url,
}: {
  question: string;
  answer: string;
  url: string;
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: question,
    articleBody: answer,
    author: {
      "@type": "Person",
      name: "Matt Brown",
      url: "https://freedominterventions.com/interventionist",
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    url,
    isPartOf: { "@id": "https://freedominterventions.com/#website" },
    publisher: { "@id": "https://freedominterventions.com/#organization" },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// Article Schema for blog posts
export const ArticleSchema = ({
  title,
  description,
  image,
  datePublished,
  dateModified,
  url,
}: {
  title: string;
  description: string;
  image?: string;
  datePublished: string;
  dateModified?: string;
  url: string;
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description: description,
    image: image || "https://freedominterventions.com/favicon.jpeg",
    datePublished: datePublished,
    dateModified: dateModified || datePublished,
    url: url,
    author: {
      "@type": "Person",
      "@id": "https://freedominterventions.com/#matt-brown",
      name: "Matt Brown",
      jobTitle: "Certified Intervention Professional",
      url: "https://freedominterventions.com/interventionist",
    },
    publisher: {
      "@type": "Organization",
      name: "Freedom Interventions",
      logo: {
        "@type": "ImageObject",
        url: "https://freedominterventions.com/favicon.jpeg",
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// BreadcrumbList Schema
export const BreadcrumbSchema = ({
  items,
}: {
  items: { name: string; url: string }[];
}) => {
  const SITE_ORIGIN = "https://freedominterventions.com";
  const toAbsolute = (url: string) => {
    if (!url) return SITE_ORIGIN;
    if (/^https?:\/\//i.test(url)) return url;
    return `${SITE_ORIGIN}${url.startsWith("/") ? "" : "/"}${url}`;
  };
  const schema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => {
      const absolute = toAbsolute(item.url);
      return {
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: {
          "@type": "WebPage",
          "@id": absolute,
          url: absolute,
          name: item.name,
        },
      };
    }),
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

export const WebPageSchema = ({
  name,
  description,
  url,
}: {
  name: string;
  description: string;
  url: string;
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name,
    isPartOf: { "@id": "https://freedominterventions.com/#website" },
    about: { "@id": "https://freedominterventions.com/#organization" },
    description,
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

export const BlogSchema = () => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Blog",
    "@id": "https://freedominterventions.com/blog#blog",
    url: "https://freedominterventions.com/blog",
    name: "Freedom Interventions Blog",
    description: "Guidance for families navigating addiction intervention, boundaries, enabling, and treatment.",
    publisher: {
      "@type": "Person",
      name: "Matt Brown",
      "@id": "https://freedominterventions.com/interventionist#person",
    },
    isPartOf: { "@id": "https://freedominterventions.com/#website" },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// ItemList Schema for location directories
export const ItemListSchema = ({
  name,
  description,
  items,
}: {
  name: string;
  description: string;
  items: { name: string; url: string }[];
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: name,
    description: description,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// Reference the existing static Person; do not mint a second identity or
// competing credential description on the profile page.
export const PersonSchema = () => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: "https://freedominterventions.com/interventionist",
    mainEntity: {
      "@id": "https://freedominterventions.com/#matt-brown",
    },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// Service Schema for service pages
export const ServiceSchema = ({
  name,
  description,
  url,
  serviceType,
}: {
  name: string;
  description: string;
  url: string;
  serviceType?: string;
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: name,
    description: description,
    url: url,
    serviceType: serviceType || "Addiction Intervention",
    provider: { "@id": "https://freedominterventions.com/#organization" },
    areaServed: [
      { "@type": "Country", name: "United States" },
      { "@type": "Country", name: "Canada" },
    ],
    audience: {
      "@type": "Audience",
      audienceType: "Families dealing with addiction",
    },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// Aggregate Rating Schema for reviews
export const AggregateRatingSchema = ({
  ratingValue,
  reviewCount,
  bestRating = "5",
  worstRating = "1",
}: {
  ratingValue: string;
  reviewCount: number;
  bestRating?: string;
  worstRating?: string;
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: "Freedom Interventions",
    url: "https://freedominterventions.com",
    telephone: "+1-458-298-8000",
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: ratingValue,
      reviewCount: reviewCount.toString(),
      bestRating: bestRating,
      worstRating: worstRating,
    },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// Speakable Schema for AI/Voice assistants
export const SpeakableSchema = ({
  name,
  description,
  url,
  speakableSelectors,
}: {
  name: string;
  description: string;
  url: string;
  speakableSelectors?: string[];
}) => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: name,
    description: description,
    url: url,
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: speakableSelectors || ["h1", "h2", ".speakable-content"],
    },
    publisher: {
      "@type": "Organization",
      name: "Freedom Interventions",
      url: "https://freedominterventions.com",
    },
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};

// Location pages do not emit templated FAQ schema unless the same questions
// and answers are visibly rendered and reviewed on that page.
export const LocationFAQSchema = (_props: {
  location: string;
  locationType?: "state" | "city" | "province";
}) => null;

// How-To Schema for intervention process
export const HowToSchema = () => {
  const schema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to Conduct a Professional Addiction Intervention",
    description: "Step-by-step guide to planning and conducting a professional intervention for someone struggling with addiction.",
    totalTime: "P14D",
    estimatedCost: {
      "@type": "MonetaryAmount",
      currency: "USD",
      value: "Varies - Free consultation available",
    },
    step: [
      {
        "@type": "HowToStep",
        name: "Contact a Professional Interventionist",
        text: "Call Freedom Interventions at (458) 298-8000 for a free consultation. Discuss your situation and determine if professional intervention is appropriate.",
        url: "https://freedominterventions.com/#booking",
      },
      {
        "@type": "HowToStep",
        name: "Family Assessment and Preparation",
        text: "Work with the interventionist to gather information, identify participating family members, and educate everyone about addiction and the intervention process.",
      },
      {
        "@type": "HowToStep",
        name: "Develop Impact Statements",
        text: "Each family member writes a letter expressing love, specific examples of how addiction has affected them, and a request for the person to accept treatment.",
      },
      {
        "@type": "HowToStep",
        name: "Arrange Treatment in Advance",
        text: "Research and secure a treatment placement before the intervention. The interventionist helps identify appropriate facilities and verify insurance coverage.",
      },
      {
        "@type": "HowToStep",
        name: "Establish Boundaries and Consequences",
        text: "Family members decide what boundaries they will implement if treatment is refused. These are shared during the intervention.",
      },
      {
        "@type": "HowToStep",
        name: "Conduct the Intervention",
        text: "The interventionist facilitates the meeting where family members share their statements. The goal is for the person to accept treatment immediately.",
      },
      {
        "@type": "HowToStep",
        name: "Transport to Treatment",
        text: "If treatment is accepted, the person is transported directly to the treatment facility. Bags should be packed in advance.",
      },
      {
        "@type": "HowToStep",
        name: "Family Follow-Up",
        text: "Continue working with the interventionist and engage in family recovery resources. Healing is a process for the entire family.",
      },
    ],
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};
