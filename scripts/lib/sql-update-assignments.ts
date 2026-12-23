/** Inspect literal SQL assignments, rather than mistaking a WHERE comparison
 * for a write. Strings/comments/interpolation values cannot terminate SET. */
function tokens(source:string):string[]{
 const out:string[]=[];
 for(let i=0;i<source.length;){
  const rest=source.slice(i),c=source[i];
  if(/\s/.test(c)||c==='`'){i++;continue;}
  if(rest.startsWith('--')){const end=source.indexOf('\n',i+2);i=end<0?source.length:end;continue;}
  if(rest.startsWith('/*')){let depth=1;i+=2;while(i<source.length&&depth){if(source.startsWith('/*',i)){depth++;i+=2;}else if(source.startsWith('*/',i)){depth--;i+=2;}else i++;}continue;}
  if(c==="'"){
   const escapes=i>0&&/[eE]/.test(source[i-1])&&(i<2||!/[\w$]/.test(source[i-2]));
   i++;while(i<source.length){if(escapes&&source[i]==='\\'){i+=2;continue;}if(source[i++]==="'"){if(source[i]==="'"){i++;continue;}break;}}out.push('?');continue;
  }
  if(c==='"'){let word='';i++;while(i<source.length){if(source[i]==='"'){i++;if(source[i]==='"'){word+='"';i++;continue;}break;}word+=source[i++];}out.push('"'+word.toLowerCase());continue;}
  const dollar=/^\$(?:[A-Za-z_]\w*)?\$/.exec(rest);
  if(dollar){const end=source.indexOf(dollar[0],i+dollar[0].length);i=end<0?source.length:end+dollar[0].length;out.push('?');continue;}
  if(rest.startsWith('${')){let depth=1;i+=2;while(i<source.length&&depth){
   const ch=source[i++];
   if(['"',"'",'`'].includes(ch)){while(i<source.length){const next=source[i++];if(next==='\\')i++;else if(next===ch)break;}continue;}
   if(ch==='/'&&source[i]==='*'){const end=source.indexOf('*/',i+1);i=end<0?source.length:end+2;continue;}
   if(ch==='/'&&source[i]==='/'){const end=source.indexOf('\n',i+1);i=end<0?source.length:end;continue;}
   if(ch==='{')depth++;if(ch==='}')depth--;
  }out.push('?');continue;}
  const word=/^[A-Za-z_][\w$]*/.exec(rest);
  if(word){out.push(word[0].toLowerCase());i+=word[0].length;continue;}
  out.push(c);i++;
 }
 return out;
}
export function sqlUpdateSetColumns(source:string,table:string):Set<string>{
 const t=tokens(source),columns=new Set<string>();
 const identifier=(token:string)=>token?.startsWith('"')?token.slice(1):token;
 for(let i=0;i<t.length;i++){
  if(t[i]!=='update')continue;
  let at=i+1;if(t[at]==='only')at++;
  let name=t[at++];while(t[at]==='.'){at++;name=t[at++];}
  if(identifier(name)!==table.toLowerCase())continue;
  if(t[at]==='as')at+=2;else if(t[at]!=='set')at++;
  if(t[at++]!=='set')continue;
  let depth=0,left:string[]=[],assigned=false;
  for(;at<t.length;at++){
   const token=t[at];
   if(depth===0&&['where','returning','from',';'].includes(token))break;
   if(depth===0&&token===','){left=[];assigned=false;continue;}
   if(token==='='&&depth===0&&!assigned){
    for(let j=0;j<left.length;j++)if(/^[a-z_][\w$]*$/.test(identifier(left[j]))&&left[j+1]!=='.')columns.add(identifier(left[j]));
    assigned=true;continue;
   }
   if(!assigned)left.push(token);
   if(token==='(')depth++;else if(token===')')depth--;
  }
 }
 return columns;
}
