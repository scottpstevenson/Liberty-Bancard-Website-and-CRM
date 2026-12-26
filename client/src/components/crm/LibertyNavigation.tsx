import {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from "@/components/ui/dropdown-menu";
import {Button} from "@/components/ui/button";
import {useState,useEffect,useRef,useId} from "react";
import {Link,useLocation,useSearch} from "wouter";
import {House,ListChecks,Inbox,ContactRound,ChartNoAxesCombined,Megaphone,Handshake,Store,Headphones,Wallet,ChartColumn,BookOpen,Settings,ChevronDown,Search,LayoutGrid} from "lucide-react";
import {buildWorkWorkspaceHref} from "@/lib/crm-destination-state";
import {useSidebar} from "@/components/ui/sidebar";
import {activeDestination,areaSections,areaTabs,libertyNavigation,showWorkspaceTabs,type NavItem,type NavSection} from "@/lib/liberty-navigation";
import {adminSelectorState} from "@/lib/crm-destination-state";
import {useDeveloperTools} from "@/hooks/use-developer-tools";
import {useCompactNavigation} from "@/hooks/use-compact-navigation";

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
            <Icon size={17} aria-hidden="true"/>{q&&items.length===1?items[0].label:name}{name==="Inbox"&&<small aria-label={inboxLoading?"Loading unread messages":sms===null?"Unread messages unavailable":sms+" unread messages"}>{inboxLoading?"…":sms??"!"}</small>}{name==="Work"&&!!overdue&&<small aria-label={overdue+" overdue tasks"} title={overdue+" overdue tasks"}>{overdue}</small>}
          </Link>
          {items.length>1&&<button type="button" aria-label={name+" tools"} aria-expanded={open} aria-controls={`${navId}-${name}`}
            onClick={()=>{setTerm("");setExpanded(open?undefined:name)}}><ChevronDown size={15}/></button>}
        </div>
        {open&&items.length>1&&<div id={`${navId}-${name}`} className="liberty-tools">{(name==="Settings"&&!q?areaSections(role,name):[{label:"",items}]).map(section=><div key={section.label}>
          {section.label&&section.items.length>1&&<h3>{section.label}</h3>}{section.items.map(({label,href})=>
          <Link key={href} href={href} aria-current={active.href===href?"page":undefined}
            onClick={()=>{setTerm("");setOpenMobile(false)}}>{label}</Link>)}</div>)}</div>}
      </div>;
    })}
    <MoreBelow watch={expanded??term}/>
  </nav>;
}

/** Visible only while the menu continues past the bottom edge, so nobody has to guess that it scrolls. */
function MoreBelow({watch}:{watch:string}){
  const mark=useRef<HTMLButtonElement>(null);
  const [more,setMore]=useState(false);
  useEffect(()=>{
    const scroller=mark.current?.closest<HTMLElement>('[data-sidebar="content"]');
    if(!scroller)return;
    const measure=()=>setMore(scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight>24);
    measure();scroller.addEventListener("scroll",measure,{passive:true});
    const observer=typeof ResizeObserver==="undefined"?null:new ResizeObserver(measure);observer?.observe(scroller);
    return()=>{scroller.removeEventListener("scroll",measure);observer?.disconnect()};
  },[watch]);
  return <button ref={mark} type="button" className="liberty-more-below" data-more={more} aria-hidden="true" tabIndex={-1}
    onClick={()=>{const scroller=mark.current?.closest<HTMLElement>('[data-sidebar="content"]');scroller?.scrollBy({top:scroller.clientHeight*.7,behavior:"smooth"})}}>More below<ChevronDown size={14}/></button>;
}

function moveFocus(e:React.KeyboardEvent<HTMLElement>){
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
  const links=Array.from(e.currentTarget.querySelectorAll<HTMLElement>("a,button"));
  const i=links.indexOf(e.target as HTMLElement);
  if(i<0)return;
  e.preventDefault();links[e.key==="Home"?0:e.key==="End"?links.length-1:(i+(e.key==="ArrowLeft"?-1:1)+links.length)%links.length].focus();
}

/** Phone form of the area row: one picker with every page of the area, so nothing hides past the edge. */
function AreaPicker({name,href,sections}:{name:string;href:string;sections:NavSection[]}){
  const id=useId(),[,navigate]=useLocation();
  const known=sections.some(section=>section.items.some(item=>item.href===href));
  const options=(items:NavItem[])=>items.map(item=><option key={item.href} value={item.href}>{pageName(item)}</option>);
  return <div className="liberty-area-picker" data-testid="area-picker"><label htmlFor={id}>{name}</label>
    <select id={id} value={known?href:""} onChange={event=>{if(event.target.value)navigate(event.target.value)}}>
      {!known&&<option value="">Choose a page</option>}
      {sections.map(section=>section.label?<optgroup key={section.label} label={section.label}>{options(section.items)}</optgroup>:options(section.items))}
    </select></div>;
}
const pageName=(item:NavItem)=>item.label==="Overview"?"Today":item.label;

