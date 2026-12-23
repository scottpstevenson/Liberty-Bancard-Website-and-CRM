import { Link, useLocation, useSearch } from "wouter";
import { HelpCircle, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { activeDestination, libertyNavigation } from "@/lib/liberty-navigation";

export const workflowGuides = [
  {area:"Work",title:"Handle an inquiry",steps:[
    ["Submissions","Check the original request, time received and attachments. Compare the email and business with existing records before creating a contact."],
    ["Tasks","Open the linked task. Check its source, confirm the owner and set a due date. Ask a manager to route an unassigned request."],
    ["Contacts","Confirm the contact and record the next action. Keep internal notes separate from merchant messages."]]},
  {area:"Records",title:"Work with a company",steps:[
    ["Companies","Search the legal name and DBA. Confirm the location and workspace steward before selecting a match. The steward is the record creator; it does not establish business ownership."],
    ["Contacts","Check the contact’s company links and role. If two businesses share an email, leave the association for review."],
    ["Pipeline","Open the existing opportunity and check the owner before making changes."]]},
  {area:"Inbox",title:"Send or log a reply",steps:[
    ["Conversations","Check the sender, recipient, channel and most recent message. Verify permission to contact the recipient."],
    ["Email","Review the thread before replying. Check the recorded acceptance or delivery result before retrying. If the result is pending or uncertain, inspect the receipt or ask for help; do not send again."],
    ["Log a call","For a phone conversation, record the outcome against the correct contact. Saving a call or internal note does not send a message."],
    ["Tasks","Schedule the next step. Leave the task open if delivery is uncertain."]]},
  {area:"Sales",title:"Move an opportunity",steps:[
    ["Pipeline","Find the opportunity by business and owner. Open the deal and check the current stage and supporting evidence."],
    ["Statements","If a statement is required, confirm the file is usable and the review is complete."],
    ["Pipeline","Choose the stage supported by the evidence. Confirm the changed stage and next action before leaving."]]},
  {area:"Merchants",title:"Onboard a merchant",steps:[
    ["Applications","Match the application to the winning opportunity. Check the owner, legal entity and missing documents."],
    ["Document vault","Confirm the files belong to this merchant. Use secure document requests for missing items."],
    ["Onboarding","Check for an existing handoff before starting another. Escalate ambiguous company, location or account matches to a manager; never infer an association from a shared email."],
    ["Accounts","Verify the merchant account and boarding status before marking the handoff complete."]]},
];

export function WorkflowHelp({role,openTour}:{role:string;openTour:()=>void}) {
  const [path]=useLocation();
  const current=activeDestination(role,path,useSearch());
  const links=new Map(libertyNavigation(role).flatMap(section=>section.items.map(item=>[item.label,item.href] as const)));
  return <Dialog>
    <DialogTrigger asChild><Button size="icon" variant="ghost" aria-label="Workflow guides and tour" title="Workflow guides and tour" data-testid="button-tour-help"><HelpCircle className="h-4 w-4"/></Button></DialogTrigger>
    <DialogContent className="crm-workflow-help max-h-[85dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>Workflow guides</DialogTitle>
        <DialogDescription>Guidance for this workflow, with links limited to your available workspaces. Confirm your team’s policy before taking an action.</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {workflowGuides.filter(guide=>guide.steps.some(([label])=>links.has(label))).map(guide=><details key={guide.area} open={guide.area===current.area} className="py-2">
          <summary className="cursor-pointer py-2 font-semibold">{guide.title}</summary>
          <p className="mb-3 text-xs text-muted-foreground">Version 2 · Content reviewed December 23, 2026 · Last approved review: pending · Content steward: {guide.area==="Merchants"?"Operations":guide.area==="Inbox"?"Customer service":"Sales operations"}.</p>
          <ol className="list-decimal space-y-3 pl-5 text-sm">{guide.steps.map(([label,copy],i)=>links.has(label)?
            <li key={i}><DialogClose asChild><Link href={links.get(label)!} className="inline-flex items-center gap-1 font-medium text-primary underline">{label}<ArrowUpRight size={14}/></Link></DialogClose>
              <p className="mt-1 text-muted-foreground">{copy}</p></li>:null)}</ol>
        </details>)}
      </div>
      <DialogClose asChild><Button onClick={openTour} variant="outline">Replay onboarding tour</Button></DialogClose>
    </DialogContent>
  </Dialog>;
}
