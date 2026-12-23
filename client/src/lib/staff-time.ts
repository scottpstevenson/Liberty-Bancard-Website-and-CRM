/** Elapsed ages are durations; timestamps themselves use the shared Eastern-time formatter. */
export function formatStaffAge(value:Date|string|null|undefined,now:Date=new Date()){
 const stamp=value instanceof Date?value.getTime():value?Date.parse(value):NaN;
 if(!Number.isFinite(stamp))return 'Unknown age';
 const hours=Math.floor((now.getTime()-stamp)/3600000);
 if(hours<0)return 'Future date';
 return hours>=24?`${Math.floor(hours/24)}d ${hours%24}h`:hours>0?`${hours}h`:'Less than 1h';
}
