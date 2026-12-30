import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";

/* ============================================================================
   RENEWAL — a job board for customer success people
   ----------------------------------------------------------------------------
   Listings load from /jobs.json, which ingest/build.js writes each night.
   If that file is missing (local preview, first deploy) the board falls back
   to a small sample set and says so, rather than showing an empty page.
   ========================================================================== */

const BRAND = {
  name: "renewal",
  line: "Customer success jobs for CSMs, AMs and TAMs.",
  contactEmail: "supportrenewalcs@gmail.com",
  founder: "", // a name here is shown on the About page and in its structured data; "" says just "our founder"
  etsyShop: "https://www.etsy.com/shop/YOURSHOPNAME",
};

/* The Free resources tab is switched off for now. Set this to true to bring it
   back: its header and footer links and its page return exactly as they were. */
const SHOW_FREE_RESOURCES = false;

/* The Friday roundup signup box in the Jobs page sidebar, switched off until
   the newsletter launches. Set to true to show it again. */
const SHOW_JOBS_NEWSLETTER_BOX = false;

const JOBS_URL = "/jobs.json";

/* --- featured and hand-added listings ------------------------------------
   public/featured.json is the one file to edit when a company pays for a
   featured slot, or when you add a job that isn't in the nightly feed. The
   browser reads it on every visit, so a change is live with the next deploy
   (about two minutes); no data run needed. Every entry carries an "until"
   date and drops off by itself after it.
     feature:  pin a job already on the board   { company, titleContains, until }
     listings: add a job that isn't             { title, company, applyUrl, location,
               mode, family, until, featured, min, max, summary, ... }
   A missing or broken file is ignored and the board carries on without it. */
const FEATURED_URL = "/featured.json";
const localDay = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const notExpired = (e) => !e.until || String(e.until) >= localDay();
/* When a placement started, as a full timestamp. A bare date counts as the
   start of that day, so it sorts before any purchase made later that day;
   an unknown start sorts after everything. */
