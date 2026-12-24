import {useCrmActorIdentity} from "./use-crm-query";
import {useCallback,useEffect,useRef} from "react";
import {useAuth} from "./use-auth";
import {apiRequest} from "@/lib/queryClient";
/** Capture the actor at render/intent time; another login cannot submit this
 * component's retained form merely by changing the session cookie. */
export function useOperationsRequest(){
 const {user}=useAuth();
 return useCallback((method:string,url:string,data?:unknown)=>{
  if(!user?.id||!user.accountVersion)throw new Error("Reload your account before submitting this change.");
  return apiRequest(method,url,data,{"X-Operations-Actor":user.id,"X-Operations-Version":String(user.accountVersion)});
 },[user?.id,user?.accountVersion]);
}

/** Remove private dialog snapshots and drafts when account/authority changes. */
export function useOperationsScopeReset(reset:()=>void){
 const identity=useCrmActorIdentity(),latest=useRef(reset);latest.current=reset;
 const seen=useRef(identity);
 // Only a change of account clears the form. A dialog that mounts already open must stay open.
 useEffect(()=>{if(seen.current===identity)return;seen.current=identity;latest.current()},[identity]);
}
