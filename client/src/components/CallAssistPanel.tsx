import { Link as DashboardLink } from "wouter";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdvisorReference } from "@shared/sales-advisor-guidance";
import { Textarea } from "@/components/ui/textarea";

type Phase = "pre_call" | "objection" | "follow_up" | "statement_request";
type Result = {
  available: boolean;
  reason?: string;
  answer?: string;
  references?: AdvisorReference[];
  scriptTitle?: string;
  tailored?: boolean;
  lowConfidence?: boolean;
};

export default function CallAssistPanel({ contactId, className = "" }: { contactId: number; className?: string }) {
  const [phase, setPhase] = useState<Phase>("pre_call");
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => setResult(null), [phase]);

  async function submit() {
    setLoading(true);
    setResult(null);
    try {
      const response = await apiRequest("POST", `/api/contacts/${contactId}/call-assist`, {
        phase, objection_category: category, note, question,
      });
      setResult(await response.json());
    } catch {
      setResult({ available: false, reason: "REQUEST_FAILED" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`rounded-lg border bg-card p-4 space-y-4 ${className}`}>
      <div>
        <h3 className="font-semibold">Call Assist</h3>
        <p className="text-sm text-muted-foreground">Staff guidance for your next conversation.</p>
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="call-assist-phase">Phase</label>
        <select id="call-assist-phase" value={phase} disabled={loading} onChange={(e) => setPhase(e.target.value as Phase)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm">
          <option value="pre_call">Pre-call</option>
          <option value="objection">Objection</option>
          <option value="follow_up">Follow-up</option>
          <option value="statement_request">Statement request</option>
        </select>
      </div>
      {phase === "objection" && (
        <div className="space-y-2">
          <Input aria-label="Objection category" maxLength={100} placeholder="Objection category" value={category} onChange={(e) => setCategory(e.target.value)} />
          <Textarea aria-label="What the merchant said" placeholder="What the merchant said" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-between gap-2 text-xs text-muted-foreground">
            <span>Leave out account numbers and personal details.</span><span>{note.length}/500</span>
          </div>
        </div>
      )}
      <Textarea aria-label="Optional question" maxLength={1000} placeholder="Optional question" value={question} onChange={(e) => setQuestion(e.target.value)} />
      <DashboardLink className="block text-sm font-medium text-primary underline underline-offset-2" href="/dashboard/training?tab=scripts">Open the script library</DashboardLink>
      <Button onClick={submit} disabled={loading || (phase === "objection" && !category.trim())}>
        {loading ? "Preparing…" : "Get guidance"}
      </Button>
      {result && (result.available ? (
        <div className="space-y-3 rounded-md bg-muted/40 p-3">
          <p className="text-sm font-semibold">{result.tailored ? "Suggested wording" : result.scriptTitle}</p>
          {result.reason === "PROVIDER_FALLBACK" && <p className="text-xs text-muted-foreground">Tailored guidance is unavailable. Use the library script below.</p>}
          {result.reason === "UNSAFE_INPUT" && <p className="text-xs text-muted-foreground">Rephrase the notes to request a tailored suggestion.</p>}
          <p className="whitespace-pre-wrap text-sm">{result.answer}</p>
          {!!result.references?.length && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t pt-2 text-xs">
              {result.references.map(ref => <li key={ref.href}><a href={ref.href} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-2">{ref.title}</a></li>)}
            </ul>
          )}
        </div>
      ) : <p role="status" className="text-sm text-muted-foreground">{result.reason === "CONTACT_NOT_ELIGIBLE" ? "This contact is currently ineligible for a manual call." : "Call Assist couldn’t load. Try again or open the script library."}</p>)}
    </div>
  );
}
