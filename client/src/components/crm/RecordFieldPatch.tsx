import {useId} from 'react';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
export type PatchFields=Record<string,{label:string;max?:number;options?:readonly string[]}>;
/** Several fields at once: tick a field to change it, leave the rest alone. A ticked field left blank is cleared on purpose. */
export function RecordFieldPatch({fields,patch,onChange,disabled,id}:{fields:PatchFields;patch:Record<string,string>;onChange:(patch:Record<string,string>)=>void;disabled?:boolean;id?:string}){
 const base=useId();
 return <fieldset id={id} disabled={disabled} className="space-y-3"><legend className="mb-2 text-sm font-medium">Tick each field you want to change</legend>
  {Object.entries(fields).map(([key,field])=>{const on=key in patch,inputId=`${base}-${key}`,set=(value:string)=>onChange({...patch,[key]:value});
   return <div key={key} className="space-y-1.5"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="!min-h-0 h-4 w-4 shrink-0" data-change-field={key} checked={on} onChange={event=>{if(event.target.checked)set('');else{const {[key]:_removed,...rest}=patch;onChange(rest)}}}/>{field.label}</label>
    {on&&(field.options?<select id={inputId} aria-label={`New ${field.label.toLowerCase()}`} data-change-value={key} className="h-11 w-full rounded-md border bg-background px-3 text-sm" value={patch[key]} onChange={event=>set(event.target.value)}><option value="">Choose…</option>{field.options.map(option=><option key={option} value={option}>{option.charAt(0).toUpperCase()+option.slice(1)}</option>)}</select>
     :field.max&&field.max>1000?<Textarea id={inputId} aria-label={`New ${field.label.toLowerCase()}`} data-change-value={key} rows={4} maxLength={field.max} value={patch[key]} onChange={event=>set(event.target.value)}/>
     :<Input id={inputId} aria-label={`New ${field.label.toLowerCase()}`} data-change-value={key} maxLength={field.max} value={patch[key]} onChange={event=>set(event.target.value)}/>)}</div>})}
 </fieldset>;
}
/** Nothing ticked, or a choice left open. */
export const patchIncomplete=(fields:PatchFields,patch:Record<string,string>)=>!Object.keys(patch).length||Object.entries(patch).some(([key,value])=>!!fields[key]?.options&&!value);
