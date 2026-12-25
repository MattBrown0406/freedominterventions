import { useParams, Link, Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import DOMPurify from "dompurify";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import ShareButtons from "@/components/ShareButtons";
import { Calendar, ArrowLeft, Phone } from "lucide-react";
import TrackedPhoneLink from "@/components/TrackedPhoneLink";
import { supabase } from "@/integrations/supabase/client";
import { legacyBlogSlugRedirects } from "@/lib/legacyRedirects";
import { articleHtml } from "@/lib/articleHtml";
import NotFound from "./NotFound";
import { ArticleSchema, BreadcrumbSchema } from "@/components/StructuredData";
import OptimizedImage from "@/components/OptimizedImage";
import FamilyBridgeBanner from "@/components/FamilyBridgeBanner";
import MondayMeetingInvite from "@/components/MondayMeetingInvite";
import MattArticleNote from "@/components/MattArticleNote";
import { mattNotes, splitForNote } from "@/lib/mattNotes";
import AppStoreBadge from "@/components/AppStoreBadge";
import { Button } from "@/components/ui/button";

type GscPostOptimization = {
  title: string;
  description: string;
  directAnswerHeading: string;
  directAnswer: string;
  ctaText: string;
};

const gscPostOptimizations: Record<string, GscPostOptimization> = {
  "video-games-social-media-dopamine-addiction": {
    title: "Video Game, Screen & Social Media Addiction Help for Families",
    description:
      "Worried your loved one is trapped in gaming, scrolling, or dopamine-driven screen use? Learn the warning signs, family boundaries, and next step.",
    directAnswerHeading: "When gaming or scrolling starts looking like addiction",
    directAnswer:
      "Video game, screen, and social media addiction becomes a family problem when use keeps going despite lost sleep, school or work decline, isolation, rage when access is limited, secrecy, or repeated failed promises to cut back. The next step is not just taking the device away. The family needs one calm plan: name the pattern, set boundaries that can actually be held, and get professional support when daily functioning is being damaged.",
    ctaText: "If gaming, scrolling, or dopamine-seeking behavior is taking over your home, Matt Brown can help your family sort out whether coaching, treatment planning, FamilyBridge support, or a structured intervention is the right next step.",
  },
  "social-media-addiction-help-for-families": {
    title: "Social Media Addiction Help for Families | Freedom Interventions",
    description:
      "Is scrolling, phone use, or dopamine-driven social media behavior damaging your family? Learn warning signs and practical next steps from Matt Brown.",
    directAnswerHeading: "What families should watch for with social media addiction",
    directAnswer:
      "Social media addiction is not measured by screen time alone. It becomes serious when use is compulsive, responsibilities are being neglected, relationships are deteriorating, or the person becomes anxious, angry, or secretive when access is limited. Families need calm structure, not endless arguments over the phone.",
    ctaText: "If social media use has become a family crisis, a consultation can help you decide whether coaching, therapy, treatment, or a structured intervention is appropriate.",
  },
  "compulsive-shopping-addiction-family-guide": {
    title: "Shopping & Spending Addiction: Help for Families",
    description:
      "Worried about hidden purchases or mounting debt? Learn family boundaries for compulsive spending and book a confidential consultation with Matt Brown.",
    directAnswerHeading: "How to deal with spending addiction in the family",
    directAnswer:
      "Start by protecting the household from more financial damage: stop secretly covering debts, separate vulnerable accounts where appropriate, document the pattern, and have one calm conversation focused on facts and next steps. Compulsive spending often needs therapy, financial counseling, and support for anxiety, depression, ADHD, trauma, or other addictions underneath the behavior.",
    ctaText: "If the spending is creating debt, secrecy, or repeated broken promises, Matt Brown can help your family decide whether a structured intervention, family coaching, or FamilyBridge support is the right next step.",
  },
  "day-trading-crypto-addiction-help-for-families": {
    title: "Day Trading & Crypto Addiction: Help for Families",
    description:
      "Hidden trading losses or broken promises to stop? Learn how to protect family finances, set boundaries, and ask Matt Brown about the next step.",
    directAnswerHeading: "What should families do about compulsive trading?",
    directAnswer:
      "Focus on the harm, not on debating investments. Secrecy, borrowing to chase losses, and repeated failed attempts to stop are reasons to seek an assessment from a qualified mental health professional. Start by documenting what you have observed, protecting money needed for household essentials, and getting financial or legal advice before changing shared accounts. You can offer help finding care without agreeing to fund more trading.",
    ctaText: "Book a confidential consultation with Matt Brown to discuss family boundaries and whether coaching or a structured intervention is appropriate when your loved one refuses help. For day-to-day communication support, download FamilyBridge below; it does not replace clinical care or financial advice.",
  },
  "kratom-addiction-warning-signs-families": {
    title: "Kratom Addiction Warning Signs & Family Help | Freedom Interventions",
    description:
      "Worried about kratom addiction, withdrawal, secrecy, or escalating use? Learn the warning signs and what families should do next.",
    directAnswerHeading: "What families should do about kratom addiction",
    directAnswer:
      "Kratom addiction becomes a family concern when use is secretive, escalating, tied to withdrawal, damaging work or relationships, or being used to avoid opioid, alcohol, anxiety, or depression symptoms. Families should stop minimizing it as just a supplement, document the pattern, avoid rescuing away consequences, and get guidance if the person cannot cut back or refuses help.",
    ctaText: "If kratom use is creating withdrawal, deception, financial stress, or repeated failed promises to stop, Matt Brown can help your family decide whether treatment planning, coaching, or an intervention is appropriate.",
  },
  "why-professional-interventions-work": {
    title: "Professional Interventions: Why They Work | Freedom Interventions",
    description:
      "Learn how professional interventions align families, prepare treatment, reduce conflict, and create a clear next step when a loved one refuses help.",
    directAnswerHeading: "Why professional interventions work",
    directAnswer:
      "A professional intervention replaces repeated arguments and last-minute decisions with assessment, family alignment, a prepared treatment plan, and clear boundaries. The goal is not to shame or ambush someone. It is to help the family speak with one compassionate, consistent voice and make treatment immediately available if the person accepts help.",
    ctaText: "If private conversations keep ending in promises, bargaining, or refusal, the next step is a confidential consultation with Matt Brown to assess risk, family readiness, and whether an intervention is appropriate.",
  },
};

const familyBridgeFitSlugs = new Set([
  "video-games-social-media-dopamine-addiction",
  "social-media-addiction-help-for-families",
  "compulsive-shopping-addiction-family-guide",
  "day-trading-crypto-addiction-help-for-families",
  "kratom-addiction-warning-signs-families",
  "addicted-family-member-stealing-what-to-do",
]);

// The article is already in the HTML this document arrived with. Keep it on screen while
// the live copy loads, instead of swapping readable text for grey placeholder bars.
// Read once, before React replaces the page; empty for in-app navigation.
const prebuiltArticle = typeof document === "undefined" ? null : (() => {
  const main = document.querySelector("#root main[data-initial-blog-main]");
  return main ? { path: window.location.pathname.replace(/\/+$/, ""), html: main.outerHTML } : null;
})();

const BlogPost = () => {
  const { slug } = useParams<{ slug: string }>();
  const canonicalSlug = slug ? legacyBlogSlugRedirects[slug] || slug : "";

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["blog-post", canonicalSlug],
    enabled: !!canonicalSlug,
    queryFn: async () => {
      const { data: post, error: postError } = await supabase
        .from("blog_posts")
        .select("*")
        .eq("slug", canonicalSlug)
        .eq("published", true)
        .maybeSingle();

      if (postError) throw postError;
      if (!post) return { post: null, relatedPosts: [] };

      const relatedQuery = supabase
        .from("blog_posts")
        .select("id, slug, title, excerpt, image_url, category, published_at")
        .eq("published", true)
        .neq("slug", post.slug)
        .eq("category", post.category)
        .order("published_at", { ascending: false })
        .limit(3);

      const { data: initialRelatedPosts, error: relatedError } = await relatedQuery;
      let relatedPosts = initialRelatedPosts;
      if (relatedError) throw relatedError;

      if (!relatedPosts || relatedPosts.length < 3) {
        const { data: fallbackPosts, error: fallbackError } = await supabase
          .from("blog_posts")
          .select("id, slug, title, excerpt, image_url, category, published_at")
          .eq("published", true)
          .neq("slug", post.slug)
          .order("published_at", { ascending: false })
          .limit(3);

        if (fallbackError) throw fallbackError;
        relatedPosts = fallbackPosts || [];
      }

      return { post, relatedPosts: relatedPosts || [] };
    },
  });

  const post = data?.post;
  const relatedPosts = data?.relatedPosts || [];

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  if (slug && legacyBlogSlugRedirects[slug]) {
    return <Navigate to={`/blog/${legacyBlogSlugRedirects[slug]}`} replace />;
  }

  if (isLoading && prebuiltArticle?.path === `/blog/${slug}`) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div dangerouslySetInnerHTML={{ __html: prebuiltArticle.html }} />
        <Footer />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-32 pb-24">
          <div className="container px-6">
            <div className="max-w-3xl mx-auto animate-pulse">
              <div className="h-8 bg-muted rounded w-3/4 mb-4"></div>
              <div className="h-4 bg-muted rounded w-1/4 mb-8"></div>
              <div className="space-y-4">
                <div className="h-4 bg-muted rounded w-full"></div>
                <div className="h-4 bg-muted rounded w-full"></div>
                <div className="h-4 bg-muted rounded w-3/4"></div>
              </div>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background">
        <SEOHead
          title="Article Temporarily Unavailable | Freedom Interventions"
          description="This article could not be loaded right now. Please try again."
          noindex={true}
        />
        <Navbar />
        <main id="main-content" className="pt-36 pb-24">
          <div className="container px-6">
            <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-8 text-center">
              <h1 className="font-serif text-3xl font-bold text-foreground mb-4">
                We couldn't load this article
              </h1>
              <p className="text-muted-foreground mb-6">
                The page may be temporarily unavailable. Try loading it again rather than losing the article you requested.
              </p>
              <Button onClick={() => void refetch()} disabled={isFetching}>
                {isFetching ? "Trying again…" : "Try again"}
              </Button>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!post) {
    // Render the 404 at the requested URL so Analytics retains the missing path
    // instead of collapsing every missing article into a generic /404 row.
    return <NotFound />;
  }

  const imageUrl = post.image_url
    ? (post.image_url.startsWith("http") ? post.image_url : `https://freedominterventions.com${post.image_url}`)
    : "https://freedominterventions.com/favicon.jpeg";
  const gscOptimization = gscPostOptimizations[post.slug];
  const displayTitle = gscOptimization?.title || post.title;
  const displayDescription = gscOptimization?.description || post.excerpt;
  const showFamilyBridgeCta = familyBridgeFitSlugs.has(post.slug);
  const bodyHtml = DOMPurify.sanitize(articleHtml(post.content, legacyBlogSlugRedirects));
  const mattNote = mattNotes[post.slug];
  const noteSplit = mattNote ? splitForNote(bodyHtml, mattNote) : null;

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title={displayTitle}
        description={displayDescription}
        canonical={`https://freedominterventions.com/blog/${post.slug}`}
        type="article"
        image={imageUrl}
        imageAlt={`${post.title} - Freedom Interventions blog`}
        keywords={`${post.category}, addiction intervention, family support, recovery`}
        publishedTime={post.published_at || post.created_at}
        modifiedTime={post.updated_at}
        section={post.category}
      />
      <ArticleSchema
        title={displayTitle}
        description={displayDescription}
        datePublished={post.published_at || post.created_at}
        dateModified={post.updated_at}
        image={imageUrl}
        url={`https://freedominterventions.com/blog/${post.slug}`}
      />
      <BreadcrumbSchema
        items={[
          { name: "Home", url: "https://freedominterventions.com" },
          { name: "Blog", url: "https://freedominterventions.com/blog" },
          { name: displayTitle, url: `https://freedominterventions.com/blog/${post.slug}` },
        ]}
      />

      <Navbar />

      <main id="main-content">
      <section className="relative pt-32 pb-16 bg-card">
        <div className="container px-6">
          <div className="max-w-3xl mx-auto">
            <Link to="/blog" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-6">
              <ArrowLeft className="w-4 h-4" />
              Back to Blog
            </Link>
            <h1 className="font-serif text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6 leading-tight">{displayTitle}</h1>
            <div className="flex flex-wrap items-center gap-4 text-muted-foreground mb-6">
              <span>By <Link to="/interventionist" className="font-medium text-foreground hover:text-primary">Matt Brown</Link>, Certified Intervention Professional</span>
              <span className="flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                {formatDate(post.published_at)}
              </span>
              {post.updated_at && post.updated_at !== post.published_at && (
                <span>Updated {formatDate(post.updated_at)}</span>
              )}
              <span className="inline-block px-3 py-1 text-xs font-medium bg-primary/10 text-primary rounded-full">{post.category}</span>
            </div>
            <ShareButtons url={window.location.href} title={displayTitle} description={displayDescription} slug={post.slug} />
          </div>
        </div>
      </section>

      {post.image_url && (
        <section className="py-8">
          <div className="container px-6">
            <div className="max-w-4xl mx-auto">
              <OptimizedImage src={post.image_url} alt={post.title} className="w-full h-auto rounded-2xl shadow-lg aspect-video" width={1344} height={768} priority={true} />
            </div>
          </div>
        </section>
      )}

      <section className="py-12 md:py-16">
        <div className="container px-6">
          <article className="max-w-3xl mx-auto prose prose-lg prose-slate dark:prose-invert">
            {gscOptimization && (
              <aside className="not-prose mb-8 rounded-2xl border border-primary/20 bg-primary/5 p-6 md:p-8">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary mb-3">Direct answer for families</p>
                <h2 className="font-serif text-2xl md:text-3xl font-bold text-foreground mb-3">{gscOptimization.directAnswerHeading}</h2>
                <p className="text-muted-foreground leading-relaxed mb-4">{gscOptimization.directAnswer}</p>
                <p className="text-foreground font-medium leading-relaxed mb-5">{gscOptimization.ctaText}</p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Link to="/book-intervention-consultation?type=consultation#booking" className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
                    Book a confidential consultation
                  </Link>
                  <TrackedPhoneLink phoneNumber="+14582988000" metadata={{ location: "blog_post_gsc_aside" }} className="inline-flex items-center justify-center rounded-full border border-primary/30 px-5 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/10">
                    Call (458) 298-8000
                  </TrackedPhoneLink>
                </div>
                {showFamilyBridgeCta && (
                  <div className="mt-6 rounded-xl border border-border/60 bg-background/80 p-4">
                    <p className="text-sm font-medium text-foreground mb-3">
                      Need help with boundaries, enabling, or what to say next today? Use FamilyBridge as the practical support step while your family decides whether to call.
                    </p>
                    <AppStoreBadge height={42} />
                  </div>
                )}
              </aside>
            )}
            {mattNote && noteSplit ? (
              <>
                <div className="article-body text-foreground leading-relaxed" dangerouslySetInnerHTML={{ __html: noteSplit[0] }} />
                <MattArticleNote note={mattNote} />
                <div className="article-body text-foreground leading-relaxed" dangerouslySetInnerHTML={{ __html: noteSplit[1] }} />
              </>
            ) : (
              <div className="article-body text-foreground leading-relaxed" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
            )}
          </article>
        </div>
      </section>

      {showFamilyBridgeCta && <FamilyBridgeBanner />}

      <section className="py-16 bg-card">
        <div className="container px-6">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="font-serif text-2xl md:text-3xl font-bold text-foreground mb-4">Need Help for Your Family?</h2>
            <p className="text-muted-foreground mb-8">If you're struggling with a loved one's addiction, Matt can help you understand the situation and map out the next step.</p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <TrackedPhoneLink phoneNumber="+14582988000" metadata={{ location: "blog_post_close" }} className="inline-flex items-center justify-center px-8 py-4 bg-primary text-primary-foreground font-semibold rounded-full hover:bg-primary/90 transition-colors">
                <Phone className="w-4 h-4 mr-2" />
                Call (458) 298-8000
              </TrackedPhoneLink>
              <Link to="/book-intervention-consultation?type=consultation#booking" className="inline-flex items-center justify-center px-8 py-4 border border-primary/30 text-primary font-semibold rounded-full hover:bg-primary/10 transition-colors">
                Book a Confidential Consultation
              </Link>
            </div>
            {/* A free next step for readers who aren't ready to call. */}
            <div className="mt-10">
              <MondayMeetingInvite location="blog_post_close" />
            </div>
          </div>
        </div>
      </section>

      {relatedPosts.length > 0 && (
        <section className="py-8 md:py-12 border-t border-border/60">
          <div className="container px-6">
            <div className="max-w-6xl mx-auto">
              <div className="max-w-2xl mb-8">
                <h2 className="font-serif text-2xl md:text-3xl font-bold text-foreground mb-3">You Might Also Find This Helpful</h2>
                <p className="text-muted-foreground">More guidance for families trying to understand what is happening and what to do next.</p>
              </div>
              <div className="grid md:grid-cols-3 gap-6">
                {relatedPosts.map((related) => (
                  <Link key={related.id} to={`/blog/${related.slug}`} className="bg-card rounded-2xl border border-border overflow-hidden hover:border-primary/50 transition-colors group block">
                    {related.image_url && (
                      <div className="aspect-video overflow-hidden">
                        <OptimizedImage src={related.image_url} alt={related.title} className="w-full h-full group-hover:scale-105 transition-transform duration-300" width={1344} height={768} />
                      </div>
                    )}
                    <div className="p-6">
                      <span className="inline-block px-3 py-1 text-xs font-medium bg-primary/10 text-primary rounded-full mb-4">{related.category}</span>
                      <h3 className="font-serif text-xl font-bold text-foreground mb-3 line-clamp-2 group-hover:text-primary transition-colors">{related.title}</h3>
                      <p className="text-muted-foreground text-sm mb-4 line-clamp-3">{related.excerpt}</p>
                      <span className="text-primary text-sm font-medium inline-flex items-center gap-1">Read more <ArrowLeft className="w-4 h-4 rotate-180" /></span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      </main>

      <Footer />
    </div>
  );
};

export default BlogPost;
