import { normalizeBusinessName, normalizeStateCode } from "../../server/services/serper-business-identity";
import { isDirectoryOrGovernmentDomain } from "../../shared/source-domain-provenance";
import { classifyBusinessRecovery } from "../../server/services/business-industry-recovery";
export type Business = {id:number,name:string,city:string,state:string,tier:number,phone?:string,street?:string,industry?:string,place?:string,physicalEvidence?:boolean};
const words=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const contains=(s:string,x:string)=>!!x && (" "+s+" ").includes(" "+x+" ");
export function query(b:Business){
  const n=normalizeBusinessName(b.name);
  const state=normalizeStateCode(b.state).toUpperCase();
  if(!("normalized" in n)||words(n.normalized).length<5||!/[a-z]{3}/i.test(n.normalized)
   || /[@/:<>\n]|\d{5}/.test(b.name+b.city)||!/^[A-Z]{2}$/.test(state))return null;
  // Use only a corroborated public business phone, never a personal or registry address.
  const phone=b.physicalEvidence && b.phone && /^[2-9]\d{2}[2-9]\d{6}$/.test(b.phone)?b.phone:null;
  return [n.normalized,b.city,state,phone,"official website"].filter(Boolean).join(" ");
}
export function match(b:Business, data:any){
  const names=normalizeBusinessName(b.name);
  if(!("normalized" in names))return {reason:"invalid_name"};
  const hosts=new Map<string,Set<string>>();
  const strong=new Set<string>();
  const kg=data.knowledgeGraph;
  const results=[...(data.organic??[])];
  if(kg?.website)results.push({link:kg.website,title:kg.title,snippet:[kg.attributes?.Address,kg.attributes?.Phone,kg.type].join(" "),category:kg.type,placeId:kg.placeId??kg.place_id});
  for(const r of results){
    let url:URL;
    try{url=new URL(r.link)}catch{continue}
    const host=url.hostname.toLowerCase().replace(/^www\./,"");
    if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.port||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)||isDirectoryOrGovernmentDomain(host)||
      /(^|\.)(facebook|instagram|linkedin|yelp|mapquest|google|bizapedia|opencorporates|bbb|sunbiz|corporationwiki|manta|chamberofcommerce|dnb|yellowpages|buzzfile|floridareg|floridacompanysearch|floridahealthfinder|npiprofile|youtube|zoominfo|tripadvisor|nextdoor)\./.test(host)) continue;
    const content=[r.title,r.snippet].join(" "), text=words(content);
    if(!contains(text,words(names.normalized))||!contains(text,words(b.city)))continue;
    if(!hosts.has(host))hosts.set(host,new Set());
    const state=normalizeStateCode(b.state);
    const geo=(" "+text).split(" "+words(b.city)+" ").slice(1).some(tail=>{
      const parts=tail.split(" ");
      return [1,2,3].some(n=>normalizeStateCode(parts.slice(0,n).join(" "))===state);
    });
    const placeId=r.placeId??r.place_id;
    if(placeId && b.place && placeId!==b.place)continue;
    const exactPlace=!!(b.place && placeId===b.place);
    const phone=b.phone && b.phone.length===10 && (content.match(/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b/g)??[]).some(x=>x.replace(/\D/g,"").slice(-10)===b.phone);
    const address=b.street && words(b.street).split(" ").length>=3 && contains(text,words(b.street));
    if(!geo||!(phone||address||exactPlace)||!contains(words(r.title??""),words(names.normalized)))continue;
    strong.add(host);
    const decision=classifyBusinessRecovery({type:"business",businessId:String(b.id),recordClass:"canonical",name:b.name,
      industryPrimary:b.industry,website:host,evidence:[{kind:r.category?"category":"description",value:r.category||content,
      source:"source_history",binding:"verified",sourceRef:"serper-"+b.id,proofRefs:["name-city-state",phone?"phone":address?"street":"place"]}]},new Set());
    if(decision.industry.confidence==="high"&&decision.industry.industryId)hosts.get(host)!.add(decision.industry.industryId);
  }
  if(strong.size===1){
    const host=[...strong][0], labels=hosts.get(host)!;
    return {reason:"corroborated",host,industry:labels.size===1?[...labels][0]:null};
  }
  if(hosts.size!==1)return {reason:hosts.size?"multiple_hosts":"no_match"};
  const [host,labels]=[...hosts][0];
  return {reason:strong.has(host)?"corroborated":"review",host,industry:labels.size===1?[...labels][0]:null};
}
