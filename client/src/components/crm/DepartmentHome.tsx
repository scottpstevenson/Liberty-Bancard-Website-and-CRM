import {useEffect,useState} from "react";
import {appointmentsInWindow} from "@/lib/today-cockpit";
import {buildAppointmentWindowHref,reportDrilldowns} from "@/lib/crm-destination-state";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowUpRight, CalendarDays, CircleCheck, Clock, Play, ChevronRight } from "lucide-react";
import { libertyNavigation } from "@/lib/liberty-navigation";
import { useAuth } from "@/hooks/use-auth";
import { useTour } from "@/components/tour/TourContext";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { WorkspaceTabs } from "./LibertyNavigation";

const journeys:Record<string,string[]> = {
  Sales:["Pipeline"],
  Marketing:["Campaigns","Sequences","Deliverability","Sequence report"],
  Operations:["Submissions","Applications","Onboarding","Support Hub"],
  Finance:["Revenue","Forecasting","Terminal ROI","Accounts"],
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
  const current=department(search);
  const now=new Date();
  const hour=now.getHours();
  const greeting=hour<12?"Good morning":hour<18?"Good afternoon":"Good evening";
  return <div className="liberty-home-heading">
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div><h1 data-testid="text-overview-greeting">{greeting}{user?.firstName?", "+user.firstName:""}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{now.toLocaleDateString("en-US",{dateStyle:"full"})} · {current} workspace</p>
      </div>
      <div className="flex gap-2 items-center">
        {["admin","manager"].includes(role)&&<select className="h-11 rounded-md border bg-card px-3 text-sm" aria-label="Department" value={current}
          onChange={event=>{const params=new URLSearchParams(search);params.set("department",event.target.value);navigate(path+"?"+params)}}>
          {Object.keys(journeys).map(name=><option key={name}>{name}</option>)}
        </select>}
        <button className="inline-flex items-center gap-2 rounded-md h-11 px-3 border bg-card text-sm font-medium" onClick={openTour}><Play size={15}/>Start tour</button>
      </div>
    </div>
    <WorkspaceTabs role={role}/>
  </div>;
}

type Priority={id:number;title:string;company:string|null;contactId:number|null;dueDate:string|null;overdue:boolean};
type CalendarItem={id:string;startTime:string|number;status:string;title:string;contactName:string};
function Upcoming(){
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
  if(upcoming.isError)return <button className="min-h-12 px-4 text-sm" onClick={()=>upcoming.refetch()}>Calendar unavailable · Retry</button>;
  if(upcoming.isLoading)return <p>Checking the sales calendar…</p>;
  if(!upcoming.data?.configured)return <p>Sales calendar disconnected</p>;
  return events.length?events.map(item=><Link key={item.id} className="liberty-step" href={href}><CalendarDays size={16}/><span className="min-w-0 break-words">{item.contactName||item.title}<small>{new Date(item.startTime).toLocaleString("en-US",{weekday:"short",hour:"numeric",minute:"2-digit",timeZoneName:"short"})}</small></span><ArrowUpRight size={16}/></Link>):<p>No sales appointments in the next seven days.</p>;
}
type Notice={id:number;title:string;createdAt:string};
export function PriorityWorkspace({role,stages}:{role:string;stages?:Record<string,number>}){
  const current=department(useSearch());
  const links=libertyNavigation(role).flatMap(a=>a.items.map(item=>({...item,area:a.name})));
  const work=useCrmQuery<Priority[]>({queryKey:["/api/home/priorities"],refetchInterval:60000});
  const activity=useCrmQuery<{data:Notice[]}>({queryKey:["/api/notifications?limit=3"],refetchInterval:60000});
  const stagesList=Object.entries(stages??{}).filter(([,n])=>Number.isFinite(n)&&n>0);
  const max=Math.max(1,...stagesList.map(([,n])=>n));
  return <div className="liberty-overview">
    <div className="grid content-start gap-4 min-w-0">
      <section><header><h2>My priorities</h2><Link href="/dashboard/tasks-appointments?tab=tasks&taskState=open&taskOwner=mine">View work <ArrowUpRight size={15}/></Link></header>
        {work.isError?<button className="p-5 text-sm" onClick={()=>work.refetch()}>Priorities unavailable · Retry</button>:
          work.isLoading?<p>Loading priorities…</p>:!work.data?.length?<p>No open tasks assigned to you.</p>:
          <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Next action</th><th>Contact’s company</th><th>Due</th></tr></thead>
            <tbody>{work.data.map(row=><tr key={row.id}>
              <td><Link href={"/dashboard/tasks-appointments?tab=tasks&taskId="+row.id}><CircleCheck size={16}/>{row.title}</Link></td>
              <td>{row.company&&row.contactId?<Link href={"/dashboard/contacts/"+row.contactId}>{row.company}</Link>:"—"}</td>
              <td><span className={row.overdue?"late":"date"}>{row.overdue?"Overdue":row.dueDate?new Date(row.dueDate).toLocaleDateString("en-US",{month:"short",day:"numeric"}):"No date"}</span></td>
            </tr>)}</tbody></table></div>}
      </section>
      <section><header><h2>Pipeline by stage</h2><Link href="/dashboard/pipeline">Pipeline <ArrowUpRight size={15}/></Link></header>
        {stagesList.length?stagesList.map(([name,value])=><div className="liberty-stage" key={name}><span>{name}</span><meter min="0" max={max} value={value} aria-label={name}/><strong>{value}</strong></div>):<p>{stages?"No open deals in this view.":"Stage counts unavailable."}</p>}
      </section>
    </div>
    <div className="grid content-start gap-4 min-w-0">
      <section><header><h2>Up next</h2><Link href="/dashboard/tasks-appointments?tab=calendar">Calendar <CalendarDays size={15}/></Link></header>
        {journeys[current].map(label=>{
          const item=links.find(link=>link.label===label);
          return item?<Link className="liberty-step" key={label} href={current==="Sales"?reportDrilldowns.pipeline:item.href}><ChevronRight size={16}/><span>{current==="Sales"?"Review open opportunities":label}<small>{current==="Sales"?"Pipeline and next actions":item.area}</small></span><ArrowUpRight size={16}/></Link>:null;
        })}
        {current==="Sales"&&<Upcoming/>}
      </section>
      <section><header><h2>Recent activity</h2><Link href="/dashboard/notifications">All activity <ArrowUpRight size={15}/></Link></header>
        {activity.isError?<button className="p-4 text-sm" onClick={()=>activity.refetch()}>Activity unavailable · Retry</button>:
        activity.isLoading?<p>Loading activity…</p>:!activity.data?.data.length?<p>No recent notifications.</p>:activity.data.data.map(event=>
          <Link className="liberty-step" key={event.id} href="/dashboard/notifications"><Clock size={15}/><span>{event.title}<small>{new Date(event.createdAt).toLocaleString()}</small></span></Link>)}
      </section>
    </div>
  </div>;
}
