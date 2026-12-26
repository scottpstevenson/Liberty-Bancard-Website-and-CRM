import { sql, type SQL } from "drizzle-orm";

/** Every word of the search must appear somewhere in the text, in any order and any letter case. */
export function matchesWords(q: string, text: SQL): SQL {
  const words = [...new Set(q.trim().split(/\s+/).filter(Boolean))].slice(0, 8);
  return words.length ? sql`(${sql.join(words.map((word) => sql`strpos(lower(${text}),lower(${word}::text))>0`), sql` AND `)})` : sql`TRUE`;
}

/** Letters of one word with one mistake allowed: a wrong, missing, extra or swapped letter. */
function oneMistake(word: string): string {
  const letters = Array.from(word), cut = (from: number, to?: number) => letters.slice(from, to).join(""), forms = new Set([word]);
  letters.forEach((letter, i) => {
    forms.add(`${cut(0, i)}\\w${cut(i + 1)}`);
    forms.add(`${cut(0, i)}\\w${cut(i)}`);
    forms.add(`${cut(0, i)}${cut(i + 1)}\\M`);
    if (letters[i + 1]) forms.add(`${cut(0, i)}${letters[i + 1]}${letter}${cut(i + 2)}`);
  });
  // A short word must match to its end, or "dana" would find every Daniel.
  return `\\m(?:${[...forms].join("|")})${letters.length < 6 ? "\\M" : ""}`;
}
/** The pattern for each word of a misspelled name, or null when the search is not made of names. */
export function closeSpellings(q: string): string[] | null {
  const words = [...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 4);
  return words.length && words.every((word) => /^\p{L}{2,30}$/u.test(word)) && words.some((word) => word.length >= 4)
    ? words.map((word) => word.length >= 4 ? oneMistake(word) : `\\m${word}`) : null;
}
export const matchesClosely = (patterns: string[], text: SQL): SQL => sql`(${sql.join(patterns.map((pattern) => sql`lower(${text}) ~ ${pattern}::text`), sql` AND `)})`;

/** The digits of a phone-shaped search, without a leading US 1. Null when the search is not a phone number. */
export function phoneDigits(q: string): string | null {
  if (!/^[\d\s()+.\-/]+$/.test(q)) return null;
  const digits = q.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length >= 7 ? digits : null;
}

/** Compares digits only, so any stored or typed punctuation matches. */
export function matchesPhone(q: string, phone: SQL): SQL | undefined {
  const digits = phoneDigits(q);
  return digits ? sql`strpos(regexp_replace(coalesce(${phone},''),'[^0-9]','','g'),${digits}::text)>0` : undefined;
}

/** 0 = the search is exactly this record, 1 = its name starts with the search, 2 = it is found somewhere inside. */
export function matchRank(q: string, exact: SQL[], name: SQL, phone?: SQL): SQL<number> {
  const value = q.trim().toLowerCase(), digits = phone ? phoneDigits(q) : null;
  const same = exact.map((field) => sql`lower(trim((${field})::text))=${value}`);
  if (phone && digits) same.push(sql`regexp_replace(regexp_replace(coalesce(${phone},''),'[^0-9]','','g'),'^1(?=[0-9]{10}$)','')=${digits}`);
  return sql<number>`CASE WHEN ${sql.join(same, sql` OR `)} THEN 0 WHEN strpos(lower(${name}),${value}::text)=1 THEN 1 ELSE 2 END`;
}

/** Owner columns hold an email in whatever case it was typed. */
export const sameOwner = (column: SQL, owner: string): SQL => sql`lower(trim(${column}))=lower(trim(${owner}::text))`;

/** A manager can filter by an owner's email or by part of their name. */
export const ownerFilter = (column: SQL, owner: string): SQL => sql`(${sameOwner(column, owner)} OR EXISTS(SELECT 1 FROM users owner_user
  WHERE lower(trim(owner_user.email))=lower(trim(${column})) AND strpos(lower(concat_ws(' ',owner_user.first_name,owner_user.last_name)),lower(trim(${owner}::text)))>0))`;
