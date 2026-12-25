import { PageTitle } from "@/components/ui/page-header";
import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Copy, Check, ExternalLink, Sun, Moon, RefreshCw } from "lucide-react";

function IframePreview({ refCode, theme }: { refCode: string; theme: "light" | "dark" }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [key, setKey] = useState(0);

  useEffect(() => {
    setKey(k => k + 1);
  }, [refCode, theme]);

  const previewUrl = `/widget/preview?ref=${encodeURIComponent(refCode)}&theme=${theme}`;

  return (
    <div className="relative">
      <iframe
        key={key}
        ref={iframeRef}
        src={previewUrl}
        title="Widget preview"
        data-testid="iframe-widget-preview"
        className="w-full border-0 rounded-lg"
        style={{ height: 420 }}
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
      />
      <Button variant="ghost" className="mt-1 min-h-11 gap-2" onClick={() => setKey(k => k + 1)} data-testid="button-refresh-preview">
        <RefreshCw className="h-4 w-4" /> Refresh preview
      </Button>
    </div>
  );
}

export default function WidgetGenerator() {
  const { toast } = useToast();
  const [refCode, setRefCode] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [copied, setCopied] = useState(false);

  const domain = typeof window !== "undefined" ? window.location.origin : "https://libertybancard.com";

  const embedSnippet = `<div id="lb-widget"></div>
<script src="${domain}/widget/savings-calculator.js"${refCode ? ` data-ref="${refCode}"` : ""} data-theme="${theme}"><\/script>`;

  const copySnippet = () => {
    navigator.clipboard.writeText(embedSnippet).then(() => {
      setCopied(true);
      toast({ title: "Code copied", description: "The partner pastes it into their website." });
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => toast({ title: "Code not copied", description: "Select the code and copy it by hand.", variant: "destructive" }));
  };

  return (
    <div className="space-y-4">
      <div>
        <PageTitle className="text-2xl font-bold text-foreground">Widget generator</PageTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          Make a small savings box for a partner's website. Visitors who use it are sent to Liberty to upload a statement, and the partner gets the credit.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-4">
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">1. Choose the partner and look</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ref-code">Partner referral code</Label>
                <Input
                  id="ref-code"
                  maxLength={60}
                  autoComplete="off"
                  aria-describedby="ref-code-help"
                  value={refCode}
                  onChange={e => setRefCode(e.target.value.toUpperCase().replace(/\s+/g, "_").replace(/[^A-Z0-9_-]/g, ""))}
                  data-testid="input-ref-code"
                />
                <p id="ref-code-help" className="text-sm text-muted-foreground">
                  Find it on the Referral program page. Without a code, no partner gets credit for the visitor.
                </p>
              </div>

              <div className="space-y-2">
                <Label id="widget-look">Background</Label>
                <div className="flex gap-3" role="group" aria-labelledby="widget-look">
                  <button
                    type="button"
                    aria-pressed={theme === "light"}
                    onClick={() => setTheme("light")}
                    data-testid="button-theme-light"
                    className={`flex items-center gap-2 min-h-11 px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${
                      theme === "light"
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/50"
                    }`}
                  >
                    <Sun className="w-4 h-4" /> Light
                  </button>
                  <button
                    type="button"
                    aria-pressed={theme === "dark"}
                    onClick={() => setTheme("dark")}
                    data-testid="button-theme-dark"
                    className={`flex items-center gap-2 min-h-11 px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${
                      theme === "dark"
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/50"
                    }`}
                  >
                    <Moon className="w-4 h-4" /> Dark
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">2. Copy the code</CardTitle>
              <p className="text-sm text-muted-foreground">Send it to the partner to paste into their website.</p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <pre
                  data-testid="code-embed-snippet"
                  className="bg-muted rounded-lg p-4 text-xs font-mono text-foreground overflow-x-auto whitespace-pre-wrap break-all leading-relaxed"
                >
                  {embedSnippet}
                </pre>
              </div>
              <Button
                onClick={copySnippet}
                className="min-h-11 w-full gap-2"
                data-testid="button-copy-snippet"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copy code
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          <details className="rounded-lg border bg-card px-4 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">Technical details</summary>
            <ul className="list-disc space-y-1 pb-4 pl-5 text-muted-foreground">
              <li>One script tag, with nothing else to install.</li>
              <li>The button opens <code className="break-all">/upload-statement</code> with the partner's code.</li>
              <li>Fits any width from 300 to 600 pixels.</li>
            </ul>
          </details>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Preview</CardTitle>
              <p className="text-sm text-muted-foreground">What visitors to the partner's website see.</p>
            </CardHeader>
            <CardContent className="p-3">
              <IframePreview refCode={refCode} theme={theme} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Instructions for the partner</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-sm text-muted-foreground">
                A page the partner can follow step by step.
              </p>
              <Button asChild variant="outline" className="min-h-11 w-full gap-2">
                <a href="/partners/embed-widget" target="_blank" rel="noopener noreferrer" data-testid="button-view-instructions">
                  <ExternalLink className="w-4 h-4" /> Open the instructions
                </a>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
