import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { recordedAmount } from "@/lib/recorded-amount";
import { formatBusinessDate, plural } from "@shared/crm-format";

type Choice = "replace" | "add";
/** What the server is told. `asked` lists the statements the person saw, so a newer one is never answered unseen. */
export interface OverlapAnswer { overlap: Choice; replaces: number[]; asked: number[] }
export interface OverlapQuestion { message: string; statements: Array<{ id: number; fileName: string; uploadedAt: string | null; net: string | null; currency: string | null; accounts: number; onlyThere: number }> }

/** Asks what a second statement of the same month is. Nothing is chosen for the person, because the wrong answer changes payouts. */
export function StatementOverlapDialog({ question, busy, onConfirm, onClose }: { question: OverlapQuestion | null; busy: boolean; onConfirm: (answer: OverlapAnswer) => void; onClose: () => void }) {
  const [choice, setChoice] = useState<Choice | "">("");
  const [ticked, setTicked] = useState<number[]>([]);
  useEffect(() => { setChoice(""); setTicked([]); }, [question]);
  const statements = question?.statements ?? [], several = statements.length > 1;
  const replaced = choice !== "replace" ? [] : several ? statements.filter(row => ticked.includes(row.id)) : statements;
  const options: Array<[Choice, string, string]> = [
    ["replace", "It is a corrected statement", several ? "It counts instead of the statements you tick below. Those are kept but no longer counted."
      : "It counts instead of the file named above. That one is kept but no longer counted."],
    ["add", "It is extra money", several ? "All of these files count. An account in more than one is added up." : "Both files count. An account in both is added up."],
  ];
  const ready = choice === "add" || replaced.length > 0;
  return <ConfirmDialog open={!!question} testId="dialog-statement-overlap" title="What is this second statement?" description={question?.message ?? ""} onClose={onClose}
    confirmLabel={choice === "add" ? "Add as extra money" : choice === "" ? "Choose one" : ready ? `Replace ${plural(replaced.length, "statement")}` : "Tick what it replaces"} disabled={!ready} busy={busy}
    onConfirm={() => choice && ready && onConfirm({ overlap: choice, replaces: replaced.map(row => row.id), asked: statements.map(row => row.id) })}>
    <RadioGroup value={choice} onValueChange={value => setChoice(value as Choice)} aria-label="What is this second statement?" disabled={busy}>
      {options.map(([value, title, detail]) => <Label key={value} htmlFor={`overlap-${value}`} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 font-normal">
        <RadioGroupItem id={`overlap-${value}`} value={value} className="mt-0.5 shrink-0" data-testid={`overlap-${value}`} />
        <span className="min-w-0"><span className="block font-medium">{title}</span><span className="mt-1 block text-sm leading-normal text-muted-foreground">{detail}</span></span>
      </Label>)}
    </RadioGroup>
    {choice === "replace" && several && <fieldset disabled={busy} className="space-y-1">
      <legend className="text-sm font-medium">Which statements does it replace?</legend>
      {statements.map(row => <Label key={row.id} htmlFor={`overlap-file-${row.id}`} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 font-normal">
        <Checkbox id={`overlap-file-${row.id}`} checked={ticked.includes(row.id)} disabled={busy} className="mt-0.5 shrink-0" data-testid={`overlap-file-${row.id}`}
          onCheckedChange={on => setTicked(now => on === true ? [...now, row.id] : now.filter(id => id !== row.id))} />
        <span className="min-w-0"><span className="block break-words font-medium">{row.fileName}</span>
          <span className="mt-1 block text-sm leading-normal text-muted-foreground">Net residual {recordedAmount(row.net, undefined, row.currency)} · Uploaded {formatBusinessDate(row.uploadedAt, "date not recorded")}</span></span>
      </Label>)}
      <p className="text-sm text-muted-foreground">Statements you leave unticked still count.</p>
    </fieldset>}
    {replaced.some(row => row.onlyThere > 0) && <div role="status" className="space-y-1 text-sm font-medium text-amber-700 dark:text-amber-400" data-testid="text-overlap-dropped">
      {replaced.filter(row => row.onlyThere > 0).map(row => <p key={row.id} className="break-words">“{row.fileName}” has {plural(row.onlyThere, "merchant account")} that {row.onlyThere === 1 ? "is" : "are"} not in this file. {row.onlyThere === 1 ? "Its amount" : "Their amounts"} there will stop counting for this month.</p>)}
    </div>}
  </ConfirmDialog>;
}
