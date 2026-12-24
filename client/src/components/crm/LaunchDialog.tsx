import { useEffect, useRef, type ReactNode } from "react";

/** Opens a dialog that ships with its own button, when the request came from a row menu. The button itself stays hidden, so
 *  the dialog is never mounted inside another dialog. Give it a new `key` for each request. */
export function LaunchDialog({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => host.current?.querySelector("button")?.click(), 0);
    return () => clearTimeout(timer);
  }, []);
  return <div ref={host} hidden>{children}</div>;
}
