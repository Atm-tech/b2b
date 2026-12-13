import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { salesAvailable } from "../src/sales-controls.js";

const url = process.env.STOCK_V2_TEST_DATABASE_URL;
test("warehouse cutoff preserves opening and accepts only current receipts and holds", {skip: !url}, async () => {
  const db = new Client({connectionString:url});
  await db.connect();
  try {
    await db.query(`BEGIN;
      CREATE SCHEMA cutoff_test;
      SET LOCAL search_path TO cutoff_test;
      CREATE TABLE legacy_stock_baselines(warehouse_id text,product_sku text,cutoff timestamptz,source_hash text);
      CREATE TABLE legacy_stock_history_orders(order_id text primary key,warehouse_id text,product_sku text,source_hash text);
      CREATE TABLE sales_orders(id text,warehouse_id text,product_sku text,created_at timestamptz,quantity float,status text);
      CREATE TABLE sales_cart_holds(id uuid,state text,expires_at timestamptz,lines jsonb);
      CREATE TABLE purchase_orders(id text,warehouse_id text,created_at timestamptz,product_sku text,quantity_ordered float,quantity_received float,status text);
      CREATE TABLE receipt_checks(grc_number text,purchase_order_id text,warehouse_id text,created_at timestamptz,received_quantity float,flagged boolean);
      CREATE TABLE inventory_lots(lot_id text,warehouse_id text,product_sku text,created_at timestamptz,source_type text,source_order_id text,receipt_reference text,quantity_available float,quantity_reserved float DEFAULT 0,quantity_blocked float DEFAULT 0);
      INSERT INTO legacy_stock_baselines VALUES ('W','A','2026-12-07','hash');
      INSERT INTO sales_orders VALUES ('old','W','B','2026-12-07',52,'Booked');
      INSERT INTO purchase_orders VALUES ('old','W','2026-12-06','B',10,10,'Closed'),('new','W','2026-12-08','B',40,36,'Partially Received');
      INSERT INTO receipt_checks VALUES ('r1','old','W','2026-12-09',10,false),('r2','new','W','2026-12-09',36,false);
      INSERT INTO inventory_lots VALUES
        ('a','W','A','2026-12-01','Purchase','prior',null,5),
        ('b','W','B','2026-12-01','Purchase','prior',null,20),
        ('c','W','B','2026-12-09','Purchase','old','r1',10);`);
    await db.query(readFileSync(new URL("../../../postgres/init/004-warehouse-cutoff.sql",import.meta.url),"utf8"));
    await db.query(`SELECT activate_stock_cutoff('W','hash');
      INSERT INTO inventory_lots VALUES ('d','W','B','2026-12-09','Purchase','new','r2',36);
      INSERT INTO sales_orders VALUES ('late','W','B','2026-12-06',6,'Booked'),('current','W','B','2026-12-08',2,'Booked');
      SELECT activate_stock_cutoff('W','hash');`);
    assert.equal(await salesAvailable(db,'W','A'),5);
    assert.equal(await salesAvailable(db,'W','B'),34);
    await assert.rejects(db.query("INSERT INTO inventory_lots VALUES ('e','W','B','2026-12-10','Purchase','old','r1',10)"),/opening cutoff/);
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});
