import { useState, useEffect } from "react";
import { useParams } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle, AlertCircle, Upload, Loader2 } from "lucide-react";
import { PublicThemeShell } from "@/components/PublicThemeShell";

interface TokenInfo {
  companyName?: string;
  merchantId?: number;
  valid: boolean;
}

/** A customer page with a fixed light design, so it stays light when the phone or computer uses dark mode. */
export default function MerchantStatementUpload() {
  return <PublicThemeShell><StatementUploadForm /></PublicThemeShell>;
}

const MAX_BYTES = 10 * 1024 * 1024;

function StatementUploadForm() {
  const { token } = useParams<{ token: string }>();
  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenLoading, setTokenLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Idempotency key: generated once per logical submission, reused on retry, rotated on success.
  const [idempotencyKey] = useState<string>(() => crypto.randomUUID());

  useEffect(() => {
    if (!token) return;
    fetch(`/api/statement-upload/${token}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setTokenError(data.message || "This upload link has expired or was copied incompletely.");
          return;
        }
        const data = await res.json();
        setTokenInfo(data);
      })
      .catch(() => setTokenError("This page could not load. Check your connection and refresh the page."))
      .finally(() => setTokenLoading(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || submitting) return;
    if (file.size > MAX_BYTES) { setSubmitError("This file is larger than 10 MB. Choose a smaller file."); return; }

    setSubmitting(true);
    setSubmitError(null);

    const formData = new FormData();
    formData.append("statementFile", file);

    try {
      const res = await fetch(`/api/statement-upload/${token}`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: formData,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setSubmitError(data.message || "The statement was not uploaded. Try again.");
        // Keep same key so retry is deduplicated
        return;
      }
      setSuccess(true);
      // Key is single-use per mount; success state prevents re-submission
    } catch {
      setSubmitError("The statement was not uploaded. Check your connection and try again.");
      // Keep same key so retry is deduplicated
    } finally {
      setSubmitting(false);
    }
  }

  if (tokenLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/40">
        <Loader2 className="h-8 w-8 animate-spin text-primary" data-testid="loader-token-validate" />
      </div>
    );
  }

  if (tokenError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
        <Card className="border-border w-full max-w-md">
          <CardContent className="pt-6">
            <h1 className="mb-4 text-center text-xl font-semibold">This upload link does not work</h1>
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription data-testid="text-token-error">{tokenError}</AlertDescription>
            </Alert>
            <p className="text-sm text-muted-foreground mt-4 text-center">
              Ask your Liberty Bancard representative for a new link.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
        <Card className="border-border w-full max-w-md">
          <CardContent className="pt-6 text-center">
            <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
            <h1 className="text-xl font-semibold mb-2" data-testid="text-upload-success">Statement uploaded</h1>
            <p className="text-muted-foreground text-sm">
              Our team will review it and contact you with what we found and your options. You can close this page.
            </p>
            <p className="text-xs text-muted-foreground mt-4">
              Eligibility, underwriting, card brand rules and applicable laws apply.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <Card className="border-border w-full max-w-md">
        <CardHeader>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight" data-testid="text-upload-title">Upload your processing statement</h1>
          <CardDescription>
            {tokenInfo?.companyName
              ? `Uploading for ${tokenInfo.companyName}`
              : "We will review it and tell you what we find."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="statementFile">Statement file</Label>
              <Input
                id="statementFile"
                data-testid="input-statement-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif"
                className="h-auto min-h-11 text-base file:mr-3"
                onChange={(e) => { setSubmitError(null); setFile(e.target.files?.[0] ?? null); }}
                required
              />
              <p className="text-xs text-muted-foreground">
                PDF, PNG, JPG or TIFF, up to 10 MB.
              </p>
            </div>

            {submitError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription data-testid="text-submit-error">{submitError}</AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              className="min-h-11 w-full"
              disabled={!file || submitting}
              data-testid="button-upload-submit"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Uploading…
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 mr-2" />
                  Upload statement
                </>
              )}
            </Button>
          </form>

          <p className="text-xs text-muted-foreground mt-4 text-center">
            Your statement is sent over a secure connection and used only for your savings analysis. Eligibility, underwriting, card brand rules and applicable laws apply.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