const startedAt = (v) => {
  const t = String(v || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t + "T00:00:00.000Z" : t || "9999-12-31T23:59:59.999Z";
};
const sameText = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
async function loadFeatured() {
  try {
    const res = await fetch(FEATURED_URL, { cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
function applyFeatured(jobs, file) {
  if (!file || typeof file !== "object") return jobs;
  const rules = (Array.isArray(file.feature) ? file.feature : []).filter((r) => r && r.company && notExpired(r));
  const pinned = jobs.map((j) =>
    {
      const k = rules.findIndex((r) => sameText(r.company, j.company) && (!r.titleContains || String(j.title).toLowerCase().includes(String(r.titleContains).trim().toLowerCase())));
      return k < 0 ? j : { ...j, featured: true, featuredOrder: startedAt(rules[k].since) + "|r" + String(k).padStart(4, "0") };
    }
  );
  const added = (Array.isArray(file.listings) ? file.listings : [])
    .filter((l) => l && l.title && l.company && l.applyUrl && notExpired(l))
    .map((l, k) => {
      const postedAt = l.postedAt || localDay();
      const days = Math.floor((Date.now() - Date.parse(postedAt)) / 86400000);
      return {
        industry: "", segment: "", book: "", variable: "", stack: [], sections: [], summary: "",
        family: "Customer Success", mode: "Remote", location: "Location not listed",
        min: null, max: null, companySite: "", source: "the employer's site",
        ...l,
        id: l.id || ("listing-" + l.company + "-" + l.title).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        posted: Number.isFinite(days) ? Math.max(0, days) : 0,
        postedAt,
        featured: !!l.featured,
        featuredOrder: l.featured ? startedAt(l.featuredSince || postedAt) + "|l" + String(k).padStart(4, "0") : undefined,
      };
    });
  return [...added, ...pinned];
}

/* Descriptions and apply links live in 64 small files beside jobs.json, and
   load only when someone opens a listing. That keeps the board itself light
   at tens of thousands of roles. Each file is fetched at most once a visit. */
const shardUrl = (s) => `/jobs/d-${String(s).padStart(2, "0")}.json`;
const shardCache = new Map();
function loadShard(s) {
  if (!shardCache.has(s)) {
    const p = fetch(shardUrl(s))
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .catch((e) => { shardCache.delete(s); throw e; }); // so "Try again" really retries
    shardCache.set(s, p);
  }
  return shardCache.get(s);
}
/* Older jobs.json files, and the sample board, carry details inline. */
const hasInlineDetail = (job) => Boolean(job.applyUrl || job.summary || job.sections);
async function loadDetail(job) {
  if (hasInlineDetail(job) || job.s == null) return job;
  const shard = await loadShard(job.s);
  if (!shard[job.id]) throw new Error("not in shard");
  return { ...job, ...shard[job.id] };
}
const CONTENT_URL = "/content.json";

/* Where submitted listings go: your Formspree form. Each submission is saved
   in the Formspree dashboard and emailed to you. Empty this and the form falls
   back to opening a pre-filled email instead. */
const LISTING_ENDPOINT = "https://formspree.io/f/meaoywag";

/* Formspree reads two fields specially: "subject" becomes the notification
   email's subject line, and "email" its Reply-To, so Reply goes straight to
   the employer who submitted. */
const formspreeBody = ({ contactEmail, ...details }) => ({
  subject: `Free listing: ${details.title} at ${details.company}`,
  ...details,
  email: contactEmail,
});

const C = {
  paper: "#EDF1EF", surface: "#FFFFFF", ink: "#0E1A15", body: "#38453F",
  muted: "#5E6D66", rule: "#D5DEDA", ruleSoft: "#E7ECEA",
  signal: "#0B6E4F", signalSoft: "#E2EFE9", flag: "#8A6104", flagSoft: "#FAF0D9",
  flagTint: "#FDF7E8", flagLine: "#E3C47C", flagTag: "#F6E3B3", flagInk: "#664700", // featured placements
};
const FONT = "'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif";

/* Role types, in the board's order. Core ones are always offered on the
   free-listing form; the board's Role type dropdown shows any type with live
   roles. Each has a dial in ingest/lib/classify.js. */
const CORE_FAMILIES = [
  // customer success
  "Customer Success", "Account Management", "Technical Account Management", "Onboarding", "Renewals", "CS Operations", "Leadership",
  // the roles around it (added 19 November 2026)
  "Solutions & Sales Engineering", "Product Management", "Product Marketing", "Product Specialist",
];
/* Off at launch; each appears (and is mentioned in the intro) only once the
   board actually has roles in it. */
const OPTIONAL_FAMILIES = ["Sales & BD", "Support & Service"];
const FAMILIES = ["All roles", ...CORE_FAMILIES, ...OPTIONAL_FAMILIES];

/* Links that open the board already filtered, for posts and messages:
   www.renewalcs.com/?role=tam, /?role=product-management&mode=remote,
   /?q=gainsight. Read once when the board opens; anything unknown is ignored. */
const ROLE_SLUGS = {
  "customer-success": "Customer Success", csm: "Customer Success",
  "account-management": "Account Management", am: "Account Management",
  tam: "Technical Account Management", "technical-account-management": "Technical Account Management",
  onboarding: "Onboarding", implementation: "Onboarding",
  renewals: "Renewals",
  "cs-ops": "CS Operations", "cs-operations": "CS Operations",
  leadership: "Leadership",
  "solutions-engineering": "Solutions & Sales Engineering", "sales-engineering": "Solutions & Sales Engineering",
  "solutions-consulting": "Solutions & Sales Engineering", presales: "Solutions & Sales Engineering",
  "product-management": "Product Management", pm: "Product Management",
  "product-marketing": "Product Marketing", pmm: "Product Marketing",
  "product-specialist": "Product Specialist",
  sales: "Sales & BD", support: "Support & Service",
};
const MODE_SLUGS = { remote: "Remote", hybrid: "Hybrid", onsite: "Onsite", "on-site": "Onsite" };

function filtersFromLink() {
  try {
    const p = new URLSearchParams(window.location.search);
    return {
      role: ROLE_SLUGS[String(p.get("role") || "").trim().toLowerCase()] || null,
      mode: MODE_SLUGS[String(p.get("mode") || "").trim().toLowerCase()] || null,
      q: String(p.get("q") || "").trim().slice(0, 80),
    };
  } catch {
    return { role: null, mode: null, q: "" };
  }
}

/* Shown only when /jobs.json can't be loaded. Real data replaces this.
   Deliberately mixed: some postings publish a salary, a book size, a segment
   and a stack; others publish none of it. The board shows exactly what each
   one said and nothing more. */
const SAMPLE_JOBS = [
  {
    id: "s1", title: "Senior Customer Success Manager", company: "Northloop", industry: "Developer tools",
    family: "Customer Success", segment: "Mid-Market", location: "Remote — US", mode: "Remote",
    min: 130000, max: 160000, variable: "+ 15% bonus", book: "38 accounts / $4.1M ARR",
    stack: ["Gainsight", "Salesforce", "SQL"], posted: 1, source: "Greenhouse", featured: true,
    applyUrl: "https://boards.greenhouse.io/northloop/jobs/5001", companySite: "https://northloop.example",
    summary: "Own a book of 38 mid-market accounts representing $4.1M ARR, carrying them from kickoff through renewal. This is a commercial ownership role rather than a support seat: you hold the retention number yourself and you are the person the customer escalates to.\n\nThe team is six CSMs covering mid-market, reporting into a VP who came up through the function. Expect direct access to Product and a short path from customer feedback to roadmap.",
    sections: [
      { title: "What you'll do", paras: [], bullets: ["Run the full post-sale lifecycle for a book of 38 accounts", "Carry a gross retention target of 94% and a $600K expansion goal", "Build and defend health scores in Gainsight, escalating risk early", "Run quarterly business reviews with VP Engineering and above"] },
      { title: "What you'll bring", paras: [], bullets: ["4+ years in customer success at a B2B SaaS company", "You have personally owned a renewal number, not supported one", "Comfortable reading an API doc and holding a technical conversation"] },
    ],
  },
  {
    id: "s2", title: "Enterprise Account Manager", company: "Parcelay", industry: "Logistics software",
    family: "Account Management", segment: "Enterprise", location: "Chicago, IL", mode: "Hybrid",
    min: 110000, max: 130000, variable: "$220K–$260K OTE", book: "12 accounts / $9.8M ARR",
    stack: ["Salesforce", "Clari"], posted: 2, source: "Lever", featured: false,
    applyUrl: "https://jobs.lever.co/parcelay/lv-1/apply", companySite: "https://parcelay.example",
    summary: "Twelve enterprise logistics accounts worth $9.8M ARR, three of them in the Fortune 500. Heavy expansion motion with a renewal floor underneath it, and a solutions engineer attached to the pod.\n\nThis is a hybrid role. Three days a week in the Chicago office is a firm requirement, not a preference.",
    sections: [
      { title: "Responsibilities", paras: [], bullets: ["Own commercial relationships for 12 enterprise logistics accounts", "Drive multi-year renewals and land-and-expand into new business units", "Partner with Solutions Engineering on technical expansion cases"] },
      { title: "Requirements", paras: [], bullets: ["5+ years enterprise AM or CSM with a quota attached", "Closed six-figure expansion deals inside existing accounts"] },
    ],
  },
  {
    id: "s3", title: "Customer Success Manager, SMB", company: "Northloop", industry: "Developer tools",
    family: "Customer Success", segment: null, location: "Remote — US", mode: "Remote",
    min: null, max: null, variable: "", book: "", stack: [],
    posted: 3, source: "Greenhouse", featured: false,
    applyUrl: "https://boards.greenhouse.io/northloop/jobs/5004", companySite: "https://northloop.example",
    summary: "Northloop is growing its SMB customer success team and is looking for someone who enjoys working at volume. You will support a pooled book of accounts through onboarding, adoption and renewal, working alongside two other CSMs on the segment.\n\nMost of your week is spent in one-to-many programs rather than scheduled calls: lifecycle email, office hours, webinars and in-app campaigns. When an account shows expansion signal you hand it to the sales team with context.\n\nThis is a good first customer success role, or a good fit if you have done enterprise work and want volume without the account politics.",
    sections: [],
  },
  {
    id: "s4", title: "Customer Success Operations Manager", company: "Havenpoint", industry: "Insurtech",
    family: "CS Operations", segment: null, location: "San Francisco, CA", mode: "Onsite",
    min: 115000, max: 140000, variable: "+ equity", book: "", stack: ["Gainsight", "SQL", "dbt"],
    posted: 5, source: "Ashby", featured: false,
    applyUrl: "https://jobs.ashbyhq.com/havenpoint/ash-1", companySite: "https://havenpoint.example",
    summary: "The systems role behind a 24-person customer success organisation. If you would rather build the machine than work the accounts, this is the seat: you own the tooling, the reporting layer and the segmentation model that decides who covers what.\n\nYou will report to the VP of Customer Success and work closely with RevOps and the data team.",
    sections: [
      { title: "What you'll do", paras: [], bullets: ["Administer Gainsight end to end: rules engine, playbooks, scorecards", "Build the retention reporting layer the exec team actually trusts", "Own capacity planning and book-of-business segmentation each half"] },
      { title: "What you'll bring", paras: [], bullets: ["3+ years in CS Ops, RevOps or Sales Ops", "You write your own SQL rather than waiting on the data team"] },
    ],
  },
  {
    id: "s5", title: "Renewals Manager", company: "Ferrous", industry: "Fintech infrastructure",
    family: "Renewals", segment: "Mid-Market", location: "Remote — US", mode: "Remote",
    min: 95000, max: 115000, variable: "$150K–$180K OTE", book: "90 contracts / $12M ARR",
    stack: [], posted: 7, source: "Ashby", featured: false,
    applyUrl: "https://jobs.ashbyhq.com/ferrous/ash-2", companySite: "https://ferrous.example",
    summary: "A dedicated renewals desk sitting between customer success and finance. Contract-heavy, negotiation-heavy, and no relationship management — the CSMs own the relationship and hand you the commercial conversation four months out.\n\nYou will forecast weekly against a 95% accuracy bar and work directly with procurement teams on paper exceptions.",
    sections: [
      { title: "What you'll do", paras: [], bullets: ["Own a $12M renewal base across roughly 90 mid-market contracts", "Negotiate uplifts, multi-year terms and paper exceptions with procurement"] },
      { title: "What you'll bring", paras: [], bullets: ["3+ years in renewals, sales or commercial customer success"] },
    ],
  },
  {
    id: "s6", title: "Director of Customer Success", company: "Tidemark Labs", industry: "Security",
    family: "Leadership", segment: "Enterprise", location: "Austin, TX", mode: "Hybrid",
    min: 185000, max: 215000, variable: "+ equity", book: "Team of 11",
    stack: ["Gainsight", "Salesforce"], posted: 4, source: "Greenhouse", featured: false,
    applyUrl: "https://boards.greenhouse.io/tidemark/jobs/9001", companySite: "https://tidemark.example",
    summary: "Series C security company with eleven CSMs across two segments, reporting to the CRO. You own net revenue retention as a board-reported number, currently sitting at 108%.\n\nThe org was built fast and shows it. Your first two quarters are about segmentation, coverage and getting the churn-reason taxonomy to a place where Product will act on it.",
    sections: [
      { title: "What you'll do", paras: [], bullets: ["Lead an 11-person CS org split across enterprise and mid-market", "Own NRR as a board-reported number", "Partner with Product on the churn-reason taxonomy"] },
      { title: "What you'll bring", paras: [], bullets: ["5+ years leading CS teams, including managing managers", "Security, infrastructure or another technical B2B category"] },
    ],
  },
];

const ISSUES = [
  { n: 14, date: "Sep 11, 2026", title: "The book size question nobody answers honestly", teaser: "What 40 accounts actually means at three different company sizes, and the number to push back on in an interview." },
  { n: 13, date: "Sep 4, 2026", title: "Nine companies quietly rebuilt their CS org this month", teaser: "Who split CS from renewals, who folded AM back in, and what that means for where the open seats are." },
  { n: 12, date: "Aug 28, 2026", title: "Your health score is a vanity metric", teaser: "How to tell in one interview question whether a company's health model predicts churn or just describes it." },
  { n: 11, date: "Aug 21, 2026", title: "What to say when they ask about your GRR", teaser: "A framing that works even when your last number was bad, and why the bad number is not the disqualifier you think." },
];

/* --- shop ----------------------------------------------------------------
   PASTE THE REAL LINK. Each product below has a `url` field — open the
   product in your Gumroad dashboard, hit Share, copy the URL, paste it in.
   That always works, whatever the permalink happens to be.

   If a `url` is left empty, the link is built from `vendor` + `slug` as a
   fallback. That fallback only works if the product's Gumroad permalink is
   character-for-character identical to the slug, which is why guessing it
   produces 404s. Prefer pasting.                                          */
const SHOP = {
  vendor: "zachsmith43",                    // <- your Gumroad username
  freeLeadMagnetUrl: "",                    // <- paste the free pack's URL
  freeLeadMagnet: "free-cs-prompts",
  buildUrl: (product) => {
    const explicit = typeof product === "string" ? "" : (product.url || "").trim();
    if (explicit) return explicit;
    // No link pasted yet: send people to the Gumroad store page rather than
    // guess a product address (guessed addresses are what 404'd before).
    return `https://${SHOP.vendor}.gumroad.com`;
  },
};

const BUNDLE = {
  slug: "complete-cs-toolkit",
  url: "https://zachsmith43.gumroad.com/l/Completetoolkit",                                  // <- paste the Gumroad link here
  name: "The Complete CS Toolkit",
  price: 69,
  compareAt: "$120+ separately",
  save: "Save 40%",
  cover: "/images/covers/bundle.jpg",
  summary: "All six customer success products, twelve editable files, and a Start Here guide that shows you where to begin — whether you're stopping churn, fixing onboarding, or starting a new role.",
  contains: [
    "Customer Health Scorecard (Excel)",
    "QBR Decks in four design styles (PowerPoint)",
    "Customer Onboarding Playbook (Word)",
    "22 Renewal & Escalation Email Scripts (Word)",
    "Customer Success Plan + Tracker (Word + Excel)",
    "CSM 30-60-90 Plan Kit (Word + PowerPoint)",
  ],
  why: "One sample account runs through every file, so they work as a system instead of sitting in a folder.",
};

const PRODUCTS = [
  {
    slug: "health-scorecard",
    url: "https://zachsmith43.gumroad.com/l/scorecard",                          // <- paste the Gumroad link here
    name: "Customer Health Scorecard",
    price: 9.99,
    format: "Excel",
    stage: "Track",
    cover: "/images/covers/health-scorecard.jpg",
    tagline: "Flags at-risk ARR before the renewal call.",
    summary: "Rate each account 1–5 across six factors and the weighted health score, RAG tier and exposed revenue calculate themselves. The written rubric is the part that matters — it defines what a 2 looks like versus a 4, so two CSMs scoring the same account land in the same place.",
    includes: [
      "Weighted 6-factor model with a written 1–5 rubric",
      "Auto RAG tiers and at-risk ARR calculation",
      "Portfolio dashboard tab for leadership",
      "12 realistic sample accounts included",
    ],
    stats: ["4 tabs", "6 weighted factors", "12 sample accounts", "0 formulas to write"],
  },
  {
    slug: "qbr-decks",
    url: "",                          // <- paste the Gumroad link here
    name: "QBR Deck Template ×4",
    price: 24,
    format: "PowerPoint",
    stage: "Review",
    cover: "/images/covers/qbr-decks.jpg",
    tagline: "Talks outcomes, not login counts.",
    summary: "Four complete design styles — corporate, warm editorial, minimal, and a dark dashboard edition. Every slide is built around outcomes, adoption trends and an earned recommendation: the structure that gets a sponsor to say this is obviously worth it.",
    includes: [
      "Four design styles, up to 12 slides each",
      "Charts, KPI tiles and roadmap visuals built in",
      "Speaker notes on every slide",
      "Bracketed placeholders — just fill in",
    ],
    stats: ["4 design styles", "38 slides total"],
  },
  {
    slug: "onboarding-playbook",
    url: "https://zachsmith43.gumroad.com/l/Customerplaybook",                          // <- paste the Gumroad link here
    name: "Customer Onboarding Playbook",
    price: 24,
    format: "Word",
    stage: "Onboard",
    cover: "/images/covers/onboarding-playbook.jpg",
    tagline: "Nothing advances until the customer is actually ready.",
    summary: "Six phases, each gated by real exit criteria. Fixes the onboarding that goes differently depending on who runs it — which is what protects time-to-value and, eventually, the renewal.",
    includes: [
      "Handoff → Kickoff → Configure → Enable → Go-live → Adopt",
      "RACI matrix and success metrics with baselines",
      "Risk signals and escalation guidance",
      "14 starter email templates and a master checklist",
    ],
    stats: ["17 pages", "6 phases", "14 email templates", "1 master checklist"],
  },
  {
    slug: "email-scripts",
    url: "https://zachsmith43.gumroad.com/l/Scripts",                          // <- paste the Gumroad link here
    name: "22 Renewal & Escalation Scripts",
    price: 24,
    format: "Word",
    stage: "Renew",
    cover: "/images/covers/email-scripts.jpg",
    tagline: "For the blank reply box on a hard email.",
    summary: "Every script says when to use it, gives you a subject line written to get opened, and adds the judgment call that makes it land. Written to sound human rather than automated.",
    includes: [
      "Renewals (7) and pricing & negotiation (3)",
      "At-risk & escalation (6)",
      "Expansion (3), advocacy & win-back (3)",
      "A pro tip on every single script",
    ],
    stats: ["22 scripts", "5 categories", "15 pages", "1 pro tip each"],
  },
  {
    slug: "success-plan",
    url: "https://zachsmith43.gumroad.com/l/Successplantracker",                          // <- paste the Gumroad link here
    name: "Success Plan + Tracker",
    price: 24,
    format: "Word + Excel",
    stage: "Plan",
    cover: "/images/covers/success-plan.jpg",
    tagline: "The mutual plan your customer will actually co-sign.",
    summary: "Replaces they seem happy with an agreement. Objectives, metrics with baselines and targets, owners on both sides, and a tracker that keeps score between reviews so the renewal isn't a surprise.",
    includes: [
      "Nine guided sections plus a one-page exec summary",
      "A fully worked example, not empty fields",
      "Mutual action plan with sign-off",
      "Tracker auto-calculates % to target and status",
    ],
    stats: ["9 plan sections", "2 files", "1 worked example", "0 formulas to write"],
  },
  {
    slug: "csm-30-60-90-kit",
    url: "https://zachsmith43.gumroad.com/l/plankit",                          // <- paste the Gumroad link here
    name: "CSM 30-60-90 Plan Kit",
    price: 24,
    format: "Word + PowerPoint",
    stage: "Career",
    cover: "/images/covers/csm-30-60-90-kit.jpg",
    tagline: "Win the interview, then own your first quarter.",
    summary: "Built on one rule: hiring panels hire deliverables. Every goal names a thing, a number and a date — and the kit tells you what panels are actually scoring while you present.",
    includes: [
      "Editable plan and nine-slide interview deck",
      "Speaker notes and a fully worked example",
      "Three questions to ask your panel",
      "Five mistakes that quietly kill candidacies",
    ],
    stats: ["8 page plan", "9 deck slides", "3 questions to ask", "1 worked example"],
    forJobSeekers: true,
  },
  {
    slug: "ai-prompt-library",
    url: "https://zachsmith43.gumroad.com/l/baselineprompts",                          // <- paste the Gumroad link here
    name: "45 AI Prompts for Customer Success and Account Managers",
    price: 19.99,
    format: "Word + plain text",
    stage: "AI layer",
    cover: "/images/covers/ai-prompt-library.jpg",
    tagline: "Turns messy notes into finished CS work.",
    summary: "45 prompts organised by the job you're doing, not by feature. Works with ChatGPT, Claude, Gemini or Copilot. Paste messy call notes, get a filled success plan. Paste usage data, get scorecard ratings with the evidence shown.",
    includes: [
      "Onboarding, health & risk, success planning",
      "QBRs, renewals & expansion, weekly rhythm",
      "24 prompts wired to the toolkit, 21 standalone",
      "Account context block and a 7-step running guide",
    ],
    stats: ["45 prompts", "6 workflows", "24 wired to the toolkit", "21 standalone"],
  },
];

const RESOURCE_GROUPS = [
  { goal: "Get interviews", items: [
    { kind: "Video", len: "12 min", title: "Rewriting a CSM resume around retention numbers", desc: "Line-by-line edit of a real resume that was getting no callbacks." },
    { kind: "Guide", len: "8 min read", title: "The 14 CS interview questions that actually get asked", desc: "With the follow-up each one is fishing for." },
    { kind: "Template", len: "Free", title: "Outreach note to a CS hiring manager", desc: "Short, specific, no flattery. Two versions: cold and referred." } ] },
  { goal: "Survive the first 90 days", items: [
    { kind: "Video", len: "18 min", title: "Your first book handoff, without losing an account", desc: "What to ask the departing CSM before their laptop gets wiped." },
    { kind: "Guide", len: "10 min read", title: "Reading a book of business you did not build", desc: "Which accounts to call in week one, and which to leave alone." } ] },
  { goal: "Do the job better", items: [
    { kind: "Video", len: "22 min", title: "Running a QBR an executive will not reschedule", desc: "Structure, timing, and the slide to cut." },
    { kind: "Guide", len: "14 min read", title: "Building a health score that predicts churn", desc: "Why usage-only models fail and what to weight instead." },
    { kind: "Video", len: "9 min", title: "The renewal conversation, four months early", desc: "Where the uplift gets won or lost." } ] },
  { goal: "Handle a layoff", items: [
    { kind: "Guide", len: "6 min read", title: "The first 72 hours after a CS layoff", desc: "Severance, references, and what to take with you before access is cut." },
    { kind: "Guide", len: "9 min read", title: "Explaining a layoff in an interview", desc: "Three framings, and the one that stops the follow-up question." } ] },
];

/* The two rail slots on the job board. Until a slot sells, the board shows
   "Hiring now" (upper) and "New this week" (lower) in its place. When one
   sells: set sold to true, put the advertiser's 300 × 250 picture in /public
   (for example public/ads/acme.png), and fill in image ("/ads/acme.png"),
   href (where a click goes) and alt (what the picture says). */
const AD_SLOTS = [
  { id: "rail-a", label: "Board rail, upper", size: "300 × 250", price: "$299 / month", sold: false, image: "", href: "", alt: "" },
  { id: "rail-b", label: "Board rail, lower", size: "300 × 250", price: "$199 / month", sold: false, image: "", href: "", alt: "" },
];

/* Featured listings are bought on Gumroad. The Featured listing card and the
   "Feature a role" button both open this checkout. Empty it to go back to
   booking by email. */
const FEATURED_CHECKOUT_URL = "https://zachsmith43.gumroad.com/l/30daylisting";
const featuredHref = () => FEATURED_CHECKOUT_URL || "mailto:" + BRAND.contactEmail + "?subject=Featured%20listing";

/* The newsletter sponsor package is switched off until the newsletter
   launches. Set this to true to offer it again. */
const SHOW_NEWSLETTER_SPONSOR = false;

const AD_PACKAGES = [
  { name: "Featured listing", price: "$39", unit: "per job, 30 days", what: "Your role sits at the top of the board with an amber edge and a pinned position, above the daily feed.", stats: ["Top of board for 30 days", "Shown first in every sort", "Amber featured treatment"], checkout: true },
  { name: "Newsletter sponsor", price: "$89", unit: "per issue", what: "A single sponsor slot near the top of the weekly issue. Plain text, written in the newsletter's voice, no banner.", stats: ["One sponsor per issue", "Above the job roundup", "Copy written with you"] },
  { name: "Board rail", price: "$299", unit: "per month", what: "A 300 × 250 unit in the right rail of the job board, visible on every filtered view.", stats: ["Runs on all board views", "Two slots total, ever", "Monthly reporting"] },
];
const AD_OFFERS = AD_PACKAGES.filter((p) => p.name !== "Newsletter sponsor" || SHOW_NEWSLETTER_SPONSOR);
const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five"];

/* --- helpers ------------------------------------------------------------- */
const money = (n) => "$" + Math.round(n / 1000) + "k";
const ago = (d) => (d == null ? "" : d === 0 ? "today" : d === 1 ? "yesterday" : d + " days ago");
/* jobs.json stores the posting date itself, not "3 days ago", so the file
   doesn't change every night for every listing. The age is worked out here. */
const daysSince = (iso) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86400000));
};
const prepareJob = (j) => (j.postedAt ? { ...j, posted: daysSince(j.postedAt) } : j);
/* "Remote or Hybrid", "Remote, Hybrid or Onsite" */
const orList = (xs) => (xs.length < 2 ? xs[0] || "" : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);
/* --- board polish (21 November 2026) --------------------------------------- */
/* Pay bars share one scale, so ranges compare at a glance. A range past either
   end is drawn at the edge; the numbers beside the bar stay exact. */
const PAY_SCALE = [40000, 320000];
const payPct = (n) => Math.max(0, Math.min(100, ((n - PAY_SCALE[0]) / (PAY_SCALE[1] - PAY_SCALE[0])) * 100));
/* The "Customer success roles" quick pick: every type except the roles around it. */
const CS_FAMILIES = ["Customer Success", "Account Management", "Technical Account Management", "Onboarding", "Renewals", "CS Operations", "Leadership"];
const isRemoteJob = (j) => (j.modes || [j.mode]).includes("Remote");
const isFreshJob = (j) => j.posted != null && j.posted <= 7;
const hasPayRange = (j) => j.min != null && j.max != null;
/* Some locations arrive with leftovers once "Hybrid" or "US" is taken out:
   "Remote — ()", "New York, NY •", "Denver, CO - ; Austin, TX". The collector now
   cleans these at the source; this tidies anything already on the board. */
const cleanLoc = (v) => String(v || "").replace(/[•·]/g, ";").split(";")
  .map((x) => x.replace(/\(\s*[,\-–—\s]*\)/g, "").replace(/\s+[\-–—]\s*(?=,)/g, "").replace(/\s+[\-–—]\s+(?=\+)/g, " ").replace(/\s{2,}/g, " ").replace(/^[,\s\-–—]+|[,\s\-–—]+$/g, "").trim())
  .filter(Boolean).join("; ");
/* "Refreshed 3 hours ago", from the time the board was built. */
const sinceText = (iso) => {
  const t = Date.parse(iso);
  if (!isFinite(t)) return "";
  const h = Math.max(0, Math.floor((Date.now() - t) / 36e5));
  if (h < 1) return "under an hour ago";
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};
const fmtNum = (n) => Number(n || 0).toLocaleString("en-US");

const markColors = ["#0B6E4F", "#1F4E6B", "#6B3F5E", "#5A4A21", "#2F4858", "#6B3A2E"];
const markFor = (name) => markColors[String(name).length % markColors.length];
const hasBook = (b) => b && b !== "Not listed" && b !== "—";
/* lowercase, strip punctuation, collapse whitespace — used by search on both
   the query and the job text so the two always match the same way */
/* Paste any YouTube or Loom link and the site works out the thumbnail. */
const videoThumb = (url) => {
  if (!url) return null;
  const yt = String(url).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (yt) return `https://img.youtube.com/vi/${yt[1]}/mqdefault.jpg`;
  return null;
};
const fmtDate = (d) => {
  const t = new Date(d);
  return isFinite(t) ? t.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : String(d || "");
};
// Accents are folded too, so "Montreal" finds "Montréal".
const normalizeText = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/* --- places in the search box -------------------------------------------------
   The one search box also finds places: a state or province ("Texas", "TX",
   "Ontario"), a city ("Austin", "St. Louis"), a nickname ("NYC", "Bay Area",
   "DFW"), "remote" or "hybrid", and "US" or "Canada". A place matches a role's
   location (or its title or company, so a company called Aurora still turns
   up), and a state finds its cities: "Texas" finds "Austin, TX" and a role
   listed only as "Austin". Everything else in the query searches titles,
   companies, tools and locations as before. Add cities and nicknames freely. */
const REGIONS = [
  ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"],
  ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"],
  ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"],
  ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"],
  ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"],
  ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"],
  ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"],
  ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"],
  ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
  ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"], ["PR", "Puerto Rico"],
  ["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"],
  ["NL", "Newfoundland and Labrador"], ["NS", "Nova Scotia"], ["NT", "Northwest Territories"], ["NU", "Nunavut"],
  ["ON", "Ontario"], ["PE", "Prince Edward Island"], ["QC", "Quebec"], ["SK", "Saskatchewan"], ["YT", "Yukon"],
];
const REGION_NAME = Object.fromEntries(REGIONS.map(([c, n]) => [c.toLowerCase(), n]));
const CANADA_CODES = new Set(["ab", "bc", "mb", "nb", "nl", "ns", "nt", "nu", "on", "pe", "qc", "sk", "yt"]);
/* Codes that are also everyday words or job jargon ("in", "or", "co-founder",
   "MA", "GA"). Typed in capitals, or right after a city ("Portland or",
   "Boston ma"), they mean the place; otherwise they're ordinary words. */
const SHY_CODES = new Set(["in", "or", "me", "ok", "hi", "oh", "on", "de", "id", "co", "ma", "va", "ga", "ne", "pa", "md", "ms", "al", "mo", "mi", "ar", "mt", "sd", "nd", "ab", "pe", "mb", "ns", "nb", "nl", "nt", "nu", "yt", "sk"]);
/* Cities with their state or province, so a role listed only as "Austin" or
   "Toronto" still turns up for "Texas" or "Ontario". */
const CITY_REGION = {
  "new york city": "ny", nyc: "ny", manhattan: "ny", brooklyn: "ny", queens: "ny", bronx: "ny", albany: "ny", buffalo: "ny", rochester: "ny",
  "san francisco": "ca", sf: "ca", "los angeles": "ca", "palo alto": "ca", "mountain view": "ca", sunnyvale: "ca", "san mateo": "ca",
  "san jose": "ca", "redwood city": "ca", "santa clara": "ca", "san diego": "ca", irvine: "ca", oakland: "ca", redlands: "ca",
  "menlo park": "ca", hawthorne: "ca", "el segundo": "ca", "costa mesa": "ca", "long beach": "ca", "santa monica": "ca",
  sacramento: "ca", carlsbad: "ca", "foster city": "ca", fremont: "ca", berkeley: "ca", emeryville: "ca", cupertino: "ca",
  pasadena: "ca", burbank: "ca", "culver city": "ca", "san bruno": "ca", "south san francisco": "ca", burlingame: "ca",
  pleasanton: "ca", "walnut creek": "ca", "santa barbara": "ca", "newport beach": "ca", "westlake village": "ca", milpitas: "ca",
  chicago: "il", evanston: "il", austin: "tx", dallas: "tx", houston: "tx", "san antonio": "tx", plano: "tx", irving: "tx",
  "fort worth": "tx", frisco: "tx", bastrop: "tx", richardson: "tx", addison: "tx",
  boston: "ma", cambridge: "ma", somerville: "ma", waltham: "ma", denver: "co", boulder: "co", "colorado springs": "co", broomfield: "co",
  atlanta: "ga", alpharetta: "ga", seattle: "wa", bellevue: "wa", redmond: "wa", kirkland: "wa", tacoma: "wa", spokane: "wa",
  "washington dc": "dc", "washington d c": "dc", philadelphia: "pa", pittsburgh: "pa",
  miami: "fl", tampa: "fl", orlando: "fl", "fort lauderdale": "fl", jacksonville: "fl", "boca raton": "fl", "st petersburg": "fl",
  phoenix: "az", scottsdale: "az", tempe: "az", chandler: "az",
  charlotte: "nc", raleigh: "nc", durham: "nc", "chapel hill": "nc", cary: "nc", morrisville: "nc", greensboro: "nc",
  mclean: "va", arlington: "va", reston: "va", vienna: "va", tysons: "va", herndon: "va", richmond: "va", alexandria: "va", fairfax: "va",
  bethesda: "md", "north bethesda": "md", baltimore: "md", rockville: "md",
  minneapolis: "mn", "st paul": "mn", "saint paul": "mn", "eden prairie": "mn",
  "salt lake city": "ut", lehi: "ut", "south jordan": "ut", draper: "ut", provo: "ut",
  nashville: "tn", memphis: "tn", indianapolis: "in", detroit: "mi", "ann arbor": "mi", "grand rapids": "mi", "farmington hills": "mi",
  "st louis": "mo", "saint louis": "mo", "kansas city": "mo", "overland park": "ks", portland: "or", "las vegas": "nv", reno: "nv",
  milwaukee: "wi", madison: "wi", cincinnati: "oh", cleveland: "oh", columbus: "oh", dayton: "oh", toledo: "oh",
  omaha: "ne", lincoln: "ne", "des moines": "ia", louisville: "ky", honolulu: "hi", "jersey city": "nj", newark: "nj",
  hoboken: "nj", princeton: "nj", stamford: "ct", "new haven": "ct", hartford: "ct", providence: "ri", "new orleans": "la",
  birmingham: "al", "oklahoma city": "ok", tulsa: "ok", albuquerque: "nm", boise: "id", anchorage: "ak", bentonville: "ar",
  greenville: "sc", charleston: "sc",
  toronto: "on", ottawa: "on", mississauga: "on", kitchener: "on", waterloo: "on", markham: "on", vancouver: "bc", burnaby: "bc",
  victoria: "bc", montreal: "qc", "quebec city": "qc", calgary: "ab", edmonton: "ab", winnipeg: "mb", halifax: "ns",
  regina: "sk", saskatoon: "sk",
};
const BAY_AREA = ["bay area", "san francisco", "sf", "oakland", "san jose", "palo alto", "mountain view", "sunnyvale", "menlo park",
  "redwood city", "san mateo", "santa clara", "berkeley", "cupertino", "emeryville", "foster city", "burlingame",
  "south san francisco", "fremont", "san bruno", "pleasanton", "walnut creek", "milpitas"];
const NYC_AREA = ["new york city", "nyc", "new york", "manhattan", "brooklyn", "queens", "bronx", "staten island"];
const SOCAL = ["los angeles", "san diego", "irvine", "santa monica", "pasadena", "long beach", "newport beach", "costa mesa",
  "el segundo", "culver city", "burbank", "hawthorne", "carlsbad", "orange county", "redlands", "westlake village"];
const TRIANGLE = ["raleigh", "durham", "chapel hill", "cary", "morrisville", "research triangle"];
const GTA = ["toronto", "mississauga", "markham", "vaughan", "brampton", "oakville", "richmond hill"];
/* Nicknames people type for a city or region. */
const PLACE_ALIASES = {
  nyc: { texts: NYC_AREA }, "new york city": { texts: NYC_AREA },
  sf: { texts: ["san francisco", "sf"] }, "san fran": { texts: ["san francisco", "sf"] }, "san francisco": { texts: ["san francisco", "sf"] },
  "bay area": { texts: BAY_AREA }, "sf bay area": { texts: BAY_AREA }, "san francisco bay area": { texts: BAY_AREA }, "silicon valley": { texts: BAY_AREA },
  norcal: { texts: [...BAY_AREA, "sacramento"] }, "northern california": { texts: [...BAY_AREA, "sacramento"] },
  socal: { texts: SOCAL }, "southern california": { texts: SOCAL },
  la: { codes: ["la"], texts: ["los angeles"] },
  dc: { codes: ["dc"] }, "d c": { codes: ["dc"] }, "washington dc": { codes: ["dc"] }, "washington d c": { codes: ["dc"] },
  washington: { codes: ["wa", "dc"] },
  philly: { texts: ["philadelphia"] }, vegas: { texts: ["las vegas"] }, atl: { texts: ["atlanta"] }, slc: { texts: ["salt lake city"] },
  nola: { texts: ["new orleans"] }, dfw: { texts: ["dallas", "fort worth", "plano", "irving", "frisco", "richardson", "addison"] },
  "twin cities": { texts: ["minneapolis", "st paul", "saint paul"] },
  "st louis": { texts: ["st louis", "saint louis"] }, "saint louis": { texts: ["st louis", "saint louis"] },
  "st paul": { texts: ["st paul", "saint paul"] }, "saint paul": { texts: ["st paul", "saint paul"] },
  "research triangle": { texts: TRIANGLE }, rtp: { texts: TRIANGLE },
  gta: { texts: GTA }, "greater toronto": { texts: GTA }, "greater toronto area": { texts: GTA },
  pnw: { codes: ["wa", "or"], texts: ["pacific northwest"] }, "pacific northwest": { codes: ["wa", "or"], texts: ["pacific northwest"] },
  "new england": { codes: ["ma", "ct", "ri", "nh", "vt", "me"], texts: ["new england"] },
  midwest: { codes: ["il", "in", "ia", "ks", "mi", "mn", "mo", "ne", "nd", "oh", "sd", "wi"], texts: ["midwest"] },
  "east coast": { codes: ["me", "nh", "ma", "ri", "ct", "ny", "nj", "pa", "de", "md", "dc", "va", "nc", "sc", "ga", "fl"], texts: ["east coast"] },
  "west coast": { codes: ["ca", "or", "wa"], texts: ["west coast"] },
};
const MODE_WORDS = { remote: "Remote", "fully remote": "Remote", wfh: "Remote", "work from home": "Remote", hybrid: "Hybrid", onsite: "Onsite", "on site": "Onsite", "in office": "Onsite", "in person": "Onsite" };
/* Words that carry no meaning in a job search ("csm jobs in austin"). */
const FILLER = new Set(["in", "near", "around", "at", "on", "to", "from", "with", "by", "within", "jobs", "job", "roles", "role", "positions", "position", "openings", "opening", "based", "the", "a", "an", "for", "of", "and", "or"]);
/* Short forms people type for role titles. */
const SEARCH_ABBREV = {
  csm: ["customer success manager", "customer success management"], cs: ["customer success"],
  tam: ["technical account manager", "technical account management"], am: ["account manager", "account management"],
  pm: ["product manager", "product management"], pmm: ["product marketing manager", "product marketing"],
  se: ["sales engineer", "solutions engineer", "sales engineering", "solutions engineering"],
  cx: ["customer experience"], ae: ["account executive"],
};

/* Every phrase the search box recognises as a place, longest phrases checked first. */
const PLACE_WORDS = (() => {
  const m = new Map();
  const add = (phrase, term) => { const k = normalizeText(phrase); if (k && !m.has(k)) m.set(k, term); };
  for (const [k, mode] of Object.entries(MODE_WORDS)) add(k, { mode });
  for (const w of ["us", "usa", "u s", "u s a", "united states", "united states of america", "america"]) add(w, { us: true });
  for (const w of ["canada", "canadian"]) add(w, { canada: true });
  for (const [alias, t] of Object.entries(PLACE_ALIASES)) add(alias, { ...t, name: alias });
  for (const [code, name] of REGIONS) add(name, { codes: [code.toLowerCase()], name });
  add("newfoundland", { codes: ["nl"], name: "newfoundland" });
  add("pei", { codes: ["pe"], name: "pei" });
  for (const city of Object.keys(CITY_REGION)) add(city, { texts: [city], name: city });
  return m;
})();

/* "csm jobs in Austin, TX" → [word "csm", place Austin, place TX]. */
function parseSearch(raw) {
  const words = String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const low = words.map((w) => w.toLowerCase());
  const terms = [];
  let afterPlace = false;
  for (let i = 0; i < low.length;) {
    let hit = null, n = 0;
    for (let len = Math.min(5, low.length - i); len >= 1 && !hit; len--) {
      const t = PLACE_WORDS.get(low.slice(i, i + len).join(" "));
      if (t) { hit = t; n = len; }
    }
    if (!hit && low[i].length === 2 && REGION_NAME[low[i]] && (!SHY_CODES.has(low[i]) || words[i] === words[i].toUpperCase() || afterPlace)) {
      hit = { codes: [low[i]] }; n = 1;
    }
    if (hit) {
      terms.push({ kind: hit.mode ? "mode" : "place", ...hit });
      afterPlace = !hit.mode;
      i += n;
      continue;
    }
    afterPlace = false;
    if (!FILLER.has(low[i])) terms.push({ kind: "word", text: low[i] });
    i += 1;
  }
  return terms;
}

/* Where a role is: its location text, the states and provinces it names
   (directly, by full name, or through a known city), and whether it's in the
   US, Canada or both. Built once per role when the board loads. */
const NAME_TO_CODE = Object.fromEntries([
  ...REGIONS.map(([c, n]) => [normalizeText(n), c.toLowerCase()]),
  ["washington dc", "dc"], ["washington d c", "dc"], ["newfoundland", "nl"], ["kansas city", "mo"],
]);
const byLength = (a, b) => b.length - a.length;
const phraseRe = (list) => new RegExp(" (" + list.sort(byLength).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?= )", "g");
const REGION_RE = phraseRe(Object.keys(NAME_TO_CODE));
const CITY_RE = phraseRe(Object.keys(CITY_REGION));

function placeIndex(j) {
  const segs = [j.location, ...(j.locations || [])].filter(Boolean).join(";").split(/[;•·]|\+\s*\d*\s*more/);
  const codes = new Set();
  const texts = [];
  let us = false, ca = false;
  for (const seg0 of segs) {
    const seg = seg0.replace(/\bU\.S\.A\.?/g, "USA").replace(/\bU\.S\.?/g, "US");
    const norm = normalizeText(seg);
    if (!norm) continue;
    texts.push(norm);
    if (/\b(US|USA)\b/.test(seg) || /united states/i.test(seg)) us = true;
    if (/\bcanada\b/i.test(seg) || /\bCAN\b/.test(seg)) ca = true;
    if (/north america/i.test(seg)) { us = true; ca = true; }
    // "Austin, TX", "Remote — CA", "CA-Menlo Park", "(NY)"
    let named = false;
    for (const m of seg.matchAll(/(?:^|[,(;—–\-\/]\s*)([A-Z]{2})(?![A-Za-z])/g)) {
      const c = m[1].toLowerCase();
      if (REGION_NAME[c]) { codes.add(c); named = true; }
    }
    const padded = " " + norm + " ";
    if (!named) for (const m of padded.matchAll(REGION_RE)) { codes.add(NAME_TO_CODE[m[1]]); named = true; }
    if (!named) for (const m of padded.matchAll(CITY_RE)) codes.add(CITY_REGION[m[1]]);
  }
  for (const c of codes) { if (CANADA_CODES.has(c)) ca = true; else us = true; }
  return { text: " " + texts.join(" | ") + " ", codes, us, ca };
}

/* Does one search term match one role? x is a row from the search index. */
function termHits(t, x) {
  if (t.kind === "word") {
    const alt = SEARCH_ABBREV[t.text];
    return alt ? x.hay.includes(" " + t.text + " ") || alt.some((a) => x.hay.includes(a)) : x.hay.includes(t.text);
  }
  const p = x.place, j = x.job;
  if (t.kind === "mode") return (j.modes || [j.mode]).includes(t.mode) || p.text.includes(" " + t.mode.toLowerCase() + " ");
  if (t.us) return p.us || !p.ca; // the board is US and Canada, so anything not in Canada counts
  if (t.canada) return p.ca;
  if (t.codes && t.codes.some((c) => p.codes.has(c))) return true;
  // For a longer place name only the start must be a word boundary, so
  // "Seattle" still finds "SeattleHQ"; short ones ("sf") must stand alone.
  if (t.texts && t.texts.some((s) => p.text.includes(" " + s + (s.length < 4 ? " " : "")))) return true;
  return !!t.name && x.who.includes(" " + normalizeText(t.name) + " ");
}

/* --- analytics ------------------------------------------------------------ */
/* Umami (loaded in index.html) counts page views by itself. These count the
   clicks that matter: Apply, checkout, template buys, listings and signups,
   so you can see what works and show employers their numbers. If Umami isn't
   loaded (an ad blocker, a test copy of the site), this quietly does nothing. */
function track(event, data) {
  try {
    if (window.umami && typeof window.umami.track === "function") window.umami.track(event, data);
  } catch { /* a click must never fail because of analytics */ }
}
const applyData = (job) => ({ company: String(job.company || ""), role: String(job.title || ""), featured: !!job.featured });

/* --- shared pieces ------------------------------------------------------- */
function Tag({ children, tone }) {
  const map = {
    signal: { bg: C.signalSoft, fg: C.signal, bd: "#CBE2D8" },
    flag: { bg: C.flagSoft, fg: C.flag, bd: "#EADFBC" },
    featured: { bg: C.flagTag, fg: C.flagInk, bd: C.flagLine, w: 700 },
    plain: { bg: "#F2F5F4", fg: C.muted, bd: C.ruleSoft },
  };
  const t = map[tone] || map.plain;
  return <span style={{ background: t.bg, color: t.fg, border: "1px solid " + t.bd, borderRadius: 4, padding: "3px 7px", fontSize: 12, fontWeight: t.w || 500, whiteSpace: "nowrap", display: "inline-block" }}>{children}</span>;
}

function Mark({ name, size = 40 }) {
  return <div aria-hidden="true" style={{ width: size, height: size, flex: "0 0 auto", background: markFor(name), color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: size * 0.42, borderRadius: 3, letterSpacing: "-0.02em" }}>{String(name).slice(0, 2).toUpperCase()}</div>;
}

function Button({ children, href, onClick, kind = "primary", wide, className }) {
  const s0 = { primary: { bg: C.signal, fg: "#fff", bd: C.signal }, dark: { bg: C.ink, fg: "#fff", bd: C.ink }, ghost: { bg: "transparent", fg: C.ink, bd: C.rule } }[kind];
  const s = { background: s0.bg, color: s0.fg, border: "1px solid " + s0.bd, borderRadius: 5, padding: "10px 18px", fontSize: 14, fontWeight: 600, fontFamily: FONT, cursor: "pointer", textDecoration: "none", display: wide ? "block" : "inline-block", textAlign: "center", width: wide ? "100%" : "auto" };
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={className} style={s}>{children}</a>;
  return <button onClick={onClick} className={className} style={s}>{children}</button>;
}

function PageHead({ title, sub }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <h1 style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-0.035em", color: C.ink, margin: 0, lineHeight: 1.08 }}>{title}</h1>
      {sub && <p style={{ margin: "10px 0 0", fontSize: 16, color: C.body, maxWidth: "62ch", lineHeight: 1.55 }}>{sub}</p>}
    </div>
  );
}

/* --- addresses ------------------------------------------------------------- */
/* Every tab has its own address, so a link can go straight to it: send an
   employer www.renewalcs.com/advertise. netlify.toml already serves the app
   at every path, so these work on refresh and when shared. If the domain
   ever changes, change SITE_URL here, the address in index.html (preview
   image and analytics), public/robots.txt and public/sitemap.xml, and the
   redirect at the top of netlify.toml. */
const SITE_URL = "https://www.renewalcs.com";

/* --- work-mode pages ---------------------------------------------------------
   Remote, hybrid and onsite customer success jobs, each at its own address for
   the searches people make on Google ("remote customer success jobs"). Each is
   the board itself, opened on that work mode with the seven customer success
   role types, with its own heading, page title, description and live numbers.
   "Browse customer success jobs" under the board links to all three, which is
   how visitors and Google find them; each address is also in
   public/sitemap.xml. The pay median counts US roles only, because Canadian
   roles post in Canadian dollars and the board doesn't record the currency. */
const CS_RANGE = "from CSM and account management to TAM, onboarding, renewals, CS ops and leadership";
const modePage = (mode, description) => {
  const word = mode.toLowerCase();
  return {
    key: "cs-" + word, path: "/customer-success-jobs/" + word, link: mode, mode, csOnly: true, payLabel: "median US pay",
    h1: `${mode} customer success jobs`, title: `${mode} customer success jobs — Renewal`, description,
    lead: (v) => <>{v.n} {word} customer success roles at {v.cos} {v.cosWord}, {CS_RANGE}.</>,
  };
};
const LANDINGS = [
  modePage("Remote", "Remote customer success jobs: CSM, account manager, TAM, onboarding and renewals roles, with pay shown wherever the employer published it."),
  modePage("Hybrid", "Hybrid customer success jobs, part home and part office: CSM, account manager, TAM and onboarding roles, with pay shown wherever it's published."),
  modePage("Onsite", "Onsite, in-office customer success jobs: CSM, account manager, TAM and onboarding roles, with pay shown wherever the employer published it."),
];
const LANDING_BY_KEY = Object.fromEntries(LANDINGS.map((l) => [l.key, l]));
/* The view a page opens with, and what "Clear filters" goes back to. */
const startOf = (l) => ({ q: (l && l.q) || "", family: (l && l.family) || "All roles", mode: (l && l.mode) || "Any", csOnly: !!(l && l.csOnly) });
const filterOf = (s) => ({ family: s.family, mode: s.mode, segment: "Any", minPay: 0, payOnly: false, newOnly: false, csOnly: s.csOnly, company: null });
const fromLandings = (field) => Object.fromEntries(LANDINGS.map((l) => [l.key, l[field]]));

const PATHS = { jobs: "/", newsletter: "/newsletter", templates: "/templates", resources: "/resources", advertise: "/advertise", privacy: "/privacy", about: "/about", accessibility: "/accessibility", ...fromLandings("path") };
const TITLES = {
  ...fromLandings("title"),
  jobs: "Customer success jobs for CSMs, AMs and TAMs — Renewal",
  newsletter: "The Friday roundup newsletter — Renewal",
  templates: "Customer success templates — Renewal",
  resources: "Free resources — Renewal",
  advertise: "Advertise or post a customer success job — Renewal",
  privacy: "Privacy — Renewal",
  about: "About Renewal — a customer success job board built by a CSM",
  accessibility: "Accessibility — Renewal",
};

/* What search engines show under each page's title. The home page's matches
   the description in index.html. Keep each under about 155 characters. */
const DESCRIPTIONS = {
  ...fromLandings("description"),
  jobs: "Customer success jobs and the roles around them: account managers, TAMs, solutions engineers and product people. Pay shown wherever the employer published it.",
  newsletter: "The Friday roundup, a weekly email of the customer success roles worth a look, is coming soon. Until then, every role is on the board.",
  templates: "Customer success templates from Baseline: health scorecards, QBR decks, onboarding playbooks, renewal scripts and success plans that work as one system.",
  resources: "Free customer success resources, sorted by what you're trying to do. Nothing gated.",
  advertise: "Post a customer success job free, or feature it for $39. Reach CSMs, account managers, renewals and CS ops people who are actively looking.",
  privacy: "What Renewal collects, why, and who holds it. No accounts, no cookies, and nothing sold.",
  about: "Renewal is a curated job board for customer success and the roles around it, from TAMs to product managers. Roles come straight from the employer.",
  accessibility: "Use Renewal with a screen reader, the keyboard or read-aloud, and see how to report a problem. Options are saved only in your browser.",
};

/* Structured data for the About page: tells search engines who runs the site.
   Google reads it from the page once the app has drawn it. */
const ABOUT_LD = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  "@id": SITE_URL + "/about#page",
  url: SITE_URL + "/about",
  name: "About Renewal",
  description: DESCRIPTIONS.about,
  inLanguage: "en-US",
  isPartOf: { "@type": "WebSite", "@id": SITE_URL + "/#website", name: "Renewal", url: SITE_URL + "/" },
  mainEntity: {
    "@type": "Organization",
    "@id": SITE_URL + "/#organization",
    name: "Renewal",
    url: SITE_URL + "/",
    email: BRAND.contactEmail,
    slogan: BRAND.line,
    description: "A curated job board for customer success and the roles around it: customer success managers, account managers, TAMs, onboarding, renewals, CS operations, CS leadership, solutions and sales engineering, product management, product marketing and product specialists.",
    parentOrganization: { "@type": "Organization", name: "Baseline" },
    founder: BRAND.founder ? { "@type": "Person", name: BRAND.founder, jobTitle: "Founder", knowsAbout: ["Customer success", "Education", "Education technology"] } : undefined,
    knowsAbout: ["Customer success", "Customer success management", "Account management", "Technical account management", "Customer onboarding", "Renewals", "Customer success operations", "Solutions engineering", "Sales engineering", "Product management", "Product marketing"],
  },
};

/* Other spellings of the board that should keep working. */
const PATH_ALIASES = { "/jobs": "jobs", "/index.html": "jobs", "/customer-success-jobs": "jobs" };
const normPath = (pathname) => String(pathname || "/").toLowerCase().replace(/\/+$/, "") || "/";

function tabFromPath(pathname) {
  const p = normPath(pathname);
  const k = Object.keys(PATHS).find((key) => PATHS[key] === p) || PATH_ALIASES[p];
  return !k || (k === "resources" && !SHOW_FREE_RESOURCES) ? "jobs" : k;
}

/* An address that isn't a page (a typo, an old link) used to show the whole
   board, and Google counts copies like that as "soft 404s". It now gets a
   "Page not found" page with a noindex tag, which is Google's advice for
   single-page sites whose server answers every address with the app. */
function isPagePath(pathname) {
  const p = normPath(pathname);
  return Object.values(PATHS).includes(p) || Object.prototype.hasOwnProperty.call(PATH_ALIASES, p);
}

/* A link to another tab. It's a real link, so it can be opened in a new tab,
   copied, and followed by search engines; a plain click switches tabs in
   place without reloading the page. */
function TabLink({ to, setTab, onNavigate, style, children, ...rest }) {
  return (
    <a
      {...rest}
      href={PATHS[to] || "/"}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        setTab(to);
        if (onNavigate) onNavigate();
      }}
      style={{ textDecoration: "none", ...style }}
    >{children}</a>
  );
}

