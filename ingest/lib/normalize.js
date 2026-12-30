/* ============================================================================
   normalize.js — raw ATS posting → board listing
   ----------------------------------------------------------------------------
   One job in, one listing out (or null, with a reason). Every drop is counted
   so build.js can tell you WHY your board is smaller than you expected.
   ========================================================================== */

import {
  htmlToText, extractDetail, extractBlurb, parseSalaryFromText,
  normalizeStructuredPay, parseVariable, parseBook, parseStack,
  cleanLocation, workMode, daysSince, titleCase, isoDate,
} from "./parse.js";
import { classify, segment, seniority } from "./classify.js";
import { leftOut } from "../companies.js";
import { SOURCE_LABEL } from "../adapters.js";

export const DROP = {
  NOT_CS: "not a CS role",
  NO_SALARY: "no published salary",
  TOO_OLD: "older than max age",
  NO_URL: "no apply link",
  SHALLOW_URL: "apply link was a homepage",
  LIST_URL: "apply link was a jobs list, not this role",
  BAD_GEO: "outside covered geography",
  LEFT_OUT: "left out on purpose (companies.js)",
};

/* An Apply button has exactly one job: land the person on THIS role's posting.
   A homepage is useless. A board root ("all our openings") is almost as bad —
   they have to find the job again, and by then half of them are gone.

   For the four ATSes we know the URL grammar, so we can check it exactly.  */
const ATS_POSTING_SHAPE = [
  { host: /bamboohr\.com$/i, path: /^\/careers\/\d+/i },
  { host: /breezy\.hr$/i, path: /^\/p\/[^/]+/i },
  // boards.greenhouse.io/acme/jobs/4567890   (job-boards.greenhouse.io too)
  { host: /greenhouse\.io$/i, path: /^\/[^/]+\/jobs\/\d+/i },
  // jobs.lever.co/acme/2f8c…-uuid  (optionally /apply)
  { host: /lever\.co$/i, path: /^\/[^/]+\/[0-9a-f]{8}-[0-9a-f-]{4,}/i },
  // jobs.ashbyhq.com/acme/uuid  (optionally /application)
  { host: /ashbyhq\.com$/i, path: /^\/[^/]+\/[0-9a-f]{8}-[0-9a-f-]{4,}/i },
  // apply.workable.com/j/ABC123 (what Workable's job API returns, optionally
  // /apply), apply.workable.com/acme/j/ABC123/ (the careers-page form) and
  // acme.workable.com/jobs/724378555 (older accounts)
  { host: /workable\.com$/i, path: /^\/(?:(?:[^/]+\/)?j\/[A-Za-z0-9]+|jobs\/\d+)/i },
  { host: /smartrecruiters\.com$/i, path: /^\/[^/]+\/\d+/i },
  { host: /recruitee\.com$/i, path: /^\/o\/[^/]+/i },
];

/* Single-segment paths that are obviously a jobs index on a company site. */
const LIST_PAGE = /^\/(careers?|jobs?|openings?|positions?|vacancies|opportunities|work-with-us|join-us|hiring|about\/careers)\/?$/i;

/**
 * Classify an apply link.
 * @returns "posting" | "list" | "homepage" | "invalid"
 */
export function applyLinkQuality(url) {
  let u;
  try { u = new URL(url); } catch { return "invalid"; }
  if (!/^https?:$/.test(u.protocol)) return "invalid";

  const path = u.pathname.replace(/\/+$/, "");
  const hasQuery = u.search.length > 1;

  if (!path && !hasQuery) return "homepage";

  // Known ATS: we know exactly what a posting URL looks like there.
  const ats = ATS_POSTING_SHAPE.find((a) => a.host.test(u.host));
  if (ats) return ats.path.test(u.pathname) ? "posting" : "list";

  // Company-hosted careers page. A job-id query param is a reliable signal
  // (gh_jid, lever-id, jobId are all common on embedded boards).
  if (/(gh_jid|jobid|job_id|lever|ashby|req|requisition|posting)/i.test(u.search)) return "posting";
  if (LIST_PAGE.test(u.pathname)) return "list";

  // Otherwise require more than one path segment: /careers/senior-csm is a
  // posting, /careers is not.
  const segments = path.split("/").filter(Boolean);
  if (segments.length >= 2) return "posting";
  return hasQuery ? "posting" : "list";
}

