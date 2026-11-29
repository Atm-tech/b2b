import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const web=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../apps/web');
const value=process.env.MOBILE_API_BASE_URL;
if(!value||new URL(value).protocol!=='https:'||new URL(value).username||new URL(value).password||new URL(value).search||new URL(value).hash)throw Error('Set MOBILE_API_BASE_URL to the explicit HTTPS staging or production API before building. No implicit live-server fallback is allowed for mobile packaging.');
const npm=process.platform==='win32'?'npm.cmd':'npm',npx=process.platform==='win32'?'npx.cmd':'npx';
for(const [command,args]of [[npm,['run','build']],[npx,['cap','sync']]]){
 const result=spawnSync(command,args,{cwd:web,env:{...process.env,VITE_API_BASE_URL:value},stdio:'inherit',shell:process.platform==='win32'});if(result.status!==0)process.exit(result.status||1);
}
