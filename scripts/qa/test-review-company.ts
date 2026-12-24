/** Operate only the manifest of this task's private synthetic Records fixture. */
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {privateStage3Browser} from '../fixtures/private-stage3-browser';
const manifestPath=process.argv[2]??'';
assert.match(manifestPath,/^\/tmp\/crm-records-browser-[A-Za-z0-9_-]+\/browser-fixture.json$/);
const fixture=JSON.parse(await readFile(manifestPath,'utf8'));
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.equal(fixture.source,sha);
const base=new URL(fixture.base);assert.equal(base.hostname,'127.0.0.1');assert.equal(base.protocol,'http:');
assert.equal(fixture.providerEffects,false);assert.equal(fixture.workers,'off');
const jar=new Map<string,string>();let csrf='';
async function request(method:string,path:string,body?:unknown){
 assert.ok(path.startsWith('/')&&!path.startsWith('//'));
 const response=await fetch(base.origin+path,{method,headers:{'Content-Type':'application/json',Cookie:[...jar.values()].join('; '),...(csrf?{'X-CSRF-Token':csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 for(const value of response.headers.getSetCookie()){const entry=value.split(';')[0];jar.set(entry.split('=')[0],entry);}
 assert.ok(response.ok,`${method} ${path}: HTTP ${response.status}`);return response.json();
}
await request('POST','/api/auth/login',{email:fixture.email,password:fixture.password});
csrf=(await request('GET','/api/csrf-token')).token;
await request('PATCH','/api/auth/tour-complete',{});
const browser=await privateStage3Browser(base.origin,[...jar.values()].join('; '),fetch,'.local/review-company',{realInput:true});
const evidence:unknown[]=[];
const wait=async(expression:string)=>{for(let i=0;i<160;i++){if(await browser.evaluate(expression))return;await new Promise(r=>setTimeout(r,50));}assert.fail('Unsettled condition: '+expression)};
const pathOnly=(url:string)=>{const u=new URL(url);assert.equal(u.origin,base.origin);return u.pathname+u.search};
async function dismissTour(){
 if(await browser.evaluate('!!document.querySelector("[data-testid=button-tour-skip]")')){
  await browser.click('[data-testid=button-tour-skip]');await wait('!document.querySelector("[data-testid=button-tour-skip]")');
 }
}
try {
 const reviewed=fixture.requests.find((r:any)=>r.reviewId);
 for (const [facet,kind,id] of [['accounts','account',fixture.midId],['service','ticket',fixture.ticketId]]) {
  await browser.navigate(pathOnly(reviewed.reviewUrl));
  await browser.waitFor(/Analyst notes/);
  await dismissTour();
  const selector='[data-testid=statement-company-'+facet+']';
  await wait(`!!document.querySelector('${selector}')`);
  const expected='/dashboard/companies/'+fixture.companyId+'?facet='+facet;
  assert.equal(await browser.evaluate(`document.querySelector('${selector}').getAttribute('href')`),expected);
  assert.ok(!(await browser.text()).includes('[object Object]'));await browser.waitFor(/Synthetic fixture/);
  if(kind==='account')await browser.screenshot('statement-links');
  await browser.click(selector);
  const target='[data-testid=company-related-'+kind+'-'+id+']';
  await wait(`!!document.querySelector('${target}')`);
  // The row is the link: it opens the record's own page instead of a panel that holds the link.
  const link=await browser.evaluate(`document.querySelector('${target}').getAttribute('href')`);
  const url=new URL(String(link),base);
  assert.equal(url.searchParams.get(kind==='account'?'midRecord':'id'),String(id));
  await browser.click(target);await wait(`location.pathname+location.search===${JSON.stringify(String(link))}`);await browser.screenshot('company-'+kind);
  console.log("PASS exact company and "+kind+" in a real staff session");
 }
 assert.equal(browser.exceptions.length,0,JSON.stringify(browser.exceptions));
}finally{await browser.close()}
