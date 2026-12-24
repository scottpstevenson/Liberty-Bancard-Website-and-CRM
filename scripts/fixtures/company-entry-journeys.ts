import assert from "node:assert/strict";
import {privateStage3Browser} from "./private-stage3-browser";
import type {stage3BHttpFixture} from "./stage3-b-http";

type Browser=Awaited<ReturnType<typeof privateStage3Browser>>;
type Fixture=Awaited<ReturnType<typeof stage3BHttpFixture>>;

/** Five actual routes, one disposable record. Never inject history state or click a hidden control. */
export async function checkCompanyEntries(b:Browser,h:Fixture,companyId:number,personId:number,dealId:number) {
  const url=()=>b.evaluate("location.pathname+location.search+location.hash");
  const until=async(expression:string)=>{
    for(let n=0;n<160;n++){
      if(await b.evaluate(expression))return;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw Error("Company journey stalled at "+await url()+" checking "+expression);
  };
  const visible=async(selector:string)=>until(`!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`);
  const key=async(key:string,code:number)=>{
    for(const type of ["keyDown","keyUp"])
      await b.call("Input.dispatchKeyEvent",{type,key,code:key,windowsVirtualKeyCode:code,...(type==="keyDown"&&key==="Enter"?{text:"\r",unmodifiedText:"\r"}:{})});
  };
  const tap=async(selector:string)=>{
    const point=await b.evaluate(`(async()=>{
      const el=document.querySelector(${JSON.stringify(selector)});
      el.scrollIntoView({block:"center",behavior:"instant"});
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const box=el.getBoundingClientRect(),x=box.x+box.width/2,y=box.y+box.height/2;
      if(!el.contains(document.elementFromPoint(x,y)))return null;
      window.__companyTouch=false;
      el.addEventListener("pointerdown",event=>{window.__companyTouch=event.isTrusted&&event.pointerType==="touch"},{once:true});
      return {x,y};
    })()`);
    assert.ok(point,selector+" unobstructed touch target");
    await b.call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
    await b.call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await until("window.__companyTouch===true");
  };
  const current=async()=>(await h.pool.query("SELECT edit_version,dba,legal_name FROM companies WHERE id=$1",[companyId])).rows[0];
  const edit="[data-testid=edit-company-details]",save="[data-testid=save-company-details]",cancel="[data-testid=cancel-company-details]";
  const target="/dashboard/companies/"+companyId;
  const companyLink='main a[href="'+target+'"]';
  const association=(await h.pool.query("SELECT id FROM contact_companies WHERE contact_id=$1 AND company_id=$2",[personId,companyId])).rows[0];
  const related='[data-testid="link-company-detail-'+association.id+'"]';
  const saved=await h.request("admin","POST","/api/saved-filters",{name:"AC13 Harbor contacts",entityType:"contact",filters:{search:"lee@harbor.example.test"}});
  assert.equal(saved.status,201);
  const viewport=async(width:number,height:number,scale=1)=>b.call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:scale,mobile:false});
  const editorOpen=async()=>{
    await visible("#company-edit-dba");
    await until("document.querySelectorAll('[role=dialog]').length===1 && !!document.activeElement?.closest('[role=dialog]')");
  };
  const closeCheck=async()=>until("!document.getElementById('company-edit-dba') && document.activeElement?.dataset.testid==='edit-company-details'");
  const checkNativeZoom=async()=>{
    const beforeZoom=await current();
    // A fresh browser profile applies Chrome's native default zoom. Do not use a
    // device metrics override in this browser, which would mask the real CSS viewport.
    const zoomed=await privateStage3Browser(h.base,h.sessions.get("admin")!.cookie,h.originalFetch,
      ".local/liberty-walkthrough",{realInput:true,reviewCapture:true,zoom:2,startupTimeoutMs:30000});
    try{
      await zoomed.call("Page.addScriptToEvaluateOnNewDocument",{source:"localStorage.setItem('prefer_desktop','true')"});
      await zoomed.navigate(target);
      await zoomed.waitFor(/Related work/);
      await zoomed.click(edit);
      await zoomed.waitFor(/Edit company details/);
      await zoomed.set("#company-edit-dba","Zoomed working draft");
      const metrics=await zoomed.evaluate(`(()=>{
        const d=document.querySelector('[role=dialog]');
        return {dpr:devicePixelRatio,width:innerWidth,dialogWidth:d.getBoundingClientRect().width,
          overflow:d.scrollWidth-d.clientWidth,draft:document.querySelector('#company-edit-dba').value};
      })()`);
      assert.ok(metrics.dpr>=1.9&&metrics.width<=800&&metrics.dialogWidth<=metrics.width&&metrics.overflow<=1,JSON.stringify(metrics));
      assert.equal(metrics.draft,"Zoomed working draft");
      await zoomed.screenshot("company-native-200");
      zoomed.acceptDialogs(true);await zoomed.click(cancel);
      for(let n=0;n<120&&!await zoomed.evaluate("document.activeElement?.dataset.testid==='edit-company-details'");n++)
        await new Promise(resolve=>setTimeout(resolve,100));
      assert.equal(await zoomed.evaluate("document.activeElement?.dataset.testid"),"edit-company-details");
      assert.deepEqual(await current(),beforeZoom);
      assert.deepEqual(zoomed.exceptions,[]);
      console.log("PASS AC12 native 200% Chrome zoom and focus return",metrics);
    }finally{await zoomed.close();}
  };
  for(const route of ["sidebar","related","report","saved","legacy"]){
    console.log("COMPANY PATH",route);
    await viewport(1440,900);
    let link=companyLink;
    if(route==="sidebar"){
      const records='.liberty-area a[href="/dashboard/contacts-leads?tab=people"]';
      await visible(records);await b.click(records);
      const companies='nav[aria-label="Records views"] a[href="/dashboard/contacts-leads?tab=companies"]';
      await visible(companies);await b.click(companies);
      await visible("#company-directory-search");await b.set("#company-directory-search","Harbor View");
      await until("new URLSearchParams(location.search).get('companyQuery')==='Harbor View'");
    }else if(route==="related"){
      await b.navigate("/dashboard/pipeline?id="+dealId+"&won=30d");
      await b.waitFor(/Opportunity identity and handoff/);
      link='[role=dialog] a[href="'+target+'"]';
    }else if(route==="report"){
      await b.navigate("/dashboard?department=Executive");
      await visible("[data-testid=home-movement-link]");await b.click("[data-testid=home-movement-link]");
      await b.waitFor(/Home snapshot/);
      await until('new URLSearchParams(location.search).has("movementToInstant")');
      link="[data-testid=movement-company-"+dealId+"]";
    }else{
      if(route==="saved"){
        await b.navigate("/dashboard/contacts-leads?tab=people");
        const apply="[data-testid=button-apply-filter-"+saved.body.id+"]";
        // The saved-view list has an independent authenticated request. Wait for
        // its successful response before checking the specific mounted control.
        await b.waitFor(/AC13 Harbor contacts/);
        await visible(apply);await b.click(apply);
        await until("new URLSearchParams(location.search).get('search')==='lee@harbor.example.test'");
        const person='main a[href="/dashboard/contacts/'+personId+'"]';
        await visible(person);await b.click(person);
      }else{
        await b.navigate("/dashboard/contacts/"+personId+"?tab=overview#company");
      }
      link=related;
    }
    await visible(link);
    const origin=await url();
    await b.click(link);await visible(edit);
    assert.equal(await b.evaluate("location.pathname"),target);
    assert.equal(await b.evaluate("history.state?.companyOrigin"),origin);
    const before=await current();
    const draft="AC13 "+route+" "+("Long trading name ".repeat(7)).trim();
    if(route==="sidebar"){
      // Keyboard entry, validation, responsive reflow, and draft retention.
      for(let n=0;n<160&&!(await b.evaluate("document.activeElement?.dataset.testid==='edit-company-details'"));n++)await key("Tab",9);
      assert.equal(await b.evaluate("document.activeElement?.dataset.testid"),"edit-company-details");
      await key("Enter",13);
    }else await b.click(edit);
    await editorOpen();
    assert.equal(await b.evaluate("document.querySelector('#company-edit-legalName').value"),before.legal_name);
    await b.set("#company-edit-dba",draft);
    if(route==="sidebar"){
      await b.set("#company-edit-legalName","");
      await until("document.querySelector('#company-edit-legalName').getAttribute('aria-invalid')==='true' && document.querySelector('#company-name-required[role=alert]')?.innerText.includes('required') && document.querySelector('[data-testid=save-company-details]').disabled");
      await b.set("#company-edit-legalName",before.legal_name);
      for(const [width,height,scale] of [[1280,720,1],[640,360,2],[375,760,1],[320,640,1]]){
        await viewport(width,height,scale);
        await until("(()=>{const d=document.querySelector('[role=dialog]');return d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().width<=innerWidth+1})()");
        assert.equal(await b.evaluate("document.querySelector('#company-edit-dba').value"),draft);
        for(const control of [cancel,save,"#company-edit-dba"]){
          assert.ok(await b.evaluate(`document.querySelector("${control}").getBoundingClientRect().height>=44`),control+" touch height at "+width);
        }
        await b.screenshot("company-dirty-"+width);
      }
      await b.call("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
      b.acceptDialogs(false);
      await tap(cancel);
      await until("!!document.querySelector('#company-edit-dba')");
      assert.equal(await b.evaluate("document.querySelector('#company-edit-dba').value"),draft);
      await tap("#company-edit-dba");
      await until("document.activeElement?.id==='company-edit-dba'");
      await b.call("Emulation.setTouchEmulationEnabled",{enabled:false});
      console.log("PASS AC12 trusted touch pointer on narrow Cancel and DBA, declined discard keeps draft");
      await viewport(1440,900);
    }
    b.acceptDialogs(false);await key("Escape",27);
    await until("!!document.getElementById('company-edit-dba')");
    assert.equal(await b.evaluate("document.querySelector('#company-edit-dba').value"),draft);
    b.acceptDialogs(true);
    try{await b.click(cancel);await closeCheck();}finally{b.acceptDialogs(false);}
    assert.deepEqual(await current(),before);
    await b.click(edit);await editorOpen();
    assert.equal(await b.evaluate("document.querySelector('#company-edit-dba').value"),before.dba??"");
    await b.set("#company-edit-dba","Harbor "+route);
    await b.click(save);await closeCheck();
    await until("document.querySelector('[data-testid=company-save-status][role=status][aria-live=polite]')?.innerText.includes('Company details saved')");
    assert.deepEqual(await current(),{...before,edit_version:before.edit_version+1,dba:"Harbor "+route});
    assert.equal(await b.evaluate("location.pathname"),target);
    await b.click("[data-testid=btn-back-company]");await visible(link);
    assert.equal(await url(),origin,route+" return path, filters and fragment");
    if(route==="saved"){
      await b.click("[data-testid=button-back]");
      await until("new URLSearchParams(location.search).get('search')==='lee@harbor.example.test'");
    }
    if(route==="sidebar")await checkNativeZoom();
    console.log("PASS AC13",route,"cancel, focus, one persisted edit and exact return");
  }
  assert.deepEqual(b.exceptions,[]);
  console.log("PASS AC12 company editor accessibility and AC13 five entry paths");
}
