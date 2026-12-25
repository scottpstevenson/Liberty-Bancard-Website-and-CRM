const regions = "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|DC District of Columbia|PR Puerto Rico|VI Virgin Islands|GU Guam|AS American Samoa|MP Northern Mariana Islands";
export const states = regions.toUpperCase().split("|").flatMap(x=>[x.slice(0,2),x.slice(3)].map(k=>"('"+k+"','"+x.slice(0,2)+"')")).join(",");


// Only source-controlled SQL column expressions are interpolated here.
export function stateKey(field:string) {
  return "case upper(trim("+field+")) "+regions.toUpperCase().split("|").map(x=>"when '"+x.slice(3)+"' then '"+x.slice(0,2)+"'").join(" ")+" else nullif(upper(trim("+field+")),'') end";
}
export function streetKey(field:string,city:string,state:string) {
  const clean=(x:string)=>"trim(regexp_replace(lower("+x+"),'[^a-z0-9]+',' ','g'))";
  const abbr=stateKey(state);
  const full="case "+abbr+" "+regions.toLowerCase().split("|").map(x=>"when '"+x.slice(0,2).toUpperCase()+"' then '"+x.slice(3)+"'").join(" ")+" end";
  // Remove only a confirmed locality suffix. Keep unit numbers and directions.
  const country=" (united states( of america)?|us|usa|u s a|u s)";
  const zip=" [0-9]{5}( [0-9]{4})?";
  // Providers put country before or after the postal code, even in street_address.
  const tail="(("+country+")?("+zip+")?|("+zip+")?("+country+")?)";
  let expr="regexp_replace("+clean(field)+", ' '||nullif("+clean(city)+",'')||' ('||lower("+abbr+")||'|'||("+full+")||')"+tail+"$', '')";
  // A verified link can lack separate locality fields. In that case isolate a
  // comma-delimited US city/state suffix without swallowing a suite or unit.
  const regionNames=regions.toLowerCase().split("|").flatMap(x=>[x.slice(0,2),x.slice(3)]).join("|");
  const locality=", *[a-z][a-z .-]*, *("+regionNames+")(,? *(united states( of america)?|usa|us))?(,? *[0-9]{5}(-[0-9]{4})?)?(,? *(united states( of america)?|usa|us))? *$";
  const fallback=clean("regexp_replace(lower("+field+"),'"+locality+"','')");
  expr="coalesce("+expr+","+fallback+")";
  for(const [word,short] of Object.entries({street:'st',avenue:'ave',road:'rd',boulevard:'blvd',drive:'dr',lane:'ln',highway:'hwy',suite:'ste',court:'ct',parkway:'pkwy'}))
    expr="regexp_replace("+expr+",'\\m"+word+"\\M','"+short+"','g')";
  return "nullif("+expr+",'')";
}
export const usableEmail = (column:string)=>`(lower(trim(${column})) ~ '^[^@[:space:]]+@[a-z0-9][a-z0-9.-]*[.][a-z]{2,}$'
 and lower(trim(${column})) !~ '^(no[._-]?reply|donotreply|abuse|postmaster|privacy|webmaster|mailer-daemon)@|@example[.](com|net|org)$|[.][.]')`;
export const usablePhone = (column:string)=>{
 const digits="regexp_replace(regexp_replace(lower("+column+"),'[ ]*(ext[.]?|x)[ ]*[0-9]+[ ]*$',''),'[^0-9]','','g')";
 return String.raw`(${digits} ~ '^1?[2-9][0-9]{2}[2-9][0-9]{6}$' and right(${digits},10) !~ '^([0-9])\1{9}$|55501[0-9]{2}$|0000000$')`;
};
