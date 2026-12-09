import { Link } from "react-router-dom";
import { MapPin } from "lucide-react";
import { usCities, usStates } from "@/data/locations";

// Western US service-area directory for the home page: every western state page
// plus its main city pages (existing pages only; no claim of local offices).
const WESTERN_STATES = [
  "Oregon", "Washington", "California", "Idaho", "Nevada", "Arizona", "Utah",
  "Colorado", "New Mexico", "Montana", "Wyoming", "Alaska", "Hawaii",
];
const CITIES_PER_STATE = 4;

const WesternStatesDirectory = () => (
  <section aria-labelledby="western-states-directory" className="py-14 md:py-20 border-y border-border/50">
    <div className="container px-6">
      <div className="mx-auto max-w-6xl">
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-primary">
          <MapPin className="h-4 w-4" aria-hidden="true" />
          Service areas
        </p>
        <h2 id="western-states-directory" className="mt-3 font-serif text-3xl font-bold text-foreground md:text-4xl">
          Interventionist for families across the western United States
        </h2>
        <p className="mt-4 max-w-3xl text-muted-foreground leading-relaxed">
          Matt Brown is based in Oregon and works with families throughout the West by phone, Zoom, and in person.
          Find guidance for your family's state or city below. Families elsewhere in the US and Canada are welcome too.
        </p>
        <nav aria-label="Western US intervention service areas" className="mt-8">
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {WESTERN_STATES.map((name) => {
              const state = usStates.find((item) => item.name === name);
              if (!state) return null;
              // Pages added after the 2026-12-07 home release (addedIn) stay out until the
              // home body cooldown ends on 2027-02-05 (docs/seo-change-log/).
              const cities = usCities.filter((city) => city.state === name && !city.addedIn).slice(0, CITIES_PER_STATE);
              return (
                <li key={state.slug}>
                  <Link to={`/${state.slug}`} className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-4">
                    {state.name} interventionist
                  </Link>
                  {cities.length > 0 && (
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {cities.map((city) => (
                        <li key={city.slug}>
                          <Link to={`/${city.slug}`} className="text-muted-foreground hover:text-primary hover:underline underline-offset-4">
                            {city.name}, {city.stateAbbr}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-8">
            <Link to="/service-areas" className="font-medium text-primary underline underline-offset-4">
              All service areas in the US and Canada
            </Link>
          </p>
        </nav>
      </div>
    </div>
  </section>
);

export default WesternStatesDirectory;
