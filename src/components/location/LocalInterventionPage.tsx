import { Link } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  ClipboardList,
  HeartHandshake,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  Users,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import BreadcrumbNav from "@/components/BreadcrumbNav";
import LocationLinks from "@/components/LocationLinks";
import WhatsAppChatButton from "@/components/WhatsAppChatButton";
import { Button } from "@/components/ui/button";
import {
  BreadcrumbSchema,
  FAQSchema,
  LocalBusinessSchema,
} from "@/components/StructuredData";
import type { LocalPageContent } from "@/data/localPages/types";

const SITE = "https://freedominterventions.com";

const steps = (name: string) => [
  {
    icon: MessageCircle,
    title: "A free, confidential consultation",
    body: `You talk with Matt directly about what is happening in ${name}: the substance, the safety risks, who is in the family system and what has already been tried. You leave the call knowing whether an intervention fits and what the next step is.`,
  },
  {
    icon: Users,
    title: "Family preparation before anything else",
    body: "Matt prepares the family first, usually over phone and Zoom so relatives in different cities can take part. Everyone agrees on one loving, unified message, writes what they will say, and decides which boundaries they will actually hold.",
  },
  {
    icon: ClipboardList,
    title: "Treatment arranged before the conversation",
    body: "Detox, residential or outpatient care, insurance checks, travel and a backup plan are lined up in advance, so a yes can turn into admission the same day instead of a promise to look into it later.",
  },
  {
    icon: HeartHandshake,
    title: "The intervention, then the follow-through",
    body: "Matt leads a calm, structured intervention and stays with the family afterward on boundaries, aftercare and what to do if the answer is no today. No honest interventionist can guarantee an outcome; a prepared family gives your loved one the clearest possible choice.",
  },
];

const topicLinks = [
  { label: "Alcohol intervention", path: "/alcohol-intervention" },
  { label: "Drug intervention (fentanyl, opioids, meth)", path: "/drug-intervention" },
  { label: "Family support for addiction", path: "/family-addiction-support" },
  { label: "How an intervention works", path: "/how-intervention-works" },
  { label: "What an intervention costs", path: "/intervention-cost" },
  { label: "What if they refuse treatment?", path: "/what-if-they-refuse-treatment" },
];

interface Props {
  content: LocalPageContent;
}

