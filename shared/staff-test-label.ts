/**
 * Staff test labels. A submission that carries an explicit staff-test label in its own text (for example
 * "LIBERTY INTERNAL QA — DO NOT APPROVE") is a test record: it keeps its review history and work items, but stays
 * out of production application lists and follow-up queues.
 *
 * Deliberately narrow: only explicit label phrases match, never a person's name, a mailbox domain or a plain
 * "test" word, so a real business can never be hidden by accident. The same pattern strings drive TypeScript and
 * PostgreSQL (`~*`) so both sides always agree.
 */

/** Explicit label phrases (case-insensitive). Valid as both a JavaScript RegExp source and a PostgreSQL ARE. */
export const STAFF_TEST_LABEL_PATTERN =
  "(do[ -]not[ -](board|approve|contact|call|email|send|fund)|qa[ -]?test|internal qa|synthetic (qa|test)|staff[- ]only test|test (merchant|application|submission)|liberty[ -]+([a-z0-9]+[ -]+){0,2}qa([^a-z]|$))";

/** The company's own mailbox domain. Someone writing from it is staff, never a prospect or a customer. */
export const COMPANY_MAILBOX_DOMAIN = "libertybancard.com";

/**
 * Plain test wording. Far too broad on its own (a real "Test Kitchen" exists), so it only ever counts on a form that was
 * sent from the company's own mailbox. A merchant that staff enter with their own email carries none of these words.
 */
export const STAFF_MAILBOX_TEST_PATTERN = "(^|[^a-z])(test|tests|testing|qa|demo|fake|liberty)([^a-z]|$)";

/** `tasks.source` value for work items created for a staff-test submission; production queues exclude it. */
export const STAFF_TEST_TASK_SOURCE = "staff_test";

const label = new RegExp(STAFF_TEST_LABEL_PATTERN, "i");

/** True when any free-text part carries a staff-test label. */
export function isStaffTestSubmission(input: { texts?: ReadonlyArray<string | null | undefined> }): boolean {
  return (input.texts ?? []).some((value) => typeof value === "string" && label.test(value));
}

/** SQL boolean expression over an already-selected text expression (constants only; never interpolates user input). */
export function staffTestSql(textExpr: string): string {
  return `((${textExpr}) ~* '${STAFF_TEST_LABEL_PATTERN}')`;
}
