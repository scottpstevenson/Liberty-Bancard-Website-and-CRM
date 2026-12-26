import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "@/hooks/use-toast";

/** A long outside reference on one line, with a button that copies all of it. */
export function ShortId({ value, label, testId }: { value: string | null | undefined; label: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(timer); }, [copied]);
  if (!value) return <span className="text-muted-foreground" data-testid={testId}>—</span>;
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); }
    catch { toast({ title: "Not copied", description: `The ${label} is ${value}`, variant: "destructive" }); }
  };
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span className="font-mono text-xs" title={value} data-testid={testId}>{value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value}</span>
      <button type="button" onClick={(event) => { event.stopPropagation(); void copy(); }} aria-label={copied ? "Copied" : `Copy ${label} ${value}`} title={copied ? "Copied" : `Copy ${label}`}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted lg:h-8 lg:w-8">
        {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      <span className="sr-only" role="status">{copied ? "Copied" : ""}</span>
    </span>
  );
}
