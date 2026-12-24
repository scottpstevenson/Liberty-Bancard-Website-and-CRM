/** Source observations remain distinct from customer messages and local notes. */
export const sourceProtocols = {
  gmail: 'gmail_history', sales: 'imap_uidvalidity_uid', ghl: 'verified_webhook',
  site_chat: 'local_transaction', form: 'local_transaction', call: 'verified_webhook',
} as const;
export type Source = keyof typeof sourceProtocols;
export type Audience = 'Internal' | 'Team' | 'Restricted' | 'Customer-visible';
export interface MessageObservation {
  source: Source; accountId: string; providerEventId: string; providerMessageId: string;
  nativeThreadId: string | null; occurredAt: string; direction: 'inbound' | 'outbound';
  kind: 'message' | 'form_activity' | 'internal_note' | 'delivery';
  participants: string[]; rfcMessageId?: string | null; intentId?: string | null;
  delivery?: 'accepted' | 'delivered' | 'failed' | 'bounced' | 'replied' | 'uncertain';
}
/** Account is mandatory, even for GHL: a provider ID is never globally unique. */
export const nativeMessageKey = (m: Pick<MessageObservation,'source'|'accountId'|'providerMessageId'>) =>
  JSON.stringify([m.source, m.accountId, m.providerMessageId]);
export const nativeThreadKey = (m: Pick<MessageObservation,'source'|'accountId'|'nativeThreadId'|'providerMessageId'>) =>
  JSON.stringify([m.source, m.accountId, m.nativeThreadId ?? m.providerMessageId]);
const addresses = (xs: string[]) => [...new Set(xs.map(x => x.trim().toLowerCase()))].sort().join('\n');
/** Only an explicit match can reconcile observations across integrations. RFC IDs
 * identify candidates, never authorize sharing across two mailbox accounts. */
export function identityCandidates(observation: MessageObservation, others: MessageObservation[]) {
  if (observation.kind !== 'message' || !observation.rfcMessageId) return [];
  return others.filter(other => other.kind === 'message' && other.rfcMessageId === observation.rfcMessageId &&
    other.direction === observation.direction && addresses(other.participants) === addresses(observation.participants) &&
    nativeMessageKey(other) !== nativeMessageKey(observation)).map(other => nativeMessageKey(other));
}
export interface VisibilityContext {
  role: 'admin'|'manager'|'agent'|'merchant'|'partner'|'service';
  recordAllowed: boolean; mailboxAllowed: boolean; grantCurrent: boolean;
  audience: Audience; externalRecipientAllowed?: boolean; note: boolean;
}
/** Used equally for bodies, snippets, files, exports, counts and associations.
 * Record membership alone is insufficient; callers must re-read both grants. */
export function mayReadMessage(context: VisibilityContext): boolean {
  if (!context.recordAllowed || !context.mailboxAllowed || !context.grantCurrent) return false;
  if (context.role === 'merchant' || context.role === 'partner')
    return !context.note && context.audience === 'Customer-visible' && context.externalRecipientAllowed === true;
  return true;
}
export interface SourceHealth {
  source: Source; accountId: string; direction: 'read'|'write'|'bidirectional'; permissions: string[];
  state: string; cursorPresent: boolean; cursorExpiresAt: string|null;
  lastReadAt: string|null; lastWriteAt: string|null; lastError: string|null;
  pending: number; oldestPendingAt?: string|null; failed: number; deadLetters: number; excluded: number; repairs: number; version: number;
}
export function healthState(h: SourceHealth, now: number, maxLagMs: number): 'Healthy'|'Stale'|'Failed'|'Unknown' {
  if (h.lastError || h.failed || h.deadLetters || ['needs_resync','failed'].includes(h.state)) return 'Failed';
  if (h.state !== 'active' || !h.permissions.length) return 'Unknown';
  const observations = h.direction === 'bidirectional' ? [h.lastReadAt,h.lastWriteAt] :
    [h.direction === 'write' ? h.lastWriteAt : h.lastReadAt];
  if (observations.some(value => !value || !Number.isFinite(Date.parse(value)))) return 'Unknown';
  if ((h.cursorExpiresAt && Date.parse(h.cursorExpiresAt) <= now) ||
    observations.some(value => now - Date.parse(value!) > maxLagMs)) return 'Stale';
  return 'Healthy';
}
export interface AttemptFact {
  intentId: string; attemptId: string; recipientId: string; sentAt: string;
  campaignId: number|null; sequenceId: number|null; revisionId: string|null; stepId: number|null; variant: string|null;
  providerMessageId: string|null; source: string; observations: Array<'accepted'|'delivered'|'failed'|'bounced'|'replied'|'uncertain'>;
}
/** One population powers the card AND drill-through. Delivery facts are
 * independent observations, so a late bounce does not erase acceptance. */
