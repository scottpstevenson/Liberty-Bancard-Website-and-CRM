/** Keep source declarations and audit policies out of the browser return-navigation bundle. */
import {readFile,writeFile} from 'node:fs/promises';
const source=JSON.parse(await readFile('client/src/lib/crm-route-registry.generated.json','utf8'));
await writeFile('client/src/lib/crm-route-access.generated.json',JSON.stringify(source.map(({id,pattern,wrapperRoles}:any)=>({id,pattern,wrapperRoles})))+'\n');
