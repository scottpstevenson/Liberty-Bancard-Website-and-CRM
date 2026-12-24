/** Pending health is not a zero-valued observation. */
export type PreparingLeadHealth={snapshotState:'preparing';asOf:null;retryAfterMs:number};
export const preparingLeadHealth=():PreparingLeadHealth=>({snapshotState:'preparing',asOf:null,retryAfterMs:1500});
export function isPreparingLeadHealth(value:unknown):value is PreparingLeadHealth{return !!value&&typeof value==='object'&&(value as PreparingLeadHealth).snapshotState==='preparing';}
