import { Link } from "wouter";
import { ShieldOff, SearchX, ArrowLeft, Home, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-header";

function StaffStop({ icon: Icon, title, children, testId }: { icon: LucideIcon; title: string; children: string; testId: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center" data-testid={testId}>
      <Icon className="w-10 h-10 text-muted-foreground mb-4" aria-hidden="true" />
      <PageTitle className="text-xl font-semibold mb-2">{title}</PageTitle>
      <p className="text-sm text-muted-foreground max-w-sm mb-6">{children}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button asChild className="min-h-11 gap-2">
          <Link href="/dashboard"><Home className="w-4 h-4" aria-hidden="true" />Go to Home</Link>
        </Button>
        <Button variant="outline" className="min-h-11 gap-2" onClick={() => window.history.back()}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />Go back
        </Button>
      </div>
    </div>
  );
}

export default function Forbidden() {
  return <StaffStop icon={ShieldOff} title="You can’t open this page" testId="page-forbidden">Your account doesn’t have access to it. If you need it for your work, ask an admin.</StaffStop>;
}

/** A wrong address inside the CRM keeps the CRM's own menu and search instead of the public website's links. */
export function StaffNotFound() {
  return <StaffStop icon={SearchX} title="We couldn’t find that page" testId="page-staff-not-found">It may have moved or been renamed. Search the CRM, or pick a page from the menu.</StaffStop>;
}
