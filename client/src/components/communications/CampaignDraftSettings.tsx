import { LEAD_SCORES, leadNextStep } from "@/lib/lead-next-step";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SFP_CONTACT_VERTICAL_IDS } from "@shared/contact-vertical-taxonomy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { errorStatus, humanErrorMessage } from "@/lib/api-error";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";

export interface DraftCampaign {
  id: number; name: string; description?: string | null; status: string | null; targetListId?: number | null;
  targetVerticals?: string[] | null; targetScores?: string[] | null; readinessThreshold?: number | null;
  dailySendLimit?: number | null; aiPersonalization?: boolean | null; contentRevision?: number | null;
}
interface Fields { name: string; description: string; industries: string[]; scores: string[]; readiness: string; aiPersonalization: boolean }
const INDUSTRIES: readonly string[] = SFP_CONTACT_VERTICAL_IDS;
const industry = (value: string) => INDUSTRIES.includes(value) ? value : plainLabel(value);
const seed = (c: DraftCampaign): Fields => ({
  name: c.name, description: c.description ?? "", industries: c.targetVerticals ?? [], scores: c.targetScores ?? [],
  readiness: c.readinessThreshold == null ? "" : String(c.readinessThreshold), aiPersonalization: c.aiPersonalization !== false,
});

/** The changed settings only, or why they cannot be saved. The daily limit is never part of this form. */
export function draftSettingsPatch(before: Fields, after: Fields): { patch: Record<string, unknown> } | { problem: string } {
  const patch: Record<string, unknown> = {};
  if (!after.name.trim()) return { problem: "Enter a campaign name." };
  if (after.name.trim() !== before.name) patch.name = after.name.trim();
  if (after.description !== before.description) patch.description = after.description.trim() || null;
  if (String(after.industries) !== String(before.industries)) patch.targetVerticals = after.industries;
  if (String(after.scores) !== String(before.scores)) patch.targetScores = after.scores;
  if (after.aiPersonalization !== before.aiPersonalization) patch.aiPersonalization = after.aiPersonalization;
  if (after.readiness.trim() !== before.readiness) {
    const value = after.readiness.trim();
    if (value && !/^(\d{1,2}|100)$/.test(value)) return { problem: "Enter a readiness score from 0 to 100, or leave it blank." };
    patch.readinessThreshold = value ? Number(value) : null;
  }
  return { patch };
}

/** Settings of one draft campaign. A save only changes the draft and clears any earlier approval; it never starts, adds or sends. */
export function CampaignDraftSettings({ campaign }: { campaign: DraftCampaign }) {
  const { toast } = useToast();
  const client = useQueryClient();
  const [editing, setEditing] = useState<{ before: Fields; now: Fields; revision: number | null } | null>(null);
  const [problem, setProblem] = useState("");
  const save = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => apiRequest("PUT", `/api/campaigns/${campaign.id}`, {
      ...patch, ...(editing?.revision ? { expectedContentRevision: editing.revision } : {}),
    }),
    onSuccess: async () => {
      setEditing(null); setProblem("");
      toast({ title: "Draft settings saved", description: "Any earlier approval was cleared. Nothing was sent." });
      await client.invalidateQueries({ queryKey: ["/api/campaigns"] });
    },
    onError: (error) => {
      setProblem(errorStatus(error) === 409 ? `${humanErrorMessage(error)} Your changes are still here.` : humanErrorMessage(error));
      if (errorStatus(error) === 409) void client.invalidateQueries({ queryKey: ["/api/campaigns"] });
    },
  });
  const current = seed(campaign);
  const id = `campaign-settings-${campaign.id}`;
  if (!editing) return (
    <section className="space-y-2 rounded-md border p-3 text-sm" aria-label="Draft settings" data-testid={id}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-medium">Draft settings</h4>
        <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" onClick={() => { setProblem(""); setEditing({ before: current, now: current, revision: campaign.contentRevision ?? null }); }} data-testid={`button-edit-settings-${campaign.id}`}>Edit settings</Button>
      </div>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {([["Industries", current.industries.map(industry).join(", ") || (campaign.targetListId ? "Set by the prospect list" : "Any")],
          ["Next step", current.scores.map(leadNextStep).join(", ") || "Any"],
          ["Lowest readiness score", current.readiness || "No minimum"], ["AI personalization", current.aiPersonalization ? "On" : "Off"],
          ["Daily limit", countText(campaign.dailySendLimit)]] as const).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 sm:block"><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </section>
  );
  const now = editing.now;
  const set = (change: Partial<Fields>) => { setProblem(""); setEditing({ ...editing, now: { ...now, ...change } }); };
  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  const result = draftSettingsPatch(editing.before, now);
  const unchanged = "patch" in result && !Object.keys(result.patch).length;
  const box = "flex min-h-11 items-center gap-2 text-sm md:min-h-8";
  return (
    <form className="space-y-3 rounded-md border p-3 text-sm" aria-label="Edit draft settings" data-testid={id}
      onSubmit={(event) => { event.preventDefault(); if ("problem" in result) setProblem(result.problem); else if (!unchanged) save.mutate(result.patch); }}>
      <h4 className="font-medium">Edit draft settings</h4>
      <label className="block">Campaign name<Input className="mt-1 text-base md:text-sm" maxLength={500} required value={now.name} onChange={(e) => set({ name: e.target.value })} data-testid={`input-settings-name-${campaign.id}`} /></label>
      <label className="block">Description<Textarea className="mt-1 text-base md:text-sm" rows={2} value={now.description} onChange={(e) => set({ description: e.target.value })} /></label>
      {!campaign.targetListId && (
        <fieldset><legend>Industries</legend>
          <div className="flex flex-wrap gap-x-4">{[...INDUSTRIES, ...editing.before.industries.filter((v) => !INDUSTRIES.includes(v))].map((v) => (
            <label key={v} className={box}><input type="checkbox" checked={now.industries.includes(v)} onChange={() => set({ industries: toggle(now.industries, v) })} />{industry(v)}</label>
          ))}</div>
        </fieldset>
      )}
      <fieldset><legend>Next step</legend>
        <div className="flex flex-wrap gap-x-4">{LEAD_SCORES.map((v) => (
          <label key={v} className={box}><input type="checkbox" checked={now.scores.includes(v)} onChange={() => set({ scores: toggle(now.scores, v) })} />{leadNextStep(v)}</label>
        ))}</div>
      </fieldset>
      <label className="block">Lowest readiness score, 0 to 100<Input className="mt-1 max-w-40 text-base md:text-sm" inputMode="numeric" value={now.readiness} onChange={(e) => set({ readiness: e.target.value })} placeholder="No minimum" /></label>
      <label className={box}><input type="checkbox" checked={now.aiPersonalization} onChange={() => set({ aiPersonalization: !now.aiPersonalization })} />AI personalization</label>
      <p className="text-xs text-muted-foreground">The daily limit stays at {countText(campaign.dailySendLimit)}. Saving clears any earlier approval and never sends anything.</p>
      {problem && <p role="alert" className="text-destructive">{problem}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="min-h-11 md:min-h-9" disabled={unchanged || save.isPending} data-testid={`button-save-settings-${campaign.id}`}>{save.isPending ? "Saving" : "Save draft"}</Button>
        <Button type="button" variant="outline" className="min-h-11 md:min-h-9" disabled={save.isPending} onClick={() => { setEditing(null); setProblem(""); }}>Cancel</Button>
      </div>
    </form>
  );
}