const LocalInterventionPage = ({ content }: Props) => {
  const url = `${SITE}${content.path}`;
  const placeLabel = `${content.name}, ${content.regionCode}`;
  const isCanada = content.country === "CA";

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title={content.title}
        description={content.description}
        canonical={url}
        keywords={content.keywords}
        geoRegion={`${content.country}-${content.regionCode}`}
        geoPlacename={content.name}
      />
      <LocalBusinessSchema
        location={content.name}
        state={isCanada ? content.regionName : content.regionCode}
        country={content.country}
        url={url}
      />
      <FAQSchema faqs={content.faqs} />
      <BreadcrumbSchema
        items={[
          { name: "Home", url: SITE },
          { name: "Service Areas", url: `${SITE}/service-areas` },
          { name: content.regionName, url: `${SITE}${content.regionPath}` },
          { name: content.name, url },
        ]}
      />
      <Navbar />
      <BreadcrumbNav
        items={[
          { name: "Service Areas", href: "/service-areas" },
          { name: content.regionName, href: content.regionPath },
          { name: content.name, href: content.path },
        ]}
      />
      <main id="main-content">
        <section className="pt-10 pb-14 md:pb-20 bg-gradient-to-b from-primary/10 to-background">
          <div className="container mx-auto px-6">
            <div className="max-w-4xl mx-auto text-center">
              <p className="inline-flex items-center gap-2 text-primary uppercase tracking-[0.18em] text-sm font-semibold mb-4">
                <MapPin className="w-4 h-4" aria-hidden="true" />
                {content.eyebrow}
              </p>
              <h1 className="font-serif text-4xl md:text-5xl font-bold text-foreground mb-6 leading-tight">
                {content.h1}
              </h1>
              {content.intro.map((paragraph) => (
                <p key={paragraph} className="text-lg md:text-xl text-muted-foreground leading-relaxed mb-4 text-left md:text-center">
                  {paragraph}
                </p>
              ))}
              <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center">
                <Button size="lg" className="text-lg" asChild>
                  <Link to="/book">
                    <Calendar className="w-5 h-5 mr-2" aria-hidden="true" />
                    Book a Free Consultation
                  </Link>
                </Button>
                <Button size="lg" variant="outline" className="text-lg" asChild>
                  <a href="tel:+14582988000">
                    <Phone className="w-5 h-5 mr-2" aria-hidden="true" />
                    Call (458) 298-8000
                  </a>
                </Button>
                <WhatsAppChatButton variant="solid" size="lg" />
              </div>
              <p className="mt-5 text-sm text-muted-foreground">
                Matt personally returns calls and messages within 4 hours, unless he is with a family during an intervention.
              </p>
            </div>
          </div>
        </section>

        <section className="py-14 md:py-20">
          <div className="container mx-auto px-6">
            <div className="max-w-4xl mx-auto space-y-14">
              <section className="space-y-5">
                <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground">
                  {content.localContext.heading}
                </h2>
                {content.localContext.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="text-lg text-muted-foreground leading-relaxed">
                    {paragraph}
                  </p>
                ))}
              </section>

              <section className="space-y-6">
                <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground">
                  Why {content.name} families call an interventionist
                </h2>
                <ul className="grid md:grid-cols-2 gap-4">
                  {content.situations.map((item) => (
                    <li key={item} className="flex gap-3 rounded-xl border border-border/60 bg-card p-5">
                      <Users className="w-5 h-5 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                      <span className="text-muted-foreground leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="space-y-6">
                <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground">
                  How Matt Brown works with families in {content.name}
                </h2>
                <p className="text-lg text-muted-foreground leading-relaxed">
                  Matt Brown is a Certified Intervention Professional (CIP) with more than 20 years of experience and his own long-term recovery.
                  He is based in Oregon and works with {placeLabel} families by phone, Zoom and in person
                  {isCanada ? ", travelling to Canada for the intervention itself when the family needs him there." : ", travelling to the family for the intervention itself when that is the right call."}
                </p>
                <ol className="grid gap-5">
                  {steps(content.name).map((step, index) => (
                    <li key={step.title} className="rounded-2xl border border-border/60 bg-card p-6 md:p-7">
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 rounded-full bg-primary/10 text-primary font-semibold flex items-center justify-center shrink-0">
                          {index + 1}
                        </div>
                        <div>
                          <h3 className="text-xl font-semibold text-foreground mb-2 flex items-center gap-2">
                            <step.icon className="w-5 h-5 text-primary" aria-hidden="true" />
                            {step.title}
                          </h3>
                          <p className="text-muted-foreground leading-relaxed">{step.body}</p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="space-y-5">
                <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground">
                  {content.careAndLogistics.heading}
                </h2>
                {content.careAndLogistics.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="text-lg text-muted-foreground leading-relaxed">
                    {paragraph}
                  </p>
                ))}
              </section>

              <section className="space-y-5">
                <h2 className="font-serif text-2xl md:text-3xl font-bold text-foreground">
                  Communities served around {content.name}
                </h2>
                <p className="text-muted-foreground leading-relaxed">
                  Families in and around {placeLabel} work with Matt from wherever they live, including:
                </p>
                <ul className="flex flex-wrap gap-2">
                  {content.communities.map((community) => (
                    <li key={community} className="px-3 py-1.5 rounded-full border border-border bg-background text-sm text-foreground">
                      {community}
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-2xl border border-primary/20 bg-primary/5 p-6 md:p-8 space-y-4">
                <h2 className="font-serif text-2xl md:text-3xl font-bold text-foreground">
                  What intervention help costs{isCanada ? " (USD)" : ""}
                </h2>
                <ul className="space-y-2 text-muted-foreground leading-relaxed list-disc pl-5">
                  <li>Free 15-minute confidential consultation.</li>
                  <li>Crisis coaching session: $150 for 60 minutes.</li>
                  <li>Family Readiness Intensive: $2,500 (90 minutes plus 7 days of follow-up support).</li>
                  <li>Full professional intervention: typically $7,500 to $9,500, plus travel.</li>
                </ul>
                <p className="text-muted-foreground leading-relaxed">
                  Intervention services are usually not covered by insurance, but treatment often is, and Matt helps families find programs that accept their
                  {isCanada ? " coverage or fit their budget." : " insurance."}{" "}
                  <Link to="/intervention-cost" className="text-primary underline underline-offset-4">
                    See the full cost breakdown
                  </Link>
                  .
                </p>
              </section>

              {content.spanishCallout && (
                <section className="rounded-2xl border border-border/60 bg-card p-6 md:p-8 space-y-3" lang="es">
                  <h2 className="font-serif text-2xl font-bold text-foreground">Ayuda en español</h2>
                  <p className="text-muted-foreground leading-relaxed">
                    Matt habla español con fluidez. Las familias de {content.name} pueden llamar a la línea en español al{" "}
                    <a href="tel:+14582988011" className="text-primary underline underline-offset-4">(458) 298-8011</a>{" "}
                    o leer más en{" "}
                    <Link to="/es" hrefLang="es" className="text-primary underline underline-offset-4">nuestra página en español</Link>.
                  </p>
                </section>
              )}

              <section className="space-y-6">
                <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground">
                  Questions {content.name} families ask
                </h2>
                <div className="space-y-5">
                  {content.faqs.map((faq) => (
                    <div key={faq.question} className="rounded-2xl border border-border/60 bg-card p-6">
                      <h3 className="text-lg font-semibold text-foreground mb-2">{faq.question}</h3>
                      <p className="text-muted-foreground leading-relaxed">{faq.answer}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="grid gap-8 md:grid-cols-2">
                <div>
                  <h2 className="text-xl font-bold text-foreground mb-4">Help by situation</h2>
                  <ul className="space-y-2">
                    {topicLinks.map((link) => (
                      <li key={link.path}>
                        <Link to={link.path} className="inline-flex items-center gap-2 text-primary hover:underline underline-offset-4">
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h2 className="text-xl font-bold text-foreground mb-4">Nearby and related</h2>
                  <ul className="space-y-2">
                    {content.related.map((link) => (
                      <li key={link.path}>
                        <Link to={link.path} className="inline-flex items-center gap-2 text-primary hover:underline underline-offset-4">
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              <aside className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5" aria-label="Emergency help">
                <ShieldAlert className="w-5 h-5 text-destructive mt-0.5 shrink-0" aria-hidden="true" />
                <p className="text-sm text-foreground leading-relaxed">
                  Freedom Interventions is not an emergency service. If someone in {content.name} may be overdosing or is in immediate danger, call 911.
                  For a suicidal crisis, call or text 988.
                </p>
              </aside>
            </div>
          </div>
        </section>

        <section className="py-16 bg-primary/5">
          <div className="container mx-auto px-6 text-center">
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground mb-5">
              Talk with an interventionist about your {content.name} family
            </h2>
            <p className="text-lg text-muted-foreground mb-8 max-w-2xl mx-auto leading-relaxed">
              The first conversation is free and confidential. You do not need the whole family on board yet, and your loved one does not need to know you called.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button size="lg" className="text-lg" asChild>
                <Link to="/book">
                  <Calendar className="w-5 h-5 mr-2" aria-hidden="true" />
                  Book a Free Consultation
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="text-lg" asChild>
                <a href="tel:+14582988000">
                  <Phone className="w-5 h-5 mr-2" aria-hidden="true" />
                  Call (458) 298-8000
                </a>
              </Button>
            </div>
          </div>
        </section>

        <LocationLinks currentLocation={content.name} locationType="city" parentState={content.regionName} />
      </main>
      <Footer />
    </div>
  );
};

export default LocalInterventionPage;
