import {useState,useEffect,useRef} from "react";
import {Link,useLocation,useSearch} from "wouter";
import {House,ListChecks,Inbox,ContactRound,ChartNoAxesCombined,Megaphone,Handshake,Store,Headphones,Wallet,ChartColumn,BookOpen,Settings,ChevronDown,Search} from "lucide-react";
import {useSidebar} from "@/components/ui/sidebar";
import {activeDestination,libertyNavigation} from "@/lib/liberty-navigation";

const icons:Record<string,typeof House>={Home:House,Work:ListChecks,Inbox,Records:ContactRound,Sales:ChartNoAxesCombined,Marketing:Megaphone,Partners:Handshake,Merchants:Store,Service:Headphones,Finance:Wallet,Reports:ChartColumn,Resources:BookOpen,Settings};

export function LibertyNavigation({role,sms,overdue}:{role:string;sms:number|null;overdue:number|null}){
  const [path]=useLocation(),search=useSearch();
  const active=activeDestination(role,path,search);
  const [expanded,setExpanded]=useState(active.area);
  const [term,setTerm]=useState("");
  const {setOpenMobile}=useSidebar();
  const route = path + "?" + search;
  const previousRoute = useRef(route);
  useEffect(() => {
    if (previousRoute.current !== route) setOpenMobile(false);
    previousRoute.current = route;
    setExpanded(active.area);
    setTerm("");
  }, [route,active.area,setOpenMobile]);
  const q=term.toLowerCase().trim();
  const nav=libertyNavigation(role).map(area=>({...area,items:area.items.filter(item=>
    (area.name+" "+item.label).toLowerCase().includes(q))})).filter(area=>area.items.length);
  return <nav className="liberty-nav" aria-label="Employee navigation" data-testid="nav-employee-sidebar">
    <label className="liberty-find"><Search size={16}/><input type="search" value={term} onChange={e=>setTerm(e.target.value)}
      placeholder="Find a tool" aria-label="Find a tool" onKeyDown={e=>{if(e.key==="Escape")setTerm("")}}/></label>
    {!nav.length&&<p role="status">No matching tools</p>}
    {nav.map(({group,name,items},i)=>{
      const Icon=icons[name],open=!!q||expanded===name;
      const selected=active.area===name;
      return <div key={name}>
        {nav[i-1]?.group!==group&&<h2>{group}</h2>}
        <div className="liberty-area" data-selected={selected}>
          <Link href={items[0].href} onClick={()=>{setExpanded(name);setOpenMobile(false);setTerm("")}} aria-current={selected&&(!open||items.length===1)?"page":undefined} data-testid={"link-sidebar-"+name.toLowerCase()}>
            <Icon size={17}/>{q&&items.length===1?items[0].label:name}{name==="Work"&&!!overdue&&<small aria-label={overdue+" overdue tasks"}>{overdue}</small>}
          </Link>
          {items.length>1&&<button type="button" aria-label={name+" tools"} aria-expanded={open}
            onClick={()=>{setTerm("");setExpanded(open?undefined:name)}}><ChevronDown size={15}/></button>}
        </div>
        {open&&items.length>1&&<div className="liberty-tools">{items.map(({label,href})=>
          <Link key={href} href={href} aria-current={active.href===href?"page":undefined}
            onClick={()=>{setTerm("");setOpenMobile(false)}}>{label}{label==="Unread SMS"&&path==="/dashboard/comms-hub"&&<small>{sms??"Unavailable"}</small>}</Link>)}</div>}
      </div>;
    })}
  </nav>;
}
