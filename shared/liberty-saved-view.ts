import { z } from "zod";
const text=z.string().max(250);
const bool=z.enum(["true","false"]);
const contactKeys=["search","sort","status","recordClass","limit","churnRisk","noOutreach","emailHealth","vertical","tag","leadSource","lifecycle","owner","nextStep","lastContact"];
const contactFlags=["archived","blocked","assignedToMe","contactedToday","hasAssignee","stale","recentlyUpdated","neverContacted","notContactedIn30","noDeal","createdThisWeek"];
const contact=z.object({...Object.fromEntries(contactKeys.map(key=>[key,text.optional()])),
  ...Object.fromEntries(contactFlags.map(key=>[key,bool.optional()]))}).strict();
const task=z.object({filterStatus:z.enum(["all","open","pending","in_progress","completed","cancelled"]),filterSource:z.enum(["all","manual","sla"]),
  filterDue:z.enum(["all","overdue"]),filterOwner:z.enum(["all","mine","unassigned"])}).partial().strict();
const deal=z.object({showArchived:bool,verticalFilter:text,offerPathFilter:text,repEmailFilter:text,showUnassignedOnly:z.boolean(),
  hideEmptyStages:z.boolean(),viewMode:z.enum(["list","kanban"]),
  // Added later and optional, so a view saved before them still opens with the same meaning (match all).
  match:z.enum(["all","any"]),noFollowUpOnly:z.boolean(),missingRecordOnly:z.boolean(),volumeFilter:z.enum(["all","recorded","missing"])}).partial().strict();
const ticket=z.object({searchTerm:text,statusFilter:text,assignedToMe:z.boolean(),unassignedOnly:z.boolean(),state:z.enum(["all","open","resolved"]),sla:z.enum(["all","breached"])}).partial().strict();
export const savedView=z.discriminatedUnion("entityType",[
  z.object({entityType:z.literal("contact"),filters:contact}),
  z.object({entityType:z.literal("task"),filters:task}),
  z.object({entityType:z.literal("deal"),filters:deal}),
  z.object({entityType:z.literal("ticket"),filters:ticket}),
]);
export const savedContactKeys=new Set([...contactKeys,...contactFlags]);
