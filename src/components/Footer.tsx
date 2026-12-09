import { Phone, Mail } from "lucide-react";
import { Link } from "react-router-dom";
import logo from "@/assets/logo.jpeg";
import interventionistNetworkLogo from "@/assets/interventionist-network-logo.jpeg";
import TrackedPhoneLink from "./TrackedPhoneLink";
import AppStoreBadge from "@/components/AppStoreBadge";

const Footer = () => {
  const footerLinks = {
    services: [
      { name: "Family Intervention", href: "/family-intervention", isRoute: true },
      { name: "Alcohol Intervention", href: "/alcohol-intervention", isRoute: true },
      { name: "Drug Intervention", href: "/drug-intervention", isRoute: true },
      { name: "Family Addiction Support", href: "/family-addiction-support", isRoute: true },
      { name: "Crisis Support", href: "/crisis-support", isRoute: true },
      { name: "Treatment Planning", href: "/treatment-planning", isRoute: true },
      { name: "Aftercare Guidance", href: "/aftercare-guidance", isRoute: true },
      { name: "It Didn't Stick", href: "/it-didnt-stick", isRoute: true },
      { name: "Two Households", href: "/two-households", isRoute: true },
    ],
    company: [
      { name: "About Matt", href: "/interventionist", isRoute: true },
      { name: "Service Areas", href: "/service-areas", isRoute: true },
      { name: "Testimonials", href: "/testimonials", isRoute: true },
      { name: "Blog", href: "/blog", isRoute: true },
      { name: "Contact", href: "/contact", isRoute: true },
      { name: "Not ready to call?", href: "/next-step", isRoute: false },
    ],
    legal: [
      { name: "Privacy Policy", href: "/privacy-policy", isRoute: true },
      { name: "Terms & SMS Policy", href: "/terms", isRoute: true },
      { name: "Terms of Service", href: "/terms-of-service", isRoute: true },
      { name: "HIPAA Compliance", href: "/hipaa-compliance", isRoute: true },
    ],
  };

  return (
    <footer className="bg-card border-t border-border">
      <div className="container mx-auto px-6 py-12 md:py-16">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-12">
          {/* Brand */}
          <div className="lg:col-span-1 space-y-4">
            <Link to="/" className="flex items-center gap-2">
              <img src={logo} alt="Freedom Interventions" className="h-24 md:h-[10.5rem] w-auto mix-blend-multiply" />
            </Link>
            <p className="text-muted-foreground max-w-xs text-sm md:text-base">
              Direct addiction intervention services led by Matt Brown, helping families find clarity and a real plan.
            </p>
            <div className="space-y-2 pt-2">
              <TrackedPhoneLink phoneNumber="+14582988000" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors text-sm md:text-base" metadata={{ location: 'footer' }}>
                <Phone className="w-4 h-4 flex-shrink-0" />
                <span>(458) 298-8000</span>
              </TrackedPhoneLink>
              <a href="mailto:matt@freedominterventions.com" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors text-sm md:text-base min-w-0">
                <Mail className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">matt@freedominterventions.com</span>
              </a>
              <p className="text-sm text-muted-foreground">
                Matt replies personally within 4 hours, a little longer if he is with a family during an intervention.
              </p>
              <p className="text-sm text-muted-foreground" lang="es">
                <strong className="font-semibold text-foreground">Se habla español.</strong>{" "}
                <Link to="/es" hrefLang="es" className="text-primary hover:underline">Información en español</Link>
              </p>
            </div>
            <div className="pt-4">
              <p className="text-xs text-muted-foreground mb-2">Member of</p>
              <a href="https://theinterventionistnetwork.com" target="_blank" rel="noopener noreferrer">
                <img src={interventionistNetworkLogo} alt="The Interventionist Network" className="h-12 w-auto" />
              </a>
            </div>

            {/* FamilyBridge App */}
            <div className="pt-4 border-t border-border/50">
              <p className="text-xs text-muted-foreground mb-2 uppercase tracking-wide font-medium">AI Support App</p>
              <AppStoreBadge height={38} />
              <p className="text-xs text-muted-foreground mt-2 max-w-[200px]">AI support for families navigating a loved one's addiction.</p>
            </div>
            <p className="pt-4 text-sm text-muted-foreground">
              Need free family support first?{" "}
              <a
                href="https://soberhelpline.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Sober Helpline is separate and free.
              </a>
            </p>
          </div>

          {/* Links */}
          <div>
            <h2 className="font-serif font-semibold text-base text-foreground mb-4">Services</h2>
            <ul className="space-y-3">
              {footerLinks.services.map((link) => (
                <li key={link.name}>
                  {link.isRoute ? (
                    <Link
                      to={link.href}
                      className="text-muted-foreground hover:text-primary transition-colors duration-200"
                    >
                      {link.name}
                    </Link>
                  ) : (
                    <a
                      href={link.href}
                      className="text-muted-foreground hover:text-primary transition-colors duration-200"
                    >
                      {link.name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-serif font-semibold text-base text-foreground mb-4">Company</h2>
            <ul className="space-y-3">
              {footerLinks.company.map((link) => (
                <li key={link.name}>
                  {link.isRoute ? (
                    <Link
                      to={link.href}
                      className="text-muted-foreground hover:text-primary transition-colors duration-200"
                    >
                      {link.name}
                    </Link>
                  ) : (
                    <a
                      href={link.href}
                      className="text-muted-foreground hover:text-primary transition-colors duration-200"
                    >
                      {link.name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-serif font-semibold text-base text-foreground mb-4">Legal</h2>
            <ul className="space-y-3">
              {footerLinks.legal.map((link) => (
                <li key={link.name}>
                  {link.isRoute ? (
                    <Link
                      to={link.href}
                      className="text-muted-foreground hover:text-primary transition-colors duration-200"
                    >
                      {link.name}
                    </Link>
                  ) : (
                    <a
                      href={link.href}
                      className="text-muted-foreground hover:text-primary transition-colors duration-200"
                    >
                      {link.name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom */}
        <div className="mt-12 pt-8 border-t border-border flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-sm text-muted-foreground">
            <Link
              to="/admin-login"
              aria-label="Staff login"
              title="Staff"
              className="hover:text-primary transition-colors"
            >
              ©
            </Link>{" "}
            {new Date().getFullYear()} Freedom Interventions. All rights reserved.
          </p>
          <p className="text-sm text-muted-foreground">
            Certified & Insured • Confidential Services
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
