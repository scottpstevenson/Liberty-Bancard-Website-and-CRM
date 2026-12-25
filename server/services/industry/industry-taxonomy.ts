/**
 * Free industry rules: turns text the CRM already holds (Google category, imported industry label,
 * business name, a website's schema.org type) into one of the 21 CRM industries. Pure, no I/O.
 *
 * This is a descriptive label for every business in every state. It is separate from outreach
 * targeting (sfp_programs, shared/effective-vertical.ts), which nothing here reads or writes.
 */
import { CANONICAL_COARSE_VERTICALS } from "../sdr/vertical-constants";
import { SUBVERTICAL_TO_COARSE_VERTICAL } from "../sdr/canonical-vertical-resolver";

/** Bump when a rule changes, so the free sweep looks at each business again. It never re-asks AI. */
export const INDUSTRY_RULES_VERSION = 1;

/** The industries the 21 labels have no name for. "Other" is only accepted together with one of these. */
export const INDUSTRY_SPECIALTIES: ReadonlySet<string> = new Set([
  "Financial Services", "Nonprofit", "Religious Organization", "Government", "Agriculture", "Energy",
  "Utilities", "Mining", "Wholesale", "Environmental Services", "Biotechnology", "Arts & Culture",
  "Pet Services", "Funeral Services", "Pest Control", "Social Services", "Personal Services",
]);

export type RuleResult =
  | { kind: "match"; industry: string; specialty: string | null; rule: string }
  /** Fits more than one industry. It cannot choose, but it can support or rule out an answer. */
  | { kind: "ambiguous"; oneOf: string[]; rule: string }
  | { kind: "placeholder" }
  | { kind: "unknown" };

