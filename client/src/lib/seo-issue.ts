/** The server's finding, as something a person can act on. Unmatched text is shown under Technical details only. */
export function seoIssue(warning: string): string {
  const n = /\((\d+)[<>]/.exec(warning)?.[1];
  if (/^title too short/.test(warning)) return `Title is too short: ${n} characters, aim for 30 to 65.`;
  if (/^title too long/.test(warning)) return `Title is too long: ${n} characters, aim for 30 to 65.`;
  if (/^description too short/.test(warning)) return `Description is too short: ${n} characters, aim for 100 to 165.`;
  if (/^description too long/.test(warning)) return `Description is too long: ${n} characters, aim for 100 to 165.`;
  if (/^declared noindex/.test(warning)) return "This page should stay out of Google, but it does not say so.";
  if (/^HTTP 404/.test(warning)) return "The page was not found.";
  if (/^HTTP /.test(warning)) return "The page did not open.";
  const links = /^only (\d+) internal link/.exec(warning)?.[1];
  if (links) return `Links to ${links} other ${links === "1" ? "page" : "pages"} on the site; aim for 5 or more.`;
  if (/probe/.test(warning)) return "The page could not be checked.";
  return "Needs a look. See Technical details.";
}
