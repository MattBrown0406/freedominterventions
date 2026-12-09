import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Calendar, Phone, ShieldAlert } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import BreadcrumbNav from "@/components/BreadcrumbNav";
import WhatsAppChatButton from "@/components/WhatsAppChatButton";
import { Button } from "@/components/ui/button";
import {
  BreadcrumbSchema,
  FAQSchema,
  ServiceSchema,
  SpeakableSchema,
} from "@/components/StructuredData";
import type { TopicHubContent } from "@/data/topicHubs/types";

const SITE = "https://freedominterventions.com";

interface Props {
  content: TopicHubContent;
}

const TopicHubPage = ({ content }: Props) => {
  const url = `${SITE}${content.path}`;

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title={content.title}
        description={content.description}
        canonical={url}
        keywords={content.keywords}
      />
      <ServiceSchema
        name={content.serviceName}
        description={content.description}
        url={url}
        serviceType={content.serviceType}
      />
      <SpeakableSchema
        name={content.h1}
        description={content.description}
        url={url}
        speakableSelectors={["h1", ".speakable-content"]}
      />
      <FAQSchema faqs={content.faqs} />
      <BreadcrumbSchema
        items={[
          { name: "Home", url: SITE },
          { name: content.breadcrumbName, url },
        ]}
      />
      <Navbar />
      <BreadcrumbNav items={[{ name: content.breadcrumbName, href: content.path }]} />
      <main id="main-content">
        <section className="pt-10 pb-14 md:pb-20 bg-gradient-to-b from-primary/10 to-background">
          <div className="container mx-auto px-6">
            <div className="max-w-4xl mx-auto text-center">
              <p className="text-primary uppercase tracking-[0.18em] text-sm font-semibold mb-4">{content.eyebrow}</p>
              <h1 className="font-serif text-4xl md:text-5xl font-bold text-foreground mb-6 leading-tight">{content.h1}</h1>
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
            </div>
          </div>
        </section>

        <section className="py-14 md:py-20">
          <div className="container mx-auto px-6">
            <div className="max-w-4xl mx-auto space-y-14">
              <section className="rounded-2xl border border-primary/25 bg-primary/5 p-6 md:p-8" aria-labelledby="short-answer">
                <h2 id="short-answer" className="font-serif text-2xl md:text-3xl font-bold text-foreground mb-3">
                  {content.shortAnswer.question}
                </h2>
                <p className="speakable-content text-lg text-foreground leading-relaxed">{content.shortAnswer.answer}</p>
              </section>

              {content.sections.map((section) => (
                <section key={section.heading} className="space-y-5">
                  <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground">{section.heading}</h2>
                  {section.paragraphs?.map((paragraph) => (
                    <p key={paragraph} className="text-lg text-muted-foreground leading-relaxed">{paragraph}</p>
                  ))}
                  {section.bullets && (
                    <ul className="grid gap-3 md:grid-cols-2">
                      {section.bullets.map((bullet) => (
                        <li key={bullet} className="rounded-xl border border-border/60 bg-card p-4 text-muted-foreground leading-relaxed">
                          {bullet}
                        </li>
                      ))}
                    </ul>
                  )}
                  {section.steps && (
                    <ol className="grid gap-4">
                      {section.steps.map((step, index) => (
                        <li key={step.title} className="rounded-2xl border border-border/60 bg-card p-6">
                          <div className="flex items-start gap-4">
                            <div className="w-10 h-10 rounded-full bg-primary/10 text-primary font-semibold flex items-center justify-center shrink-0">
                              {index + 1}
                            </div>
                            <div>
                              <h3 className="text-xl font-semibold text-foreground mb-2">{step.title}</h3>
                              <p className="text-muted-foreground leading-relaxed">{step.body}</p>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                  {section.links && (
                    <ul className="space-y-2">
                      {section.links.map((link) => (
                        <li key={link.path}>
                          <Link to={link.path} className="inline-flex items-center gap-2 text-primary hover:underline underline-offset-4">
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                            {link.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}

              <section className="space-y-6">
                <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground">Frequently asked questions</h2>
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
                  <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-primary" aria-hidden="true" />
                    Guides for families
                  </h2>
                  <ul className="space-y-2">
                    {content.guides.map((link) => (
                      <li key={link.path}>
                        <Link to={link.path} className="inline-flex items-start gap-2 text-primary hover:underline underline-offset-4">
                          <ArrowRight className="w-4 h-4 mt-1 shrink-0" aria-hidden="true" />
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h2 className="text-xl font-bold text-foreground mb-4">Related help</h2>
                  <ul className="space-y-2">
                    {content.related.map((link) => (
                      <li key={link.path}>
                        <Link to={link.path} className="inline-flex items-start gap-2 text-primary hover:underline underline-offset-4">
                          <ArrowRight className="w-4 h-4 mt-1 shrink-0" aria-hidden="true" />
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
                  Freedom Interventions is not an emergency service. If someone may be overdosing, is having a seizure or is in immediate danger, call 911.
                  For a suicidal crisis in the US or Canada, call or text 988.
                </p>
              </aside>
            </div>
          </div>
        </section>

        <section className="py-16 bg-primary/5">
          <div className="container mx-auto px-6 text-center">
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground mb-5">{content.ctaHeading}</h2>
            <p className="text-lg text-muted-foreground mb-8 max-w-2xl mx-auto leading-relaxed">{content.ctaBody}</p>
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
            <p className="mt-5 text-sm text-muted-foreground">
              Matt Brown personally returns calls and messages within 4 hours, unless he is with a family during an intervention.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default TopicHubPage;