export function messagePopulation(facts: AttemptFact[], from: string, until: string) {
  const start=Date.parse(from), end=Date.parse(until);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start>=end) throw new Error('INVALID_PERIOD');
  const byAttempt = new Map<string, AttemptFact>();
  for (const fact of facts) {
    const at=Date.parse(fact.sentAt);
    if (at < start || at >= end || !Number.isFinite(at)) continue;
    const key=JSON.stringify([fact.source,fact.attemptId]);
    const previous=byAttempt.get(key);
    if (previous && (previous.intentId!==fact.intentId || previous.recipientId!==fact.recipientId)) throw new Error('ATTEMPT_IDENTITY_CONFLICT');
    byAttempt.set(key, previous ? {...previous,observations:[...new Set([...previous.observations,...fact.observations])]} : {...fact,observations:[...new Set(fact.observations)]});
  }
  const rows=[...byAttempt.values()].sort((a,b)=>a.sentAt.localeCompare(b.sentAt)||a.attemptId.localeCompare(b.attemptId));
  const count=(state: AttemptFact['observations'][number])=>rows.filter(row=>row.observations.includes(state)).length;
  return {rows, attempts:rows.length, recipients:new Set(rows.map(row=>row.recipientId)).size,
    accepted:count('accepted'), delivered:count('delivered'), failed:count('failed'), bounced:count('bounced'), uncertain:count('uncertain'),
    replied:new Set(rows.filter(row=>row.observations.includes('replied')).map(row=>row.recipientId)).size,
    unobserved:rows.filter(row=>row.observations.length===0).length};
}
export function workflowRuntime(input: {enabled:boolean; retired:boolean; lastRunAt:string|null; lastSuccessAt:string|null;
  lastOutcome:string|null; credentials:'valid'|'expired'|'unobserved'; heartbeatAt:string|null}, now:number, maxLagMs:number) {
  const configured=input.retired ? 'Retired' : input.enabled ? 'Published' : 'Paused';
  const observed=input.heartbeatAt ? Date.parse(input.heartbeatAt) : NaN;
  const runtime=input.retired ? 'Stopped' : input.credentials==='expired' || ['failed','blocked'].includes(input.lastOutcome ?? '') ? 'Failed' :
    !Number.isFinite(observed) ? 'Never recorded' : input.credentials==='unobserved' ? 'Unknown' : now-observed>maxLagMs ? 'Stale' : 'Healthy';
  return {configured,runtime,lastSuccessAt:input.lastSuccessAt,lastRunAt:input.lastRunAt};
}
export const upkeepFields=['lastTouchAt','reviewedAssociationId','sourceSummary','sourceTaskKey'] as const;
export function upkeepDecision(input: {field:string; sourceVersion:number; currentVersion:number; ambiguous:boolean;
  sourceOwner:string; fieldOwner:string; paused:boolean; originCommandId?:string; commandId:string}) {
  if(input.paused) return 'paused';
  if(input.originCommandId===input.commandId) return 'feedback_loop';
  if(input.sourceVersion<=input.currentVersion) return 'stale';
  if(input.ambiguous || input.sourceOwner!==input.fieldOwner || !(upkeepFields as readonly string[]).includes(input.field)) return 'review';
  return 'allowed';
}
