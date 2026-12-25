import {useEffect,useRef,type ReactNode} from 'react';
import {Card} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Sheet,SheetContent,SheetHeader,SheetTitle,SheetTrigger} from '@/components/ui/sheet';
import {useIsMobile} from '@/hooks/use-mobile';
import {cn} from '@/lib/utils';
/** Classes for the page around the panes. On a phone an open message covers the whole screen, like any mail app. */
export const inboxPage=(open:boolean)=>cn('crm-page crm-inbox-workspace flex flex-col !pt-2 max-md:!pb-0',open&&'max-md:!fixed max-md:!inset-0 max-md:!z-50 max-md:!m-0 max-md:!max-w-none max-md:!bg-card max-md:!p-0');
/** Filters and list tools. Hidden while one pane is visible and that pane is a message. */
export const inboxTools=(open:boolean)=>cn('!mb-2 !block shrink-0',open&&'max-lg:!hidden');
/** While a message covers the screen, what it covers cannot be reached by Tab or a screen reader. Alerts stay readable. */
function useCoverRest(container:React.RefObject<HTMLElement>,covering:boolean){
 useEffect(()=>{
  if(!covering)return;
  const held:Element[]=[];
  for(let node:Element|null|undefined=container.current?.closest('.crm-inbox-workspace');node&&node.parentElement&&node.id!=='root'&&node.parentElement!==document.body;node=node.parentElement){
   for(const other of Array.from(node.parentElement.children)){
    if(other===node||other.hasAttribute('inert')||other.matches('[role="region"],[aria-live],script,style'))continue;
    other.setAttribute('inert','');held.push(other);
   }
  }
  return()=>held.forEach(other=>other.removeAttribute('inert'));
 },[container,covering]);
}
/** Where one pane shows at a time, opening a message moves the keyboard and screen reader to it, and going back returns them to its row. */
function usePaneFocus(container:React.RefObject<HTMLElement>,open:boolean){
 const single=useRef(false),row=useRef<HTMLElement|null>(null);
 useEffect(()=>{
  const list=container.current?.querySelector<HTMLElement>('.crm-inbox-list'),reader=container.current?.querySelector<HTMLElement>('.crm-inbox-thread');
  if(!list||!reader)return;
  if(open){
   row.current=list.querySelector<HTMLElement>('[aria-current="true"]');
   single.current=getComputedStyle(list).display==='none';
   if(single.current)reader.focus({preventScroll:true});
   return;
  }
  if(!single.current)return;
  single.current=false;
  if(document.activeElement&&document.activeElement!==document.body&&!reader.contains(document.activeElement))return;
  if(row.current?.isConnected)row.current.focus();else list.focus({preventScroll:true});
 },[container,open]);
}
/** Full-height list, open message and linked record. Below 960 px of room one pane shows at a time; below 1080 px the record
 * opens from RecordSheet in the message toolbar instead. */
export function InboxPanes({open,list,reader,record}:{open:boolean;list:ReactNode;reader:ReactNode;record?:ReactNode}){
 const container=useRef<HTMLDivElement>(null),phone=useIsMobile();
 useCoverRest(container,open&&phone);usePaneFocus(container,open);
 const pane='flex min-h-0 min-w-0 flex-col overflow-hidden max-md:!rounded-none max-md:!border-0 max-md:!shadow-none';
 return <div ref={container} className={cn('crm-inbox-container min-h-0 min-w-0 flex-1',!open&&'max-md:-mx-3 max-md:!w-[calc(100%+1.5rem)] max-md:!max-w-none max-md:border-t')}>
  <div className={cn('crm-inbox-layout !gap-3 [grid-template-rows:minmax(0,1fr)]',open&&record?'[@container_(min-width:1080px)]:!grid-cols-[22rem_minmax(0,1fr)_17rem]':'[@container_(min-width:961px)]:!grid-cols-[22rem_minmax(0,1fr)]')}>
   <Card className={cn('crm-inbox-list !w-full !flex-auto focus:outline-none',pane,open&&'crm-inbox-list-selected')} data-testid="card-item-list" tabIndex={-1}>{list}</Card>
   <Card className={cn('crm-inbox-thread focus:outline-none',pane,!open&&'crm-inbox-thread-unselected')} data-testid="card-thread-panel" tabIndex={-1} role="region" aria-label="Open message">{reader}</Card>
   {open&&!!record&&<Card className="relative hidden min-h-0 overflow-y-auto p-4 [@container_(min-width:1080px)]:block" data-testid="card-record-panel">{record}</Card>}
  </div></div>;
}
/** The same record on narrower screens. */
export function RecordSheet({label='Contact',title,children}:{label?:string;title:string;children:ReactNode}){
 return <Sheet><SheetTrigger asChild><Button variant="outline" className="min-h-11 shrink-0 md:min-h-9 [@container_(min-width:1080px)]:hidden" data-testid="button-open-record">{label}</Button></SheetTrigger>
  <SheetContent side="right" className="w-[min(24rem,100vw)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]"><SheetHeader className="mb-4"><SheetTitle className="break-words pr-8">{title}</SheetTitle></SheetHeader>{children}</SheetContent></Sheet>;
}
/** Shown only while one pane is visible. */
export const backOnly='[@container_(min-width:961px)]:hidden';
