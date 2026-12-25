import { useEffect } from "react";

const PINNED = "truncationTitle";

/** The nearest element that shortens its own text, a few levels up from the pointer. */
function shortened(start: Element): HTMLElement | null {
  let node: Element | null = start;
  for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    const style = getComputedStyle(node);
    const clipped = style.textOverflow === "ellipsis" && style.overflowX !== "visible" && node.scrollWidth > node.clientWidth + 1;
    const clamped = /^\d+$/.test(style.webkitLineClamp) && node.scrollHeight > node.clientHeight + 1;
    if (clipped || clamped) return node;
  }
  return null;
}

/** Text cut short with "…" shows its full words when pointed at or focused, unless the page already gave it a title. */
export function useTruncationTitle() {
  useEffect(() => {
    const show = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const node = shortened(event.target);
      if (!node || (node.closest("[title]") && !node.dataset[PINNED])) return;
      const words = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!words || node.title === words) return;
      node.title = words;
      node.dataset[PINNED] = "true";
    };
    document.addEventListener("pointerover", show, { passive: true });
    document.addEventListener("focusin", show);
    return () => { document.removeEventListener("pointerover", show); document.removeEventListener("focusin", show); };
  }, []);
}
