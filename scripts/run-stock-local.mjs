import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const localUrl=process.env.STOCK_LOCAL_DATABASE_URL||'postgresql://aapoorti_app:aapoorti123@127.0.0.1:5432/aapoorti_b2b';
const target=new URL(localUrl);if(!['localhost','127.0.0.1','::1','[::1]'].includes(target.hostname))throw Error('Local stock mode refuses remote databases.');
const genesis=new URL(localUrl);genesis.pathname='/aapoorti_genesis';
const env={...process.env,DATABASE_URL:localUrl,GENESIS_DATABASE_URL:genesis.toString(),PGSSLMODE:'disable',PGSSL:'false',NODE_ENV:'development',PORT:'8080',VITE_API_BASE_URL:'http://localhost:8080',ALLOWED_ORIGINS:'http://localhost:5173,http://127.0.0.1:5173',LOCAL_WHISPER_ENABLED:'false',ASSISTANT_USE_OPENAI:'false',WHATSAPP_ACCESS_TOKEN:'',WHATSAPP_BUSINESS_ACCOUNT_ID:'',WHATSAPP_PHONE_NUMBER_ID:'',R2_ACCOUNT_ID:'',R2_ACCESS_KEY_ID:'',R2_SECRET_ACCESS_KEY:'',R2_BUCKET_NAME:'',WEB_PUSH_PUBLIC_KEY:'',WEB_PUSH_PRIVATE_KEY:'',WEB_PUSH_VAPID_PUBLIC_KEY:'',WEB_PUSH_VAPID_PRIVATE_KEY:''};
console.log('Local stock workspace: http://localhost:5173 (localhost PostgreSQL only).');
const children=[spawn(process.execPath,[path.join(root,'node_modules/tsx/dist/cli.mjs'),'watch',path.join(root,'apps/api/src/server.ts')],{cwd:root,env,stdio:'inherit',windowsHide:true}),spawn(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5173','--strictPort'],{cwd:path.join(root,'apps/web'),env,stdio:'inherit',windowsHide:true})];
let stopping=false;const stop=()=>{if(stopping)return;stopping=true;for(const child of children)child.kill();};
for(const child of children){child.on('error',e=>{console.error(e.message);stop();process.exitCode=1;});child.on('exit',code=>{if(!stopping){stop();process.exitCode=code||0;}});}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
