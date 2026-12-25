/**
 * A few older tables keep the staff member in a whole-number column, while staff ids are text. Writing a text id
 * there made every save fail, so an id that does not fit is left empty instead of losing the work.
 */
export function integerStaffId(user: unknown): number | null {
  const id = Number((user as { id?: unknown } | undefined)?.id);
  return Number.isSafeInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null;
}