export function isDeepLink(url) {
  return applyLinkQuality(url) === "posting";
}

/* Posting URLs usually live on the ATS, not the employer. Deriving a
   "Company site" link from them would send people to Greenhouse's homepage. */
const ATS_HOSTS = /(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com|bamboohr\.com|jazzhr\.com|breezy\.hr|teamtailor\.com|myworkday|icims\.com|taleo\.net)$/i;

export function homepageOf(url) {
  try {
    const u = new URL(url);
    if (ATS_HOSTS.test(u.host)) return null;   // not the employer's site
    return `${u.protocol}//${u.host}`;
  } catch { return null; }
}

/* Geography is a BLOCKLIST, not an allowlist.
   ATS feeds are wildly inconsistent — "San Francisco", "SF Bay Area", "NYC",
   "Remote (US)" and "Austin" all mean a US job. An allowlist of states drops
   every bare city name, which quietly deletes most of the board. So instead:
   keep everything unless it clearly names somewhere we don't cover. A false
   include is a minor annoyance; a false exclude is a job the user never sees.

   Two lists. Countries and regions abroad are blocked unless the place also says
   US or Canada (or ends in a US state: "Malta, NY" is a town). Cities abroad are
   blocked unless it says US or Canada or names a US state or Canadian province,
   because so many share a name with a US town ("Vienna, VA", "Athens, GA",
   "Dublin, CA", "Paris, TX", "London, ON").
   Accents are ignored, so "Bogotá" and "México" match too. (A December 2026
   census found Limassol, Sofia, Gurugram, Tallinn, Herzliya, "Brasil" and
   "Remote — Pakistan" roles on the board: none of them were on the old list.) */
