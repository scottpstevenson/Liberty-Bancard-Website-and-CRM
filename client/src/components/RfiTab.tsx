import { useState,useEffect,useRef } from "react";
import {useCrmQuery as useQuery,useCrmActorIdentity} from "@/hooks/use-crm-query";
import {useRfiCommand} from "@/hooks/use-rfi-command";
import {workDueDay,workDueDateChange} from "@/lib/work-due-date";
import {CrmDataState} from "@/components/crm/CrmPresentation";
import { useToast } from "@/hooks/use-toast";
import { RFI_CATEGORIES, RFI_STATUSES } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Loader2, Plus, Pencil } from "lucide-react";
import { formatBusinessDate } from "@shared/crm-format";
import { useStaffNames } from "@/hooks/use-staff-names";
import { requestProblem } from "@/lib/request-problem";
import { StaffPicker } from "@/components/crm/StaffPicker";

const BLANK_FORM = {
  subject: "",
  description: "",
  category: "General",
  priority: "Normal",
  status: "Open",
  dueDate: "",
  assignedTo: "",
};

export default function RfiTab({ contactId }: { contactId: number }) {
  const { toast } = useToast();
  const staffName = useStaffNames();
  const commands=useRfiCommand(`contact:${contactId}`),actor=useCrmActorIdentity(),savingRef=useRef(false);

  const { data, isLoading,isError,error,refetch } = useQuery<any[]>({
    queryKey: ["/api/rfis", "contact", contactId],
    enabled:Number.isSafeInteger(contactId)&&contactId>0,
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/rfis?contactId=${contactId}`, { credentials: "include",signal });
      if (!res.ok) throw new Error(`${res.status}: Contact RFIs unavailable`);
      const rows=await res.json();if(!Array.isArray(rows))throw new Error("RFI response shape unavailable");
      return rows;
    },
    staleTime: 30_000,
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRfi, setEditingRfi] = useState<any | null>(null);
  const [form, setForm] = useState<typeof BLANK_FORM>({ ...BLANK_FORM });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const available=!isLoading&&!isError&&!!data,rfis=available?data!:[];
  useEffect(()=>{setDialogOpen(false);setEditingRfi(null);setForm({...BLANK_FORM});setErrors({});},[actor,contactId]);

  const openCreate = () => {
    setEditingRfi(null);
    setForm({ ...BLANK_FORM });
    setErrors({});
    setDialogOpen(true);
  };

  const openEdit = (rfi: any) => {
    setEditingRfi(rfi);
    setForm({
      subject: rfi.subject || "",
      description: rfi.description || "",
      category: rfi.category || "General",
      priority: rfi.priority || "Normal",
      status: rfi.status ?? "",
      dueDate: workDueDay(rfi.dueDate),
      assignedTo: rfi.assignedTo || "",
    });
    setErrors({});
    setDialogOpen(true);
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.subject.trim()) errs.subject = "Enter what information is needed.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (savingRef.current||!available||!validate()) return;
    savingRef.current=true;
    setSaving(true);
    try {
      // Send explicit null for cleared optional fields so the server persists the clear.
      const payload = {
        contactId,
        subject: form.subject.trim(),
        description: form.description.trim() || null,
        category: form.category || null,
        priority: form.priority || null,
        status: form.status || null,
        ...workDueDateChange(form.dueDate,editingRfi?.dueDate),
        // Send the assignee only when it changed, so saving another field never re-checks an old assignment.
        ...(form.assignedTo.trim().toLowerCase() === (editingRfi?.assignedTo ?? "").trim().toLowerCase() ? {} : { assignedTo: form.assignedTo || null }),
      };
      await commands.execute(payload,editingRfi??undefined);
      toast({ title: editingRfi ? "RFI updated" : "RFI created" });
      setDialogOpen(false);
    } catch (err: any) {
      setErrors({ save: requestProblem(err, "This was not confirmed. Close this window and choose Check again.") });
    } finally {
      setSaving(false);
      savingRef.current=false;
    }
  };

  const statusBadgeVariant = (status: string): "default" | "secondary" | "outline" | "destructive" => {
    if (status === "Open") return "default";
    if (status === "In Progress") return "secondary";
    if (status === "Resolved") return "outline";
    if (status === "Closed") return "outline";
    return "secondary";
  };

  return (
    <div className="space-y-4" data-testid="rfi-tab">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Requests for information</h3>
        <Button size="sm" className="min-h-11" disabled={!available} onClick={openCreate} data-testid="button-create-rfi">
          <Plus className="w-4 h-4 mr-1" /> New RFI
        </Button>
      </div>

      {commands.uncertain.map(key=><div key={key} role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm"><p className="min-w-0 flex-1">We could not confirm your last RFI change. Checking again will not save it twice.</p>
        <Button onClick={()=>void commands.retry(key).then(()=>toast({title:"RFI change confirmed"}))
          .catch((err:Error)=>toast({title:"Still not confirmed",description:requestProblem(err,"Check your connection, then try again."),variant:"destructive"}))}>
          Check again
        </Button></div>)}
      {isError||!isLoading&&!available?<CrmDataState state={error?.message?.startsWith("403:")?"denied":"unavailable"} message="RFIs could not be loaded. This does not mean there are none." onRetry={()=>void refetch()}/>:isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading RFIs…
        </div>
      ) : rfis.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground text-sm">
            No RFIs yet. Use New RFI to ask for missing information.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table data-testid="table-rfis">
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Assigned to</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead className="w-10"><span className="sr-only">Edit</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rfis.map((rfi: any) => (
                  <TableRow key={rfi.id} data-testid={`row-rfi-${rfi.id}`}>
                    <TableCell className="font-medium max-w-[200px] truncate" title={rfi.subject}>
                      {rfi.subject}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{rfi.category || "Not recorded"}</TableCell>
                    <TableCell className="text-xs">{rfi.priority || "Not recorded"}</TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(rfi.status)} className="text-xs">
                        {rfi.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{staffName(rfi.assignedTo)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatBusinessDate(rfi.dueDate, "No due date")}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 md:h-8 md:w-8"
                        onClick={() => openEdit(rfi)}
                        data-testid={`button-edit-rfi-${rfi.id}`}
                        aria-label={`Edit RFI: ${rfi.subject}`}
                        title="Edit RFI"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(o) => { if (!o && !saving) setDialogOpen(false); }}>
        <DialogContent data-testid="dialog-rfi-form">
          <DialogHeader>
            <DialogTitle>{editingRfi ? "Edit RFI" : "New RFI"}</DialogTitle>
            <DialogDescription>Tracked on this contact. Nothing is emailed.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>
                Subject <span className="text-destructive">*</span>
              </Label>
              <Input
                value={form.subject}
                onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                placeholder="Brief description of the request"
                data-testid="input-rfi-subject"
              />
              {errors.subject && (
                <p className="text-xs text-destructive" data-testid="error-rfi-subject">{errors.subject}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Details</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Full description or context…"
                rows={3}
                data-testid="input-rfi-description"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm((p) => ({ ...p, category: v }))}>
                  <SelectTrigger data-testid="select-rfi-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(RFI_CATEGORIES as readonly string[]).map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select value={form.priority} onValueChange={(v) => setForm((p) => ({ ...p, priority: v }))}>
                  <SelectTrigger data-testid="select-rfi-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Low", "Normal", "High", "Urgent"].map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm((p) => ({ ...p, status: v }))}>
                  <SelectTrigger data-testid="select-rfi-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(RFI_STATUSES as readonly string[]).map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`rfi-due-day-${contactId}`}>Due date</Label>
                <Input
                  id={`rfi-due-day-${contactId}`}
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                  data-testid="input-rfi-due-date"
                />
              </div>
            </div>

            <StaffPicker value={form.assignedTo} onChange={(assignedTo) => setForm((p) => ({ ...p, assignedTo }))} contactId={contactId} dealId={editingRfi?.dealId} disabled={saving} enabled={dialogOpen} testId="select-rfi-assignee" />
            {errors.save && <p role="alert" className="text-sm text-destructive" data-testid="error-rfi-save">{errors.save}</p>}
          </div>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button variant="outline" className="min-h-11" disabled={saving} onClick={() => setDialogOpen(false)} data-testid="button-cancel-rfi">
              Cancel
            </Button>
            <Button className="min-h-11" onClick={handleSave} disabled={saving} data-testid="button-save-rfi">
              {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</> : (editingRfi ? "Save changes" : "Create RFI")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
