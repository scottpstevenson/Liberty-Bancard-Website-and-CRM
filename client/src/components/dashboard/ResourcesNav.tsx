import {useLocation} from "wouter";
import {libertyNavigation} from "@/lib/liberty-navigation";
import { CrmAreaNav } from "@/components/crm/CrmPresentation";
import { useAuth } from "@/hooks/use-auth";
import { resourcesDestinations } from "@/lib/crm-destination-state";

/**
 * Compact role-aware Resources navigation. Entries a role cannot open stay visible but disabled with
 * the reason (no hidden-then-404 surprise); each target keeps its own route guard.
 */
export function ResourcesNav({ current }: { current: string }) {
  const { user } = useAuth();
  const [path]=useLocation();
  const employee=["admin","manager","agent"].includes(user?.role??"")&&path.startsWith("/dashboard")&&!path.startsWith("/dashboard/mobile");
  if(!user)return null;
  const canonical=new Set(libertyNavigation(user?.role??"").find(area=>area.name==="Resources")?.items.map(item=>item.href));
  const manager = user?.role === "admin" || user?.role === "manager";
  const destinations=resourcesDestinations.filter(d=>!employee||!canonical.has(d.href)&&(!d.managerOnly||manager));
  if(!destinations.length)return null;
  return (
    <CrmAreaNav
      label={employee?"Related resources":"Resources views"}
      current={current}
      entries={destinations.map(d => ({
        label: d.href === "/assets" ? "Collateral (public library)" : d.label, href: d.href, allowed: !d.managerOnly || manager,
        reason: d.managerOnly && !manager ? "Available to managers and administrators." : undefined,
      }))}
    />
  );
}
