export type ProcessorCardMetadata={purpose:string;owner:string;direction:string;freshnessBasis:string;resolution:string;unusedIds:string};
/** Display metadata describes supported lanes; it never authorizes transport. */
export function processorCardMetadata(id:string):ProcessorCardMetadata{
 const common={freshnessBasis:"Calls observed by this server process; a restart clears these timestamps",unusedIds:"GHL workflow IDs are not used by this processor adapter"};
 if(id==="payarc")return {...common,purpose:"Merchant application submission and authorized processor status",owner:"Merchant Operations",direction:"Write applications; read status only for operations allowed by the activation contract",resolution:"Have the connection owner review the activation contract, credentials and environment. Reconnect or retry only through the existing authorized controls."};
 if(id==="mock")return {...common,purpose:"Development-only simulation of processor operations",owner:"Development",direction:"Local simulated reads and writes; no native processor connection",resolution:"Use only for non-production acceptance. A simulated success does not verify a real processor connection."};
 return {...common,purpose:"Registered processor adapter",owner:"Unassigned — operator review required",direction:"Unknown — review the adapter contract",resolution:"Assign a connection owner and review its supported operations before using it."};
}
export function safeProcessorError(error:string|null):string|null{
 return error?"Processor request failed. Review the activation contract, credentials and environment before retrying.":null;
}
