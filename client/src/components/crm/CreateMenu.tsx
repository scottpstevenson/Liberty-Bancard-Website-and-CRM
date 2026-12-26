import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const CREATE: ReadonlyArray<readonly [name: string, href: string]> = [
  ["Log a call", "/dashboard/call-outcome"], ["Task", "/dashboard/tasks-appointments?tab=tasks&create=task"],
  ["Event", "/dashboard/tasks-appointments?tab=calendar&create=event"], ["Contact", "/dashboard/contacts-leads?tab=people&create=contact"], ["Deal", "/dashboard/pipeline?create=deal"],
];

/** The New button. A note belongs to a contact, so it opens here instead of on another page. */
export function CreateMenu() {
  const [note, setNote] = useState(false);
  return <><DropdownMenu>
    <DropdownMenuTrigger asChild><Button className="liberty-create min-h-11 gap-1 px-4 font-semibold max-md:w-11 max-md:px-0" aria-label="New" data-testid="button-create-new"><Plus className="h-4 w-4" aria-hidden="true" /><span className="max-md:hidden">New</span></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      {CREATE.map(([name, href]) => <DropdownMenuItem key={name} asChild className="min-h-11"><Link href={href}>{name}</Link></DropdownMenuItem>)}
      <DropdownMenuItem className="min-h-11" onSelect={() => setNote(true)} data-testid="button-create-note">Note</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>{note && <NoteDrawer onClose={() => setNote(false)} />}</>;
}

function NoteDrawer({ onClose }: { onClose: () => void }) {
  const { toast } = useToast(), { user } = useAuth(), queryClient = useQueryClient();
  const [contact, setContact] = useState<ContactChoice | null>(null), [text, setText] = useState(""), [problem, setProblem] = useState("");
  // One id for this note, so pressing Save again after a lost answer cannot add it twice.
  const [commandId] = useState(() => crypto.randomUUID());
  const save = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/notes", { commandId, expectedActorId: user!.id, expectedAccountVersion: user!.accountVersion, entityType: "contact", entityId: contact!.id, content: text.trim() })).json(),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["/api/notes"] }); void queryClient.invalidateQueries({ queryKey: [`/api/contacts/${contact!.id}`] }); toast({ title: "Note added", description: `It is on ${contact!.name}'s record.` }); onClose(); },
    onError: (error) => setProblem(requestProblem(error, "The note was not saved. Your text is still here; try again.")),
  });
  return <RecordEditDrawer open onOpenChange={(open) => { if (!open) onClose(); }} title="New note" description="Notes stay inside Liberty. Nothing is sent to the contact." dirty={!!text.trim() || !!contact} saving={save.isPending}
    submitLabel="Save note" submitTestId="button-save-note" onSubmit={() => { const missing = !contact ? "Choose who the note is about." : !text.trim() ? "Write the note first." : ""; setProblem(missing); if (!missing) save.mutate(); }}>
    <AuthorizedContactPicker value={contact} onSelect={(choice) => { setContact(choice); setProblem(""); }} />
    <div className="space-y-2"><Label htmlFor="quick-note">Note</Label><Textarea id="quick-note" className="min-h-32 text-base sm:text-sm" maxLength={20000} value={text} onChange={(e) => { setText(e.target.value); setProblem(""); }} data-testid="input-quick-note" /></div>
    {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
  </RecordEditDrawer>;
}
