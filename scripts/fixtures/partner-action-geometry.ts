import assert from "node:assert/strict";
import type {privateStage3Browser} from "./private-stage3-browser";

/** Read-only geometry check. Never activate a partner status mutation. */
export async function checkPartnerActions(b:Awaited<ReturnType<typeof privateStage3Browser>>){
  const selector='[data-testid="partner-directory"] [data-testid^="row-partner-"] td:last-child button';
  for(let n=0;n<150 && !(await b.evaluate(`!!document.querySelector(${JSON.stringify(selector)})`));n++)
    await new Promise(resolve=>setTimeout(resolve,100));
  const probe=await b.evaluate(`(async()=>{
    const action=document.querySelector(${JSON.stringify(selector)});
    if(!action)return null;
    const table=action.closest("table"), scroller=table.parentElement, heading=table.querySelector("thead th:last-child");
    const parents=[];
    for(let node=scroller;node;node=node.parentElement)parents.push([node,node.scrollLeft,node.scrollTop]);
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const samples=[];
    try{
      action.closest("tr").scrollIntoView({block:"center",behavior:"instant"});
      const max=scroller.scrollWidth-scroller.clientWidth;
      for(const left of [0,max/2,max]){
        scroller.scrollLeft=left;await frame();
        const box=action.getBoundingClientRect(), head=heading.getBoundingClientRect(), view=scroller.getBoundingClientRect();
        const min=Math.max(0,view.left),maxRight=Math.min(innerWidth,view.right);
        samples.push({left:scroller.scrollLeft,width:box.width,height:box.height,
          headingVisible:head.left>=min-1&&head.right<=maxRight+1,
          visible:box.left>=min-1&&box.right<=maxRight+1&&box.top>=0&&box.bottom<=innerHeight,
          hit:action.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))});
      }
      return {width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,
        name:action.getAttribute("aria-label"),title:heading.textContent.trim(),max,samples};
    }finally{
      for(const [node,x,y] of parents)node.scrollTo({left:x,top:y,behavior:"instant"});
      await frame();
    }
  })()`);
  assert.ok(probe,"At least one populated partner must expose an action");
  assert.equal(probe.title,"Actions");
  assert.match(probe.name,/^(Approve|Suspend) .+/);
  assert.ok(probe.overflow<=1,JSON.stringify(probe));
  assert.equal(probe.samples[0].left,0);
  assert.ok(Math.abs(probe.samples[2].left-probe.max)<=1,JSON.stringify(probe));
  for(const item of probe.samples)assert.ok(item.visible&&item.headingVisible&&item.hit&&item.width>=44&&item.height>=44,JSON.stringify(probe));
  console.log("PASS partner actions",probe.width,"start, middle and end of table; no status change");
}
