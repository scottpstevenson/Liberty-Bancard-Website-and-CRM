import {BUSINESS_TIMEZONE} from '@shared/business-time';
import {FinanceExceptions} from "./FinanceExceptions";
import {ExecutiveMovement} from "./ExecutiveMovement";
import {HomeAttention,type AttentionQueue} from "./HomeAttention";
import {useEffect,useState,type ReactNode} from "react";
import {appointmentsInWindow} from "@/lib/today-cockpit";
import {buildAppointmentWindowHref,reportDrilldowns} from "@/lib/crm-destination-state";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowUpRight, CalendarDays, Play, ChevronRight } from "lucide-react";
import { libertyNavigation } from "@/lib/liberty-navigation";
import { useAuth } from "@/hooks/use-auth";
import { useTour } from "@/components/tour/TourContext";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { PageTitle } from "@/components/ui/page-header";
import { WorkspaceTabs } from "./LibertyNavigation";

const journeys:Record<string,string[]> = {
  Sales:["Pipeline"],
  Marketing:["Campaigns","Sequences","Deliverability","Sequence report"],
  Operations:["Submissions","Applications","Onboarding","Support Hub"],
  Finance:["Revenue","Forecast","Terminal payback","Accounts"],
  Executive:["Executive","Reporting","Revenue","Pipeline"],
};
function department(q:string){
  const key=new URLSearchParams(q).get("department")||"Sales";
  return Object.hasOwn(journeys,key)?key:"Sales";
}
export function DepartmentHome({role}:{role:string}){
  const {user}=useAuth();
  const {openTour}=useTour();
  const search=useSearch();
  const [path,navigate]=useLocation();
  const current=["admin","manager"].includes(role)?department(search):"Sales";
  const now=new Date();
  const hour=Number(new Intl.DateTimeFormat('en-US',{hour:'numeric',hourCycle:'h23',timeZone:BUSINESS_TIMEZONE}).format(now));
  const greeting=hour<12?"Good morning":hour<18?"Good afternoon":"Good evening";
  return <div className="liberty-home-heading">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div><PageTitle data-testid="text-overview-greeting">{greeting}{user?.firstName?", "+user.firstName:""}</PageTitle>
        <p className="mt-1 text-sm text-muted-foreground">{now.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:BUSINESS_TIMEZONE})}{!["admin","manager"].includes(role) && " · "+current}</p>
      </div>
      <div className="flex gap-2 items-center">
        {["admin","manager"].includes(role)&&<select className="h-11 rounded-md border bg-card px-3 text-sm" aria-label="Department" value={current}
          onChange={event=>{const params=new URLSearchParams(search);params.set("department",event.target.value);navigate(path+"?"+params)}}>
          {Object.keys(journeys).map(name=><option key={name}>{name}</option>)}
        </select>}
        <button className="hidden sm:inline-flex items-center gap-2 rounded-md h-11 px-3 border bg-card text-sm font-medium" onClick={openTour}><Play size={15} aria-hidden="true"/>Start tour</button>
      </div>
    </div>
    <WorkspaceTabs role={role}/>
  </div>;
}

type CalendarItem={id:string;startTime:string|number;status:string;title:string;contactName:string};
function Upcoming({role}:{role:string}){
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60000);return ()=>clearInterval(id)},[]);
  const hour=Math.floor(now/3600000)*3600000;
  const params=new URLSearchParams({start:new Date(hour).toISOString(),end:new Date(hour+169*3600000).toISOString(),purpose:"sales"});
  const upcoming=useCrmQuery<{configured:boolean;appointments:CalendarItem[]}>({
    queryKey:["/api/appointments/range?"+params],staleTime:60000,refetchInterval:300000,retry:false,
    queryFn:async({signal})=>{
      const response=await fetch("/api/appointments/range?"+params,{credentials:"include",signal});
      if(response.status===409)return {configured:false,appointments:[]};
      if(!response.ok)throw new Error("Calendar unavailable");
      return response.json();
    },
  });
  const events=appointmentsInWindow(upcoming.data?.appointments,now,7).sort((a,b)=>+new Date(a.startTime)-+new Date(b.startTime)).slice(0,3);
  const href=buildAppointmentWindowHref(new Date(now).toISOString(),7);
  if(upcoming.isError)return <button className="min-h-12 px-4 text-sm" onClick={()=>upcoming.refetch()}>The calendar could not be loaded. Try again</button>;
  if(upcoming.isLoading)return <p>Checking the sales calendar…</p>;
  if(!upcoming.data?.configured)return <div className="liberty-unmeasured" data-testid="home-calendar-disconnected"><span>The sales calendar is not connected, so appointments cannot be shown.</span>{["admin","manager"].includes(role)?<Link className="underline" href="/dashboard/ghl-integration?tab=settings">Connect calendar</Link>:<span>Ask an admin to connect it.</span>}</div>;
  return events.length?events.map(item=><Link key={item.id} className="liberty-step" href={href}><CalendarDays size={16}/><span className="min-w-0 break-words">{item.contactName||item.title}<small>{new Date(item.startTime).toLocaleString("en-US",{weekday:"short",hour:"numeric",minute:"2-digit",timeZoneName:"short",timeZone:BUSINESS_TIMEZONE})}</small></span><ArrowUpRight size={16}/></Link>):<p>No sales appointments in the next seven days.</p>;
}
export function PriorityWorkspace({role,attention}:{role:string;stages?:Record<string,number>;
  /** More lines for "Needs attention". Up next already lists sales appointments, so the caller is told which department is open. */
  attention?:(context:{department:string;clear:AttentionQueue[]})=>ReactNode}){
  const search=useSearch();
  const current=["admin","manager"].includes(role)?department(search):"Sales";
  const links=libertyNavigation(role).flatMap(a=>a.items.map(item=>({...item,area:a.name})));
  return <div className="liberty-overview">
    <div className="grid content-start gap-4 min-w-0">
      {current==="Executive"&&<ExecutiveMovement/>}
      {current==="Finance"&&<FinanceExceptions/>}
      <HomeAttention key={current} department={current} more={attention&&(clear=>attention({department:current,clear}))}/>
    </div>
    <div className="grid content-start gap-4 min-w-0">
      {current==="Sales"&&<section><header><h2>Up next</h2><Link href="/dashboard/tasks-appointments?tab=calendar">Calendar <CalendarDays size={15}/></Link></header>
        <Upcoming role={role}/>
      </section>}
      <section><header><h2>Shortcuts</h2></header>
        {journeys[current].map(label=>{
          const item=links.find(link=>link.label===label);
          return item?<Link className="liberty-step" key={label} href={current==="Sales"?reportDrilldowns.pipeline:item.href}><ChevronRight size={16}/><span>{current==="Sales"?"Review open opportunities":label}<small>{current==="Sales"?"Pipeline and next actions":item.area}</small></span><ArrowUpRight size={16}/></Link>:null;
        })}
      </section>
    </div>
  </div>;
}
