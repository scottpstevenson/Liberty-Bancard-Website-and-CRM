/** Bounded short-lived read coalescing. Authorize before calling; scoped keys must include actor/filter/revision. */
const values=new Map<string,{value:unknown;expires:number}>(),flights=new Map<string,Promise<unknown>>();
export async function readSnapshot<T>(key:string,ttl:number,read:()=>Promise<T>,cacheWhen:(value:T)=>boolean=()=>true):Promise<T>{
 const retained=values.get(key);if(retained&&retained.expires>Date.now())return retained.value as T;
 const flight=flights.get(key);if(flight)return flight as Promise<T>;
 const work=read().then(value=>{if(cacheWhen(value)){if(values.size>=128)values.delete(values.keys().next().value!);values.set(key,{value,expires:Date.now()+ttl})}return value}).finally(()=>{if(flights.get(key)===work)flights.delete(key)});
 flights.set(key,work);return work;
}
