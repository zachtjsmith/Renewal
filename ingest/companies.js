/* ============================================================================
   companies.js — the source list
   ----------------------------------------------------------------------------
   This is the actual asset of the business. The code is replaceable; a curated
   list of 400 SaaS companies that hire CS people is not.

   Each entry:
     ats       "greenhouse" | "lever" | "ashby" | "workable"
     token     the board slug in the ATS URL (see below)
     name      display name on the board
     industry  shown next to the company name — ATS feeds never provide this
     stack     optional fallback tools, used only if none are found in the text

   HOW TO FIND A TOKEN
     Greenhouse  job-boards.greenhouse.io/TOKEN      or boards.greenhouse.io/TOKEN
     Lever       jobs.lever.co/TOKEN
     Ashby       jobs.ashbyhq.com/TOKEN
     Workable    apply.workable.com/TOKEN

   Open any company's careers page, look at where "Apply" sends you, and the
   slug is right there in the URL. That is the entire research process.

   The list below is a STARTER SET to get you running today. Tokens change when
   companies migrate ATS, so run `npm run verify` before you trust it — it pings
   every board and tells you which ones are dead, so you can prune and replace.
   ========================================================================== */

export const COMPANIES = [
  // ---- Greenhouse ------------------------------------------------------
  { ats: "greenhouse", token: "figma", name: "Figma", industry: "Design software" , site: "https://www.figma.com" },
  { ats: "greenhouse", token: "databricks", name: "Databricks", industry: "Data platform" , site: "https://www.databricks.com" },
  { ats: "greenhouse", token: "airtable", name: "Airtable", industry: "Productivity" , site: "https://www.airtable.com" },
  { ats: "greenhouse", token: "gitlab", name: "GitLab", industry: "Developer tools" , site: "https://about.gitlab.com" },
  { ats: "greenhouse", token: "hashicorp", name: "HashiCorp", industry: "Infrastructure" , site: "https://www.hashicorp.com" },
  { ats: "greenhouse", token: "cloudflare", name: "Cloudflare", industry: "Internet infrastructure" , site: "https://www.cloudflare.com" },
  { ats: "greenhouse", token: "samsara", name: "Samsara", industry: "IoT / fleet" , site: "https://www.samsara.com" },
  { ats: "greenhouse", token: "amplitude", name: "Amplitude", industry: "Product analytics" , site: "https://amplitude.com" },
  { ats: "greenhouse", token: "benchling", name: "Benchling", industry: "Life sciences" , site: "https://www.benchling.com" },
  { ats: "greenhouse", token: "checkr", name: "Checkr", industry: "Background checks" , site: "https://checkr.com" },
  { ats: "greenhouse", token: "gusto", name: "Gusto", industry: "Payroll / HR" , site: "https://gusto.com" },
  { ats: "greenhouse", token: "instacart", name: "Instacart", industry: "Grocery delivery" , site: "https://www.instacart.com" },
  { ats: "greenhouse", token: "lattice", name: "Lattice", industry: "HR software" , site: "https://lattice.com" },
  { ats: "greenhouse", token: "mixpanel", name: "Mixpanel", industry: "Product analytics" , site: "https://mixpanel.com" },
  { ats: "greenhouse", token: "sentry", name: "Sentry", industry: "Developer tools" , site: "https://sentry.io" },
  { ats: "greenhouse", token: "vimeo", name: "Vimeo", industry: "Video" , site: "https://vimeo.com" },
  { ats: "greenhouse", token: "webflow", name: "Webflow", industry: "Web builder" , site: "https://webflow.com" },
  { ats: "greenhouse", token: "grammarly", name: "Grammarly", industry: "Writing software" , site: "https://www.grammarly.com" },
  { ats: "greenhouse", token: "flexport", name: "Flexport", industry: "Logistics" , site: "https://www.flexport.com" },
  { ats: "greenhouse", token: "airbnb", name: "Airbnb", industry: "Travel" , site: "https://www.airbnb.com" },

  // ---- Lever -----------------------------------------------------------
  { ats: "lever", token: "attentive", name: "Attentive", industry: "SMS marketing" , site: "https://www.attentive.com" },
  { ats: "lever", token: "verkada", name: "Verkada", industry: "Physical security" , site: "https://www.verkada.com" },
  { ats: "lever", token: "kajabi", name: "Kajabi", industry: "Creator platform" , site: "https://kajabi.com" },
  { ats: "lever", token: "matterport", name: "Matterport", industry: "3D capture" , site: "https://matterport.com" },
  { ats: "lever", token: "spotify", name: "Spotify", industry: "Audio streaming" , site: "https://www.spotify.com" },
  { ats: "lever", token: "showpad", name: "Showpad", industry: "Sales enablement" , site: "https://www.showpad.com" },
  { ats: "lever", token: "bevy", name: "Bevy", industry: "Community software" , site: "https://bevy.com" },
  { ats: "lever", token: "netlify", name: "Netlify", industry: "Web infrastructure" , site: "https://www.netlify.com" },

  // ---- Ashby -----------------------------------------------------------
  { ats: "ashby", token: "ramp", name: "Ramp", industry: "Corporate cards" , site: "https://ramp.com" },
  { ats: "ashby", token: "linear", name: "Linear", industry: "Issue tracking" , site: "https://linear.app" },
  { ats: "ashby", token: "vanta", name: "Vanta", industry: "Compliance" , site: "https://www.vanta.com" },
  { ats: "ashby", token: "deel", name: "Deel", industry: "Global payroll" , site: "https://www.deel.com" },
  { ats: "ashby", token: "clay", name: "Clay", industry: "GTM data" , site: "https://www.clay.com" },
  { ats: "ashby", token: "posthog", name: "PostHog", industry: "Product analytics" , site: "https://posthog.com" },
  { ats: "ashby", token: "runway", name: "Runway", industry: "AI video" , site: "https://runwayml.com" },
  { ats: "ashby", token: "mercury", name: "Mercury", industry: "Business banking" , site: "https://mercury.com" },
  { ats: "ashby", token: "replit", name: "Replit", industry: "Developer tools" , site: "https://replit.com" },
  { ats: "ashby", token: "warp", name: "Warp", industry: "Developer tools" , site: "https://www.warp.dev" },

  // ---- Workable --------------------------------------------------------
  { ats: "workable", token: "workable", name: "Workable", industry: "Recruiting software" , site: "https://www.workable.com" },
  { ats: "workable", token: "epignosis", name: "Epignosis", industry: "Learning software" , site: "https://www.epignosishq.com" },
  { ats: "workable", token: "blueground", name: "Blueground", industry: "Furnished rentals" , site: "https://www.theblueground.com" },
];