/* --- accessibility ---------------------------------------------------------
   Two layers. The site itself works with screen readers (VoiceOver, NVDA, JAWS,
   TalkBack) and the keyboard for everyone, with nothing to switch on: a skip
   link, headings for every role, spoken result counts, and focus that follows
   you from page to page. On top of that, the Accessibility page in the footer
   offers options that are OFF until someone turns them on, and change nothing
   for anyone else: Read aloud (the browser's own voice; nothing is sent
   anywhere), single-key shortcuts, and display aids. Choices are saved in that
   person's browser only. */
const A11Y_KEY = "renewal-a11y";
const A11Y_DEFAULTS = { readAloud: false, rate: 1, keys: false, focus: false, underline: false, calm: false };
function loadA11y() {
  try {
    const v = JSON.parse(window.localStorage.getItem(A11Y_KEY) || "{}");
    return { ...A11Y_DEFAULTS, ...(v && typeof v === "object" ? v : {}) };
  } catch { return { ...A11Y_DEFAULTS }; }
}
function saveA11y(s) {
  try { window.localStorage.setItem(A11Y_KEY, JSON.stringify(s)); } catch { /* private browsing: works for this visit */ }
}
const calmMotion = () => document.documentElement.classList.contains("a11y-calm") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Words a voice reads more naturally: "Austin, TX" → "Austin, Texas",
   "$90k–$120k" → "90 to 120 thousand dollars". */
function speakable(text) {
  return String(text || "")
    .replace(/\$(\d+)k\s*[–-]\s*\$(\d+)k/g, "$1 to $2 thousand dollars")
    .replace(/\$(\d+)k\b/g, "$1 thousand dollars")
    .replace(/,\s*([A-Z]{2})\b/g, (m, c) => (REGION_NAME[c.toLowerCase()] && c !== "DC" ? ", " + REGION_NAME[c.toLowerCase()] : m))
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/(^|\s)\+\s/g, "$1plus ")
    .replace(/\s+/g, " ")
    .trim();
}

/* Read aloud: the browser's built-in speech. Long text goes in sentence-sized
   pieces, because some browsers stop a single long utterance part-way. */
const voice = {
  on: false,
  rate: 1,
  ok() { return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function"; },
  speak(text, interrupt) {
    if (!this.ok() || !text) return;
    const synth = window.speechSynthesis;
    if (interrupt) synth.cancel();
    const parts = String(text).match(/[^.!?]+[.!?]*\s*/g) || [String(text)];
    let chunk = "";
    const flush = () => {
      if (!chunk.trim()) return;
      const u = new window.SpeechSynthesisUtterance(chunk.trim());
      u.rate = this.rate;
      u.lang = "en-US";
      synth.speak(u);
      chunk = "";
    };
    for (const p of parts) { if ((chunk + p).length > 220) flush(); chunk += p; }
    flush();
  },
  say(text, interrupt = true) { if (this.on) this.speak(speakable(text), interrupt); },
  stop() { if (this.ok()) window.speechSynthesis.cancel(); },
};

/* Announcements: a visually hidden live region for screen readers, and the
   voice when Read aloud is on. */
const a11yBus = new Set();
function announce(text) {
  for (const f of a11yBus) { try { f(text); } catch { /* never let this break the page */ } }
  voice.say(text, false);
}
function LiveRegion() {
  const [msg, setMsg] = useState("");
  useEffect(() => {
    let t;
    const on = (text) => { setMsg(""); clearTimeout(t); t = setTimeout(() => setMsg(text), 80); };
    a11yBus.add(on);
    return () => { a11yBus.delete(on); clearTimeout(t); };
  }, []);
  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{msg}</div>;
}

const SHORTCUT_HELP = "Shortcuts. J and K: next and previous role. H: next heading, and Shift H to go back. Slash: the search box. R: read the current role or section. S or Escape: stop reading. Tab moves between links and buttons, and Enter opens a role.";

/* An element's text as a screen reader hears it: aria-hidden parts left out,
   visually hidden parts (the pauses, "Posted") left in. */
function heardText(el) {
  let out = "";
  const walk = (n) => {
    if (n.nodeType === 3) { out += n.nodeValue; return; }
    if (n.nodeType !== 1 || n.getAttribute("aria-hidden") === "true") return;
    if (/^(H[1-6]|P|DIV|LI|TR)$/.test(n.tagName)) out += " ";
    for (const c of n.childNodes) walk(c);
  };
  walk(el);
  return out.replace(/\s+/g, " ").replace(/\s+([.,])/g, "$1").trim();
}

/* What Read aloud says when something gets focus: its name, what it is, and its state. */
function describeEl(el) {
  if (!el || el === document.body) return "";
  const text = (v) => String(v || "").replace(/\s+/g, " ").trim();
  let name = text(el.getAttribute("aria-label"));
  const by = el.getAttribute("aria-labelledby");
  if (!name && by) name = text(by.split(" ").map((id) => document.getElementById(id)?.textContent).join(" "));
  if (!name && el.labels && el.labels.length) name = text(el.labels[0].textContent);
  const tag = el.tagName;
  if (!name && tag !== "INPUT" && tag !== "SELECT") name = heardText(el).slice(0, 300);
  if (!name) name = text(el.getAttribute("title") || el.getAttribute("placeholder"));
  const role = el.getAttribute("role");
  const bits = [name];
  if (/^H[1-6]$/.test(tag)) bits.push("heading level " + tag[1]);
  else if (role === "switch") bits.push("switch, " + (el.getAttribute("aria-checked") === "true" ? "on" : "off"));
  else if (tag === "A") bits.push(el.target === "_blank" ? "link, opens in a new tab" : "link");
  else if (tag === "BUTTON") bits.push("button");
  else if (tag === "SELECT") bits.push("drop-down list, " + text(el.options[el.selectedIndex]?.text) + " selected");
  else if (tag === "INPUT" && el.type === "checkbox") bits.push("checkbox, " + (el.checked ? "checked" : "not checked"));
  else if (tag === "INPUT" || tag === "TEXTAREA") bits.push(el.value ? "edit text, " + el.value : "edit text, blank");
  const exp = el.getAttribute("aria-expanded");
  if (exp) bits.push(exp === "true" ? "expanded" : "collapsed");
  const pressed = el.getAttribute("aria-pressed");
  if (pressed) bits.push(pressed === "true" ? "on" : "off");
  if (el.getAttribute("aria-current")) bits.push("current page");
  if (el.disabled) bits.push("unavailable");
  return bits.filter(Boolean).join(", ");
}

/* J and K: move between roles on the page. */
function stepJob(dir) {
  const rows = [...document.querySelectorAll("main .job-toggle")];
  if (!rows.length) { voice.say("There are no roles on this page."); return; }
  const at = rows.findIndex((b) => b.closest(".job-row").contains(document.activeElement));
  const next = at === -1 ? (dir > 0 ? 0 : rows.length - 1) : at + dir;
  if (next < 0) { voice.say("That's the first role on this page."); return; }
  if (next >= rows.length) { voice.say("That's the last role on this page. The next page button is just below it."); return; }
  rows[next].focus({ preventScroll: true });
  rows[next].scrollIntoView({ block: "center", behavior: "auto" });
}

/* H and Shift+H: move between headings. A role's heading moves to its button. */
function stepHeading(dir) {
  const hs = [...document.querySelectorAll("main h1, main h2, main h3, main h4")].filter((h) => h.getClientRects().length);
  const cur = document.activeElement || document.body;
  const pos = hs.findIndex((h) => h === cur || h.contains(cur));
  let next;
  if (pos !== -1) next = hs[pos + dir];
  else if (dir > 0) next = hs.find((h) => cur.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING);
  else next = [...hs].reverse().find((h) => cur.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_PRECEDING);
  if (!next) { voice.say(dir > 0 ? "No more headings on this page." : "No earlier headings."); return; }
  const target = next.querySelector("button") || next;
  if (target === next) {
    if (!next.hasAttribute("tabindex")) next.setAttribute("tabindex", "-1");
    next.classList.add("kb-target");
  }
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "center", behavior: "auto" });
}

