import { useLayoutEffect, type ReactNode, type RefObject } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useIsMobile } from "@/hooks/use-mobile";

// Safari changes its visual viewport when the keyboard opens, even if dvh
// and the layout viewport stay the same. Portals need the same coordinates.
export function useWorkspaceViewport(enabled: boolean) {
  useLayoutEffect(() => {
    if (!enabled) return;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    let frame = 0;
    const sync = () => {
      if (viewport && viewport.scale !== 1) return;
      const height = viewport?.height ?? innerHeight;
      root.style.setProperty("--workspace-height", height + "px");
      root.style.setProperty("--workspace-top", (viewport?.offsetTop ?? 0) + "px");
      root.toggleAttribute("data-workspace-keyboard", innerHeight - height > 100);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    };
    sync();
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      root.style.removeProperty("--workspace-height");
      root.style.removeProperty("--workspace-top");
      root.removeAttribute("data-workspace-keyboard");
    };
  }, [enabled]);
}

export function MobilePanel({title, close, children, trigger}: {
  title: string; close: () => void; children: ReactNode; trigger: RefObject<HTMLButtonElement>;
}) {
  const mobile = useIsMobile(1024);
  if (!mobile) return <>{children}</>;
  return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[90] bg-black/40" />
      <Dialog.Content className="crm-theme crm-portal liberty-mobile-panel"
        aria-describedby={undefined}
        onCloseAutoFocus={event => {
          if (trigger.current?.isConnected) {
            event.preventDefault();
            trigger.current.focus({preventScroll: true});
          }
        }}
        onOpenAutoFocus={event => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus({preventScroll:true});
        }}>
        <Dialog.Title className="sr-only">{title}</Dialog.Title>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
