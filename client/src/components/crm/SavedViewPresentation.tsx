import {StaffTable} from "./StaffTable";
import {Children,cloneElement,isValidElement,type ReactNode,type ComponentProps} from 'react';
import {Table,TableRow,TableHead} from '@/components/ui/table';
import {CrmDataTable} from './CrmPresentation';
import {useSavedViewLayout} from '@/hooks/use-saved-view-layout';
import {savedColumnIndices,workspaceColumnSlots} from '@shared/saved-view-presentation';
/** Projects already-rendered cells rather than duplicating the workspaces' complex action/permission markup. */
export function projectSavedTable(node:ReactNode,entity:string,columns:string[],sorts:Array<{field:string;direction:'asc'|'desc'}>=[]):ReactNode{
 if(!isValidElement<{children?:ReactNode;colSpan?:number;className?:string}>(node))return node;
 const children=Children.toArray(node.props.children);
 if(node.type==='tr'||node.type===TableRow){
  if(children.length===1&&isValidElement<{colSpan?:number}>(children[0])&&children[0].props.colSpan){
   return cloneElement(node,{},cloneElement(children[0],{colSpan:savedColumnIndices(entity,columns).length}));
  }
  if(children.length===(workspaceColumnSlots[entity]?.length??-1)){
   return cloneElement(node,{},savedColumnIndices(entity,columns).map(i=>{
    const cell=children[i];
    if(!isValidElement<{className?:string;'aria-sort'?:'ascending'|'descending'|'none'|'other'}>(cell))return cell;
    const header=cell.type==='th'||cell.type===TableHead,key=workspaceColumnSlots[entity][i],sort=sorts[0];
    return cloneElement(cell,{key:String(i),...(header?{'aria-sort':sort?.field===key?(sort.direction==='asc'?'ascending':'descending'):undefined}:{}),
     ...(columns.length?{className:cell.props.className?.replace(/\bhidden\b|\b(?:sm|md|lg|xl):table-cell\b/g,'')}:{} )});
   }));
  }
 }
 if(!children.length)return node;
 return cloneElement(node,{},children.map(child=>projectSavedTable(child,entity,columns,sorts)));
}
export function SavedViewTable({entity,native=false,children,...props}:ComponentProps<typeof Table>&{entity:string;native?:boolean}){
 const layout=useSavedViewLayout(entity),content=Children.map(children,child=>projectSavedTable(child,entity,layout.columns,layout.sorts));
 return native?<table {...props}>{content}</table>:<StaffTable {...props}>{content}</StaffTable>;
}
export function SavedContactsTable(props:ComponentProps<typeof CrmDataTable<any>>){
 const layout=useSavedViewLayout('contact'),indices=savedColumnIndices('contact',layout.columns);
 const sort=layout.sorts[0],sortIndex=sort?workspaceColumnSlots.contact.indexOf(sort.field):-1;
 return <CrmDataTable {...props} sortedColumn={sortIndex>=0?props.columns[sortIndex]?.id:props.sortedColumn} sortDirection={sort?.direction??props.sortDirection} columns={indices.map(i=>({...props.columns[i],sortable:i===sortIndex||props.columns[i]?.sortable})).filter(c=>c.id!==undefined)} mobileCard={layout.columns.length?undefined:props.mobileCard}/>;
}

export function SavedDealsTable(props:ComponentProps<typeof CrmDataTable<any>>){
 const layout=useSavedViewLayout('deal'),indices=savedColumnIndices('deal',layout.columns);
 const sort=layout.sorts[0],sortIndex=sort?workspaceColumnSlots.deal.indexOf(sort.field):-1;
 return <CrmDataTable {...props} sortedColumn={sortIndex>=0?props.columns[sortIndex]?.id:props.sortedColumn} sortDirection={sort?.direction??props.sortDirection} columns={indices.map(i=>({...props.columns[i],sortable:i===sortIndex||props.columns[i]?.sortable})).filter(c=>c.id!==undefined)} mobileCard={props.mobileCard}/>;
}
