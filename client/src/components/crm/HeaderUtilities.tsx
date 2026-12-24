import type { ReactNode } from "react";
import { Ellipsis } from "lucide-react";

/** Persistent tools must outlive the compact header disclosure. */
export function HeaderUtilities({compact, persistent, children}: {
  compact: boolean;
  persistent: ReactNode;
  children: ReactNode;
}) {
  const actions = <div className="liberty-utility-items">{children}</div>;
  return <>
    {compact ? (
      <details className="liberty-utilities">
        <summary aria-label="More actions" title="More actions"><Ellipsis size={20}/></summary>
        {actions}
      </details>
    ) : actions}
    {persistent}
  </>;
}
