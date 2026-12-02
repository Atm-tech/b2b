import express from 'express';
import compression from 'compression';
import {Pool} from 'pg';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID,scryptSync} from 'node:crypto';
import {posConnectionUrl} from './pos-connection.js';
const require=createRequire(import.meta.url);
const assets=fileURLToPath(new URL('../pos-public/',import.meta.url));
const source=fileURLToPath(new URL('./pos/',import.meta.url));
type AdminAuthenticator=(username:string,password:string)=>Promise<any>;
export function createPosRouter(authenticate:AdminAuthenticator,testing?:{pool:Pool}){
  const router=express.Router();router.use(compression({threshold:1024}));let pool:Pool|undefined=testing?.pool,ready:Promise<void>|undefined=testing?Promise.resolve():undefined;
  const productRows=()=>JSON.parse(readFileSync(source+'products.json','utf8'));
  const initial=()=>({users:[],terminals:[{id:'EXH-01',name:'Exhibition counter 01',code:randomBytes(20).toString('hex')}],points:[{id:'MAIN',name:'Exhibition stock'}],stock:{},receipts:[],promotions:[],customers:[],bills:[],audit:[],authSessions:{}});
  async function initialize(){
    const connectionString=posConnectionUrl();const ssl=/render\.com/i.test(connectionString)||(process.env.POS_PGSSLMODE||process.env.PGSSLMODE)==='require'?{rejectUnauthorized:false}:undefined;
    if(!process.env.POS_DATABASE_URL?.trim()){
      const admin=new Pool({connectionString:process.env.DATABASE_URL,max:1,ssl,connectionTimeoutMillis:8000});
      try{const exists=await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',['aapoorti_pos']);if(!exists.rowCount)try{await admin.query('CREATE DATABASE aapoorti_pos')}catch(e:any){if(e.code!=='42P04')throw e}}
      finally{await admin.end()}
    }
    pool=new Pool({connectionString,ssl,max:5,connectionTimeoutMillis:8000,idleTimeoutMillis:30000});
    await pool.query('CREATE TABLE IF NOT EXISTS pos_state (id integer PRIMARY KEY CHECK(id=1), revision bigint NOT NULL DEFAULT 0, payload jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
    await pool.query('INSERT INTO pos_state(id,payload) VALUES(1,$1::jsonb) ON CONFLICT(id) DO NOTHING',[JSON.stringify(initial())]);
  }
  function ensure(){return ready??=(initialize().catch(e=>{ready=undefined;throw e}))}
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Permissions-Policy','camera=(self), microphone=(), geolocation=()');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'");next()});
  router.get('/release',(_req,res)=>res.json({app:'Aapoorti POS',apiVersion:1,nativeMinVersion:1,backend:'B CONNECT',dataScope:'separate-pos-database',stockPoints:1}));
  router.use('/api',express.json({limit:'2mb'}));
  router.use('/api',async(req,res)=>{
    let client:any;
    try{
      await ensure();client=await pool!.connect();await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='8s'");
      const row=await client.query('SELECT payload,revision FROM pos_state WHERE id=1 FOR UPDATE');const db=row.rows[0].payload;
      let status=200,headers:Record<string,string>={'Content-Type':'application/json'},body='';
      if(req.path==='/bootstrap'&&req.method==='POST'){
        if(db.users.length){status=409;body=JSON.stringify({error:'POS is already set up. Sign in with a POS account.'})}
        else{
          const attemptKey=String(req.ip||'')+'|bootstrap';db.loginAttempts??={};const previous=db.loginAttempts[attemptKey];if(previous&&Date.now()-previous.at<60000&&previous.count>=5)throw Object.assign(Error('Too many setup attempts. Wait one minute.'),{status:429});db.loginAttempts[attemptKey]={at:Date.now(),count:(previous?.count||0)+1};
          const account=await authenticate(String(req.body.username||''),String(req.body.password||''));
          if(!account||(account.role!=='Admin'&&!account.roles?.includes('Admin'))){status=403;body=JSON.stringify({error:'An active B2B Administrator must authorize first-time POS setup.'})}
          else if(!String(req.body.name||'').trim()||!/^\d{6}$/.test(req.body.pin||'')){status=400;body=JSON.stringify({error:'Enter a POS Administrator name and six-digit PIN.'})}
          else{const salt=randomBytes(16).toString('hex');db.users.push({id:randomUUID(),name:req.body.name.trim(),role:'admin',salt,hash:scryptSync(req.body.pin,salt,32).toString('hex')});db.audit.push({at:new Date().toISOString(),action:'POS initialized',b2bAdminId:account.id});delete db.loginAttempts[attemptKey];body=JSON.stringify({ok:true})}
        }
      }else{
        const createHandler=require(source+'handler.cjs');
        // This facade buffers the response until the transaction has committed.
        const output={writeHead:(code:number,values:Record<string,string>)=>{status=code;headers=values},end:(value:string)=>{body=value}};
        const qr=require('qrcode');
        await createHandler({db,products:productRows(),QR:qr})({url:'/api'+req.url,method:req.method,headers:req.headers,body:req.body,ip:req.ip},output);
      }
      // Error responses may contain sign-in rate-limit/session-expiry updates;
      // domain operations validate before mutation. Every writer owns this lock.
      await client.query('UPDATE pos_state SET payload=$1::jsonb,revision=revision+1,updated_at=now() WHERE id=1',[JSON.stringify(db)]);
      await client.query('COMMIT');res.status(status).set(headers).send(body);
    }catch(e:any){if(client)await client.query('ROLLBACK').catch(()=>{});console.error('POS request failed',e.code||e.name);res.status(e.status||503).json({error:e.status?e.message:'POS database is unavailable. Your bill has not been saved. Contact the Administrator.'})}
    finally{client?.release()}
  });
  router.use(express.static(assets,{etag:false,maxAge:0,index:'index.html'}));
  return router;
}
