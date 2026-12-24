import { knownRequestType } from "@shared/task-text";

/**
 * A plain-text email split for reading. A web address becomes a link that shows the site it really goes to, because a
 * tracking address can run to several lines. The site comes from the parsed address, never from the sender's wording.
 */
export type MessagePart =
  | { kind: "text" | "strong"; text: string }
  | { kind: "link"; text: string; href: string; internal: boolean; full: string };

const CONTACT = /^https:\/\/libertybancard\.com\/dashboard\/contacts\/\d+$/;
const PARTS = /(<https:\/\/libertybancard\.com\/dashboard\/contacts\/\d+>|https?:\/\/[^\s<>"]+|\*[^*\n]+\*)/g;

export function messageParts(body: string): MessagePart[] {
  // Staff alerts sent before December 2026 put the form's internal code on the Company line when no company was given.
  const readable = body.replace(/^(Company|Form source): ([a-z]+(?:_[a-z]+)+)[ \t]*$/gm, (line, _label, code: string) => {
    const type = knownRequestType(code);
    return type ? `Request: ${type}` : line;
  });
  return readable.split(PARTS).flatMap((part, index): MessagePart[] => {
    if (!part) return [];
    if (index % 2 === 0) return [{ kind: "text", text: part }];
    if (part.startsWith("*")) return [{ kind: "strong", text: part.slice(1, -1) }];
    if (part.startsWith("<")) return [{ kind: "link", text: "View contact", href: new URL(part.slice(1, -1)).pathname, internal: true, full: part.slice(1, -1) }];
    const address = part.replace(/[.,;:!?)\]'*]+$/, ""), rest = part.slice(address.length);
    let url: URL;
    try { url = new URL(address); } catch { return [{ kind: "text", text: part }]; }
    const link: MessagePart = CONTACT.test(address)
      ? { kind: "link", text: "View contact", href: url.pathname, internal: true, full: address }
      : { kind: "link", text: url.hostname.replace(/^www\./, ""), href: url.href, internal: false, full: address };
    return rest ? [link, { kind: "text", text: rest }] : [link];
  });
}
