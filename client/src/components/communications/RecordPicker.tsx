import {useEffect,useState} from 'react';
import {Building2,ChevronsUpDown,UserRound,X} from 'lucide-react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {cn} from '@/lib/utils';
export type RecordChoice={id:number;name:string;email?:string|null};
type Kind='contact'|'company';
const contactName=(row:any)=>[row.firstName,row.lastName].filter(Boolean).join(' ')||row.companyName||row.email||'Unnamed contact';
async function searchRecords(kind:Kind,text:string,signal?:AbortSignal):Promise<Array<RecordChoice&{detail:string}>>{
 if(kind==='contact'){
  const body=await (await apiRequest('GET','/api/contacts?'+new URLSearchParams({search:text,limit:'8',offset:'0'}),undefined,undefined,signal)).json();
  if(!Array.isArray(body?.data))throw new Error('Contact search returned an invalid result');
  return body.data.map((row:any)=>({id:row.id,name:contactName(row),email:row.email??null,detail:[row.companyName!==contactName(row)&&row.companyName,row.email].filter(Boolean).join(' · ')}));
 }
 const body=await (await apiRequest('GET','/api/companies/search?'+new URLSearchParams({q:text,limit:'8'}),undefined,undefined,signal)).json();
 const rows=Array.isArray(body)?body:body?.items;
 if(!Array.isArray(rows))throw new Error('Company search returned an invalid result');
 return rows.map((row:any)=>({id:row.id,name:row.dba||row.legalName||'Unnamed company',detail:row.dba&&row.legalName&&row.dba!==row.legalName?row.legalName:''}));
}
async function readRecord(kind:Kind,id:number,signal?:AbortSignal):Promise<RecordChoice>{
 const row=await (await apiRequest('GET',`/api/${kind==='contact'?'contacts':'companies'}/${id}`,undefined,undefined,signal)).json();
 return kind==='contact'?{id,name:contactName(row),email:row.email??null}:{id,name:row.dba||row.legalName||'Unnamed company'};
}
/** Search and choose one contact or company the reader may open. No typed record numbers. */
export function RecordPicker({kind,value,onSelect,label,placeholder,testId,className,disabled}:{
 kind:Kind;value:number|undefined;onSelect:(value:RecordChoice|null)=>void;label:string;placeholder:string;testId:string;className?:string;disabled?:boolean;
}){
 const [open,setOpen]=useState(false),[text,setText]=useState(''),[search,setSearch]=useState('');
 useEffect(()=>{const timer=setTimeout(()=>setSearch(text.trim()),250);return()=>clearTimeout(timer);},[text]);
 const selected=useCrmQuery<RecordChoice>({queryKey:['record-choice',kind,value],enabled:!!value,staleTime:300_000,queryFn:({signal})=>readRecord(kind,value!,signal)});
 const results=useCrmQuery({queryKey:['record-search',kind,search],enabled:open,staleTime:30_000,queryFn:({signal})=>searchRecords(kind,search,signal)});
 const Icon=kind==='contact'?UserRound:Building2,many=kind==='contact'?'contacts':'companies';
 const shown=value?(selected.data?.name??(selected.isError?`${kind==='contact'?'Contact':'Company'} unavailable`:'Loading…')):placeholder;
 return <div className={cn('min-w-0',className)}>
  <span className="mb-1 block text-sm font-medium" id={`${testId}-label`}>{label}</span>
  <div className="flex min-w-0 gap-1">
   <Popover open={open} onOpenChange={next=>{setOpen(next);if(!next)setText('');}}>
    <PopoverTrigger asChild><Button type="button" variant="outline" disabled={disabled} aria-labelledby={`${testId}-label ${testId}-value`} className="min-h-11 min-w-0 flex-1 justify-between gap-2 px-3 font-normal" data-testid={testId}>
     <span className="flex min-w-0 items-center gap-2"><Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true"/><span id={`${testId}-value`} className={cn('truncate',!value&&'text-muted-foreground')}>{shown}</span></span>
     <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true"/></Button></PopoverTrigger>
    <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] p-2">
     <Input autoFocus value={text} maxLength={100} onChange={event=>setText(event.target.value)} aria-label={`Search ${many}`} placeholder={`Search ${many}`} className="min-h-11 text-base md:text-sm" data-testid={`${testId}-search`}/>
     <div className="mt-2 max-h-64 overflow-y-auto" aria-live="polite">
      {results.isError?<p role="alert" className="p-2 text-sm">Search did not work. <button type="button" className="underline" onClick={()=>void results.refetch()}>Try again</button></p>
       :results.isPending?<p role="status" className="p-2 text-sm text-muted-foreground">Searching…</p>
       :!results.data.length?<p role="status" className="p-2 text-sm text-muted-foreground">No {many} found.</p>
       :<ul>{results.data.map(row=><li key={row.id}><button type="button" data-testid={`${testId}-option-${row.id}`} onClick={()=>{onSelect({id:row.id,name:row.name,email:row.email});setOpen(false);setText('');}}
         className="block min-h-11 w-full rounded-md px-2 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"><span className="block truncate text-sm font-medium">{row.name}</span>{row.detail&&<span className="block truncate text-xs text-muted-foreground">{row.detail}</span>}</button></li>)}</ul>}
     </div>
    </PopoverContent>
   </Popover>
   {!!value&&!disabled&&<Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Clear ${label.toLowerCase()}`} data-testid={`${testId}-clear`} onClick={()=>onSelect(null)}><X className="size-4" aria-hidden="true"/></Button>}
  </div>
 </div>;
}
