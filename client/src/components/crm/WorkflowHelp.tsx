import { Link, useLocation, useSearch } from "wouter";
import { HelpCircle, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { activeDestination, libertyNavigation } from "@/lib/liberty-navigation";

export const workflowGuides = [
  {owner:"Matt",area:"Work",title:"Handle an inquiry",steps:[
    ["Submissions","Read the request and its attachments. Look for the same email or business before you add a contact."],
    ["Tasks","Open the linked task, check who owns it and set a due date. Ask a manager to assign one with no owner."],
    ["Contacts","Check the contact and record the next step. Notes stay inside Liberty; messages go to the merchant."]]},
  {owner:"Matt",area:"Records",title:"Work with a company",steps:[
    ["Companies","Search the legal name and the trading name. Check the location and the owner before you pick a match."],
    ["Contacts","Check which companies the contact is linked to. If two businesses share an email, ask a manager before you link them."],
    ["Pipeline","Open the deal that is already there and check who owns it before you change it."]]},
  {owner:"Matt",area:"Inbox",title:"Send or log a reply",steps:[
    ["Conversations","Read the last message, and check that you may contact this person."],
    ["Email","Read the whole thread before you reply. If you are not sure an email went out, ask for help. Do not send it again."],
    ["Log a call","Record how the call went on the right contact. Logging a call sends nothing."],
    ["Tasks","Set the next step. Leave the task open if you are not sure the message arrived."]]},
  {owner:"Matt",area:"Sales",title:"Move an opportunity",steps:[
    ["Pipeline","Find the deal by business or owner, open it and check its stage."],
    ["Statement Analysis","If the deal needs a statement, check that the file opens and its review is finished."],
    ["Pipeline","Move the deal to its new stage and set the next step."]]},
  {owner:"Matt",area:"Merchants",title:"Onboard a merchant",steps:[
    ["Applications","Match the application to the won deal. Check the owner, legal name and missing documents."],
    ["Document vault","Check that the files belong to this merchant. Ask for missing ones with a secure document request."],
    ["Underwriting","Check the risk, the business details and the financials, then approve or decline. Nothing goes to the processor until Liberty approves."],
    ["Onboarding","Check whether onboarding has already started. If you are not sure which company or location it is, ask a manager."],
    ["Accounts","Check the merchant account and its boarding status before you mark onboarding finished."]]},
];

export function WorkflowHelp({role,openTour}:{role:string;openTour:()=>void}) {
  const [path]=useLocation();
  const current=activeDestination(role,path,useSearch());
  const links=new Map(libertyNavigation(role).flatMap(section=>section.items.map(item=>[item.label,item.href] as const)));
  return <Dialog>
    <DialogTrigger asChild><Button size="icon" variant="ghost" aria-label="Workflow guides and tour" title="Workflow guides and tour" data-testid="button-tour-help"><HelpCircle className="h-4 w-4"/></Button></DialogTrigger>
    <DialogContent className="crm-workflow-help max-h-[85dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>Workflow guides</DialogTitle>
        <DialogDescription>Short steps for common jobs. Each link opens the page.</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {workflowGuides.filter(guide=>guide.steps.some(([label])=>links.has(label))).map(guide=><details key={guide.area} open={guide.area===current.area} className="py-2">
          <summary className="flex min-h-11 cursor-pointer list-item items-center py-2.5 font-semibold">{guide.title}</summary>
          <ol className="list-decimal space-y-3 pl-5 text-sm">{guide.steps.map(([label,copy],i)=>links.has(label)?
            <li key={i}><DialogClose asChild><Link href={links.get(label)!} className="inline-flex min-h-11 items-center gap-1 font-medium sm:min-h-0 text-primary underline">{label}<ArrowUpRight size={14}/></Link></DialogClose>
              <p className="mt-1 text-muted-foreground">{copy}</p></li>:null)}</ol>
          <p className="mt-3 text-xs text-muted-foreground">Guide owner: {guide.owner} · Version 4 · Updated December 25, 2026.</p>
        </details>)}
      </div>
      <DialogClose asChild><Button onClick={openTour} variant="outline">Replay tour</Button></DialogClose>
    </DialogContent>
  </Dialog>;
}