/* Convenience: add your own without editing the array above. */
export function withExtra(extra = []) {
  return [...COMPANIES, ...extra];
}

/* ============================================================================
   The open-market list
   ----------------------------------------------------------------------------
   20,493 companies across six ATSes, from a public MIT-licensed dataset — see
   ingest/data/NOTICE.md for provenance and licence. Loaded alongside the
   curated list above. Where a company appears in both, the curated entry wins,
   because it carries an industry and a homepage the open list doesn't.
   ========================================================================== */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OPEN_LIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "companies-open.csv");

export function loadOpenCompanies() {
  let text;
  try { text = fs.readFileSync(OPEN_LIST, "utf8"); } catch { return []; }
  const rows = text.split(/\r?\n/).slice(1).filter(Boolean);
  const out = [];
  for (const line of rows) {
    // name may contain commas and quotes; ats and slug never do
    const m = line.match(/^([a-z]+),([^,]+),(.*)$/);
    if (!m) continue;
    let name = m[3];
    if (name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1).replace(/""/g, '"');
    out.push({ ats: m[1], token: m[2], name: name || m[2], industry: "", open: true });
  }
  return out;
}

/* ============================================================================
   Boards left out on purpose
   ----------------------------------------------------------------------------
   Employers whose postings use customer success words for a different job, or
   that post jobs on someone else's behalf, so Apply doesn't reach the employer.
   Found on the live board on 29 December 2026; each line says why.
   A board with no "titles" is never swept. A board with "titles" is swept as
   usual and only postings whose title matches are left out, so the employer's
   other roles stay. To bring a board back, delete its line.
   ========================================================================== */
export const LEFT_OUT = [
  { ats: "lever", token: "aogarciaagency", why: "AO Garcia Agency: insurance sales recruiting (American Income Life / Globe Life network) under client success, retention and onboarding titles" },
  { ats: "lever", token: "jobgether", why: "Jobgether: posts roles on behalf of other companies, so Apply goes to Jobgether, not the employer" },
  { ats: "workable", token: "jobgether", why: "Jobgether's Workable board, as above" },
  { ats: "greenhouse", token: "axsometherapeutics", why: "Axsome Therapeutics: pharmaceutical sales reps (Specialty Account Manager)" },
  { ats: "lever", token: "sunsrce", why: "SunSource: industrial parts distributor whose account managers are territory sales reps" },
  { ats: "greenhouse", token: "veterinaryemergencygroupst", titles: /\bcustomer experience\b/i, why: "Veterinary Emergency Group: animal-hospital front desk (Customer Experience Coordinator); its other roles stay" },
];
const boardKey = (ats, token) => `${ats}:${String(token || "").toLowerCase()}`;
const LEFT_OUT_BY_BOARD = new Map(LEFT_OUT.map((b) => [boardKey(b.ats, b.token), b]));

/** Is this posting left out on purpose? (Its whole board, or its title on a listed board.) */
export function leftOut(company, title = "") {
  const b = company && LEFT_OUT_BY_BOARD.get(boardKey(company.ats, company.token));
  return !!b && (!b.titles || b.titles.test(String(title)));
}

/**
 * Every board to sweep: curated first, then the open list, one entry per
 * ats+slug, minus the boards left out whole.
 */
export function allCompanies({ curatedOnly = false } = {}) {
  const seen = new Map();
  for (const c of COMPANIES) seen.set(boardKey(c.ats, c.token), c);
  if (!curatedOnly) {
    for (const c of loadOpenCompanies()) {
      const k = boardKey(c.ats, c.token);
      if (!seen.has(k)) seen.set(k, c);
    }
  }
  return [...seen.values()].filter((c) => { const b = LEFT_OUT_BY_BOARD.get(boardKey(c.ats, c.token)); return !b || b.titles; });
}
