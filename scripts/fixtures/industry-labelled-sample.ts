/**
 * Made-up labelled sample for the free industry rules. Every business name is invented and no row
 * comes from the CRM. `expected` is what a careful person would choose; null means the text is not
 * enough on its own and the rules should decline. Written before the rules, so it can show misses.
 */
export interface LabelledIndustryRow {
  kind: "google_category" | "imported_label" | "name";
  text: string;
  expected: string | null;
}
const rows = (kind: LabelledIndustryRow["kind"], list: Array<[string, string | null]>): LabelledIndustryRow[] =>
  list.map(([text, expected]) => ({ kind, text, expected }));

export const INDUSTRY_LABELLED_SAMPLE: LabelledIndustryRow[] = [
  ...rows("google_category", [
    ["Mexican restaurant", "Restaurant"], ["Pizza delivery", "Restaurant"], ["Coffee shop", "Restaurant"],
    ["Sports bar", "Restaurant"], ["Restaurant supply store", "Retail"], ["Caterer", "Restaurant"],
    ["Bakery", "Food/Beverage"], ["Brewery", "Food/Beverage"], ["Supermarket", "Food/Beverage"],
    ["Liquor store", "Food/Beverage"], ["Auto repair shop", "Auto"], ["Used car dealer", "Auto"],
    ["Car wash", "Auto"], ["Auto parts store", "Auto"], ["Auto insurance agency", "Insurance"],
    ["Towing service", "Auto"], ["Hair salon", "Salon/Spa"], ["Nail salon", "Salon/Spa"],
    ["Day spa", "Salon/Spa"], ["Medical spa", "Healthcare"], ["Barber shop", "Salon/Spa"],
    ["Beauty supply store", "Retail"], ["Dentist", "Healthcare"], ["Veterinarian", "Healthcare"],
    ["Chiropractor", "Healthcare"], ["Pharmacy", "Healthcare"], ["Medical supply store", "Retail"],
    ["Gym", "Fitness/Recreation"], ["Yoga studio", "Fitness/Recreation"], ["Golf course", "Fitness/Recreation"],
    ["Bowling alley", "Fitness/Recreation"], ["Roofing contractor", "Construction"], ["Plumber", "Construction"],
    ["Landscaper", "Construction"], ["Electrician", "Construction"], ["Hardware store", "Retail"],
    ["Personal injury attorney", "Legal"], ["Real estate attorney", "Legal"], ["Tax preparation service", "Accounting"],
    ["Certified public accountant", "Accounting"], ["Trucking company", "Transportation"], ["Mover", "Transportation"],
    ["Limousine service", "Transportation"], ["Real estate agency", "Real Estate"], ["Property management company", "Real Estate"],
    ["Self-storage facility", "Real Estate"], ["Hotel", "Hospitality"], ["RV park", "Hospitality"],
    ["Travel agency", "Hospitality"], ["House cleaning service", "Cleaning Services"], ["Dry cleaner", "Cleaning Services"],
    ["Laundromat", "Cleaning Services"], ["Marketing agency", "Marketing/Media"], ["Print shop", "Marketing/Media"],
    ["Photographer", "Marketing/Media"], ["Software company", "Technology"], ["Computer repair service", "Technology"],
    ["Preschool", "Education"], ["Driving school", "Education"], ["Machine shop", "Manufacturing"],
    ["Furniture manufacturer", "Manufacturing"], ["Church", "Other"], ["Bank", "Other"], ["Farm", "Other"],
    ["Pet groomer", "Other"], ["Funeral home", "Other"], ["Staffing agency", "Professional Services"],
    ["Business center", null], ["Corporate office", null], ["Service establishment", null], ["Store", "Retail"],
    ["Smog inspection station", "Auto"], ["Boat dealer", "Retail"], ["Tattoo shop", "Salon/Spa"],
    ["Pest control service", "Other"], ["Locksmith", "Professional Services"],
  ]),
  ...rows("imported_label", [
    ["Restaurants", "Restaurant"], ["Food & Beverages", "Food/Beverage"], ["Hospital & Health Care", "Healthcare"],
    ["Medical Practice", "Healthcare"], ["Automotive", "Auto"], ["Construction", "Construction"],
    ["Law Practice", "Legal"], ["Accounting", "Accounting"], ["Real Estate", "Real Estate"],
    ["Insurance", "Insurance"], ["Hospitality", "Hospitality"], ["Leisure, Travel & Tourism", "Hospitality"],
    ["Information Technology & Services", "Technology"], ["Computer Software", "Technology"],
    ["Marketing & Advertising", "Marketing/Media"], ["Management Consulting", "Professional Services"],
    ["Staffing & Recruiting", "Professional Services"], ["Primary/Secondary Education", "Education"],
    ["Transportation/Trucking/Railroad", "Transportation"], ["Logistics & Supply Chain", "Transportation"],
    ["Machinery", "Manufacturing"], ["Nonprofit Organization Management", "Other"], ["Financial Services", "Other"],
    ["Farming", "Other"], ["Oil & Energy", "Other"], ["Wholesale", "Other"], ["Government Administration", "Other"],
    ["Luxury Goods & Jewelry", "Retail"], ["Retail", "Retail"], ["Health, Wellness & Fitness", null],
    ["Consumer Services", null], ["Apparel & Fashion", null], ["Building Materials", null], ["Other", null],
    ["N/A", null], ["Unknown", null], ["Veterinary", "Healthcare"], ["Civil Engineering", "Professional Services"],
    ["auto_repair", "Auto"], ["Plumbing, HVAC", "Construction"], ["Restaurant, Auto Repair", null],
  ]),
  ...rows("name", [
    ["Luna Verde Taqueria LLC", "Restaurant"], ["Blue Heron Pizzeria", "Restaurant"], ["Harbor Oak Dental Group", "Healthcare"],
    ["Tri-Fork Plumbing & Drain Inc", "Construction"], ["Quillmont Auto Body", "Auto"], ["Saltbrook Tire & Lube", "Auto"],
    ["Fenwick & Dole Law Firm PLLC", "Legal"], ["Willow Bend Hair Salon", "Salon/Spa"], ["Copperline Roofing Co", "Construction"],
    ["Marbledge Insurance Agency", "Insurance"], ["Nettle Creek Veterinary Clinic", "Healthcare"], ["Pinewhistle Realty", "Real Estate"],
    ["Ironvale Trucking", "Transportation"], ["Osprey Point Motel", "Hospitality"], ["Brightmop Janitorial Services", "Cleaning Services"],
    ["Kettlebrook CrossFit", "Fitness/Recreation"], ["Fairlatch Bookkeeping", "Accounting"], ["Goldfinch Montessori School", "Education"],
    ["Cedar Row Holdings LLC", null], ["Blue Moon Enterprises", null], ["J & M Services", null], ["Smithfield Group", null],
    ["The Kitchen Studio", null], ["Fork Lift Partners", null], ["Law Brothers Paving", "Construction"], ["Barber Trucking LLC", "Transportation"],
    ["Restaurant Equipment Depot", null], ["Dental Marketing Partners", null], ["Salon Suites Property Holdings", null],
    ["Auto Insurance Finders", "Insurance"], ["Baker Electric", "Construction"], ["Spa Pool Supply", null],
    ["Church Street Cafe", "Restaurant"], ["Hotel Street Barber Shop", "Salon/Spa"], ["Mason Family Dentistry", "Healthcare"],
    ["Grace Harbor Baptist Church", "Other"], ["Tavernier Consulting", null], ["Bar Harbor Law Office", "Legal"],
    ["Cook Heating and Air", "Construction"], ["Carpenter Accounting", "Accounting"], ["Gemstone Nails", "Salon/Spa"],
    ["Roofing Software Partners", null], ["Farmer Chiropractic", "Healthcare"], ["Restoration Hardware Repair", null],
  ]),
];