/** Settings: one row of sections, then the pages of the open section. Both rows are the same on every Settings page. */
function SettingsTabs({role,href}:{role:string;href:string}){
  const [developer]=useDeveloperTools();
  const [path]=useLocation();
  const sections=areaSections(role,"Settings",developer);
  const open=sections.find(section=>section.items.some(item=>item.href===href))??sections.find(section=>section.items.some(item=>item.href.split("?")[0]===path));
  const testId=(item:NavItem)=>item.href.startsWith("/dashboard/admin-hub?tab=")?"tab-admin-"+item.href.split("tab=")[1]:undefined;
  return <><AreaPicker name="Settings" href={href} sections={sections}/><div className="liberty-settings-tabs liberty-tabs-wide" data-testid="settings-sections">
    <nav className="liberty-tabs" aria-label="Settings sections" onKeyDown={moveFocus}>{sections.map(section=>
      <Link key={section.label} href={section.items[0].href} aria-current={section===open?"true":undefined}>{section.label}</Link>)}</nav>
    {open&&open.items.length>1&&<nav className="liberty-subtabs" aria-label={open.label+" pages"} onKeyDown={moveFocus}>{open.items.map(item=>
      <Link key={item.href} href={item.href} aria-current={item.href===href?"page":undefined} data-testid={testId(item)}>{item.label}</Link>)}</nav>}
  </div></>;
}

export function WorkspaceTabs({role}:{role:string}){
  const [path]=useLocation(),rawSearch=useSearch();
  // The admin hub can open on a section or a refused tab, so follow the page it really shows.
  const search=path==="/dashboard/admin-hub"?"tab="+adminSelectorState(rawSearch,role).tab:rawSearch;
  const current=activeDestination(role,path,search);
  const area=libertyNavigation(role).find(item=>item.name===current.area);
  const ref=useRef<HTMLElement>(null);
  useEffect(()=>{
    const rail=ref.current,link=rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if(rail&&link)rail.scrollLeft=Math.max(0,link.offsetLeft-rail.offsetWidth/2+link.offsetWidth/2);
  },[current.href]);
  if(!area||area.items.length<2||!showWorkspaceTabs(path))return null;
  if(area.name==="Settings")return <SettingsTabs role={role} href={current.href||path+(search?"?"+search:"")}/>;
  const {primary,menus:groups}=areaTabs(area.name,area.items);
  const linkTo=(item:NavItem)=>path==="/dashboard/tasks-appointments"&&item.href.startsWith(path+"?")?buildWorkWorkspaceHref(window.location.href,item.label==="Appointments"?"calendar":"tasks"):item.href;
  // Every page of the area shows the same row, so moving between pages never loses the way back.
  const pickable=(items:NavItem[])=>items.map(item=>({label:item.label,href:linkTo(item)}));
  const here=area.items.find(item=>item.href===current.href);
  return <><AreaPicker name={area.name} href={here?linkTo(here):""} sections={[{label:"",items:pickable(primary)},...groups.map(group=>({label:group.label,items:pickable(group.items)}))]}/>
  <nav ref={ref} className="liberty-tabs liberty-tabs-wide" aria-label={area.name+" views"} onKeyDown={moveFocus}>{primary.map(item=><Link key={item.href} href={linkTo(item)} aria-current={current.href===item.href?"page":undefined}>{pageName(item)}</Link>)}{groups.map(group=><DropdownMenu key={group.label}><DropdownMenuTrigger asChild><Button variant="ghost" aria-current={group.items.some(i=>i.href===current.href)?"page":undefined}>{group.label}<ChevronDown size={14} aria-hidden="true"/></Button></DropdownMenuTrigger><DropdownMenuContent align="start">{group.items.map(item=><DropdownMenuItem key={item.href} asChild><Link href={item.href} aria-current={current.href===item.href?"page":undefined}>{item.label}</Link></DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>)}</nav></>;
}

/** The always-visible navigation below desktop width: a bottom dock on phones, a labelled side rail on tablets and in landscape. */
export function MobileDock({role}:{role:string}){
  const mode=useCompactNavigation();
  const [path]=useLocation(),search=useSearch();
  const selected=activeDestination(role,path,search).area;
  const {setOpenMobile,openMobile}=useSidebar();
  const areas=libertyNavigation(role),rail=mode==="rail";
  const home=(name:string)=>areas.find(area=>area.name===name)?.items[0].href;
  // On a phone the four places a rep opens all day; contacts are one tap away in search, everything else is under More.
  const shown=(rail?areas.map(area=>({name:area.name,label:area.name,href:area.items[0].href,current:selected===area.name})):[
    {name:"Home",label:"Home",href:home("Home"),current:selected==="Home"},
    {name:"Sales",label:"Pipeline",href:"/dashboard/pipeline",current:/^\/dashboard\/(pipeline|deals)(\/|$)/.test(path)},
    {name:"Work",label:"Tasks",href:home("Work"),current:path==="/dashboard/tasks-appointments"},
    {name:"Inbox",label:"Inbox",href:home("Inbox"),current:selected==="Inbox"},
  ]).filter((item):item is {name:string;label:string;href:string;current:boolean}=>!!item.href);
  const moreSelected=!!selected&&!shown.some(item=>item.current);
  return <nav className={rail?"liberty-rail-nav":"liberty-dock"} aria-label="Quick navigation">
    {shown.map(item=>{
      const Icon=icons[item.name];
      return <Link key={item.name} href={item.href} aria-current={item.current?"page":undefined}>
        <Icon size={20} aria-hidden="true"/>{item.label}
      </Link>;
    })}
    <button type="button" onClick={()=>setOpenMobile(!openMobile)} aria-label="More workspaces" aria-current={moreSelected?"page":undefined} aria-expanded={openMobile}><LayoutGrid size={20} aria-hidden="true"/>More</button>
  </nav>;
}