const GEO_FAR = new RegExp(
  "\\b(" + [
    "United Kingdom", "UK", "England", "Scotland", "Wales", "Northern Ireland", "Ireland",
    "Germany", "Deutschland", "France", "Spain", "Espana", "Portugal", "Italy", "Italia",
    "Netherlands", "Nederland", "Belgium", "Luxembourg", "Switzerland", "Schweiz", "Suisse",
    "Austria", "Osterreich", "Sweden", "Sverige", "Norway", "Norge", "Denmark", "Danmark",
    "Finland", "Suomi", "Iceland", "Poland", "Polska", "Czech", "Czechia", "Slovakia",
    "Hungary", "Romania", "Bulgaria", "Serbia", "Croatia", "Slovenia", "Bosnia", "Albania",
    "Montenegro", "North Macedonia", "Kosovo", "Moldova", "Ukraine", "Belarus", "Russia",
    "Estonia", "Latvia", "Lithuania", "Greece", "Cyprus", "Malta", "Turkey", "Turkiye",
    "Israel", "United Arab Emirates", "UAE", "Saudi", "Qatar", "Kuwait", "Bahrain", "Oman",
    "Egypt", "Morocco", "Tunisia", "Nigeria", "Ghana", "Kenya", "Ethiopia", "Uganda",
    "Rwanda", "Tanzania", "South Africa", "India", "Pakistan", "Bangladesh", "Sri Lanka",
    "Nepal", "China", "Hong Kong", "Taiwan", "Japan", "Korea", "Singapore", "Malaysia",
    "Indonesia", "Philippines", "Vietnam", "Thailand", "Australia", "New Zealand",
    "(?<!New )Mexico", "Brazil", "Brasil", "Argentina", "Colombia", "Chile", "Peru",
    "Uruguay", "Paraguay", "Ecuador", "Bolivia", "Venezuela", "Costa Rica", "Guatemala",
    "Honduras", "El Salvador", "Nicaragua", "Dominican Republic",
    "EMEA", "APAC", "LATAM", "LATM", "EU only", "Europe", "European Union", "Latin America",
    "South America", "Central America", "Middle East", "MENA", "Africa", "Asia", "Oceania",
    "Nordics", "Benelux", "DACH", "Remoto",
  ].join("|") + ")\\b", "i"
);
const GEO_CITY = new RegExp(
  "\\b(" + [
    "London", "Manchester", "Edinburgh", "Glasgow", "Leeds", "Dublin", "Cork", "Galway",
    "Berlin", "Munich", "Hamburg", "Frankfurt", "Cologne", "Koln", "Stuttgart", "Dusseldorf",
    "Leipzig", "Dresden", "Paris", "Lyon", "Toulouse", "Marseille", "Bordeaux", "Lille",
    "Madrid", "Barcelona", "Seville", "Sevilla", "Malaga", "Bilbao", "Lisbon", "Porto",
    "Milan", "Milano", "Rome", "Turin", "Torino", "Bologna", "Amsterdam", "Rotterdam",
    "Utrecht", "Eindhoven", "The Hague", "Den Haag", "Brussels", "Antwerp", "Ghent",
    "Zurich", "Lausanne", "Basel", "Vienna", "Stockholm", "Gothenburg", "Goteborg", "Malmo",
    "Oslo", "Copenhagen", "Aarhus", "Helsinki", "Espoo", "Reykjavik", "Warsaw", "Krakow",
    "Wroclaw", "Gdansk", "Poznan", "Prague", "Praha", "Brno", "Bratislava", "Budapest",
    "Bucharest", "Cluj", "Sofia", "Belgrade", "Zagreb", "Ljubljana", "Tirana", "Kyiv", "Kiev",
    "Lviv", "Minsk", "Tallinn", "Riga", "Vilnius", "Athens", "Istanbul", "Ankara",
    "Limassol", "Nicosia", "Larnaca", "Tel Aviv", "Herzliya", "Haifa", "Jerusalem", "Dubai",
    "Abu Dhabi", "Riyadh", "Doha", "Amman", "Beirut", "Cairo", "Casablanca", "Lagos",
    "Nairobi", "Accra", "Kigali", "Cape Town", "Johannesburg", "Bangalore", "Bengaluru",
    "Mumbai", "Delhi", "Gurugram", "Gurgaon", "Noida", "Hyderabad", "Pune", "Chennai",
    "Kolkata", "Ahmedabad", "Karachi", "Lahore", "Islamabad", "Dhaka", "Colombo",
    "Beijing", "Shanghai", "Shenzhen", "Taipei", "Tokyo", "Osaka", "Seoul", "Manila",
    "Makati", "Taguig", "Cebu", "Jakarta", "Bangkok", "Kuala Lumpur", "Ho Chi Minh", "Hanoi",
    "Sydney", "Melbourne", "Brisbane", "Perth", "Auckland", "Wellington", "Sao Paulo",
    "Rio de Janeiro", "Belo Horizonte", "Curitiba", "Porto Alegre", "Florianopolis",
    "Bogota", "Medellin", "Buenos Aires", "Santiago", "Montevideo", "Mexico City",
    "Guadalajara", "Monterrey", "Queretaro", "Escazu", "Heredia",
  ].join("|") + ")\\b", "i"
);

