/**
 * Where a business is, for deciding whether a cold email sequence may take it.
 *
 * Sequences take a business in any known US state; no county is needed. A business inside the South Florida counties
 * keeps the exact county answer the shared resolver gives. Everything here is pure: no database, provider or network.
 */
import {
  resolveGeographyFromCandidates, type GeographyResolution, type LocationCandidateInput,
} from "./cro03/sfp-geography-resolver";
import { usStates } from "./sfp-national-scope";

export type OutreachLocation = GeographyResolution & {
  /** Two-letter US state, or null when no US state is known. A recipient without one is held. */
  stateCode: string | null;
};

const US_COUNTRY = new Set(["US", "USA", "UNITED STATES", "UNITED STATES OF AMERICA"]);
const codes: Record<string, string> = usStates;
const names = new Map(Object.entries(codes).filter(([name]) => name.length > 2)
  .map(([name, code]) => [code, name.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(" Of ", " of ")]));

/** The two-letter code of a stated US state ("TX", "Texas"); null for anything else. */
export function usStateCode(value: string | null | undefined): string | null {
  return codes[String(value ?? "").trim().toUpperCase()] ?? null;
}
export const usStateName = (code: string): string => names.get(code) ?? code;

/**
 * South Florida first, exactly as before. Otherwise the stated state of the primary location, then of the oldest saved
 * location, then of the business itself. Nothing is guessed: a city, ZIP or phone number alone does not name a state
 * here (the free lookup in business-state-lookup.ts turns a saved ZIP into a stated state).
 */
export function resolveOutreachLocation(candidates: LocationCandidateInput[], country: string | null | undefined): OutreachLocation {
  const resolution = resolveGeographyFromCandidates(candidates);
  if (resolution.eligible && resolution.countyFips) return { ...resolution, stateCode: "FL" };
  const abroad = String(country ?? "").trim() !== "" && !US_COUNTRY.has(String(country).trim().toUpperCase());
  const ordered = [...candidates].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)
    || (a.locationId ?? Number.MAX_SAFE_INTEGER) - (b.locationId ?? Number.MAX_SAFE_INTEGER));
  const stateCode = abroad ? null : ordered.map(c => usStateCode(c.state)).find(Boolean) ?? null;
  return { ...resolution, stateCode };
}

/** First three ZIP digits by state. Military, territory, IRS-only and unused prefixes are left out. */
const ZIP_PREFIXES: ReadonlyArray<readonly [from: number, to: number, state: string]> = [
  [5, 5, "NY"], [10, 27, "MA"], [28, 29, "RI"], [30, 38, "NH"], [39, 49, "ME"], [50, 54, "VT"], [55, 55, "MA"], [56, 59, "VT"],
  [60, 69, "CT"], [70, 89, "NJ"], [100, 149, "NY"], [150, 196, "PA"], [197, 199, "DE"], [200, 200, "DC"], [201, 201, "VA"],
  [202, 205, "DC"], [206, 212, "MD"], [214, 219, "MD"], [220, 246, "VA"], [247, 268, "WV"], [270, 289, "NC"], [290, 299, "SC"],
  [300, 319, "GA"], [320, 339, "FL"], [341, 342, "FL"], [344, 344, "FL"], [346, 347, "FL"], [349, 349, "FL"], [350, 352, "AL"], [354, 369, "AL"],
  [370, 385, "TN"], [386, 397, "MS"], [398, 399, "GA"], [400, 427, "KY"], [430, 459, "OH"], [460, 479, "IN"], [480, 499, "MI"],
  [500, 528, "IA"], [530, 549, "WI"], [550, 567, "MN"], [570, 577, "SD"], [580, 588, "ND"], [590, 599, "MT"], [600, 629, "IL"],
  [630, 658, "MO"], [660, 679, "KS"], [680, 693, "NE"], [700, 714, "LA"], [716, 729, "AR"], [730, 731, "OK"], [734, 749, "OK"],
  [750, 799, "TX"], [800, 816, "CO"], [820, 831, "WY"], [832, 838, "ID"], [840, 847, "UT"], [850, 865, "AZ"], [870, 884, "NM"],
  [885, 885, "TX"], [889, 898, "NV"], [900, 908, "CA"], [910, 928, "CA"], [930, 961, "CA"], [967, 968, "HI"], [970, 979, "OR"],
  [980, 986, "WA"], [988, 994, "WA"], [995, 999, "AK"],
];

export function stateFromZip(zip: string | null | undefined): string | null {
  const match = /^(\d{3})\d{2}(?:-\d{4})?$/.exec(String(zip ?? "").trim());
  if (!match) return null;
  const prefix = Number(match[1]);
  return ZIP_PREFIXES.find(([from, to]) => prefix >= from && prefix <= to)?.[2] ?? null;
}

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&#160;": " ", "&#xa0;": " ", "&#44;": ",", "&comma;": ",", "&amp;": "&" };
/** "ST 12345" or "State Name 12345". Two-letter codes must be capitals, so "in 46204" is not Indiana. */
const STATE_ZIP = new RegExp(`(?<![A-Za-z])(${[...names.keys()].join("|")}|${[...names.values()].map(n =>
  n.split(" ").map(w => `[${w[0].toUpperCase()}${w[0].toLowerCase()}]${w.slice(1)}`).join("\\s+")).sort((a, b) => b.length - a.length).join("|")})\\.?,?\\s+(\\d{5})(?!\\d)`, "g");
/** Sample addresses that website builders put on new sites. */
const PLACEHOLDER = /terry\s+(?:a\.?\s+)?fran[cç]|demo\s+st|your\s+(?:street|address|city)|\b12345\b/i;

/** US states of the addresses a page shows a visitor, counted only when the printed state and ZIP agree. */
export function statesPrintedOnPage(html: string): Set<string> {
  const text = html.slice(0, 3_000_000)
    .replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160|#xa0|#44|comma|amp);/gi, e => ENTITIES[e.toLowerCase()]).replace(/\s+/g, " ");
  const found = new Set<string>();
  for (const match of text.matchAll(STATE_ZIP)) {
    if (PLACEHOLDER.test(text.slice(Math.max(0, match.index - 80), match.index + match[0].length))) continue;
    const state = usStateCode(match[1].replace(/\s+/g, " "));
    if (state && stateFromZip(match[2]) === state) found.add(state);
  }
  return found;
}
