/**
 * Call this while a dialog is being asked for. It gives back the handler that returns focus when the dialog closes:
 * to the button or row menu it came from, or to the page title when that row has gone.
 */
export function rememberOpener(): (event: Event) => void {
  const active = document.activeElement as HTMLElement | null;
  // A menu item disappears with its menu, so its menu button is remembered instead.
  const menu = active?.closest("[role=menu]");
  const opener = menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : active;
  return (event) => {
    event.preventDefault();
    let tries = 0;
    const settle = () => {
      const active = document.activeElement;
      if (opener?.isConnected && opener !== document.body) {
        if (tries === 0) opener.focus();
      } else if (!active || active === document.body) {
        const title = document.querySelector<HTMLElement>("main h1, h1");
        title?.setAttribute("tabindex", "-1");
        title?.focus();
      }
      // The list reads again after the change, so the button may disappear a moment later. Someone who has moved on is left alone.
      const held = document.activeElement;
      if (++tries < 20 && (held === opener || !held || held === document.body)) window.setTimeout(settle, 150);
    };
    window.setTimeout(settle, 0);
  };
}
