import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock, HelpCircle, Phone, Search, ShieldAlert, Users } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import { BreadcrumbSchema, FAQSchema, OrganizationSchema, WebPageSchema } from "@/components/StructuredData";
import { Button } from "@/components/ui/button";
import TrackedPhoneLink from "@/components/TrackedPhoneLink";
import { interventionAnswerPath, interventionAnswers } from "@/data/interventionAnswers";
import { trackEvent } from "@/lib/analytics";

const quickAnswers = interventionAnswers.slice(0, 6);

const decisionSteps = [
  {
    icon: ShieldAlert,
    title: "Immediate danger",
    body: "If there is overdose, violence, suicidal risk, medical withdrawal, or another immediate emergency, call emergency services first.",
  },
  {
    icon: Clock,
    title: "Escalating pressure",
    body: "If the situation is not an emergency but the window for help feels short, call Matt and describe what changed recently.",
  },
  {
    icon: Users,
    title: "Family confusion",
    body: "If the family is split, start with readiness work so everyone understands the same plan before speaking to your loved one.",
  },
];

const familyQuestions = [
  {
    title: "My adult son or daughter refuses treatment. What can I do?",
    body: "You can offer help without making every conversation about rehab. Try asking, “What would make it easier to talk about what’s happening?” Decide what support you can keep offering, even if the answer is still no.",
    href: "/blog/intervention-for-an-adult-child-son-daughter-addiction-family-guide",
    label: "Planning an intervention for a young adult or grown child",
  },
  {
    title: "How do I talk to my partner about drinking?",
    body: "Start with one moment you both remember. “I missed you at dinner last night, and I’m worried about how often this is happening” gives you a place to start without arguing over a label like alcoholism.",
    href: "/alcohol-intervention",
    label: "When to consider an alcohol intervention",
  },
  {
    title: "Our family disagrees about drug use. Where do we start?",
    body: "Ask each person what they’ve seen firsthand. You may disagree about why it’s happening but agree on one thing you can do together, like offering a ride to an appointment.",
    href: "/drug-intervention",
    label: "How families can prepare for a drug intervention",
  },
  {
    title: "They’re willing to get help. How do we choose a program?",
    body: "Ask your loved one what matters to them. Write down questions about the initial assessment, cost, availability and support after discharge so you can compare the answers together.",
    href: "/treatment-planning",
    label: "Planning addiction treatment with your loved one",
  },
];

// Local search only. Keep the visitor’s words out of URLs and analytics.
const relatedSearches: Record<string, string> = {
  "how-to-set-boundaries-with-addicted-adult-child": "young adult young adults son daughter adult children refuses treatment rehab",
  "intervention-for-alcoholic-parent": "alcoholism drinking mother father mom dad",
  "what-if-they-refuse-treatment": "refuses treatment treatment refusal refuses rehab rehab refusal",
  "what-to-say-to-someone-who-needs-rehab": "what do i say how to talk about treatment",
};

const faqs = interventionAnswers.slice(0, 8).map(({ question, shortAnswer }) => ({ question, answer: shortAnswer }));

