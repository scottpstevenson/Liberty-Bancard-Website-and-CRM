import assert from "node:assert/strict";
import { META_CHOICES } from "../shared/meta-text-permission";

export function formFixture(id:string,created_time:string,key:string) {
  return {
    id,page_id:"655096924355180",status:"ACTIVE",created_time,
    legal_content:{custom_disclaimer:{
      title:"How we measure our ads",
      body:{text:"With your permission, Liberty Bancard may share your Meta lead ID, whether we spoke or confirmed your interest, the time and an event ID with Meta to measure and improve our ads. We exclude financial details and documents. You can request a quote either way. To withdraw, email privacy@libertybancard.com."},
      checkboxes:[{key,text:"I agree to these updates being shared with Meta.",is_required:false,is_checked_by_default:false}],
    }},
  };
}

/** The combined form: one notice, one optional box for texts and one for ad reporting. */
export function choicesFixture(id:string,created_time:string,textKey:string,adsKey:string) {
  const box={is_required:false,is_checked_by_default:false};
  return {...formFixture(id,created_time,adsKey),legal_content:{custom_disclaimer:{
    title:META_CHOICES.title,body:{text:META_CHOICES.body},
    checkboxes:[{...box,key:textKey,text:META_CHOICES.texts},{...box,key:adsKey,text:META_CHOICES.ads}],
  }}};
}

export function assertGraphRead(uri:Parameters<typeof fetch>[0],init:RequestInit|undefined,token:string,forms:string[]) {
  const url=new URL(String(uri));
  assert.equal(url.origin,"https://graph.facebook.com");
  assert.match(url.pathname,/^\/v25\.0\/\d+$/);
  assert.equal(init?.method,"GET");
  assert.equal(init?.redirect,"error");
  assert.equal(new Headers(init?.headers).get("authorization"),"Bearer "+token);
  const id=url.pathname.split("/").pop()!;
  const fields=forms.includes(id) ? "id,page_id,status,created_time,legal_content"
    : "id,form_id,created_time,custom_disclaimer_responses,field_data";
  assert.deepEqual([...url.searchParams],[["fields",fields]]);
  return id;
}
