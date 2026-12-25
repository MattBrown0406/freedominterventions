import { Helmet } from "react-helmet";
import { useLocation } from "react-router-dom";
import { isNoIndexRoute } from "@/lib/indexability";
import { fitSeoDescription, fitSeoTitle } from "@/lib/seoText";

interface SEOHeadProps {
  title: string;
  /** Headline for shared-link previews when it should differ from the search title. */
  shareTitle?: string;
  description: string;
  canonical?: string;
  keywords?: string;
  type?: string;
  image?: string;
  imageAlt?: string;
  noindex?: boolean;
  geoRegion?: string;
  geoPlacename?: string;
  geoPosition?: string;
  publishedTime?: string;
  modifiedTime?: string;
  twitterCreator?: string;
  section?: string;
  aiDescription?: string;
  /** Page language; drives <html lang> and og:locale. Defaults to English. */
  lang?: "en" | "es";
}

const BASE_URL = "https://freedominterventions.com";
const METADATA_COOLDOWN_ROUTES = new Set([
  "/boise-idaho",
  "/interventionist",
  "/minneapolis-minnesota",
]);

const normalizeCanonicalUrl = (url: string) => {
  const normalizedDomain = url.replace(/^https?:\/\/www\.freedominterventions\.com/i, BASE_URL);
  if (normalizedDomain === `${BASE_URL}/`) return BASE_URL;
  if (normalizedDomain.startsWith(`${BASE_URL}/`) && normalizedDomain.endsWith("/")) {
    return normalizedDomain.replace(/\/+$/, "");
  }
  return normalizedDomain;
};

const SEOHead = ({
  title,
  shareTitle,
  description,
  canonical,
  keywords,
  type = "website",
  image = `${BASE_URL}/og-share.jpg`,
  imageAlt,
  noindex = false,
  geoRegion,
  geoPlacename,
  geoPosition,
  publishedTime,
  modifiedTime,
  twitterCreator = "@freedominterventions",
  section,
  aiDescription,
  lang = "en",
}: SEOHeadProps) => {
  const location = useLocation();
  
  // Auto-generate canonical from current pathname if not provided
  // Normalize: strip trailing slashes and ensure lowercase
  const rawPath = location.pathname === "/" ? "" : location.pathname.replace(/\/+$/, "");
  const normalizedPath = rawPath.toLowerCase();
  const resolvedCanonical = normalizeCanonicalUrl(canonical || `${BASE_URL}${normalizedPath}`);
  
  const titleCandidate = title.includes("Freedom Interventions")
    ? title
    : `${title} | Freedom Interventions`;
  const preserveMeasuredTitle =
    location.pathname.startsWith("/blog/") ||
    METADATA_COOLDOWN_ROUTES.has(location.pathname) ||
    /^(Addiction Intervention Services|Professional Interventionist|Drug & Alcohol Interventionist) (in|on) /i.test(titleCandidate);
  const fullTitle = preserveMeasuredTitle ? titleCandidate : fitSeoTitle(titleCandidate);
  
  const truncatedDescription = fitSeoDescription(description);
  const effectiveNoIndex = noindex || isNoIndexRoute(location.pathname);

  const extendedAiDescription = aiDescription || `${description} Freedom Interventions provides professional addiction intervention services with over 20 years of experience. Call (458) 298-8000 for a free consultation. If someone is in immediate danger, call 911; for suicidal crisis, call or text 988.`;

  const ogImageAlt = imageAlt || `${shareTitle ?? title} - Freedom Interventions addiction intervention services`;

  return (
    <Helmet htmlAttributes={{ lang }}>
      <title>{fullTitle}</title>
      <meta name="title" content={fullTitle} />
      <meta name="description" content={truncatedDescription} />
      {keywords && <meta name="keywords" content={keywords} />}
      <link rel="canonical" href={resolvedCanonical} />
      {effectiveNoIndex && <meta name="robots" content="noindex, nofollow" />}
      {!effectiveNoIndex && <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />}

      <meta name="ai:description" content={extendedAiDescription} />
      <meta name="llm:description" content={extendedAiDescription} />
      <link rel="ai-context" href={`${BASE_URL}/llms.txt`} />
      <link rel="ai-context-full" href={`${BASE_URL}/llms-full.txt`} />

      <meta property="og:type" content={type} />
      <meta property="og:title" content={shareTitle ?? fullTitle} />
      <meta property="og:description" content={truncatedDescription} />
      <meta property="og:image" content={image} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={ogImageAlt} />
      <meta property="og:image:type" content="image/jpeg" />
      <meta property="og:url" content={resolvedCanonical} />
      <meta property="og:site_name" content="Freedom Interventions" />
      <meta property="og:locale" content={lang === "es" ? "es_US" : "en_US"} />
      {/* English home page and Spanish page are alternates of each other. */}
      {(normalizedPath === "" || normalizedPath === "/es") && <link rel="alternate" hrefLang="en" href={`${BASE_URL}/`} />}
      {(normalizedPath === "" || normalizedPath === "/es") && <link rel="alternate" hrefLang="es" href={`${BASE_URL}/es`} />}
      {(normalizedPath === "" || normalizedPath === "/es") && <link rel="alternate" hrefLang="x-default" href={`${BASE_URL}/`} />}
      {publishedTime && <meta property="article:published_time" content={publishedTime} />}
      {modifiedTime && <meta property="article:modified_time" content={modifiedTime} />}
      {section && <meta property="article:section" content={section} />}
      {type === "article" && <meta property="article:author" content="Freedom Interventions" />}

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={shareTitle ?? fullTitle} />
      <meta name="twitter:description" content={truncatedDescription} />
      <meta name="twitter:image" content={image} />
      <meta name="twitter:image:alt" content={ogImageAlt} />
      <meta name="twitter:site" content="@freedominterventions" />
      <meta name="twitter:creator" content={twitterCreator} />

      <meta name="author" content="Freedom Interventions" />
      <meta name="publisher" content="Freedom Interventions" />
      {geoRegion && <meta name="geo.region" content={geoRegion} />}
      {geoPlacename && <meta name="geo.placename" content={geoPlacename} />}
      {geoPosition && <meta name="geo.position" content={geoPosition} />}
      {geoPosition && <meta name="ICBM" content={geoPosition} />}
      
      <meta name="format-detection" content="telephone=yes" />
      <meta name="theme-color" content="#1a365d" />
      <meta name="apple-mobile-web-app-title" content="Freedom Interventions" />
      <meta name="application-name" content="Freedom Interventions" />
    </Helmet>
  );
};

export default SEOHead;
