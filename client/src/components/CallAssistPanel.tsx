import { useState } from "react";
import { Link } from "wouter";
import type { AdvisorReference } from "@shared/sales-advisor-guidance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { Panel, sectionButton, textLink } from "@/pages/dashboard/contact-detail-tabs/shared";

type Phase = "pre_call" | "objection" | "follow_up" | "statement_request";
type Result = { available: boolean; reason?: string; answer?: string; references?: AdvisorReference[]; scriptTitle?: string; tailored?: boolean };

const moments: { value: Phase; label: string }[] = [
  { value: "pre_call", label: "Getting ready to call" }, { value: "objection", label: "They pushed back" },
  { value: "follow_up", label: "Following up" }, { value: "statement_request", label: "Asking for a statement" },
];
/* The values are the phrases the script library matches on. */
const objections = [
  { value: "Contract", label: "They are under contract" }, { value: "Already have a processor", label: "They already have a processor" },
  { value: "Price", label: "Price or fees" }, { value: "Keep their current POS", label: "They want to keep their register system" },
  { value: "Fleet cards", label: "They take fleet cards" }, { value: "No time", label: "They have no time" },
];
const field = "block min-h-11 w-full rounded-md border border-input bg-background px-3 text-base lg:min-h-9 lg:text-sm";

export default function CallAssistPanel({ contactId, className = "" }: { contactId: number; className?: string }) {
  const [phase, setPhase] = useState<Phase>("pre_call"), [objection, setObjection] = useState(objections[0].value), [other, setOther] = useState("");
  const [note, setNote] = useState(""), [question, setQuestion] = useState("");
  const [result, setResult] = useState<Result | null>(null), [problem, setProblem] = useState(""), [loading, setLoading] = useState(false);
  const category = objection === "other" ? other.trim() : objection;

  async function submit() {
    setLoading(true); setResult(null); setProblem("");
    try {
      const response = await apiRequest("POST", `/api/contacts/${contactId}/call-assist`, { phase, objection_category: phase === "objection" ? category : "", note: phase === "objection" ? note : "", question });
      const body = await response.json() as Result;
      if (body.available) setResult(body);
      else setProblem(body.reason === "CONTACT_NOT_ELIGIBLE" ? "Do not call this contact right now. Our calling rules do not allow it." : "No guidance came back. Try again, or open the script library.");
    } catch (error) {
      const off = error instanceof ApiRequestError && error.status === 404 && error.code === "Not found";
      setProblem(off ? "Call help is turned off. Ask an admin to turn it on, or use the script library." : humanErrorMessage(error, "Call help did not load. Try again, or open the script library."));
    } finally { setLoading(false); }
  }

  return (
    <div className={`space-y-4 ${className}`} data-testid="call-assist">
      <Panel title="What to say" note="Pick where you are with them to get wording you can use.">
        <form className="max-w-xl space-y-4" onSubmit={event => { event.preventDefault(); if (!loading) void submit(); }}>
          <div className="space-y-2">
            <Label htmlFor="call-assist-phase">Where are you with them?</Label>
            <select id="call-assist-phase" className={field} value={phase} disabled={loading} onChange={event => { setPhase(event.target.value as Phase); setResult(null); setProblem(""); }}>{moments.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
          </div>
          {phase === "objection" && <>
            <div className="space-y-2">
              <Label htmlFor="call-assist-objection">What is holding them back?</Label>
              <select id="call-assist-objection" className={field} value={objection} disabled={loading} onChange={event => setObjection(event.target.value)}>{objections.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}<option value="other">Something else</option></select>
            </div>
            {objection === "other" && <div className="space-y-2"><Label htmlFor="call-assist-other">Describe it in a few words</Label><Input id="call-assist-other" className="min-h-11 text-base lg:text-sm" maxLength={100} value={other} onChange={event => setOther(event.target.value)} /></div>}
            <div className="space-y-2">
              <Label htmlFor="call-assist-note">What they said (optional)</Label>
              <Textarea id="call-assist-note" rows={3} className="text-base lg:text-sm" maxLength={500} aria-describedby="call-assist-note-help" value={note} onChange={event => setNote(event.target.value)} />
              <p id="call-assist-note-help" className="text-sm text-muted-foreground">Leave out account numbers and personal details.{note.length > 400 ? ` ${500 - note.length} characters left.` : ""}</p>
            </div>
          </>}
          <div className="space-y-2">
            <Label htmlFor="call-assist-question">Your question (optional)</Label>
            <Textarea id="call-assist-question" rows={2} className="text-base lg:text-sm" maxLength={1000} value={question} onChange={event => setQuestion(event.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Button type="submit" size="sm" className={sectionButton} disabled={loading || (phase === "objection" && !category)}>{loading ? "Finding wording…" : "Get wording"}</Button>
            <Link href="/dashboard/training?tab=scripts" className={`inline-flex min-h-11 items-center text-sm font-medium ${textLink}`}>Open the script library</Link>
          </div>
        </form>
        {problem && <p role="alert" className="mt-4 text-sm" data-testid="call-assist-problem">{problem}</p>}
      </Panel>
      {result && <div role="status"><Panel title={result.tailored ? "Suggested wording" : result.scriptTitle || "Script"} testId="call-assist-answer"
        note={result.reason === "UNSAFE_INPUT" ? "This is the standard script. Reword your notes to get wording for this contact." : result.tailored ? "Written by AI for this contact. Check any fact before you say it." : "This is the standard script from our library."}>
        <p className="max-w-[70ch] whitespace-pre-wrap break-words text-sm">{result.answer}</p>
        {!!result.references?.length && <ul className="mt-3 flex flex-wrap gap-x-4 border-t pt-2 text-sm">{result.references.map(ref => <li key={ref.href}><a href={ref.href} target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center ${textLink}`}>{ref.title}</a></li>)}</ul>}
      </Panel></div>}
    </div>
  );
}
