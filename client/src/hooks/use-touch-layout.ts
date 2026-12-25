import { useEffect } from "react";

/** Below this width the CRM shows the bottom dock or the side rail, and wide tables do not fit. */
export const TOUCH_LAYOUT_QUERY = "(max-width: 1023px)";

const RAILS = "[role=tablist]:not([aria-orientation=vertical]),.liberty-tabs,.liberty-subtabs,nav.overflow-x-auto,[data-tab-rail]";
const SELECTED = "[role=tab][data-state=active],[role=tab][aria-selected=true],[aria-current=page],[aria-current=true],[aria-pressed=true]";
/** Lists that already draw their own phone layout. */
const OWN_LAYOUT = ".crm-staff-table,.crm-table-scroll,.liberty-overview,[data-testid=tasks-table],[data-testid=pipeline-list-view],[data-keep-table],.crm-prose-editor,.prose";

/** Say which edges still hide something, so the stylesheet can fade them. */
function markRail(rail: HTMLElement) {
  const room = rail.scrollWidth - rail.clientWidth;
  rail.toggleAttribute("data-more-before", room > 4 && rail.scrollLeft > 4);
  rail.toggleAttribute("data-more-after", room > 4 && rail.scrollLeft < room - 4);
}

/** Bring the open tab into the middle of its row. Only the row moves, never the page. */
function centreSelected(rail: HTMLElement, seen: WeakMap<HTMLElement, Element>) {
  const selected = rail.querySelector<HTMLElement>(SELECTED);
  if (selected && seen.get(rail) !== selected && rail.clientWidth > 0) {
    seen.set(rail, selected);
    const row = rail.getBoundingClientRect(), item = selected.getBoundingClientRect();
    if (item.left < row.left + 24 || item.right > row.right - 24)
      rail.scrollLeft += item.left - row.left - (row.width - item.width) / 2;
  }
  markRail(rail);
}

const words = (node: Element | null) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();

/**
 * A table that is wider than its container becomes one labelled block per row: the first column is the title and every
 * other column keeps its heading beside it. The same cells and controls stay in place, so nothing has to be scrolled
 * sideways and no column is lost. A table that fits is left alone.
 */
export function labelTable(table: HTMLTableElement) {
  if (table.closest(OWN_LAYOUT)) return;
  const heads = Array.from(table.tHead?.rows[(table.tHead?.rows.length ?? 1) - 1]?.cells ?? []);
  if (heads.length < 2) return;
  if (!table.hasAttribute("data-phone-rows")) {
    const box = table.parentElement;
    if (!box || box.clientWidth === 0) return;
    // A container that grew with its table fits it exactly, and the page still cuts both off. Measure against the page too.
    const frame = table.closest<HTMLElement>("[role=dialog],#liberty-main")?.getBoundingClientRect();
    const spills = !!frame && frame.width > 0 && table.getBoundingClientRect().right > frame.right + 2;
    if (!spills && table.scrollWidth <= box.clientWidth + 2 && table.getBoundingClientRect().width <= box.clientWidth + 2) return;
    table.setAttribute("data-phone-rows", "");
    table.setAttribute("role", "table");
    // A table that touches its card's border needs its own side padding.
    const card = table.closest<HTMLElement>(".shadcn-card,.border");
    if (!card || table.getBoundingClientRect().left - card.getBoundingClientRect().left < 8) table.setAttribute("data-flush", "");
  }
  const labels = heads.map(words);
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      if (!row.hasAttribute("role")) row.setAttribute("role", "row");
      let titled = false;
      Array.from(row.cells).forEach((cell, index) => {
        if (!cell.hasAttribute("role")) cell.setAttribute("role", "cell");
        const label = labels[index] ?? "", text = words(cell);
        const controls = cell.querySelectorAll("button,a,input,select,textarea,[role=checkbox],[role=switch]").length;
        const kind = cell.colSpan > 1 || row.cells.length === 1 ? "note"
          : !text && !controls && !cell.querySelector("svg,img") ? "empty"
          : !text && cell.querySelector("input[type=checkbox],[role=checkbox]") ? "select"
          : !titled && (text || cell.querySelector("input,select")) ? "title"
          : /^(actions?|)$/i.test(label) && controls ? "actions"
          : text.length > 26 || cell.querySelector("input,select,textarea") ? "wide" : "fact";
        if (kind === "title") titled = true;
        if (cell.getAttribute("data-cell") !== kind) cell.setAttribute("data-cell", kind);
        if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
      });
    }
  }
}

function clearTable(table: Element) {
  table.removeAttribute("data-phone-rows");
  table.removeAttribute("data-flush");
  table.querySelectorAll("[data-cell]").forEach((cell) => cell.removeAttribute("data-cell"));
}

/** Tab rows and tables behave the same on every CRM page at phone and tablet width. */
export function useTouchLayout(enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof window.matchMedia !== "function" || typeof MutationObserver === "undefined") return;
    const media = window.matchMedia(TOUCH_LAYOUT_QUERY);
    const seen = new WeakMap<HTMLElement, Element>();
    let observer: MutationObserver | null = null;
    let frame = 0;
    // A late font or a narrower container can make a table stop fitting without any change to the page's markup.
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => applySoon());
    let measured = new WeakSet<Element>();
    const watchSize = (table: HTMLTableElement) => {
      for (const element of [table, table.parentElement]) if (element && !measured.has(element)) { measured.add(element); sizes?.observe(element); }
    };
    const apply = () => {
      document.querySelectorAll<HTMLElement>(RAILS).forEach((rail) => centreSelected(rail, seen));
      document.querySelectorAll<HTMLTableElement>("#liberty-main table,[role=dialog] table").forEach((table) => { labelTable(table); watchSize(table); });
    };
    // Many small changes in one update are measured once, before the next paint.
    const applySoon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; apply(); }); };
    const onScroll = (event: Event) => { if (event.target instanceof HTMLElement && event.target.matches(RAILS)) markRail(event.target); };
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      document.querySelectorAll("table[data-phone-rows]").forEach(clearTable);
      apply();
    };
    const start = () => {
      if (observer) return;
      observer = new MutationObserver(applySoon);
      observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-state", "aria-selected", "aria-current", "aria-pressed"] });
      document.addEventListener("scroll", onScroll, { capture: true, passive: true });
      window.addEventListener("resize", onResize);
      apply();
    };
    const stop = () => {
      observer?.disconnect(); observer = null;
      sizes?.disconnect(); measured = new WeakSet();
      cancelAnimationFrame(frame); frame = 0;
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onResize);
      document.querySelectorAll("table[data-phone-rows]").forEach(clearTable);
      document.querySelectorAll("[data-more-before],[data-more-after]").forEach((rail) => { rail.removeAttribute("data-more-before"); rail.removeAttribute("data-more-after"); });
    };
    const sync = () => (media.matches ? start() : stop());
    sync();
    media.addEventListener("change", sync);
    return () => { media.removeEventListener("change", sync); stop(); };
  }, [enabled]);
}
