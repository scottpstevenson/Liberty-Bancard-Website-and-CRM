/**
 * Between the saved email (simple HTML with {{fields}}) and the text editor. Nothing here writes HTML into the page:
 * the editor builds its own elements from these pieces, so a saved message can never run anything while it is edited.
 */
export type MergeField = { token: string; label: string };

/** Fields a sequence step can fill in, named the way a person would say them. */
export const SEQUENCE_FIELDS: MergeField[] = [
  { token: "firstName", label: "First name" },
  { token: "companyName", label: "Business name" },
  { token: "agentName", label: "Rep name" },
  { token: "calendarLink", label: "Booking link" },
];
/** Workflow and template messages have no rep name to fill in. */
export const TEMPLATE_FIELDS: MergeField[] = SEQUENCE_FIELDS.filter((field) => field.token !== "agentName");

const TAG = /<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi;
const SIMPLE = new Set(["p", "br", "strong", "b", "em", "i", "a", "ul", "ol", "li"]);

/** A link the editor would drop on saving, such as sms: or a [PLACEHOLDER], keeps the message in the HTML view. */
const keepsLink = (attributes: string) => {
  const href = /^href\s*=\s*(?:"([^"]*)"|'([^']*)')$/i.exec(attributes);
  if (!href) return false;
  const address = (href[1] ?? href[2]).replace(/&amp;/g, "&");
  return linkTarget(address) === address;
};

/** True when the text editor can show and save this message without losing anything. A designed layout cannot be. */
export function isSimpleMessage(html: string): boolean {
  if (/<!|<\?/.test(html)) return false;
  let rest = html;
  for (const [tag, name, attributes] of html.matchAll(TAG)) {
    if (!SIMPLE.has(name.toLowerCase())) return false;
    const attrs = attributes.replace(/\/\s*$/, "").trim();
    if (attrs && !(name.toLowerCase() === "a" && keepsLink(attrs))) return false;
    rest = rest.replace(tag, "");
  }
  return !/<[a-z/]/i.test(rest);
}

export const hasTags = (text: string) => /<[a-z][^>]*>/i.test(text);

const escapeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, " ");
const escapeAttribute = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** A message typed without any HTML, as the paragraphs it was meant to have. */
export function paragraphsFromText(text: string): string {
  return text.split(/\n{2,}/).map((block) => `<p>${escapeText(block).replace(/\n/g, "<br>")}</p>`).join("");
}

/** Where a link may go: a web page, an email address, a phone number, or a field that fills in a link. */
export function linkTarget(typed: string): string | null {
  const text = typed.trim();
  if (/^\{\{\w+\}\}$/.test(text) || /^(https?:\/\/[^\s/]|mailto:\S|tel:\S)\S*$/i.test(text)) return text;
  if (/^[^\s@/:]+@[^\s@]+\.[^\s@]+$/.test(text)) return `mailto:${text}`;
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : null;
}

/** The parts of a DOM node this needs, so it can be checked without a browser. */
export type EditorNode = { nodeType: number; nodeName: string; textContent: string | null; childNodes: ArrayLike<EditorNode>; getAttribute?: (name: string) => string | null };

const BLOCKS: Record<string, string> = { P: "p", DIV: "p", UL: "ul", OL: "ol", LI: "li" };
const INLINE: Record<string, string> = { B: "strong", STRONG: "strong", I: "em", EM: "em" };

/** What gets saved: only paragraphs, lists, bold, italic, links and {{fields}}, whatever the browser put in the box. */
export function messageHtml(root: EditorNode): string {
  const children = (node: EditorNode): string => Array.from(node.childNodes).map(write).join("");
  const write = (node: EditorNode): string => {
    if (node.nodeType === 3) return escapeText(node.textContent ?? "");
    if (node.nodeType !== 1) return "";
    const field = node.getAttribute?.("data-field");
    if (field) return `{{${field}}}`;
    if (node.nodeName === "BR") return "<br>";
    if (node.nodeName === "A") {
      const href = linkTarget(node.getAttribute?.("href") ?? "");
      return href ? `<a href="${escapeAttribute(href)}">${children(node)}</a>` : children(node);
    }
    const inline = INLINE[node.nodeName];
    if (inline) { const inside = children(node); return inside ? `<${inline}>${inside}</${inline}>` : ""; }
    const block = BLOCKS[node.nodeName];
    if (block === "p") return blocks(node);
    return block ? `<${block}>${children(node)}</${block}>` : children(node);
  };
  // Loose text beside a paragraph becomes a paragraph of its own, and a paragraph never holds another.
  const blocks = (node: EditorNode): string => {
    let out = "", loose = "";
    const flush = () => { if (loose) out += `<p>${loose}</p>`; loose = ""; };
    for (const child of Array.from(node.childNodes)) {
      const name = child.nodeType === 1 && !child.getAttribute?.("data-field") ? child.nodeName : "";
      if (name === "UL" || name === "OL" || BLOCKS[name] === "p") { flush(); out += write(child); } else loose += write(child);
    }
    flush();
    return out;
  };
  const html = blocks(root);
  return html.replace(/<p>(?:<br>|\s)*<\/p>/g, "") ? html : "";
}
