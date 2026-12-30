import { useState } from "react";
import { Link } from "wouter";
import { SEO } from "@/components/SEO";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { ApplicationDocuments, proofFromLink } from "@/components/applications/ApplicationDocuments";

/** Opened from a secure link in an email. The link's secret is after `#`, which a browser never sends to any server. */
export default function ApplicationDocumentsPage() {
  const [proof] = useState(() => proofFromLink(window.location.hash.slice(1)));
  const [closed, setClosed] = useState(false);
  const usable = proof && !closed;
  return (
    <div className="public-application min-h-screen flex flex-col font-body overflow-x-hidden">
      <SEO title="Add Your Documents" description="Securely add documents to your Liberty Bancard merchant application." path="/application-documents" noindex />
      <Navbar />
      <main className="flex-grow public-main-offset bg-muted/30">
        <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
          <h1 className="mb-6 text-3xl font-display font-bold text-foreground" data-testid="text-documents-heading">
            {usable ? "Add your documents" : "This upload link does not work"}
          </h1>
          <Card>
            <CardContent className="p-6 sm:p-8">
              {usable
                ? <ApplicationDocuments proof={proof} onUnavailable={() => setClosed(true)} />
                : <p className="text-sm text-muted-foreground">
                    It may have expired, or part of it may be missing. Call <a href="tel:+17863759726" className="font-medium text-primary underline">786-375-9726</a> or <Link href="/contact" className="font-medium text-primary underline">contact us</Link> and we will send you a new one.
                  </p>}
            </CardContent>
          </Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
