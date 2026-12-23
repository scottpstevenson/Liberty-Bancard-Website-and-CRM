/** A second independently qualified synthetic recipient, using existing owners. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {eq} from 'drizzle-orm';
export async function coldSuppressionCompanion(h:any,actor:any){
 const one=async(s:string,p:unknown[]=[]) =>(await h.pool.query(s,p)).rows[0];
 const place='peer-'+randomUUID(),email=randomUUID()+'@peer.fixture.test';
 const b=await one("INSERT INTO businesses(canonical_name,normalized_name,record_class,google_place_id,vertical,city,state,postal_code) VALUES($1,$1,'canonical',$2,'Automotive','Miami','FL','33130') RETURNING id",['Local '+place,place]);
 await h.pool.query("INSERT INTO canonical_source_links(business_id,source_system,source_type,stable_key) VALUES($1,'google_maps','place',$2)",[b.id,place]);
 const c=await(await import('../../server/services/contact-writer')).writeContact({mode:'local_only',mutation:{firstName:'Control',lastName:'Recipient',email,phone:'+15555550125',companyName:'Local '+place+' LLC',vertical:'Automotive',city:'Miami',state:'FL',assignedTo:h.email('admin'),primaryOfferPath:'statement_review'},provenance:{sourceCategory:'csv_import',sourceType:'outscraper',eventKey:'cold-peer:'+place,sourceExternalId:place,actorType:'system',actorId:actor.id,metadata:{place_id:place}},actor:{actorType:'system',actorId:actor.id,userId:actor.id}});
 await h.pool.query("INSERT INTO contact_source_events(contact_id,event_key,source_category,source_type,source_external_id,actor_type,actor_id,metadata) VALUES($1,$2,'import','google_maps_outscraper',$2,'system',$3,$4)",[c.id,place,actor.id,JSON.stringify({place_id:place})]);
 const links=await import('../../server/services/contact-business-system-links');
 const candidate=(await links.previewContactBusinessSystemLinks({afterContactId:c.id-1,limit:1})).rows[0];assert.ok(candidate?.eligible);
 assert.equal((await links.applyContactBusinessSystemLink({contactId:c.id,businessId:b.id,sourceLinkId:candidate.sourceLinkId!,sourceEntityId:candidate.sourceEntityId,snapshotHash:candidate.snapshotHash})).status,'applied');
 const decision=await one("SELECT id FROM contact_business_link_decisions WHERE contact_id=$1 AND business_id=$2 AND decision='verified' AND superseded_at IS NULL",[c.id,b.id]);
 const classifier=await import('../../server/services/commercial-classification-authority');
 const preview=await classifier.createPreviewCommand({idempotencyKey:randomUUID(),subjectType:'contact',subjectId:c.id,targetClass:'production',requestedBy:actor.id,evidenceFields:{review_source:'private companion fixture',evidence_reference:'source-event-'+c._sourceEventId,classification_reason:'Reviewed native source and independent business link'},evidenceRefs:[{kind:'contact_source_event',id:c._sourceEventId},{kind:'business_link_decision',id:decision.id}]});
 assert.equal((await classifier.approveCommand({commandId:preview.commandId,approvedBy:h.userId('approver'),versionLock:0})).approved,true);
 assert.equal((await classifier.executeApprovedCommand(preview.commandId,h.userId('executor'))).executed,true);
 const {hashEmailToken}=await import('../../server/services/provider-readiness-decision'),token=hashEmailToken(email)!,operation=randomUUID();
 await h.pool.query("INSERT INTO provider_operations(id,provider,operation_type,purpose,idempotency_key,actor_type,target_fingerprint,state) VALUES($1,'zerobounce','email_validation','certification',$3,'system',$2,'completed')",[operation,'business:'+b.id,'local-'+operation]);
 await h.pool.query("INSERT INTO provider_observations(provider,operation_id,subject_type,subject_id,email_token_hash,subject_generation,outcome,retryable,observed_at,expires_at) VALUES('zerobounce',$1,'contact',$2,$3,1,'valid',false,now()-interval '1 hour',now()+interval '29 days')",[operation,c.id,token]);
 await h.pool.query("UPDATE contacts SET email_status='valid',email_token_hash=$2,email_validation_updated_at=now() WHERE id=$1",[c.id,token]);
 const {storage}=await import('../../server/storage'),schema=await import('../../shared/schema'),readiness=await import('../../server/services/contact-readiness');
 const current=await storage.getContact(c.id);assert.ok(current);const score=readiness.computeDataReadinessScore(current);assert.ok(score.score>=60);
 await h.db.update(schema.contacts).set({dataReadinessScore:score.score,readinessModelVersion:readiness.READINESS_MODEL_VERSION,readinessUpdatedAt:new Date()}).where(eq(schema.contacts.id,c.id));
 return {id:c.id,email};
}