/* Explicit US/Canada markers override a block — "Remote (US or UK)" stays. */
const GEO_RESCUE = /\b(US|U\.S\.|USA|United States|Canada|Remote\s*[-—–(]?\s*US)\b/i;
/* A US state or Canadian province after the city keeps a namesake: "Athens, GA", "London, ON". */
const HOME_REGION = new RegExp(
  ",\\s*(?:(?:A[LKZR]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKNR]|P[AE]|RI|S[CDK]|T[NX]|UT|V[AT]|W[AIVY]|AB|BC|MB|NB|NL|NS|NT|NU|QC|YT)\\b"
  + "|(?:Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|Ontario|Quebec|British Columbia|Alberta|Manitoba|Nova Scotia|Saskatchewan|New Brunswick)\\b)"
);
/* A country name that ends in a US state is a town: "Malta, NY", "Peru, IN", "Mexico, MO". */
const HOME_END = new RegExp(HOME_REGION.source + "\\s*$");
const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const US_CA = /^(us|usa|u\.s\.?|united states|united states of america|ca|can|canada)$/i;

export function isForeignLocation(text) {
  const t = fold(text);
  if (GEO_RESCUE.test(t)) return false;
  if (GEO_FAR.test(t)) return !HOME_END.test(t);
  return GEO_CITY.test(t) && !HOME_REGION.test(t);
}

/**
 * @param {object} raw      one posting from an adapter
 * @param {object} company  the registry entry it came from
 * @param {object} opts     { maxAgeDays, requireSalary, geoFilter }
 * @returns {{ job?: object, drop?: string }}
 */
export function normalize(raw, company, opts = {}) {
  const {
    maxAgeDays = 180,
    requireSalary = false,   // salary is shown when present, not a gate
    geoFilter = true,
  } = opts;

  const title = titleCase(raw.title);
  const text = raw.plain && raw.plain.length > 200 ? raw.plain : htmlToText(raw.html);

  /* 0. employers and titles left out on purpose: see LEFT_OUT in companies.js */
  if (leftOut(company, title)) return { drop: DROP.LEFT_OUT };

  /* 1. is this even a CS job */
  const verdict = classify({ title, department: raw.department, text });
  if (!verdict.keep) return { drop: DROP.NOT_CS };

  /* 2. links — apply must be a real deep link, not a homepage */
  const applyUrl = raw.applyUrl || raw.url || null;
  if (!applyUrl || !/^https?:\/\//i.test(applyUrl)) return { drop: DROP.NO_URL };
  const quality = applyLinkQuality(applyUrl);
  if (quality === "invalid") return { drop: DROP.NO_URL };
  if (quality === "homepage") return { drop: DROP.SHALLOW_URL };
  if (quality === "list") return { drop: DROP.LIST_URL };
  const postingUrl = raw.postingUrl && isDeepLink(raw.postingUrl) ? raw.postingUrl : applyUrl;

  /* 3. freshness */
  const posted = daysSince(raw.postedAt);
  if (posted > maxAgeDays) return { drop: DROP.TOO_OLD };

  /* 4. geography — location is always shown, even when it's just a city */
  const location = cleanLocation(raw.locationRaw, raw.remoteFlag);
  if (geoFilter) {
    // A structured country code is the strongest signal we get. The open
    // company list is global, so without this a German company's Berlin
    // and Stuttgart roles would reach a US board.
    if (raw.country && !US_CA.test(String(raw.country).trim())) return { drop: DROP.BAD_GEO };
    if (isForeignLocation(raw.locationRaw || location)) return { drop: DROP.BAD_GEO };
  }

  /* 5. salary — structured first, text second, null if the posting is silent.
        Nothing is ever estimated: the UI shows "See job listing" instead. */
  let pay = null;
  if (raw.pay) {
    pay = raw.pay.summaryText ? parseSalaryFromText(raw.pay.summaryText) : normalizeStructuredPay(raw.pay);
  }
  if (!pay) pay = parseSalaryFromText(text);
  if (!pay && requireSalary) return { drop: DROP.NO_SALARY };

  /* 6. everything else is opt-in: absent unless the posting actually says it */
  const detail = extractDetail(raw.html);
  const book = parseBook(text);           // "" when not tied to the role
  const seg = segment(title, text);       // null when not stated
  const stack = parseStack(text, company.name);  // [] when no tools named

  const job = {
    id: `${company.ats}:${company.token}:${raw.externalId}`,
    title,
    company: raw.companyName || company.name,
    companySite: company.site || homepageOf(postingUrl),
    industry: company.industry || "",
    family: verdict.family,
    seniority: seniority(title),
    segment: seg,                                  // may be null
    location,                                      // always present
    mode: raw.workplace || workMode(raw.locationRaw, text, raw.remoteFlag),
    min: pay ? pay.min : null,                     // may be null
    max: pay ? pay.max : null,
    variable: pay ? parseVariable(text) : "",      // no variable without a base
    book,                                          // may be ""
    stack,                                         // may be []
    postedAt: isoDate(raw.postedAt) || new Date().toISOString(),   // ISO, so every browser can read it
    source: SOURCE_LABEL[company.ats] || company.ats,
    featured: false,
    applyUrl,
    postingUrl,
    blurb: extractBlurb(raw.html) || `${title} at ${company.name}.`,
    summary: detail.summary || extractBlurb(raw.html, 600) || "",
    sections: detail.sections,
  };

  return { job };
}

/* Dedupe lives in ./dedupe.js. Re-exported so older imports keep working. */
export { dedupe } from "./dedupe.js";
