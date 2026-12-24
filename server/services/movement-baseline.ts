import type pg from "pg";

// Called inside the owning transaction by both the development migration and
// the initial Publish baseline. The progress row serializes competing batches.
export async function recordMovementBatch(client:pg.ClientBase,batch:number):Promise<boolean> {
  const progress=(await client.query('SELECT * FROM crm_movement_baseline_progress WHERE singleton FOR UPDATE')).rows[0];
  if (!progress) throw new Error('Missing movement baseline progress');
  if(progress.complete)return true;
  const ids=(await client.query('SELECT id FROM deals WHERE id>$1 AND id<=$2 ORDER BY id LIMIT $3 FOR SHARE',[progress.last_id,progress.high_water,batch])).rows.map(r=>r.id);
  if(ids.length){
   // Read after obtaining row locks: an earlier concurrent writer has now
   // committed its captured before-state. Only changes after the coverage
  // boundary should be unwound. Earlier changes are part of the baseline.
   await client.query(`INSERT INTO crm_deal_movements(deal_id,event_kind,recorded_at,after_state)
    SELECT d.id,'baseline',c.started_at,coalesce(first_event.before_state,jsonb_build_object('stage',d.stage,'owner',d.owner,'pipeline',d.pipeline,'recordClass',d.record_class,'archived',d.archived_at IS NOT NULL))
    FROM deals d CROSS JOIN crm_movement_coverage c LEFT JOIN LATERAL(SELECT event_kind,before_state FROM crm_deal_movements WHERE deal_id=d.id AND recorded_at>c.started_at AND event_kind<>'baseline' ORDER BY recorded_at,id LIMIT 1)first_event ON true
    WHERE d.id=ANY($1::int[]) AND first_event.event_kind IS DISTINCT FROM 'created'
     AND NOT EXISTS(SELECT 1 FROM crm_deal_movements existing WHERE existing.deal_id=d.id AND existing.event_kind='baseline')`,[ids]);
   await client.query('UPDATE crm_movement_baseline_progress SET last_id=$1 WHERE singleton',[ids[ids.length-1]]);
  }else{await client.query('UPDATE crm_movement_baseline_progress SET complete=true WHERE singleton');return true;}
  return false;
}