export function normalizeIndustryText(value: string): string {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const PLACEHOLDERS = new Set(["", "other", "others", "n a", "na", "none", "null", "undefined", "unknown", "not specified",
  "unspecified", "unclassified", "uncategorized", "general", "misc", "miscellaneous", "business", "company", "tbd", "test", "0", "1"]);

type Target = readonly [industry: string, specialty?: string];
const BROAD: readonly string[] = [];

/** Exact labels. Covers the LinkedIn/Apollo industry list, which patterns alone would misread. */
const EXACT = new Map<string, Target | { oneOf: readonly string[] }>();
const exact = (target: Target | { oneOf: readonly string[] }, ...labels: string[]) => {
  for (const label of labels) {
    const key = normalizeIndustryText(label);
    if (EXACT.has(key)) throw new Error(`INDUSTRY_LABEL_DUPLICATE:${key}`);
    EXACT.set(key, target);
  }
};
exact(["Restaurant"], "restaurants", "food service", "bar", "pub", "caterer", "catering", "coffee shop", "cafe", "bistro", "tea house");
exact(["Food/Beverage"], "food and beverages", "food production", "dairy", "wine and spirits", "supermarkets", "grocery", "deli market");
exact(["Auto"], "automotive", "motor vehicle", "gas station", "mechanic", "smog inspection station", "vehicle inspection");
exact(["Retail"], "luxury goods and jewelry", "sporting goods", "ecommerce", "e commerce", "florist", "jeweler", "gift shop", "shopping mall");
exact(["Salon/Spa"], "beauty", "personal care", "beautician");
exact(["Healthcare"], "hospital and health care", "medical practice", "alternative medicine", "mental health care", "medical", "health care",
  "health", "dentistry", "optometrist", "optician", "pharmacy", "hearing aid store", "medspa", "medical dental medspa", "home health care service", "nursing home", "assisted living facility");
exact(["Fitness/Recreation"], "fitness", "sports", "recreational facilities and services", "recreation", "amusement center", "marina", "campground sports");
exact(["Construction"], "home improvement", "landscaping", "remodeler", "handyman", "builder", "landscaper", "painter", "roofer", "paving");
exact(["Legal"], "law practice", "legal services", "alternative dispute resolution", "law", "attorney", "lawyer");
exact(["Accounting"], "tax preparation", "bookkeeping", "accountant", "certified public accountant", "tax consultant", "payroll service");
exact(["Professional Services"], "management consulting", "staffing and recruiting", "human resources", "security and investigations", "civil engineering",
  "architecture and planning", "outsourcing offshoring", "translation and localization", "consulting", "consultant", "locksmith", "notary public", "engineer", "architect", "surveyor", "interior designer", "security guard service");
exact(["Transportation"], "transportation trucking railroad", "logistics and supply chain", "package freight delivery", "airlines aviation", "maritime",
  "warehousing", "mover", "moving company", "movers", "logistics", "taxi service", "airport shuttle service", "car rental agency", "truck rental agency");
exact(["Real Estate"], "commercial real estate", "realtor", "apartment complex", "apartment building", "self storage facility", "storage facility", "property management", "coworking space", "title company");
exact(["Insurance"], "insurance broker");
exact(["Hospitality"], "leisure travel and tourism", "events services", "gambling and casinos", "casino", "lodging", "travel", "inn", "campground", "rv park", "event venue", "wedding venue", "banquet hall", "event planner", "bed and breakfast");
exact(["Cleaning Services"], "cleaning", "janitorial service", "laundry service", "laundry", "laundromat", "dry cleaner");
exact(["Marketing/Media"], "marketing and advertising", "marketing", "advertising", "public relations and communications", "graphic design", "printing", "publishing", "newspapers",
  "online media", "broadcast media", "media production", "motion pictures and film", "animation", "photography", "photographer", "music", "market research", "writing and editing", "print shop", "sign shop", "copy shop");
exact(["Technology"], "information technology and services", "information technology", "it services", "computer software", "software", "internet", "computer networking",
  "computer and network security", "computer games", "information services", "telecommunications", "wireless", "nanotechnology", "website designer", "saas");
exact(["Education"], "education management", "higher education", "primary secondary education", "e learning", "professional training and coaching", "libraries", "day care center", "child care agency", "child care");
exact(["Manufacturing"], "machinery", "electrical electronic manufacturing", "mechanical or industrial engineering", "industrial automation", "plastics", "chemicals", "textiles",
  "packaging and containers", "paper and forest products", "semiconductors", "computer hardware", "medical devices", "shipbuilding", "railroad manufacture", "defense and space", "aviation and aerospace", "machine shop", "welder", "metal fabricator");
exact(["Other", "Financial Services"], "financial services", "banking", "bank", "atm", "capital markets", "investment banking", "investment management", "venture capital and private equity", "finance", "credit union", "mortgage lender", "mortgage broker", "financial planner", "financial consultant", "check cashing service", "loan agency", "pawn shop");
exact(["Other", "Nonprofit"], "nonprofit organization management", "non profit organization management", "nonprofit", "non profit", "non profit organization", "nonprofit organization", "philanthropy", "fund raising", "civic and social organization", "political organization", "think tanks", "charity", "association or organization");
exact(["Other", "Religious Organization"], "religious institutions", "place of worship", "synagogue", "mosque", "ministry");
exact(["Other", "Government"], "government", "government administration", "government relations", "executive office", "legislative office", "judiciary", "law enforcement", "military", "public policy", "public safety", "international affairs", "city government office", "fire station", "police department", "post office");
exact(["Other", "Agriculture"], "farming", "agriculture", "farm", "ranching", "ranch", "fishery", "farmland", "plant nursery");
exact(["Other", "Energy"], "oil and energy", "renewables and environment", "energy", "solar energy company");
exact(["Other", "Utilities"], "utilities"); exact(["Other", "Mining"], "mining and metals", "mining");
exact(["Other", "Wholesale"], "wholesale", "import and export", "international trade and development", "wholesaler", "distribution");
exact(["Other", "Environmental Services"], "environmental services", "waste management service", "garbage collection service", "recycling center");
exact(["Other", "Biotechnology"], "biotechnology"); exact(["Other", "Arts & Culture"], "museums and institutions", "performing arts", "museum", "art gallery", "performing arts theater");
exact(["Other", "Social Services"], "individual and family services", "social services organization");
exact(["Other", "Pet Services"], "pet groomer", "pet boarding service", "dog trainer", "kennel", "pet sitter", "dog day care center", "pet services");
exact(["Other", "Funeral Services"], "funeral home", "cemetery", "crematorium"); exact(["Other", "Pest Control"], "pest control", "pest control service", "exterminator");

exact({ oneOf: ["Fitness/Recreation", "Healthcare", "Salon/Spa"] }, "health wellness and fitness", "health and wellness", "wellness", "wellness center", "health and beauty");
exact({ oneOf: ["Retail", "Manufacturing"] }, "apparel and fashion", "consumer goods", "furniture", "arts and crafts", "fine art");
exact({ oneOf: ["Retail", "Technology", "Manufacturing"] }, "consumer electronics");
exact({ oneOf: ["Retail", "Salon/Spa", "Manufacturing"] }, "cosmetics");
exact({ oneOf: ["Retail", "Construction", "Manufacturing", "Other"] }, "building materials", "business supplies and equipment", "glass ceramics and concrete");
exact({ oneOf: ["Healthcare", "Manufacturing", "Other"] }, "pharmaceuticals");
exact({ oneOf: ["Marketing/Media", "Professional Services"] }, "design");
exact({ oneOf: ["Marketing/Media", "Fitness/Recreation", "Hospitality", "Other"] }, "entertainment");
exact({ oneOf: ["Cleaning Services", "Construction", "Professional Services", "Real Estate"] }, "facilities services");
exact({ oneOf: ["Retail", "Manufacturing", "Other"] }, "tobacco");
// The outreach list files cleaning and pest control under this heading, so it narrows but does not choose.
exact({ oneOf: ["Construction", "Cleaning Services", "Other"] }, "construction trades home services", "home services");
exact({ oneOf: BROAD }, "consumer services", "business services", "professional services other", "services", "service establishment", "corporate office", "business center", "program development", "research",
  "manufacturer services", "local business", "small business", "contract services", "corporate campus", "establishment", "point of interest");
for (const industry of CANONICAL_COARSE_VERTICALS) {
  const key = normalizeIndustryText(industry);
  if (industry !== "Other" && !EXACT.has(key)) EXACT.set(key, [industry]);
}
for (const [sub, industry] of Object.entries(SUBVERTICAL_TO_COARSE_VERTICAL)) {
  const key = normalizeIndustryText(sub);
  if (!EXACT.has(key)) EXACT.set(key, [industry]);
}

/** Label patterns, first match wins: what is made or sold comes before the trade it serves. */
const LABEL_PATTERNS: ReadonlyArray<readonly [RegExp, Target]> = [
  [/\b(manufacturers?|manufacturing|fabricat(ion|ors?)|foundry|machining)\b/, ["Manufacturing"]],
  [/\b(wholesalers?|wholesale|distributors?|importer|exporter|suppliers?|distribution service)\b/, ["Other", "Wholesale"]],
  [/\b(attorneys?|lawyers?|law (firm|office)s?|legal services?|bail bonds service|mediation service)\b/, ["Legal"]],
  [/\binsurance\b/, ["Insurance"]],
  [/\b(gym|barber|beauty|salon|medical|dental|restaurant|pool|school|pet|office|cleaning|art|craft|party|garden|plumbing|electrical|janitorial) (suppl(y|ies)|equipment)( store| shop)?\b/, ["Retail"]],
  [/\b(auto|car|truck|tire|motorcycle|automotive|used car|rv) (parts|accessories)( store| shop)?\b|\btire (shop|store|dealer)\b/, ["Auto"]],
  [/\b(grocery|liquor|wine|beer|convenience|health food|candy|butcher|seafood|produce|gourmet) (store|shop|market)\b|\b(supermarket|butcher|bakery|brewery|winery|distillery|vineyard|cheese shop|ice cream shop|donut shop|juice shop|dessert shop|beverage|food products?|food processing)\b/, ["Food/Beverage"]],
  [/\b(coffee|tea|sandwich|bagel) (shop|house|store)\b|\b(restaurants?|pizza|pizzeria|cafe|coffee|diner|bistro|steak ?house|taqueria|buffet|cafeteria|food truck|food court|delicatessen|deli|gastropub|caterers?|catering)\b|\b(sports|cocktail|wine|sushi|snack|juice|hookah|oyster|salad|karaoke|tapas|piano) bar\b|\bbar and grill\b|\b(pub|tavern|night ?club|lounge)\b/, ["Restaurant"]],
  [/\b(medical|med) ?spas?\b/, ["Healthcare"]],
  [/\b(barber ?shops?|barbers?|beauty salon|(hair|nail|waxing|eyebrow|eyelash|tanning|brow|lash|beauty) (salon|studio|bar|service|care)|salons?|spas?|hairdressers?|tattoo (shop|studio|artist)|estheticians?|massage (therapist|spa)|skin care clinic|make ?up artist|hair (extension|removal|replacement).*)\b/, ["Salon/Spa"]],
  [/\b(dentists?|dental|orthodontists?|oral surgeon|veterinar\w*|animal hospital|chiropract\w*|optometrist|physicians?|doctors?|surgeons?|dermatologist|pediatrician|psychologist|psychiatrist|podiatrist|cardiologist|gynecologist|physical therap\w*|counselor|acupunctur\w*|clinic|hospital|urgent care( center)?|pharmacy|drug store|medical (center|clinic|group|office|laboratory)|health care|healthcare|hospice|nursing|rehabilitation center|home health|mental health)\b/, ["Healthcare"]],
  [/\b(gyms?|fitness|yoga|pilates|martial arts|karate|boxing|personal trainer|golf|bowling|swimming|tennis|athletic|recreation|skating|climbing|trampoline|amusement|dance (studio|school)|sports (club|complex|facility)|stadium|gymnastics)\b/, ["Fitness/Recreation"]],
  [/\bschool bus\b/, ["Transportation"]],
  [/\b(schools?|preschool|kindergarten|colleges?|university|tutoring|tutor|learning center|education\w*|training (center|cent(er|re)|provider)|child ?care|day ?care|academy|montessori)\b/, ["Education"]],
  [/\b(auto|car|truck|vehicle|transmission|brake|muffler|collision|automotive|motorcycle|diesel|used car|rv|smog|windshield) ?(auto )?(repair|body|wash|dealers?|dealership|detailing|service|shop|inspection|glass|glass shop|sales|station|upholstery|tuning|lot|broker)\b|\b(towing|oil change|mechanic|body shop|wheel alignment|window tinting)\b/, ["Auto"]],
  [/\b(truck(ing)?|freight|courier|logistics|moving|mov(er|ers)|limousine|taxi|shuttle|transportation|delivery service|shipping|charter|airline|airport|chauffeur|car service|(car|truck|van) rental)\b/, ["Transportation"]],
  [/\b(real estate|realty|property manage\w*|apartments?|storage facility|self storage|condominium|home inspector|appraiser|title company|leasing office|mobile home park)\b/, ["Real Estate"]],
  [/\b(house|home|carpet|window|office|commercial|pressure|upholstery|air duct|gutter) cleaning\b|\b(cleaners?|cleaning services?|janitorial|laundromat|laundry|maid|pressure washing|housekeeping)\b/, ["Cleaning Services"]],
  [/\b(contractors?|roofing|plumb(er|ers|ing)|electricians?|hvac|heating|air conditioning|landscap\w*|lawn|tree service|paint(er|ing)|carpent(er|ry)|masonry|concrete|paving|asphalt|remodel\w*|construction|home builder|custom home builder|flooring|drywall|excavating|fence|garage door|septic|well drilling|insulation|handyman|kitchen remodeler|cabinet maker|waterproofing|demolition|swimming pool (contractor|repair)|water damage|(window|door|glass|floor|tile|cabinet|gutter|siding) (installation|installer)\w*)\b/, ["Construction"]],
  [/\b(tax preparation|accounting|accountants?|bookkeep\w*|cpa)\b/, ["Accounting"]],
  [/\b(computer|software|it (services|support|consult\w*)|web (design|hosting|develop\w*)|website|internet|telecommunications|data recovery|cell phone repair|electronics repair|cyber ?security|app develop\w*)\b(?!.* store)/, ["Technology"]],
  [/\b(hotels?|motels?|resorts?|hostels?|travel agency|tour (operator|agency)|cruise|vacation (home )?rental|guest house|event (venue|planner|management company)|wedding (venue|planner)|campground|lodge)\b/, ["Hospitality"]],
  [/\b(marketing|advertising|printing|print shop|photograph\w*|video production|graphic designer|media|publisher|newspaper|radio (station|broadcaster)|television|recording studio|signs?|public relations|screen printing)\b/, ["Marketing/Media"]],
  [/\b(church|temple|religious|cathedral|chapel)\b/, ["Other", "Religious Organization"]],
  [/\b(non ?profit|charity|foundation|volunteer organization|food bank)\b/, ["Other", "Nonprofit"]],
  [/\b(bank|credit union|financial|mortgage|loan|investment|check cashing)\b/, ["Other", "Financial Services"]],
  [/\b(farm|agricultur\w*|orchard|livestock|ranch)\b/, ["Other", "Agriculture"]],
  [/\b(pet (groom\w*|boarding|sitter|care)|dog (trainer|walker|groomer)|kennel)\b/, ["Other", "Pet Services"]],
  [/\b(funeral|cemetery|cremation)\b/, ["Other", "Funeral Services"]], [/\b(pest|termite) control\b/, ["Other", "Pest Control"]],
  [/\b(solar|gas company|oil field|propane|electric utility)\b/, ["Other", "Energy"]],
  [/\b(government|city hall|courthouse|county|fire department|police)\b/, ["Other", "Government"]],
  [/\b(consultants?|consulting|staffing|employment agency|recruit(er|ing)|engineering|architects?|architecture|security (guard|service|system)\w*|translation|interior design\w*|surveyor|business management)\b/, ["Professional Services"]],
  [/\b(stores?|shops?|boutique|dealers?|jewelers?|florists?|outlet|market|retailer|thrift|supply store|bookstore|clothing|furniture|gift)\b/, ["Retail"]],
];

const asMatch = ([industry, specialty]: Target, rule: string): RuleResult => ({ kind: "match", industry, specialty: specialty ?? null, rule });

function classifyOneLabel(text: string): RuleResult {
  const key = normalizeIndustryText(text);
  if (PLACEHOLDERS.has(key)) return { kind: "placeholder" };
  const hit = EXACT.get(key) ?? EXACT.get(key.replace(/s$/, ""));
  if (hit) return "oneOf" in hit ? { kind: "ambiguous", oneOf: [...hit.oneOf], rule: `label:${key}` } : asMatch(hit as Target, `label:${key}`);
  const at = LABEL_PATTERNS.findIndex(([pattern]) => pattern.test(key));
  return at < 0 ? { kind: "unknown" } : asMatch(LABEL_PATTERNS[at][1], `pattern:${at}`);
}

/** A Google category or an imported industry label. A list is only a match when every known part agrees. */
export function classifyIndustryLabel(text: string): RuleResult {
  const clean = String(text ?? "").slice(0, 200);
  const key = normalizeIndustryText(clean);
  const parts = clean.split(/[,;|>]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || EXACT.has(key)) return classifyOneLabel(clean);
  const results = parts.map(classifyOneLabel).filter((r) => r.kind === "match" || r.kind === "ambiguous") as Array<Extract<RuleResult, { rule: string }>>;
  if (!results.length) return { kind: "unknown" };
  const matches = results.filter((r): r is Extract<RuleResult, { kind: "match" }> => r.kind === "match");
  const industries = [...new Set(matches.map((m) => m.industry))];
  if (industries.length === 1 && results.every((r) => r.kind === "match" || r.oneOf.length === 0 || r.oneOf.includes(industries[0]))) {
    return { ...matches[0], specialty: new Set(matches.map((m) => m.specialty)).size === 1 ? matches[0].specialty : matches.find((m) => m.specialty)!.specialty, rule: `list:${matches[0].rule}` };
  }
  return { kind: "ambiguous", oneOf: [...new Set(results.flatMap((r) => r.kind === "match" ? [r.industry] : r.oneOf))], rule: "list:mixed" };
}

/** Words showing the business serves, owns or supplies a trade rather than practising it. */
const NAME_VETO = /\b(holdings?|partners|capital|ventures?|investments?|investors?|equity|equipment|supply|supplies|depot|distributors?|wholesale|propert(y|ies)|leasing|staffing|consult\w*|solutions|systems|products|finders|directory|association|union|foundation|museum|lab|labs|laboratory|magazine|news|training|management|franchis\w*|brokers?)\b/;
/** A place, not a trade: "Church Street", "Hotel Avenue". */
const PLACE_AFTER = "(?! (street|st|road|rd|avenue|ave|hill|hills|lane|ln|drive|dr|harbor|valley|creek|point|square|row|park|view))";
const name = (body: string) => new RegExp(`\\b(${body})\\b${PLACE_AFTER}`);
const NAME_PATTERNS: ReadonlyArray<readonly [RegExp, Target]> = [
  [name("restaurants?|ristorante|trattoria|pizzeria|pizza|taqueria|tacos|sushi|cantina|bistro|steak ?house|diner|cafe|coffee house|coffee shop|bbq|barbecue|barbeque|bar and grill|grille?|eatery|gastropub|catering|burgers|noodle house|ramen"), ["Restaurant"]],
  [name("bakery|brewery|brewing|winery|supermarket|grocery|liquors?|wine and spirits|creamery|distillery|butcher shop"), ["Food/Beverage"]],
  [name("auto (body|repair|sales|glass|care|service|parts|detailing|center|collision)|automotive|car wash|collision center|tires?|transmissions?|towing|used cars|motorcars|muffler|oil change|body shop"), ["Auto"]],
  [name("(hair|nail|beauty|tanning) (salon|studio|bar)|nails|salon|barber ?shop|day spa|hair design|hairstyl\\w*|esthetics|tattoos?|lash studio"), ["Salon/Spa"]],
  [name("dental|dentistry|dentists?|orthodontics?|endodontics|periodontics|veterinary|animal hospital|animal clinic|chiropractic|optometry|eye ?care|vision center|pharmacy|dermatology|pediatrics|medical (center|clinic|group|associates)|family (medicine|practice)|physical therapy|urgent care|med ?spa|medical spa|podiatry|cardiology|orthopa?edics|home health( care)?|acupuncture|surgery center|dds|dmd|dvm"), ["Healthcare"]],
  [name("crossfit|fitness|gym|yoga|pilates|martial arts|karate|jiu jitsu|taekwondo|golf (club|course)|bowling|dance studio"), ["Fitness/Recreation"]],
  [name("plumbing|roofing|electric|electrical (contractors?|services?)|hvac|heating and (air|cooling)|air conditioning|landscap\\w*|lawn (care|service)|construction|paving|concrete|masonry|drywall|flooring|remodel\\w*|general contract\\w*|excavat\\w*|custom homes|tree service|painting|fence|garage doors|septic|insulation"), ["Construction"]],
  [name("law (firm|offices?|group|center|pllc|pa|pc)|attorneys?( at law)?|lawyers|legal services|abogados"), ["Legal"]],
  [name("accounting|bookkeeping|cpas?|tax services?|certified public accountants?"), ["Accounting"]],
  [name("trucking|freight|logistics|moving (company|and storage)|moving$|charter bus( lines)?|movers|limousine|limo|courier|towboat|transport"), ["Transportation"]],
  [name("realty|real estate|realtors|property management|apartments|self storage|mini storage"), ["Real Estate"]],
  [name("insurance"), ["Insurance"]],
  [name("hotel|motel|inn and suites|resort|(wedding|event) venue|bed and breakfast|travel agency"), ["Hospitality"]],
  [name("janitorial|cleaning services?|cleaners|laundromat|coin laundry|maids?( service)?|carpet cleaning"), ["Cleaning Services"]],
  [name("marketing|advertising|photography|printing|graphics|video productions?|signs"), ["Marketing/Media"]],
  [name("software( solutions)?|web design|computer (repair|services)|it services|cyber ?security"), ["Technology"]],
  [name("montessori|preschool|elementary school|high school|middle school|driving school|christian school|learning center|childcare|child care|daycare|day care|tutoring|university|college"), ["Education"]],
  [name("manufacturing|machine shop|machining|fabrication|welding"), ["Manufacturing"]],
  [name("jewelers|jewelry|boutique|florist|furniture|pawn ?shop|smoke shop|vape shop|thrift store|gift shop|hardware store|bookstore|mattress|clothing"), ["Retail"]],
  [name("church|ministries|synagogue|mosque|parish"), ["Other", "Religious Organization"]],
  [name("staffing( solutions| services| agency)?|locksmiths?"), ["Professional Services"]],
  [name("credit union|mortgage"), ["Other", "Financial Services"]], [name("farms|dairy farm|orchards?"), ["Other", "Agriculture"]],
  [name("funeral home|cremation|mortuary"), ["Other", "Funeral Services"]], [name("pest control|exterminating"), ["Other", "Pest Control"]],
  [name("pet grooming|dog grooming|kennels?"), ["Other", "Pet Services"]],
];

/** Phrases that use a veto word but still say what the business does. */
const NAME_VETO_EXEMPT = /\b(property management|staffing( solutions| services| agency)?|software solutions)\b/g;

/** A business name decides only when exactly one industry's words appear and nothing suggests a supplier or holding company. */
export function classifyBusinessName(businessName: string): RuleResult {
  const key = normalizeIndustryText(String(businessName ?? "").slice(0, 200))
    .replace(/( (llc|l l c|inc|incorporated|corp|corporation|co|company|ltd|lp|llp))+$/g, "").trim();
  const hits = NAME_PATTERNS.map(([pattern, target], at) => ({ target, at, hit: pattern.test(key) })).filter((h) => h.hit);
  const industries = new Set(hits.map((h) => `${h.target[0]}|${h.target[1] ?? ""}`));
  if (industries.size !== 1) return { kind: "unknown" };
  if (NAME_VETO.test(key.replace(NAME_VETO_EXEMPT, ""))) return { kind: "unknown" };
  return asMatch(hits[0].target, `name:${hits[0].at}`);
}

const JSON_LD_TYPES: Record<string, Target> = {
  Restaurant: ["Restaurant"], FastFoodRestaurant: ["Restaurant"], CafeOrCoffeeShop: ["Restaurant"], BarOrPub: ["Restaurant"],
  Bakery: ["Food/Beverage"], Brewery: ["Food/Beverage"], Winery: ["Food/Beverage"], Distillery: ["Food/Beverage"], GroceryStore: ["Food/Beverage"], LiquorStore: ["Food/Beverage"], ConvenienceStore: ["Food/Beverage"], IceCreamShop: ["Food/Beverage"],
  AutomotiveBusiness: ["Auto"], AutoRepair: ["Auto"], AutoBodyShop: ["Auto"], AutoDealer: ["Auto"], AutoPartsStore: ["Auto"], AutoWash: ["Auto"], GasStation: ["Auto"], TireShop: ["Auto"], MotorcycleDealer: ["Auto"], MotorcycleRepair: ["Auto"],
  BeautySalon: ["Salon/Spa"], HairSalon: ["Salon/Spa"], NailSalon: ["Salon/Spa"], DaySpa: ["Salon/Spa"], TattooParlor: ["Salon/Spa"],
  Dentist: ["Healthcare"], Physician: ["Healthcare"], MedicalClinic: ["Healthcare"], MedicalBusiness: ["Healthcare"], Hospital: ["Healthcare"], Pharmacy: ["Healthcare"], VeterinaryCare: ["Healthcare"], Optician: ["Healthcare"], MedicalOrganization: ["Healthcare"],
  ExerciseGym: ["Fitness/Recreation"], HealthClub: ["Fitness/Recreation"], GolfCourse: ["Fitness/Recreation"], BowlingAlley: ["Fitness/Recreation"], SportsActivityLocation: ["Fitness/Recreation"], SportsClub: ["Fitness/Recreation"],
  GeneralContractor: ["Construction"], HVACBusiness: ["Construction"], Plumber: ["Construction"], Electrician: ["Construction"], RoofingContractor: ["Construction"], HousePainter: ["Construction"], HomeAndConstructionBusiness: ["Construction"],
  Attorney: ["Legal"], LegalService: ["Legal"], AccountingService: ["Accounting"], MovingCompany: ["Transportation"], RealEstateAgent: ["Real Estate"], SelfStorage: ["Real Estate"], InsuranceAgency: ["Insurance"],
  Hotel: ["Hospitality"], Motel: ["Hospitality"], Resort: ["Hospitality"], LodgingBusiness: ["Hospitality"], TravelAgency: ["Hospitality"], BedAndBreakfast: ["Hospitality"], Campground: ["Hospitality"],
  DryCleaningOrLaundry: ["Cleaning Services"], School: ["Education"], Preschool: ["Education"], CollegeOrUniversity: ["Education"], ChildCare: ["Education"], Locksmith: ["Professional Services"], EmploymentAgency: ["Professional Services"],
  BankOrCreditUnion: ["Other", "Financial Services"], Church: ["Other", "Religious Organization"], GovernmentOffice: ["Other", "Government"], Museum: ["Other", "Arts & Culture"],
  ClothingStore: ["Retail"], JewelryStore: ["Retail"], FurnitureStore: ["Retail"], HardwareStore: ["Retail"], Florist: ["Retail"], PetStore: ["Retail"], ShoeStore: ["Retail"], SportingGoodsStore: ["Retail"], ToyStore: ["Retail"], BookStore: ["Retail"], ElectronicsStore: ["Retail"],
};
/** schema.org types a website declares about itself. Generic types (LocalBusiness, Store, Organization) say nothing. */
export function classifyJsonLdTypes(types: readonly string[]): RuleResult {
  const hits = types.map((t) => t.replace(/^https?:\/\/schema\.org\//, "")).filter((t) => Object.prototype.hasOwnProperty.call(JSON_LD_TYPES, t));
  if (!hits.length) return { kind: "unknown" };
  const industries = [...new Set(hits.map((t) => JSON_LD_TYPES[t][0]))];
  return industries.length === 1 ? asMatch(JSON_LD_TYPES[hits[0]], `jsonld:${hits[0]}`) : { kind: "ambiguous", oneOf: industries, rule: "jsonld:mixed" };
}
