import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { plural } from "@shared/crm-format";

export type OverlapChoice = "replace" | "add";
export interface OverlapQuestion { message: string; statements: Array<{ id: number; fileName: string; accounts: number; onlyThere: number }> }

/** Asks what a second statement of the same month is. Nothing is chosen for the person, because the wrong answer changes payouts. */
export function StatementOverlapDialog({ question, busy, onConfirm, onClose }: { question: OverlapQuestion | null; busy: boolean; onConfirm: (choice: OverlapChoice) => void; onClose: () => void }) {
  const [choice, setChoice] = useState<OverlapChoice | "">("");
  useEffect(() => { setChoice(""); }, [question]);
  const dropped = (question?.statements ?? []).reduce((sum, row) => sum + row.onlyThere, 0);
  const several = (question?.statements.length ?? 0) > 1;
  const earlier = several ? "the earlier statements" : "the earlier statement";
  const options: Array<[OverlapChoice, string, string]> = [
    ["replace", "It is a corrected statement", `Only this file counts for the month. ${several ? "The earlier statements are" : "The earlier statement is"} kept but no longer counted.`],
    ["add", "It is extra money", `Both files count. An account in both is added up.`],
  ];
  return <ConfirmDialog open={!!question} testId="dialog-statement-overlap" title="What is this second statement?" description={question?.message ?? ""} onClose={onClose}
    confirmLabel={choice === "replace" ? `Replace ${earlier}` : choice === "add" ? `Add to ${earlier}` : "Choose one"} disabled={!choice} busy={busy} onConfirm={() => choice && onConfirm(choice)}>
    <RadioGroup value={choice} onValueChange={value => setChoice(value as OverlapChoice)} aria-label="What is this second statement?" disabled={busy}>
      {options.map(([value, title, detail]) => <Label key={value} htmlFor={`overlap-${value}`} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 font-normal">
        <RadioGroupItem id={`overlap-${value}`} value={value} className="mt-0.5 shrink-0" data-testid={`overlap-${value}`} />
        <span className="min-w-0"><span className="block font-medium">{title}</span><span className="mt-1 block text-sm leading-normal text-muted-foreground">{detail}</span></span>
      </Label>)}
    </RadioGroup>
    {choice === "replace" && dropped > 0 && <p role="status" className="text-sm font-medium text-amber-700 dark:text-amber-400" data-testid="text-overlap-dropped">
      {plural(dropped, "merchant account")} in {earlier} {dropped === 1 ? "is" : "are"} not in this file and will stop counting for this month.</p>}
  </ConfirmDialog>;
}
