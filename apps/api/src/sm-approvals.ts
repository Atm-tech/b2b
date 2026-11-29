import type {PoolClient} from 'pg';
export async function smApprovalNotifications(db:Pick<PoolClient,'query'>,page=1){
 if(!Number.isSafeInteger(page)||page<1||page>100000)throw Error('Choose a valid approval page.');
 const result=await db.query(`WITH pending AS (
  SELECT r.id::text AS id,r.kind AS type,r.target AS reference,u.username AS requester,r.reason,r.created_at
  FROM sales_control_requests r JOIN users u ON u.id=r.owner_id WHERE r.status='Pending'
  UNION ALL
  SELECT r.id,'Sales return',r.order_id,r.owner_name,r.category||': '||CASE WHEN r.status='Discrepancy' THEN r.warehouse_note ELSE r.note END,r.created_at
  FROM sales_return_transfers r WHERE r.status IN ('Pending SM','Discrepancy')
  UNION ALL
  SELECT e.id::text,'Delivery exception',e.order_id,e.agent_username,COALESCE(e.report_json->>'kind','Delivery exception')||': '||COALESCE(e.report_json->>'reason',''),e.updated_at
  FROM delivery_exceptions e WHERE e.status='Awaiting Seller'
  UNION ALL
  SELECT v.id::text,'Collection visit',ARRAY_TO_STRING(ARRAY(SELECT JSONB_ARRAY_ELEMENTS_TEXT(v.order_ids)),', '),v.agent_username,v.kind||': '||v.note,v.created_at
  FROM collection_visit_reports v WHERE v.status='Pending SM'
 ) SELECT (SELECT COUNT(*)::int FROM pending) AS total,
  (SELECT MAX(created_at) FROM pending) AS latest,
  COALESCE((SELECT JSONB_OBJECT_AGG(type,n) FROM (SELECT type,COUNT(*)::int AS n FROM pending GROUP BY type) counts),'{}') AS counts,
  COALESCE((SELECT JSONB_AGG(item) FROM (SELECT * FROM pending ORDER BY created_at,id LIMIT 10 OFFSET $1) item),'[]') AS items`,[(page-1)*10]);
 return {...result.rows[0],page,pageSize:10};
}
