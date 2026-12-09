import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { isSalesTeamManager,isStockControlledSalesAccount,type AppUser } from '@aapoorti-b2b/domain';
type C=Pick<PoolClient,'query'>;
type Actor=Pick<AppUser,'id'|'username'|'role'|'roles'>;
export async function initializeSpecialPrices(c:C){await c.query(`CREATE TABLE IF NOT EXISTS sales_special_prices(
 id UUID PRIMARY KEY,product_sku TEXT NOT NULL,title TEXT NOT NULL,special_rate NUMERIC(14,2) NOT NULL CHECK(special_rate>0),target_ids JSONB NOT NULL DEFAULT '[]',expires_at TIMESTAMPTZ NOT NULL,active BOOLEAN NOT NULL DEFAULT TRUE,created_by BIGINT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),stopped_at TIMESTAMPTZ,stopped_by BIGINT)`);}
export async function listSpecialPrices(c:C,u:Actor){
 const rows=(await c.query(`SELECT o.*,p.name AS product_name,users.username AS publisher FROM sales_special_prices o JOIN products p ON p.sku=o.product_sku LEFT JOIN users ON users.id=o.created_by
 WHERE $1 OR (o.active AND o.expires_at>NOW() AND (jsonb_array_length(o.target_ids)=0 OR o.target_ids @> $2::jsonb)) ORDER BY o.created_at DESC LIMIT 500`,[isSalesTeamManager(u),JSON.stringify([u.id])])).rows;
 return rows.map(r=>({id:r.id,productSku:r.product_sku,productName:r.product_name,title:r.title,specialRate:Number(r.special_rate),targetIds:isSalesTeamManager(u)?r.target_ids:[],expiresAt:new Date(r.expires_at).toISOString(),active:r.active,createdAt:new Date(r.created_at).toISOString(),publisher:r.publisher}));
}
export async function publishSpecialPrice(c:C,u:Actor,input:any){
 if(!isSalesTeamManager(u))throw Error('Only SM can push special-price products.');
 const price=Number(input.specialRate),expires=new Date(input.expiresAt);
 if(!input.productSku||typeof input.title!=='string'||!input.title.trim()||input.title.length>160||!Number.isFinite(price)||price<=0||price>1e9||Math.abs(price*100-Math.round(price*100))>0.00001||!Number.isFinite(expires.getTime())||expires.getTime()<=Date.now())throw Error('Choose a product, title, positive price (up to two decimals) and future validity.');
 if(!Array.isArray(input.targetIds)||input.targetIds.some((id:unknown)=>!Number.isSafeInteger(id)))throw Error('Choose valid salespeople.');
 const targets=[...new Set<number>(input.targetIds)];
 const team=(await c.query("SELECT id FROM users WHERE active=TRUE AND username=ANY($1)",[['s','s1','s2','s3','s4','amar','ashish','gaurav','sachin','sm']])).rows;
 if(targets.some(id=>!team.some(person=>Number(person.id)===id)))throw Error('Special prices can be assigned only to the active managed sales team.');
 if(!(await c.query('SELECT sku FROM products WHERE sku=$1',[input.productSku])).rowCount)throw Error('Product not found.');
 const id=randomUUID();await c.query('INSERT INTO sales_special_prices(id,product_sku,title,special_rate,target_ids,expires_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,input.productSku,input.title.trim(),price,JSON.stringify(targets),expires.toISOString(),u.id]);
 await c.query('INSERT INTO sales_control_events(id,actor_id,actor_username,action,target,payload) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),u.id,u.username,'Special price pushed',id,{productSku:input.productSku,title:input.title.trim(),specialRate:price,targetIds:targets,expiresAt:expires.toISOString()}]);return {id};
}
export async function stopSpecialPrice(c:C,u:Actor,id:string){
 if(!isSalesTeamManager(u))throw Error('Only SM can stop a special price.');
 const row=(await c.query('UPDATE sales_special_prices SET active=FALSE,stopped_at=NOW(),stopped_by=$2 WHERE id=$1 AND active=TRUE RETURNING id',[id,u.id])).rows[0];if(!row)throw Error('This special price is already stopped or missing.');
 await c.query('INSERT INTO sales_control_events(id,actor_id,actor_username,action,target,payload) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),u.id,u.username,'Special price stopped',id,{}]);return {ok:true};
}
export async function validateSpecialPrice(c:C,u:Actor,id:string|undefined,sku:string,rate:number,netRate:number){
 if(!id)return null;
 if(!isStockControlledSalesAccount(u))throw Error("This special price is not assigned to your sales account.");
 const row=(await c.query(`SELECT * FROM sales_special_prices WHERE id=$1 AND product_sku=$2 AND active=TRUE AND expires_at>NOW() AND (jsonb_array_length(target_ids)=0 OR target_ids @> $3::jsonb) FOR SHARE`,[id,sku,JSON.stringify([u.id])])).rows[0];
 if(!row)throw Error('The SM special price has expired, stopped or is not assigned to you. Refresh the catalogue.');
 if(Math.abs(rate-Number(row.special_rate))>0.00001||Math.abs(netRate-Number(row.special_rate))>0.00001)throw Error('Use the exact SM special price without additional CD/TOD discounts.');
 return {id:row.id,title:row.title,rate:Number(row.special_rate)};
}
