import {formatPhone} from '@shared/crm-format';
import {dealVolume} from '@shared/deal-summary';
import {formatBusinessDateTime,BUSINESS_TIMEZONE} from '@shared/business-time';
import type {MetricContract} from '@shared/metric-contract';
import {FinanceExceptions} from "./FinanceExceptions";
import {ExecutiveMovement} from "./ExecutiveMovement";
import {HomeAttention,type AttentionQueue} from "./HomeAttention";
import {useEffect,useState,type ReactNode} from "react";
import {appointmentsInWindow} from "@/lib/today-cockpit";
import {buildAppointmentWindowHref,reportDrilldowns} from "@/lib/crm-destination-state";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowUpRight, CalendarDays, CircleCheck, Play, ChevronRight } from "lucide-react";
import { libertyNavigation } from "@/lib/liberty-navigation";
import { useAuth } from "@/hooks/use-auth";
import { useTour } from "@/components/tour/TourContext";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { PageTitle } from "@/components/ui/page-header";
import { WorkspaceTabs } from "./LibertyNavigation";

const journeys:Record<string,string[]> = {
  Sales:["Pipeline"],
  Marketing:["Campaigns","Sequences","Sending"],
  Operations:["Submissions","Applications","Onboarding","Support Hub"],
  Finance:["Revenue","Forecast","Terminal payback","Accounts"],
  Executive:["This week","Sales","Revenue","Pipeline"],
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

type Submission={href:string;business:string|null;person:string|null;phone:string|null;source:string;detail:string|null};
/** Review tasks are stored under one general title, and inquiry titles end with the business the next column shows. */
function actionTitle({title,submission}:Priority){
  if(!submission)return title;
  if(title==="Review website submission"){const form=submission.source.split(" · ")[0];return "Review "+form.charAt(0).toLowerCase()+form.slice(1);}
  const ending=` — ${submission.business}`;
  return submission.business&&title.endsWith(ending)?title.slice(0,-ending.length):title;
}
function PriorityFrom({row}:{row:Priority}){
  const sent=row.submission,business=row.company??sent?.business??null,person=sent?.person??null,phone=row.phone??sent?.phone??null;
  const name=business??person,href=sent?.href??(row.contactId?"/dashboard/contacts/"+row.contactId:null);
  if(!name&&!phone)return <span className="text-muted-foreground">No contact</span>;
  return <>{name&&(href?<Link href={href}>{name}</Link>:<span>{name}</span>)}
    {business&&person&&<small className="block text-muted-foreground">{person}</small>}
    {phone&&<small className="block whitespace-nowrap text-muted-foreground">{formatPhone(phone)}</small>}</>;
}
function PriorityAbout({row}:{row:Priority}){
  const lines=[row.submission?.source,row.submission?.detail,row.dealStage&&`Deal: ${row.dealStage}`,
    row.dealStage&&row.monthlyVolume&&!row.submission?.detail&&dealVolume({totalVolume:row.monthlyVolume,statedVolumeBand:null}).text+" a month"].filter(Boolean) as string[];
  return lines.length?<span className="text-sm">{lines.map((line,index)=>index?<small className="block text-muted-foreground" key={line}>{line}</small>:line)}</span>:null;
}
type Priority={id:number;title:string;company:string|null;contactId:number|null;phone:string|null;dealStage:string|null;monthlyVolume:string|null;dueDate:string|null;priority:string|null;overdue:boolean;submission?:Submission|null};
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
  const work=useCrmQuery<{items:Priority[];totalOpen:number;overdueCount:number;asOf:string;scope:string;metrics:{open:MetricContract;overdue:MetricContract}}>({queryKey:["/api/home/priorities/summary"],refetchInterval:60000});
  return <div className="liberty-overview">
    <div className="grid content-start gap-4 min-w-0">
      {current==="Executive"&&<ExecutiveMovement/>}
      {current==="Finance"&&<FinanceExceptions/>}
      <HomeAttention key={current} department={current} more={attention&&(clear=>attention({department:current,clear}))}/>
      <section><header><h2>My priorities</h2><Link href="/dashboard/tasks-appointments?tab=tasks&taskState=open&taskOwner=mine">View work <ArrowUpRight size={15}/></Link></header>
        {work.isError?<button className="p-5 text-sm" onClick={()=>work.refetch()}>Your tasks could not be loaded. Try again</button>:
          work.isLoading?<p>Loading priorities…</p>:!work.data?.items.length?<p>No open tasks assigned to you.</p>:
          <div><p className="px-4 py-2 text-sm"><Link className="underline" href="/dashboard/tasks-appointments?tab=tasks&taskState=open&taskOwner=mine&due=overdue">{work.data.overdueCount} overdue assigned to me</Link> · <Link className="underline" href={work.data.metrics?.open.drilldown??"/dashboard/tasks-appointments?tab=tasks&taskState=open&taskOwner=mine"}>{work.data.totalOpen} open assigned to me</Link>. {work.data.totalOpen>work.data.items.length&&`The first ${work.data.items.length} are below.`}</p><div className="overflow-x-auto"><table className="home-priorities w-full text-left"><thead><tr><th>Next action</th><th>From</th><th>About</th><th>Due</th></tr></thead>
            <tbody>{work.data.items.map(row=><tr key={row.id}>
              <td><Link data-testid={"home-priority-task-"+row.id} href={"/dashboard/tasks-appointments?tab=tasks&taskId="+row.id}><CircleCheck size={16}/>{actionTitle(row)}{row.priority&&<small>{row.priority.charAt(0).toUpperCase()+row.priority.slice(1).toLowerCase()} priority</small>}</Link></td>
              <td><PriorityFrom row={row}/></td>
              <td><PriorityAbout row={row}/></td>
              <td><span className={row.overdue?"late":"date"}>{row.overdue?"Overdue":row.dueDate?formatBusinessDateTime(row.dueDate):"No due date"}</span></td>
            </tr>)}</tbody></table></div></div>}</section>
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
