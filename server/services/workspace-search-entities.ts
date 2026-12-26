import {searchOwnerName,searchPreviewFacts} from './search-preview';
import {and,desc,eq,or,isNull,sql,type SQL} from "drizzle-orm";
import {db} from "../db";
import {businesses,businessLocations,contacts,deals,inboxItems,merchantMids,liveChats} from "../../shared/schema";
import {pinActor} from "./company-authority";
import {revenuePredicateSql} from "./revenue-read-authority";
import {WorkCommandError,type WorkActor} from "./work-item-command";
import {matchRank,matchesPhone} from "./search-match";
import {redactMidPatternsFromText} from "../utils/mask-mid";
export type WorkspaceEntityResult={type:"location"|"conversation"|"mid";id:number|string;title:string;subtitle:string;href:string};
const channels=["email","sms","ghl_chat","voicemail","site"];
const safeText=(value:string|null|undefined)=>redactMidPatternsFromText(value)??"";

/** Read-only projections. Authorization is applied in SQL before each type's limit. */
export async function searchWorkspaceEntities(actor:WorkActor,q:string,selection?:{type:"location"|"mid";id:number;businessId?:number},options:{limit?:number;types?:readonly string[]}={}){
 const limit=options.limit??5,wants=(type:string)=>!options.types||options.types.includes(type);
 return db.transaction(async tx=>{
  const principal=await pinActor(tx,actor),staff=["admin","manager"].includes(principal.role??"");
  const match=(text:SQL)=>sql`strpos(lower(${text}),lower(${q}::text))>0`;
  const phoneMatch=(phone:SQL)=>matchesPhone(q,phone);
  const locations=staff&&wants("location")&&(!selection||selection.type==="location")?await tx.select({
   id:businessLocations.id,businessId:businessLocations.businessId,name:businessLocations.locationName,business:businesses.canonicalName,
   street:businessLocations.streetAddress,city:businessLocations.city,state:businessLocations.state,postal:businessLocations.postalCode,updated:businessLocations.updatedAt,
  }).from(businessLocations).innerJoin(businesses,eq(businesses.id,businessLocations.businessId)).where(and(
   eq(businesses.recordClass,"production"),selection?eq(businessLocations.id,selection.id):
    or(match(sql`concat_ws(' ',${businessLocations.id},${businessLocations.locationName},${businesses.canonicalName},${businessLocations.streetAddress},${businessLocations.city},${businessLocations.state},${businessLocations.postalCode},${businessLocations.email},${businessLocations.phone})`),phoneMatch(sql`${businessLocations.phone}`)),
   selection?.businessId!==undefined?eq(businessLocations.businessId,selection.businessId):undefined,
  )).orderBy(matchRank(q,[sql`${businessLocations.id}`,sql`${businessLocations.locationName}`,sql`${businessLocations.email}`],sql`coalesce(nullif(${businessLocations.locationName},''),${businesses.canonicalName})`,sql`${businessLocations.phone}`),desc(businessLocations.id)).limit(limit):[];
  const found=!selection&&wants("conversation")?await tx.select({id:inboxItems.id,namespace:inboxItems.sourceNamespace,sourceId:inboxItems.sourceItemId,
   rank:sql<number>`CASE WHEN concat(coalesce(${inboxItems.sourceNamespace},'legacy'),'::',${inboxItems.sourceItemId})=${q} OR ${inboxItems.sourceItemId}=${q} OR ${inboxItems.providerConversationId}=${q} OR ${inboxItems.id}::text=${q} THEN 0 ELSE 1 END`,
   channel:inboxItems.sourceItemType,body:inboxItems.sourceBody,status:inboxItems.status,owner:contacts.assignedTo,ownerName:searchOwnerName(sql`${contacts.assignedTo}`),
   contactId:contacts.id,first:contacts.firstName,last:contacts.lastName,company:contacts.companyName,updated:inboxItems.updatedAt,
  }).from(inboxItems).innerJoin(contacts,eq(contacts.id,inboxItems.contactId)).where(and(
   revenuePredicateSql(principal,"contact",{recordClass:"production"}),
   sql`${inboxItems.sourceItemType} IN (${sql.join(channels.map(c=>sql`${c}`),sql`,`)})`,
   sql`length(concat(coalesce(${inboxItems.sourceNamespace},'legacy'),'::',${inboxItems.sourceItemId}))<=512`,
   sql`strpos(${inboxItems.sourceItemId},'::')=0`,
   sql`coalesce(${inboxItems.sourceNamespace},'legacy')<>'live_chat:local'`,
   or(match(sql`concat_ws(' ',concat(coalesce(${inboxItems.sourceNamespace},'legacy'),'::',${inboxItems.sourceItemId}),${inboxItems.id},${inboxItems.providerConversationId},${inboxItems.sourceItemId},${inboxItems.sourceBody},${contacts.firstName},${contacts.lastName},${contacts.companyName},${contacts.email},${contacts.phone})`),phoneMatch(sql`${contacts.phone}`)),
  )).orderBy(sql`CASE WHEN concat(coalesce(${inboxItems.sourceNamespace},'legacy'),'::',${inboxItems.sourceItemId})=${q} OR ${inboxItems.sourceItemId}=${q} OR ${inboxItems.providerConversationId}=${q} OR ${inboxItems.id}::text=${q} THEN 0 ELSE 1 END`,desc(inboxItems.updatedAt),desc(inboxItems.id)).limit(Math.max(limit*10,60)):[];
  // One line for each person: their best match, then how many more of their messages match.
  const conversations=[...found.reduce((people,row)=>{const first=people.get(row.contactId);if(first)first.more++;else people.set(row.contactId,{...row,more:0});return people;},new Map<number,typeof found[number]&{more:number}>()).values()].slice(0,limit);
  const siteConversations=!selection&&wants("conversation")?await tx.select({id:liveChats.id,rank:sql<number>`CASE WHEN ${liveChats.sessionId}=${q} OR ${liveChats.id}::text=${q} OR concat('live_chat:local::session:',${liveChats.id})=${q} THEN 0 ELSE 1 END`,name:liveChats.visitorName,email:liveChats.visitorEmail,
   first:contacts.firstName,last:contacts.lastName,company:contacts.companyName,owner:contacts.assignedTo,ownerName:searchOwnerName(sql`${contacts.assignedTo}`),status:liveChats.status,updated:liveChats.lastMessageAt,
  }).from(liveChats).leftJoin(contacts,eq(contacts.id,liveChats.contactId)).where(and(
   or(and(isNull(liveChats.contactId),sql`${staff}`),revenuePredicateSql(principal,"contact",{recordClass:"production"})),
   or(match(sql`concat_ws(' ',concat('live_chat:local::session:',${liveChats.id}),${liveChats.id},${liveChats.sessionId},${liveChats.visitorName},${liveChats.visitorEmail},${contacts.firstName},${contacts.lastName},${contacts.companyName},${contacts.email},${contacts.phone})`),phoneMatch(sql`${contacts.phone}`)),
  )).orderBy(sql`CASE WHEN ${liveChats.sessionId}=${q} OR ${liveChats.id}::text=${q} OR concat('live_chat:local::session:',${liveChats.id})=${q} THEN 0 ELSE 1 END`,desc(liveChats.lastMessageAt),desc(liveChats.id)).limit(limit):[];
  const mids=staff&&wants("mid")&&(!selection||selection.type==="mid")?await tx.select({id:merchantMids.id,contactId:merchantMids.contactId,dealId:merchantMids.dealId,
   masked:sql<string>`CASE WHEN length(${merchantMids.mid})<=4 THEN repeat('*',length(${merchantMids.mid})) ELSE repeat('*',length(${merchantMids.mid})-4)||right(${merchantMids.mid},4) END`,
   processor:merchantMids.processorName,status:merchantMids.status,company:contacts.companyName,first:contacts.firstName,last:contacts.lastName,
   owner:contacts.assignedTo,ownerName:searchOwnerName(sql`${contacts.assignedTo}`),updated:merchantMids.updatedAt,
  }).from(merchantMids).innerJoin(contacts,eq(contacts.id,merchantMids.contactId)).leftJoin(deals,eq(deals.id,merchantMids.dealId)).where(and(
   revenuePredicateSql(principal,"contact",{recordClass:"production"}),
   or(isNull(merchantMids.dealId),and(eq(deals.contactId,merchantMids.contactId),revenuePredicateSql(principal,"deal"))),
   selection?eq(merchantMids.id,selection.id):or(eq(merchantMids.mid,q),sql`right(${merchantMids.mid},4)=${q}`,
    match(sql`concat_ws(' ',${merchantMids.id},${merchantMids.processorName},${merchantMids.status},${contacts.firstName},${contacts.lastName},${contacts.companyName})`)),
  )).orderBy(sql`CASE WHEN ${merchantMids.mid}=${q} THEN 0 WHEN ${merchantMids.id}::text=${q} THEN 1 ELSE 2 END`,desc(merchantMids.id)).limit(limit):[];
  const result:WorkspaceEntityResult[]=[
   ...locations.map(row=>({type:"location" as const,id:row.id,title:row.name||row.business,
    ...searchPreviewFacts(null,false,'Location updated',row.updated),subtitle:[row.business,[row.street,row.city,row.state,row.postal].filter(Boolean).join(', '),'Business location',searchPreviewFacts(null,false,'Location updated',row.updated).summary].filter(Boolean).join(' · '),
    href:`/dashboard/lead-ops/business/${row.businessId}?locationId=${row.id}`})),
   ...[
    ...conversations.map(row=>({type:"conversation" as const,id:`${row.namespace??'legacy'}::${row.sourceId}`,title:`Conversation · ${[row.first,row.last].filter(Boolean).join(' ')||row.company||'Contact'}`,
     ...searchPreviewFacts(row.ownerName,!!row.owner,'Saved conversation updated',row.updated),subtitle:[row.channel,row.more?`${row.more+1} matching messages`:null,row.status,searchPreviewFacts(row.ownerName,!!row.owner,'Saved conversation updated',row.updated).summary,safeText(row.body).slice(0,160)].filter(Boolean).join(' · '),
     href:'/dashboard/comms-hub?'+new URLSearchParams({channel:row.channel,thread:`${row.namespace??'legacy'}::${row.sourceId}`}),rank:row.rank,stamp:row.updated?.getTime()??0})),
    ...siteConversations.map(row=>({type:"conversation" as const,id:`live_chat:local::session:${row.id}`,title:`Site conversation · ${[row.first,row.last].filter(Boolean).join(' ')||row.company||row.name||'Unmapped site visitor'}`,
     ...searchPreviewFacts(row.ownerName,!!row.owner,'Site message recorded',row.updated),subtitle:['site',row.status,searchPreviewFacts(row.ownerName,!!row.owner,'Site message recorded',row.updated).summary].filter(Boolean).join(' · '),
     href:'/dashboard/comms-hub?'+new URLSearchParams({channel:'site',thread:`live_chat:local::session:${row.id}`}),rank:row.rank,stamp:row.updated?.getTime()??0})),
   ].sort((a,b)=>a.rank-b.rank||b.stamp-a.stamp||String(a.id).localeCompare(String(b.id))).slice(0,limit).map(({stamp,rank,...row})=>row),
   ...mids.map(row=>({type:"mid" as const,id:row.id,title:`MID ${row.masked}`,
    ...searchPreviewFacts(row.ownerName,!!row.owner,'Account updated',row.updated),subtitle:[row.company||[row.first,row.last].filter(Boolean).join(' '),row.processor,row.status,searchPreviewFacts(row.ownerName,!!row.owner,'Account updated',row.updated).summary].filter(Boolean).join(' · '),
    href:`/dashboard/boarding?view=mid-registry&midRecord=${row.id}`})),
  ];
  if(selection&&!result.length)throw new WorkCommandError("Search record unavailable",404);
  return result;
 });
}
