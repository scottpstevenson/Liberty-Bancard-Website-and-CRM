import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { formatBusinessDateTime } from "@shared/crm-format";
import type { Note } from "@shared/schema";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useStaffNames } from "@/hooks/use-staff-names";
import { humanErrorMessage } from "@/lib/api-error";
import { Chip, Panel, sectionButton } from "./shared";

interface NotesTabProps {
  sortedNotes: Note[];
  noteContent: string;
  setNoteContent: (v: string) => void;
  addNote: () => void;
  /** Goes up each time "Add note" is pressed, so the cursor lands in the box. */
  focusKey?: number;
  // #243 — inline note editing; optional so callers that don't support it still work
  onUpdateNote?: (noteId: number, content: string) => Promise<void>;
  // #1475 — pin toggle support
  onPinNote?: (noteId: number, pinned: boolean) => Promise<void>;
  onDeleteNote?: (noteId: number) => Promise<void>;
}

const NOTES_PAGE_SIZE = 10;
const quiet = "min-h-11 min-w-11 gap-2 px-3 text-muted-foreground lg:min-h-9";

export function NotesTab({ sortedNotes, noteContent, setNoteContent, addNote, focusKey = 0, onUpdateNote, onPinNote, onDeleteNote }: NotesTabProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focusKey) box.current?.focus(); }, [focusKey]);
  const nameOf = useStaffNames();
  const [notesPage, setNotesPage] = useState(1);
  // Pinned notes first; the page already sorts by date.
  const ordered = useMemo(() => [...sortedNotes].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)), [sortedNotes]);
  const shown = ordered.slice(0, notesPage * NOTES_PAGE_SIZE), left = ordered.length - shown.length;

  const [editing, setEditing] = useState<{ id: number; content: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [removing, setRemoving] = useState<Note | null>(null);
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null);

  const run = async (id: number, work: () => Promise<void>, failed: string) => {
    setBusy(id); setProblem(null);
    try { await work(); return true; } catch (error) { setProblem({ id, text: humanErrorMessage(error, failed) }); return false; } finally { setBusy(null); }
  };
  const saveEdit = async () => {
    if (!onUpdateNote || !editing?.content.trim()) return;
    if (await run(editing.id, () => onUpdateNote(editing.id, editing.content.trim()), "The note was not saved. Your changes are still here.")) setEditing(null);
  };
  const submit = (event: FormEvent) => { event.preventDefault(); if (noteContent.trim()) addNote(); };

  return (
    <Panel title="Notes">
      <form className="space-y-2" onSubmit={submit}>
        <Label htmlFor="new-contact-note" className="sr-only">New note</Label>
        <Textarea ref={box} id="new-contact-note" value={noteContent} onChange={event => setNoteContent(event.target.value)} placeholder="What happened, and what should the next person know?" rows={3} className="text-base lg:text-sm" data-testid="textarea-add-note" />
        <Button type="submit" className="min-h-11 lg:min-h-9" disabled={!noteContent.trim()} data-testid="button-submit-note">Save note</Button>
      </form>

      {ordered.length === 0 ? <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">No notes yet.</p> : (
        <ul className="mt-4 divide-y border-t">
          {shown.map(note => {
            const edit = editing?.id === note.id ? editing : null;
            return (
              <li key={note.id} className="py-4 text-sm last:pb-0" data-testid={`card-note-${note.id}`}>
                {edit ? (
                  <form className="space-y-2" onSubmit={event => { event.preventDefault(); void saveEdit(); }}>
                    <Label htmlFor={`edit-note-${note.id}`} className="sr-only">Edit note</Label>
                    <Textarea id={`edit-note-${note.id}`} value={edit.content} onChange={event => setEditing({ id: note.id, content: event.target.value })} rows={4} autoFocus className="text-base lg:text-sm" data-testid={`textarea-edit-note-${note.id}`} />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="sm" className={sectionButton} disabled={busy === note.id || !edit.content.trim()} data-testid={`button-save-note-${note.id}`}>{busy === note.id ? "Saving…" : "Save note"}</Button>
                      <Button type="button" size="sm" variant="ghost" className={sectionButton} onClick={() => setEditing(null)} data-testid={`button-cancel-note-${note.id}`}>Cancel</Button>
                    </div>
                  </form>
                ) : <>
                  {note.pinned && <div className="mb-1"><Chip tone="warn">Pinned</Chip></div>}
                  <p className="max-w-[75ch] whitespace-pre-wrap break-words text-base leading-relaxed lg:text-sm" data-testid={`text-note-content-${note.id}`}>{note.content}</p>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
                    <p className="text-muted-foreground">
                      {note.authorName && <><span data-testid={`text-note-author-${note.id}`}>{note.authorName.includes("@") ? nameOf(note.authorName) : note.authorName}</span>, </>}
                      <span data-testid={`text-note-time-${note.id}`}>{formatBusinessDateTime(note.createdAt)}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2 lg:mt-0 lg:gap-0">
                      {onPinNote && <Button variant="ghost" size="sm" className={quiet} disabled={busy === note.id} onClick={() => void run(note.id, () => onPinNote(note.id, !note.pinned), "The pin was not changed. Try again.")} data-testid={`button-pin-note-${note.id}`}>
                        {note.pinned ? <PinOff className="h-4 w-4" aria-hidden="true" /> : <Pin className="h-4 w-4" aria-hidden="true" />}{note.pinned ? "Unpin" : "Pin"}</Button>}
                      {onUpdateNote && <Button variant="ghost" size="sm" className={quiet} onClick={() => { setProblem(null); setEditing({ id: note.id, content: note.content || "" }); }} data-testid={`button-edit-note-${note.id}`}><Pencil className="h-4 w-4" aria-hidden="true" />Edit</Button>}
                      {onDeleteNote && <Button variant="ghost" size="sm" className={quiet} disabled={busy === note.id} onClick={() => setRemoving(note)} data-testid={`button-remove-note-${note.id}`}><Trash2 className="h-4 w-4" aria-hidden="true" />Remove</Button>}
                    </div>
                  </div>
                </>}
                {problem?.id === note.id && <p role="alert" className="mt-2 text-destructive">{problem.text}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {left > 0 && <Button variant="outline" size="sm" className={`mt-4 ${sectionButton}`} onClick={() => setNotesPage(page => page + 1)} data-testid="button-load-more-notes">Show older notes ({left})</Button>}

      <AlertDialog open={!!removing} onOpenChange={open => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Remove this note?</AlertDialogTitle><AlertDialogDescription>It leaves this list. A copy stays in the contact's history.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11 lg:min-h-9">Keep note</AlertDialogCancel>
            <AlertDialogAction className="min-h-11 lg:min-h-9" onClick={() => { const note = removing; if (note && onDeleteNote) void run(note.id, () => onDeleteNote(note.id), "The note was not removed."); }} data-testid="button-confirm-remove-note">Remove note</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}
