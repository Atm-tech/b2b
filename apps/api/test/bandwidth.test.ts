import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import express from "express";
import compression from "compression";
import { snapshotReply, measureTraffic, flushTraffic } from "../src/bandwidth.js";
import { restoreSnapshot } from "../../web/src/refreshSnapshot.js";

test("refresh restores complete data after updates, deletions and reorder",()=>{
  const before = {rows:[1,2,3],gone:[4],flag:true};
  const first = snapshotReply(before,"A");
  const after = {rows:[3,2],added:[5],flag:false};
  const update = snapshotReply(after,"A",first.version);
  assert.ok("changes" in update);
  assert.deepEqual(restoreSnapshot(JSON.parse(JSON.stringify(update)),JSON.stringify(before)),after);
  assert.ok("full" in snapshotReply(after,"B",first.version));
  assert.ok("full" in snapshotReply(after,"A","missing"));
  const next = {rows:[3,2,4],added:[],flag:false};
  assert.deepEqual(restoreSnapshot(JSON.parse(JSON.stringify(snapshotReply(next,"A",update.version))),JSON.stringify(after)),next);
});

test("one changed record avoids resending the rest",()=>{
  const rows = Array.from({length:1000},(_,id)=>({id,name:"Product "+id,quantity:id%23}));
  const first = snapshotReply({rows},"example");
  rows[18].quantity++;
  const delta = snapshotReply({rows},"example",first.version);
  const bytes = (obj:object)=>gzipSync(JSON.stringify(obj)).length;
  console.log("gzip bytes",bytes({rows}),bytes(delta));
  assert.ok(bytes(delta)<bytes({rows})/10);
});

test("traffic log counts compressed bytes without filenames or query strings",async()=>{
  const app = express();
  app.use(measureTraffic,compression());
  app.get("/asset/:id",(_req,res)=>res.send("x".repeat(5000)));
  const server = app.listen(0,"127.0.0.1");
  const print = console.info;
  try {
    await new Promise<void>(resolve=>server.once("listening",resolve));
    const address = server.address();
    assert.ok(address && typeof address==="object");
    const response = await fetch("http://127.0.0.1:"+address.port+"/asset/private?secret=value",{headers:{"accept-encoding":"gzip"}});
    assert.equal((await response.text()).length,5000);
    let log = "";
    console.info = line=>{log=line;};
    flushTraffic();
    assert.deepEqual(JSON.parse(log).top,[["GET /asset/:id",{requests:1,bytes:gzipSync("x".repeat(5000)).length}]]);
  } finally {console.info=print;server.close();}
});

test("proof links expire after five minutes and target the configured object",async()=>{
  Object.assign(process.env,{R2_ACCOUNT_ID:"example",R2_ACCESS_KEY_ID:"test",R2_SECRET_ACCESS_KEY:"dummy",R2_BUCKET_NAME:"test-bucket",R2_OBJECT_PREFIX:"proofs"});
  const {proofLink} = await import("../src/object-storage.js");
  const link = new URL(await proofLink("payment-proofs","example.png"));
  assert.equal(link.searchParams.get("X-Amz-Expires"),"300");
  assert.ok(link.pathname.endsWith("/proofs/payment-proofs/example.png"));
  assert.ok(link.searchParams.has("X-Amz-Signature"));
});