/* R: read the role you're on, or the section from where you are. */
function readHere() {
  if (!voice.on) return;
  const cur = document.activeElement;
  const row = cur && cur.closest && cur.closest(".job-row");
  if (row) {
    const btn = row.querySelector(".job-toggle");
    const label = btn ? heardText(btn) : "";
    const details = row.querySelector(".job-details");
    const lead = label.replace(/[.\s]*$/, ".");
    voice.say(details ? lead + " " + details.innerText : lead + " Press Enter to open the full posting, then R to hear it.");
    return;
  }
  const sel = "h1, h2, h3, h4, p, li, th, td, dt, dd, label";
  const main = document.querySelector("main");
  if (!main) return;
  const blocks = [...main.querySelectorAll(sel)].filter((el) => el.getClientRects().length && !el.parentElement.closest("p, li, th, td, dd"));
  let i = 0;
  if (cur && main.contains(cur) && cur !== main) {
    i = blocks.findIndex((b) => b === cur || b.contains(cur) || (cur.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    if (i === -1) i = 0;
  }
  const start = blocks[i];
  const level = start && /^H[1-6]$/.test(start.tagName) ? Number(start.tagName[1]) : 9;
  const out = [];
  let size = 0;
  for (let k = i; k < blocks.length && size < 3000; k++) {
    const b = blocks[k];
    if (k > i && /^H[1-6]$/.test(b.tagName) && Number(b.tagName[1]) <= level) break;
    const t = (b.innerText || "").replace(/\s+/g, " ").trim();
    if (t) { out.push(/[.!?:]$/.test(t) ? t : t + "."); size += t.length; }
  }
  voice.say(out.join(" ") || "Nothing to read here.");
}

/* --- header -------------------------------------------------------------- */
function Header({ tab, setTab }) {
  const [open, setOpen] = useState(false);
  // City and role pages sit under Jobs: it stays underlined there, marked as
  // the current section rather than the current page.
  const section = LANDING_BY_KEY[tab] ? "jobs" : tab;
  const current = (k) => (tab === k ? "page" : section === k ? "true" : undefined);
  const tabs = [["jobs", "Jobs"], ["newsletter", "Newsletter"], ["templates", "Templates"], ["resources", "Free resources"], ["advertise", "Advertise"], ["about", "About"]].filter(([k]) => k !== "resources" || SHOW_FREE_RESOURCES);
  return (
    <header style={{ position: "sticky", top: 0, zIndex: 40, background: C.paper, borderBottom: "1px solid " + C.rule }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28, height: 62 }}>
          <TabLink to="jobs" setTab={setTab} onNavigate={() => setOpen(false)} aria-label="Renewal, all jobs" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontFamily: FONT }}>
            <span style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.045em", color: C.ink }}>{BRAND.name}</span>
            <span style={{ width: 7, height: 7, borderRadius: 2, background: C.signal, marginTop: 6 }} />
          </TabLink>
          <nav className="nav-links" aria-label="Main" style={{ gap: 22, alignItems: "center", flex: 1 }}>
            {tabs.map(([k, label]) => (
              <TabLink key={k} to={k} setTab={setTab} aria-current={current(k)} style={{ background: "none", border: "none", padding: "4px 0", cursor: "pointer", fontFamily: FONT, fontSize: 14.5, fontWeight: section === k ? 600 : 450, color: section === k ? C.ink : C.muted, borderBottom: "2px solid " + (section === k ? C.signal : "transparent") }}>{label}</TabLink>
            ))}
          </nav>
          <div className="nav-cta" style={{ gap: 10, marginLeft: "auto" }}>
            <Button kind="ghost" onClick={() => setTab("advertise")}>Post a job</Button>
          </div>
          <button className="nav-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-menu" style={{ marginLeft: "auto", background: "none", border: "1px solid " + C.rule, borderRadius: 5, padding: "7px 11px", fontFamily: FONT, fontSize: 13, fontWeight: 600, color: C.ink, cursor: "pointer" }}>{open ? "Close" : "Menu"}</button>
        </div>
        {open && (
          <nav id="mobile-menu" className="nav-mobile" aria-label="Main" style={{ paddingBottom: 14, gap: 2 }}>
            {tabs.map(([k, label]) => (
              <TabLink key={k} to={k} setTab={setTab} onNavigate={() => setOpen(false)} aria-current={current(k)} style={{ textAlign: "left", background: section === k ? C.surface : "transparent", border: "none", borderRadius: 5, padding: "11px 12px", fontFamily: FONT, fontSize: 15, fontWeight: section === k ? 600 : 450, color: section === k ? C.ink : C.body, cursor: "pointer" }}>{label}</TabLink>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}

/* --- job row ------------------------------------------------------------- */
/* Every field below is conditional. A posting that didn't state a salary,
   a book size, a segment or a stack simply doesn't show those rows — the
   board never fills a gap with a guess. */
function JobRow({ job, open, toggle, last, lead }) {
  const isNew = job.posted != null && job.posted <= 2;
  const edge = job.featured ? C.flag : isNew ? C.signal : "transparent";
  const hasPay = job.min != null && job.max != null;
  const isToday = job.posted != null && job.posted <= 1;
  const loc = cleanLoc(job.location) || "Location not listed";
  // "Remote" next to "Remote" says it twice; show the place only when it adds something.
  const showLoc = loc.toLowerCase() !== String(job.mode || "").toLowerCase();
  const multi = job.locations && job.locations.length > 1;

  // The full posting loads the first time the row opens.
  const [detail, setDetail] = useState(() => (hasInlineDetail(job) ? job : null));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || detail) return;
    let live = true;
    setFailed(false);
    loadDetail(job).then((d) => { if (live) setDetail(d); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [open, detail, job, attempt]);
  // Start fetching on hover or focus, so opening feels instant.
  const warm = () => { if (!detail && job.s != null) loadShard(job.s).catch(() => {}); };

  const d = detail || job;
  const hasSections = d.sections && d.sections.length > 0;
  const variants = d.variants && d.variants.length > 1 ? d.variants : null;

  // Screen readers read the row's own text; these hidden full stops make them
  // pause between the parts instead of running them together.
  const pause = <span className="sr-only">. </span>;
  const detailsId = "jd-" + String(job.id).replace(/[^A-Za-z0-9_-]/g, "-");

  return (
    <article className={"job-row" + (job.featured ? " is-featured" : "")} style={{ background: job.featured ? C.flagTint : C.surface, borderBottom: job.featured ? (last ? "none" : "1px solid " + C.flagLine) : "1px solid " + C.ruleSoft, borderLeft: "3px solid " + edge }}>
      <h3 className="job-h">
      <button className="job-toggle" onClick={toggle} onPointerEnter={warm} onFocus={warm} aria-expanded={open} aria-controls={open ? detailsId : undefined} style={{ width: "100%", background: "none", border: "none", textAlign: "left", padding: "18px 20px", cursor: "pointer", fontFamily: FONT, display: "block" }}>
        <div className="job-head" style={{ display: "flex", gap: 15, alignItems: "flex-start" }}>
          <Mark name={job.company} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 9, flexWrap: "wrap" }}>
              <div className="job-title" style={{ margin: 0, fontSize: 17, fontWeight: 650, color: C.ink, letterSpacing: "-0.015em" }}>{job.title}</div>{pause}
              {job.featured && <><Tag tone="featured">Featured</Tag>{pause}</>}
              {isNew && !job.featured && <><Tag tone="signal">New</Tag>{pause}</>}
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 14.5, color: C.body }}>
              {job.company}{job.industry ? <span style={{ color: C.muted }}> — {job.industry}</span> : null}{pause}
            </p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
              {/* location and mode are always shown */}
              {(multi || showLoc) && <><Tag>{multi ? `${cleanLoc(lead || job.locations[0])} + ${job.locations.length - 1} more` : loc}</Tag>{pause}</>}
              <Tag>{job.modes && job.modes.length > 1 ? orList(job.modes) : job.mode}</Tag>{pause}
              {/* these three only when the posting stated them */}
              {job.segment && <><Tag>{job.segment}</Tag>{pause}</>}
              {job.book && <><Tag>Book: {job.book}</Tag>{pause}</>}
            </div>
          </div>
          <div className="job-pay" style={{ textAlign: "right", flex: "0 0 auto", paddingLeft: 8 }}>
            {hasPay ? (
              <>
                <div style={{ fontSize: 20, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                  {job.min === job.max ? money(job.min) : `${money(job.min)}–${money(job.max)}`}{pause}
                </div>
                {job.variable ? <div style={{ fontSize: 12.5, color: C.muted, marginTop: 3, whiteSpace: "nowrap" }}>{job.variable}{pause}</div> : null}
                {job.payVaries ? <div style={{ fontSize: 12.5, color: C.muted, marginTop: 3, whiteSpace: "nowrap" }}>Varies by location{pause}</div> : null}
                <div className="payband" aria-hidden="true" title={`Published range, on a ${money(PAY_SCALE[0])}–${money(PAY_SCALE[1])} scale`}>
                  <i style={{ left: payPct(job.min) + "%", width: Math.max(2.5, payPct(job.max) - payPct(job.min)) + "%" }} />
                </div>
              </>
            ) : (
              <div className="job-nopay" style={{ fontSize: 13.5, color: C.muted, whiteSpace: "nowrap", paddingTop: 3 }}><span aria-hidden="true">See job listing</span><span className="sr-only">Pay not published. </span></div>
            )}
            {job.posted != null && <div className="job-ago" style={{ fontSize: 12.5, color: isToday ? C.signal : C.muted, fontWeight: isToday ? 600 : 400, marginTop: 10, whiteSpace: "nowrap" }}>{isToday && <span className="fresh-dot" aria-hidden="true" />}<span className="sr-only">Posted </span>{ago(job.posted)}</div>}
          </div>
        </div>
      </button>
      </h3>

      {open && (
        <div id={detailsId} className="job-details" style={{ padding: "4px 20px 24px 75px", borderTop: "1px dashed " + C.ruleSoft, marginTop: -1 }}>
          {!detail && !failed && (
            <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.6, margin: "18px 0 0" }}>Loading the full posting…</p>
          )}
          {!detail && failed && (
            <div style={{ marginTop: 18 }}>
              <p style={{ fontSize: 14.5, color: C.body, lineHeight: 1.6, margin: "0 0 12px", maxWidth: "72ch" }}>The full posting didn't load. Check your connection, then try again.</p>
              <Button kind="ghost" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
            </div>
          )}

          {detail && (
            <>
              {/* the employer's own words, at readable length */}
              {d.summary && d.summary.split("\n\n").map((para, i) => (
                <p key={i} style={{ fontSize: 15.5, color: C.body, lineHeight: 1.65, maxWidth: "72ch", margin: i === 0 ? "18px 0 0" : "12px 0 0" }}>{para}</p>
              ))}

              {/* the employer's own headings, not a template we imposed */}
              {hasSections && (
                <div style={{ marginTop: 24, display: "grid", gap: 22 }}>
                  {d.sections.map((sec, i) => (
                    <section key={i}>
                      <h4 style={{ fontSize: 13.5, fontWeight: 650, color: C.ink, margin: "0 0 9px", letterSpacing: "-0.005em" }}>{sec.title}</h4>
                      {sec.paras && sec.paras.map((para, k) => (
                        <p key={k} style={{ fontSize: 14.5, color: C.body, lineHeight: 1.6, margin: "0 0 8px", maxWidth: "72ch" }}>{para}</p>
                      ))}
                      {sec.bullets && sec.bullets.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: 17, color: C.body, fontSize: 14.5, lineHeight: 1.65 }}>
                          {sec.bullets.map((b, k) => <li key={k} style={{ marginBottom: 5 }}>{b}</li>)}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              )}

              {/* only when the posting actually named tools */}
              {d.stack && d.stack.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <h4 style={{ fontSize: 13.5, fontWeight: 650, color: C.ink, margin: "0 0 9px" }}>Tools named in the posting</h4>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{d.stack.map((t) => <Tag key={t}>{t}</Tag>)}</div>
                </div>
              )}

              {/* one role advertised in several places: each keeps its own posting */}
              {variants && (
                <div style={{ marginTop: 22 }}>
                  <h4 style={{ fontSize: 13.5, fontWeight: 650, color: C.ink, margin: "0 0 9px" }}>Posted in {variants.length} locations</h4>
                  <div style={{ borderTop: "1px solid " + C.ruleSoft, maxWidth: "72ch" }}>
                    {variants.map((v) => (
                      <div key={v.applyUrl} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderBottom: "1px solid " + C.ruleSoft, fontSize: 14.5 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ color: C.ink, fontWeight: 500 }}>{v.location}</span>{" "}
                          <span style={{ color: C.muted }}>{v.mode}</span>
                          {/* per-location pay only when it differs; otherwise the headline already says it */}
                          {d.payVaries && v.min != null && v.max != null && (
                            <div style={{ color: C.body, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>{v.min === v.max ? money(v.min) : `${money(v.min)}–${money(v.max)}`}</div>
                          )}
                        </div>
                        <a href={v.applyUrl} target="_blank" rel="noopener noreferrer" aria-label={`Apply, ${v.location}`} onClick={() => track("Apply", { ...applyData(job), location: String(v.location || "") })} style={{ flex: "0 0 auto", color: C.signal, fontSize: 13.5, fontWeight: 600, textDecoration: "none" }}>Apply</a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ marginTop: 26, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                {/* with several locations, the button opens the first one listed, as the note below says */}
                <Button href={variants ? variants[0].applyUrl : d.applyUrl} onClick={() => track("Apply", applyData(job))} className="btn-apply">Apply for this role<svg className="nudge" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h13M12.5 6.5 18 12l-5.5 5.5" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></Button>
                {d.companySite && <Button href={d.companySite} kind="ghost">Company site</Button>}
              </div>
              <p style={{ fontSize: 13, color: C.muted, margin: "12px 0 0", lineHeight: 1.5 }}>
                {variants
                  ? `Each location is a separate posting on ${d.source}. The button opens ${variants[0].location}; the list above links to every location.`
                  : `Apply goes straight to this posting on ${d.source}.`}{" "}
                {!hasPay && "This employer didn't publish a range — it'll be on their listing or worth asking early."}
              </p>
            </>
          )}
        </div>
      )}
    </article>
  );
}

/* --- rail ---------------------------------------------------------------- */
/* A rail slot shows its ad once it's sold and has a picture and a link (set them
   in AD_SLOTS). Until then the board puts something useful there instead. */
function RailSlot({ slot, children }) {
  if (slot && slot.sold && slot.image && slot.href) {
    return (
      <a href={slot.href} target="_blank" rel="noopener sponsored" onClick={() => track("Ad click", { slot: slot.id })} style={{ display: "block", textDecoration: "none" }}>
        <div style={{ fontSize: 11, fontWeight: 650, letterSpacing: ".08em", textTransform: "uppercase", color: C.muted, marginBottom: 6 }}>Sponsored</div>
        <img src={slot.image} alt={slot.alt || "Sponsored"} width="300" height="250" style={{ display: "block", width: "100%", height: "auto", borderRadius: 6, border: "1px solid " + C.rule }} />
      </a>
    );
  }
  return children;
}

function RailNewsletter({ onSub, subbed }) {
  const [email, setEmail] = useState("");
  return (
    <div style={{ background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 20 }}>
      <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em" }}>The Friday roundup</h4>
      <p style={{ fontSize: 13.5, color: C.body, lineHeight: 1.55, margin: "8px 0 14px" }}>New CS roles, org changes worth knowing about, and one thing to steal for your own book. Weekly.</p>
      {subbed ? (
        <p style={{ fontSize: 13.5, color: C.signal, fontWeight: 600, margin: 0 }}>You're on the list. First issue lands Friday.</p>
      ) : (
        <>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" style={{ width: "100%", padding: "10px 12px", border: "1px solid " + C.rule, borderRadius: 5, fontSize: 14, fontFamily: FONT, marginBottom: 9, boxSizing: "border-box", color: C.ink }} />
          <Button kind="dark" onClick={() => email.includes("@") && onSub()} wide>Subscribe</Button>
        </>
      )}
    </div>
  );
}

/* --- pagination ---------------------------------------------------------- */
const PAGE_SIZE = 10;

function Pager({ page, pageCount, setPage, total }) {
  if (pageCount <= 1) return null;

  // Window the numbers so 40 pages doesn't produce 40 links.
  const nums = [];
  const push = (n) => { if (n >= 1 && n <= pageCount && !nums.includes(n)) nums.push(n); };
  push(1); push(2);
  for (let n = page - 1; n <= page + 1; n++) push(n);
  push(pageCount - 1); push(pageCount);
  nums.sort((a, b) => a - b);

  const numStyle = (active) => ({
    background: "none", border: "none", padding: "2px 5px", cursor: "pointer",
    fontFamily: FONT, fontSize: 13, fontVariantNumeric: "tabular-nums",
    color: active ? C.ink : C.muted, fontWeight: active ? 700 : 500,
    textDecoration: active ? "underline" : "none", textUnderlineOffset: 3,
  });

  return (
    <div style={{ padding: "22px 20px 24px", background: C.surface, textAlign: "center" }}>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
        {page > 1 && <Button kind="ghost" onClick={() => setPage(page - 1)}>Previous page</Button>}
        {page < pageCount && <Button onClick={() => setPage(page + 1)}>Next page</Button>}
      </div>

      <div style={{ marginTop: 12, fontSize: 13, color: C.muted, lineHeight: 1.7 }}>
        <div>Page {page} of {pageCount} — {total} {total === 1 ? "role" : "roles"} in total</div>
        <div style={{ marginTop: 3 }}>
          {nums.map((n, i) => (
            <span key={n}>
              {i > 0 && nums[i - 1] !== n - 1 && <span aria-hidden="true" style={{ color: C.muted, padding: "0 2px" }}>…</span>}
              <button onClick={() => setPage(n)} style={numStyle(n === page)} aria-current={n === page ? "page" : undefined}>{n}</button>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --- jobs page ----------------------------------------------------------- */
function JobsPage({ setTab, onSub, subbed, feed, landing }) {
  const fromLink = useMemo(filtersFromLink, []);
  /* A city or role page opens already filtered, and "Clear filters" takes it
     back to that view. The plain board starts from the link (?role=tam). */
  const base = useMemo(() => startOf(landing), [landing]);
  const [q, setQ] = useState(landing ? base.q : fromLink.q);
  const [family, setFamily] = useState(landing ? base.family : fromLink.role || "All roles");
  const [mode, setMode] = useState(landing ? base.mode : fromLink.mode || "Any");
  const [segment, setSegment] = useState("Any");
  const [minPay, setMinPay] = useState(0);
  const [payOnly, setPayOnly] = useState(false);
  const [newOnly, setNewOnly] = useState(false);
  const [csOnly, setCsOnly] = useState(base.csOnly);
  const [company, setCompany] = useState(null);
  const [moreFilters, setMoreFilters] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const listTop = useRef(null);

  const jobs = feed.jobs;
  // Role types with at least one live role (plus the one picked), with counts.
  const familyCounts = useMemo(() => {
    const c = {};
    for (const j of jobs) c[j.family] = (c[j.family] || 0) + 1;
    return c;
  }, [jobs]);
  const roleOptions = FAMILIES.filter((f) => f === "All roles" || f === family || feed.loading || familyCounts[f]);
  const extras = [familyCounts["Sales & BD"] && "sales", familyCounts["Support & Service"] && "support leadership"].filter(Boolean);

  /* Build a searchable blob once per job, not once per keystroke. Punctuation
     is flattened so "mid market" finds "Mid-Market" and "csm" finds "CSM -". */
  const indexed = useMemo(
    () => jobs.map((j) => ({
      job: j,
      place: placeIndex(j),
      who: " " + normalizeText(j.title + " " + j.company) + " ",
      hay: " " + normalizeText([
        j.title, j.company, j.industry, j.location, (j.locations || []).join(" "), j.mode, j.family,
        j.segment || "", j.book || "", (j.stack || []).join(" "),
        j.summary || "",
        (j.sections || []).map((sec) => `${sec.title} ${(sec.bullets || []).join(" ")} ${(sec.paras || []).join(" ")}`).join(" "),
      ].join(" ")) + " ",
    })),
    [jobs]
  );

  /* One test for every filter, so the list and the quick-pick counts always agree. */
  const terms = useMemo(() => parseSearch(q), [q]);
  const picked = { family, mode, segment, minPay, payOnly, newOnly, csOnly, company };
  const matches = (x, f, words = terms) => {
    const j = x.job;
    if (f.company && j.company !== f.company) return false;
    if (f.family !== "All roles" && j.family !== f.family) return false;
    if (f.mode !== "Any" && !(j.modes || [j.mode]).includes(f.mode)) return false;
    if (f.segment !== "Any" && j.segment !== f.segment) return false;
    // A pay floor excludes roles with no published range — you asked to
    // filter on a number they didn't give.
    if (f.minPay > 0 && (j.max == null || j.max < f.minPay)) return false;
    if (f.payOnly && !hasPayRange(j)) return false;
    if (f.newOnly && !isFreshJob(j)) return false;
    if (f.csOnly && !CS_FAMILIES.includes(j.family)) return false;
    // Every word must match. "remote renewals" = remote AND renewals; a place
    // word ("Texas", "NYC") matches where the role is.
    return words.every((t) => termHits(t, x));
  };
  const age = (j) => (j.posted == null ? Infinity : j.posted);

  /* A role posted in several cities shows its first one on the card. During a
     place search, show the city that matched instead ("Dallas, TX + 2 more",
     not "Allentown, PA + 2 more" for a Texas search). */
  const placeTerms = useMemo(() => terms.filter((t) => t.kind === "place"), [terms]);
  const leadFor = (job) => {
    if (!placeTerms.length || !job.locations || job.locations.length < 2) return null;
    return job.locations.find((l) => {
      const x = { job: { ...job, location: l, locations: null }, place: placeIndex({ location: l }), who: "", hay: "" };
      return placeTerms.every((t) => termHits(t, x));
    }) || null;
  };

  const filtered = useMemo(() => {
    const list = indexed.filter((x) => matches(x, picked)).map((x) => x.job);

    list.sort((a, b) => {
      // Paid placements always lead, in every sort. Among them, the one
      // featured first keeps first place; later ones stack below it.
      const fa = !!a.featured, fb = !!b.featured;
      if (fa !== fb) return fa ? -1 : 1;
      if (fa) {
        const oa = a.featuredOrder || "~", ob = b.featuredOrder || "~";
        if (oa !== ob) return oa < ob ? -1 : 1;
      }
      if (sort === "pay") {
        // Roles with no published salary sort last rather than as zero.
        if ((a.max == null) !== (b.max == null)) return a.max == null ? 1 : -1;
        if (a.max == null) return age(a) - age(b);
        return b.max - a.max;
      }
      return age(a) - age(b);
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexed, terms, family, mode, segment, minPay, sort, payOnly, newOnly, csOnly, company]);

  /* How many roles each quick pick would show, given everything else picked. */
  const pickCounts = useMemo(() => {
    const count = (over) => indexed.reduce((n, x) => n + (matches(x, { ...picked, ...over }) ? 1 : 0), 0);
    return {
      remote: count({ mode: "Remote" }),
      pay: count({ payOnly: true }),
      fresh: count({ newOnly: true }),
      cs: count({ csOnly: true, family: CS_FAMILIES.includes(family) ? family : "All roles" }),
      ent: count({ segment: "Enterprise" }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexed, terms, family, mode, segment, minPay, payOnly, newOnly, csOnly, company]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pinnedRows = visible.filter((j) => j.featured);
  const listRows = visible.filter((j) => !j.featured);

  // Changing a filter should land you on page 1, not page 7 of a shorter list.
  useEffect(() => { setPage(1); setOpenId(null); }, [q, family, mode, segment, minPay, sort, payOnly, newOnly, csOnly, company]);

  // Screen readers (and Read aloud) hear how many roles match, once typing pauses.
  const counted = useRef(false);
  useEffect(() => {
    if (feed.loading) return;
    if (!counted.current) { counted.current = true; return; }
    const n = filtered.length;
    const t = setTimeout(() => announce(n === 0 ? "No roles match." : `${fmtNum(n)} ${n === 1 ? "role matches" : "roles match"}.`), 700);
    return () => clearTimeout(t);
  }, [filtered, feed.loading]);

  const goToPage = (n) => {
    setPage(n);
    setOpenId(null);
    // Keyboard and screen reader users land on the first role of the new page.
    announce(`Page ${n} of ${pageCount}.`);
    setTimeout(() => { const first = document.querySelector("main .job-toggle"); if (first) first.focus({ preventScroll: true }); }, 60);
    if (listTop.current) {
      listTop.current.scrollIntoView({
        behavior: calmMotion() ? "auto" : "smooth",
        block: "start",
      });
    }
  };

  const reset = () => { setQ(base.q); setFamily(base.family); setMode(base.mode); setSegment("Any"); setMinPay(0); setPayOnly(false); setNewOnly(false); setCsOnly(base.csOnly); setCompany(null); };
  const changed = q !== base.q || family !== base.family || mode !== base.mode || csOnly !== base.csOnly || segment !== "Any" || minPay > 0 || payOnly || newOnly || !!company;
  const showClear = landing ? changed : filtered.length !== jobs.length;

  /* Numbers for the stats row and the rail: the whole board, or on a city or
     role page, that page's own roles. The median is the middle of the
     published ranges' midpoints, US roles only (Canadian roles post in
     Canadian dollars), and only once at least 10 roles publish pay. */
  const baseRows = useMemo(() => {
    if (!landing) return indexed;
    const words = parseSearch(base.q), f = filterOf(base);
    return indexed.filter((x) => matches(x, f, words));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexed, landing, base]);
  const board = useMemo(() => {
    const byCompany = {};
    const mids = [];
    let remote = 0, paid = 0, fresh = 0;
    for (const x of baseRows) {
      const j = x.job;
      if (isRemoteJob(j)) remote++;
      if (hasPayRange(j)) {
        paid++;
        if (x.place.us && !x.place.ca) mids.push((j.min + j.max) / 2);
      }
      if (isFreshJob(j)) fresh++;
      byCompany[j.company] = (byCompany[j.company] || 0) + 1;
    }
    const total = baseRows.length;
    const top = Object.entries(byCompany).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
    mids.sort((a, b) => a - b);
    const m = mids.length >> 1;
    const median = mids.length < 10 ? null : mids.length % 2 ? mids[m] : (mids[m - 1] + mids[m]) / 2;
    return { total, remote, paidPct: total ? Math.round((paid / total) * 100) : 0, fresh, top, companies: Object.keys(byCompany).length, median };
  }, [baseRows]);
  /* How many roles each city and role page holds, for the links under the board. */
  const landingCounts = useMemo(() => {
    const out = {};
    for (const l of LANDINGS) {
      const s = startOf(l), words = parseSearch(s.q), f = filterOf(s);
      let n = 0;
      for (const x of indexed) if (matches(x, f, words)) n++;
      out[l.key] = n;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexed]);
  const showList = () => {
    if (listTop.current) listTop.current.scrollIntoView({ behavior: calmMotion() ? "auto" : "smooth", block: "start" });
  };
  const extraActive = (mode !== "Any") + (segment !== "Any") + (minPay > 0) + (sort !== "newest");
  const num = (v) => (feed.loading
    ? <span aria-hidden="true" style={{ display: "inline-block", width: "4.5ch", height: "0.95em", verticalAlign: "-0.12em", background: C.ruleSoft, borderRadius: 3 }} />
    : fmtNum(v));
  const picks = [
    { label: "Remote", on: mode === "Remote", n: pickCounts.remote, toggle: () => setMode(mode === "Remote" ? "Any" : "Remote") },
    { label: "Pay shown", on: payOnly, n: pickCounts.pay, toggle: () => setPayOnly(!payOnly) },
    { label: "New this week", on: newOnly, n: pickCounts.fresh, toggle: () => setNewOnly(!newOnly) },
    { label: "Customer success roles", on: csOnly, n: pickCounts.cs, toggle: () => { if (!csOnly && !CS_FAMILIES.includes(family)) setFamily("All roles"); setCsOnly(!csOnly); } },
    { label: "Enterprise", on: segment === "Enterprise", n: pickCounts.ent, toggle: () => setSegment(segment === "Enterprise" ? "Any" : "Enterprise") },
  ];
  const selectStyle = { padding: "9px 11px", border: "1px solid " + C.rule, borderRadius: 5, fontSize: 13.5, fontFamily: FONT, background: C.surface, color: C.ink, cursor: "pointer" };

  return (
    <>
      <div style={{ marginBottom: 22, position: "relative" }}>
        <svg className="hero-art" width="230" height="230" viewBox="0 0 240 240" aria-hidden="true" focusable="false">
          <defs>
            <marker id="loop-tip" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto">
              <path d="M1.5 1.5 L8 5 L1.5 8.5" fill="none" stroke={C.signal} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </marker>
          </defs>
          <g fill="none" stroke={C.signal} strokeWidth="2.5" strokeLinecap="round">
            <path d="M120 20 A100 100 0 1 1 33.4 70" opacity=".22" markerEnd="url(#loop-tip)" />
            <path d="M190 120 A70 70 0 1 1 155 59.4" opacity=".38" markerEnd="url(#loop-tip)" />
            <path d="M120 160 A40 40 0 1 1 154.6 140" opacity=".6" markerEnd="url(#loop-tip)" />
          </g>
          <rect x="112" y="112" width="16" height="16" rx="4" fill={C.signal} />
        </svg>
        <h1 style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.035em", color: C.ink, margin: 0, lineHeight: 1.1, maxWidth: landing ? "26ch" : "20ch" }}>{landing ? landing.h1 : BRAND.line}</h1>
        {/* The sentence is already full length while the board loads (a grey
            placeholder stands in for each number), so nothing below it jumps. */}
        <p style={{ margin: "10px 0 0", fontSize: 15.5, color: C.body, maxWidth: "60ch", lineHeight: 1.55 }}>
          {landing
            ? landing.lead({ n: num(board.total), cos: num(board.companies), cosWord: board.companies === 1 ? "company" : "companies", remote: num(board.remote) })
            : <>{num(jobs.length)}{` open roles in customer success and the jobs around it, from account management and TAM to solutions engineering and product${extras.length ? ", plus " + extras.join(" and ") : ""}.`}</>}
          {" "}Salary, book size and tooling are shown only where the employer published them — nothing on this board is estimated.{" "}
          <TabLink to="about" setTab={setTab} style={{ color: C.signal, fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 2 }}>How we pick roles</TabLink>
        </p>
        <div className="pulse" tabIndex={0} role="group" aria-label={landing ? "Numbers for this page" : "Board numbers"}>
          <span className="pulse-item"><b>{feed.loading ? "–" : fmtNum(board.total)}</b> live roles</span>
          {landing
            ? <span className="pulse-item"><b>{feed.loading ? "–" : fmtNum(board.companies)}</b> companies</span>
            : <span className="pulse-item"><b>{feed.loading ? "–" : fmtNum(board.remote)}</b> remote</span>}
          <span className="pulse-item"><b>{feed.loading ? "–" : board.paidPct + "%"}</b> show pay</span>
          {landing && landing.payLabel && (feed.loading || board.median != null) && (
            <span className="pulse-item"><b>{feed.loading ? "–" : money(board.median)}</b> {landing.payLabel}</span>
          )}
          {!feed.loading && feed.generatedAt && sinceText(feed.generatedAt) && (
            <span className="pulse-item live"><span className="live-dot" aria-hidden="true" />Refreshed {sinceText(feed.generatedAt)}</span>
          )}
        </div>
        {feed.sample && !feed.loading && (
          <p style={{ margin: "10px 0 0", fontSize: 13.5, color: C.flag, background: C.flagSoft, border: "1px solid #EADFBC", borderRadius: 5, padding: "9px 12px", display: "inline-block" }}>
            Showing sample listings — run <code>npm run ingest</code> to generate jobs.json with live roles.
          </p>
        )}
      </div>

      <div style={{ background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 14, marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <input id="job-search" value={q} onChange={(e) => setQ(e.target.value)} className="filters-search" aria-label="Search roles by title, company, tool, city or state" placeholder="Search title, company, tool, or city/state" style={{ flex: "1 1 240px", padding: "9px 12px", border: "1px solid " + C.rule, borderRadius: 5, fontSize: 14, fontFamily: FONT, color: C.ink }} />
          <select aria-label="Role type" className="filters-role" value={family} onChange={(e) => { const v = e.target.value; setFamily(v); if (v !== "All roles" && !CS_FAMILIES.includes(v)) setCsOnly(false); }} style={selectStyle}>
            {roleOptions.map((f) => (
              <option key={f} value={f}>
                {f}{feed.loading ? "" : ` (${f === "All roles" ? jobs.length.toLocaleString() : (familyCounts[f] || 0).toLocaleString()})`}
              </option>
            ))}
          </select>
          <button type="button" className="filters-toggle" aria-expanded={moreFilters} onClick={() => setMoreFilters(!moreFilters)}>
            {moreFilters ? "Fewer filters" : "More filters" + (extraActive ? ` (${extraActive})` : "")}
          </button>
          <div className={"filters-extra" + (moreFilters ? " open" : "")}>
          <select aria-label="Work mode" value={mode} onChange={(e) => setMode(e.target.value)} style={selectStyle}>{["Any", "Remote", "Hybrid", "Onsite"].map((o) => <option key={o} value={o}>{o === "Any" ? "Any work mode" : o}</option>)}</select>
          <select aria-label="Segment" value={segment} onChange={(e) => setSegment(e.target.value)} style={selectStyle}>{["Any", "Enterprise", "Mid-Market", "SMB"].map((o) => <option key={o} value={o}>{o === "Any" ? "Any segment" : o}</option>)}</select>
          <select aria-label="Minimum base pay" value={minPay} onChange={(e) => setMinPay(Number(e.target.value))} style={selectStyle}>
            <option value={0}>Any base pay</option><option value={80000}>$80k+</option><option value={100000}>$100k+</option><option value={130000}>$130k+</option><option value={160000}>$160k+</option>
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} style={selectStyle}>
            <option value="newest">Newest first</option><option value="pay">Highest pay</option>
          </select>
          </div>
        </div>
        <div className="chips" role="group" aria-label="Quick picks">
          <span className="chips-label">Quick picks</span>
          {company && (
            <button type="button" className="chip on" onClick={() => setCompany(null)} aria-label={`Showing ${company} only. Show every company`}>
              {company}<span className="chip-n" aria-hidden="true">×</span>
            </button>
          )}
          {picks.map((p) => (
            <button key={p.label} type="button" className={"chip" + (p.on ? " on" : "")} aria-pressed={p.on} disabled={!feed.loading && !p.on && p.n === 0} onClick={p.toggle}>
              {p.label} {!feed.loading && <span className="chip-n">{fmtNum(p.n)}</span>}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 26, alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 className="sr-only">Open roles</h2>
          <div ref={listTop} style={{ scrollMarginTop: 78, display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 9, paddingLeft: 2 }}>
            <span style={{ fontSize: 13.5, color: C.muted }}>
              {feed.loading
                ? "Loading…"
                : filtered.length === 0
                  ? "No roles"
                  : pageCount > 1
                    ? `Showing ${((safePage - 1) * PAGE_SIZE + 1).toLocaleString()}–${Math.min(safePage * PAGE_SIZE, filtered.length).toLocaleString()} of ${filtered.length.toLocaleString()} roles`
                    : `${filtered.length.toLocaleString()} ${filtered.length === 1 ? "role" : "roles"}`}
              {feed.generatedAt && !feed.loading ? ` — updated ${new Date(feed.generatedAt).toLocaleDateString()}` : ""}
            </span>
            {showClear && <button onClick={reset} style={{ background: "none", border: "none", color: C.signal, fontSize: 13.5, fontWeight: 600, cursor: "pointer", fontFamily: FONT, padding: 0 }}>Clear filters</button>}
          </div>

          {/* paid placements: pinned above the list in their own highlighted box */}
          {!feed.loading && pinnedRows.length > 0 && (
            <div style={{ border: "1px solid " + C.flagLine, borderRadius: 6, overflow: "hidden", marginBottom: 12 }}>
              {pinnedRows.map((job, i) => <JobRow key={job.id} job={job} lead={leadFor(job)} last={i === pinnedRows.length - 1} open={openId === job.id} toggle={() => setOpenId(openId === job.id ? null : job.id)} />)}
            </div>
          )}
          {/* A fresh box once the board arrives, so a pinned featured box
              appearing above it replaces the placeholders rather than
              pushing a list you might be reading down the page. */}
          <div key={feed.loading ? "loading" : "board"} style={{ border: "1px solid " + C.rule, borderRadius: 6, overflow: "hidden" }}>
            {feed.loading ? (
              Array.from({ length: PAGE_SIZE }, (_, i) => i).map((i) => (
                <div key={i} style={{ background: C.surface, padding: "22px 20px", borderBottom: "1px solid " + C.ruleSoft, display: "flex", gap: 15 }}>
                  <div style={{ width: 40, height: 40, background: C.ruleSoft, borderRadius: 3 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ height: 13, width: "42%", background: C.ruleSoft, borderRadius: 3 }} />
                    <div style={{ height: 11, width: "26%", background: C.ruleSoft, borderRadius: 3, marginTop: 9 }} />
                  </div>
                </div>
              ))
            ) : filtered.length === 0 ? (
              <div style={{ background: C.surface, padding: "56px 24px", textAlign: "center" }}>
                <p style={{ fontSize: 16, color: C.ink, fontWeight: 600, margin: 0 }}>Nothing matches those filters yet.</p>
                <p style={{ fontSize: 14.5, color: C.body, margin: "8px 0 18px" }}>
                  {terms.some((t) => t.kind === "place")
                    ? "Try the whole state, a nearby city, or Remote. New roles land every morning."
                    : "Widen the pay floor or clear the role type. New roles land every morning."}
                </p>
                <Button kind="ghost" onClick={reset}>Clear filters</Button>
              </div>
            ) : (
              <>
                {listRows.map((job) => <JobRow key={job.id} job={job} lead={leadFor(job)} open={openId === job.id} toggle={() => setOpenId(openId === job.id ? null : job.id)} />)}
                <Pager page={safePage} pageCount={pageCount} setPage={goToPage} total={filtered.length} />
              </>
            )}
          </div>

          <p style={{ fontSize: 13, color: C.muted, marginTop: 14, lineHeight: 1.55 }}>
            Pulled from company career pages and applicant tracking systems each morning. Apply links go straight to the posting, never to a homepage.
          </p>
        </div>

        <aside className="board-rail" style={{ width: 300, flex: "0 0 300px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16, position: "sticky", top: 82 }}>
            <RailSlot slot={AD_SLOTS[0]}>
              <div className="rail-card">
                <h4 className="rail-title">Hiring now</h4>
                <p className="rail-text">{landing ? "Most open roles on this page today." : "Most open roles on the board today."}</p>
                <div className="hire-list">
                  {feed.loading
                    ? [0, 1, 2, 3, 4].map((i) => <div key={i} className="hire-skel" />)
                    : board.top.map(([name, n]) => (
                      <button key={name} type="button" className={"hire-row" + (company === name ? " on" : "")} aria-pressed={company === name} onClick={() => { setCompany(company === name ? null : name); showList(); }}>
                        <Mark name={name} size={30} /><span className="hire-name">{name}</span><b>{fmtNum(n)}<span className="sr-only"> open {n === 1 ? "role" : "roles"}</span></b>
                      </button>
                    ))}
                </div>
              </div>
            </RailSlot>
            {SHOW_JOBS_NEWSLETTER_BOX && <RailNewsletter onSub={onSub} subbed={subbed} />}
            <div style={{ background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 20 }}>
              <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em" }}>Walk in with the deck already built</h4>
              <p style={{ fontSize: 13.5, color: C.body, lineHeight: 1.55, margin: "8px 0 14px" }}>QBR decks, health score models and renewal trackers. Built by a CSM who had to use them.</p>
              <Button kind="ghost" onClick={() => setTab("templates")} wide>Browse templates</Button>
            </div>
            <RailSlot slot={AD_SLOTS[1]}>
              <div className="rail-card rail-dark">
                <div className="rail-kicker">New this week</div>
                <div className="rail-big">{feed.loading ? "–" : fmtNum(board.fresh)}</div>
                <p className="rail-text">{board.fresh === 1 ? "role" : "roles"} posted in the last 7 days, each straight from the employer.</p>
                <button type="button" className="rail-cta" disabled={feed.loading || board.fresh === 0} onClick={() => { setNewOnly(true); showList(); }}>Show this week's roles</button>
              </div>
            </RailSlot>
            <button type="button" className="rail-ad-link" onClick={() => { track("Rate card click", { slot: "rail-link" }); setTab("advertise"); }}>Advertise on Renewal</button>
          </div>
        </aside>
      </div>

      <BrowseLinks setTab={setTab} current={landing ? landing.key : null} counts={feed.loading ? null : landingCounts} />
    </>
  );
}

/* Links to the remote, hybrid and onsite pages, under the board. Real links,
   so Google follows them; the page you're on is marked rather than linked again. */
function BrowseLinks({ setTab, current, counts }) {
  return (
    <nav className="browse" aria-labelledby="browse-title">
      <h2 id="browse-title" className="browse-title">Browse customer success jobs</h2>
      <div className="browse-links">
        {LANDINGS.map((l) => (
          <TabLink key={l.key} to={l.key} setTab={setTab} className={"chip" + (current === l.key ? " on" : "")} aria-current={current === l.key ? "page" : undefined}>
            {l.link}{counts && <span className="chip-n">{fmtNum(counts[l.key])}<span className="sr-only"> roles</span></span>}
          </TabLink>
        ))}
      </div>
    </nav>
  );
}

/* --- newsletter ---------------------------------------------------------- */
/* Coming soon until the first issue goes out. The signup box and the sponsor
   offer were taken down on 17 October 2026: the box saved no addresses. Bring
   them back when the newsletter has somewhere real to send people. */
function NewsletterPage({ issues, setTab }) {
  // Only real, published issues: ones in content.json with a working link.
  const published = (issues || []).filter((i) => i && /^https?:\/\//.test(String(i.url || "")));
  return (
    <div style={{ maxWidth: 780 }}>
      <PageHead title="The Friday roundup" sub="One email a week. The roles worth a look, which CS orgs are restructuring, and one thing you can use in your own book on Monday. No sponsors disguised as advice." />
      {published.length > 0 ? (
        <>
          <h2 style={{ fontSize: 21, fontWeight: 700, color: C.ink, letterSpacing: "-0.025em", margin: "0 0 4px" }}>Past issues</h2>
          <p style={{ fontSize: 14.5, color: C.muted, margin: "0 0 16px" }}>Read a few before you decide.</p>
          <div style={{ border: "1px solid " + C.rule, borderRadius: 6, overflow: "hidden" }}>
            {published.map((iss) => (
              <a key={iss.url} href={iss.url} target="_blank" rel="noopener noreferrer" style={{ display: "block", background: C.surface, padding: "18px 20px", borderBottom: "1px solid " + C.ruleSoft, textDecoration: "none" }}>
                <div style={{ display: "flex", gap: 18, alignItems: "flex-start" }}>
                  <span style={{ fontSize: 13.5, color: C.muted, fontVariantNumeric: "tabular-nums", flex: "0 0 auto", paddingTop: 2, width: 88 }}>No. {iss.n}</span>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 650, color: C.ink, letterSpacing: "-0.015em" }}>{iss.title}</h3>
                    <p style={{ margin: "5px 0 0", fontSize: 14.5, color: C.body, lineHeight: 1.55 }}>{iss.teaser}</p>
                  </div>
                  <span style={{ fontSize: 13, color: C.muted, flex: "0 0 auto", whiteSpace: "nowrap" }}>{iss.date}</span>
                </div>
              </a>
            ))}
          </div>
        </>
      ) : (
        <div style={{ border: "1px dashed " + C.rule, borderRadius: 6, background: C.surface, padding: "34px 24px", textAlign: "center" }}>
          <h2 style={{ fontSize: 21, fontWeight: 700, color: C.ink, letterSpacing: "-0.025em", margin: 0 }}>Coming Soon!</h2>
          <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.55, margin: "8px auto 0", maxWidth: "46ch" }}>The first Friday roundup is on its way. Until it lands, every role we'd put in it is already on the board.</p>
          <div style={{ marginTop: 18 }}>
            <TabLink to="jobs" setTab={setTab} style={{ display: "inline-block", background: C.signal, color: "#fff", border: "1px solid " + C.signal, borderRadius: 5, padding: "10px 18px", fontSize: 14, fontWeight: 600, fontFamily: FONT }}>Browse customer success jobs</TabLink>
          </div>
        </div>
      )}
    </div>
  );
}

/* --- templates ----------------------------------------------------------- */
/* The covers are square, so the box is square too: the whole cover shows,
   from the title down to the format tags, with nothing cropped. */
function Cover({ src, stage }) {
  const [failed, setFailed] = useState(false);
  const box = { width: "100%", aspectRatio: "1 / 1", borderRadius: 4, border: "1px solid " + C.ruleSoft };
  if (failed || !src) {
    return (
      <div style={{ ...box, background: C.signalSoft, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: C.signal, letterSpacing: "-0.01em" }}>{stage}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      width={680}
      height={680}
      onError={() => setFailed(true)}
      style={{ ...box, height: "auto", objectFit: "cover", display: "block", background: C.ruleSoft }}
    />
  );
}

function TemplatesPage() {
  return (
    <div>
      <PageHead
        title="The templates behind the job"
        sub="Health scorecards, QBR decks, onboarding playbooks, renewal scripts and success plans. Editable, worked through with a real example, and built to fit together as one system rather than a folder of files."
      />

      {/* bundle */}
      <div style={{ background: C.surface, border: "2px solid " + C.signal, borderRadius: 6, padding: 24, marginBottom: 36, display: "flex", gap: 26, flexWrap: "wrap" }}>
        <div style={{ flex: "0 0 230px", minWidth: 200 }}>
          <Cover src={BUNDLE.cover} stage="Complete toolkit" />
        </div>
        <div style={{ flex: "1 1 340px" }}>
          <div style={{ display: "flex", gap: 7, marginBottom: 10, flexWrap: "wrap" }}>
            <Tag tone="signal">Best value</Tag>
            <Tag tone="flag">{BUNDLE.save}</Tag>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: C.ink, letterSpacing: "-0.03em", lineHeight: 1.2 }}>{BUNDLE.name}</h2>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 28, fontWeight: 800, color: C.ink, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums" }}>${BUNDLE.price}</div>
              <div style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{BUNDLE.compareAt}</div>
            </div>
          </div>
          <p style={{ fontSize: 15, color: C.body, lineHeight: 1.6, margin: "12px 0 0", maxWidth: "62ch" }}>{BUNDLE.summary}</p>
          <ul style={{ margin: "14px 0 0", paddingLeft: 17, fontSize: 14, color: C.body, lineHeight: 1.75, columns: 2, columnGap: 28 }}>
            {BUNDLE.contains.map((c) => <li key={c} style={{ breakInside: "avoid" }}>{c}</li>)}
          </ul>
          <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.55, margin: "14px 0 18px", maxWidth: "60ch" }}>{BUNDLE.why}</p>
          <Button href={SHOP.buildUrl(BUNDLE)} onClick={() => track("Template buy", { product: BUNDLE.name, price: BUNDLE.price })}>Get the toolkit — ${BUNDLE.price}</Button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: C.ink, letterSpacing: "-0.025em", whiteSpace: "nowrap" }}>Or one at a time</h2>
        <div style={{ height: 1, background: C.rule, flex: 1 }} />
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(min(310px, 100%), 1fr))" }}>
        {PRODUCTS.map((p) => (
          <div key={p.slug} style={{ background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 18, display: "flex", flexDirection: "column" }}>
            <Cover src={p.cover} stage={p.stage} />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "14px 0 10px" }}>
              <Tag>{p.format}</Tag>
              <Tag tone="signal">{p.stage}</Tag>
              {p.forJobSeekers && <Tag tone="flag">For interviews</Tag>}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em", lineHeight: 1.3 }}>{p.name}</h3>
              <span style={{ fontSize: 19, fontWeight: 700, color: C.ink, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>${p.price}</span>
            </div>
            <p style={{ fontSize: 14.5, color: C.ink, fontWeight: 500, lineHeight: 1.5, margin: "8px 0 0" }}>{p.tagline}</p>
            <p style={{ fontSize: 14, color: C.body, lineHeight: 1.6, margin: "8px 0 0" }}>{p.summary}</p>
            <ul style={{ margin: "13px 0 0", paddingLeft: 17, fontSize: 13.5, color: C.body, lineHeight: 1.65 }}>
              {p.includes.map((i) => <li key={i} style={{ marginBottom: 3 }}>{i}</li>)}
            </ul>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", margin: "14px 0 18px" }}>
              {p.stats.map((st) => <Tag key={st}>{st}</Tag>)}
            </div>
            <div style={{ marginTop: "auto" }}>
              <Button href={SHOP.buildUrl(p)} onClick={() => track("Template buy", { product: p.name, price: p.price })} kind="ghost" wide>Buy — ${p.price}</Button>
            </div>
          </div>
        ))}
      </div>

      {/* free sample — feeds the list */}
      {SHOP.freeLeadMagnetUrl && (
        <div style={{ marginTop: 28, background: C.signalSoft, border: "1px solid #CBE2D8", borderRadius: 6, padding: 24, display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 360px" }}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em" }}>Try a few prompts first, free</h3>
            <p style={{ fontSize: 14.5, color: C.body, lineHeight: 1.55, margin: "7px 0 0", maxWidth: "58ch" }}>
              A free sample of the 45 AI Prompts. No card, no trial — if they're useful you'll know inside ten minutes.
            </p>
          </div>
          <Button href={SHOP.freeLeadMagnetUrl || SHOP.buildUrl(SHOP.freeLeadMagnet).replace("?wanted=true", "")}>Get the free pack</Button>
        </div>
      )}

      <p style={{ fontSize: 13.5, color: C.muted, marginTop: 22, maxWidth: "72ch", lineHeight: 1.6 }}>
        Every file is editable and yours to keep. Checkout, downloads and refunds are handled by Gumroad.
      </p>
    </div>
  );
}

/* --- resources ----------------------------------------------------------- */
function ResourcesPage({ setTab, groups }) {
  return (
    <div>
      <PageHead title="Free resources" sub="Sorted by what you're trying to do right now, not by content type. Nothing here is gated and nothing asks for your email first." />
      <div style={{ display: "grid", gap: 36 }}>
        {groups.map((g) => (
          <section key={g.goal}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: C.ink, letterSpacing: "-0.025em", margin: "0 0 12px", paddingBottom: 9, borderBottom: "1px solid " + C.rule }}>{g.goal}</h2>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(min(290px, 100%), 1fr))" }}>
              {g.items.map((it) => {
                const thumb = videoThumb(it.url);
                const live = !!it.url;
                return (
                  <a
                    key={it.title}
                    href={it.url || "#"}
                    target={live ? "_blank" : undefined}
                    rel={live ? "noopener noreferrer" : undefined}
                    onClick={(e) => { if (!live) e.preventDefault(); }}
                    style={{ background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 18, textDecoration: "none", display: "block", opacity: live ? 1 : 0.7 }}
                  >
                    {thumb && (
                      <img src={thumb} alt="" style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 4, border: "1px solid " + C.ruleSoft, marginBottom: 12, display: "block", background: C.ruleSoft }} />
                    )}
                    <div style={{ display: "flex", gap: 7, marginBottom: 10, flexWrap: "wrap" }}>
                      <Tag tone={it.kind === "Video" ? "signal" : "plain"}>{it.kind}</Tag>
                      {it.len && <Tag>{it.len}</Tag>}
                      {!live && <Tag tone="flag">Coming soon</Tag>}
                    </div>
                    <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 650, color: C.ink, lineHeight: 1.35, letterSpacing: "-0.01em" }}>{it.title}</h3>
                    <p style={{ fontSize: 14, color: C.body, lineHeight: 1.55, margin: "7px 0 0" }}>{it.desc}</p>
                  </a>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div style={{ marginTop: 40, background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 24, display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 340px" }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em" }}>Want the editable versions?</h3>
          <p style={{ fontSize: 14.5, color: C.body, lineHeight: 1.55, margin: "7px 0 0" }}>The guides here explain the thinking. The templates are the same thing built out and ready to fill in.</p>
        </div>
        <Button onClick={() => setTab("templates")}>See the templates</Button>
      </div>
    </div>
  );
}


/* --- submit a listing ---------------------------------------------------- */


const EMPTY_LISTING = {
  company: "", title: "", url: "", location: "", mode: "Remote",
  family: "Customer Success", min: "", max: "", book: "", email: "",
};

function validateListing(f) {
  const e = {};
  if (!f.company.trim()) e.company = "Add the company name.";
  if (!f.title.trim()) e.title = "Add the role title.";

  if (!f.url.trim()) e.url = "Add a link to the posting.";
  else if (!/^https?:\/\/\S+\.\S+/.test(f.url.trim())) e.url = "That doesn't look like a full link. Start with https://";

  if (!f.location.trim()) e.location = "Add a location, or write Remote.";

  const min = Number(String(f.min).replace(/[^0-9.]/g, ""));
  const max = Number(String(f.max).replace(/[^0-9.]/g, ""));
  if (!f.min.trim() || !isFinite(min) || min <= 0) e.min = "Add the bottom of the range.";
  else if (min < 20000) e.min = "Enter the annual figure, not hourly or thousands.";
  if (!f.max.trim() || !isFinite(max) || max <= 0) e.max = "Add the top of the range.";
  else if (max < 20000) e.max = "Enter the annual figure, not hourly or thousands.";
  if (!e.min && !e.max && max < min) e.max = "The top of the range is below the bottom.";
  if (!e.min && !e.max && max / min > 4) e.max = "That range is unusually wide. Double-check it.";

  if (!f.email.trim()) e.email = "Add an email so we can confirm the listing.";
  else if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "That email address looks incomplete.";

  return e;
}

function Field({ label, hint, error, children }) {
  return (
    <label style={{ display: "block" }}>
      <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, color: C.ink, marginBottom: 5 }}>{label}</span>
      {children}
      {error
        ? <span style={{ display: "block", fontSize: 12.5, color: "#A3341C", marginTop: 5 }}>{error}</span>
        : hint ? <span style={{ display: "block", fontSize: 12.5, color: C.muted, marginTop: 5 }}>{hint}</span> : null}
    </label>
  );
}

function ListingForm({ onClose, roleTypes = CORE_FAMILIES }) {
  const [f, setF] = useState(EMPTY_LISTING);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState("editing"); // editing | sending | sent | emailed
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const inputStyle = (bad) => ({
    width: "100%", padding: "10px 12px", border: "1px solid " + (bad ? "#C87B68" : C.rule),
    borderRadius: 5, fontSize: 14.5, fontFamily: FONT, color: C.ink,
    background: C.surface, boxSizing: "border-box",
  });

  async function submit() {
    const e = validateListing(f);
    setErrors(e);
    if (Object.keys(e).length) return;

    const payload = {
      company: f.company.trim(),
      title: f.title.trim(),
      applyUrl: f.url.trim(),
      location: f.location.trim(),
      mode: f.mode,
      family: f.family,
      salaryMin: Number(String(f.min).replace(/[^0-9.]/g, "")),
      salaryMax: Number(String(f.max).replace(/[^0-9.]/g, "")),
      book: f.book.trim(),
      contactEmail: f.email.trim(),
      submittedAt: new Date().toISOString(),
    };

    if (LISTING_ENDPOINT) {
      setState("sending");
      try {
        const res = await fetch(LISTING_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(formspreeBody(payload)),
        });
        if (!res.ok) throw new Error(String(res.status));
        setState("sent");
        track("Free listing submitted", { family: payload.family });
        return;
      } catch {
        setState("editing");
        setErrors({ form: "That didn't send. Try again, or email " + BRAND.contactEmail + " directly." });
        return;
      }
    }

    // No endpoint configured: open a pre-filled email instead of losing the data.
    const lines = [
      `Company: ${payload.company}`,
      `Role: ${payload.title}`,
      `Link: ${payload.applyUrl}`,
      `Location: ${payload.location} (${payload.mode})`,
      `Type: ${payload.family}`,
      `Base salary: $${payload.salaryMin.toLocaleString()} - $${payload.salaryMax.toLocaleString()}`,
      payload.book ? `Book of business: ${payload.book}` : null,
      `Contact: ${payload.contactEmail}`,
    ].filter(Boolean).join("\n");
    window.location.href =
      `mailto:${BRAND.contactEmail}?subject=${encodeURIComponent("Free listing: " + payload.title + " at " + payload.company)}&body=${encodeURIComponent(lines)}`;
    setState("emailed");
  }

  if (state === "sent" || state === "emailed") {
    return (
      <div style={{ background: C.surface, borderRadius: 6, padding: 26 }}>
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: C.signal, letterSpacing: "-0.02em" }}>
          {state === "sent" ? "Listing received." : "Your email client is open."}
        </h3>
        <p style={{ fontSize: 14.5, color: C.body, lineHeight: 1.6, margin: "8px 0 18px", maxWidth: "58ch" }}>
          {state === "sent"
            ? `${f.title} at ${f.company} is in the queue. Free listings are checked by hand and go live within a day. You'll get a note at ${f.email} when it's on the board.`
            : `Send the message that just opened and the listing is in the queue. Free listings go live within a day.`}
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Button kind="ghost" onClick={() => { setF(EMPTY_LISTING); setErrors({}); setState("editing"); }}>Submit another</Button>
          <Button kind="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.surface, borderRadius: 6, padding: 26 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 4 }}>
        <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: C.ink, letterSpacing: "-0.025em" }}>Submit a free listing</h3>
        <button onClick={onClose} style={{ background: "none", border: "none", fontFamily: FONT, fontSize: 13.5, color: C.muted, cursor: "pointer", padding: 4 }}>Close</button>
      </div>
      <p style={{ fontSize: 14.5, color: C.body, lineHeight: 1.6, margin: "0 0 20px", maxWidth: "60ch" }}>
        Takes about a minute. Listings are checked by hand and go live within a day.
      </p>

      <div style={{ background: C.flagSoft, border: "1px solid #EADFBC", borderRadius: 5, padding: "12px 14px", marginBottom: 22 }}>
        <p style={{ fontSize: 13.5, color: C.body, lineHeight: 1.55, margin: 0 }}>
          <span style={{ fontWeight: 600, color: C.ink }}>The salary range is required.</span>{" "}
          Every role you send us needs one, so people see the pay before they apply. We can't make an exception.
        </p>
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(230px, 100%), 1fr))" }}>
        <Field label="Company" error={errors.company}>
          <input value={f.company} onChange={set("company")} placeholder="Northloop" style={inputStyle(errors.company)} />
        </Field>
        <Field label="Role title" error={errors.title}>
          <input value={f.title} onChange={set("title")} placeholder="Senior Customer Success Manager" style={inputStyle(errors.title)} />
        </Field>
      </div>

      <div style={{ marginTop: 16 }}>
        <Field label="Link to the posting" error={errors.url} hint="Where applicants land. Your careers page or ATS link is fine.">
          <input value={f.url} onChange={set("url")} placeholder="https://boards.greenhouse.io/yourcompany/jobs/12345" style={inputStyle(errors.url)} />
        </Field>
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", marginTop: 16 }}>
        <Field label="Location" error={errors.location}>
          <input value={f.location} onChange={set("location")} placeholder="Remote — US, or Austin, TX" style={inputStyle(errors.location)} />
        </Field>
        <Field label="Work mode">
          <select value={f.mode} onChange={set("mode")} style={inputStyle(false)}>
            {["Remote", "Hybrid", "Onsite"].map((o) => <option key={o}>{o}</option>)}
          </select>
        </Field>
        <Field label="Role type">
          <select value={f.family} onChange={set("family")} style={inputStyle(false)}>
            {roleTypes.map((o) => <option key={o}>{o}</option>)}
          </select>
        </Field>
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", marginTop: 16 }}>
        <Field label="Base salary, bottom" error={errors.min} hint="Annual, in USD.">
          <input value={f.min} onChange={set("min")} inputMode="numeric" placeholder="130000" style={inputStyle(errors.min)} />
        </Field>
        <Field label="Base salary, top" error={errors.max}>
          <input value={f.max} onChange={set("max")} inputMode="numeric" placeholder="160000" style={inputStyle(errors.max)} />
        </Field>
        <Field label="Book of business" hint="Optional, and the first thing CSMs look for.">
          <input value={f.book} onChange={set("book")} placeholder="38 accounts / $4.1M ARR" style={inputStyle(false)} />
        </Field>
      </div>

      <div style={{ marginTop: 16, maxWidth: 420 }}>
        <Field label="Your email" error={errors.email} hint="Only used to confirm the listing. Never published.">
          <input value={f.email} onChange={set("email")} placeholder="you@company.com" style={inputStyle(errors.email)} />
        </Field>
      </div>

      {errors.form && (
        <p style={{ fontSize: 13.5, color: "#A3341C", margin: "16px 0 0" }}>{errors.form}</p>
      )}

      <div style={{ marginTop: 22, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <Button onClick={submit}>{state === "sending" ? "Sending…" : "Submit listing"}</Button>
        <span style={{ fontSize: 13, color: C.muted }}>Free. No account needed.</span>
      </div>
    </div>
  );
}

/* --- copyable contact ----------------------------------------------------
   mailto: links silently do nothing for anyone without a desktop mail client —
   most phone users and everyone on webmail. On the page where people are
   trying to pay you, the address has to be visible and copyable too.        */

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);   // needs HTTPS — Netlify has it
    return true;
  } catch {
    // Older browsers, or clipboard permission denied: the textarea fallback.
    // The finally matters: if execCommand throws, the textarea must still come
    // out, or every failed click leaves an invisible element stuck in the page.
    let ta = null;
    try {
      ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      if (ta) { try { document.body.removeChild(ta); } catch { /* already gone */ } }
    }
  }
}

function CopyEmail({ dark = false }) {
  const [state, setState] = useState("idle"); // idle | copied | failed
  const email = BRAND.contactEmail;
  const at = email.indexOf("@") + 1; // where a narrow screen may wrap it

  const onCopy = async () => {
    const ok = await copyText(email);
    setState(ok ? "copied" : "failed");
    setTimeout(() => setState("idle"), 2200);
  };

  const fg = dark ? "#FFFFFF" : C.ink;
  const bd = dark ? "#3A4B44" : C.rule;
  const bg = dark ? "rgba(255,255,255,0.06)" : C.surface;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span
        style={{
          fontSize: 14, fontWeight: 600, color: fg, fontFamily: FONT,
          background: bg, border: "1px solid " + bd, borderRadius: 5,
          padding: "7px 11px", userSelect: "all", overflowWrap: "anywhere",
        }}
        title="Click to select"
      >
        {email.slice(0, at)}<wbr />{email.slice(at)}
      </span>
      <button
        onClick={onCopy}
        style={{
          background: state === "copied" ? C.signal : "transparent",
          color: state === "copied" ? "#fff" : fg,
          border: "1px solid " + (state === "copied" ? C.signal : bd),
          borderRadius: 5, padding: "7px 13px", fontSize: 13, fontWeight: 600,
          fontFamily: FONT, cursor: "pointer", minWidth: 74,
        }}
      >
        {state === "copied" ? "Copied" : state === "failed" ? "Select it" : "Copy"}
      </button>
      {/* announced to screen readers without moving focus */}
      <span aria-live="polite" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
        {state === "copied" ? "Email address copied" : ""}
      </span>
    </div>
  );
}

function ContactReveal({ topic, dark = false }) {
  const [open, setOpen] = useState(false);
  const muted = dark ? "#C6D2CD" : C.muted;

  return (
    <div style={{ marginTop: 10 }}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        style={{
          background: "none", border: "none", padding: "2px 0", cursor: "pointer",
          fontFamily: FONT, fontSize: 13.5, fontWeight: 600,
          color: dark ? "#FFFFFF" : C.signal,
          display: "inline-flex", alignItems: "center", gap: 6,
        }}
      >
        Contact me directly
        <span aria-hidden="true" style={{ display: "inline-block", transition: "transform 0.15s", transform: open ? "rotate(180deg)" : "none", fontSize: 11 }}>▾</span>
      </button>

      {open && (
        <div style={{ marginTop: 9 }}>
          <CopyEmail dark={dark} />
          {topic && (
            <p style={{ fontSize: 12.5, color: muted, margin: "8px 0 0", lineHeight: 1.5 }}>
              Put "{topic}" in the subject line so I know which slot you're after.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* --- advertise ----------------------------------------------------------- */
function AdvertisePage({ roleTypes }) {
  const [showForm, setShowForm] = useState(false);
  return (
    <div>
      <PageHead title="Reach customer success people who are actually looking" sub={`A narrow audience: CSMs, account managers, renewals and CS ops, most of them mid-career and actively changing jobs. ${NUMBER_WORDS[AD_OFFERS.length]} ways to reach them, and a hard cap on how much of the site is for sale.`} />
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", marginBottom: 40 }}>
        {AD_OFFERS.map((p) => (
          <div key={p.name} style={{ background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 22, display: "flex", flexDirection: "column" }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em" }}>{p.name}</h2>
            <div style={{ margin: "10px 0 0", display: "flex", alignItems: "baseline", gap: 7 }}>
              <span style={{ fontSize: 27, fontWeight: 800, color: C.ink, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums" }}>{p.price}</span>
              <span style={{ fontSize: 13.5, color: C.muted }}>{p.unit}</span>
            </div>
            <p style={{ fontSize: 14.5, color: C.body, lineHeight: 1.6, margin: "12px 0 14px" }}>{p.what}</p>
            <ul style={{ margin: "0 0 18px", paddingLeft: 17, fontSize: 14, color: C.body, lineHeight: 1.7 }}>{p.stats.map((s) => <li key={s}>{s}</li>)}</ul>
            <div style={{ marginTop: "auto" }}>
              <Button kind="ghost" href={p.checkout ? featuredHref() : "mailto:" + BRAND.contactEmail + "?subject=" + encodeURIComponent(p.name)} onClick={() => track(p.checkout ? "Featured checkout" : "Board rail inquiry", { from: "Rate card" })} wide>Book this slot</Button>
              <ContactReveal topic={p.name} />
            </div>
          </div>
        ))}
      </div>
      <div style={{ background: C.surface, border: "1px solid " + C.rule, borderRadius: 6, padding: 26, marginBottom: 26 }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: C.ink, letterSpacing: "-0.025em", margin: 0 }}>Current inventory</h2>
        <p style={{ fontSize: 14.5, color: C.body, margin: "7px 0 18px" }}>Two rail slots exist on this site and there will never be a third.</p>
        <div style={{ display: "grid", gap: 10 }}>
          {AD_SLOTS.map((s) => (
            <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, padding: "13px 15px", border: "1px solid " + C.ruleSoft, borderRadius: 5, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600, color: C.ink }}>{s.label}</div>
                <div style={{ fontSize: 13.5, color: C.muted, marginTop: 2 }}>{s.size} — {s.price}</div>
              </div>
              <Tag tone={s.sold ? "plain" : "signal"}>{s.sold ? "Sold" : "Available"}</Tag>
            </div>
          ))}
        </div>
      </div>
      <div id="submit-listing" style={{ background: C.ink, borderRadius: 6, padding: showForm ? 4 : 30, color: "#fff" }}>
        {showForm ? (
          <ListingForm roleTypes={roleTypes} onClose={() => setShowForm(false)} />
        ) : (
          <>
            <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.03em", margin: 0, color: "#fff" }}>Hiring a CS person?</h2>
            <p style={{ fontSize: 15.5, lineHeight: 1.6, margin: "10px 0 20px", color: "#C6D2CD", maxWidth: "60ch" }}>
              Send us the role and a salary range. Free listings are checked by hand and go live within a day.
              A featured slot puts it at the top of the board for a month.
            </p>
            <div style={{ display: "flex", gap: 11, flexWrap: "wrap" }}>
              <Button onClick={() => setShowForm(true)}>Submit a free listing</Button>
              <a href={featuredHref()} target="_blank" rel="noopener noreferrer" onClick={() => track("Featured checkout", { from: "Hiring box" })} style={{ color: "#fff", border: "1px solid #3A4B44", borderRadius: 5, padding: "10px 18px", fontSize: 14, fontWeight: 600, textDecoration: "none", fontFamily: FONT }}>Feature a role — $39</a>
            </div>
            <ContactReveal topic="Featured listing" dark />
          </>
        )}
      </div>
    </div>
  );
}

/* --- privacy ------------------------------------------------------------- */
/* Plain-language privacy notice, linked from the footer. */
function PrivacyPage() {
  const h2 = { fontSize: 19, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em", margin: "30px 0 0" };
  const p = { fontSize: 15, color: C.body, lineHeight: 1.65, margin: "8px 0 0", maxWidth: "68ch" };
  return (
    <div style={{ maxWidth: 780 }}>
      <PageHead title="Privacy" sub="What this site collects, why, and who holds it. The short version: very little, and nothing is sold." />
      <h2 style={h2}>Browsing the board</h2>
      <p style={p}>You can search and read every listing without an account, and the site sets no cookies. To see which pages are useful, we count visits and clicks with Umami, an analytics tool that uses no cookies and doesn't identify you.</p>
      <p style={p}>If you turn on an option on the Accessibility page, such as Read aloud, that choice is saved in your browser on this device so it stays on. It isn't sent to us, and Read aloud uses your browser's own voice.</p>
      <h2 style={h2}>Applying for a job</h2>
      <p style={p}>Apply buttons take you to the employer's own posting. Anything you send there goes to the employer, under their privacy policy, not ours.</p>
      <h2 style={h2}>Posting a job</h2>
      <p style={p}>When you submit a free listing, what you enter, including your email address, goes through Formspree, a form service, to our inbox. We use it to check and publish the listing and to reply to you.</p>
      <h2 style={h2}>Buying a featured listing or a template</h2>
      <p style={p}>Payments are handled by Gumroad, so we never see your card details. Gumroad shares your name, email address and order with us so we can deliver what you bought.</p>
      <h2 style={h2}>The newsletter</h2>
      <p style={p}>If you subscribe, your email address is held by our email provider and used only to send the newsletter. Every issue has a one-click unsubscribe link, and your address is never sold or shared.</p>
      <h2 style={h2}>Your information</h2>
      <p style={p}>Email <a href={"mailto:" + BRAND.contactEmail} style={{ color: C.signal, fontWeight: 600 }}>{BRAND.contactEmail}</a> to ask what we hold about you, to correct it, or to have it deleted.</p>
      <p style={{ ...p, fontSize: 13.5, color: C.muted, marginTop: 30 }}>Last updated December 2026.</p>
    </div>
  );
}

/* --- not found ----------------------------------------------------------- */
function NotFoundPage({ setTab }) {
  const btn = { borderRadius: 5, padding: "10px 18px", fontSize: 14, fontWeight: 600, fontFamily: FONT };
  return (
    <div style={{ maxWidth: 780 }}>
      <PageHead title="Page not found" sub="There's no page at this address. The link may have a typo, or the page may have moved." />
      <div style={{ display: "flex", gap: 11, flexWrap: "wrap" }}>
        <TabLink to="jobs" setTab={setTab} style={{ ...btn, background: C.signal, color: "#fff", border: "1px solid " + C.signal }}>Browse customer success jobs</TabLink>
        <TabLink to="about" setTab={setTab} style={{ ...btn, background: C.surface, color: C.ink, border: "1px solid " + C.rule }}>About Renewal</TabLink>
      </div>
      <p style={{ fontSize: 15, color: C.body, lineHeight: 1.65, margin: "22px 0 0", maxWidth: "68ch" }}>Looking for roles in a particular place? Search it on the board, for example "Austin, TX" or "Remote".</p>
    </div>
  );
}

/* --- about --------------------------------------------------------------- */
/* Who we are and why the board exists, at www.renewalcs.com/about. App gives
   it its own title, search description and structured data, so it can rank
   on its own. Every claim here describes how the board really works: if the
   rules in ingest/ change (sources, roles, salary), change this page too. */
const ABOUT_SOURCES = {
  greenhouse: "https://www.greenhouse.com/blog/greenhouse-2024-state-of-job-hunting-report",
  ftc: "https://www.ftc.gov/node/87602",
  indeed: "https://www.indeed.com/news/releases/pay-transparency-across-high-earning-sectors",
};

const ABOUT_COMPARE = [
  ["What's listed",
    "Customer success and the roles around it: CSMs, account managers, TAMs, onboarding, renewals, CS ops and leadership, plus solutions engineering and product roles.",
    "Every job in every field. You do the filtering."],
  ["Where listings come from",
    "The employer's own hiring system, such as Greenhouse, Lever, Ashby or Workable, or the employer directly.",
    "Employers mixed in with reposts, staffing agencies and third-party recruiters."],
  ["Pay, book of business and tools",
    "Shown whenever the employer published them. Never estimated.",
    "Pay is often missing, or estimated by the site."],
  ["Old and closed roles",
    "Stale postings are dropped, and a role the employer closes leaves at the next daily refresh.",
    "Can stay up long after the job is filled."],
  ["Applying",
    "One click to the posting on the employer's own site.",
    "Often through the board's own profile and application forms first."],
  ["Your information",
    "No account, no resume upload, no cookies.",
    "Often an account and a resume upload before you can apply."],
];

const ABOUT_STEPS = [
  "Every day, we read the job boards employers run on their own hiring systems, such as Greenhouse, Lever, Ashby and Workable.",
  "We keep customer success roles and the ones around them: account management, TAM, onboarding, renewals, CS operations, leadership, solutions and sales engineering, product management, product marketing and product specialists. Everything else is dropped.",
  "We check that every Apply button opens the posting itself, not a careers homepage or a list of openings.",
  "We drop postings that have gone stale, and when an employer closes a role, it leaves Renewal at the next refresh.",
  "Employers can also send us a role directly. Those need a salary range, and we check each one by hand before it goes live.",
];

const ABOUT_CSS = `
  .about-cmp { width: 100%; border-collapse: separate; border-spacing: 0; background: ${C.surface}; border: 1px solid ${C.rule}; border-radius: 6px; overflow: hidden; margin-top: 18px; font-size: 14.5px; }
  .about-cmp th, .about-cmp td { text-align: left; vertical-align: top; padding: 14px 16px; border-top: 1px solid ${C.ruleSoft}; line-height: 1.5; }
  .about-cmp thead th { border-top: none; background: #F6F8F7; font-size: 13.5px; font-weight: 650; color: ${C.body}; }
  .about-cmp thead th.us { color: ${C.signal}; background: #EAF3EE; }
  .about-cmp tbody th { width: 24%; font-weight: 600; color: ${C.ink}; }
  .about-cmp td.us { background: #F3F8F5; color: ${C.ink}; }
  .about-cmp td.them { color: ${C.body}; }
  .about-cmp .who { display: none; }
  .about-steps { margin: 14px 0 0; padding-left: 24px; max-width: 66ch; }
  .about-steps li { font-size: 15.5px; color: ${C.body}; line-height: 1.6; margin-top: 9px; padding-left: 6px; }
  .about-steps li::marker { color: ${C.signal}; font-weight: 700; }
  @media (max-width: 640px) {
    .about-cmp, .about-cmp tbody, .about-cmp tr, .about-cmp th, .about-cmp td { display: block; width: auto; }
    .about-cmp thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .about-cmp tbody tr { padding: 14px 14px 16px; border-top: 1px solid ${C.rule}; }
    .about-cmp tbody tr:first-child { border-top: none; }
    .about-cmp tbody th { width: auto; padding: 0 0 4px; border: none; font-size: 15px; }
    .about-cmp td { padding: 9px 11px; margin-top: 6px; border: none; border-radius: 5px; }
    .about-cmp td.them { padding-left: 0; padding-right: 0; }
    .about-cmp .who { display: block; font-size: 12.5px; font-weight: 650; margin-bottom: 2px; }
    .about-cmp td.us .who { color: ${C.signal}; }
    .about-cmp td.them .who { color: ${C.body}; }
  }
`;

function AboutPage({ setTab }) {
  const h2 = { fontSize: 22, fontWeight: 700, color: C.ink, letterSpacing: "-0.025em", lineHeight: 1.2, margin: "52px 0 0" };
  const p = { fontSize: 15.5, color: C.body, lineHeight: 1.65, margin: "10px 0 0", maxWidth: "66ch" };
  const inText = { color: C.signal, fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 2 };
  const src = { color: C.muted, fontSize: 13, textDecoration: "underline", textUnderlineOffset: 2, whiteSpace: "nowrap" };
  const featured = AD_OFFERS.find((o) => o.checkout);
  const featuredPrice = featured ? featured.price : "$39";
  const faq = [
    ["What is Renewal?",
      "Renewal is a free job board for customer success professionals and the roles around them: customer success managers (CSMs), account managers, technical account managers, onboarding and renewals specialists, CS operations and CS leaders, plus solutions consultants, sales engineers, product managers, product marketers and product specialists. It's built and run by Baseline."],
    ["Why does a customer success board list product and solutions roles?",
      "Because they're common next steps for people in customer success, and they hire for the same strengths: knowing customers, explaining value and turning feedback into decisions. Each has its own role type, so the CS roles stay easy to find."],
    ["Are the jobs on Renewal real?",
      "Every listing comes from the employer's own hiring system or from the employer directly, and its Apply button opens the employer's posting. No job board can see inside a company's plans, but we drop stale postings and remove closed roles every day."],
    ["What is a ghost job?",
      "A job ad with no real intent to hire behind it: a role that's already filled, on hold, or posted to collect resumes. A posting that's been up for months is one warning sign, which is why old listings leave Renewal automatically."],
    ["Why do some listings have no salary?",
      "We show what the employer published and nothing else. When a posting leaves out pay, we leave it blank rather than guess."],
    ["Do you list remote customer success jobs?",
      "Yes. Filter the board by remote, hybrid or on-site, and by role type, segment and minimum salary."],
    ["Is Renewal free?",
      `Yes, for job seekers. Employers can post a role free or feature one for ${featuredPrice}, and sales of our templates help keep the board running.`],
    ["How do I post a customer success job?",
      <>Send it from the <TabLink to="advertise" setTab={setTab} style={inText}>Advertise page</TabLink> with a salary range. Free listings are checked by hand and go live within a day.</>],
  ];

  return (
    <div style={{ maxWidth: 860 }}>
      <style>{ABOUT_CSS}</style>
      <PageHead
        title="We built the customer success job board we couldn't find"
        sub="Renewal lists customer success jobs and the roles around them, from account management and TAM to solutions engineering and product. Every listing comes straight from the employer, and nothing on it is estimated."
      />

      <section aria-labelledby="about-mission" style={{ maxWidth: 720, background: C.signalSoft, border: "1px solid #CBE2D8", borderRadius: 6, padding: "22px 24px" }}>
        <h2 id="about-mission" style={{ fontSize: 14, fontWeight: 650, color: C.signal, margin: 0 }}>Our mission</h2>
        <p style={{ fontSize: 21, fontWeight: 650, color: C.ink, letterSpacing: "-0.02em", lineHeight: 1.38, margin: "8px 0 0", maxWidth: "46ch" }}>
          Make the customer success job search simple: fewer, better listings, the details that matter up front, and nothing between you and the employer.
        </p>
      </section>

      <h2 style={h2}>Why we built Renewal</h2>
      <p style={p}>
        A customer success job search shouldn't feel like a second job. On the big boards it often does: the same role reposted by recruiters you've never heard of, listings that closed months ago, "customer success" titles that turn out to be support or sales, and resumes sent into forms that never answer.
      </p>
      <p style={p}>It isn't just bad luck.</p>
      <ul style={{ listStyle: "none", padding: 0, margin: "14px 0 0", maxWidth: 720, background: C.surface, border: "1px solid " + C.rule, borderRadius: 6 }}>
        {[
          ["3 in 5", " job seekers suspect they've run into a ghost job, a role advertised with no intent to hire. ", ABOUT_SOURCES.greenhouse, "Greenhouse, 2024"],
          ["$501 million", " was reported lost to job scams and fake employment agencies in 2024, up from $90 million in 2020. ", ABOUT_SOURCES.ftc, "FTC, 2025"],
          ["41%", " of US job postings left out pay, as of May 2025. ", ABOUT_SOURCES.indeed, "Indeed, 2025"],
        ].map(([fig, text, href, label], i) => (
          <li key={label} style={{ padding: "14px 18px", borderTop: i ? "1px solid " + C.ruleSoft : "none", fontSize: 15, color: C.body, lineHeight: 1.55 }}>
            <strong style={{ color: C.ink, fontWeight: 750 }}>{fig}</strong>{text}
            <a href={href} target="_blank" rel="noopener noreferrer" style={src}>{label}</a>
          </li>
        ))}
      </ul>
      <p style={p}>So we built a board that does less, on purpose: fewer listings, each one worth your time.</p>

      <h2 style={h2}>Who we are</h2>
      <p style={p}>
        Renewal is built by Baseline. We make the <TabLink to="templates" setTab={setTab} style={inText}>templates behind the job</TabLink>: health scorecards, QBR decks, onboarding playbooks, renewal scripts and success plans for customer success teams.
      </p>
      <p style={p}>
        Our founder{BRAND.founder ? ", " + BRAND.founder + "," : ""} started his career in education, moved into ed tech, and has spent many years as a customer success manager. When a layoff sent him back into the job market, he went looking for a board that listed only customer success roles, straight from the employer, with nothing made up. He couldn't find one, so we built it.
      </p>
      <p style={p}>
        From education to ed tech to customer success, the work has always been helping people get where they're going with less friction. Every change we make to Renewal still has to pass one test: would it have helped on that search?
      </p>

      <h2 style={h2}>How Renewal is different from the big job boards</h2>
      <p style={p}>General job boards are built for every job in every field. Here's what changes when a board is built for customer success alone.</p>
      <table className="about-cmp">
        <caption style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Renewal compared with most big job boards</caption>
        <thead>
          <tr>
            <th scope="col"><span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>What you get</span></th>
            <th scope="col" className="us">Renewal</th>
            <th scope="col">Most big job boards</th>
          </tr>
        </thead>
        <tbody>
          {ABOUT_COMPARE.map(([label, us, them]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className="us"><span className="who">Renewal</span>{us}</td>
              <td className="them"><span className="who">Most big job boards</span>{them}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 style={h2}>How a role gets on Renewal</h2>
      <ol className="about-steps">
        {ABOUT_STEPS.map((s) => <li key={s}>{s}</li>)}
      </ol>

      <h2 style={h2}>Questions about Renewal</h2>
      <div style={{ marginTop: 8, maxWidth: 720 }}>
        {faq.map(([q, a], i) => (
          <div key={q} style={{ padding: "16px 0", borderTop: i ? "1px solid " + C.rule : "none" }}>
            <h3 style={{ fontSize: 16.5, fontWeight: 700, color: C.ink, letterSpacing: "-0.015em", margin: 0 }}>{q}</h3>
            <p style={{ ...p, fontSize: 15, margin: "6px 0 0" }}>{a}</p>
          </div>
        ))}
      </div>

      <div style={{ background: C.ink, borderRadius: 6, padding: 30, marginTop: 44, color: "#fff" }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.03em", margin: 0, color: "#fff" }}>Find your next customer success role</h2>
        <p style={{ fontSize: 15.5, lineHeight: 1.6, margin: "10px 0 20px", color: "#C6D2CD", maxWidth: "60ch" }}>
          Browse the board, or send us a role if you're hiring.
        </p>
        <div style={{ display: "flex", gap: 11, flexWrap: "wrap" }}>
          <TabLink to="jobs" setTab={setTab} style={{ background: C.signal, color: "#fff", border: "1px solid " + C.signal, borderRadius: 5, padding: "10px 18px", fontSize: 14, fontWeight: 600, fontFamily: FONT }}>Browse customer success jobs</TabLink>
          <TabLink to="advertise" setTab={setTab} style={{ color: "#fff", border: "1px solid #3A4B44", borderRadius: 5, padding: "10px 18px", fontSize: 14, fontWeight: 600, fontFamily: FONT }}>Post a job</TabLink>
        </div>
        <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: "18px 0 0", color: "#C6D2CD" }}>
          Spot a listing that looks wrong, or want to say hello? Email <a href={"mailto:" + BRAND.contactEmail} style={{ color: "#fff", fontWeight: 600, textUnderlineOffset: 2 }}>{BRAND.contactEmail}</a>.
        </p>
      </div>
    </div>
  );
}

/* --- accessibility page (/accessibility, linked from the footer) -------------- */
function A11yToggle({ id, label, hint, on, onChange, disabled }) {
  return (
    <div className="a11y-row">
      <div style={{ flex: 1, minWidth: 0 }}>
        <label htmlFor={id} className="a11y-label">{label}</label>
        {hint && <p id={id + "-hint"} className="a11y-hint">{hint}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={on} aria-describedby={hint ? id + "-hint" : undefined}
        disabled={disabled} onClick={() => onChange(!on)} className={"a11y-switch" + (on ? " on" : "")}>
        <span className="a11y-track" aria-hidden="true"><span className="a11y-knob" /></span>
        <span className="a11y-state" aria-hidden="true">{on ? "On" : "Off"}</span>
      </button>
    </div>
  );
}

const A11Y_KEYS = [
  ["Tab / Shift + Tab", "Move to the next or previous link, button or field. Works without turning anything on."],
  ["Enter", "Open or close a role, or follow a link."],
  ["J / K", "Next or previous role on the page."],
  ["H / Shift + H", "Next or previous heading."],
  ["/", "Jump to the search box."],
  ["R", "Read the role you're on, or the section from where you are (with Read aloud on)."],
  ["S or Esc", "Stop reading."],
  ["?", "Hear this list (with Read aloud on), or come back to this page."],
];

function AccessibilityPage({ a11y, setA11y }) {
  const h2 = { fontSize: 19, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em", margin: "34px 0 0" };
  const p = { fontSize: 15, color: C.body, lineHeight: 1.65, margin: "8px 0 0", maxWidth: "68ch" };
  const set = (k, v) => setA11y((s) => ({ ...s, [k]: v }));
  const canSpeak = voice.ok();
  const rates = [["Slower", 0.8], ["Normal", 1], ["Faster", 1.3]];
  const toggleRead = (v) => {
    set("readAloud", v);
    if (v && canSpeak) {
      voice.on = true;
      voice.say("Read aloud is on. Press Tab to move around the page, J and K to move between roles, and question mark to hear every shortcut.");
    } else voice.stop();
  };
  return (
    <div style={{ maxWidth: 780 }}>
      <PageHead title="Accessibility" sub="Renewal should work for everyone, including people who use a screen reader, a keyboard or zoom. The options below are off until you turn them on, are saved only in this browser, and change nothing for anyone else." />

      <h2 style={h2}>Read aloud</h2>
      <p style={p}>The site speaks as you move around it with the keyboard: where you are, how many roles match your search, and a role's full posting when you press R. It uses your browser's built-in voice, so nothing you hear or do is sent to us. If you already use a screen reader, leave this off; the site works with it directly.</p>
      <div className="a11y-panel">
        <A11yToggle id="a11y-read" label="Read the site aloud" on={!!a11y.readAloud && canSpeak} disabled={!canSpeak} onChange={toggleRead}
          hint={canSpeak ? "Turns on the keyboard shortcuts below as well." : "This browser has no built-in voice. Try Chrome, Edge or Safari, or your device's screen reader."} />
        <div className="a11y-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="a11y-label" id="a11y-rate-label">Reading speed</span>
          </div>
          <div className="a11y-seg" role="group" aria-labelledby="a11y-rate-label">
            {rates.map(([label, r]) => (
              <button key={label} type="button" aria-pressed={(a11y.rate || 1) === r} className={(a11y.rate || 1) === r ? "on" : ""} disabled={!canSpeak} onClick={() => { set("rate", r); voice.rate = r; }}>{label}</button>
            ))}
          </div>
        </div>
        <div className="a11y-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="a11y-label">Hear a sample</span>
            <p className="a11y-hint">Checks your speakers and the speed, even with Read aloud off.</p>
          </div>
          <button type="button" className="a11y-btn" disabled={!canSpeak} onClick={() => { voice.rate = a11y.rate || 1; voice.speak("This is how Renewal sounds when it reads aloud, at the speed you picked.", true); }}>Play sample</button>
        </div>
      </div>

      <h2 style={h2}>Keyboard</h2>
      <p style={p}>Every link, button, filter and role can be reached with Tab and opened with Enter. Press Tab once on any page for a "Skip to main content" link. Single-key shortcuts are off unless you turn them on, so they never get in the way of typing or of a screen reader's own keys.</p>
      <div className="a11y-panel">
        <A11yToggle id="a11y-keys" label="Single-key shortcuts" on={!!(a11y.keys || a11y.readAloud)} disabled={!!a11y.readAloud} onChange={(v) => set("keys", v)}
          hint={a11y.readAloud ? "On while Read aloud is on." : "J, K, H, / and ? as listed below."} />
      </div>
      <table className="a11y-keys">
        <caption className="sr-only">Keyboard shortcuts</caption>
        <thead><tr><th scope="col">Key</th><th scope="col">What it does</th></tr></thead>
        <tbody>
          {A11Y_KEYS.map(([k, d]) => (
            <tr key={k}>
              <th scope="row">{k.split(/( \/ | or )/).map((part, i) => (i % 2 ? <span key={i}>{part}</span> : <kbd key={i}>{part}</kbd>))}</th>
              <td>{d}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 style={h2}>Easier to see</h2>
      <p style={p}>To make everything bigger, use your browser's zoom: Ctrl and + on Windows, or Cmd and + on a Mac. The board rearranges to fit. On a phone, pinch to zoom, or use your browser's text size setting.</p>
      <div className="a11y-panel">
        <A11yToggle id="a11y-focus" label="Stronger focus outline" hint="A thicker ring around whatever the keyboard is on." on={!!a11y.focus} onChange={(v) => set("focus", v)} />
        <A11yToggle id="a11y-underline" label="Underline every link" hint="So links stand out without relying on color." on={!!a11y.underline} onChange={(v) => set("underline", v)} />
        <A11yToggle id="a11y-calm" label="Reduce motion" hint="Stops the pulsing dot, slides and smooth scrolling." on={!!a11y.calm} onChange={(v) => set("calm", v)} />
      </div>

      <h2 style={h2}>Using a screen reader</h2>
      <p style={p}>Renewal works with VoiceOver, NVDA, JAWS, Narrator and TalkBack. Each role on the board is a heading, so you can move from role to role by heading (H in most screen readers) and press Enter to open one. The search box finds titles, companies, tools, cities and states, and the number of matching roles is announced when you stop typing. Moving to another page takes you to its main heading.</p>
      <ul className="a11y-list">
        <li><b>iPhone or iPad:</b> Settings, then Accessibility, then VoiceOver.</li>
        <li><b>Android:</b> Settings, then Accessibility, then TalkBack.</li>
        <li><b>Mac:</b> press Cmd and F5 to turn VoiceOver on or off.</li>
        <li><b>Windows:</b> press Ctrl, the Windows key and Enter for Narrator, or install <a href="https://www.nvaccess.org/download/" target="_blank" rel="noopener noreferrer">NVDA</a>, which is free.</li>
      </ul>

      <h2 style={h2}>If something doesn't work for you</h2>
      <p style={p}>We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA. Job descriptions and apply pages come from each employer's own site, so their wording and their forms are outside our control. If anything here gets in your way, email <a href={"mailto:" + BRAND.contactEmail} style={{ color: C.signal, fontWeight: 600 }}>{BRAND.contactEmail}</a> and say what you were trying to do. We'll fix it, or help you find the role another way.</p>
      <p style={{ ...p, fontSize: 13.5, color: C.muted, marginTop: 30 }}>Last reviewed December 2026.</p>
    </div>
  );
}

/* --- footer -------------------------------------------------------------- */
function Footer({ setTab }) {
  // Each link gets a 24px tap area (WCAG 2.2): padding offset by a matching negative
  // margin, and rows 24px apart (2px more than before).
  const linkBtn = { background: "none", border: "none", padding: "4.5px 0", margin: "-4.5px 0", textAlign: "left", fontFamily: FONT, fontSize: 13.5, color: C.body, cursor: "pointer" };
  return (
    <footer style={{ borderTop: "1px solid " + C.rule, marginTop: 64, background: C.paper }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "34px 20px 46px", display: "flex", gap: 34, flexWrap: "wrap", justifyContent: "space-between" }}>
        <div style={{ maxWidth: 300 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-0.045em", color: C.ink }}>{BRAND.name}</span>
            <span style={{ width: 6, height: 6, borderRadius: 2, background: C.signal, marginTop: 5 }} />
          </div>
          <p style={{ fontSize: 13.5, color: C.muted, lineHeight: 1.6, margin: "9px 0 0" }}>Built by a customer success manager who got laid off and went looking for a board like this.</p>
        </div>
        <div style={{ display: "flex", gap: 46, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontSize: 13.5, fontWeight: 650, color: C.ink, margin: "0 0 10px" }}>Site</h2>
            <div style={{ display: "grid", gap: 9 }}>
              {[["jobs", "Jobs"], ["newsletter", "Newsletter"], ["templates", "Templates"], ["resources", "Free resources"], ["about", "About"], ["privacy", "Privacy"], ["accessibility", "Accessibility"]].filter(([k]) => k !== "resources" || SHOW_FREE_RESOURCES).map(([k, l]) => (
                <TabLink key={k} to={k} setTab={setTab} style={linkBtn}>{l}</TabLink>
              ))}
            </div>
          </div>
          <div>
            <h2 style={{ fontSize: 13.5, fontWeight: 650, color: C.ink, margin: "0 0 10px" }}>Business</h2>
            <div style={{ display: "grid", gap: 9 }}>
              <TabLink to="advertise" setTab={setTab} style={linkBtn}>Advertise</TabLink>
              <TabLink to="advertise" setTab={setTab} style={linkBtn}>Post a job</TabLink>
              <a href={"mailto:" + BRAND.contactEmail} style={{ fontSize: 13.5, color: C.body, textDecoration: "none", padding: "4.5px 0", margin: "-4.5px 0" }}>{BRAND.contactEmail}</a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

/* --- app ----------------------------------------------------------------- */
export default function App() {
  const [tab, setTabState] = useState(() => tabFromPath(window.location.pathname));
  const [lost, setLost] = useState(() => !isPagePath(window.location.pathname)); // an address that isn't a page
  const [visit, setVisit] = useState(0); // bumps on every move, so the board re-reads its link

  // Switching tabs updates the address bar, so the link can be copied or
  // shared, and opens the new page at the top.
  const setTab = useCallback((k) => {
    const next = PATHS[k] ? k : "jobs";
    setTabState(next);
    setLost(false);
    setVisit((v) => v + 1);
    if (window.location.pathname !== PATHS[next] || window.location.search) window.history.pushState(null, "", PATHS[next]);
    window.scrollTo(0, 0);
  }, []);

  // The browser's back and forward buttons move between tabs.
  useEffect(() => {
    const onPop = () => { setTabState(tabFromPath(window.location.pathname)); setLost(!isPagePath(window.location.pathname)); setVisit((v) => v + 1); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Each tab gets its own page title and canonical address for search
  // engines; odd addresses (/Advertise/, /jobs) are tidied to the real one.
  useEffect(() => {
    let robots = document.querySelector('meta[name="robots"]');
    if (lost) {
      // Keep the address as typed, and ask search engines not to list it.
      document.title = "Page not found — Renewal";
      if (!robots) {
        robots = document.createElement("meta");
        robots.setAttribute("name", "robots");
        document.head.appendChild(robots);
      }
      robots.setAttribute("content", "noindex");
      const canon = document.querySelector('link[rel="canonical"]');
      if (canon) canon.remove();
      const oldLd = document.getElementById("ld-about");
      if (oldLd) oldLd.remove();
      return;
    }
    if (robots) robots.remove();
    document.title = TITLES[tab] || TITLES.jobs;
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.setAttribute("rel", "canonical");
      document.head.appendChild(link);
    }
    link.setAttribute("href", SITE_URL + PATHS[tab]);
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", DESCRIPTIONS[tab] || DESCRIPTIONS.jobs);
    const oldLd = document.getElementById("ld-about");
    if (oldLd) oldLd.remove();
    if (tab === "about") {
      const ld = document.createElement("script");
      ld.type = "application/ld+json";
      ld.id = "ld-about";
      ld.textContent = JSON.stringify(ABOUT_LD);
      document.head.appendChild(ld);
    }
    if (window.location.pathname !== PATHS[tab]) window.history.replaceState(null, "", PATHS[tab] + window.location.search + window.location.hash);
  }, [tab, lost]);
  /* Accessibility options: off until turned on, saved in this browser only. */
  const [a11y, setA11y] = useState(loadA11y);
  useEffect(() => {
    saveA11y(a11y);
    const root = document.documentElement;
    root.classList.toggle("a11y-focus", !!a11y.focus);
    root.classList.toggle("a11y-underline", !!a11y.underline);
    root.classList.toggle("a11y-calm", !!a11y.calm);
    voice.on = !!a11y.readAloud && voice.ok();
    voice.rate = a11y.rate || 1;
    if (!voice.on) voice.stop();
    if (!a11y.readAloud && !a11y.keys) return;
    // Read aloud: say what gets focus, and what a click changed.
    const onFocus = (e) => { if (voice.on) voice.say(describeEl(e.target)); };
    const onClick = (e) => {
      if (!voice.on) return;
      const b = e.target.closest && e.target.closest("[aria-expanded], [aria-pressed]");
      if (!b) return;
      setTimeout(() => {
        if (b.hasAttribute("aria-expanded")) {
          const open = b.getAttribute("aria-expanded") === "true";
          voice.say(open ? (b.classList.contains("job-toggle") ? "Opened. Press R to hear the posting, or Tab to the Apply button." : "Expanded.") : "Closed.");
        } else voice.say(b.getAttribute("aria-pressed") === "true" ? "On." : "Off.");
      }, 80);
    };
    // Single-key shortcuts, never while typing in a field.
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") { voice.stop(); return; }
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const act = {
        "?": () => (voice.on ? voice.say(SHORTCUT_HELP) : setTab("accessibility")),
        "/": () => { const box = document.getElementById("job-search"); if (box) box.focus(); else voice.say("The search box is on the Jobs page."); },
        j: () => stepJob(1), k: () => stepJob(-1),
        h: () => stepHeading(1), H: () => stepHeading(-1),
        r: readHere, s: () => voice.stop(),
      }[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [a11y, setTab]);

  // Moving to another page takes keyboard and screen reader users to its
  // heading, so they hear where they've arrived. (Not on the first load.)
  const arrived = useRef(false);
  useEffect(() => {
    if (!arrived.current) { arrived.current = true; return; }
    const h = document.querySelector("main h1");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }, [tab, visit]);

  const [subbed, setSubbed] = useState(false);
  const [feed, setFeed] = useState({ jobs: [], loading: true, sample: false, generatedAt: null });
  const [content, setContent] = useState({ issues: ISSUES, resources: RESOURCE_GROUPS });

  useEffect(() => {
    let live = true;
    (async () => {
      const featured = loadFeatured(); // fetched alongside the jobs, not after
      try {
        const res = await fetch(JOBS_URL, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (!Array.isArray(data.jobs) || data.jobs.length === 0) throw new Error("empty feed");
        if (live) setFeed({ jobs: applyFeatured(data.jobs.map(prepareJob), await featured), loading: false, sample: false, generatedAt: data.generatedAt || null });
      } catch {
        // No jobs.json yet (local preview, first deploy, or ingest hasn't run).
        // Show the sample board and say so, rather than an empty page.
        if (live) setFeed({ jobs: applyFeatured(SAMPLE_JOBS, await featured), loading: false, sample: true, generatedAt: null });
      }
    })();
    return () => { live = false; };
  }, []);

  // Newsletter issues and free resources live in /content.json so publishing
  // is a file edit, not a code change. Built-in defaults if it isn't there.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch(CONTENT_URL, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const c = await res.json();
        if (!live) return;
        setContent({
          issues: Array.isArray(c.issues) && c.issues.length ? c.issues : ISSUES,
          resources: Array.isArray(c.resources) && c.resources.length ? c.resources : RESOURCE_GROUPS,
        });
      } catch { /* defaults already in state */ }
    })();
    return () => { live = false; };
  }, []);

  const roleTypes = useMemo(
    () => [...CORE_FAMILIES, ...OPTIONAL_FAMILIES.filter((f) => feed.jobs.some((j) => j.family === f))],
    [feed.jobs]
  );

  const landing = LANDING_BY_KEY[tab] || null; // a city or role page: the board, opened filtered
  const pages = {
    jobs: <JobsPage key={(landing ? tab : "jobs") + "-" + visit} landing={landing} setTab={setTab} onSub={() => { track("Newsletter signup"); setSubbed(true); }} subbed={subbed} feed={feed} />,
    newsletter: <NewsletterPage issues={content.issues} setTab={setTab} />,
    templates: <TemplatesPage />,
    resources: SHOW_FREE_RESOURCES ? <ResourcesPage setTab={setTab} groups={content.resources} /> : null,
    advertise: <AdvertisePage roleTypes={roleTypes} />,
    privacy: <PrivacyPage />,
    about: <AboutPage setTab={setTab} />,
    accessibility: <AccessibilityPage a11y={a11y} setA11y={setA11y} />,
  };

  return (
    <div style={{ background: C.paper, minHeight: "100vh", fontFamily: FONT, color: C.ink }}>
      <style>{`
        /* Archivo is served from this site: see the @font-face rules in index.html. */
        * { box-sizing: border-box; }

        /* Responsive layout. This app has no Tailwind, so these are real
           rules rather than utility classes. Breakpoints match what the
           old md:/lg: prefixes meant: 768px and 1024px. */
        .nav-links,
        .nav-cta      { display: none; }
        .nav-toggle   { display: block; }
        .nav-mobile   { display: grid; }
        .board-rail   { display: none; }

        @media (min-width: 768px) {
          .nav-links,
          .nav-cta    { display: flex; }
          .nav-toggle { display: none; }
          .nav-mobile { display: none; }
        }

        @media (min-width: 1024px) {
          .board-rail { display: block; }
        }
        button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible {
          outline: 2px solid ${C.signal}; outline-offset: 2px;
        }
        input:focus, select:focus { outline: 2px solid ${C.signal}; outline-offset: 0; }
        a { color: inherit; }
        code { font-size: 0.92em; background: rgba(0,0,0,.06); padding: 1px 5px; border-radius: 3px; }
        /* --- board polish (21 November 2026) --- */
        .filters-extra { display: contents; }
        .filters-toggle { display: none; }
        .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
        .hero-art { position: absolute; right: 6px; top: -16px; display: none; pointer-events: none; }
        @media (min-width: 1024px) { .hero-art { display: block; } }
        .pulse { display: flex; gap: 9px; flex-wrap: wrap; margin-top: 18px; }
        .pulse-item { background: ${C.surface}; border: 1px solid ${C.rule}; border-radius: 10px; padding: 8px 14px; display: inline-flex; align-items: baseline; gap: 6px; font-size: 13.5px; color: ${C.body}; white-space: nowrap; }
        .pulse-item b { font-size: 20px; font-weight: 800; letter-spacing: -0.03em; color: ${C.signal}; font-variant-numeric: tabular-nums; }
        .pulse-item.live { align-items: center; color: ${C.muted}; background: transparent; border-style: dashed; }
        .live-dot { width: 8px; height: 8px; border-radius: 50%; background: ${C.signal}; margin-right: 2px; animation: livepulse 2.4s ease-out infinite; }
        @keyframes livepulse { 0% { box-shadow: 0 0 0 0 rgba(11,110,79,.45); } 70% { box-shadow: 0 0 0 8px rgba(11,110,79,0); } 100% { box-shadow: 0 0 0 0 rgba(11,110,79,0); } }
        .chips { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 12px; padding-top: 12px; border-top: 1px dashed ${C.ruleSoft}; }
        .chips-label { font-size: 11.5px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: ${C.muted}; margin-right: 2px; }
        .chip { font-family: inherit; font-size: 13px; font-weight: 600; color: ${C.ink}; background: ${C.paper}; border: 1px solid ${C.rule}; border-radius: 999px; padding: 6px 12px; cursor: pointer; display: inline-flex; gap: 7px; align-items: center; transition: background-color .15s, border-color .15s, color .15s; }
        .chip .chip-n { font-weight: 500; color: ${C.muted}; font-variant-numeric: tabular-nums; }
        .chip.on { background: ${C.signal}; border-color: ${C.signal}; color: #fff; }
        .chip.on .chip-n { color: rgba(255,255,255,.85); }
        .chip:disabled { opacity: .45; cursor: default; }
        /* "Browse customer success jobs" under the board: the quick-pick pills as links. */
        .browse { margin-top: 30px; background: ${C.surface}; border: 1px solid ${C.rule}; border-radius: 6px; padding: 18px 18px 16px; }
        .browse-title { margin: 0; font-size: 16px; font-weight: 700; color: ${C.ink}; letter-spacing: -0.02em; }
        .browse-links { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
        .job-row { transition: background-color .15s; }
        .payband { position: relative; width: 118px; height: 6px; border-radius: 3px; background: ${C.ruleSoft}; margin: 8px 0 0 auto; overflow: hidden; }
        .payband i { position: absolute; top: 0; bottom: 0; border-radius: 3px; background: ${C.signal}; }
        .fresh-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: ${C.signal}; margin-right: 6px; vertical-align: 1px; }
        .job-details { animation: reveal .2s ease-out; }
        @keyframes reveal { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
        .btn-apply .nudge { display: inline-block; margin-left: 7px; vertical-align: -3px; transition: transform .15s; }
        .rail-card { background: ${C.surface}; border: 1px solid ${C.rule}; border-radius: 6px; padding: 20px; }
        .rail-title { margin: 0; font-size: 16px; font-weight: 700; color: ${C.ink}; letter-spacing: -0.02em; }
        .rail-text { font-size: 13.5px; color: ${C.body}; line-height: 1.5; margin: 6px 0 12px; }
        .hire-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; } /* a long company name is cut short ("…"), never widens the rail */
        .hire-row { display: flex; align-items: center; gap: 11px; width: 100%; background: none; border: 1px solid transparent; padding: 6px 6px; border-radius: 6px; cursor: pointer; font-family: inherit; font-size: 14px; color: ${C.ink}; text-align: left; }
        .hire-row.on { background: ${C.signalSoft}; border-color: #CBE2D8; }
        .hire-name { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .hire-row b { font-size: 12.5px; color: ${C.signal}; background: ${C.signalSoft}; border-radius: 999px; padding: 2px 9px; font-variant-numeric: tabular-nums; }
        .hire-skel { height: 30px; margin: 6px; border-radius: 4px; background: ${C.ruleSoft}; }
        .rail-dark { background: ${C.ink}; border-color: ${C.ink}; color: #fff; }
        .rail-dark .rail-text { color: #C3D0CA; margin-top: 0; margin-bottom: 14px; }
        .rail-kicker { font-size: 12px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #52C79B; }
        .rail-big { font-size: 44px; font-weight: 800; letter-spacing: -0.04em; line-height: 1.05; margin: 6px 0 4px; font-variant-numeric: tabular-nums; }
        .rail-cta { width: 100%; background: #52C79B; color: ${C.ink}; border: none; border-radius: 5px; padding: 10px 14px; font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
        .rail-cta:disabled { opacity: .5; cursor: default; }
        .rail-ad-link { justify-self: start; background: none; border: none; padding: 0 2px; font-family: inherit; font-size: 12.5px; color: ${C.muted}; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
        @media (hover: hover) {
          .chip:hover:not(:disabled):not(.on) { border-color: ${C.signal}; }
          .job-row:not(.is-featured):hover { background-color: #F7FAF8 !important; }
          .btn-apply:hover .nudge { transform: translateX(3px); }
          .hire-row:hover:not(.on) { background: ${C.paper}; }
          .rail-ad-link:hover { color: ${C.ink}; }
        }
        @media (max-width: 640px) {
          /* phones: the stats and quick picks scroll sideways in one line each, so the first role stays high */
          .pulse { flex-wrap: nowrap; overflow-x: auto; gap: 6px; margin: 14px -20px 0; padding: 0 20px 2px; scrollbar-width: none; }
          .pulse::-webkit-scrollbar, .chips::-webkit-scrollbar { display: none; }
          .pulse-item { flex: none; padding: 6px 11px; font-size: 12.5px; }
          .pulse-item b { font-size: 16px; }
          .chips { flex-wrap: nowrap; overflow-x: auto; margin: 10px -14px 0; padding: 10px 14px 2px; scrollbar-width: none; }
          .chips-label { display: none; }
          .chip { flex: none; }
          .job-head { flex-wrap: wrap; }
          .job-pay { flex: 1 0 100% !important; text-align: left !important; padding-left: 55px !important; margin-top: 2px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
          .job-pay .payband { margin: 0 !important; }
          .job-pay .job-ago, .job-pay .job-nopay { margin-top: 0 !important; padding-top: 0 !important; }
          .job-details { padding-left: 20px !important; }
          /* phones: work mode, segment, base pay and sort fold behind "More filters" */
          .filters-search { flex: 1 1 100% !important; }
          .filters-role { flex: 1 1 0%; min-width: 0; }
          .filters-extra { display: none; }
          .filters-extra.open { display: flex; flex-wrap: wrap; gap: 9px; width: 100%; }
          .filters-toggle { display: inline-block; padding: 9px 12px; border: 1px solid ${C.rule}; border-radius: 5px; background: ${C.paper}; color: ${C.ink}; font-family: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
        }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
        /* --- accessibility (December 2026). Invisible unless used. --- */
        .skip-link { position: absolute; left: 12px; top: -80px; z-index: 100; background: ${C.ink}; color: #fff; padding: 10px 16px; border-radius: 5px; font-size: 14px; font-weight: 600; text-decoration: none; }
        .skip-link:focus { top: 10px; }
        main:focus, [tabindex="-1"]:focus { outline: none; }
        .kb-target:focus { outline: 2px solid ${C.signal}; outline-offset: 4px; }
        .job-h { margin: 0; font: inherit; }
        html.a11y-focus *:focus-visible { outline: 3px solid ${C.signal} !important; outline-offset: 3px !important; box-shadow: 0 0 0 7px rgba(11,110,79,.22) !important; }
        html.a11y-underline header a, html.a11y-underline main a, html.a11y-underline footer a { text-decoration: underline !important; text-underline-offset: 3px; }
        html.a11y-calm *, html.a11y-calm *::before, html.a11y-calm *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
        .a11y-panel { background: ${C.surface}; border: 1px solid ${C.rule}; border-radius: 6px; margin-top: 14px; }
        .a11y-row { display: flex; gap: 16px; align-items: center; padding: 14px 18px; }
        .a11y-row + .a11y-row { border-top: 1px solid ${C.ruleSoft}; }
        .a11y-label { display: block; font-size: 15px; font-weight: 650; color: ${C.ink}; cursor: pointer; }
        .a11y-hint { font-size: 13.5px; color: ${C.muted}; line-height: 1.5; margin: 3px 0 0; }
        .a11y-switch { flex: none; display: inline-flex; align-items: center; gap: 9px; background: none; border: none; padding: 4px; cursor: pointer; font-family: inherit; font-size: 13.5px; font-weight: 600; color: ${C.muted}; }
        .a11y-track { position: relative; width: 44px; height: 26px; border-radius: 999px; background: ${C.rule}; transition: background-color .15s; }
        .a11y-knob { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s; }
        .a11y-switch.on { color: ${C.signal}; }
        .a11y-switch.on .a11y-track { background: ${C.signal}; }
        .a11y-switch.on .a11y-knob { transform: translateX(18px); }
        .a11y-switch:disabled { cursor: default; opacity: .55; }
        .a11y-state { min-width: 2.2em; text-align: left; }
        .a11y-seg { flex: none; display: inline-flex; border: 1px solid ${C.rule}; border-radius: 6px; overflow: hidden; }
        .a11y-seg button { background: ${C.surface}; border: none; border-left: 1px solid ${C.rule}; padding: 8px 12px; font-family: inherit; font-size: 13.5px; font-weight: 600; color: ${C.body}; cursor: pointer; }
        .a11y-seg button:first-child { border-left: none; }
        .a11y-seg button.on { background: ${C.signal}; color: #fff; }
        .a11y-seg button:disabled { cursor: default; opacity: .55; }
        .a11y-btn { flex: none; background: ${C.surface}; border: 1px solid ${C.rule}; border-radius: 5px; padding: 9px 14px; font-family: inherit; font-size: 13.5px; font-weight: 600; color: ${C.ink}; cursor: pointer; }
        .a11y-btn:disabled { cursor: default; opacity: .55; }
        .a11y-keys { width: 100%; border-collapse: collapse; margin-top: 14px; background: ${C.surface}; border: 1px solid ${C.rule}; border-radius: 6px; font-size: 14.5px; }
        .a11y-keys th, .a11y-keys td { text-align: left; vertical-align: top; padding: 11px 16px; border-top: 1px solid ${C.ruleSoft}; line-height: 1.5; color: ${C.body}; }
        .a11y-keys thead th { border-top: none; font-size: 13px; font-weight: 650; color: ${C.muted}; background: #F6F8F7; }
        .a11y-keys tbody th { width: 34%; font-weight: 500; white-space: nowrap; }
        .a11y-keys kbd { white-space: nowrap; display: inline-block; margin: 1px 0; font-family: inherit; font-size: 13px; font-weight: 650; color: ${C.ink}; background: ${C.paper}; border: 1px solid ${C.rule}; border-bottom-width: 2px; border-radius: 4px; padding: 2px 7px; }
        .a11y-list { margin: 10px 0 0; padding-left: 22px; max-width: 68ch; }
        .a11y-list li { font-size: 15px; color: ${C.body}; line-height: 1.6; margin-top: 6px; }
        .a11y-list a { color: ${C.signal}; font-weight: 600; }
        @media (max-width: 640px) {
          .a11y-row { padding: 13px 14px; flex-wrap: wrap; }
          .a11y-keys tbody th { white-space: normal; width: 40%; }
          .a11y-keys th, .a11y-keys td { padding: 10px 12px; }
        }
      `}</style>
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); const m = document.getElementById("main"); if (m) m.focus(); }}>Skip to main content</a>
      <Header tab={lost ? null : tab} setTab={setTab} />
      <main id="main" tabIndex={-1} style={{ maxWidth: 1180, margin: "0 auto", padding: "34px 20px 0" }}>{lost ? <NotFoundPage setTab={setTab} /> : (!landing && pages[tab]) || pages.jobs}</main>
      <Footer setTab={setTab} />
      <LiveRegion />
    </div>
  );
}
