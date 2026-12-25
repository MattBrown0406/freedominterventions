import { Link } from "react-router-dom";
import TrackedPhoneLink from "@/components/TrackedPhoneLink";
import WhatsAppChatButton from "@/components/WhatsAppChatButton";
import mattHeadshot from "@/assets/matt-headshot.jpg";
import { trackEvent } from "@/lib/analytics";
import { mattNoteDetails, type MattNote } from "@/lib/mattNotes";

// Markup is mirrored by mattNoteHtml() in scripts/generate-blog-share-fallbacks.mjs.
// Every action reports location "article_note" with the article's address.
const MattArticleNote = ({ note }: { note: MattNote }) => (
  <aside aria-label="A note from Matt Brown" className="my-10 rounded-2xl border border-primary/20 bg-primary/5 p-6 md:p-8">
    <div className="flex items-center gap-4">
      <img src={mattHeadshot} alt="" width={64} height={64} loading="lazy" className="h-16 w-16 shrink-0 rounded-full object-cover object-top" />
      <p className="!mb-0 font-serif text-xl md:text-2xl font-bold leading-snug text-foreground">{note.heading}</p>
    </div>
    <p className="!mb-0 mt-4 leading-relaxed text-foreground">{note.text}</p>
    <p className="!mb-0 mt-3 text-sm leading-relaxed text-muted-foreground">{mattNoteDetails}</p>
    <p className="!mb-0 mt-3 text-sm font-semibold text-foreground">Matt Brown, Certified Intervention Professional</p>
    <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <TrackedPhoneLink metadata={{ location: "article_note" }} className="inline-flex h-12 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
        Call (458) 298-8000
      </TrackedPhoneLink>
      <WhatsAppChatButton size="lg" location="article_note" label="WhatsApp me" className="px-6 text-sm font-semibold" />
      <Link
        to="/book-intervention-consultation?type=consultation#booking"
        onClick={() => trackEvent("cta_free_consult_click", { location: "article_note", page_path: window.location.pathname })}
        className="inline-flex h-12 items-center justify-center rounded-full border border-primary/30 bg-background px-6 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
      >
        Book a free 15-minute call
      </Link>
    </div>
  </aside>
);

export default MattArticleNote;
