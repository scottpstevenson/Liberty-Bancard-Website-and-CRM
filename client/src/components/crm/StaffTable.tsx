import {Children,cloneElement,forwardRef,isValidElement,type ReactNode,type ComponentProps} from 'react';
import {Table,TableHead,TableCell,TableRow} from '@/components/ui/table';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {Button} from '@/components/ui/button';
function text(node:ReactNode):string{return Children.toArray(node).map(n=>typeof n==='string'||typeof n==='number'?String(n):isValidElement<{children?:ReactNode}>(n)?text(n.props.children):'').join(' ').trim()}
export function RowActions({children}:{children:ReactNode}){return <Popover><PopoverTrigger asChild><Button variant="outline" size="sm" aria-label="Record actions">Actions</Button></PopoverTrigger><PopoverContent className="crm-row-action-panel w-auto max-w-[90vw]" align="end" onClick={e=>e.stopPropagation()}><div className="flex flex-wrap items-center gap-2">{children}</div></PopoverContent></Popover>}
/** Shared native-table projection: same cells and commands, labelled phone cards and a single row-action disclosure. */
export const StaffTable=forwardRef<HTMLTableElement,ComponentProps<typeof Table> & {singleAction?:boolean}>(function StaffTable({children,className,singleAction=false,...props},ref){
 const labels:string[]=[];
 function census(n:ReactNode){Children.forEach(n,c=>{if(!isValidElement<{children?:ReactNode}>(c))return;if(c.type===TableHead||c.type==='th')labels.push(text(c.props.children));else census(c.props.children)})}census(children);
 function project(n:ReactNode):ReactNode{return Children.map(n,c=>{
  if(!isValidElement<{children?:ReactNode;colSpan?:number;className?:string;'data-column'?:string}>(c))return c;
  if(c.type===TableRow||c.type==='tr'){
   const cells=Children.toArray(c.props.children);if(cells.length!==labels.length||cells.some(x=>isValidElement<{colSpan?:number}>(x)&&x.props.colSpan))return c;
   return cloneElement(c,{},cells.map((cell,i)=>{
    if(!isValidElement<any>(cell))return cell;const label=labels[i],column=cell.props['data-column']??label.toLowerCase().replaceAll(' ','-');
    return cloneElement(cell,{'data-label':label,'data-column':column},(cell.type===TableCell||cell.type==='td')&&label==='Actions'&&!singleAction?<RowActions>{cell.props.children}</RowActions>:cell.props.children);
   }));
  }
  return cloneElement(c,{},project(c.props.children));
 })}
 return <div className="crm-staff-table" role="region" aria-label={props['aria-label']??'Record list; scroll horizontally for additional columns'} tabIndex={0}><p className="crm-table-scroll-cue">Scroll sideways for additional columns →</p><Table {...props} ref={ref} className={'crm-record-table '+(className??'')}>{project(children)}</Table></div>;
});
