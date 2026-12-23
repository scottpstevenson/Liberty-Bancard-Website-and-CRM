import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from "@/components/ui/dropdown-menu";
import {Button} from "@/components/ui/button";
import {useState,useEffect,useRef,useId} from "react";
import {Link,useLocation,useSearch} from "wouter";
import {House,ListChecks,Inbox,ContactRound,ChartNoAxesCombined,Megaphone,Handshake,Store,Headphones,Wallet,ChartColumn,BookOpen,Settings,ChevronDown,Search,LayoutGrid} from "lucide-react";
import {buildWorkWorkspaceHref} from "@/lib/crm-destination-state";
import {useSidebar} from "@/components/ui/sidebar";
import {activeDestination,libertyNavigation,showWorkspaceTabs} from "@/lib/liberty-navigation";

const icons:Record<string,typeof House>={Home:House,Work:ListChecks,Inbox,Records:ContactRound,Sales:ChartNoAxesCombined,Marketing:Megaphone,Partners:Handshake,Merchants:Store,Service:Headphones,Finance:Wallet,Reports:ChartColumn,Resources:BookOpen,Settings};

export function LibertyNavigation({role,sms,overdue,inboxLoading=false,inboxHref}:{role:string;sms:number|null;overdue:number|null;inboxLoading?:boolean;inboxHref?:string}){
  const [path]=useLocation(),search=useSearch();
  const active=activeDestination(role,path,search);
  const [expanded,setExpanded]=useState<string|undefined>();
  const [term,setTerm]=useState("");
  const navId=useId();
  const {setOpenMobile}=useSidebar();
  const route = path + "?" + search;
  const previousRoute = useRef(route);
  useEffect(() => {
    if (previousRoute.current !== route) setOpenMobile(false);
    previousRoute.current = route;
    setExpanded(undefined);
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
          <Link href={name==="Inbox"&&inboxHref?inboxHref:items[0].href} onClick={()=>{setExpanded(undefined);setOpenMobile(false);setTerm("")}} aria-current={selected&&(!open||items.length===1)?"page":undefined} data-testid={"link-sidebar-"+name.toLowerCase()}>
            <Icon size={17} aria-hidden="true"/>{q&&items.length===1?items[0].label:name}{name==="Inbox"&&<small aria-label={inboxLoading?"Loading unread messages":sms===null?"Unread messages unavailable":sms+" unread messages"}>{inboxLoading?"…":sms??"!"}</small>}{name==="Work"&&!!overdue&&<small aria-label={overdue+" overdue tasks"}>{overdue}</small>}
          </Link>
          {items.length>1&&<button type="button" aria-label={name+" tools"} aria-expanded={open} aria-controls={`${navId}-${name}`}
            onClick={()=>{setTerm("");setExpanded(open?undefined:name)}}><ChevronDown size={15}/></button>}
        </div>
        {open&&items.length>1&&<div id={`${navId}-${name}`} className="liberty-tools">{items.map(({label,href})=>
          <Link key={href} href={href} aria-current={active.href===href?"page":undefined}
            onClick={()=>{setTerm("");setOpenMobile(false)}}>{label}</Link>)}</div>}
      </div>;
    })}
  </nav>;
}

export function WorkspaceTabs({role}:{role:string}){
  const [path]=useLocation(),search=useSearch();
  const current=activeDestination(role,path,search);
  const area=libertyNavigation(role).find(item=>item.name===current.area);
  const ref=useRef<HTMLElement>(null);
  useEffect(()=>{
    const rail=ref.current,link=rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if(rail&&link)rail.scrollLeft=Math.max(0,link.offsetLeft-rail.offsetWidth/2+link.offsetWidth/2);
  },[current.href]);
  if(!area||area.items.length<2||!showWorkspaceTabs(path))return null;
  const primary=area.name==="Sales"?area.items.filter(i=>["Pipeline","Leads","My leads","Ready for outreach"].includes(i.label)):area.items;
  const secondary=area.items.filter(i=>!primary.includes(i));
  const groups=[{label:"Find leads",items:secondary.filter(i=>["Prospecting","Source prospects","Imports"].includes(i.label))},{label:"More sales tools",items:secondary.filter(i=>!["Prospecting","Source prospects","Imports"].includes(i.label))}].filter(g=>g.items.length);
  return <nav ref={ref} className="liberty-tabs" aria-label={area.name+" views"} onKeyDown={e=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    const links=Array.from(e.currentTarget.querySelectorAll<HTMLElement>("a,button"));
    const i=links.indexOf(e.target as HTMLElement);
    if(i<0)return;
    e.preventDefault();links[e.key==="Home"?0:e.key==="End"?links.length-1:(i+(e.key==="ArrowLeft"?-1:1)+links.length)%links.length].focus();
  }}>{primary.map(item=><Link key={item.href} href={path==="/dashboard/tasks-appointments"&&item.href.startsWith(path+"?")?buildWorkWorkspaceHref(window.location.href,item.label==="Appointments"?"calendar":"tasks"):item.href} aria-current={current.href===item.href?"page":undefined}>{item.label==="Overview"?"Today":item.label}</Link>)}{groups.map(group=><DropdownMenu key={group.label}><DropdownMenuTrigger asChild><Button variant="ghost" aria-current={group.items.some(i=>i.href===current.href)?"page":undefined}>{group.label}<ChevronDown size={14} aria-hidden="true"/></Button></DropdownMenuTrigger><DropdownMenuContent align="start">{group.items.map(item=><DropdownMenuItem key={item.href} asChild><Link href={item.href} aria-current={current.href===item.href?"page":undefined}>{item.label}</Link></DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>)}</nav>;
}

export function MobileDock({role}:{role:string}){
  const [path]=useLocation(),search=useSearch();
  const selected=activeDestination(role,path,search).area;
  const areas=libertyNavigation(role);
  const {setOpenMobile,openMobile}=useSidebar();
  const moreSelected=!!selected&&!["Home","Work","Inbox","Records"].includes(selected);
  return <nav className="liberty-dock" aria-label="Quick navigation">
    {areas.filter(area=>["Home","Work","Inbox","Records"].includes(area.name)).map(area=>{
      const Icon=icons[area.name];
      return <Link key={area.name} href={area.items[0].href} aria-current={selected===area.name?"page":undefined}>
        <Icon size={20} aria-hidden="true"/>{area.name}
      </Link>;
    })}
    <button type="button" onClick={()=>setOpenMobile(!openMobile)} aria-label="More workspaces" aria-current={moreSelected?"page":undefined} aria-expanded={openMobile}><LayoutGrid size={20} aria-hidden="true"/>More</button>
  </nav>;
}
