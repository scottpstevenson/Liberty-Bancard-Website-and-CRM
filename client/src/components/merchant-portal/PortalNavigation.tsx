import type { MouseEvent } from "react";
import { ChevronRight, LogOut } from "lucide-react";
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/use-auth";
import { MAIN_SECTIONS, MORE_ITEM, portalHref, useOtherSections, usePortalSection, type PortalItem, type PortalSection } from "./portal-nav";

/** A real link, so it can open in a new tab. A plain click changes the section without loading the page again. */
function useSectionLink() {
  const [section, setSection] = usePortalSection();
  const link = (key: PortalSection, after?: () => void) => ({
    href: portalHref(key),
    onClick: (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault(); setSection(key); after?.();
    },
  });
  return { section, link };
}

/** Computer: every section, in the sidebar. */
export function PortalSidebar() {
  const { section, link } = useSectionLink();
  const { setOpenMobile } = useSidebar();
  const others = useOtherSections();
  const menu = (items: PortalItem[]) => (
    <SidebarGroupContent><SidebarMenu>
      {items.map((item) => (
        <SidebarMenuItem key={item.key}>
          <SidebarMenuButton asChild isActive={section === item.key} className="min-h-10">
            <a {...link(item.key, () => setOpenMobile(false))} aria-current={section === item.key ? "page" : undefined} data-testid={`portal-link-${item.key}`}>
              <item.icon className="h-4 w-4" aria-hidden="true" /><span>{item.label}</span>
            </a>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu></SidebarGroupContent>
  );
  return (
    <nav aria-label="Merchant portal" data-testid="portal-sidebar">
      <SidebarGroup>{menu(MAIN_SECTIONS)}</SidebarGroup>
      <SidebarGroup><SidebarGroupLabel>Your account</SidebarGroupLabel>{menu(others)}</SidebarGroup>
    </nav>
  );
}

/** Phone: the bar at the bottom of the screen. */
export function PortalDock() {
  const { section, link } = useSectionLink();
  const inMore = !MAIN_SECTIONS.some((item) => item.key === section);
  return (
    <nav className="liberty-dock" data-portal aria-label="Merchant portal" data-testid="portal-dock">
      {[...MAIN_SECTIONS, MORE_ITEM].map((item) => {
        const open = item.key === "more" ? inMore : section === item.key;
        return (
          <a key={item.key} {...link(item.key)} aria-current={open ? "page" : undefined} data-testid={`portal-dock-${item.key}`}>
            <item.icon size={20} aria-hidden="true" />{item.label}
          </a>
        );
      })}
    </nav>
  );
}

/** Phone: what More opens. */
export function MoreSection() {
  const { link } = useSectionLink();
  const { logout } = useAuth();
  const row = "flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-muted/40";
  return (
    <div className="space-y-4">
      <ul className="divide-y overflow-hidden rounded-lg border bg-card" data-testid="portal-more-list">
        {useOtherSections().map((item) => (
          <li key={item.key}><a {...link(item.key)} className={row} data-testid={`portal-more-${item.key}`}>
            <item.icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block font-medium">{item.label}</span><span className="block text-muted-foreground">{item.about}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </a></li>
        ))}
      </ul>
      <div className="overflow-hidden rounded-lg border bg-card">
        <button type="button" className={row} onClick={() => logout()} data-testid="portal-more-sign-out">
          <LogOut className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="font-medium">Sign out</span>
        </button>
      </div>
    </div>
  );
}
