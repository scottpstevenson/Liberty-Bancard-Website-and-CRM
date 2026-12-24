import type {ReactNode} from 'react';
import {Card} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Sheet,SheetContent,SheetHeader,SheetTitle,SheetTrigger} from '@/components/ui/sheet';
import {cn} from '@/lib/utils';
/** Full-height list, open message and linked record. Below 960 px of room one pane shows at a time; below 1080 px the record
 * opens from RecordSheet in the message header instead. */
export function InboxPanes({open,list,reader,record}:{open:boolean;list:ReactNode;reader:ReactNode;record?:ReactNode}){
 return <div className="crm-inbox-container min-h-0 min-w-0 flex-1">
  <div className={cn('crm-inbox-layout !gap-3 [grid-template-rows:minmax(0,1fr)]',open&&record!==undefined?'[@container_(min-width:1080px)]:!grid-cols-[20rem_minmax(0,1fr)_17rem]':'[@container_(min-width:1080px)]:!grid-cols-[20rem_minmax(0,1fr)]')}>
   <Card className={cn('crm-inbox-list flex min-h-0 min-w-0 flex-col overflow-hidden',open&&'crm-inbox-list-selected')} data-testid="card-item-list">{list}</Card>
   <Card className={cn('crm-inbox-thread flex min-h-0 min-w-0 flex-col overflow-hidden',!open&&'crm-inbox-thread-unselected')} data-testid="card-thread-panel">{reader}</Card>
   {open&&record!==undefined&&<Card className="hidden min-h-0 overflow-y-auto p-4 [@container_(min-width:1080px)]:block" data-testid="card-record-panel">{record}</Card>}
  </div></div>;
}
/** The same record on narrower screens. */
export function RecordSheet({label='Record',title,children}:{label?:string;title:string;children:ReactNode}){
 return <Sheet><SheetTrigger asChild><Button variant="outline" className="min-h-11 shrink-0 [@container_(min-width:1080px)]:hidden" data-testid="button-open-record">{label}</Button></SheetTrigger>
  <SheetContent side="right" className="w-[min(24rem,100vw)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]"><SheetHeader className="mb-4"><SheetTitle className="break-words pr-8">{title}</SheetTitle></SheetHeader>{children}</SheetContent></Sheet>;
}
/** Shown only while one pane is visible. */
export const backOnly='[@container_(min-width:961px)]:hidden';
