/** A pause can carry a reason a person typed, or a marker the server wrote for itself. Only the first is worth showing. */
export function writtenPauseReason(reason: string | null | undefined): string | null {
  const text = reason?.trim();
  return !text || /fail-closed|^no control row/i.test(text) ? null : text;
}
