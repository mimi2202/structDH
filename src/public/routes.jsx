// The public route list: the only pages that are prerendered and indexable.
// Used by the browser (src/main.jsx picks the public bundle for these paths),
// the prerender script and, in phase 2, the sitemap.
import React from "react";
// "/" is NOT public: it opens the app (dashboard, or the login page when signed
// out). HomePage in PublicPages.jsx is kept, unpublished, for a later landing page.
import { ModulePage, MethodologyPage, NotFoundPage, LegalPage } from "./PublicPages";
import { MODULES } from "./modules";
import AboutPage from "./about/AboutPage";
import { PRODUCT } from "./site";

export const PUBLIC_ROUTES = [
  {
    path: "/about",
    title: `About ${PRODUCT} | Eurocode 2 Concrete Design`,
    description: "Sphere Design Hub designs reinforced concrete beams, columns, slabs, footings and staircases to Eurocode 2 in the browser, with the working shown clause by clause.",
    render: () => <AboutPage />,
  },
  ...MODULES.map((m) => ({
    path: `/${m.slug}`,
    title: m.title,
    description: m.description,
    render: () => <ModulePage slug={m.slug} />,
  })),
  {
    path: "/methodology",
    title: `How Calculations Are Verified | ${PRODUCT}`,
    description: "How Sphere Design Hub checks its Eurocode 2 calculations: hand calculations, independent solvers, worked examples, and the simplifications each calculator makes.",
    render: () => <MethodologyPage />,
  },
  {
    path: "/terms",
    title: `Terms of Service | ${PRODUCT}`,
    description: "The terms that govern the use of Sphere Design Hub, its design tools, projects, collaboration and file features.",
    render: () => <LegalPage kind="terms" />,
  },
  {
    path: "/privacy",
    title: `Privacy Policy | ${PRODUCT}`,
    description: "How Sphere Design Hub collects, uses, stores and protects personal information, including Google sign-in and project data.",
    render: () => <LegalPage kind="privacy" />,
  },
];

export const NOT_FOUND = {
  path: "/404",
  title: `Page Not Found | ${PRODUCT}`,
  description: "There is no page at this address.",
  render: () => <NotFoundPage />,
  noindex: true,
};

// "/eurocode-2-beam-design-calculator/" and the bare path both match
export const normalise = (pathname) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);
export const publicRoute = (pathname) => PUBLIC_ROUTES.find((r) => r.path === normalise(pathname)) || null;
