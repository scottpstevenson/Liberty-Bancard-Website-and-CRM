import { useEffect, useId, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { Bold, Italic, Link2, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { hasTags, isSimpleMessage, linkTarget, messageHtml, paragraphsFromText, type MergeField } from "@/lib/message-html";

const FIELD_CLASS = "mx-px rounded bg-blue-100 px-1 text-blue-900 dark:bg-blue-950 dark:text-blue-200";

function fieldChip(field: MergeField) {
  const chip = document.createElement("span");
  chip.dataset.field = field.token; chip.contentEditable = "false"; chip.className = FIELD_CLASS; chip.textContent = field.label;
  return chip;
}

/** Copies only the allowed elements of a saved message into the editor, with each known {{field}} shown by name. */
function fill(target: HTMLElement, value: string, fields: MergeField[]) {
  const source = new DOMParser().parseFromString(hasTags(value) ? value : value ? paragraphsFromText(value) : "", "text/html").body;
  const copy = (from: Node, to: Node) => {
    for (const child of Array.from(from.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        for (const part of (child.textContent ?? "").split(/(\{\{\w+\}\})/)) {
          const field = fields.find((item) => part === `{{${item.token}}}`);
          if (part) to.appendChild(field ? fieldChip(field) : document.createTextNode(part));
        }
      } else if (child instanceof HTMLElement) {
        const element = document.createElement(child.tagName);
        const href = child.tagName === "A" ? linkTarget(child.getAttribute("href") ?? "") : null;
        if (href) element.setAttribute("href", href);
        copy(child, element); to.appendChild(element);
      }
    }
  };
  target.replaceChildren();
  copy(source, target);
}

/**
 * Where staff write an email or a text message: ordinary text, a few buttons, and named fields that fill in for each person.
 * A designed email that this could damage opens as HTML instead, and says so.
 */
export function MessageEditor({ value, onChange, label, format, fields, placeholder, rows = 8, testId, id }: {
  value: string; onChange: (value: string) => void; label: string; format: "email" | "text"; fields: MergeField[]; placeholder?: string; rows?: number; testId?: string; id?: string;
}) {
  const box = useRef<HTMLDivElement>(null), area = useRef<HTMLTextAreaElement>(null), shown = useRef<string | null>(null), range = useRef<Range | null>(null);
  const ownId = useId(), fieldId = id ?? ownId;
  const [link, setLink] = useState<string | null>(null), [linkProblem, setLinkProblem] = useState(false);
  // Decided when a message opens, so typing never swaps the box someone is writing in.
  const [asHtml, setAsHtml] = useState(!isSimpleMessage(value));
  useEffect(() => { if (value !== shown.current && format === "email") setAsHtml(!isSimpleMessage(value)); }, [value, format]);
  const rich = format === "email" && !asHtml;
  useEffect(() => {
    if (!rich) { shown.current = value; return; }
    if (!box.current || (value === shown.current && box.current.childNodes.length)) return;
    fill(box.current, value, fields); shown.current = value;
  }, [value, rich]);

  const emit = () => { if (!box.current) return; const next = messageHtml(box.current); shown.current = next; onChange(next); };
  const keepPlace = () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && box.current?.contains(selection.anchorNode)) range.current = selection.getRangeAt(0).cloneRange();
  };
  const goBack = () => {
    box.current?.focus();
    const selection = window.getSelection();
    if (!selection || !box.current) return;
    if (range.current && box.current.contains(range.current.startContainer)) { selection.removeAllRanges(); selection.addRange(range.current); }
    else { selection.selectAllChildren(box.current); selection.collapseToEnd(); }
  };
  const command = (name: string, argument?: string) => { goBack(); document.execCommand("defaultParagraphSeparator", false, "p"); document.execCommand(name, false, argument); keepPlace(); emit(); };
  const insertField = (field: MergeField) => {
    if (!rich) {
      const at = area.current, text = `{{${field.token}}}`, start = at?.selectionStart ?? value.length, end = at?.selectionEnd ?? value.length;
      const next = value.slice(0, start) + text + value.slice(end);
      shown.current = next; onChange(next);
      requestAnimationFrame(() => { at?.focus(); at?.setSelectionRange(start + text.length, start + text.length); });
      return;
    }
    goBack();
    const selection = window.getSelection();
    if (!selection?.rangeCount) return;
    const place = selection.getRangeAt(0), chip = fieldChip(field);
    place.deleteContents(); place.insertNode(chip); place.setStartAfter(chip); place.collapse(true);
    selection.removeAllRanges(); selection.addRange(place); keepPlace(); emit();
  };
  const saveLink = () => {
    const target = linkTarget(link ?? "");
    if (!target) return setLinkProblem(true);
    goBack();
    if (window.getSelection()?.isCollapsed) {
      const anchor = document.createElement("a"), place = window.getSelection()!.getRangeAt(0);
      anchor.setAttribute("href", target); anchor.textContent = target.replace(/^(https?:\/\/|mailto:|tel:)/, "");
      place.insertNode(anchor); place.setStartAfter(anchor); place.collapse(true); keepPlace(); emit();
    } else command("createLink", target);
    setLink(null);
  };
  const paste = (event: ClipboardEvent) => { event.preventDefault(); document.execCommand("insertText", false, event.clipboardData.getData("text/plain")); };
  const tool = (name: string, icon: ReactNode, run: () => void) => <Button type="button" variant="ghost" size="icon" className="h-11 w-11 md:h-9 md:w-9" aria-label={name} title={name} onMouseDown={(event) => event.preventDefault()} onClick={run}>{icon}</Button>;

  return <div className="space-y-1.5">
    <div className="rounded-md border bg-background focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
      <div className="flex flex-wrap items-center gap-1 border-b p-1" role="group" aria-label={`Tools for ${label.toLowerCase()}`}>
        {rich && <>
          {tool("Bold", <Bold className="h-4 w-4" aria-hidden="true" />, () => command("bold"))}
          {tool("Italic", <Italic className="h-4 w-4" aria-hidden="true" />, () => command("italic"))}
          {tool("Bulleted list", <List className="h-4 w-4" aria-hidden="true" />, () => command("insertUnorderedList"))}
          {tool("Add a link", <Link2 className="h-4 w-4" aria-hidden="true" />, () => { keepPlace(); setLinkProblem(false); setLink(link === null ? "" : null); })}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
        </>}
        <span className="px-1 text-xs text-muted-foreground">Insert</span>
        {fields.map((field) => <Button key={field.token} type="button" variant="outline" size="sm" className="max-md:min-h-11" onMouseDown={(event) => event.preventDefault()} onClick={() => insertField(field)} data-testid={testId && `${testId}-field-${field.token}`}>{field.label}</Button>)}
      </div>
      {link !== null && <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Input autoFocus value={link} aria-label="Web address, email or phone link" placeholder="https://" aria-invalid={linkProblem || undefined} className="min-w-0 flex-1" onChange={(event) => { setLink(event.target.value); setLinkProblem(false); }}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); saveLink(); } if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setLink(null); } }} />
        <Button type="button" size="sm" className="max-md:min-h-11" onClick={saveLink}>Add link</Button>
        {linkProblem && <p role="alert" className="basis-full text-sm text-destructive">Type a full web address, such as https://libertybancard.com.</p>}
      </div>}
      {rich
        ? <div ref={box} id={fieldId} role="textbox" aria-multiline="true" aria-label={label} contentEditable suppressContentEditableWarning data-testid={testId} data-placeholder={placeholder}
            className="prose prose-sm max-w-none break-words px-3 py-2 text-sm leading-6 text-foreground outline-none empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)] dark:prose-invert [&_a]:text-blue-700 [&_a]:underline dark:[&_a]:text-blue-400 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
            style={{ minHeight: `${rows * 1.5}rem` }} onFocus={() => document.execCommand("defaultParagraphSeparator", false, "p")} onInput={() => { keepPlace(); emit(); }} onPaste={paste} onKeyUp={keepPlace} onMouseUp={keepPlace} onBlur={keepPlace} />
        : <Textarea ref={area} id={fieldId} aria-label={label} rows={rows} value={value} placeholder={placeholder} data-testid={testId} className={`resize-y border-0 shadow-none focus-visible:ring-0 ${format === "email" ? "font-mono text-xs" : ""}`}
            onChange={(event) => { shown.current = event.target.value; onChange(event.target.value); }} />}
    </div>
    {format === "email" && !rich && <p className="text-sm text-muted-foreground" data-testid={testId && `${testId}-html-note`}>This email has a designed layout, so it opens as HTML to keep the design. Change only the words between the tags.</p>}
  </div>;
}
