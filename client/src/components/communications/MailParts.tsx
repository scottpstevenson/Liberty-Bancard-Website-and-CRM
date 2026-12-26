import {useEffect,useState,type ReactNode} from 'react';
import {Link} from 'wouter';
import {ArrowLeft,ChevronDown,Mail} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {groupMail,groupPreview,mailTime,mailTimeFull,type MailRowData,type MailSender} from '@/lib/mail-format';
import {plural} from '@shared/crm-format';
import {cn} from '@/lib/utils';
import {backOnly} from './InboxPanes';

/** One message in a list: who, what, the first line, when, and whether it is new. */
export interface MailRow extends MailRowData {
 /** A short word or icon that changes what the reader does next, for example "Bounce". */
 tag?:ReactNode;
 /** The sender's company, beside the name. */
 org?:string|null;
 href?:string;testId?:string;blocked?:string;
 /** The same person's other messages, when this line stands for all of them. */
 earlier?:MailRow[];
}
const Dot=({unread}:{unread:boolean})=>unread?<span className="absolute left-1.5 top-[1.15rem] size-2 rounded-full bg-primary" aria-hidden="true"/>:null;
const Time=({at,unread,className}:{at:string|null;unread:boolean;className?:string})=><time className={cn('shrink-0 text-xs tabular-nums text-muted-foreground',unread&&'font-semibold text-foreground',className)} dateTime={at??undefined} title={mailTimeFull(at)}>{mailTime(at)||'No time'}</time>;
const rowClass=(selected:boolean)=>cn('relative block min-h-11 w-full min-w-0 py-2.5 pl-5 pr-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',selected&&'bg-primary/10 hover:bg-primary/10');
function Lines({row,wide}:{row:MailRow;wide:boolean}){
 const subject=<span className={cn('text-sm text-foreground',row.unread&&'font-semibold')}>{row.subject}</span>;
 return <span className={cn('block min-w-0',wide&&'md:grid md:grid-cols-[13rem_minmax(0,1fr)_auto] md:items-baseline md:gap-4')}>
  <span className="flex min-w-0 items-baseline gap-2">
   <span className={cn('min-w-0 flex-1 truncate text-[15px] leading-5 md:text-sm',row.unread?'font-semibold':'font-medium')}>{row.unread&&<span className="sr-only">Unread, </span>}{row.sender}{row.org&&row.org!==row.sender&&<span className="font-normal text-muted-foreground"> {row.org}</span>}</span>
   {(row.ids?.length??0)>1&&<span className="shrink-0 rounded-full bg-muted px-1.5 text-xs leading-5 tabular-nums text-muted-foreground" data-testid="mail-conversation-count">{row.ids!.length}<span className="sr-only"> messages</span></span>}
   <Time at={row.at} unread={row.unread} className={wide?'md:hidden':undefined}/>
  </span>
  <span className={cn('mt-0.5 block min-w-0',wide&&'md:mt-0 md:flex md:items-baseline md:gap-2')}>
   <span className={cn('flex min-w-0 items-center gap-2',wide&&'md:shrink-0 md:max-w-[60%]')}><span className="min-w-0 flex-1 truncate leading-5">{subject}</span>{row.tag}</span>
   {(wide||row.blocked||row.preview)&&<span className={cn('mt-0.5 block min-w-0 truncate text-[13px] leading-5 text-muted-foreground',wide&&'md:mt-0 md:flex-1')}>{row.blocked??row.preview}</span>}
  </span>
  {wide&&<Time at={row.at} unread={row.unread} className="hidden min-w-14 text-right md:block"/>}
 </span>;
}
function Row({row,selected,onOpen,wide}:{row:MailRow;selected:boolean;onOpen?:(id:string)=>void;wide:boolean}){
 const body=<><Dot unread={row.unread}/><Lines row={row} wide={wide}/></>;
 if(row.href)return <Link href={row.href} className={rowClass(selected)} data-testid={row.testId}>{body}</Link>;
 return <button type="button" className={cn(rowClass(selected),row.blocked&&'cursor-not-allowed hover:bg-transparent')} aria-current={selected?'true':undefined} aria-disabled={row.blocked?true:undefined}
  data-open-state={row.blocked?'unmapped':'openable'} data-testid={row.testId} onClick={row.blocked?undefined:()=>onOpen?.(row.id)}>{body}</button>;
}
/** One person's line, and under it a button that lists their other messages so each one can be opened. */
function PersonLine({row,selected,onOpen,wide}:{row:MailRow;selected:string;onOpen?:(id:string)=>void;wide:boolean}){
 const earlier=row.earlier??[],[shown,setShown]=useState<boolean|null>(null),open=shown??earlier.some(item=>item.id===selected);
 const unread=earlier.filter(item=>item.unread).length;
 return <>
  <Row row={row} selected={(row.ids??[row.id]).includes(selected)} onOpen={onOpen} wide={wide}/>
  {earlier.length>0&&<button type="button" aria-expanded={open} className="flex min-h-11 w-full items-center gap-1 px-4 pl-7 text-left text-sm font-medium text-primary hover:bg-muted/50 md:min-h-9" onClick={()=>setShown(!open)} data-testid={`mail-earlier-${row.id}`}>
   <span>{open?'Hide':'Show'} {plural(earlier.length,'earlier message')}<span className="sr-only"> from {row.sender}</span>{unread>0&&`, ${unread} unread`}</span><ChevronDown className={cn('size-3.5 transition-transform motion-reduce:transition-none',open&&'rotate-180')} aria-hidden="true"/></button>}
  {open&&earlier.length>0&&<ul className="divide-y border-t bg-muted/30 pl-4" aria-label={`Earlier messages from ${row.sender}`}>{earlier.map(item=><li key={item.id} className="relative"><Row row={item} selected={item.id===selected} onOpen={onOpen} wide={wide}/></li>)}</ul>}
 </>;
}
/** The message list. The same automated alert, repeated on one day, folds into one row that opens to show every message. */
export function MailList({rows,selected='',onOpen,label,wide=false}:{rows:MailRow[];selected?:string;onOpen?:(id:string)=>void;label:string;wide?:boolean}){
 const [opened,setOpened]=useState<Record<string,boolean>>({});
 return <ul className="divide-y" aria-label={label}>{groupMail(rows).map(entry=>{
  if(entry.kind==='one')return <li key={entry.row.id} className="relative"><PersonLine row={entry.row} selected={selected} onOpen={onOpen} wide={wide}/></li>;
  const first=entry.rows[0],holds=entry.rows.some(row=>row.id===selected),open=opened[entry.id]??holds;
  return <li key={entry.id} className="relative" data-testid="mail-group">
   <button type="button" aria-expanded={open} className={rowClass(false)} onClick={()=>setOpened(now=>({...now,[entry.id]:!open}))}>
    <Dot unread={entry.unread>0}/>
    <Lines wide={wide} row={{...first,unread:entry.unread>0,preview:groupPreview(entry.rows),tag:<span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 text-xs font-medium leading-5 text-foreground">
     {entry.rows.length}<span className="sr-only"> {plural(entry.rows.length,'message').replace(/^\S+ /,'')}, {entry.unread} unread</span><ChevronDown className={cn('size-3.5 transition-transform motion-reduce:transition-none',open&&'rotate-180')} aria-hidden="true"/></span>}}/>
   </button>
   {open&&<ul className="divide-y border-t bg-muted/30 pl-4" aria-label={`${first.subject}, ${plural(entry.rows.length,'message')}`}>{entry.rows.map(row=><li key={row.id} className="relative"><Row row={{...row,sender:row.preview.split(', ')[0]||row.sender,subject:row.preview.split(', ').slice(1).join(', ')||row.subject,preview:'',org:null,tag:null}} selected={row.id===selected} onOpen={onOpen} wide={wide}/></li>)}</ul>}
  </li>;
 })}</ul>;
}
export function MailTag({children,tone='quiet'}:{children:ReactNode;tone?:'quiet'|'problem'|'good'}){
 return <span className={cn('inline-flex shrink-0 items-center gap-1 rounded px-1.5 text-xs font-medium leading-5',tone==='problem'?'bg-destructive/10 text-destructive':tone==='good'?'bg-primary/10 text-primary':'bg-muted text-muted-foreground')}>{children}</span>;
}
/** Back and the actions for the open message. It stays put while the message scrolls. */
export function MessageToolbar({onBack,backTestId,children}:{onBack:()=>void;backTestId?:string;children?:ReactNode}){
 return <div className="flex shrink-0 items-center gap-2 border-b bg-card px-2 py-1.5 max-md:pt-[max(0.375rem,env(safe-area-inset-top))] md:px-4" role="group" aria-label="Message actions">
  <Button type="button" variant="ghost" className={cn('min-h-11 gap-1.5 px-2 md:min-h-9',backOnly)} onClick={onBack} aria-label="Back to messages" data-testid={backTestId}><ArrowLeft className="size-5" aria-hidden="true"/><span className="max-[359px]:sr-only">Back</span></Button>
  <div className="ml-auto flex min-w-0 items-center gap-2 [@container_(min-width:961px)]:ml-0">{children}</div>
 </div>;
}
/** Subject, then who sent it, their address and when. */
export function MessageHeading({subject,sender,at,children}:{subject:string;sender:MailSender;at:string|null;children?:ReactNode}){
 return <header className="pb-4">
  <h2 className="max-w-[60ch] break-words text-xl font-semibold leading-snug text-foreground">{subject}</h2>
  <div className="mt-3 flex items-start gap-3">
   <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary" aria-hidden="true">{sender.initials}</span>
   <div className="min-w-0 flex-1 sm:flex sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-4">
    <div className="min-w-0"><p className="break-words text-[15px] font-semibold leading-5">{sender.name}</p>
     {sender.address&&sender.address!==sender.name&&<p className="break-all text-sm text-muted-foreground">{sender.address}</p>}</div>
    <time className="text-sm text-muted-foreground" dateTime={at??undefined}>{mailTimeFull(at)}</time>
   </div>
  </div>
  {children}
 </header>;
}
/** Comfortable reading size and line length for message text. */
export const messageText='max-w-[68ch] whitespace-pre-wrap break-words text-base leading-relaxed [overflow-wrap:anywhere] md:text-[15px]';
export function NothingOpen({children='Select a message to read it.'}:{children?:ReactNode}){
 return <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground"><Mail className="size-9 rounded-lg bg-muted p-2" aria-hidden="true"/>{children}</div>;
}
/** Moves to the reply box when it opens, wherever the reader had scrolled. */
export function useReplyFocus(open:boolean,id:string){
 useEffect(()=>{if(!open)return;const box=document.getElementById(id);box?.scrollIntoView({block:'center'});box?.focus({preventScroll:true});},[open,id]);
}
