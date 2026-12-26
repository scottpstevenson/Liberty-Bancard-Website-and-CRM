import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PlaybookChannel, PlaybookEntry, PlaybookReview } from "@shared/growth-playbook";
import { ApiRequestError, apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { plainError } from "@/lib/report-error";

const PLAYBOOK = ["/api/growth-playbook"];
type Saved = { entries: PlaybookEntry[] };
const put = (entry: PlaybookEntry) => queryClient.setQueryData<Saved>(PLAYBOOK, saved => ({ entries: [...(saved?.entries ?? []).filter(other => other.key !== entry.key), entry] }));
const cached = (key: string) => queryClient.getQueryData<Saved>(PLAYBOOK)?.entries.find(entry => entry.key === key);

/** Saves one item. Returns the other person's version instead when they saved it first. */
async function saveEntry(key: string, value: unknown, version: number): Promise<{ saved: PlaybookEntry } | { changed: PlaybookEntry }> {
  try {
    const saved = await (await apiRequest("PUT", `/api/growth-playbook/${encodeURIComponent(key)}`, { value, version })).json() as PlaybookEntry;
    put(saved);
    return { saved };
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === "CHANGED") {
      const current = (JSON.parse(error.rawBody) as { current: PlaybookEntry | null }).current;
      if (current) { put(current); return { changed: current }; }
    }
    throw error;
  }
}

/** The shared growth playbook: every check, weekly number and review, the same for everyone who can open it. */
export function useGrowthPlaybook() {
  const { toast } = useToast();
  const query = useQuery<Saved>({ queryKey: PLAYBOOK });
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const running = useRef(new Set<string>());
  const entries = new Map(query.data?.entries.map(entry => [entry.key, entry]));
  const isDone = (key: string) => (entries.get(key)?.value as { done?: boolean } | undefined)?.done === true;

  async function setDone(key: string, done: boolean) {
    if (running.current.has(key)) return;
    running.current.add(key); setBusy(new Set(running.current));
    try {
      const result = await saveEntry(key, { done }, cached(key)?.version ?? 0);
      // Two people ticking the same box want the same thing. Only say something when the results differ.
      if ("changed" in result && (result.changed.value as { done: boolean }).done !== done) toast({ title: "Someone else just changed this check", description: "Their choice is now shown." });
    } catch (error) {
      toast({ title: "The check was not saved", description: plainError(error), variant: "destructive" });
    } finally {
      running.current.delete(key); setBusy(new Set(running.current));
    }
  }
  return { query, entries, isDone, setDone, busy };
}

/** A form over one shared item. What is being typed stays put when someone else saves first, and the person chooses which to keep. */
export function usePlaybookForm<T extends PlaybookChannel | PlaybookReview>(key: string, entry: PlaybookEntry | undefined, fallback: T) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<{ value: T; version: number } | null>(null);
  const [changed, setChanged] = useState<PlaybookEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const base = { value: (entry?.value as T | undefined) ?? fallback, version: entry?.version ?? 0 };
  const value = (draft ?? base).value;

  async function save(extra: Partial<T> = {}, version = (draft ?? base).version): Promise<boolean> {
    setSaving(true);
    try {
      const result = await saveEntry(key, { ...value, ...extra }, version);
      if ("changed" in result) { setDraft({ value, version }); setChanged(result.changed); return false; }
      setDraft(null); setChanged(null);
      return true;
    } catch (error) {
      toast({ title: "Not saved", description: plainError(error, "What you typed is still here. Check it, then try again."), variant: "destructive" });
      return false;
    } finally {
      setSaving(false);
    }
  }
  return {
    value, saving, changed, dirty: !!draft, save,
    edit: (part: Partial<T>) => setDraft(current => ({ value: { ...(current ?? base).value, ...part }, version: (current ?? base).version })),
    useTheirs: () => { setDraft(null); setChanged(null); },
    keepMine: () => save({}, changed?.version),
  };
}

export { saveEntry as savePlaybookEntry };
