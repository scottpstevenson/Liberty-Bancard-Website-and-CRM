/** Compatibility projection for route audits. Rendering and breadcrumbs use the same underlying tree. */
import {libertyNavigation, activeDestination} from "./liberty-navigation";
export type SidebarRole="admin"|"manager"|"agent";
const roles:SidebarRole[]=["admin","manager","agent"];
export interface SidebarEntry {
  id:string;label:string;href:Partial<Record<SidebarRole,string>>;
  status:"activated"|"legacy";legacyHref?:Partial<Record<SidebarRole,string>>;blocker?:string;
  matches:(path:string)=>boolean;
}
export function activeSidebarId(role:string,location:string){
  const [path,search=""]=location.split("#")[0].split("?");
  return activeDestination(role,path,search).area?.toLowerCase()??null;
}
export const EMPLOYEE_SIDEBAR_ORDER=libertyNavigation("admin").map(area=>area.name);
export const employeeSidebarEntries:SidebarEntry[]=EMPLOYEE_SIDEBAR_ORDER.map(label=>{
  const id=label.toLowerCase();
  const href:SidebarEntry["href"]={};
  for(const role of roles){
    const first=libertyNavigation(role).find(area=>area.name===label)?.items[0];
    if(first)href[role]=first.href;
  }
  return {id,label,href,status:"activated",matches:path=>roles.some(role=>activeSidebarId(role,path)===id)};
});
export interface ResolvedSidebarItem {entry:SidebarEntry;href:string;legacy:boolean}
export function employeeSidebarFor(role:string):ResolvedSidebarItem[]{
  if(!roles.includes(role as SidebarRole))return [];
  return employeeSidebarEntries.flatMap(entry=>{
    const href=entry.href[role as SidebarRole];
    return href?[{entry,href,legacy:false}]:[];
  });
}
