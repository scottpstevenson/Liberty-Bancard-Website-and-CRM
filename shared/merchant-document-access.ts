/** Existing merchant document visibility, shared by files and support conversations. */
export const MERCHANT_DOCUMENT_CATEGORIES=["Application","Voided Check","Photo ID","Bank Statement","Signed Proposal","Processing Statement"] as const;
export function merchantCanReadDocument(doc:{accessScope?:string|null;category?:string|null;status?:string|null}){
 return doc.accessScope==="merchant"&&doc.status==="approved"&&(MERCHANT_DOCUMENT_CATEGORIES as readonly string[]).includes(doc.category??"");
}
