export type LiveChatAttentionSession = {id:number;lastMessageAt:string;status:string};
export async function readLiveChatSessions(signal?:AbortSignal, fetcher:typeof fetch=fetch):Promise<LiveChatAttentionSession[]> {
 const response=await fetcher('/api/live-chat/sessions?status=active',{credentials:'include',signal});
 if(!response.ok)throw Error('Live chat is unavailable. Please retry.');
 let body:unknown;
 try{body=await response.json();}catch{throw Error('Live chat is unavailable. Please retry.');}
 if(!Array.isArray(body)||body.some(row=>!row||!Number.isSafeInteger(row.id)||typeof row.lastMessageAt!=='string'||!Number.isFinite(Date.parse(row.lastMessageAt))||typeof row.status!=='string'))throw Error('Live chat is unavailable. Please retry.');
 return body;
}
