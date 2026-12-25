import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Globe } from "lucide-react";

export function SerperEnrichmentPanel() {
  return (
    <Card data-testid="card-serper-disabled">
      <CardContent className="p-6 text-center text-muted-foreground">
        <Globe className="w-8 h-8 mx-auto mb-2 opacity-50" />
        <div className="font-medium">Lookups are not started from here</div>
        <div className="text-xs mt-1">See what has been looked up, and what needs a decision, on the Enrichment page.</div>
        <Link href="/dashboard/canonical-enrichment" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-2">Open Enrichment</Link>
      </CardContent>
    </Card>
  );
}
