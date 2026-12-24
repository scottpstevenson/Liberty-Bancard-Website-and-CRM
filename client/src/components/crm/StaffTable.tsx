import {Children,cloneElement,forwardRef,isValidElement,useRef,type ReactNode,type ComponentProps} from 'react';
import {Table,TableHead,TableCell,TableRow} from '@/components/ui/table';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {DropdownMenu} from '@/components/ui/dropdown-menu';
import {Button} from '@/components/ui/button';
import {useScrollOverflow} from '@/hooks/use-scroll-cue';
function text(node:ReactNode):string{return Children.toArray(node).map(n=>typeof n==='string'||typeof n==='number'?String(n):isValidElement<{children?:ReactNode}>(n)?text(n.props.children):'').join(' ').trim()}
/** Plain words only: a cell holding links, badges or controls keeps its own markup. */
function plainText(node:ReactNode):string|null{const parts=Children.toArray(node);return parts.length>0&&parts.every(n=>typeof n==='string'||typeof n==='number')?parts.join('').trim()||null:null}
/** A cell that already is one menu needs no second disclosure around it. */
function isMenu(node:ReactNode){const parts=Children.toArray(node);return parts.length===1&&isValidElement(parts[0])&&parts[0].type===DropdownMenu}
export function RowActions({children}:{children:ReactNode}){return <Popover><PopoverTrigger asChild><Button variant="outline" size="sm" aria-label="Record actions">Actions</Button></PopoverTrigger><PopoverContent className="crm-row-action-panel w-auto max-w-[90vw]" align="end" onClick={e=>e.stopPropagation()}><div className="flex flex-wrap items-center gap-2">{children}</div></PopoverContent></Popover>}
/** Shared native-table projection: same cells and commands, labelled phone cards and a single row-action disclosure.
 * The table is as wide as its container. Plain text is held to two lines with the full words in `title`; the sideways
 * cue and the extra tab stop exist only while columns are really hidden. */
export const StaffTable=forwardRef<HTMLTableElement,ComponentProps<typeof Table> & {singleAction?:boolean}>(function StaffTable({children,className,singleAction=false,...props},ref){
 const scroller=useRef<HTMLDivElement>(null),overflow=useScrollOverflow(scroller);
 const labels:string[]=[];
 function census(n:ReactNode){Children.forEach(n,c=>{if(!isValidElement<{children?:ReactNode}>(c))return;if(c.type===TableHead||c.type==='th')labels.push(text(c.props.children));else census(c.props.children)})}census(children);
 function project(n:ReactNode):ReactNode{return Children.map(n,c=>{
  if(!isValidElement<{children?:ReactNode;colSpan?:number;className?:string;'data-column'?:string}>(c))return c;
  if(c.type===TableRow||c.type==='tr'){
   const cells=Children.toArray(c.props.children);if(cells.length!==labels.length||cells.some(x=>isValidElement<{colSpan?:number}>(x)&&x.props.colSpan))return c;
   return cloneElement(c,{},cells.map((cell,i)=>{
    if(!isValidElement<any>(cell))return cell;const label=labels[i],column=cell.props['data-column']??label.toLowerCase().replaceAll(' ','-');
    const body=cell.type===TableCell||cell.type==='td',words=body?plainText(cell.props.children):null;
    return cloneElement(cell,{'data-label':label,'data-column':column},body&&label==='Actions'&&!singleAction&&!isMenu(cell.props.children)?<RowActions>{cell.props.children}</RowActions>:words?<span className="crm-cell-text" title={words}>{words}</span>:cell.props.children);
   }));
  }
  return cloneElement(c,{},project(c.props.children));
 })}
 return <div ref={scroller} className="crm-staff-table" role="region" aria-label={props['aria-label']??'Record list'} tabIndex={overflow.x?0:undefined} data-overflow={overflow.x||undefined}>{overflow.x&&<p className="crm-table-scroll-cue">Scroll sideways for more columns →</p>}<Table {...props} ref={ref} className={'crm-record-table '+(className??'')}>{project(children)}</Table></div>;
});