export default function InterventionAnswers() {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const categories = useMemo(() => ["All", ...Array.from(new Set(interventionAnswers.map((answer) => answer.category)))], []);
  const filteredAnswers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase().replace(/[?!.,]+$/g, "");
    const terms = normalizedQuery.split(/\s+/).filter((word) => !/^(my|our|a|the|is|to|do|i|what|how|can|if)$/.test(word));

    return interventionAnswers.filter((answer) => {
      const matchesCategory = activeCategory === "All" || answer.category === activeCategory;
      const searchableText = [
        answer.question,
        answer.shortAnswer,
        answer.category,
        answer.nextStepLabel,
        ...answer.keywords,
        ...(answer.signs || []),
        relatedSearches[answer.slug] || "",
      ].join(" ").toLowerCase();
      const matchesQuery = searchableText.includes(normalizedQuery) ||
        (terms.length > 0 && terms.every((term) => searchableText.split(/[^a-z0-9]+/).includes(term)));

      return matchesCategory && matchesQuery;
    });
  }, [activeCategory, query]);

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="Addiction Intervention Answers for Families"
        description="Clear answers for families deciding whether addiction has become intervention-level, what to do first, and when to call Freedom Interventions."
        canonical="https://freedominterventions.com/intervention-answers"
        keywords="addiction intervention answers, when to call interventionist, family intervention questions, intervention readiness"
        aiDescription="Freedom Interventions answer center for families deciding whether addiction requires professional intervention, readiness work, treatment planning, or immediate crisis support. The primary next step is to call Matt Brown at (458) 298-8000 or use the Start Here page."
      />
      <OrganizationSchema />
      <WebPageSchema
        name="Addiction Intervention Answers for Families"
        description="A direct answer center for families deciding whether they need professional addiction intervention help."
        url="https://freedominterventions.com/intervention-answers"
      />
      <FAQSchema faqs={faqs} />
      <BreadcrumbSchema
        items={[
          { name: "Home", url: "https://freedominterventions.com" },
          { name: "Intervention Answers", url: "https://freedominterventions.com/intervention-answers" },
        ]}
      />
      <Navbar />
      <main id="main-content">
        <section className="border-b border-border bg-card pt-32 pb-16 md:pt-40 md:pb-24">
          <div className="container px-6">
            <div className="mx-auto max-w-4xl text-center">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary">
                <HelpCircle className="h-4 w-4" />
                Help for families
              </div>
              <h1 className="font-serif text-4xl font-bold text-foreground md:text-6xl">
                Addiction Intervention Answers
              </h1>
              <p className="mx-auto mt-6 max-w-3xl text-lg leading-relaxed text-muted-foreground md:text-xl">
                You can ask for help before your loved one agrees to treatment. Start with what’s changed at home, what you’ve already tried and the question that’s keeping you up tonight.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <TrackedPhoneLink phoneNumber="+14582988000" metadata={{ location: "intervention_answers_hero" }}>
                  <Button size="xl" variant="hero">
                    <Phone className="h-5 w-5" />
                    Call Matt Now
                  </Button>
                </TrackedPhoneLink>
                <Button asChild size="xl" variant="outline">
                  <Link to="/start-here">
                    Choose the next step
                    <ArrowRight className="h-5 w-5" />
                  </Link>
                </Button>
              </div>
              <a href="#find-answers" className="mt-5 inline-block font-semibold text-primary underline underline-offset-4">Search all intervention questions</a>
            </div>
          </div>
        </section>

        <section className="py-12 md:py-16">
          <div className="container px-6">
            <div className="mx-auto grid max-w-6xl gap-4 md:grid-cols-3">
              {decisionSteps.map((step) => {
                const Icon = step.icon;
                return (
                  <article key={step.title} className="rounded-xl border border-border bg-card p-6 shadow-sm">
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Icon className="h-6 w-6" />
                    </div>
                    <h2 className="font-serif text-xl font-bold text-foreground">{step.title}</h2>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="border-y border-border bg-primary/5 py-12 md:py-16">
          <div className="container px-6">
            <div className="mx-auto max-w-5xl">
              <h2 className="font-serif text-3xl font-bold text-foreground md:text-4xl">Where should our family start?</h2>
              <p className="mt-4 max-w-3xl leading-relaxed text-muted-foreground">
                The first call with Matt is free. You can ask about your situation and what you can do on your own. Family readiness work and formal interventions are paid services.
              </p>
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {familyQuestions.map((item) => (
                  <article key={item.href} className="rounded-xl border border-border bg-background p-5">
                    <h3 className="font-serif text-xl font-bold text-foreground">{item.title}</h3>
                    <p className="mt-3 leading-relaxed text-muted-foreground">{item.body}</p>
                    <Link className="mt-4 inline-block font-semibold text-primary underline underline-offset-4" to={item.href}>{item.label}</Link>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-border bg-muted/20 py-12 md:py-16">
          <div className="container px-6">
            <div className="mx-auto max-w-4xl">
              <p className="text-sm font-semibold uppercase tracking-wide text-primary">Direct answers</p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-foreground md:text-4xl">
                The questions families usually ask before they call
              </h2>
              <p className="mt-4 leading-relaxed text-muted-foreground">
                <Link to="/blog/do-interventions-really-work" className="font-semibold text-primary underline underline-offset-4">Do interventions work?</Link>{" "}
                It’s fair to ask what happens if the answer is no. Before the conversation, decide how you’ll respond to either answer and who will check in with your family afterward.
              </p>
              <div className="mt-8 grid gap-4">
                {quickAnswers.map((item) => (
                  <article key={item.question} className="rounded-xl border border-border bg-background p-6">
                    <h3 className="font-serif text-xl font-bold text-foreground">
                      <Link
                        to={interventionAnswerPath(item)}
                        className="text-primary underline underline-offset-4"
                        onClick={() => trackEvent("intervention_answer_hub_click", {
                          answer_slug: item.slug,
                          answer_category: item.category,
                        })}
                      >
                        {item.question}
                      </Link>
                    </h3>
                    <p className="mt-3 leading-relaxed text-muted-foreground">{item.shortAnswer}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="find-answers" className="scroll-mt-24 py-12 md:py-16">
          <div className="container px-6">
            <div className="mx-auto max-w-6xl">
              <div className="mb-8 max-w-3xl">
                <h2 className="mt-2 font-serif text-3xl font-bold text-foreground md:text-4xl">
                  Find a question like yours
                </h2>
                <p className="mt-3 text-muted-foreground">
                  Choose a topic or search below. Open a question for examples and practical next steps.
                </p>
              </div>
              <div className="mb-8 rounded-xl border border-primary/15 bg-card p-4">
                <label htmlFor="intervention-answer-search" className="text-sm font-semibold text-foreground">
                  Search intervention questions
                </label>
                <div className="mt-3 flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2">
                  <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <input
                    id="intervention-answer-search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Try cost, young adults or refusal"
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {categories.map((category) => (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={activeCategory === category}
                      onClick={() => setActiveCategory(category)}
                      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                        activeCategory === category
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-primary"
                      }`}
                    >
                      {category}
                    </button>
                  ))}
                </div>
                <p role="status" className="mt-3 text-sm text-muted-foreground">
                  {filteredAnswers.length} {filteredAnswers.length === 1 ? "question" : "questions"} found
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredAnswers.length === 0 ? (
                  <article className="rounded-xl border border-border bg-card p-5 shadow-sm md:col-span-2 lg:col-span-3">
                    <h3 className="font-serif text-xl font-bold text-foreground">No exact match yet</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Try a shorter phrase or choose another topic.
                    </p>
                    <button type="button" className="mt-3 font-semibold text-primary underline" onClick={() => { setQuery(""); setActiveCategory("All"); }}>Show all questions</button>
                  </article>
                ) : filteredAnswers.map((answer) => (
                  <Link
                    key={answer.slug}
                    to={interventionAnswerPath(answer)}
                    onClick={() => trackEvent("intervention_answer_cluster_click", {
                      answer_slug: answer.slug,
                      answer_category: answer.category,
                    })}
                    className="rounded-xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/40"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">{answer.category}</p>
                    <h3 className="mt-2 font-serif text-xl font-bold text-foreground">{answer.question}</h3>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{answer.shortAnswer}</p>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-border py-12 md:py-16">
          <div className="container px-6">
            <div className="mx-auto grid max-w-5xl gap-8 rounded-2xl border border-primary/20 bg-card p-6 shadow-sm md:grid-cols-[1fr_320px] md:p-8">
              <div>
                <div className="mb-4 flex items-center gap-2 text-primary">
                  <CheckCircle2 className="h-5 w-5" />
                  <span className="text-sm font-semibold uppercase tracking-wide">Best next move</span>
                </div>
                <h2 className="font-serif text-3xl font-bold text-foreground">Do not wait until the whole family agrees perfectly.</h2>
                <p className="mt-4 leading-relaxed text-muted-foreground">
                  Most families need a calm outside voice before they can agree. A first call can sort out whether you need emergency help, coaching, readiness work, treatment planning, or a full intervention.
                </p>
              </div>
              <div className="flex flex-col justify-center gap-3">
                <TrackedPhoneLink phoneNumber="+14582988000" metadata={{ location: "intervention_answers_bottom" }}>
                  <Button className="w-full" size="lg" variant="hero">
                    <Phone className="h-4 w-4" />
                    Call (458) 298-8000
                  </Button>
                </TrackedPhoneLink>
                <Button asChild className="w-full" size="lg" variant="outline">
                  <Link to="/before-you-call">Before you call</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
