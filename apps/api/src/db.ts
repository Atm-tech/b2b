import {initializeWarehousePicking,assertWarehousePickingReady} from './warehouse-picking.js';
import {reconcileCatalogTaxonomy} from './catalog-taxonomy.js';
import {operationTimestamp} from './operation-date.js';
import {canEditCounterparty,validateAdditionalBarcodes} from '@aapoorti-b2b/domain';
import {assertAvailableCodes,resolveMrpProduct,initializeBarcodeMrp,syncCatalogPricing} from './barcode-mrp.js';
import {initializeOwnerLedger} from './owner-ledger.js';
import {initializeAnalystAccount} from './analyst-access.js';
import {initializeStaffRoster,matchesStaffPassword} from './staff-roster.js';
import {initializeStockV2} from './stock-v2-routes.js';
import {initializeTerminalSessions,claimTerminalSession,terminalSessionStatus} from './terminal-sessions.js';
import {waitForSnapshotRefresh} from "./snapshot-refresh.js";
import {isOwnerAccount} from "@aapoorti-b2b/domain";
import {initializeUatReset} from "./uat-reset.js";
import {runCacheTrackedTransaction} from "./transaction-cache.js";
import {initializeUat,assertUatOrder,scopeUatSnapshot,uatResources} from "./uat.js";
import {strictStockMode,assertStockPolicy} from "./stock-policy.js";
import {initializeWorkflowChannels,assertWorkflowContext,workflowContext} from "./workflow-channel.js";
import {initializeCollectionOperations,assignCollection,assertCollectionActor} from "./collection-operations.js";
import {initializeSystemErrorLog} from "./system-error-log.js";
import { initializeReturnTransfers } from "./sales-return-transfers.js";
import { salesReturnStock, validateLinkedSalesReturn } from "./sales-return-validation.js";
import { validateSpecialPrice } from "./sales-special-prices.js";
import { initializeSalesControls, lockSalesStock, salesAvailable, salesHeldByProduct, prepareHeldCheckout, finishHeldCheckout } from "./sales-controls.js";
import { isManagedSalesAccount, isStockControlledSalesAccount, isSalesTeamManager } from "@aapoorti-b2b/domain";
import { scopeSalesTeamSnapshot } from "@aapoorti-b2b/domain";
import {reconcileRetailerFinance,settlement} from './retailer-finance.js';
import { isGenesisOperator, emptyGenesisB2bSnapshot } from "@aapoorti-b2b/domain";
import { WHATSAPP_COLLECTION_TOLERANCE } from './whatsapp-collection-utils.js';
import { assertNoPackingHold } from "./packing-guards.js";
import { assertDeliveryExceptionUpdate } from "./delivery-exceptions.js";
import {prepareDeliveryExceptionPayment,syncDeliveryExceptionPayment} from './delivery-exception-billing.js';
import "dotenv/config";
import { isWhatsAppWarehouseUser, whatsappWarehouseSnapshot, warehouseSalesmanIds } from "./warehouse-order-visibility.js";
import { isDeliveryCollectionAgent } from "./whatsapp-utils.js";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { calculateSalesAmounts, calculateTaxAmounts, inferProductWeightKg, productWeightSearchText } from "@aapoorti-b2b/domain";
import { whatsappCatalogMinimums, whatsappCatalogMrps, whatsappCatalogProductAliases, whatsappCatalogSalePrices } from "./whatsapp-catalog-minimums.js";
import { whatsappCatalogBoxPacks } from "./whatsapp-catalog-box-packs.js";
import type {
  AppSnapshot,
  AppUser,
  Counterparty,
  CounterpartyType,
  DeliveryConsignment,
  DeliveryDocket,
  DeliveryTask,
  GoodsWarrantOutlet,
  GoodsWarrantPaymentMode,
  GoodsWarrantRecord,
  InventoryLot,
  LedgerEntry,
  NoteRecord,
  CashTiming,
  PaymentMethodSetting,
  PaymentMode,
  PaymentRecord,
  ProbationarySaleRecord,
  ProductMaster,
  ProductSlab,
  PurchaseOrder,
  PurchaseReturn,
  ReceiptCheck,
  ReturnReason,
  SalesOrder,
  SalesReturn,
  StockSummary,
  UserRole,
  Warehouse
} from "@aapoorti-b2b/domain";

type CurrentUser = {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  roles: UserRole[];
  warehouseIds?: string[];
};

type DbClient = Pick<PoolClient, "query">;

const sourceDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(sourceDir, "../../..");
const schemaSql = readFileSync(path.join(repoRoot, "postgres/init/001-schema.sql"), "utf8");
const salesOrderHistorySql = readFileSync(path.join(repoRoot, "postgres/init/003-sales-order-history.sql"), "utf8");
const indexSql = readFileSync(path.join(repoRoot, "postgres/init/002-indexes.sql"), "utf8");

const postgresHost = process.env.POSTGRES_HOST || "127.0.0.1";
const postgresPort = Number(process.env.POSTGRES_PORT || 5432);
const postgresDatabase = process.env.POSTGRES_DB || "aapoorti_b2b";
const postgresUser = process.env.POSTGRES_USER || "aapoorti_app";
const postgresPassword = process.env.POSTGRES_PASSWORD || "aapoorti123";

export const databasePath =
  process.env.DATABASE_URL ||
  `postgresql://${postgresUser}:${postgresPassword}@${postgresHost}:${postgresPort}/${postgresDatabase}`;

const databaseUrl = process.env.DATABASE_URL;
const sslEnabled =
  process.env.PGSSLMODE === "require" ||
  process.env.PGSSL === "true" ||
  Boolean(databaseUrl && /render\.com/i.test(databaseUrl));

const pool = new Pool({
  connectionString: databaseUrl,
  host: databaseUrl ? undefined : postgresHost,
  port: databaseUrl ? undefined : postgresPort,
  database: databaseUrl ? undefined : postgresDatabase,
  user: databaseUrl ? undefined : postgresUser,
  password: databaseUrl ? undefined : postgresPassword,
  ssl: sslEnabled ? { rejectUnauthorized: false } : undefined,
  max: Number(process.env.PGPOOL_MAX || 10),
  idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 30_000)
});

let databaseState:'starting'|'ready'|'failed'='starting';
export const databaseReadiness=()=>databaseState;
const ready = initializeDatabase().then(()=>{databaseState='ready';},error=>{databaseState='failed';throw error;});

async function initializeDatabase() {
  await pool.query(schemaSql);
  await initializeStockV2(pool);
  await initializeBarcodeMrp(pool);
  await initializeTerminalSessions(pool);
  await pool.query(salesOrderHistorySql);
  await ensureCompatibilityColumns();
  await initializeSalesControls(pool);
  await pool.query(readFileSync(path.join(repoRoot, "postgres/init/004-warehouse-cutoff.sql"), "utf8"));
  await initializeReturnTransfers(pool);
  await initializeCollectionOperations(pool);
  await initializeWorkflowChannels(pool);
  await initializeWarehousePicking(pool);
  await initializeUat(pool);
  await initializeUatReset(pool);
  await pool.query(`INSERT INTO sales_collection_assignments(order_id,collector_username,assigned_by)
    SELECT f.order_id,u.username,f.owner_id FROM retailer_collection_followups f JOIN users u ON lower(u.username)=lower(f.collector_username) WHERE u.active AND (u.role IN ('Collection Agent','Delivery','Out Delivery') OR u.roles_json ?| ARRAY['Collection Agent','Delivery','Out Delivery'])
    ON CONFLICT DO NOTHING`);
  await pool.query(`WITH latest AS (
    SELECT DISTINCT ON(COALESCE(s.cart_id,s.id)) COALESCE(s.cart_id,s.id) AS order_id,s.salesman_id,trim(substring(n.note from length('Collection assignment:')+1)) AS collector
    FROM note_records n JOIN sales_orders s ON s.id=n.entity_id OR s.cart_id=n.entity_id
    WHERE n.entity_type='Sales Order' AND n.note LIKE 'Collection assignment:%' ORDER BY COALESCE(s.cart_id,s.id),n.created_at DESC,n.id DESC
  ) INSERT INTO sales_collection_assignments(order_id,collector_username,assigned_by)
    SELECT l.order_id,u.username,l.salesman_id FROM latest l JOIN users u ON lower(u.username)=lower(l.collector) OR (lower(u.full_name)=lower(l.collector) AND NOT EXISTS(SELECT 1 FROM users other WHERE other.active AND other.id<>u.id AND lower(other.full_name)=lower(l.collector)))
    WHERE u.active AND (u.role IN ('Collection Agent','Delivery','Out Delivery') OR u.roles_json ?| ARRAY['Collection Agent','Delivery','Out Delivery']) ON CONFLICT DO NOTHING`);
  await initializeSystemErrorLog(pool);
  await pool.query(`
    DELETE FROM delivery_dockets duplicate
    USING delivery_dockets keeper
    WHERE duplicate.sales_order_id = keeper.sales_order_id
      AND duplicate.id <> keeper.id
      AND (
        duplicate.created_at > keeper.created_at
        OR (duplicate.created_at = keeper.created_at AND duplicate.id > keeper.id)
      );
  `);
  await pool.query(indexSql);
  await seedDatabase();
  await withTransaction(initializeStaffRoster);
  await withTransaction(initializeAnalystAccount);
  await withTransaction(initializeOwnerLedger);
  await syncWhatsAppCatalogMinimums();
  await reconcileFinancialTotals();
  await backfillProductWeights();
  await withTransaction(reconcileCatalogTaxonomy);
}

async function reconcileFinancialTotals() {
  await pool.query(`
    -- A zero legacy CD/TOD rate meant "not supplied". If a client also created a
    -- full-value discount, preserve the billed amount and remove that invalid discount.
    UPDATE sales_orders
    SET cd_tod_rate = rate, cd_amount = 0, tod_amount = 0
    WHERE cd_tod_rate <= 0
      AND cd_amount + tod_amount > 0
      AND ABS((cd_amount + tod_amount) - (taxable_amount + gst_amount)) <= 0.02;

    UPDATE purchase_orders
    SET total_amount = ROUND((taxable_amount + gst_amount)::numeric, 2)::double precision
    WHERE ABS(total_amount - ROUND((taxable_amount + gst_amount)::numeric, 2)::double precision) > 0.009;

    UPDATE sales_orders
    SET total_amount = ROUND(GREATEST(0, taxable_amount + gst_amount - cd_amount - tod_amount)::numeric, 2)::double precision
    WHERE ABS(total_amount - ROUND(GREATEST(0, taxable_amount + gst_amount - cd_amount - tod_amount)::numeric, 2)::double precision) > 0.009;

    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_total_matches_tax') THEN
        ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_total_matches_tax
          CHECK (ABS(total_amount - ROUND((taxable_amount + gst_amount)::numeric, 2)::double precision) <= 0.009) NOT VALID;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_orders_total_matches_discounts') THEN
        ALTER TABLE sales_orders ADD CONSTRAINT sales_orders_total_matches_discounts
          CHECK (ABS(total_amount - ROUND(GREATEST(0, taxable_amount + gst_amount - cd_amount - tod_amount)::numeric, 2)::double precision) <= 0.009) NOT VALID;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_orders_discount_matches_net_rate') THEN
        ALTER TABLE sales_orders ADD CONSTRAINT sales_orders_discount_matches_net_rate
          CHECK (
            cd_tod_rate >= 0 AND cd_tod_rate <= rate AND cd_amount >= 0 AND tod_amount >= 0
            AND (
              (cd_amount + tod_amount <= 0.01 AND (cd_tod_rate = 0 OR ABS(cd_tod_rate - rate) <= 0.0001))
              OR ABS((cd_amount + tod_amount) - ((rate - cd_tod_rate) * quantity)) <= 0.021
            )
          ) NOT VALID;
      END IF;
    END $$;

    ALTER TABLE purchase_orders VALIDATE CONSTRAINT purchase_orders_total_matches_tax;
    ALTER TABLE sales_orders VALIDATE CONSTRAINT sales_orders_total_matches_discounts;
    ALTER TABLE sales_orders VALIDATE CONSTRAINT sales_orders_discount_matches_net_rate;

    WITH purchase_totals AS (
      SELECT COALESCE(cart_id, id) AS order_id,
             CASE WHEN BOOL_AND(status = 'Cancelled') THEN 0 ELSE SUM(total_amount) END AS goods_value
      FROM purchase_orders
      GROUP BY COALESCE(cart_id, id)
    )
    UPDATE ledger_entries ledger
    SET goods_value = totals.goods_value,
        pending_amount = totals.goods_value - ledger.paid_amount,
        status = CASE
          WHEN totals.goods_value - ledger.paid_amount <= 0 THEN 'Settled'
          WHEN ledger.paid_amount > 0 THEN 'Partial'
          ELSE 'Pending'
        END
    FROM purchase_totals totals
    WHERE ledger.side = 'Purchase' AND ledger.linked_order_id = totals.order_id;

    WITH sales_totals AS (
      SELECT COALESCE(cart_id, id) AS order_id,
             CASE WHEN BOOL_AND(status = 'Cancelled') THEN 0 ELSE SUM(total_amount + delivery_charge) END AS goods_value
      FROM sales_orders
      GROUP BY COALESCE(cart_id, id)
    )
    UPDATE ledger_entries ledger
    SET goods_value = totals.goods_value,
        pending_amount = totals.goods_value - ledger.paid_amount,
        status = CASE
          WHEN totals.goods_value - ledger.paid_amount <= 0 THEN 'Settled'
          WHEN ledger.paid_amount > 0 THEN 'Partial'
          ELSE 'Pending'
        END
    FROM sales_totals totals
    WHERE ledger.side = 'Sales' AND ledger.linked_order_id = totals.order_id;
  `);
}

async function backfillProductWeights() {
  const products = await pool.query<Record<string, unknown>>(
    `SELECT sku, name, size, short_name, article_name, item_name, remarks
     FROM products
     WHERE default_weight_kg <= 0`
  );
  for (const product of products.rows) {
    const inferredWeight = inferProductWeightKg([
      product.size,
      product.name,
      product.sku,
      product.short_name,
      product.article_name,
      product.item_name,
      product.remarks
    ].filter(Boolean).join(" "));
    if (inferredWeight > 0) {
      await pool.query("UPDATE products SET default_weight_kg = $1 WHERE sku = $2 AND default_weight_kg <= 0", [inferredWeight, product.sku]);
    }
  }
}

async function syncWhatsAppCatalogMinimums() {
  const names = whatsappCatalogMinimums.map((item) => item.articleName);
  const quantities = whatsappCatalogMinimums.map((item) => item.minimumOrderQuantity);
  const salePrices = whatsappCatalogMinimums.map((item) => whatsappCatalogSalePrices[item.articleName]);
  const mrps = whatsappCatalogMinimums.map((item) => whatsappCatalogMrps[item.articleName]);
  const aliases = whatsappCatalogMinimums.map((item) => whatsappCatalogProductAliases[item.articleName] || "");
  // The workbook remains the source of truth for the production catalogue, but
  // dedicated WhatsApp test products must survive startup/deploy reconciliation.
  await pool.query("UPDATE products SET whatsapp_catalog_enabled = FALSE WHERE sku NOT LIKE 'WA-TEST-%'");
  const updated=await syncCatalogPricing(pool,names,quantities,salePrices,mrps,aliases);
  if(updated.rows.length<whatsappCatalogMinimums.length){console.warn(`WhatsApp catalogue MOQ sync matched ${updated.rows.length} of ${whatsappCatalogMinimums.length} workbook rows.`);}
  // Match the box workbook independently: changed pack sizes must not inherit
  // another article's box count just because they occupy the same workbook row.
  await pool.query(
    `WITH product_keys AS MATERIALIZED (
       SELECT sku,REGEXP_REPLACE(UPPER(sku), '[^A-Z0-9]+', '', 'g') AS sku_key,
         REGEXP_REPLACE(UPPER(COALESCE(NULLIF(article_name,''),name)), '[^A-Z0-9]+', '', 'g') AS name_key FROM products
     ), source AS MATERIALIZED (
       SELECT *,REGEXP_REPLACE(UPPER(article_name), '[^A-Z0-9]+', '', 'g') AS article_key
       FROM UNNEST($1::text[], $2::integer[], $3::text[])
         AS source_values(article_name, pieces_per_box, product_sku)
     )
     UPDATE products product SET pieces_per_box = source.pieces_per_box
     FROM source,product_keys keys
     WHERE product.sku=keys.sku AND (
          (source.product_sku <> '' AND keys.sku = source.product_sku)
          OR keys.sku_key=source.article_key OR keys.name_key=source.article_key)
       AND product.pieces_per_box IS DISTINCT FROM source.pieces_per_box`,
    [whatsappCatalogBoxPacks.map(item => item.articleName),
     whatsappCatalogBoxPacks.map(item => item.piecesPerBox),
     whatsappCatalogBoxPacks.map(item => whatsappCatalogProductAliases[item.articleName] || "")]
  );
}

async function ensureCompatibilityColumns() {
  await pool.query(`
    -- Existing deployments may already have these checks while still containing
    -- legacy rows that need the compatibility backfills below. PostgreSQL enforces
    -- even NOT VALID checks on rows touched by ALTER/UPDATE, so repair the data
    -- before reconcileFinancialTotals recreates and validates the constraints.
    ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_total_matches_tax;
    ALTER TABLE sales_orders DROP CONSTRAINT IF EXISTS sales_orders_total_matches_discounts;
    ALTER TABLE sales_orders DROP CONSTRAINT IF EXISTS sales_orders_discount_matches_net_rate;

    ALTER TABLE users ADD COLUMN IF NOT EXISTS warehouse_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE voice_training_examples ADD COLUMN IF NOT EXISTS audio_data BYTEA;
    ALTER TABLE voice_training_examples ADD COLUMN IF NOT EXISTS training_module TEXT NOT NULL DEFAULT 'Sales';
    ALTER TABLE products ADD COLUMN IF NOT EXISTS default_gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS default_tax_mode TEXT NOT NULL DEFAULT 'Exclusive';
    ALTER TABLE products ADD COLUMN IF NOT EXISTS sub_category TEXT NOT NULL DEFAULT '';
    ALTER TABLE products ADD COLUMN IF NOT EXISTS is_seasonal BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS offer_label TEXT NOT NULL DEFAULT '';
    ALTER TABLE products ADD COLUMN IF NOT EXISTS offer_price DOUBLE PRECISION;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS catalog_image_key TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS catalog_image_source_url TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS catalog_image_updated_at TIMESTAMPTZ;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS minimum_order_quantity DOUBLE PRECISION NOT NULL DEFAULT 1;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS pieces_per_box INTEGER;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS whatsapp_catalog_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);
    CREATE INDEX IF NOT EXISTS idx_products_sub_category ON products(sub_category);
    CREATE INDEX IF NOT EXISTS idx_products_seasonal_offer ON products(is_seasonal, offer_price) WHERE is_seasonal OR offer_price IS NOT NULL;
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS location_label TEXT;
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS delivery_address TEXT NOT NULL DEFAULT '';
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS delivery_city TEXT NOT NULL DEFAULT '';
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS bank_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS bank_account_number TEXT NOT NULL DEFAULT '';
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS ifsc_code TEXT NOT NULL DEFAULT '';
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS channel_scope TEXT NOT NULL DEFAULT 'All';
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS allow_later_collection BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS allow_partial_collection BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS allow_cheque_collection BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE counterparties ADD COLUMN IF NOT EXISTS collection_tolerance DOUBLE PRECISION NOT NULL DEFAULT 5;
    ALTER TABLE counterparties ALTER COLUMN collection_tolerance SET DEFAULT 5;
    ALTER TABLE whatsapp_retailers ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE whatsapp_retailers ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ;
    ALTER TABLE whatsapp_retailers ADD COLUMN IF NOT EXISTS tags_json JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE whatsapp_wishlist_requests ADD COLUMN IF NOT EXISTS matched_product_sku TEXT;
    ALTER TABLE whatsapp_wishlist_requests ADD COLUMN IF NOT EXISTS resolution_note TEXT NOT NULL DEFAULT '';
    ALTER TABLE whatsapp_offer_lines ADD COLUMN IF NOT EXISTS max_quantity DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE whatsapp_wishlist_requests ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
    ALTER TABLE whatsapp_service_tickets ADD COLUMN IF NOT EXISTS unread_staff_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE whatsapp_service_tickets ADD COLUMN IF NOT EXISTS last_message_preview TEXT NOT NULL DEFAULT '';
    ALTER TABLE whatsapp_service_tickets ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMPTZ;
    ALTER TABLE whatsapp_service_tickets ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
    ALTER TABLE whatsapp_service_tickets ADD COLUMN IF NOT EXISTS closed_by TEXT;
    ALTER TABLE whatsapp_registration_requests ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
    ALTER TABLE whatsapp_registration_requests ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
    ALTER TABLE whatsapp_registration_requests ADD COLUMN IF NOT EXISTS location_label TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS web_push_subscriptions (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      subscription_json JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_web_push_subscriptions_user ON web_push_subscriptions(user_id);
    CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_entity_created ON whatsapp_messages(related_entity_type, related_entity_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_whatsapp_live_chat_unread ON whatsapp_service_tickets(salesman_id, unread_staff_count, last_message_at DESC) WHERE kind='Live Chat' AND status='Open';
    DO $$
    DECLARE constraint_name TEXT;
    DECLARE index_name TEXT;
    BEGIN
      FOR constraint_name IN
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        JOIN unnest(con.conkey) WITH ORDINALITY AS cols(attnum, ord) ON TRUE
        JOIN pg_attribute attr ON attr.attrelid = rel.oid AND attr.attnum = cols.attnum
        WHERE rel.relname = 'counterparties'
          AND nsp.nspname = current_schema()
          AND con.contype = 'u'
        GROUP BY con.conname
        HAVING COUNT(*) = 1 AND MIN(attr.attname) = 'ifsc_code'
      LOOP
        EXECUTE format('ALTER TABLE counterparties DROP CONSTRAINT IF EXISTS %I', constraint_name);
      END LOOP;

      FOR index_name IN
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = current_schema()
          AND tablename = 'counterparties'
          AND indexdef ILIKE '%UNIQUE INDEX%'
          AND indexdef ILIKE '%(ifsc_code)%'
      LOOP
        EXECUTE format('DROP INDEX IF EXISTS %I', index_name);
      END LOOP;
    END $$;
    ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS taxable_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS tax_mode TEXT NOT NULL DEFAULT 'Exclusive';
    ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS cart_id TEXT;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS taxable_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS cd_tod_rate DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS cd_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS tod_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS tax_mode TEXT NOT NULL DEFAULT 'Exclusive';
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS cart_id TEXT;
    ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS billing_type TEXT NOT NULL DEFAULT 'B2C';
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_kind TEXT NOT NULL DEFAULT 'Order';
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS counterparty_id TEXT;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS counterparty_name TEXT;
    ALTER TABLE receipt_checks ADD COLUMN IF NOT EXISTS container_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE receipt_checks ADD COLUMN IF NOT EXISTS net_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE receipt_checks ADD COLUMN IF NOT EXISTS weighing_proof_name TEXT;
    UPDATE receipt_checks SET net_weight_kg = actual_weight_kg - container_weight_kg WHERE net_weight_kg = 0;
    ALTER TABLE delivery_dockets ADD COLUMN IF NOT EXISTS container_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE delivery_dockets ADD COLUMN IF NOT EXISTS weighing_proof_name TEXT;
    ALTER TABLE delivery_tasks ADD COLUMN IF NOT EXISTS route_json JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE delivery_tasks ADD COLUMN IF NOT EXISTS consignment_id TEXT;
    ALTER TABLE delivery_tasks ADD COLUMN IF NOT EXISTS transport_type TEXT NOT NULL DEFAULT 'Internal';
    ALTER TABLE delivery_tasks ADD COLUMN IF NOT EXISTS vehicle_number TEXT;
    ALTER TABLE delivery_tasks ADD COLUMN IF NOT EXISTS freight_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS purchase_returns (
      id TEXT PRIMARY KEY,
      return_group_id TEXT NOT NULL,
      mode TEXT NOT NULL,
      linked_order_id TEXT,
      linked_order_line_id TEXT,
      supplier_id TEXT NOT NULL,
      warehouse_id TEXT NOT NULL,
      product_sku TEXT NOT NULL,
      quantity DOUBLE PRECISION NOT NULL,
      rate DOUBLE PRECISION NOT NULL,
      reason TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      photo_name TEXT,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS sales_returns (
      id TEXT PRIMARY KEY,
      return_group_id TEXT NOT NULL,
      mode TEXT NOT NULL,
      linked_order_id TEXT,
      linked_order_line_id TEXT,
      shop_id TEXT NOT NULL,
      warehouse_id TEXT NOT NULL,
      product_sku TEXT NOT NULL,
      quantity DOUBLE PRECISION NOT NULL,
      rate DOUBLE PRECISION NOT NULL,
      reason TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      photo_name TEXT,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS probationary_sales (
      id TEXT PRIMARY KEY,
      sales_order_id TEXT NOT NULL,
      sales_cart_id TEXT,
      shop_id TEXT NOT NULL,
      salesman_id BIGINT NOT NULL,
      warehouse_id TEXT NOT NULL,
      product_sku TEXT NOT NULL,
      available_quantity_at_sale DOUBLE PRECISION NOT NULL,
      sold_quantity DOUBLE PRECISION NOT NULL,
      probationary_quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
      original_probationary_quantity DOUBLE PRECISION NOT NULL,
      pending_probationary_quantity DOUBLE PRECISION NOT NULL,
      rate DOUBLE PRECISION NOT NULL,
      taxable_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
      gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      tax_mode TEXT NOT NULL DEFAULT 'Exclusive',
      total_amount DOUBLE PRECISION NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      cleared_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE probationary_sales ADD COLUMN IF NOT EXISTS probationary_quantity DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE probationary_sales ADD COLUMN IF NOT EXISTS original_probationary_quantity DOUBLE PRECISION NOT NULL DEFAULT 0;
    ALTER TABLE probationary_sales ADD COLUMN IF NOT EXISTS pending_probationary_quantity DOUBLE PRECISION NOT NULL DEFAULT 0;
    UPDATE probationary_sales
    SET probationary_quantity = CASE
      WHEN probationary_quantity = 0 AND original_probationary_quantity > 0 THEN original_probationary_quantity
      WHEN probationary_quantity = 0 AND pending_probationary_quantity > 0 THEN pending_probationary_quantity
      ELSE probationary_quantity
    END;
    ALTER TABLE probationary_sales ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Pending';
    ALTER TABLE probationary_sales ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMPTZ;
    UPDATE purchase_orders SET taxable_amount = quantity_ordered * rate WHERE taxable_amount = 0;
    UPDATE sales_orders SET taxable_amount = quantity * rate WHERE taxable_amount = 0;
    CREATE TABLE IF NOT EXISTS delivery_dockets (
      id TEXT PRIMARY KEY,
      sales_order_id TEXT NOT NULL,
      shop_id TEXT NOT NULL,
      product_sku TEXT NOT NULL,
      warehouse_id TEXT NOT NULL,
      quantity DOUBLE PRECISION NOT NULL,
      weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
      consignment_id TEXT,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS delivery_consignments (
      id TEXT PRIMARY KEY,
      docket_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      warehouse_id TEXT NOT NULL,
      assigned_to TEXT NOT NULL DEFAULT '',
      total_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS goods_warrants (
      id TEXT PRIMARY KEY,
      warrant_number TEXT NOT NULL UNIQUE,
      outlet TEXT NOT NULL,
      issued_to TEXT NOT NULL DEFAULT '',
      issuer_name TEXT NOT NULL DEFAULT '',
      received_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      amount DOUBLE PRECISION NOT NULL,
      payment_mode TEXT NOT NULL,
      cheque_number TEXT,
      cash_collected_on DATE,
      issue_on DATE NOT NULL DEFAULT CURRENT_DATE,
      valid_through DATE NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE goods_warrants ADD COLUMN IF NOT EXISTS issuer_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE goods_warrants ADD COLUMN IF NOT EXISTS issue_on DATE NOT NULL DEFAULT CURRENT_DATE;
    ALTER TABLE goods_warrants ADD COLUMN IF NOT EXISTS received_amount DOUBLE PRECISION NOT NULL DEFAULT 0;
    UPDATE goods_warrants
    SET issue_on = COALESCE(issue_on, cash_collected_on, DATE(created_at))
    WHERE issue_on IS NULL;
    UPDATE goods_warrants
    SET received_amount = CASE
      WHEN received_amount IS NULL OR received_amount <= 0 THEN amount
      ELSE received_amount
    END;
  `);
}

async function withTransaction<T>(run: (client: PoolClient) => Promise<T>) {
  return runCacheTrackedTransaction(rawTransaction,run,invalidateSnapshotCacheForSql);
}

async function rawTransaction<T>(run: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await assertWorkflowContext(client);
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function query<T extends QueryResultRow>(text: string, params: unknown[] = [], client?: DbClient) {
  const result = !client&&workflowContext() ? await withTransaction(c=>c.query<T>(text,params)) : await (client || pool).query<T>(text, params);
  if(!client) invalidateSnapshotCacheForSql(text);
  return result;
}

export async function executeDatabaseQuery<T extends QueryResultRow>(text: string, params: unknown[] = []) {
  await ready;
  return query<T>(text, params);
}

export async function executeDatabaseTransaction<T>(run: (client: DbClient) => Promise<T>) {
  await ready;
  return withTransaction(run);
}

/** Consistent reporting snapshot; never invalidate operational caches or allow writes. */
export async function executeDatabaseReadTransaction<T>(run: (client: DbClient) => Promise<T>) {
  await ready;
  const client=await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result=await run(client);
    await client.query('COMMIT');
    return result;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function one<T extends QueryResultRow>(text: string, params: unknown[] = [], client?: DbClient) {
  const result = await query<T>(text, params, client);
  return result.rows[0];
}

function now() {
  return new Date().toISOString();
}

function operationalDate(value?: string) {
  const text = String(value || "").trim();
  if (!text) return now();
  const dateOnly = text.match(/^\d{4}-\d{2}-\d{2}$/) ? `${text}T12:00:00.000Z` : text;
  const date = new Date(dateOnly);
  return Number.isNaN(date.getTime()) ? now() : date.toISOString();
}

function makeId(prefix: string) {
  return `${prefix}-${Math.floor(Date.now() / 1000)}-${Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, "0")}`;
}

function numberValue(value: unknown) {
  return Number(value || 0);
}

function stringValue(value: unknown) {
  return String(value || "");
}

function deliveryAssigneeList(value: string) {
  return Array.from(new Set(value.split(",").map((item) => item.trim()).filter(Boolean)));
}

function isoValue(value: unknown) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function rolesFromRow(row: Record<string, unknown>) {
  const roles = Array.isArray(row.roles_json) ? (row.roles_json as UserRole[]) : [];
  return roles.length > 0 ? roles : [String(row.role) as UserRole];
}

function defaultPaymentMethods(): PaymentMethodSetting[] {
  return [
    { code: "Cash", label: "Cash", active: true, allowsCashTiming: true },
    { code: "Card", label: "Card", active: true, allowsCashTiming: false },
    { code: "UPI", label: "UPI", active: true, allowsCashTiming: false },
    { code: "NEFT", label: "NEFT", active: true, allowsCashTiming: false },
    { code: "RTGS", label: "RTGS", active: true, allowsCashTiming: false },
    { code: "Cheque", label: "Cheque", active: false, allowsCashTiming: false }
  ];
}

async function seedDatabase() {
  const settingsCount = Number((await one<{ count: string }>("SELECT COUNT(*)::text AS count FROM settings"))?.count || "0");
  if (settingsCount === 0) {
    await query(
      "INSERT INTO settings (key, value_json) VALUES ($1, $2::jsonb), ($3, $4::jsonb)",
      ["payment_methods", JSON.stringify(defaultPaymentMethods()), "delivery_charge", JSON.stringify({ model: "Fixed", amount: 350 })]
    );
  }
  const seededUsers = [
    { username: "master", fullName: "MASTER", role: "Owner" as UserRole, password: "1234" },
    { username: "admin", fullName: "Administrator", role: "Admin" as UserRole, password: "1234" },
    { username: "dm", fullName: "Delivery Manager", role: "Delivery Manager" as UserRole, password: "dm" },
    { username: "da", fullName: "Data Analyst", role: "Data Analyst" as UserRole, password: "da" },
    { username: "in", fullName: "In Delivery", role: "In Delivery" as UserRole, password: "in" },
    { username: "out", fullName: "Delivery Out & Collection", role: "Out Delivery" as UserRole, roles: ["Out Delivery", "Collection Agent"], password: "out" }
  ];
  for (const user of seededUsers) {
    await query(
      `INSERT INTO users (username, full_name, mobile_number, role, roles_json, warehouse_ids_json, password, active, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, TRUE, $8)
       ON CONFLICT (username) DO NOTHING`,
      [user.username.trim().toLowerCase(), user.fullName, "", user.role, JSON.stringify(user.roles || [user.role]), JSON.stringify([]), user.password.trim().toLowerCase(), now()]
    );
  }
}

async function mapUsers(client?: DbClient): Promise<AppUser[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM users ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    id: numberValue(row.id),
    username: stringValue(row.username),
    fullName: stringValue(row.full_name),
    role: stringValue(row.role) as UserRole,
    roles: rolesFromRow(row),
    warehouseIds: Array.isArray(row.warehouse_ids_json) ? (row.warehouse_ids_json as string[]) : [],
    mobileNumber: stringValue(row.mobile_number),
    active: Boolean(row.active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: isoValue(row.created_at)
  }));
}

async function mapWarehouses(client?: DbClient): Promise<Warehouse[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM warehouses ORDER BY created_at ASC", [], client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    name: stringValue(row.name),
    city: stringValue(row.city),
    address: stringValue(row.address),
    type: stringValue(row.type) as Warehouse["type"],
    createdAt: isoValue(row.created_at)
  }));
}

async function mapProducts(client?: DbClient): Promise<ProductMaster[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM products ORDER BY category, sub_category, name", [], client);
  return rows.rows.map((row) => ({
    sku: stringValue(row.sku),
    name: stringValue(row.name),
    division: stringValue(row.division),
    department: stringValue(row.department),
    section: stringValue(row.section_name),
    category: stringValue(row.category),
    subCategory: stringValue(row.sub_category),
    unit: stringValue(row.unit),
    defaultGstRate: stringValue(row.default_tax_mode) === "NA" ? "NA" : numberValue(row.default_gst_rate) as ProductMaster["defaultGstRate"],
    defaultTaxMode: stringValue(row.default_tax_mode) as ProductMaster["defaultTaxMode"],
    defaultWeightKg: numberValue(row.default_weight_kg),
    toleranceKg: numberValue(row.tolerance_kg),
    tolerancePercent: numberValue(row.tolerance_percent),
    allowedWarehouseIds: Array.isArray(row.allowed_warehouse_ids_json) ? (row.allowed_warehouse_ids_json as string[]) : [],
    slabs: Array.isArray(row.slabs_json) ? (row.slabs_json as ProductSlab[]) : [],
    remarks: stringValue(row.remarks),
    category6: stringValue(row.category_6),
    siteName: stringValue(row.site_name),
    barcode: stringValue(row.barcode),
    additionalBarcodes: Array.isArray(row.additional_barcodes) ? row.additional_barcodes : [],
    supplierName: stringValue(row.supplier_name),
    hsnCode: stringValue(row.hsn_code),
    articleName: stringValue(row.article_name),
    itemName: stringValue(row.item_name),
    brand: stringValue(row.brand),
    shortName: stringValue(row.short_name),
    size: stringValue(row.size),
    rsp: row.rsp === null ? undefined : numberValue(row.rsp),
    mrp: row.mrp === null ? undefined : numberValue(row.mrp),
    isSeasonal: Boolean(row.is_seasonal),
    offerLabel: stringValue(row.offer_label),
    offerPrice: row.offer_price === null ? undefined : numberValue(row.offer_price),
    catalogImageKey: stringValue(row.catalog_image_key) || undefined,
    catalogImageSourceUrl: stringValue(row.catalog_image_source_url) || undefined,
    catalogImageUpdatedAt: row.catalog_image_updated_at ? isoValue(row.catalog_image_updated_at) : undefined,
    minimumOrderQuantity: Math.max(1, numberValue(row.minimum_order_quantity) || 1),
    piecesPerBox: numberValue(row.pieces_per_box) > 0 ? numberValue(row.pieces_per_box) : undefined,
    whatsappCatalogEnabled: Boolean(row.whatsapp_catalog_enabled),
    createdBy: stringValue(row.created_by),
    createdAt: isoValue(row.created_at)
  }));
}

async function mapCounterparties(client?: DbClient): Promise<Counterparty[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM counterparties WHERE channel_scope <> 'WhatsApp' ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    type: stringValue(row.type) as CounterpartyType,
    name: stringValue(row.name),
    gstNumber: stringValue(row.gst_number),
    bankName: stringValue(row.bank_name),
      bankAccountNumber: stringValue(row.bank_account_number),
      ifscCode: stringValue(row.ifsc_code),
      mobileNumber: stringValue(row.mobile_number),
      address: stringValue(row.address),
      city: stringValue(row.city),
      deliveryAddress: row.delivery_address ? stringValue(row.delivery_address) : undefined,
      deliveryCity: row.delivery_city ? stringValue(row.delivery_city) : undefined,
      contactPerson: stringValue(row.contact_person),
    latitude: row.latitude === null || row.latitude === undefined ? undefined : numberValue(row.latitude),
    longitude: row.longitude === null || row.longitude === undefined ? undefined : numberValue(row.longitude),
    locationLabel: row.location_label ? stringValue(row.location_label) : undefined,
    allowLaterCollection: Boolean(row.allow_later_collection),
    allowPartialCollection: Boolean(row.allow_partial_collection),
    allowChequeCollection: Boolean(row.allow_cheque_collection),
    collectionTolerance: Math.max(0, numberValue(row.collection_tolerance)),
    createdBy: stringValue(row.created_by),
    createdAt: isoValue(row.created_at)
  }));
}

async function mapSettings(client?: DbClient) {
  const rows = await query<{ key: string; value_json: unknown }>("SELECT key, value_json FROM settings", [], client);
  const paymentMethods = rows.rows.find((item) => item.key === "payment_methods")?.value_json as PaymentMethodSetting[] | undefined;
  const deliveryCharge = rows.rows.find((item) => item.key === "delivery_charge")?.value_json as { model: "Fixed" | "Per Km"; amount: number } | undefined;
  return {
    paymentMethods: paymentMethods || defaultPaymentMethods(),
    deliveryCharge: deliveryCharge || { model: "Fixed", amount: 350 }
  };
}

async function mapPurchaseOrders(client?: DbClient): Promise<PurchaseOrder[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT po.*, c.name AS supplier_name, u.full_name AS purchaser_name
     FROM purchase_orders po
     LEFT JOIN counterparties c ON c.id = po.supplier_id
     LEFT JOIN users u ON u.id = po.purchaser_id
     ORDER BY po.created_at DESC, po.id ASC`,
    [],
    client
  );
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    cartId: row.cart_id ? stringValue(row.cart_id) : undefined,
    supplierId: stringValue(row.supplier_id),
    supplierName: stringValue(row.supplier_name),
    productSku: stringValue(row.product_sku),
    purchaserId: numberValue(row.purchaser_id),
    purchaserName: stringValue(row.purchaser_name),
    warehouseId: stringValue(row.warehouse_id),
    quantityOrdered: numberValue(row.quantity_ordered),
    quantityReceived: numberValue(row.quantity_received),
    rate: numberValue(row.rate),
    taxableAmount: numberValue(row.taxable_amount),
    gstRate: stringValue(row.tax_mode) === "NA" ? "NA" : numberValue(row.gst_rate) as PurchaseOrder["gstRate"],
    gstAmount: numberValue(row.gst_amount),
    taxMode: stringValue(row.tax_mode) as PurchaseOrder["taxMode"],
    totalAmount: numberValue(row.total_amount),
    expectedWeightKg: numberValue(row.expected_weight_kg),
    deliveryMode: stringValue(row.delivery_mode) as PurchaseOrder["deliveryMode"],
    paymentMode: stringValue(row.payment_mode) as PaymentMode,
    cashTiming: row.cash_timing ? (stringValue(row.cash_timing) as PurchaseOrder["cashTiming"]) : undefined,
    note: stringValue(row.note),
    status: stringValue(row.status) as PurchaseOrder["status"],
    createdAt: isoValue(row.created_at)
  }));
}

async function mapSalesOrders(client?: DbClient): Promise<SalesOrder[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT so.*, c.name AS shop_name, u.full_name AS salesman_name
     FROM sales_orders so
     LEFT JOIN counterparties c ON c.id = so.shop_id
     LEFT JOIN users u ON u.id = so.salesman_id
     ORDER BY so.created_at DESC, so.id ASC`,
    [],
    client
  );
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    cartId: row.cart_id ? stringValue(row.cart_id) : undefined,
    shopId: stringValue(row.shop_id),
    shopName: stringValue(row.shop_name),
    billingType: (stringValue(row.billing_type) === "B2B" ? "B2B" : "B2C") as SalesOrder["billingType"],
    productSku: stringValue(row.product_sku),
    salesmanId: numberValue(row.salesman_id),
    salesmanName: stringValue(row.salesman_name),
    warehouseId: stringValue(row.warehouse_id),
    quantity: numberValue(row.quantity),
    rate: numberValue(row.rate),
    cdTodRate: numberValue(row.cd_tod_rate),
    cdAmount: numberValue(row.cd_amount),
    todAmount: numberValue(row.tod_amount),
    taxableAmount: numberValue(row.taxable_amount),
    gstRate: stringValue(row.tax_mode) === "NA" ? "NA" : numberValue(row.gst_rate) as SalesOrder["gstRate"],
    gstAmount: numberValue(row.gst_amount),
    taxMode: stringValue(row.tax_mode) as SalesOrder["taxMode"],
    totalAmount: numberValue(row.total_amount),
    paymentMode: stringValue(row.payment_mode) as PaymentMode,
    cashTiming: row.cash_timing ? (stringValue(row.cash_timing) as SalesOrder["cashTiming"]) : undefined,
    deliveryMode: stringValue(row.delivery_mode) as SalesOrder["deliveryMode"],
    deliveryCharge: numberValue(row.delivery_charge),
    note: stringValue(row.note),
    status: stringValue(row.status) as SalesOrder["status"],
    createdAt: isoValue(row.created_at),
    savedAt: row.saved_at ? isoValue(row.saved_at) : undefined,
    updatedAt: row.updated_at ? isoValue(row.updated_at) : undefined
  }));
}

async function mapPurchaseReturns(client?: DbClient): Promise<PurchaseReturn[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT pr.*, c.name AS supplier_name
     FROM purchase_returns pr
     LEFT JOIN counterparties c ON c.id = pr.supplier_id
     ORDER BY pr.created_at DESC`,
    [],
    client
  );
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    returnGroupId: stringValue(row.return_group_id),
    mode: stringValue(row.mode) as PurchaseReturn["mode"],
    linkedOrderId: row.linked_order_id ? stringValue(row.linked_order_id) : undefined,
    linkedOrderLineId: row.linked_order_line_id ? stringValue(row.linked_order_line_id) : undefined,
    supplierId: stringValue(row.supplier_id),
    supplierName: stringValue(row.supplier_name),
    warehouseId: stringValue(row.warehouse_id),
    productSku: stringValue(row.product_sku),
    quantity: numberValue(row.quantity),
    rate: numberValue(row.rate),
    reason: stringValue(row.reason) as ReturnReason,
    note: stringValue(row.note),
    photoName: row.photo_name ? stringValue(row.photo_name) : undefined,
    createdBy: stringValue(row.created_by),
    createdAt: isoValue(row.created_at)
  }));
}

async function mapSalesReturns(client?: DbClient): Promise<SalesReturn[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT sr.*, c.name AS shop_name
     FROM sales_returns sr
     LEFT JOIN counterparties c ON c.id = sr.shop_id
     ORDER BY sr.created_at DESC`,
    [],
    client
  );
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    returnGroupId: stringValue(row.return_group_id),
    mode: stringValue(row.mode) as SalesReturn["mode"],
    linkedOrderId: row.linked_order_id ? stringValue(row.linked_order_id) : undefined,
    linkedOrderLineId: row.linked_order_line_id ? stringValue(row.linked_order_line_id) : undefined,
    shopId: stringValue(row.shop_id),
    shopName: stringValue(row.shop_name),
    warehouseId: stringValue(row.warehouse_id),
    productSku: stringValue(row.product_sku),
    quantity: numberValue(row.quantity),
    rate: numberValue(row.rate),
    reason: stringValue(row.reason) as ReturnReason,
    note: stringValue(row.note),
    photoName: row.photo_name ? stringValue(row.photo_name) : undefined,
    createdBy: stringValue(row.created_by),
    createdAt: isoValue(row.created_at)
  }));
}

async function mapProbationarySales(client?: DbClient): Promise<ProbationarySaleRecord[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT ps.*, c.name AS shop_name, u.full_name AS salesman_name
     FROM probationary_sales ps
     LEFT JOIN counterparties c ON c.id = ps.shop_id
     LEFT JOIN users u ON u.id = ps.salesman_id
     ORDER BY ps.created_at DESC`,
    [],
    client
  );
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    salesOrderId: stringValue(row.sales_order_id),
    salesCartId: row.sales_cart_id ? stringValue(row.sales_cart_id) : undefined,
    shopId: stringValue(row.shop_id),
    shopName: stringValue(row.shop_name),
    salesmanId: numberValue(row.salesman_id),
    salesmanName: stringValue(row.salesman_name),
    warehouseId: stringValue(row.warehouse_id),
    productSku: stringValue(row.product_sku),
    availableQuantityAtSale: numberValue(row.available_quantity_at_sale),
    soldQuantity: numberValue(row.sold_quantity),
    originalProbationaryQuantity: numberValue(row.original_probationary_quantity),
    pendingProbationaryQuantity: numberValue(row.pending_probationary_quantity),
    rate: numberValue(row.rate),
    taxableAmount: numberValue(row.taxable_amount),
    gstRate: stringValue(row.tax_mode) === "NA" ? "NA" : numberValue(row.gst_rate) as ProbationarySaleRecord["gstRate"],
    gstAmount: numberValue(row.gst_amount),
    taxMode: stringValue(row.tax_mode) as ProbationarySaleRecord["taxMode"],
    totalAmount: numberValue(row.total_amount),
    note: stringValue(row.note),
    status: (stringValue(row.status) || "Pending") as ProbationarySaleRecord["status"],
    createdAt: isoValue(row.created_at),
    clearedAt: row.cleared_at ? isoValue(row.cleared_at) : undefined
  }));
}

async function mapPayments(client?: DbClient): Promise<PaymentRecord[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM payments ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    side: stringValue(row.side) as PaymentRecord["side"],
    linkedOrderId: stringValue(row.linked_order_id),
    paymentKind: (row.payment_kind ? stringValue(row.payment_kind) : "Order") as "Order" | "Advance",
    counterpartyId: row.counterparty_id ? stringValue(row.counterparty_id) : undefined,
    counterpartyName: row.counterparty_name ? stringValue(row.counterparty_name) : undefined,
    amount: numberValue(row.amount),
    mode: stringValue(row.mode) as PaymentMode,
    cashTiming: row.cash_timing ? (stringValue(row.cash_timing) as PaymentRecord["cashTiming"]) : undefined,
    referenceNumber: stringValue(row.reference_number),
    voucherNumber: row.voucher_number ? stringValue(row.voucher_number) : undefined,
    utrNumber: row.utr_number ? stringValue(row.utr_number) : undefined,
    proofName: row.proof_name ? stringValue(row.proof_name) : undefined,
    verificationStatus: stringValue(row.verification_status) as PaymentRecord["verificationStatus"],
    verificationNote: stringValue(row.verification_note),
    assignedCollector: row.assigned_collector ? stringValue(row.assigned_collector) : undefined,
    collectionAssignedBy: row.collection_assigned_by ? stringValue(row.collection_assigned_by) : undefined,
    collectionStatus: (row.collection_status ? stringValue(row.collection_status) : "None") as PaymentRecord["collectionStatus"],
    createdBy: stringValue(row.created_by),
    verifiedBy: row.verified_by ? stringValue(row.verified_by) : undefined,
    createdAt: isoValue(row.created_at),
    submittedAt: row.submitted_at ? isoValue(row.submitted_at) : undefined
  }));
}

async function mapReceiptChecks(client?: DbClient): Promise<ReceiptCheck[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT rc.*, u.full_name AS receiver_name
     FROM receipt_checks rc
     LEFT JOIN users u ON u.id = rc.receiver_id
     ORDER BY rc.created_at DESC`,
    [],
    client
  );
  return rows.rows.map((row) => ({
    grcNumber: stringValue(row.grc_number),
    purchaseOrderId: stringValue(row.purchase_order_id),
    warehouseId: stringValue(row.warehouse_id),
    receiverId: numberValue(row.receiver_id),
    receiverName: stringValue(row.receiver_name),
    orderedQuantity: numberValue(row.ordered_quantity),
    receivedQuantity: numberValue(row.received_quantity),
    pendingQuantity: numberValue(row.pending_quantity),
    actualWeightKg: numberValue(row.actual_weight_kg),
    containerWeightKg: numberValue(row.container_weight_kg),
    netWeightKg: numberValue(row.net_weight_kg) || numberValue(row.actual_weight_kg) - numberValue(row.container_weight_kg),
    weighingProofName: row.weighing_proof_name ? stringValue(row.weighing_proof_name) : undefined,
    expectedWeightKg: numberValue(row.expected_weight_kg),
    weightVarianceKg: numberValue(row.weight_variance_kg),
    partialReceipt: Boolean(row.partial_receipt),
    flagged: Boolean(row.flagged),
    notes: Array.isArray(row.notes_json) ? (row.notes_json as string[]) : [],
    createdAt: isoValue(row.created_at)
  }));
}

async function mapInventoryLots(client?: DbClient): Promise<InventoryLot[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM inventory_lots ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    lotId: stringValue(row.lot_id),
    receiptReference: stringValue(row.receipt_reference),
    sourceOrderId: stringValue(row.source_order_id),
    sourceType: stringValue(row.source_type) as InventoryLot["sourceType"],
    warehouseId: stringValue(row.warehouse_id),
    productSku: stringValue(row.product_sku),
    quantityAvailable: numberValue(row.quantity_available),
    quantityReserved: numberValue(row.quantity_reserved),
    quantityBlocked: numberValue(row.quantity_blocked),
    status: stringValue(row.status) as InventoryLot["status"],
    returnCondition: row.return_condition ? stringValue(row.return_condition) as InventoryLot["returnCondition"] : undefined,
    createdAt: isoValue(row.received_at||row.created_at)
  }));
}

async function mapLedgers(client?: DbClient): Promise<LedgerEntry[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM ledger_entries ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    side: stringValue(row.side) as LedgerEntry["side"],
    linkedOrderId: stringValue(row.linked_order_id),
    partyName: stringValue(row.party_name),
    goodsValue: numberValue(row.goods_value),
    paidAmount: numberValue(row.paid_amount),
    pendingAmount: numberValue(row.pending_amount),
    status: stringValue(row.status) as LedgerEntry["status"],
    createdAt: isoValue(row.created_at)
  }));
}

async function mapDeliveryTasks(client?: DbClient): Promise<DeliveryTask[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM delivery_tasks ORDER BY created_at DESC", [], client);
  const balances=await query<Record<string,unknown>>("SELECT linked_order_id,goods_value,paid_amount,pending_amount FROM ledger_entries WHERE side='Sales'",[],client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    side: stringValue(row.side) as DeliveryTask["side"],
    linkedOrderId: stringValue(row.linked_order_id),
    linkedOrderIds: Array.isArray(row.linked_order_ids_json) ? (row.linked_order_ids_json as string[]) : [],
    consignmentId: row.consignment_id ? stringValue(row.consignment_id) : undefined,
    mode: stringValue(row.mode) as DeliveryTask["mode"],
    transportType: (row.transport_type ? stringValue(row.transport_type) : "Internal") as DeliveryTask["transportType"],
    vehicleNumber: row.vehicle_number ? stringValue(row.vehicle_number) : undefined,
    freightAmount: numberValue(row.freight_amount),
    from: stringValue(row.source_location),
    to: stringValue(row.destination_location),
    assignedTo: stringValue(row.assigned_to),
    pickupAt: row.pickup_at ? isoValue(row.pickup_at) : undefined,
    dropAt: row.drop_at ? isoValue(row.drop_at) : undefined,
    routeHint: row.route_hint ? stringValue(row.route_hint) : undefined,
    routeStops: Array.isArray(row.route_json) ? (row.route_json as DeliveryTask["routeStops"]).map(stop=>{
      const b=row.side==='Sales'?balances.rows.find(b=>b.linked_order_id===stop.orderId):undefined;
      return b?{...stop,amountToPay:numberValue(b.goods_value),collectionAmount:Math.max(0,numberValue(b.paid_amount)),paid:numberValue(b.pending_amount)<=.005,paymentRequired:numberValue(b.pending_amount)>.005}:stop;
    }) : [],
    paymentAction: stringValue(row.payment_action) as DeliveryTask["paymentAction"],
    cashCollectionRequired: Boolean(row.cash_collection_required),
    cashHandoverMarked: Boolean(row.cash_handover_marked),
    weightProofName: row.weight_proof_name ? stringValue(row.weight_proof_name) : undefined,
    cashProofName: row.cash_proof_name ? stringValue(row.cash_proof_name) : undefined,
    lastActionAt: row.last_action_at ? isoValue(row.last_action_at) : undefined,
    status: stringValue(row.status) as DeliveryTask["status"],
    createdAt: isoValue(row.created_at)
  }));
}

async function mapDeliveryDockets(client?: DbClient): Promise<DeliveryDocket[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT dd.*, c.name AS shop_name
     FROM delivery_dockets dd
     LEFT JOIN counterparties c ON c.id = dd.shop_id
     ORDER BY dd.created_at DESC`,
    [],
    client
  );
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    salesOrderId: stringValue(row.sales_order_id),
    shopId: stringValue(row.shop_id),
    shopName: stringValue(row.shop_name),
    productSku: stringValue(row.product_sku),
    warehouseId: stringValue(row.warehouse_id),
    quantity: numberValue(row.quantity),
    weightKg: numberValue(row.weight_kg),
    containerWeightKg: numberValue(row.container_weight_kg),
    weighingProofName: row.weighing_proof_name ? stringValue(row.weighing_proof_name) : undefined,
    consignmentId: row.consignment_id ? stringValue(row.consignment_id) : undefined,
    status: stringValue(row.status) as DeliveryDocket["status"],
    createdAt: isoValue(row.created_at)
  }));
}

async function mapDeliveryConsignments(client?: DbClient): Promise<DeliveryConsignment[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM delivery_consignments ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    docketIds: Array.isArray(row.docket_ids_json) ? (row.docket_ids_json as string[]) : [],
    warehouseId: stringValue(row.warehouse_id),
    assignedTo: stringValue(row.assigned_to),
    totalWeightKg: numberValue(row.total_weight_kg),
    status: stringValue(row.status) as DeliveryConsignment["status"],
    createdBy: stringValue(row.created_by),
    createdAt: isoValue(row.created_at)
  }));
}

async function mapNotes(client?: DbClient): Promise<NoteRecord[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM note_records ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    entityType: stringValue(row.entity_type) as NoteRecord["entityType"],
    entityId: stringValue(row.entity_id),
    note: stringValue(row.note),
    createdBy: stringValue(row.created_by),
    visibility: stringValue(row.visibility) as NoteRecord["visibility"],
    createdAt: isoValue(row.created_at)
  }));
}

async function mapGoodsWarrants(client?: DbClient): Promise<GoodsWarrantRecord[]> {
  const rows = await query<Record<string, unknown>>("SELECT * FROM goods_warrants ORDER BY created_at DESC", [], client);
  return rows.rows.map((row) => ({
    id: stringValue(row.id),
    warrantNumber: stringValue(row.warrant_number),
    outlet: stringValue(row.outlet) as GoodsWarrantOutlet,
    issuedTo: stringValue(row.issued_to),
    issuerName: stringValue(row.issuer_name),
    receivedAmount: numberValue(row.received_amount) || numberValue(row.amount),
    amount: numberValue(row.amount),
    paymentMode: stringValue(row.payment_mode) as GoodsWarrantPaymentMode,
    chequeNumber: row.cheque_number ? stringValue(row.cheque_number) : undefined,
    cashCollectedOn: row.cash_collected_on ? isoValue(row.cash_collected_on).slice(0, 10) : undefined,
    issueOn: isoValue(row.issue_on).slice(0, 10),
    validThrough: isoValue(row.valid_through).slice(0, 10),
    note: stringValue(row.note),
    createdBy: stringValue(row.created_by),
    createdAt: isoValue(row.created_at)
  }));
}

function buildStockSummary(warehouses: Warehouse[], products: ProductMaster[], inventoryLots: InventoryLot[]): StockSummary[] {
  const lotsByProduct=new Map<string,InventoryLot[]>();for(const lot of inventoryLots){const key=JSON.stringify([lot.warehouseId,lot.productSku]),rows=lotsByProduct.get(key)||[];rows.push(lot);lotsByProduct.set(key,rows);}
  return warehouses.flatMap((warehouse) =>
    products
      .filter((product) => product.allowedWarehouseIds.includes(warehouse.id))
      .map((product) => {
        const matchingLots = lotsByProduct.get(JSON.stringify([warehouse.id,product.sku]))||[];
        return {
          warehouseId: warehouse.id,
          warehouseName: warehouse.name,
          productSku: product.sku,
          productName: product.name,
          availableQuantity: matchingLots.reduce((sum, lot) => sum + lot.quantityAvailable, 0),
          reservedQuantity: matchingLots.reduce((sum, lot) => sum + lot.quantityReserved, 0),
          blockedQuantity: matchingLots.reduce((sum, lot) => sum + lot.quantityBlocked, 0)
        };
      })
  );
}

async function upsertLedger(side: "Purchase" | "Sales", linkedOrderId: string, partyName: string, goodsValue: number, paidAmount: number, client?: DbClient, createdAt = now()) {
  const pendingAmount = goodsValue - paidAmount;
  const status = pendingAmount <= 0 ? "Settled" : paidAmount > 0 ? "Partial" : "Pending";
  const existing = await one<{ id: string }>("SELECT id FROM ledger_entries WHERE side = $1 AND linked_order_id = $2", [side, linkedOrderId], client);
  if (existing) {
    await query(
      `UPDATE ledger_entries
       SET party_name = $1, goods_value = $2, paid_amount = $3, pending_amount = $4, status = $5
       WHERE id = $6`,
      [partyName, goodsValue, paidAmount, pendingAmount, status, existing.id],
      client
    );
    return;
  }
  await query(
    `INSERT INTO ledger_entries (id, side, linked_order_id, party_name, goods_value, paid_amount, pending_amount, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [makeId("LED"), side, linkedOrderId, partyName, goodsValue, paidAmount, pendingAmount, status, createdAt],
    client
  );
}

async function recalculateLedger(side: "Purchase" | "Sales", linkedOrderId: string, client?: DbClient) {
  if(side === "Sales") {
    if(client) await reconcileRetailerFinance(client,linkedOrderId);
    else await withTransaction(db=>reconcileRetailerFinance(db,linkedOrderId));
    invalidateSnapshotCacheForSql('UPDATE ledger_entries SET');
    invalidateSnapshotCacheForSql('UPDATE delivery_tasks SET');
    return;
  }
  const payableStatuses = ["Verified", "Resolved"];
  const payments = await one<{ paid: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS paid
     FROM payments
     WHERE side = $1 AND linked_order_id = $2 AND verification_status = ANY($3::text[])`,
    [side, linkedOrderId, payableStatuses],
    client
  );
  const paidAmount = numberValue(payments?.paid);

  if (side === "Purchase") {
    const order = await one<Record<string, unknown>>(
      `SELECT po.*, c.name AS supplier_name
       FROM purchase_orders po
       JOIN counterparties c ON c.id = po.supplier_id
       WHERE po.id = $1`,
      [linkedOrderId],
      client
    );
    if (!order) {
      const cart = await one<Record<string, unknown>>(
        `SELECT po.cart_id, MIN(po.created_at) AS created_at, MAX(c.name) AS supplier_name,
                BOOL_AND(po.status = 'Cancelled') AS all_cancelled,
                SUM(po.total_amount) AS total_amount,
                SUM(CASE WHEN po.quantity_ordered > 0 THEN po.total_amount * (po.quantity_received / po.quantity_ordered) ELSE 0 END) AS received_value
         FROM purchase_orders po
         JOIN counterparties c ON c.id = po.supplier_id
         WHERE po.cart_id = $1
         GROUP BY po.cart_id`,
        [linkedOrderId],
        client
      );
      if (!cart) return;
      const goodsValue = cart.all_cancelled === true || stringValue(cart.all_cancelled).toLowerCase() === "true" ? 0 : numberValue(cart.total_amount);
      await upsertLedger(side, linkedOrderId, stringValue(cart.supplier_name), goodsValue, paidAmount, client, isoValue(cart.created_at) || now());
      return;
    }
    const receivedRatio = numberValue(order.quantity_ordered) > 0 ? numberValue(order.quantity_received) / numberValue(order.quantity_ordered) : 0;
    const goodsValue = stringValue(order.status) === "Cancelled" ? 0 : numberValue(order.total_amount);
    await upsertLedger(side, linkedOrderId, stringValue(order.supplier_name), goodsValue, paidAmount, client, isoValue(order.created_at) || now());
    return;
  }

}

async function updateCounterpartyLocation(counterpartyId: string, location: { latitude: number; longitude: number; label?: string; address?: string; city?: string }, client?: DbClient) {
  await query(
    `UPDATE counterparties
     SET latitude = $1, longitude = $2, location_label = $3, delivery_address = $4, delivery_city = $5
     WHERE id = $6`,
    [
      location.latitude,
      location.longitude,
      location.label?.trim() || `${location.latitude.toFixed(6)},${location.longitude.toFixed(6)}`,
      location.address?.trim() || "",
      location.city?.trim() || "",
      counterpartyId
    ],
    client
  );
}

function buildMetrics(snapshot: Omit<AppSnapshot, "metrics">): AppSnapshot["metrics"] {
  return {
    productCount: snapshot.products.length,
    partyCount: snapshot.counterparties.length,
    activeUsers: snapshot.users.filter((item) => item.active).length,
    pendingPurchasePayments: snapshot.ledgerEntries.filter((item) => item.side === "Purchase" && item.pendingAmount > 0).length,
    pendingSalesPayments: snapshot.ledgerEntries.filter((item) => item.side === "Sales" && item.pendingAmount > 0).length,
    partialReceipts: snapshot.receiptChecks.filter((item) => item.partialReceipt).length,
    flaggedReceipts: snapshot.receiptChecks.filter((item) => item.flagged).length,
    availableInventoryUnits: snapshot.stockSummary.reduce((sum, item) => sum + item.availableQuantity, 0),
    openSalesOrders: snapshot.salesOrders.filter((item) => item.status !== "Closed" && item.status !== "Delivered").length,
    liveDeliveryTasks: snapshot.deliveryTasks.filter((item) => item.status !== "Delivered").length
  };
}

async function reconcileRetrospectiveDeliveryCashCollections(client?: DbClient) {
  const tasks = await query<Record<string, unknown>>(
    `SELECT id, assigned_to, created_at, last_action_at, route_json
     FROM delivery_tasks
     WHERE side = 'Sales'`,
    [],
    client
  );
  for (const task of tasks.rows) {
    const routeStops = Array.isArray(task.route_json) ? (task.route_json as DeliveryTask["routeStops"]) : [];
    const completedCashStops = routeStops.filter((stop) => stop.paymentRequired && stop.paymentMode === "Cash" && stop.paid && stop.amountToPay > 0 && !stop.collectionMode);
    for (const stop of completedCashStops) {
      const existingPayment = await one<Record<string, unknown>>(
        `SELECT *
         FROM payments
         WHERE side = 'Sales' AND linked_order_id = $1 AND mode = 'Cash'
         ORDER BY created_at DESC
         LIMIT 1`,
        [stop.orderId],
        client
      );
      const submittedAt = task.last_action_at ? isoValue(task.last_action_at) : isoValue(task.created_at);
      const assignedTo = stringValue(task.assigned_to) || "Out Delivery";
      if (existingPayment) {
        const existingStatus = stringValue(existingPayment.verification_status) as PaymentRecord["verificationStatus"];
        if (existingStatus !== "Verified" && existingStatus !== "Resolved") {
          await query(
            `UPDATE payments
             SET amount = $1,
                 reference_number = $2,
                 proof_name = COALESCE($3, proof_name),
                 verification_status = 'Submitted',
                 verification_note = $4,
                 created_by = COALESCE(NULLIF(created_by, ''), $5),
                 submitted_at = COALESCE(submitted_at, $6)
             WHERE id = $7`,
            [
              stop.amountToPay,
              stop.paymentReference?.trim() || "",
              stop.paymentProofName?.trim() || null,
              `Cash collected by ${assignedTo} during delivery.`,
              assignedTo,
              submittedAt,
              stringValue(existingPayment.id)
            ],
            client
          );
        }
      } else {
        await query(
          `INSERT INTO payments (
            id, side, linked_order_id, amount, mode, cash_timing, reference_number, voucher_number, utr_number,
            proof_name, verification_status, verification_note, created_by, verified_by, created_at, submitted_at
          ) VALUES ($1, 'Sales', $2, $3, 'Cash', $4, $5, NULL, NULL, $6, 'Submitted', $7, $8, NULL, $9, $9)`,
          [
            makeId("PAY"),
            stop.orderId,
            stop.amountToPay,
            stop.cashTiming || null,
            stop.paymentReference?.trim() || "",
            stop.paymentProofName?.trim() || null,
            `Cash collected by ${assignedTo} during delivery.`,
            assignedTo,
            submittedAt
          ],
          client
        );
      }
      await recalculateLedger("Sales", stop.orderId, client);
    }
  }
}

let lastDeliveryCashReconciliationAt = 0;
let deliveryCashReconciliation: Promise<void> | null = null;

async function reconcileDeliveryCashCollectionsWhenDue() {
  const reconciliationIntervalMs = 60_000;
  if (Date.now() - lastDeliveryCashReconciliationAt < reconciliationIntervalMs) return;
  if (!deliveryCashReconciliation) {
    deliveryCashReconciliation = reconcileRetrospectiveDeliveryCashCollections()
      .then(() => {
        lastDeliveryCashReconciliationAt = Date.now();
      })
      .finally(() => {
        deliveryCashReconciliation = null;
      });
  }
  await deliveryCashReconciliation;
}

type SnapshotSection =
  | "users"
  | "warehouses"
  | "products"
  | "counterparties"
  | "purchaseOrders"
  | "salesOrders"
  | "purchaseReturns"
  | "salesReturns"
  | "probationarySales"
  | "payments"
  | "receiptChecks"
  | "inventoryLots"
  | "ledgerEntries"
  | "deliveryTasks"
  | "deliveryDockets"
  | "deliveryConsignments"
  | "goodsWarrants"
  | "notes"
  | "settings";

type SnapshotSections = Pick<AppSnapshot, SnapshotSection>;

const snapshotSectionLoaders: { [Section in SnapshotSection]: () => Promise<AppSnapshot[Section]> } = {
  users: () => mapUsers(),
  warehouses: () => mapWarehouses(),
  products: () => mapProducts(),
  counterparties: () => mapCounterparties(),
  purchaseOrders: () => mapPurchaseOrders(),
  salesOrders: () => mapSalesOrders(),
  purchaseReturns: () => mapPurchaseReturns(),
  salesReturns: () => mapSalesReturns(),
  probationarySales: () => mapProbationarySales(),
  payments: () => mapPayments(),
  receiptChecks: () => mapReceiptChecks(),
  inventoryLots: () => mapInventoryLots(),
  ledgerEntries: () => mapLedgers(),
  deliveryTasks: () => mapDeliveryTasks(),
  deliveryDockets: () => mapDeliveryDockets(),
  deliveryConsignments: () => mapDeliveryConsignments(),
  goodsWarrants: () => mapGoodsWarrants(),
  notes: () => mapNotes(),
  settings: () => mapSettings()
};

const allSnapshotSections = Object.keys(snapshotSectionLoaders) as SnapshotSection[];
const snapshotSectionCache: Partial<SnapshotSections> = {};
const dirtySnapshotSections = new Set<SnapshotSection>(allSnapshotSections);
let partiesLoadedAt = 0;
let snapshotRefresh: Promise<void> | null = null;

const snapshotDependenciesByTable: Record<string, SnapshotSection[]> = {
  users: ["users", "purchaseOrders", "salesOrders", "probationarySales", "receiptChecks"],
  warehouses: ["warehouses"],
  products: ["products"],
  counterparties: ["counterparties", "purchaseOrders", "salesOrders", "purchaseReturns", "salesReturns", "probationarySales", "deliveryDockets"],
  purchase_orders: ["purchaseOrders"],
  sales_orders: ["salesOrders"],
  purchase_returns: ["purchaseReturns"],
  sales_returns: ["salesReturns"],
  probationary_sales: ["probationarySales"],
  payments: ["payments"],
  receipt_checks: ["receiptChecks"],
  inventory_lots: ["inventoryLots"],
  ledger_entries: ["ledgerEntries"],
  delivery_tasks: ["deliveryTasks"],
  delivery_dockets: ["deliveryDockets"],
  delivery_consignments: ["deliveryConsignments"],
  goods_warrants: ["goodsWarrants"],
  note_records: ["notes"],
  settings: ["settings"]
};

function invalidateSnapshotCacheForSql(sql: string) {
  const mutationPattern = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+([a-z_][a-z0-9_]*)/gi;
  let match: RegExpExecArray | null;
  while ((match = mutationPattern.exec(sql)) !== null) {
    const sections = snapshotDependenciesByTable[match[1].toLowerCase()];
    sections?.forEach((section) => dirtySnapshotSections.add(section));
  }
}

async function refreshDirtySnapshotSections() {
  const sections = Array.from(dirtySnapshotSections);
  sections.forEach((section) => dirtySnapshotSections.delete(section));
  const startedAt = Date.now();
  let values: unknown[];
  try {
    values = await Promise.all(sections.map((section) => snapshotSectionLoaders[section]()));
  } catch (error) {
    sections.forEach((section) => dirtySnapshotSections.add(section));
    throw error;
  }
  Object.assign(
    snapshotSectionCache,
    Object.fromEntries(sections.map((section, index) => [section, values[index]]))
  );
  if (sections.includes("counterparties")) partiesLoadedAt = Date.now();
  const durationMs = Date.now() - startedAt;
  if (durationMs >= 100) {
    console.log(JSON.stringify({
      level: "info",
      message: "Snapshot sections refreshed",
      durationMs,
      sections
    }));
  }
}

async function getCachedSnapshotSections() {
  // Imports and other API instances do not invalidate this process's cache.
  if (Date.now() - partiesLoadedAt >= 30_000 && !snapshotRefresh) {
    dirtySnapshotSections.add("counterparties");
  }
  await waitForSnapshotRefresh({
    dirty:()=>dirtySnapshotSections.size>0,
    current:()=>snapshotRefresh,
    start:()=>{
      snapshotRefresh = refreshDirtySnapshotSections().finally(() => {
        snapshotRefresh = null;
      });
      return snapshotRefresh;
    }
  });
  return snapshotSectionCache as SnapshotSections;
}

export type SnapshotOrderRange = { fromDate?: string; toDate?: string };

function snapshotDateKey(value: string) {
  return new Date(value).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
}

function defaultSnapshotOrderRange(): Required<SnapshotOrderRange> {
  const toDate = snapshotDateKey(now());
  const from = new Date(`${toDate}T00:00:00.000Z`);
  from.setUTCDate(from.getUTCDate() - 6);
  return { fromDate: from.toISOString().slice(0, 10), toDate };
}

export async function getSnapshot(currentUser?: Pick<AppUser, "role" | "roles"> & Partial<AppUser>, requestedRange?: SnapshotOrderRange): Promise<AppSnapshot> {
  if (isGenesisOperator(currentUser)||isOwnerAccount(currentUser)) return emptyGenesisB2bSnapshot();
  await ready;
  await reconcileDeliveryCashCollectionsWhenDue();
  const {
    users,
    warehouses,
    products,
    counterparties,
    purchaseOrders,
    salesOrders,
    purchaseReturns,
    salesReturns,
    probationarySales,
    payments,
    receiptChecks,
    inventoryLots,
    ledgerEntries,
    deliveryTasks,
    deliveryDockets,
    deliveryConsignments,
    goodsWarrants,
    notes,
    settings
  } = await getCachedSnapshotSections();
  const held=await salesHeldByProduct(pool);
  const heldByProduct=new Map(held.map(row=>[JSON.stringify([row.warehouse_id,row.product_sku]),Number(row.quantity)]));
  const stockSummary = buildStockSummary(warehouses, products, inventoryLots).map(item=>{const reserved=heldByProduct.get(JSON.stringify([item.warehouseId,item.productSku]))||0;return {...item,availableQuantity:Math.max(0,item.availableQuantity-reserved),reservedQuantity:item.reservedQuantity+reserved};});
  const defaultRange = defaultSnapshotOrderRange();
  const fromDate = requestedRange?.fromDate || defaultRange.fromDate;
  const toDate = requestedRange?.toDate || defaultRange.toDate;
  const includesOrderDate = (createdAt: string) => {
    const dateKey = snapshotDateKey(createdAt);
    return dateKey >= fromDate && dateKey <= toDate;
  };
  const visiblePurchaseOrders = purchaseOrders.filter((item) => includesOrderDate(item.createdAt));
  let visibleSalesOrders = salesOrders.filter((item) => includesOrderDate(item.createdAt));
  if(currentUser&&[currentUser.role,...currentUser.roles||[]].includes('Data Analyst')){
    const historical=new Set((await query<{order_id:string}>('SELECT order_id FROM legacy_stock_history_orders WHERE order_id=ANY($1::text[])',[visibleSalesOrders.map(o=>o.id)])).rows.map(r=>r.order_id));
    visibleSalesOrders=visibleSalesOrders.map(o=>({...o,historicalAtClosing:historical.has(o.id)}));
  }
  const visibleOrderIds = new Set([...visiblePurchaseOrders, ...visibleSalesOrders].map((item) => item.id));
  const visibleCartIds = new Set([...visiblePurchaseOrders, ...visibleSalesOrders].map((item) => item.cartId).filter(Boolean) as string[]);
  const linksToVisibleOrder = (linkedOrderId: string) => visibleOrderIds.has(linkedOrderId) || visibleCartIds.has(linkedOrderId);
  const analystPeriod=!!currentUser&&[currentUser.role,...currentUser.roles||[]].includes('Data Analyst');
  let snapshotWithoutMetrics = {
    settings,
    users,
    warehouses,
    products,
    counterparties,
    purchaseOrders: visiblePurchaseOrders,
    salesOrders: visibleSalesOrders,
    purchaseReturns,
    salesReturns,
    probationarySales,
    payments: payments.filter((item) => linksToVisibleOrder(item.linkedOrderId)||(analystPeriod&&includesOrderDate(item.createdAt))),
    receiptChecks,
    inventoryLots,
    stockSummary,
    ledgerEntries: ledgerEntries.filter((item) => linksToVisibleOrder(item.linkedOrderId)),
    deliveryTasks: deliveryTasks.filter((item) => item.linkedOrderIds.some((id) => linksToVisibleOrder(id))||(analystPeriod&&includesOrderDate(item.createdAt))),
    deliveryDockets,
    deliveryConsignments,
    goodsWarrants,
    notes: notes.filter((item) => linksToVisibleOrder(item.entityId))
  };
  if (currentUser && currentUser.warehouseIds && currentUser.warehouseIds.length > 0 && (currentUser.roles.includes("Warehouse Manager") || currentUser.roles.includes("Delivery Manager") || currentUser.roles.includes("In Delivery") || currentUser.roles.includes("Out Delivery") || currentUser.roles.includes("Delivery"))) {
    const scopedWarehouseIds = new Set(currentUser.warehouseIds);
    const scopedPurchaseOrderIds = new Set(snapshotWithoutMetrics.purchaseOrders.filter((item) => scopedWarehouseIds.has(item.warehouseId)).map((item) => item.id));
    const scopedSalesOrderIds = new Set(snapshotWithoutMetrics.salesOrders.filter((item) => scopedWarehouseIds.has(item.warehouseId)).map((item) => item.id));
    const scopedCartIds = new Set([
      ...snapshotWithoutMetrics.purchaseOrders.filter((item) => scopedWarehouseIds.has(item.warehouseId)).map((item) => item.cartId).filter(Boolean) as string[],
      ...snapshotWithoutMetrics.salesOrders.filter((item) => scopedWarehouseIds.has(item.warehouseId)).map((item) => item.cartId).filter(Boolean) as string[]
    ]);
    const scopedDeliveryTaskIds = new Set(snapshotWithoutMetrics.deliveryTasks.filter((task) => {
      const assignees = deliveryAssigneeList(task.assignedTo);
      return assignees.includes(currentUser.username || "") || assignees.includes(currentUser.fullName || "") || task.routeStops.some((stop) => scopedWarehouseIds.has(stop.warehouseId));
    }).map((task) => task.id));
    snapshotWithoutMetrics = {
      ...snapshotWithoutMetrics,
      warehouses: snapshotWithoutMetrics.warehouses.filter((item) => scopedWarehouseIds.has(item.id)),
      products: snapshotWithoutMetrics.products.filter((item) => item.allowedWarehouseIds.some((id) => scopedWarehouseIds.has(id))),
      purchaseOrders: snapshotWithoutMetrics.purchaseOrders.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      salesOrders: snapshotWithoutMetrics.salesOrders.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      purchaseReturns: snapshotWithoutMetrics.purchaseReturns.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      salesReturns: snapshotWithoutMetrics.salesReturns.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      probationarySales: snapshotWithoutMetrics.probationarySales.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      payments: snapshotWithoutMetrics.payments.filter((item) => scopedPurchaseOrderIds.has(item.linkedOrderId) || scopedSalesOrderIds.has(item.linkedOrderId) || scopedCartIds.has(item.linkedOrderId)),
      receiptChecks: snapshotWithoutMetrics.receiptChecks.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      inventoryLots: snapshotWithoutMetrics.inventoryLots.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      stockSummary: snapshotWithoutMetrics.stockSummary.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      ledgerEntries: snapshotWithoutMetrics.ledgerEntries.filter((item) => scopedCartIds.has(item.linkedOrderId) || scopedPurchaseOrderIds.has(item.linkedOrderId) || scopedSalesOrderIds.has(item.linkedOrderId)),
      deliveryTasks: snapshotWithoutMetrics.deliveryTasks.filter((item) => scopedDeliveryTaskIds.has(item.id)),
      deliveryDockets: snapshotWithoutMetrics.deliveryDockets.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      deliveryConsignments: snapshotWithoutMetrics.deliveryConsignments.filter((item) => scopedWarehouseIds.has(item.warehouseId)),
      goodsWarrants: snapshotWithoutMetrics.goodsWarrants,
      notes: snapshotWithoutMetrics.notes.filter((item) => scopedPurchaseOrderIds.has(item.entityId) || scopedSalesOrderIds.has(item.entityId) || scopedCartIds.has(item.entityId))
    };
  }
  if (isWhatsAppWarehouseUser(currentUser)) {
    const origins = await query<{ sales_cart_id: string }>("SELECT DISTINCT sales_cart_id FROM whatsapp_order_drafts WHERE sales_cart_id IS NOT NULL");
    snapshotWithoutMetrics = whatsappWarehouseSnapshot(snapshotWithoutMetrics, new Set(origins.rows.map((row) => row.sales_cart_id)),warehouseSalesmanIds(users));
  }
  const scoped=scopeSalesTeamSnapshot(snapshotWithoutMetrics,currentUser);
  return scopeUatSnapshot({...scoped,metrics:buildMetrics(scoped)},currentUser,await uatResources(pool));
}

function warrantDateToken(value = now()) {
  return value.slice(0, 10).replace(/-/g, "");
}

function addMonthsToDateKey(dateKey: string, monthsToAdd: number) {
  const [yearText, monthText, dayText] = dateKey.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const day = Number(dayText);
  if (!Number.isFinite(year) || !Number.isFinite(monthIndex) || !Number.isFinite(day)) {
    throw new Error("Invalid date provided for goods warrant schedule.");
  }
  const baseMonth = monthIndex + monthsToAdd;
  const targetYear = year + Math.floor(baseMonth / 12);
  const normalizedMonth = ((baseMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return `${String(targetYear).padStart(4, "0")}-${String(normalizedMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

function subtractDaysFromDateKey(dateKey: string, daysToSubtract: number) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date provided for goods warrant schedule.");
  }
  date.setUTCDate(date.getUTCDate() - daysToSubtract);
  return date.toISOString().slice(0, 10);
}

async function nextGoodsWarrantNumber(client: DbClient, createdAt: string) {
  const prefix = `GW-${warrantDateToken(createdAt)}-`;
  const latest = await one<{ warrant_number: string }>(
    `SELECT warrant_number
     FROM goods_warrants
     WHERE warrant_number LIKE $1
     ORDER BY warrant_number DESC
     LIMIT 1`,
    [`${prefix}%`],
    client
  );
  const latestSuffix = latest?.warrant_number ? Number(latest.warrant_number.slice(prefix.length)) : 0;
  const nextSuffix = Number.isFinite(latestSuffix) ? latestSuffix + 1 : 1;
  return `${prefix}${String(nextSuffix).padStart(4, "0")}`;
}

export async function createGoodsWarrant(payload: {
  outlet: GoodsWarrantOutlet;
  issuedTo?: string;
  issuerName?: string;
  receivedAmount?: number;
  amount: number;
  paymentMode: GoodsWarrantPaymentMode;
  chequeNumber?: string;
  cashCollectedOn?: string;
  validThrough: string;
  note?: string;
}, currentUser: CurrentUser) {
  await ready;
  if (!(payload.amount > 0)) throw new Error("Amount must be greater than zero.");
  const receivedAmount = payload.receivedAmount === undefined ? payload.amount : payload.receivedAmount;
  if (!(receivedAmount >= 0)) throw new Error("Received amount cannot be negative.");
  if (!payload.validThrough?.trim()) throw new Error("Valid through date is required.");
  if (payload.paymentMode === "Cheque" && !payload.chequeNumber?.trim()) {
    throw new Error("Cheque number is required for cheque warrants.");
  }
  if (payload.paymentMode === "Cash" && !payload.cashCollectedOn?.trim()) {
    throw new Error("Cash collection date is required for cash warrants.");
  }
  const createdAt = now();
  let warrant: GoodsWarrantRecord | null = null;
  await withTransaction(async (client) => {
    const warrantNumber = await nextGoodsWarrantNumber(client, createdAt);
    const id = makeId("GW");
    const issuedTo = payload.issuedTo?.trim() || "";
    const issuerName = payload.issuerName?.trim() || "";
    const chequeNumber = payload.paymentMode === "Cheque" ? (payload.chequeNumber?.trim() || "") : "";
    const cashCollectedOn = payload.paymentMode === "Cash" ? operationalDate(payload.cashCollectedOn).slice(0, 10) : null;
    const issueOn = cashCollectedOn || createdAt.slice(0, 10);
    const validThrough = operationalDate(payload.validThrough).slice(0, 10);
    await query(
      `INSERT INTO goods_warrants (
        id, warrant_number, outlet, issued_to, issuer_name, received_amount, amount, payment_mode, cheque_number, cash_collected_on, issue_on, valid_through, note, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        id,
        warrantNumber,
        payload.outlet,
        issuedTo,
        issuerName,
        Math.max(receivedAmount || 0, 0),
        Math.max(payload.amount || 0, 0),
        payload.paymentMode,
        chequeNumber || null,
        cashCollectedOn,
        issueOn,
        validThrough,
        payload.note?.trim() || "",
        currentUser.fullName || currentUser.username,
        createdAt
      ],
      client
    );
    warrant = {
      id,
      warrantNumber,
      outlet: payload.outlet,
      issuedTo,
      issuerName,
      receivedAmount: Math.max(receivedAmount || 0, 0),
      amount: Math.max(payload.amount || 0, 0),
      paymentMode: payload.paymentMode,
      chequeNumber: chequeNumber || undefined,
      cashCollectedOn: cashCollectedOn || undefined,
      issueOn,
      validThrough,
      note: payload.note?.trim() || "",
      createdBy: currentUser.fullName || currentUser.username,
      createdAt
    } as GoodsWarrantRecord;
  });
  if (!warrant) throw new Error("Goods warrant could not be created.");
  return {
    warrant,
    snapshot: await getSnapshot()
  };
}

export async function createBulkGoodsWarrants(payload: {
  outlet: GoodsWarrantOutlet;
  issuedTo?: string;
  issuerName?: string;
  receivedAmount: number;
  totalAmount: number;
  denominationAmount: number;
  allowedPerMonth?: number;
  paymentMode: GoodsWarrantPaymentMode;
  chequeNumber?: string;
  cashCollectedOn?: string;
  issueStartOn: string;
  note?: string;
}, currentUser: CurrentUser) {
  await ready;
  if (!(payload.receivedAmount >= 0)) throw new Error("Received amount cannot be negative.");
  if (!(payload.totalAmount > 0)) throw new Error("Total amount must be greater than zero.");
  if (!(payload.denominationAmount > 0)) throw new Error("Voucher denomination must be greater than zero.");
  if (!payload.issueStartOn?.trim()) throw new Error("First issue date is required.");
  if (payload.allowedPerMonth !== undefined && (!Number.isFinite(payload.allowedPerMonth) || payload.allowedPerMonth <= 0)) {
    throw new Error("Allowed vouchers per month must be greater than zero.");
  }
  if (payload.paymentMode === "Cheque" && !payload.chequeNumber?.trim()) {
    throw new Error("Cheque number is required for cheque warrants.");
  }
  if (payload.paymentMode === "Cash" && !payload.cashCollectedOn?.trim()) {
    throw new Error("Cash collection date is required for cash warrants.");
  }
  const ratio = payload.totalAmount / payload.denominationAmount;
  const count = Math.round(ratio);
  if (!Number.isFinite(count) || count <= 0) {
    throw new Error("Unable to calculate voucher count.");
  }
  if (Math.abs(ratio - count) > 0.000001) {
    throw new Error("Total amount must divide exactly by voucher denomination.");
  }
  const createdAt = now();
  const issuedTo = payload.issuedTo?.trim() || "";
  const issuerName = payload.issuerName?.trim() || "";
  const chequeNumber = payload.paymentMode === "Cheque" ? (payload.chequeNumber?.trim() || "") : "";
  const cashCollectedOn = payload.paymentMode === "Cash" ? operationalDate(payload.cashCollectedOn).slice(0, 10) : null;
  const issueStartDate = operationalDate(payload.issueStartOn).slice(0, 10);
  const allowedPerMonth = Math.max(1, Math.floor(payload.allowedPerMonth || 1));
  const receivedAmountPerVoucher = payload.receivedAmount / count;
  const warrants: GoodsWarrantRecord[] = [];
  await withTransaction(async (client) => {
    for (let index = 0; index < count; index += 1) {
      const warrantNumber = await nextGoodsWarrantNumber(client, createdAt);
      const id = makeId("GW");
      const issueOn = addMonthsToDateKey(issueStartDate, Math.floor(index / allowedPerMonth));
      const validThrough = subtractDaysFromDateKey(addMonthsToDateKey(issueOn, 1), 1);
      await query(
        `INSERT INTO goods_warrants (
          id, warrant_number, outlet, issued_to, issuer_name, received_amount, amount, payment_mode, cheque_number, cash_collected_on, issue_on, valid_through, note, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          id,
          warrantNumber,
          payload.outlet,
          issuedTo,
          issuerName,
          Math.max(receivedAmountPerVoucher || 0, 0),
          Math.max(payload.denominationAmount || 0, 0),
          payload.paymentMode,
          chequeNumber || null,
          cashCollectedOn,
          issueOn,
          validThrough,
          payload.note?.trim() || "",
          currentUser.fullName || currentUser.username,
          createdAt
        ],
        client
      );
      warrants.push({
        id,
        warrantNumber,
        outlet: payload.outlet,
        issuedTo,
        issuerName,
        receivedAmount: Math.max(receivedAmountPerVoucher || 0, 0),
        amount: Math.max(payload.denominationAmount || 0, 0),
        paymentMode: payload.paymentMode,
        chequeNumber: chequeNumber || undefined,
        cashCollectedOn: cashCollectedOn || undefined,
        issueOn,
        validThrough,
        note: payload.note?.trim() || "",
        createdBy: currentUser.fullName || currentUser.username,
        createdAt
      } as GoodsWarrantRecord);
    }
  });
  return {
    warrants,
    snapshot: await getSnapshot()
  };
}

export async function clearGoodsWarrants() {
  await ready;
  await query("DELETE FROM goods_warrants");
  return {
    snapshot: await getSnapshot()
  };
}

export async function updateGoodsWarrant(payload: {
  id: string;
  issuedTo?: string;
  issuerName?: string;
  receivedAmount: number;
  amount: number;
  paymentMode: GoodsWarrantPaymentMode;
  chequeNumber?: string;
  cashCollectedOn?: string;
  validThrough: string;
  note?: string;
}) {
  await ready;
  if (!payload.id.trim()) throw new Error("Voucher id is required.");
  if (!(payload.receivedAmount >= 0)) throw new Error("Received amount cannot be negative.");
  if (!(payload.amount > 0)) throw new Error("Voucher amount must be greater than zero.");
  if (!payload.validThrough?.trim()) throw new Error("Valid through date is required.");
  if (payload.paymentMode === "Cheque" && !payload.chequeNumber?.trim()) {
    throw new Error("Cheque number is required for cheque vouchers.");
  }
  if (payload.paymentMode === "Cash" && !payload.cashCollectedOn?.trim()) {
    throw new Error("Cash collection date is required for cash vouchers.");
  }
  const issuedTo = payload.issuedTo?.trim() || "";
  const issuerName = payload.issuerName?.trim() || "";
  const chequeNumber = payload.paymentMode === "Cheque" ? (payload.chequeNumber?.trim() || "") : "";
  const cashCollectedOn = payload.paymentMode === "Cash" ? operationalDate(payload.cashCollectedOn).slice(0, 10) : null;
  const validThrough = operationalDate(payload.validThrough).slice(0, 10);
  await query(
    `UPDATE goods_warrants
     SET issued_to = $2,
         issuer_name = $3,
         received_amount = $4,
         amount = $5,
         payment_mode = $6,
         cheque_number = $7,
         cash_collected_on = $8,
         issue_on = COALESCE($8, issue_on),
         valid_through = $9,
         note = $10
     WHERE id = $1`,
    [
      payload.id.trim(),
      issuedTo,
      issuerName,
      Math.max(payload.receivedAmount || 0, 0),
      Math.max(payload.amount || 0, 0),
      payload.paymentMode,
      chequeNumber || null,
      cashCollectedOn,
      validThrough,
      payload.note?.trim() || ""
    ]
  );
  return {
    snapshot: await getSnapshot()
  };
}

export async function authenticate(username: string, password: string,allowInitialPassword=false) {
  await ready;
  const row = await one<Record<string, unknown>>(
    "SELECT * FROM users WHERE LOWER(username) = LOWER($1) AND active = TRUE",
    [username.trim()]
  );
  if (!row||!matchesStaffPassword(password,stringValue(row.password))||row.must_change_password&&!allowInitialPassword) return null;
  return {
    id: numberValue(row.id),
    username: stringValue(row.username),
    fullName: stringValue(row.full_name),
    role: stringValue(row.role) as UserRole,
    roles: rolesFromRow(row),
    warehouseIds: Array.isArray(row.warehouse_ids_json) ? (row.warehouse_ids_json as string[]) : [],
    mobileNumber: stringValue(row.mobile_number),
    active: Boolean(row.active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: isoValue(row.created_at)
  } satisfies AppUser;
}

export async function claimUserTerminal(userId:number,input:{terminalId?:string;terminalLabel?:string;useHereFor?:string}){
 await ready;return withTransaction(async db=>{const result=await claimTerminalSession(db,userId,input);if(!result.conflict&&!result.multiDevice)await db.query('DELETE FROM web_push_subscriptions WHERE user_id=$1',[userId]);return result;});
}
export async function userTerminalStatus(token:string){await ready;return terminalSessionStatus(pool,token);}

export async function createSessionForUser(userId: number) {
  await ready;
  const token = randomUUID();
  await query("INSERT INTO sessions (token, user_id, created_at) VALUES ($1, $2, $3)", [token, userId, now()]);
  return token;
}

export async function getUserBySessionToken(token: string) {
  await ready;
  const row = await one<Record<string, unknown>>(
    `SELECT u.*
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND u.active = TRUE`,
    [token]
  );
  if (!row) return null;
  return {
    id: numberValue(row.id),
    username: stringValue(row.username),
    fullName: stringValue(row.full_name),
    role: stringValue(row.role) as UserRole,
    roles: rolesFromRow(row),
    warehouseIds: Array.isArray(row.warehouse_ids_json) ? (row.warehouse_ids_json as string[]) : [],
    mobileNumber: stringValue(row.mobile_number),
    active: Boolean(row.active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: isoValue(row.created_at)
  } satisfies AppUser;
}

export async function deleteSession(token: string) {
  await ready;
  await query("DELETE FROM sessions WHERE token = $1", [token]);
}

export async function createUser(payload: { username: string; fullName: string; mobileNumber: string; role?: UserRole; roles?: UserRole[]; password?: string; warehouseIds?: string[] }) {
  await ready;
  const roles = payload.roles && payload.roles.length > 0 ? payload.roles : [payload.role || "Purchaser"];
  const warehouseIds = payload.warehouseIds || [];
  await query(
    `INSERT INTO users (username, full_name, mobile_number, role, roles_json, warehouse_ids_json, password, active, created_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, TRUE, $8)`,
    [payload.username.trim().toLowerCase(), payload.fullName.trim(), payload.mobileNumber.trim(), roles[0], JSON.stringify(roles), JSON.stringify(warehouseIds), (payload.password?.trim() || "1234").toLowerCase(), now()]
  );
  return getSnapshot();
}

export async function createWarehouse(payload: { id: string; name: string; city: string; address: string; type: Warehouse["type"] }) {
  await ready;
  await query(
    `INSERT INTO warehouses (id, name, city, address, type, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city, address = EXCLUDED.address, type = EXCLUDED.type`,
    [payload.id.trim(), payload.name.trim(), payload.city.trim(), payload.address.trim(), payload.type, now()]
  );
  return getSnapshot();
}

async function upsertProduct(payload: Omit<ProductMaster, "createdBy" | "createdAt"> & { createdBy: string; createdAt: string }, currentUser: CurrentUser) {
  const allowedWarehouseIds = payload.allowedWarehouseIds.length > 0 ? payload.allowedWarehouseIds : await getDefaultWarehouseIds();
  const defaultWeightKg = payload.defaultWeightKg > 0
    ? payload.defaultWeightKg
    : inferProductWeightKg(productWeightSearchText(payload));
  await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(48291018)');
  const existing=(await client.query('SELECT barcode,additional_barcodes FROM products WHERE sku=$1 FOR UPDATE',[payload.sku.trim()])).rows[0];
  const barcode=(payload.barcode??existing?.barcode??'').trim();
  const extra=validateAdditionalBarcodes(barcode,payload.additionalBarcodes===undefined?existing?.additional_barcodes:payload.additionalBarcodes);
  await assertAvailableCodes(client,payload.sku.trim(),[barcode,...extra].filter(Boolean),payload.mrp??0);
  await client.query(
    `INSERT INTO products (
      sku, name, division, department, section_name, category, sub_category, unit, default_gst_rate, default_tax_mode, default_weight_kg, tolerance_kg, tolerance_percent,
      allowed_warehouse_ids_json, slabs_json, remarks, category_6, site_name, barcode, supplier_name, hsn_code,
      article_name, item_name, brand, short_name, size, rsp, mrp, is_seasonal, offer_label, offer_price, created_by, created_at, additional_barcodes
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
      $14::jsonb, $15::jsonb, $16, $17, $18, $19, $20, $21,
      $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34::text[]
    )
    ON CONFLICT (sku) DO UPDATE SET
      name = EXCLUDED.name,
      division = EXCLUDED.division,
      department = EXCLUDED.department,
      section_name = EXCLUDED.section_name,
      category = EXCLUDED.category,
      sub_category = EXCLUDED.sub_category,
      unit = EXCLUDED.unit,
      default_gst_rate = EXCLUDED.default_gst_rate,
      default_tax_mode = EXCLUDED.default_tax_mode,
      default_weight_kg = EXCLUDED.default_weight_kg,
      tolerance_kg = EXCLUDED.tolerance_kg,
      tolerance_percent = EXCLUDED.tolerance_percent,
      allowed_warehouse_ids_json = EXCLUDED.allowed_warehouse_ids_json,
      slabs_json = EXCLUDED.slabs_json,
      remarks = EXCLUDED.remarks,
      category_6 = EXCLUDED.category_6,
      site_name = EXCLUDED.site_name,
      barcode = EXCLUDED.barcode,
      additional_barcodes = EXCLUDED.additional_barcodes,
      supplier_name = EXCLUDED.supplier_name,
      hsn_code = EXCLUDED.hsn_code,
      article_name = EXCLUDED.article_name,
      item_name = EXCLUDED.item_name,
      brand = EXCLUDED.brand,
      short_name = EXCLUDED.short_name,
      size = EXCLUDED.size,
      rsp = EXCLUDED.rsp,
      mrp = EXCLUDED.mrp,
      is_seasonal = EXCLUDED.is_seasonal,
      offer_label = EXCLUDED.offer_label,
      offer_price = EXCLUDED.offer_price,
      created_by = EXCLUDED.created_by`,
    [
      payload.sku.trim(),
      payload.name.trim(),
      payload.division.trim(),
      payload.department.trim(),
      payload.section.trim(),
      payload.category.trim(),
      payload.subCategory.trim(),
      payload.unit.trim(),
      payload.defaultGstRate === "NA" ? 0 : payload.defaultGstRate,
      payload.defaultTaxMode === "NA" ? "Exclusive" : payload.defaultTaxMode,
      defaultWeightKg,
      payload.toleranceKg,
      payload.tolerancePercent,
      JSON.stringify(allowedWarehouseIds),
      JSON.stringify(payload.slabs),
      payload.remarks?.trim() || "",
      payload.category6?.trim() || "",
      payload.siteName?.trim() || "",
      barcode,
      payload.supplierName?.trim() || "",
      payload.hsnCode?.trim() || "",
      payload.articleName?.trim() || "",
      payload.itemName?.trim() || "",
      payload.brand?.trim() || "",
      payload.shortName?.trim() || "",
      payload.size?.trim() || "",
      payload.rsp ?? null,
      payload.mrp ?? null,
      Boolean(payload.isSeasonal),
      payload.offerLabel?.trim() || "",
      payload.offerPrice ?? null,
      currentUser.username,
      payload.createdAt || now(), extra
    ]
  );
  });
}

async function getDefaultWarehouseIds() {
  const warehouses = await query<{ id: string }>("SELECT id FROM warehouses ORDER BY id");
  return warehouses.rows.map((warehouse) => warehouse.id);
}

export async function createProduct(payload: Omit<ProductMaster, "createdBy" | "createdAt">, currentUser: CurrentUser) {
  await ready;
  await ensureProductNameUnique(payload.name, payload.sku);
  await upsertProduct({ ...payload, createdBy: currentUser.username, createdAt: now() }, currentUser);
  return getSnapshot();
}

export async function updateProduct(sku: string, payload: Omit<ProductMaster, "sku" | "createdBy" | "createdAt">, currentUser: CurrentUser) {
  await ready;
  const existing = await one<Record<string, unknown>>("SELECT * FROM products WHERE sku = $1", [sku]);
  if (!existing) throw new Error("Product not found.");
  await ensureProductNameUnique(payload.name, sku);
  await upsertProduct({ ...payload, sku, createdBy: currentUser.username, createdAt: isoValue(existing.created_at) || now() }, currentUser);
  return getSnapshot();
}

export async function deleteProduct(sku: string) {
  await ready;
  const inPurchase = await one<{ count: string }>("SELECT COUNT(*)::text AS count FROM purchase_orders WHERE product_sku = $1", [sku]);
  const inSales = await one<{ count: string }>("SELECT COUNT(*)::text AS count FROM sales_orders WHERE product_sku = $1", [sku]);
  const inInventory = await one<{ count: string }>("SELECT COUNT(*)::text AS count FROM inventory_lots WHERE product_sku = $1", [sku]);
  if (Number(inPurchase?.count || 0) > 0 || Number(inSales?.count || 0) > 0 || Number(inInventory?.count || 0) > 0) {
    throw new Error("Product is linked to orders or inventory and cannot be deleted.");
  }
  await query("DELETE FROM products WHERE sku = $1", [sku]);
  return getSnapshot();
}

export async function bulkCreateProducts(rows: Array<Omit<ProductMaster, "createdBy" | "createdAt">>, currentUser: CurrentUser) {
  await ready;
  for (const row of rows) {
    await ensureProductNameUnique(row.name, row.sku);
    await upsertProduct({ ...row, createdBy: currentUser.username, createdAt: now() }, currentUser);
  }
  return getSnapshot();
}

async function ensureProductNameUnique(name: string, sku: string) {
  const duplicate = await one<{ sku: string }>(
    `SELECT sku FROM products
     WHERE UPPER(REGEXP_REPLACE(name, '\\s+', ' ', 'g')) = UPPER(REGEXP_REPLACE($1, '\\s+', ' ', 'g'))
       AND sku <> $2
     LIMIT 1`,
    [name.trim(), sku.trim()]
  );
  if (duplicate) throw new Error(`Product name already exists under SKU ${duplicate.sku}.`);
}

export async function createCounterparty(payload: Omit<Counterparty, "id" | "createdBy" | "createdAt">, currentUser: CurrentUser) {
  await ready;
  const deliveryPayload = payload as typeof payload & { deliveryAddress?: string; deliveryCity?: string };
  const name = payload.name.trim();
  const gstNumber = payload.gstNumber.trim();
  const bankName = payload.bankName.trim();
  const bankAccountNumber = payload.bankAccountNumber.trim();
  const ifscCode = payload.ifscCode.trim().toUpperCase();
  validateCounterpartyIdentity(name, gstNumber, bankName, bankAccountNumber, ifscCode);
  await ensureCounterpartyUnique(payload.type, name, gstNumber, bankAccountNumber);
  await query(
    `INSERT INTO counterparties (id, type, name, gst_number, bank_name, bank_account_number, ifsc_code, mobile_number, address, city, delivery_address, delivery_city, contact_person, latitude, longitude, location_label, allow_later_collection, allow_partial_collection, allow_cheque_collection, collection_tolerance, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`,
    [makeId(payload.type === "Supplier" ? "SUP" : "SHP"), payload.type, name, gstNumber, bankName, bankAccountNumber, ifscCode, payload.mobileNumber.trim(), payload.address.trim(), payload.city.trim(), deliveryPayload.deliveryAddress?.trim() || payload.address.trim(), deliveryPayload.deliveryCity?.trim() || payload.city.trim(), payload.contactPerson.trim(), payload.latitude ?? null, payload.longitude ?? null, payload.locationLabel?.trim() || null, Boolean(payload.allowLaterCollection), payload.allowPartialCollection !== false, payload.allowChequeCollection !== false, payload.collectionTolerance === undefined ? 5 : Math.max(0, Number(payload.collectionTolerance)), currentUser.username, now()]
  );
  return getSnapshot();
}

function validateCounterpartyIdentity(name: string, gstNumber: string, bankName: string, bankAccountNumber: string, ifscCode: string) {
  if (!name) throw new Error("Name is required.");
  if (!gstNumber) throw new Error("GST number is required. Use N/A for unregistered parties.");
  if (!bankName) throw new Error("Bank name is required. Use N/A when not available.");
  if (!bankAccountNumber) throw new Error("Bank account number is required. Use N/A when not available.");
  if (!ifscCode) throw new Error("IFSC code is required. Use N/A when not available.");
}

function isNaValue(value: string) {
  return value.trim().toUpperCase() === "N/A";
}

function isValidGstin(value: string) {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(value.trim());
}

async function ensureCounterpartyUnique(type: CounterpartyType, name: string, gstNumber: string, bankAccountNumber: string, excludeId?: string) {
  const duplicateName = await one<{ id: string }>(
    `SELECT id FROM counterparties WHERE type = $1 AND LOWER(name) = LOWER($2) AND ($3::text IS NULL OR id <> $3) LIMIT 1`,
    [type, name, excludeId || null]
  );
  if (duplicateName) throw new Error(`${type} name already exists.`);
  if (!isNaValue(gstNumber)) {
    const duplicateGst = await one<{ id: string }>(
      `SELECT id FROM counterparties WHERE type = $1 AND LOWER(gst_number) = LOWER($2) AND ($3::text IS NULL OR id <> $3) LIMIT 1`,
      [type, gstNumber, excludeId || null]
    );
    if (duplicateGst) throw new Error(`${type} GST number already exists. Only N/A can be reused.`);
  }
  if (!isNaValue(bankAccountNumber)) {
    const duplicateAccount = await one<{ id: string }>(
      `SELECT id FROM counterparties WHERE type = $1 AND LOWER(bank_account_number) = LOWER($2) AND ($3::text IS NULL OR id <> $3) LIMIT 1`,
      [type, bankAccountNumber, excludeId || null]
    );
    if (duplicateAccount) throw new Error(`${type} bank account number already exists. Only N/A can be reused.`);
  }
}

async function normalizeDeliveryAssignee(assignedTo: string, client?: PoolClient, side?: DeliveryTask["side"]) {
  const trimmed = assignedTo.trim();
  const requestedAssignees = Array.from(new Set(trimmed.split(",").map((item) => item.trim()).filter(Boolean)));
  const deliveryRoles = side === "Purchase" ? ["In Delivery", "Delivery"] : side === "Sales" ? ["Out Delivery", "Delivery"] : ["In Delivery", "Out Delivery", "Delivery"];
  const deliveryUsers = await query<Record<string, unknown>>(
    "SELECT username, full_name FROM users WHERE active = TRUE AND (role = ANY($1::text[]) OR roles_json ?| $1::text[]) ORDER BY id ASC",
    [deliveryRoles],
    client
  );
  if (deliveryUsers.rows.length === 0) return requestedAssignees.join(", ");
  const normalizedAssignees = requestedAssignees
    .map((requested) => {
      const match = deliveryUsers.rows.find((row) => {
        const username = stringValue(row.username);
        const fullName = stringValue(row.full_name);
        return username === requested || fullName === requested;
      });
      return match ? stringValue(match.username) : requested;
    })
    .filter(Boolean);
  if (normalizedAssignees.length > 0) return Array.from(new Set(normalizedAssignees)).join(", ");
  if (!trimmed || trimmed.toLowerCase() === "delivery") return stringValue(deliveryUsers.rows[0].username);
  return trimmed;
}

export async function updateSettings(payload: { paymentMethods: PaymentMethodSetting[]; deliveryCharge: { model: "Fixed" | "Per Km"; amount: number } }) {
  await ready;
  await query(
    `INSERT INTO settings (key, value_json) VALUES ($1, $2::jsonb), ($3, $4::jsonb)
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json`,
    ["payment_methods", JSON.stringify(payload.paymentMethods), "delivery_charge", JSON.stringify(payload.deliveryCharge)]
  );
  return getSnapshot();
}

export async function createPurchaseOrder(payload: {
  cartId?: string;
  lineIdPrefix?: string;
  skipFinancials?: boolean;
  supplierId: string;
  productSku: string;
  warehouseId: string;
  quantityOrdered: number;
  rate: number;
  mrp?: number;
  taxableAmount?: number;
  gstRate?: PurchaseOrder["gstRate"];
  gstAmount?: number;
  taxMode?: PurchaseOrder["taxMode"];
  previousRate?: number;
  deliveryMode: PurchaseOrder["deliveryMode"];
  paymentMode: PaymentMode;
  cashTiming?: PurchaseOrder["cashTiming"];
  note: string;
  location?: { latitude: number; longitude: number; label?: string; address?: string; city?: string };
  operationDate?: string;
  advancePayment?: AdvancePaymentPayload;
}, currentUser: CurrentUser) {
  await ready;
  await assertUatOrder(pool,currentUser,"Purchase",payload.productSku,payload.supplierId,payload.warehouseId);
  const product = await one<Record<string, unknown>>("SELECT * FROM products WHERE sku = $1", [payload.productSku]);
  if (!product) throw new Error("Product not found.");
  const amounts = calculateTaxAmounts(
    payload.quantityOrdered,
    payload.rate,
    payload.gstRate ?? 0,
    payload.taxMode || "Exclusive"
  );
  const { taxableAmount, gstRate, gstAmount, taxMode, totalAmount } = amounts;
  const expectedWeightKg = payload.quantityOrdered * numberValue(product.default_weight_kg);
  const id = makeId(payload.lineIdPrefix || "PO");
  const createdAt = operationalDate(payload.operationDate);
  const rateAlertNote =
    typeof payload.previousRate === "number" && payload.previousRate > 0 && payload.rate > payload.previousRate
      ? `Rate alert: entered purchase rate ${payload.rate} is higher than last purchase rate ${payload.previousRate} for ${payload.productSku}. Confirmed by ${currentUser.fullName}.`
      : "";
  const combinedNote = [payload.note.trim(), rateAlertNote].filter(Boolean).join(" | ");

  await withTransaction(async (client) => {
    if (payload.mrp !== undefined && (!Number.isFinite(payload.mrp) || payload.mrp <= 0)) {
      throw new Error("MRP must be greater than zero.");
    }
    if (typeof payload.mrp === "number" && payload.mrp > 0) {
      if (payload.mrp < payload.rate) throw new Error("MRP cannot be lower than purchase rate.");
      payload={...payload,productSku:await resolveMrpProduct(client,payload.productSku,payload.mrp)};
    }
    if (payload.location) {
      await updateCounterpartyLocation(payload.supplierId, payload.location, client);
    }
    await query(
      `INSERT INTO purchase_orders (
        id, cart_id, supplier_id, product_sku, purchaser_id, warehouse_id, quantity_ordered, quantity_received, rate, taxable_amount, gst_rate, gst_amount, tax_mode, total_amount,
        expected_weight_kg, delivery_mode, payment_mode, cash_timing, note, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
      [id, payload.cartId || null, payload.supplierId, payload.productSku, currentUser.id, payload.warehouseId, payload.quantityOrdered, payload.rate, taxableAmount, gstRate, gstAmount, taxMode, totalAmount, expectedWeightKg, payload.deliveryMode, payload.paymentMode, payload.cashTiming || null, combinedNote, "Order Placed - Pending Delivery", createdAt],
      client
    );
    if (rateAlertNote) {
      await query(
        `INSERT INTO note_records (id, entity_type, entity_id, note, created_by, visibility, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [makeId("NOTE"), "Purchase Order", id, rateAlertNote, currentUser.fullName, "Operational", createdAt],
        client
      );
    }
    if (!payload.skipFinancials) {
      await insertAdvancePayment("Purchase", id, payload.advancePayment, currentUser, createdAt, client);
      await recalculateLedger("Purchase", id, client);
    }
  });

  return getSnapshot();
}

export async function createPurchaseCart(payload: Omit<Parameters<typeof createPurchaseOrder>[0], "productSku" | "quantityOrdered" | "rate" | "mrp" | "taxableAmount" | "gstRate" | "gstAmount" | "taxMode" | "previousRate" | "advancePayment"> & {
  lines: Array<Pick<Parameters<typeof createPurchaseOrder>[0], "productSku" | "quantityOrdered" | "rate" | "mrp" | "taxableAmount" | "gstRate" | "gstAmount" | "taxMode" | "previousRate">>;
  advancePayment?: AdvancePaymentPayload;
}, currentUser: CurrentUser) {
  await ready;
  if (payload.lines.length === 0) throw new Error("At least one cart product is required.");
  const cartId = makeId("PO");
  const createdAt = operationalDate(payload.operationDate);
  for (const [index, line] of payload.lines.entries()) {
    await createPurchaseOrder({
      ...payload,
      ...line,
      cartId,
      lineIdPrefix: "POL",
      advancePayment: index === 0 ? payload.advancePayment : undefined,
      skipFinancials: true
    }, currentUser);
  }
  await withTransaction(async (client) => {
    await insertAdvancePayment("Purchase", cartId, payload.advancePayment, currentUser, createdAt, client);
    await recalculateLedger("Purchase", cartId, client);
  });
  return getSnapshot();
}

function currentUserHasRole(currentUser: CurrentUser, role: UserRole) {
  return currentUser.role === role || currentUser.roles.includes(role);
}

export async function bulkClosePurchaseOrders(input: {
  supplierId: string;
  fromDate: string;
  toDate: string;
  confirmedIds?: string[];
}, user: CurrentUser) {
  const { supplierId, fromDate, toDate, confirmedIds } = input;
  const isAdmin = currentUserHasRole(user, "Admin");
  const isWarehouseManager = currentUserHasRole(user, "Warehouse Manager");
  const warehouses = isAdmin ? [] : user.warehouseIds ?? [];
  if (!isAdmin && isWarehouseManager && !warehouses.length) throw new Error("Assign a warehouse before closing POs.");
  const readGroups = async (client: DbClient, lock: boolean) => {
    const rows = await client.query<{
      id: string; reference: string; order_date: string; status: string; received: boolean;
    }>(`
      WITH matching AS (
        SELECT COALESCE(cart_id, id) AS reference
        FROM purchase_orders
        WHERE COALESCE(cart_id, id) IN (
          SELECT COALESCE(candidate.cart_id, candidate.id)
          FROM purchase_orders candidate
          WHERE candidate.supplier_id = $1
            AND candidate.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
            AND candidate.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
            AND ($7::text[] IS NULL OR COALESCE(candidate.cart_id, candidate.id) = ANY($7))
        )
        GROUP BY COALESCE(cart_id, id)
        HAVING BOOL_AND(supplier_id = $1)
          AND ($4::boolean OR BOOL_AND(purchaser_id = $5))
          AND (cardinality($6::text[]) = 0 OR BOOL_AND(warehouse_id = ANY($6)))
          AND (MAX(created_at) AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
      )
      SELECT po.id, matching.reference,
        TO_CHAR(po.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS order_date,
        po.status, po.quantity_received >= po.quantity_ordered AND po.quantity_ordered > 0 AS received
      FROM matching JOIN purchase_orders po ON COALESCE(po.cart_id, po.id) = matching.reference
      ORDER BY po.id
      ${lock ? "FOR UPDATE OF po" : ""}
    `, [supplierId, fromDate, toDate, isAdmin || isWarehouseManager, user.id, warehouses, confirmedIds ?? null]);
    const groups = new Map<string, typeof rows.rows>();
    for (const line of rows.rows) {
      const group = groups.get(line.reference) ?? [];
      group.push(line);
      groups.set(line.reference, group);
    }
    return [...groups.entries()].map(([id, lines]) => {
      const active = lines.filter(line => line.status !== "Cancelled" && line.status !== "Closed");
      const eligible = active.length > 0 && active.every(line => line.status === "Received" && line.received);
      return { id, date: lines.map(line => line.order_date).sort().at(-1)!, lineCount: lines.length,
        status: eligible ? "Ready to close" : active.length ? "Receiving pending" : "Already closed or cancelled",
        lineIds: eligible ? active.map(line => line.id) : [] };
    }).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  };
  if (!confirmedIds) {
    return executeDatabaseReadTransaction(async client => ({
      orders: (await readGroups(client, false)).map(({ lineIds, ...order }) => ({ ...order, eligible: lineIds.length > 0 }))
    }));
  }
  return executeDatabaseTransaction(async client => {
    const groups = await readGroups(client, true);
    if (groups.length !== confirmedIds.length || groups.some(group => !group.lineIds.length)) {
      throw new Error("The PO list changed. Preview the matching orders again before closing.");
    }
    const lineIds = groups.flatMap(group => group.lineIds);
    await query("UPDATE purchase_orders SET status = 'Closed' WHERE id = ANY($1::text[])", [lineIds], client);
    await query(`
      INSERT INTO note_records (id, entity_type, entity_id, note, created_by, visibility, created_at)
      SELECT $1 || '-' || row_number() OVER (), 'Purchase Order', reference,
        'Closed in bulk after full receipt.', $3, 'Operational', NOW()
      FROM unnest($2::text[]) AS reference
    `, [makeId("NOTE"), groups.map(group => group.id), user.fullName], client);
    return { closedIds: groups.map(group => group.id), closedLines: lineIds.length };
  });
}

async function assertPurchaseCartEditable(orderId: string, currentUser: CurrentUser, client?: DbClient) {
  const linesResult = await query<Record<string, unknown>>(
    `SELECT *
     FROM purchase_orders
     WHERE cart_id = $1 OR id = $1
     ORDER BY created_at ASC, id ASC`,
    [orderId],
    client
  );
  if (linesResult.rows.length === 0) throw new Error("Purchase order not found.");
  const publicOrderId = stringValue(linesResult.rows[0].cart_id) || stringValue(linesResult.rows[0].id);
  const isAdmin = currentUserHasRole(currentUser, "Admin");
  const isWarehouseManager = currentUserHasRole(currentUser, "Warehouse Manager");
  if (!isAdmin && !isWarehouseManager) {
    const purchaserId = numberValue(linesResult.rows[0].purchaser_id);
    if (currentUser.id !== purchaserId) {
      throw new Error("Only the purchaser or admin can edit this purchase cart.");
    }
    if (linesResult.rows.some((row) => {
      const status = stringValue(row.status);
      return status === "Cancelled" || status === "Closed" || status === "Received";
    })) {
      throw new Error("Purchase order is closed. Only admin can edit it now.");
    }
  }
  const ledger = await one<Record<string, unknown>>(
    "SELECT paid_amount FROM ledger_entries WHERE side = 'Purchase' AND linked_order_id = $1",
    [publicOrderId],
    client
  );
  if (!isAdmin && numberValue(ledger?.paid_amount) > 0) {
    throw new Error("Purchase cart cannot be edited after payment is completed. Only admin can edit it now.");
  }
  const purchaseTasks = await query<Record<string, unknown>>(
    `SELECT id, status
     FROM delivery_tasks
     WHERE side = 'Purchase'
       AND (linked_order_id = $1 OR linked_order_ids_json::text LIKE $2)`,
    [publicOrderId, `%${publicOrderId}%`],
    client
  );
  if (!isAdmin && purchaseTasks.rows.some((row) => stringValue(row.status) !== "Planned")) {
    throw new Error("Purchase cart cannot be edited after pickup starts. Only admin can edit it now.");
  }
  return {
    publicOrderId,
    lines: linesResult.rows
  };
}

export async function createSalesOrder(payload: {
  cartId?: string;
  specialPriceId?:string;
  skipFinancials?: boolean;
  applyDeliveryCharge?: boolean;
  allowProbationarySale?: boolean;
  shopId: string;
  billingType: SalesOrder["billingType"];
  productSku: string;
  warehouseId: string;
  quantity: number;
  rate: number;
  cdTodRate?: number;
  cdAmount?: number;
  todAmount?: number;
  taxableAmount?: number;
  gstRate?: SalesOrder["gstRate"];
  gstAmount?: number;
  taxMode?: SalesOrder["taxMode"];
  minimumAllowedRate?: number;
  priceApprovalRequested?: boolean;
  availableStockAtOrder?: number;
  stockApprovalRequested?: boolean;
  paymentMode: PaymentMode;
  cashTiming?: SalesOrder["cashTiming"];
  deliveryMode: SalesOrder["deliveryMode"];
  note: string;
  location?: { latitude: number; longitude: number; label?: string; address?: string; city?: string };
  operationDate?: string;
  advancePayment?: AdvancePaymentPayload;
}, currentUser: CurrentUser, transactionClient?: PoolClient, approvedReservation = false) {
  await ready;
  if(isStockControlledSalesAccount(currentUser)&&!transactionClient)throw Error("Use the reserved sales cart to book this order.");
  const settings = await mapSettings(transactionClient);
  const id = makeId("SO");
  const createdAt = operationTimestamp(payload.operationDate);

  const save = async (client: PoolClient) => {
    await assertUatOrder(client,currentUser,"Sales",payload.productSku,payload.shopId,payload.warehouseId);
    await client.query("SELECT set_config('app.actor', $1, true)", [currentUser.username]);
    if (payload.location) {
      await updateCounterpartyLocation(payload.shopId, payload.location, client);
    }
    const product = await one<Record<string, unknown>>("SELECT * FROM products WHERE sku = $1", [payload.productSku], client);
    const customer = await one<Record<string, unknown>>("SELECT gst_number FROM counterparties WHERE id = $1 AND type = 'Shop'", [payload.shopId], client);
    if (!customer) throw new Error("Customer not found.");
    if (payload.billingType === "B2B" && !isValidGstin(stringValue(customer.gst_number))) {
      throw new Error("A valid customer GSTIN is required before creating a B2B bill.");
    }
    const deliveryCharge = payload.deliveryMode === "Delivery" && payload.applyDeliveryCharge !== false ? settings.deliveryCharge.amount : 0;
    const amounts = calculateSalesAmounts({
      quantity: payload.quantity,
      rate: payload.rate,
      cdTodRate: payload.cdTodRate,
      cdAmount: payload.cdAmount,
      todAmount: payload.todAmount,
      gstRate: payload.gstRate ?? 0,
      taxMode: payload.taxMode || "Exclusive"
    });
    const { taxableAmount, gstRate, gstAmount, taxMode, cdTodRate, cdAmount, todAmount, totalAmount } = amounts;
    await lockSalesStock(client);
    const availableStock = await salesAvailable(client,payload.warehouseId,payload.productSku);
    if (!approvedReservation) assertStockPolicy(payload.quantity,availableStock);
    const probationaryQuantity = Math.max(0, payload.quantity - availableStock);
    const probationaryNote = probationaryQuantity > 0
      ? `Probationary shortage recorded: sold ${payload.quantity} against available ${availableStock}. Excess ${probationaryQuantity} kept for accounts review.`
      : "";
    const special=await validateSpecialPrice(client,currentUser,payload.specialPriceId,payload.productSku,payload.rate,cdTodRate);
    const combinedNote = [payload.note.trim(), probationaryNote,special?`SM special price ${special.id}: ${special.title}, rate ${special.rate}`:""].filter(Boolean).join(" | ");
    if (probationaryQuantity > 0 && !payload.allowProbationarySale) {
      throw new Error(`Requested quantity ${payload.quantity} exceeds available stock ${availableStock} for ${payload.productSku} at ${payload.warehouseId}. Confirm probationary sale to continue.`);
    }
    await query(
      `INSERT INTO sales_orders (
        id, cart_id, shop_id, billing_type, product_sku, salesman_id, warehouse_id, quantity, rate, cd_tod_rate, cd_amount, tod_amount, taxable_amount, gst_rate, gst_amount, tax_mode, total_amount, payment_mode, cash_timing,
        delivery_mode, delivery_charge, note, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)`,
      [id, payload.cartId || null, payload.shopId, payload.billingType, payload.productSku, currentUser.id, payload.warehouseId, payload.quantity, payload.rate, cdTodRate, cdAmount, todAmount, taxableAmount, gstRate, gstAmount, taxMode, totalAmount, payload.paymentMode, payload.cashTiming || null, payload.deliveryMode, deliveryCharge, combinedNote, payload.deliveryMode === "Self Collection" ? "Self Pickup" : "Booked", createdAt],
      client
    );
    if (probationaryQuantity > 0) {
      const probationaryTaxableAmount = taxableAmount * (probationaryQuantity / payload.quantity);
      const probationaryGstAmount = gstAmount * (probationaryQuantity / payload.quantity);
      const probationaryTotalAmount = totalAmount * (probationaryQuantity / payload.quantity);
      await query(
        `INSERT INTO probationary_sales (
          id, sales_order_id, sales_cart_id, shop_id, salesman_id, warehouse_id, product_sku,
          available_quantity_at_sale, sold_quantity, probationary_quantity, original_probationary_quantity, pending_probationary_quantity, rate, taxable_amount, gst_rate, gst_amount, tax_mode, total_amount, note, status, created_at, cleared_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $10, $11, $12, $13, $14, $15, $16, $17, 'Pending', $18, NULL)`,
        [
          makeId("PRB"),
          id,
          payload.cartId || null,
          payload.shopId,
          currentUser.id,
          payload.warehouseId,
          payload.productSku,
          availableStock,
          payload.quantity,
          probationaryQuantity,
          payload.rate,
          probationaryTaxableAmount,
          gstRate,
          probationaryGstAmount,
          taxMode,
          probationaryTotalAmount,
          probationaryNote,
          createdAt
        ],
        client
      );
      await query(
        `INSERT INTO note_records (id, entity_type, entity_id, note, created_by, visibility, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [makeId("NOTE"), "Sales Order", payload.cartId || id, probationaryNote, currentUser.fullName, "Operational", createdAt],
        client
      );
    }
    if (!payload.skipFinancials) {
      await insertAdvancePayment("Sales", id, payload.advancePayment, currentUser, createdAt, client);
    }
    if (!payload.skipFinancials) {
      await recalculateLedger("Sales", id, client);
    }
  };
  if (transactionClient) {
    await save(transactionClient);
    return;
  }
  await withTransaction(save);
  return getSnapshot(currentUser);
}

export async function createSalesCart(payload: Omit<Parameters<typeof createSalesOrder>[0], "productSku" | "quantity" | "rate" | "cdTodRate" | "cdAmount" | "todAmount" | "taxableAmount" | "gstRate" | "gstAmount" | "taxMode" | "minimumAllowedRate" | "priceApprovalRequested" | "availableStockAtOrder" | "stockApprovalRequested" | "advancePayment"> & {
  reservationId?:string;
  collectorUsername?:string;
  lines: Array<Pick<Parameters<typeof createSalesOrder>[0], "productSku" | "quantity" | "rate" | "cdTodRate" | "cdAmount" | "todAmount" | "taxableAmount" | "gstRate" | "gstAmount" | "taxMode" | "minimumAllowedRate" | "priceApprovalRequested" | "availableStockAtOrder" | "stockApprovalRequested" | "note" | "specialPriceId">>;
  advancePayment?: AdvancePaymentPayload;
}, currentUser: CurrentUser) {
  await ready;
  if (payload.lines.length === 0) throw new Error("At least one cart product is required.");
  const cartId = makeId("SCART");
  const createdAt = operationTimestamp(payload.operationDate);
  await withTransaction(async (client) => {
    const approved=await prepareHeldCheckout(client,currentUser,payload.reservationId,payload.lines.map(line=>({warehouseId:payload.warehouseId,productSku:line.productSku,quantity:line.quantity})));

    for (const [index, line] of payload.lines.entries()) {
      await createSalesOrder({
        ...payload,
        ...line,
        cartId,
        applyDeliveryCharge: index === 0,
        note: Array.from(new Set([payload.note?.trim(), line.note?.trim()].filter(Boolean))).join(" | "),
        advancePayment: index === 0 ? payload.advancePayment : undefined,
        skipFinancials: true,
        warehouseId: payload.warehouseId,
        allowProbationarySale: isStockControlledSalesAccount(currentUser) ? approved : payload.allowProbationarySale
      }, currentUser, client, approved);
    }
    if(payload.collectorUsername)await assignCollection(client,currentUser,cartId,payload.collectorUsername);
    await finishHeldCheckout(client,currentUser,payload.reservationId,cartId);
    await insertAdvancePayment("Sales", cartId, payload.advancePayment, currentUser, createdAt, client);
    await recalculateLedger("Sales", cartId, client);
  });
  return getSnapshot(currentUser);
}

export async function createPurchaseReturn(payload: {
  mode: PurchaseReturn["mode"];
  linkedOrderId?: string;
  supplierId: string;
  warehouseId: string;
  note: string;
  lines: Array<{
    linkedOrderLineId?: string;
    productSku: string;
    quantity: number;
    rate: number;
    reason: ReturnReason;
    photoName?: string;
  }>;
}, currentUser: CurrentUser) {
  await ready;
  if (payload.lines.length === 0) throw new Error("Select at least one product for purchase return.");
  const returnGroupId = makeId("PRTN");
  await withTransaction(async (client) => {
    for (const line of payload.lines) {
      if (line.quantity <= 0) throw new Error("Return quantity must be greater than zero.");
      if (line.rate < 0) throw new Error("Rate cannot be negative.");
      let productSku = line.productSku.trim();
      if (payload.mode === "Adhoc") {
        const source = await one<Record<string, unknown>>(
          `SELECT *
           FROM purchase_orders
           WHERE id = $1`,
          [line.linkedOrderLineId || ""],
          client
        );
        if (!source) throw new Error("Purchase order line not found for return.");
        const sourceLinkedOrderId = stringValue(source.cart_id) || stringValue(source.id);
        if (payload.linkedOrderId && sourceLinkedOrderId !== payload.linkedOrderId) {
          throw new Error("Selected purchase return line does not belong to the chosen PO.");
        }
        if (stringValue(source.supplier_id) !== payload.supplierId) {
          throw new Error("Purchase return supplier mismatch.");
        }
        productSku = stringValue(source.product_sku);
        if (line.quantity > numberValue(source.quantity_received || source.quantity_ordered)) {
          throw new Error(`Return quantity exceeds ordered/received quantity for ${productSku}.`);
        }
      } else {
        const prior = await one<Record<string, unknown>>(
          `SELECT id
           FROM purchase_orders
           WHERE supplier_id = $1 AND product_sku = $2
           LIMIT 1`,
          [payload.supplierId, productSku],
          client
        );
        if (!prior) throw new Error(`No purchase history found for ${productSku} with this supplier.`);
      }
      await consumeInventory(payload.warehouseId, productSku, line.quantity, client);
      await query(
        `INSERT INTO purchase_returns (
          id, return_group_id, mode, linked_order_id, linked_order_line_id, supplier_id, warehouse_id, product_sku, quantity, rate, reason, note, photo_name, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          makeId("PRL"),
          returnGroupId,
          payload.mode,
          payload.linkedOrderId || null,
          line.linkedOrderLineId || null,
          payload.supplierId,
          payload.warehouseId,
          productSku,
          line.quantity,
          line.rate,
          line.reason,
          payload.note.trim(),
          line.photoName?.trim() || null,
          currentUser.fullName,
          now()
        ],
        client
      );
    }
  });
  return getSnapshot();
}

export async function createSalesReturn(payload: {
  mode: SalesReturn["mode"];
  linkedOrderId?: string;
  shopId: string;
  warehouseId: string;
  note: string;
  lines: Array<{
    linkedOrderLineId?: string;
    productSku: string;
    quantity: number;
    rate: number;
    reason: ReturnReason;
    photoName?: string;
  }>;
}, currentUser: CurrentUser) {
  await ready;
  if(isManagedSalesAccount(currentUser))throw Error("Use Return to warehouse. SM approval and warehouse receipt are required before stock is added.");
  if (payload.lines.length === 0) throw new Error("Select at least one product for sales return.");
  const returnGroupId = makeId("SRTN");
  await withTransaction(async (client) => {
    await lockSalesStock(client);
    await validateLinkedSalesReturn(client,payload,currentUser);
    const returnOrderIds=[...new Set([payload.linkedOrderId,...(await query("SELECT COALESCE(cart_id,id) AS id FROM sales_orders WHERE id=ANY($1::text[])",[payload.lines.map(l=>l.linkedOrderLineId||'')],client)).rows.map(r=>stringValue(r.id))].filter(Boolean))];
    await query("SELECT id FROM delivery_tasks WHERE side='Sales' AND EXISTS(SELECT 1 FROM jsonb_array_elements(route_json) s WHERE s->>'orderId'=ANY($1::text[])) ORDER BY id FOR UPDATE",[returnOrderIds],client);
    if((await query("SELECT 1 FROM delivery_exceptions WHERE order_id=ANY($1::text[]) AND bill_adjusted_at IS NOT NULL",[returnOrderIds],client)).rowCount)throw Error('Use the linked delivery exception warehouse receipt. The return bill was already adjusted.');
    for (const line of payload.lines) {
      if (line.quantity <= 0) throw new Error("Return quantity must be greater than zero.");
      if (line.rate < 0) throw new Error("Rate cannot be negative.");
      let productSku = line.productSku.trim();
      if (payload.mode === "Adhoc") {
        const source = await one<Record<string, unknown>>(
          `SELECT *
           FROM sales_orders
           WHERE id = $1`,
          [line.linkedOrderLineId || ""],
          client
        );
        if (!source) throw new Error("Sales order line not found for return.");
        const sourceLinkedOrderId = stringValue(source.cart_id) || stringValue(source.id);
        if (payload.linkedOrderId && sourceLinkedOrderId !== payload.linkedOrderId) {
          throw new Error("Selected sales return line does not belong to the chosen SO.");
        }
        if (stringValue(source.shop_id) !== payload.shopId) {
          throw new Error("Sales return customer mismatch.");
        }
        productSku = stringValue(source.product_sku);
        if (line.quantity > numberValue(source.quantity)) {
          throw new Error(`Return quantity exceeds sold quantity for ${productSku}.`);
        }
      } else {
        const prior = await one<Record<string, unknown>>(
          `SELECT id
           FROM sales_orders
           WHERE shop_id = $1 AND product_sku = $2
           LIMIT 1`,
          [payload.shopId, productSku],
          client
        );
        if (!prior) throw new Error(`No sales history found for ${productSku} with this customer.`);
      }
      await query(
        `INSERT INTO sales_returns (
          id, return_group_id, mode, linked_order_id, linked_order_line_id, shop_id, warehouse_id, product_sku, quantity, rate, reason, note, photo_name, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          makeId("SRL"),
          returnGroupId,
          payload.mode,
          payload.linkedOrderId || null,
          line.linkedOrderLineId || null,
          payload.shopId,
          payload.warehouseId,
          productSku,
          line.quantity,
          line.rate,
          line.reason,
          payload.note.trim(),
          line.photoName?.trim() || null,
          currentUser.fullName,
          now()
        ],
        client
      );
      const stock = salesReturnStock(line.reason, line.quantity);
      await query(
        `INSERT INTO inventory_lots (
          lot_id, source_order_id, source_type, warehouse_id, product_sku, quantity_available, quantity_reserved, quantity_blocked, status, return_condition, created_at
        ) VALUES ($1, $2, 'Sales Return', $3, $4, $5, 0, $6, $7, $8, $9)`,
        [
          makeId("LOT"),
          payload.linkedOrderId || returnGroupId,
          payload.warehouseId,
          productSku,
          stock.available,
          stock.blocked,
          stock.status,
          stock.condition,
          now()
        ],
        client
      );
    }
  });
  return getSnapshot(currentUser);
}

export async function createSalesDockets(payload: {
  linkedOrderIds: string[];
  operationDate?: string;
}, currentUser: CurrentUser) {
  await ready;
  const linkedOrderIds = payload.linkedOrderIds.map((item) => item.trim()).filter(Boolean);
  if (linkedOrderIds.length === 0) throw new Error("Select at least one sales order or cart.");
  const createdAt = operationalDate(payload.operationDate);
  await withTransaction(async (client) => {
    await assertSalesOrdersOperational(linkedOrderIds, client);
    for(const id of linkedOrderIds)await assertWarehousePickingReady(client,id,currentUser as AppUser);
    const orders = await query<Record<string, unknown>>(
      `SELECT so.*, p.default_weight_kg
       FROM sales_orders so
       LEFT JOIN products p ON p.sku = so.product_sku
       WHERE so.cart_id = ANY($1::text[]) OR so.id = ANY($1::text[])
       ORDER BY so.created_at ASC, so.id ASC
       FOR UPDATE OF so`,
      [linkedOrderIds],
      client
    );
    if (orders.rows.length === 0) throw new Error("Sales order not found.");
    for (const order of orders.rows) {
      const deliveryMode = stringValue(order.delivery_mode) as SalesOrder["deliveryMode"];
      if (deliveryMode !== "Delivery") continue;
      const status = stringValue(order.status) as SalesOrder["status"];
      if (status === "Delivered" || status === "Closed" || status === "Cancelled") continue;
      await query(
        `INSERT INTO delivery_dockets (
          id, sales_order_id, shop_id, product_sku, warehouse_id, quantity, weight_kg, consignment_id, status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, 'Ready', $8)
        ON CONFLICT (sales_order_id) DO NOTHING`,
        [
          makeId("DCK"),
          stringValue(order.id),
          stringValue(order.shop_id),
          stringValue(order.product_sku),
          stringValue(order.warehouse_id),
          numberValue(order.quantity),
          numberValue(order.default_weight_kg) * numberValue(order.quantity),
          createdAt
        ],
        client
      );
      await query(
        `UPDATE sales_orders
         SET status = 'Ready for Dispatch',
             note = CASE
               WHEN POSITION('Warehouse docket created' IN COALESCE(note, '')) > 0 THEN note
               WHEN TRIM(COALESCE(note, '')) = '' THEN $1::text
               ELSE CONCAT(note, ' | ', $1::text)
             END
         WHERE id = $2`,
        [`Warehouse docket created by ${currentUser.fullName}.`, stringValue(order.id)],
        client
      );
    }
  });
  return getSnapshot();
}

export async function clearSalesOperationalData() {
  await ready;
  await withTransaction(async (client) => {
    await query(
      `DELETE FROM note_records
       WHERE entity_type = 'Sales Order'
          OR entity_id LIKE 'SO-%'
          OR entity_id LIKE 'SCART-%'`,
      [],
      client
    );
    await query("DELETE FROM delivery_tasks WHERE side = 'Sales'", [], client);
    await query("DELETE FROM delivery_consignments", [], client);
    await query("DELETE FROM delivery_dockets", [], client);
    await query("DELETE FROM payments WHERE side = 'Sales'", [], client);
    await query("DELETE FROM ledger_entries WHERE side = 'Sales'", [], client);
    await query("DELETE FROM probationary_sales", [], client);
    await query("DELETE FROM sales_orders", [], client);
    await query(
      `UPDATE inventory_lots
       SET quantity_available = quantity_available + quantity_reserved,
           quantity_reserved = 0,
           status = CASE WHEN quantity_blocked > 0 THEN 'Blocked' ELSE 'Available' END
       WHERE quantity_reserved > 0`,
      [],
      client
    );
  });
  return getSnapshot();
}

async function reserveInventory(warehouseId: string, productSku: string, quantity: number, client: DbClient) {
  const lots = await query<Record<string, unknown>>(
    `SELECT * FROM inventory_lots
     WHERE warehouse_id = $1 AND product_sku = $2 AND quantity_available > 0
     ORDER BY COALESCE(received_at,created_at) ASC,lot_id ASC`,
    [warehouseId, productSku],
    client
  );
  let remaining = quantity;
  for (const lot of lots.rows) {
    if (remaining <= 0) break;
    const available = numberValue(lot.quantity_available);
    const move = Math.min(available, remaining);
    await query(
      `UPDATE inventory_lots
       SET quantity_available = $1, quantity_reserved = $2, status = $3
       WHERE lot_id = $4`,
      [available - move, numberValue(lot.quantity_reserved) + move, "Reserved", stringValue(lot.lot_id)],
      client
    );
    remaining -= move;
  }
}

async function consumeInventory(warehouseId: string, productSku: string, quantity: number, client: DbClient) {
  await lockSalesStock(client);
  if (quantity <= 0) return;
  const lots = await query<Record<string, unknown>>(
    `SELECT * FROM inventory_lots
     WHERE warehouse_id = $1 AND product_sku = $2 AND quantity_available > 0
     ORDER BY COALESCE(received_at,created_at) ASC,lot_id ASC`,
    [warehouseId, productSku],
    client
  );
  let remaining = quantity;
  for (const lot of lots.rows) {
    if (remaining <= 0) break;
    const available = numberValue(lot.quantity_available);
    const move = Math.min(available, remaining);
    await query(
      `UPDATE inventory_lots
       SET quantity_available = $1
       WHERE lot_id = $2`,
      [available - move, stringValue(lot.lot_id)],
      client
    );
    remaining -= move;
  }
  if (remaining > 0) {
    throw new Error(`Insufficient inventory for ${productSku} at ${warehouseId}.`);
  }
}

async function reconcileProbationarySales(warehouseId: string, productSku: string, quantity: number, client: DbClient, clearedAt: string) {
  if (quantity <= 0) return;
  const records = await query<Record<string, unknown>>(
    `SELECT id, pending_probationary_quantity
     FROM probationary_sales
     WHERE warehouse_id = $1 AND product_sku = $2 AND pending_probationary_quantity > 0
     ORDER BY created_at ASC, id ASC`,
    [warehouseId, productSku],
    client
  );
  let remaining = quantity;
  for (const record of records.rows) {
    if (remaining <= 0) break;
    const pending = numberValue(record.pending_probationary_quantity);
    const adjusted = Math.min(pending, remaining);
    const nextPending = pending - adjusted;
    await query(
      `UPDATE probationary_sales
       SET pending_probationary_quantity = $1,
           status = $2,
           cleared_at = $3
       WHERE id = $4`,
      [nextPending, nextPending <= 0 ? "Cleared" : "Pending", nextPending <= 0 ? clearedAt : null, stringValue(record.id)],
      client
    );
    remaining -= adjusted;
  }
}

async function releaseInventory(warehouseId: string, productSku: string, quantity: number, client: DbClient) {
  if (quantity <= 0) return;
  const lots = await query<Record<string, unknown>>(
    `SELECT * FROM inventory_lots
     WHERE warehouse_id = $1 AND product_sku = $2 AND quantity_reserved > 0
     ORDER BY created_at DESC`,
    [warehouseId, productSku],
    client
  );
  let remaining = quantity;
  for (const lot of lots.rows) {
    if (remaining <= 0) break;
    const reserved = numberValue(lot.quantity_reserved);
    const move = Math.min(reserved, remaining);
    const nextReserved = reserved - move;
    const nextAvailable = numberValue(lot.quantity_available) + move;
    await query(
      `UPDATE inventory_lots
       SET quantity_available = $1,
           quantity_reserved = $2,
           status = $3
       WHERE lot_id = $4`,
      [nextAvailable, nextReserved, nextReserved > 0 ? "Reserved" : "Available", stringValue(lot.lot_id)],
      client
    );
    remaining -= move;
  }
  if (remaining > 0) {
    throw new Error(`Unable to release reserved inventory for ${productSku} at ${warehouseId}.`);
  }
}

async function removeSalesOrderFromOperationalFlow(publicOrderId: string, salesOrderIds: string[], client: DbClient) {
  const normalizedPublicOrderId = publicOrderId.trim();
  const normalizedSalesOrderIds = Array.from(new Set(salesOrderIds.map((item) => item.trim()).filter(Boolean)));
  if (!normalizedPublicOrderId && normalizedSalesOrderIds.length === 0) return;

  const dockets = normalizedSalesOrderIds.length > 0
    ? await query<Record<string, unknown>>(
      `SELECT id, consignment_id
       FROM delivery_dockets
       WHERE sales_order_id = ANY($1::text[])`,
      [normalizedSalesOrderIds],
      client
    )
    : { rows: [] as Record<string, unknown>[] };
  const affectedConsignmentIds = Array.from(
    new Set(
      dockets.rows
        .map((row) => stringValue(row.consignment_id))
        .filter(Boolean)
    )
  );

  if (normalizedSalesOrderIds.length > 0) {
    await query(
      `DELETE FROM delivery_dockets
       WHERE sales_order_id = ANY($1::text[])`,
      [normalizedSalesOrderIds],
      client
    );
  }

  for (const consignmentId of affectedConsignmentIds) {
    const remainingDockets = await query<Record<string, unknown>>(
      `SELECT id, weight_kg
       FROM delivery_dockets
       WHERE consignment_id = $1
       ORDER BY created_at ASC, id ASC`,
      [consignmentId],
      client
    );
    if (remainingDockets.rows.length === 0) {
      await query("DELETE FROM delivery_consignments WHERE id = $1", [consignmentId], client);
      continue;
    }
    await query(
      `UPDATE delivery_consignments
       SET docket_ids_json = $1::jsonb,
           total_weight_kg = $2
       WHERE id = $3`,
      [
        JSON.stringify(remainingDockets.rows.map((row) => stringValue(row.id))),
        remainingDockets.rows.reduce((sum, row) => sum + numberValue(row.weight_kg), 0),
        consignmentId
      ],
      client
    );
  }

  const tasks = await query<Record<string, unknown>>(
    `SELECT id, linked_order_id, linked_order_ids_json, consignment_id
     FROM delivery_tasks
     WHERE side = 'Sales'
       AND (
         linked_order_id = $1
         OR linked_order_ids_json ? $1
         OR consignment_id = ANY($2::text[])
       )`,
    [normalizedPublicOrderId, affectedConsignmentIds.length > 0 ? affectedConsignmentIds : [""]],
    client
  );

  for (const task of tasks.rows) {
    const currentLinkedOrderIds = Array.isArray(task.linked_order_ids_json)
      ? (task.linked_order_ids_json as string[]).map((item) => String(item).trim()).filter(Boolean)
      : [stringValue(task.linked_order_id)].filter(Boolean);
    const nextLinkedOrderIds = currentLinkedOrderIds.filter((item) => item !== normalizedPublicOrderId);
    const currentConsignmentId = stringValue(task.consignment_id);
    const consignmentStillExists = currentConsignmentId
      ? await one<{ id: string }>("SELECT id FROM delivery_consignments WHERE id = $1", [currentConsignmentId], client)
      : null;
    if (nextLinkedOrderIds.length === 0 || (currentConsignmentId && !consignmentStillExists)) {
      await query("DELETE FROM delivery_tasks WHERE id = $1", [stringValue(task.id)], client);
      continue;
    }
    await query(
      `UPDATE delivery_tasks
       SET linked_order_id = $1,
           linked_order_ids_json = $2::jsonb,
           consignment_id = $3
       WHERE id = $4`,
      [
        nextLinkedOrderIds[0],
        JSON.stringify(nextLinkedOrderIds),
        consignmentStillExists ? currentConsignmentId : null,
        stringValue(task.id)
      ],
      client
    );
  }
}

async function removePurchaseOrderFromOperationalFlow(publicOrderId: string, client: DbClient) {
  const normalizedPublicOrderId = publicOrderId.trim();
  if (!normalizedPublicOrderId) return;
  const tasks = await query<Record<string, unknown>>(
    `SELECT id, linked_order_id, linked_order_ids_json
     FROM delivery_tasks
     WHERE side = 'Purchase'
       AND (
         linked_order_id = $1
         OR linked_order_ids_json ? $1
       )`,
    [normalizedPublicOrderId],
    client
  );
  for (const task of tasks.rows) {
    const currentLinkedOrderIds = Array.isArray(task.linked_order_ids_json)
      ? (task.linked_order_ids_json as string[]).map((item) => String(item).trim()).filter(Boolean)
      : [stringValue(task.linked_order_id)].filter(Boolean);
    const nextLinkedOrderIds = currentLinkedOrderIds.filter((item) => item !== normalizedPublicOrderId);
    if (nextLinkedOrderIds.length === 0) {
      await query("DELETE FROM delivery_tasks WHERE id = $1", [stringValue(task.id)], client);
      continue;
    }
    await query(
      `UPDATE delivery_tasks
       SET linked_order_id = $1,
           linked_order_ids_json = $2::jsonb
       WHERE id = $3`,
      [nextLinkedOrderIds[0], JSON.stringify(nextLinkedOrderIds), stringValue(task.id)],
      client
    );
  }
}

async function assertPurchaseOrdersOperational(orderIds: string[], client: DbClient) {
  const normalizedOrderIds = Array.from(new Set(orderIds.map((item) => item.trim()).filter(Boolean)));
  if (normalizedOrderIds.length === 0) throw new Error("Select at least one purchase order.");
  const orders = await query<Record<string, unknown>>(
    `SELECT id, cart_id, status, delivery_mode
     FROM purchase_orders
     WHERE id = ANY($1::text[]) OR cart_id = ANY($1::text[])`,
    [normalizedOrderIds],
    client
  );
  if (orders.rows.length === 0) throw new Error("Purchase order not found.");
  const blocked = orders.rows.find((row) => {
    const status = stringValue(row.status);
    return status === "Cancelled" || status === "Closed" || status === "Received";
  });
  if (blocked) {
    throw new Error(`Purchase order ${stringValue(blocked.cart_id) || stringValue(blocked.id)} is cancelled or closed and cannot enter delivery flow.`);
  }
  return orders.rows;
}

async function assertSalesOrdersOperational(orderIds: string[], client: DbClient) {
  const normalizedOrderIds = Array.from(new Set(orderIds.map((item) => item.trim()).filter(Boolean)));
  if (normalizedOrderIds.length === 0) throw new Error("Select at least one sales order.");
  await assertNoPackingHold(client, normalizedOrderIds);
  const orders = await query<Record<string, unknown>>(
    `SELECT id, cart_id, status, delivery_mode
     FROM sales_orders
     WHERE (id = ANY($1::text[]) OR cart_id = ANY($1::text[])) AND NOT (status='Cancelled' AND quantity=0)`,
    [normalizedOrderIds],
    client
  );
  if (orders.rows.length === 0) throw new Error("Sales order not found.");
  const blocked = orders.rows.find((row) => {
    const status = stringValue(row.status);
    return status === "Cancelled" || status === "Closed" || status === "Delivered";
  });
  if (blocked) {
    throw new Error(`Sales order ${stringValue(blocked.cart_id) || stringValue(blocked.id)} is cancelled or closed and cannot enter dispatch flow.`);
  }
  return orders.rows;
}

type AdvancePaymentPayload = {
  amount: number;
  mode: PaymentMode;
  cashTiming?: PaymentRecord["cashTiming"];
  referenceNumber?: string;
  voucherNumber?: string;
  utrNumber?: string;
  proofName?: string;
  verificationNote?: string;
};

async function insertAdvancePayment(side: "Purchase" | "Sales", linkedOrderId: string, payment: AdvancePaymentPayload | undefined, currentUser: CurrentUser, createdAt: string, client: DbClient) {
  if (!payment || payment.amount <= 0) return;
  await query(
    `INSERT INTO payments (
      id, side, linked_order_id, payment_kind, amount, mode, cash_timing, reference_number, voucher_number, utr_number,
      proof_name, verification_status, verification_note, created_by, verified_by, created_at, submitted_at
    ) VALUES ($1, $2, $3, 'Order', $4, $5, $6, $7, $8, $9, $10, 'Submitted', $11, $12, NULL, $13, $13)`,
    [
      makeId("PAY"),
      side,
      linkedOrderId,
      payment.amount,
      payment.mode,
      payment.cashTiming || null,
      payment.referenceNumber?.trim() || "",
      payment.voucherNumber?.trim() || null,
      payment.utrNumber?.trim() || null,
      payment.proofName?.trim() || null,
      payment.verificationNote?.trim() || (side === "Purchase" ? "Advance given at order finalization." : "Advance taken at order finalization."),
      currentUser.fullName,
      createdAt
    ],
    client
  );
}

export async function createPayment(payload: {
  collectionFollowup?: boolean;
  exceptionId?: string;
  exceptionRevision?: number;
  side: "Purchase" | "Sales";
  linkedOrderId: string;
  amount: number;
  mode: PaymentMode;
  cashTiming?: PaymentRecord["cashTiming"];
  referenceNumber: string;
  voucherNumber?: string;
  utrNumber?: string;
  proofName?: string;
  verificationStatus: "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved";
  verificationNote?: string;
  operationDate?: string;
}, currentUser: CurrentUser) {
  await ready;
  const createdAt = operationalDate(payload.operationDate);
  const submittedAt = payload.verificationStatus === "Submitted" || payload.verificationStatus === "Disputed" ? createdAt : null;
  await withTransaction(async (client) => {
    if(payload.side==='Sales')await assertCollectionActor(client,payload.linkedOrderId,currentUser);
    const exception=await prepareDeliveryExceptionPayment(client,payload,currentUser);
    if(exception?.duplicate)return;
    if(payload.side==='Sales'){
      await reconcileRetailerFinance(client,payload.linkedOrderId);
      const canonical=(await client.query('SELECT COALESCE(cart_id,id) AS id FROM sales_orders WHERE id=$1',[payload.linkedOrderId])).rows[0]?.id||payload.linkedOrderId;
      const balance=await settlement(client,canonical);
      if(payload.collectionFollowup){
        const f=(await client.query("SELECT f.*,r.salesman_id FROM retailer_collection_followups f LEFT JOIN whatsapp_retailers r ON r.counterparty_id=f.shop_id WHERE f.order_id=$1 AND f.status='Open'",[canonical])).rows[0];
        const adminNames=String(process.env.WHATSAPP_ADMIN_USERNAMES||process.env.WHATSAPP_PILOT_USERNAMES||'wa.sales').split(',').map(s=>s.trim().toLowerCase());
        const roles=[currentUser.role,...currentUser.roles];
        if(!f||!(roles.some(r=>['Admin','Accounts'].includes(r))||adminNames.includes(currentUser.username.toLowerCase())||(roles.includes('Sales')&&(Number(f.salesman_id)===currentUser.id||Number(f.owner_id)===currentUser.id))||f.collector_username===currentUser.username))throw Error('This collection follow-up is not assigned to you.');
      }
      const liveCollection=(await client.query("SELECT 1 FROM sales_orders WHERE COALESCE(cart_id,id)=$1 AND status IN ('Out for Delivery','Delivered','Closed') LIMIT 1",[canonical])).rowCount;
      if(liveCollection||Number(balance?.applied_credit)>0){
        if(!Number.isFinite(payload.amount)||payload.amount<=0||Math.abs(payload.amount-Math.round(payload.amount*100)/100)>.000001||!payload.referenceNumber?.trim())throw Error('Enter a positive collection amount with two decimal places and a payment reference.');
        const existing=(await client.query("SELECT amount,mode FROM payments WHERE side='Sales' AND linked_order_id=$1 AND reference_number=$2",[payload.linkedOrderId,payload.referenceNumber.trim()])).rows[0];
        if(existing){if(Number(existing.amount)!==payload.amount||existing.mode!==payload.mode)throw Error('This payment reference was already used for another collection.');return;}
        const reserved=Number((await client.query("SELECT COALESCE(SUM(amount),0) AS amount FROM payments WHERE side='Sales' AND verification_status<>'Rejected' AND (linked_order_id=$1 OR linked_order_id IN (SELECT id FROM sales_orders WHERE COALESCE(cart_id,id)=$1))",[canonical])).rows[0].amount);
        const remaining=Math.max(0,Number(balance?.total||0)-reserved-Number(balance?.applied_credit||0));
        const whatsappCollection = remaining > 0 && payload.referenceNumber.startsWith('WA-') && Boolean((await client.query("SELECT 1 FROM delivery_tasks WHERE side='Sales' AND lower(assigned_to)=lower($1) AND route_json @> $2::jsonb LIMIT 1",[currentUser.username,JSON.stringify([{orderId:canonical,delivered:true}])])).rowCount);
        const tolerance = whatsappCollection && !exception ? WHATSAPP_COLLECTION_TOLERANCE : .005;
        if(payload.amount>remaining+tolerance)throw Error('Collection exceeds the balance after retailer credit and submitted receipts. Refresh the bill.');
      }
    }
    await query(
      `INSERT INTO payments (
        id, side, linked_order_id, payment_kind, amount, mode, cash_timing, reference_number, voucher_number, utr_number,
        proof_name, verification_status, verification_note, created_by, verified_by, created_at, submitted_at
      ) VALUES ($1, $2, $3, 'Order', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        makeId("PAY"),
        payload.side,
        payload.linkedOrderId,
        payload.amount,
        payload.mode,
        payload.cashTiming || null,
        payload.referenceNumber.trim(),
        payload.voucherNumber?.trim() || null,
        payload.utrNumber?.trim() || null,
        payload.proofName?.trim() || null,
        payload.verificationStatus,
        payload.verificationNote?.trim() || "",
        currentUser.fullName,
        payload.verificationStatus === "Verified" ? currentUser.fullName : null,
        createdAt,
        submittedAt
      ],
      client
    );
    if (payload.verificationStatus !== "Rejected") {
      await recalculateLedger(payload.side, payload.linkedOrderId, client);
    }
    await syncDeliveryExceptionPayment(client,exception);
  });
  invalidateSnapshotCacheForSql('UPDATE delivery_tasks SET');
  return getSnapshot();
}

export async function createPurchaseAdvancePayment(payload: {
  supplierId: string;
  amount: number;
  mode: PaymentMode;
  cashTiming?: PaymentRecord["cashTiming"];
  referenceNumber: string;
  voucherNumber?: string;
  utrNumber?: string;
  proofName?: string;
  verificationStatus: "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved";
  verificationNote?: string;
  operationDate?: string;
}, currentUser: CurrentUser) {
  await ready;
  const createdAt = operationalDate(payload.operationDate);
  const submittedAt = payload.verificationStatus === "Submitted" || payload.verificationStatus === "Disputed" ? createdAt : null;
  const supplier = await one<Record<string, unknown>>("SELECT id, name FROM counterparties WHERE id = $1 AND type = 'Supplier'", [payload.supplierId]);
  if (!supplier) throw new Error("Supplier not found.");
  const advanceId = makeId("ADV");
  await query(
    `INSERT INTO payments (
      id, side, linked_order_id, payment_kind, counterparty_id, counterparty_name, amount, mode, cash_timing, reference_number, voucher_number, utr_number,
      proof_name, verification_status, verification_note, created_by, verified_by, created_at, submitted_at
    ) VALUES ($1, 'Purchase', $2, 'Advance', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
    [
      makeId("PAY"),
      advanceId,
      payload.supplierId,
      stringValue(supplier.name),
      payload.amount,
      payload.mode,
      payload.cashTiming || null,
      payload.referenceNumber.trim(),
      payload.voucherNumber?.trim() || null,
      payload.utrNumber?.trim() || null,
      payload.proofName?.trim() || null,
      payload.verificationStatus,
      payload.verificationNote?.trim() || "Advance paid by accounts for purchase.",
      currentUser.fullName,
      payload.verificationStatus === "Verified" || payload.verificationStatus === "Resolved" ? currentUser.fullName : null,
      createdAt,
      submittedAt
    ]
  );
  await upsertLedger("Purchase", advanceId, stringValue(supplier.name), 0, payload.amount, undefined, createdAt);
  return getSnapshot();
}

export async function clearPurchaseAdvancePayments() {
  await ready;
  await withTransaction(async (client) => {
    const advances = await query<{ linked_order_id: string }>(
      `SELECT linked_order_id
       FROM payments
       WHERE side = 'Purchase' AND payment_kind = 'Advance'`,
      [],
      client
    );
    const advanceIds = advances.rows.map((row) => stringValue(row.linked_order_id)).filter(Boolean);
    await query(
      `DELETE FROM payments
       WHERE side = 'Purchase' AND payment_kind = 'Advance'`,
      [],
      client
    );
    if (advanceIds.length > 0) {
      await query(
        `DELETE FROM ledger_entries
         WHERE side = 'Purchase' AND linked_order_id = ANY($1::text[])`,
        [advanceIds],
        client
      );
    }
  });
  return getSnapshot();
}

export async function verifyPayment(paymentId: string, status: "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved", note: string, currentUser: CurrentUser) {
  await ready;
  await withTransaction(async (client) => {
    const payment = await one<Record<string, unknown>>("SELECT * FROM payments WHERE id = $1", [paymentId], client);
    if (!payment) throw new Error("Payment not found.");
    const exception=payment.side==='Sales'?(await query<Record<string,any>>("SELECT * FROM delivery_exceptions WHERE order_id=$1 AND bill_adjusted_at IS NOT NULL ORDER BY created_at DESC LIMIT 1",[payment.linked_order_id],client)).rows[0]:null;
    if(exception)await query('SELECT id FROM delivery_tasks WHERE id=$1 FOR UPDATE',[exception.task_id],client);
    if (status === "Verified" && currentUser.roles.includes("Accounts") && !stringValue(payment.reference_number).trim()) {
      throw new Error("Reference number is required before accounts can complete a payment.");
    }
    await query(
      "UPDATE payments SET verification_status = $1, verification_note = $2, verified_by = $3 WHERE id = $4",
      [status, note.trim(), currentUser.fullName, paymentId],
      client
    );
    if ((payment.payment_kind ? stringValue(payment.payment_kind) : "Order") === "Order") {
      await recalculateLedger(stringValue(payment.side) as "Purchase" | "Sales", stringValue(payment.linked_order_id), client);
    } else if ((payment.payment_kind ? stringValue(payment.payment_kind) : "Order") === "Advance") {
      await upsertLedger(
        stringValue(payment.side) as "Purchase" | "Sales",
        stringValue(payment.linked_order_id),
        payment.counterparty_name ? stringValue(payment.counterparty_name) : stringValue(payment.linked_order_id),
        0,
        status === "Rejected" ? 0 : numberValue(payment.amount),
        client,
        isoValue(payment.created_at) || now()
      );
    }
    await syncDeliveryExceptionPayment(client,exception);
    invalidateSnapshotCacheForSql('UPDATE delivery_tasks SET');
  });
  return getSnapshot();
}

export async function createReceiptCheck(payload: {
  purchaseOrderId: string;
  warehouseId: string;
  receivedQuantity: number;
  actualMrp?: number;
  actualWeightKg: number;
  containerWeightKg?: number;
  weighingProofName?: string;
  cashProofName?: string;
  note: string;
  confirmPartial: boolean;
  operationDate?: string;
}, currentUser: CurrentUser) {
  await ready;
  return withTransaction(async (client) => {
    const createdAt = operationalDate(payload.operationDate);
    const order = await one<Record<string, unknown>>("SELECT * FROM purchase_orders WHERE id = $1 FOR UPDATE", [payload.purchaseOrderId], client);
    if (!order) throw new Error("Purchase order not found.");
    if (order.warehouse_id !== payload.warehouseId) throw new Error("Receipt warehouse must match the purchase order.");
    if (await one("SELECT 1 FROM warehouse_stock_cutoffs WHERE warehouse_id=$1 AND (cutoff >= $2 OR cutoff >= $3)",
      [payload.warehouseId,order.created_at,createdAt],client)) {
      throw new Error("Both the PO and receipt must be dated after the warehouse opening cutoff.");
    }
    const product = await one<Record<string, unknown>>("SELECT * FROM products WHERE sku = $1", [stringValue(order.product_sku)], client);
    if (!product) throw new Error("Product not found.");

    const receiptSku=payload.actualMrp===undefined?stringValue(order.product_sku):await resolveMrpProduct(client,stringValue(order.product_sku),payload.actualMrp);
    const grcNumber=makeId('GRC');
    const orderedQuantity = numberValue(order.quantity_ordered);
    const totalReceivedBefore = numberValue(order.quantity_received);
    const totalReceivedNow = totalReceivedBefore + payload.receivedQuantity;
    if (payload.receivedQuantity <= 0) {
      throw new Error("Received quantity must be greater than zero.");
    }
    if (totalReceivedBefore >= orderedQuantity) {
      throw new Error("This purchase line is already fully received.");
    }
    if (totalReceivedNow > orderedQuantity) {
      throw new Error(`Received quantity exceeds ordered quantity. Ordered ${orderedQuantity}, already received ${totalReceivedBefore}.`);
    }
    const pendingQuantity = Math.max(orderedQuantity - totalReceivedNow, 0);
    const partialReceipt = pendingQuantity > 0;
    if (partialReceipt && !payload.confirmPartial) {
      throw new Error("Confirm partial receipt before saving.");
    }
    const containerWeightKg = payload.actualWeightKg > 0 ? Math.max(payload.containerWeightKg || 0, 0) : 0;
    const netWeightKg = Math.max(payload.actualWeightKg - containerWeightKg, 0);
    const expectedWeightKg = payload.receivedQuantity * numberValue(product.default_weight_kg);
    const toleranceByPercent = (expectedWeightKg * numberValue(product.tolerance_percent)) / 100;
    const allowedVariance = Math.max(numberValue(product.tolerance_kg), toleranceByPercent);
    // Zero is the existing receipt schema's unweighed value.
    if (!Number.isFinite(payload.actualWeightKg) || payload.actualWeightKg < 0) throw Error("Invalid weight.");
    const weightVarianceKg = payload.actualWeightKg > 0 ? netWeightKg - expectedWeightKg : 0;
    const flagged = Math.abs(weightVarianceKg) > allowedVariance || partialReceipt;

    await query(
      `INSERT INTO receipt_checks (
        grc_number, purchase_order_id, warehouse_id, receiver_id, ordered_quantity, received_quantity, pending_quantity,
        actual_weight_kg, container_weight_kg, net_weight_kg, weighing_proof_name, expected_weight_kg, weight_variance_kg, partial_receipt, flagged, notes_json, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17)`,
      [grcNumber, payload.purchaseOrderId, payload.warehouseId, currentUser.id, orderedQuantity, payload.receivedQuantity, pendingQuantity, payload.actualWeightKg, containerWeightKg, netWeightKg, payload.weighingProofName?.trim() || null, expectedWeightKg, weightVarianceKg, partialReceipt, flagged, JSON.stringify([payload.note.trim()]), createdAt],
      client
    );

    await query(
      "UPDATE purchase_orders SET quantity_received = $1, status = $2 WHERE id = $3",
      [totalReceivedNow, partialReceipt ? "Partially Received" : "Received", payload.purchaseOrderId],
      client
    );
    await query(
      `INSERT INTO inventory_lots (
        lot_id, source_order_id, source_type, warehouse_id, product_sku, quantity_available, quantity_reserved, quantity_blocked, status, created_at, receipt_reference
      ) VALUES ($1, $2, 'Purchase', $3, $4, $5, 0, $6, $7, $8, $9)`,
      [makeId("LOT"), payload.purchaseOrderId, payload.warehouseId, receiptSku, flagged ? 0 : payload.receivedQuantity, flagged ? payload.receivedQuantity : 0, flagged ? "Blocked" : "Available", createdAt,grcNumber],
      client
    );
    if (!flagged) {
      await reconcileProbationarySales(payload.warehouseId, receiptSku, payload.receivedQuantity, client, createdAt);
    }
    const linkedOrderId = stringValue(order.cart_id) || payload.purchaseOrderId;
    const linkedTasks = await query<Record<string, unknown>>(
      `SELECT *
       FROM delivery_tasks
       WHERE side = 'Purchase'
         AND (
           linked_order_id = $1
           OR linked_order_id = $2
           OR linked_order_ids_json ? $1
           OR linked_order_ids_json ? $2
         )`,
      [linkedOrderId, payload.purchaseOrderId],
      client
    );
    for (const taskRow of linkedTasks.rows) {
      const taskLinkedOrderId = stringValue(taskRow.linked_order_id);
      const taskLinkedOrderIds = Array.isArray(taskRow.linked_order_ids_json)
        ? (taskRow.linked_order_ids_json as string[]).map((item) => String(item).trim()).filter(Boolean)
        : [taskLinkedOrderId].filter(Boolean);
      const relatedOrders = await query<Record<string, unknown>>(
        `SELECT status, quantity_received
         FROM purchase_orders
         WHERE cart_id = ANY($1::text[]) OR id = ANY($1::text[])`,
        [taskLinkedOrderIds],
        client
      );
      if (relatedOrders.rows.length === 0) continue;
      const allReceivedForTask = relatedOrders.rows.every((row) => {
        const status = stringValue(row.status);
        return status === "Received" || status === "Closed";
      });
      const anyReceivedForTask = relatedOrders.rows.some((row) => {
        const status = stringValue(row.status);
        return numberValue(row.quantity_received) > 0 || status === "Partially Received" || status === "Received" || status === "Closed";
      });
      const currentTaskStatus = stringValue(taskRow.status) as DeliveryTask["status"];
      const nextTaskStatus =
        allReceivedForTask
          ? "Delivered"
          : anyReceivedForTask && currentTaskStatus === "Planned"
            ? "Handed Over"
            : currentTaskStatus;
      if (nextTaskStatus !== currentTaskStatus) {
        await query(
          `UPDATE delivery_tasks
           SET status = $1,
               last_action_at = $2
           WHERE id = $3`,
          [nextTaskStatus, createdAt, stringValue(taskRow.id)],
          client
        );
      }
    }
    if (
      stringValue(order.delivery_mode) === "Dealer Delivery" &&
      stringValue(order.payment_mode) === "Cash" &&
      stringValue(order.cash_timing) === "At Delivery" &&
      payload.cashProofName?.trim()
    ) {
      const existingPayment = await one<Record<string, unknown>>(
        `SELECT * FROM payments
         WHERE side = 'Purchase' AND linked_order_id = $1 AND mode = 'Cash'
         ORDER BY created_at DESC
         LIMIT 1`,
        [linkedOrderId],
        client
      );
      if (existingPayment) {
        await query(
          `UPDATE payments
           SET verification_status = 'Verified',
               verification_note = $1,
               proof_name = COALESCE($2, proof_name),
               reference_number = CASE WHEN TRIM(COALESCE(reference_number, '')) = '' THEN $3 ELSE reference_number END,
               verified_by = $4
           WHERE id = $5`,
          [
            `Cash paid on vendor delivery and confirmed by warehouse receiver ${currentUser.fullName}.`,
            payload.cashProofName.trim(),
            `CASH-${linkedOrderId}`,
            currentUser.fullName,
            stringValue(existingPayment.id)
          ],
          client
        );
      } else {
        await query(
          `INSERT INTO payments (
            id, side, linked_order_id, amount, mode, cash_timing, reference_number, voucher_number, utr_number,
            proof_name, verification_status, verification_note, created_by, verified_by, created_at, submitted_at
          ) VALUES ($1, 'Purchase', $2, $3, 'Cash', 'At Delivery', $4, NULL, NULL, $5, 'Verified', $6, $7, $7, $8, $8)`,
          [
            makeId("PAY"),
            linkedOrderId,
            numberValue(order.total_amount),
            `CASH-${linkedOrderId}`,
            payload.cashProofName.trim(),
            `Cash paid on vendor delivery and confirmed by warehouse receiver ${currentUser.fullName}.`,
            currentUser.fullName,
            createdAt
          ],
          client
        );
      }
    }
    await recalculateLedger("Purchase", linkedOrderId, client);
    return getSnapshot();
  });
}

export async function createDeliveryTask(payload: {
  side: DeliveryTask["side"];
  linkedOrderId: string;
  linkedOrderIds?: string[];
  consignmentId?: string;
  mode: DeliveryTask["mode"];
  transportType?: DeliveryTask["transportType"];
  vehicleNumber?: string;
  freightAmount?: number;
  from: string;
  to: string;
  assignedTo: string;
  routeStops?: DeliveryTask["routeStops"];
  pickupAt?: string;
  dropAt?: string;
  routeHint?: string;
  paymentAction?: DeliveryTask["paymentAction"];
  cashCollectionRequired: boolean;
  cashHandoverMarked?: boolean;
  weightProofName?: string;
  cashProofName?: string;
  lastActionAt?: string;
  status: DeliveryTask["status"];
  operationDate?: string;
}) {
  await ready;
  const createdAt = operationalDate(payload.operationDate);
  const linkedOrderIds = payload.linkedOrderIds && payload.linkedOrderIds.length > 0 ? payload.linkedOrderIds : [payload.linkedOrderId.trim()];
  await withTransaction(async (client) => {
    const assignedTo = await normalizeDeliveryAssignee(payload.assignedTo, client, payload.side);
    let taskMode = payload.mode;
    const transportType = payload.transportType || "Internal";
    const vehicleNumber = payload.vehicleNumber?.trim() || "";
    const freightAmount = Math.max(payload.freightAmount || 0, 0);
    if (transportType === "External") {
      if (!vehicleNumber) throw new Error("Vehicle number is required for external delivery.");
      if (freightAmount <= 0) throw new Error("Freight amount is required for external delivery.");
    }
    if (payload.side === "Purchase") {
      const purchaseOrders = await assertPurchaseOrdersOperational(linkedOrderIds, client);
      const modes = new Set(purchaseOrders.map((row) => stringValue(row.delivery_mode)));
      if (modes.has("Self Collection")) taskMode = "Self Collection";
      else if (modes.has("Dealer Delivery")) taskMode = "Dealer Delivery";
    }
    if (payload.side === "Sales") {
      const salesOrders = await assertSalesOrdersOperational(linkedOrderIds, client);
      const modes = new Set(salesOrders.map((row) => stringValue(row.delivery_mode)));
      if (modes.has("Self Collection")) {
        throw new Error("Customer self-collection stays with warehouse. Do not create outbound delivery tasks for it.");
      }
      taskMode = "Delivery";
    }
    await query(
      `INSERT INTO delivery_tasks (
        id, side, linked_order_id, linked_order_ids_json, consignment_id, mode, source_location, destination_location, assigned_to,
        transport_type, vehicle_number, freight_amount, pickup_at, drop_at, route_hint, route_json, payment_action, cash_collection_required, cash_handover_marked,
        weight_proof_name, cash_proof_name, last_action_at, status, created_at
      ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17, $18, $19, $20, $21, $22, $23, $24)`,
      [
        makeId("DL"),
        payload.side,
        payload.linkedOrderId.trim(),
        JSON.stringify(linkedOrderIds),
        payload.consignmentId?.trim() || null,
        taskMode,
        payload.from.trim(),
        payload.to.trim(),
        assignedTo,
        transportType,
        vehicleNumber || null,
        freightAmount,
        payload.pickupAt || null,
        payload.dropAt || null,
        payload.routeHint?.trim() || null,
        JSON.stringify(payload.routeStops || []),
        payload.paymentAction || "None",
        payload.cashCollectionRequired,
        payload.cashHandoverMarked || false,
        payload.weightProofName?.trim() || null,
        payload.cashProofName?.trim() || null,
        payload.lastActionAt || null,
        payload.status,
        createdAt
      ],
      client
    );
    if (payload.side === "Purchase") {
      await query(
        `UPDATE purchase_orders
         SET status = 'Pickup Assigned'
         WHERE cart_id = ANY($1::text[]) OR id = ANY($1::text[])`,
        [linkedOrderIds],
        client
      );
    }
    if (payload.side === "Sales" && payload.consignmentId?.trim()) {
      const affectedSalesOrders = await query<Record<string, unknown>>(
        `SELECT id
         FROM sales_orders
         WHERE id = ANY($1::text[]) OR cart_id = ANY($1::text[])`,
        [linkedOrderIds],
        client
      );
      const affectedSalesOrderIds = affectedSalesOrders.rows.map((row) => stringValue(row.id)).filter(Boolean);
      const affectedConsignments = affectedSalesOrderIds.length > 0
        ? await query<Record<string, unknown>>(
          `SELECT DISTINCT consignment_id
           FROM delivery_dockets
           WHERE sales_order_id = ANY($1::text[]) AND consignment_id IS NOT NULL`,
          [affectedSalesOrderIds],
          client
        )
        : { rows: [] as Record<string, unknown>[] };
      const affectedConsignmentIds = affectedConsignments.rows.map((row) => stringValue(row.consignment_id)).filter(Boolean);
      await query(
        `UPDATE delivery_consignments
         SET assigned_to = $1, status = 'Pending Pickup'
         WHERE id = ANY($2::text[])`,
        [assignedTo, affectedConsignmentIds.length > 0 ? affectedConsignmentIds : [payload.consignmentId.trim()]],
        client
      );
      await query(
        `UPDATE delivery_dockets
         SET status = 'Pending Pickup'
         WHERE sales_order_id = ANY($1::text[])`,
        [affectedSalesOrderIds],
        client
      );
      await query(
        `UPDATE sales_orders
         SET status = 'Pending Pickup'
         WHERE id = ANY($1::text[]) OR cart_id = ANY($1::text[])`,
        [linkedOrderIds],
        client
      );
    }
  });
  return getSnapshot();
}

export async function createDeliveryConsignment(payload: {
  docketIds: string[];
  warehouseId: string;
  assignedTo: string;
  status?: DeliveryConsignment["status"];
  operationDate?: string;
}, currentUser: CurrentUser) {
  await ready;
  const docketIds = payload.docketIds.map((item) => item.trim()).filter(Boolean);
  if (docketIds.length === 0) throw new Error("Select at least one docket.");
  const dockets = await query<Record<string, unknown>>(
    "SELECT * FROM delivery_dockets WHERE id = ANY($1::text[])",
    [docketIds]
  );
  if (dockets.rows.length !== docketIds.length) throw new Error("One or more dockets were not found.");
  const mismatchedWarehouse = dockets.rows.some((row) => stringValue(row.warehouse_id) !== payload.warehouseId);
  if (mismatchedWarehouse) throw new Error("All dockets must belong to the selected warehouse.");
  const salesModes = await query<Record<string, unknown>>(
    `SELECT DISTINCT so.delivery_mode, so.status
     FROM delivery_dockets dd
     INNER JOIN sales_orders so ON so.id = dd.sales_order_id
     WHERE dd.id = ANY($1::text[])`,
    [docketIds]
  );
  const blockedOrder = salesModes.rows.find((row) => {
    const status = stringValue(row.status);
    return status === "Cancelled" || status === "Closed" || status === "Delivered";
  });
  if (blockedOrder) {
    throw new Error("Cancelled or closed sales orders cannot be bundled into a consignment.");
  }
  const modes = new Set(salesModes.rows.map((row) => stringValue(row.delivery_mode)));
  if (modes.has("Self Collection")) {
    throw new Error("Customer self-collection cannot be bundled into a consignment.");
  }
  const totalWeightKg = dockets.rows.reduce((sum, row) => sum + numberValue(row.weight_kg), 0);
  const id = makeId("CON");
  const createdAt = operationalDate(payload.operationDate);
  await withTransaction(async (client) => {
    const lockedDockets = await query<Record<string, unknown>>("SELECT id,status,consignment_id FROM delivery_dockets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE", [docketIds], client);
    if (lockedDockets.rows.length !== docketIds.length || lockedDockets.rows.some((row) => row.status !== "Ready" || row.consignment_id)) throw new Error("Selected SO is already bundled or no longer ready. Refresh the packed SO list.");
    const assignedTo = payload.assignedTo.trim()
      ? await normalizeDeliveryAssignee(payload.assignedTo, client, "Sales")
      : "";
    await query(
      `INSERT INTO delivery_consignments (id, docket_ids_json, warehouse_id, assigned_to, total_weight_kg, status, created_by, created_at)
       VALUES ($1, $2::jsonb, $3, $4, $5, $6, $7, $8)`,
      [id, JSON.stringify(docketIds), payload.warehouseId, assignedTo, totalWeightKg, payload.status || "Ready", currentUser.fullName, createdAt],
      client
    );
    await query(
      `UPDATE delivery_dockets
       SET consignment_id = $1, status = 'Tagged'
       WHERE id = ANY($2::text[])`,
      [id, docketIds],
      client
    );
    // An unassigned DCO still needs a planned task so the warehouse can select
    // its agent later, at physical handover. Planned tasks stay out of agent LIST.
    {
      const salesOrderIds = dockets.rows.map((row) => stringValue(row.sales_order_id)).filter(Boolean);
      const salesOrders = salesOrderIds.length > 0
        ? await query<Record<string, unknown>>(
          `SELECT so.*, c.name AS shop_name, c.delivery_address, c.address, c.mobile_number, c.latitude, c.longitude, c.location_label
           FROM sales_orders so
           LEFT JOIN counterparties c ON c.id = so.shop_id
           WHERE so.id = ANY($1::text[])
           ORDER BY so.created_at ASC, so.id ASC`,
          [salesOrderIds],
          client
        )
        : { rows: [] as Record<string, unknown>[] };
      const grouped = new Map<string, {
        orderId: string;
        shopId: string;
        shopName: string;
        warehouseId: string;
        paymentMode?: PaymentMode;
        cashTiming?: CashTiming;
        locationLabel?: string;
        latitude?: number;
        longitude?: number;
        products: string[];
      }>();
      for (const row of salesOrders.rows) {
        const orderId = stringValue(row.cart_id) || stringValue(row.id);
        const current = grouped.get(orderId) || {
          orderId,
          shopId: stringValue(row.shop_id),
          shopName: stringValue(row.shop_name),
          warehouseId: stringValue(row.warehouse_id),
          paymentMode: stringValue(row.payment_mode) as PaymentMode,
          cashTiming: row.cash_timing ? (stringValue(row.cash_timing) as CashTiming) : undefined,
          locationLabel: stringValue(row.delivery_address) || stringValue(row.address) || stringValue(row.location_label) || stringValue(row.shop_name),
          latitude: row.latitude === null || row.latitude === undefined ? undefined : numberValue(row.latitude),
          longitude: row.longitude === null || row.longitude === undefined ? undefined : numberValue(row.longitude),
          products: []
        };
        current.products.push(`${stringValue(row.product_sku)} x ${numberValue(row.quantity)}`);
        grouped.set(orderId, current);
      }
      const linkedOrderIds = Array.from(grouped.keys());
      const ledgers = linkedOrderIds.length > 0
        ? await query<Record<string, unknown>>(
          `SELECT linked_order_id, pending_amount
           FROM ledger_entries
           WHERE side = 'Sales' AND linked_order_id = ANY($1::text[])`,
          [linkedOrderIds],
          client
        )
        : { rows: [] as Record<string, unknown>[] };
      const pendingByOrderId = new Map(ledgers.rows.map((row) => [stringValue(row.linked_order_id), numberValue(row.pending_amount)]));
      const routeStops: DeliveryTask["routeStops"] = linkedOrderIds.map((orderId) => {
        const item = grouped.get(orderId)!;
        const pendingAmount = pendingByOrderId.get(orderId) || 0;
        // The delivery person is also the collection agent. Every unpaid retail
        // stop enters collection after proof of delivery; the retailer's
        // privilege flags decide whether Later / Partial / Cheque are offered.
        const paymentRequired = pendingAmount > 0;
        return {
          orderId,
          supplierId: item.shopId,
          supplierName: item.shopName,
          productSummary: item.products.join(", "),
          warehouseId: item.warehouseId,
          warehouseName: item.warehouseId,
          amountToPay: paymentRequired ? pendingAmount : 0,
          paymentRequired,
          paymentMode: item.paymentMode,
          cashTiming: item.cashTiming,
          latitude: item.latitude,
          longitude: item.longitude,
          locationLabel: item.locationLabel,
          reached: false,
          checked: false,
          paid: pendingAmount <= 0,
          picked: false,
          delivered: false,
          collectionStatus: pendingAmount <= 0 ? "Collected" : "Pending"
        };
      });
      await query(
        `INSERT INTO delivery_tasks (
          id, side, linked_order_id, linked_order_ids_json, consignment_id, mode, source_location, destination_location, assigned_to,
          transport_type, vehicle_number, freight_amount, pickup_at, drop_at, route_hint, route_json, payment_action, cash_collection_required, cash_handover_marked,
          weight_proof_name, cash_proof_name, last_action_at, status, created_at
        ) VALUES ($1, 'Sales', $2, $3::jsonb, $4, 'Delivery', $5, $6, $7, 'Internal', NULL, 0, NULL, NULL, $8, $9::jsonb, $10, $11, false, NULL, NULL, NULL, 'Planned', $12)`,
        [
          makeId("DL"),
          linkedOrderIds[0] || "",
          JSON.stringify(linkedOrderIds),
          id,
          payload.warehouseId,
          routeStops.map((stop) => stop.supplierName).join(", "),
          assignedTo,
          routeStops.map((stop) => stop.locationLabel || stop.supplierName).join(" -> "),
          JSON.stringify(routeStops),
          routeStops.some((stop) => stop.paymentRequired) ? "Collect Payment" : "None",
          routeStops.some((stop) => stop.paymentRequired && stop.paymentMode === "Cash"),
          createdAt
        ],
        client
      );
      if (assignedTo) {
        await query(
          `UPDATE delivery_consignments
           SET assigned_to = $1, status = 'Pending Pickup'
           WHERE id = $2`,
          [assignedTo, id],
          client
        );
        await query(
          `UPDATE delivery_dockets
           SET status = 'Pending Pickup'
           WHERE id = ANY($1::text[])`,
          [docketIds],
          client
        );
      }
      // Bundled orders leave the editable packing list even before an agent is
      // chosen. Outbound inventory is still posted only at handover.
      await query(
        `UPDATE sales_orders
         SET status = 'Pending Pickup'
         WHERE id = ANY($1::text[]) OR cart_id = ANY($2::text[])`,
        [salesOrderIds, linkedOrderIds],
        client
      );
    }
  });
  return getSnapshot();
}

export async function createNote(payload: {
  entityType: NoteRecord["entityType"];
  entityId: string;
  note: string;
  visibility: NoteRecord["visibility"];
  operationDate?: string;
}, currentUser: CurrentUser) {
  await ready;
  if(payload.entityType==="Sales Order"&&payload.note.trim().startsWith("Collection assignment:")){await withTransaction(client=>assignCollection(client,currentUser,payload.entityId.trim(),payload.note.replace(/^Collection assignment:\s*/,"")));return getSnapshot(currentUser);}
  const createdAt = operationalDate(payload.operationDate);
  await query(
    `INSERT INTO note_records (id, entity_type, entity_id, note, created_by, visibility, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [makeId("NOTE"), payload.entityType, payload.entityId.trim(), payload.note.trim(), currentUser.fullName, payload.visibility, createdAt]
  );
  return getSnapshot();
}

export type VoiceTrainingExample = {
  id: string;
  title: string;
  commandText: string;
  recognizedText: string;
  trainingModule: string;
  actionType: string;
  actionGuide: string;
  language: string;
  audioFileName?: string;
  audioMimeType?: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

function mapVoiceTrainingExample(row: Record<string, unknown>): VoiceTrainingExample {
  return {
    id: stringValue(row.id),
    title: stringValue(row.title),
    commandText: stringValue(row.command_text),
    recognizedText: stringValue(row.recognized_text),
    trainingModule: stringValue(row.training_module),
    actionType: stringValue(row.action_type),
    actionGuide: stringValue(row.action_guide),
    language: stringValue(row.language),
    audioFileName: row.audio_file_name ? stringValue(row.audio_file_name) : undefined,
    audioMimeType: row.audio_mime_type ? stringValue(row.audio_mime_type) : undefined,
    active: Boolean(row.active),
    createdBy: stringValue(row.created_by),
    createdAt: isoValue(row.created_at),
    updatedAt: isoValue(row.updated_at)
  };
}

export async function getVoiceTrainingExamples() {
  await ready;
  const result = await query<Record<string, unknown>>(
    `SELECT id, title, command_text, recognized_text, training_module, action_type, action_guide, language,
            audio_file_name, audio_mime_type, active, created_by, created_at, updated_at
     FROM voice_training_examples ORDER BY created_at DESC, id DESC`
  );
  return result.rows.map(mapVoiceTrainingExample);
}

export async function createVoiceTrainingExample(payload: {
  title: string;
  commandText: string;
  recognizedText: string;
  trainingModule: string;
  actionType: string;
  actionGuide: string;
  language: string;
  audioFileName?: string;
  audioMimeType?: string;
  audioData?: Buffer;
}, currentUser: CurrentUser) {
  await ready;
  const id = makeId("VOICE");
  await query(
    `INSERT INTO voice_training_examples
       (id, title, command_text, recognized_text, training_module, action_type, action_guide, language, audio_file_name, audio_mime_type, audio_data, active, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE, $12)`,
    [id, payload.title.trim(), payload.commandText.trim(), payload.recognizedText.trim(), payload.trainingModule.trim(), payload.actionType.trim(), payload.actionGuide.trim(), payload.language.trim(), payload.audioFileName || null, payload.audioMimeType || null, payload.audioData || null, currentUser.fullName]
  );
  return getVoiceTrainingExamples();
}

export async function updateVoiceTrainingExample(id: string, payload: {
  title: string;
  commandText: string;
  recognizedText: string;
  trainingModule: string;
  actionType: string;
  actionGuide: string;
  language: string;
  active: boolean;
}) {
  await ready;
  const result = await query(
    `UPDATE voice_training_examples
     SET title = $1, command_text = $2, recognized_text = $3, training_module = $4, action_type = $5,
         action_guide = $6, language = $7, active = $8, updated_at = NOW()
     WHERE id = $9`,
    [payload.title.trim(), payload.commandText.trim(), payload.recognizedText.trim(), payload.trainingModule.trim(), payload.actionType.trim(), payload.actionGuide.trim(), payload.language.trim(), payload.active, id]
  );
  if (result.rowCount === 0) throw new Error("Voice training example not found.");
  return getVoiceTrainingExamples();
}

export async function deleteVoiceTrainingExample(id: string) {
  await ready;
  const deleted = await one<Record<string, unknown>>(
    "DELETE FROM voice_training_examples WHERE id = $1 RETURNING *",
    [id]
  );
  if (!deleted) throw new Error("Voice training example not found.");
  return mapVoiceTrainingExample(deleted);
}

export async function getVoiceTrainingAudio(id: string) {
  await ready;
  return one<{ audio_data: Buffer | null; audio_mime_type: string | null; audio_file_name: string | null }>(
    "SELECT audio_data, audio_mime_type, audio_file_name FROM voice_training_examples WHERE id = $1",
    [id]
  );
}

export async function updateCounterparty(counterpartyId: string, actor:CurrentUser, payload: {
  name: string;
  gstNumber: string;
  bankName: string;
  bankAccountNumber: string;
  ifscCode: string;
  mobileNumber: string;
  address: string;
  city: string;
  deliveryAddress?: string;
  deliveryCity?: string;
  contactPerson: string;
  allowLaterCollection?: boolean;
  allowPartialCollection?: boolean;
  allowChequeCollection?: boolean;
  collectionTolerance?: number;
}) {
  await ready;
  const existing = await one<Record<string, unknown>>("SELECT * FROM counterparties WHERE id = $1", [counterpartyId]);
  if (!existing || existing.channel_scope === "WhatsApp") throw new Error("Party not found.");
  if(!canEditCounterparty(actor.roles,existing.type as CounterpartyType)) throw new Error("Your role cannot edit this party type.");
  const name = payload.name.trim();
  const gstNumber = payload.gstNumber.trim();
  const bankName = payload.bankName.trim();
  const bankAccountNumber = payload.bankAccountNumber.trim();
  const ifscCode = payload.ifscCode.trim().toUpperCase();
  validateCounterpartyIdentity(name, gstNumber, bankName, bankAccountNumber, ifscCode);
  await ensureCounterpartyUnique(stringValue(existing.type) as CounterpartyType, name, gstNumber, bankAccountNumber, counterpartyId);
    await query(
      `UPDATE counterparties
       SET name = $1, gst_number = $2, bank_name = $3, bank_account_number = $4, ifsc_code = $5, mobile_number = $6, address = $7, city = $8, delivery_address = COALESCE($9,delivery_address), delivery_city = COALESCE($10,delivery_city), contact_person = $11,
           allow_later_collection = COALESCE($12,allow_later_collection), allow_partial_collection = COALESCE($13,allow_partial_collection), allow_cheque_collection = COALESCE($14,allow_cheque_collection), collection_tolerance = COALESCE($15,collection_tolerance)
       WHERE id = $16`,
      [name, gstNumber, bankName, bankAccountNumber, ifscCode, payload.mobileNumber.trim(), payload.address.trim(), payload.city.trim(), payload.deliveryAddress?.trim() ?? null, payload.deliveryCity?.trim() ?? null, payload.contactPerson.trim(), payload.allowLaterCollection ?? null, payload.allowPartialCollection ?? null, payload.allowChequeCollection ?? null, payload.collectionTolerance === undefined ? null : Math.max(0, Number(payload.collectionTolerance)), counterpartyId]
    );
  return getSnapshot();
}

export async function updatePurchaseOrder(orderId: string, payload: {
  paymentMode: PaymentMode;
  cashTiming?: PurchaseOrder["cashTiming"];
  deliveryMode: PurchaseOrder["deliveryMode"];
  note: string;
  status: PurchaseOrder["status"];
  lines: Array<{
    id?: string;
    productSku: string;
    warehouseId?: string;
    quantityOrdered: number;
    rate: number;
    taxableAmount?: number;
    gstRate?: PurchaseOrder["gstRate"];
    gstAmount?: number;
    taxMode?: PurchaseOrder["taxMode"];
  }>;
}, currentUser: CurrentUser) {
  await ready;
  const editable = await assertPurchaseCartEditable(orderId, currentUser);
  const lineMap = new Map(editable.lines.map((line) => [stringValue(line.id), line]));
  if (payload.lines.length === 0) throw new Error("At least one cart product is required.");
  await withTransaction(async (client) => {
    const firstLine = editable.lines[0];
    const supplierId = stringValue(firstLine.supplier_id);
    const publicOrderId = editable.publicOrderId;
    const incomingIds = new Set(payload.lines.map((line) => line.id).filter(Boolean));

    for (const existing of editable.lines) {
      const existingId = stringValue(existing.id);
      if (incomingIds.has(existingId)) continue;
      if (numberValue(existing.quantity_received) > 0 && !currentUserHasRole(currentUser, "Admin")) {
        throw new Error("Purchase cart cannot be edited after receiving starts. Only admin can edit it now.");
      }
      await query("DELETE FROM purchase_orders WHERE id = $1", [existingId], client);
    }

    for (const line of payload.lines) {
      if (line.quantityOrdered <= 0) throw new Error("Quantity must be greater than zero.");
      if (line.rate <= 0) throw new Error("Rate must be greater than zero.");
      const existing = line.id ? lineMap.get(line.id) : undefined;
      const productSku = existing ? stringValue(existing.product_sku) : line.productSku.trim();
      if (!productSku) throw new Error("Product is required.");
      if (existing && numberValue(existing.quantity_received) > 0 && !currentUserHasRole(currentUser, "Admin")) {
        throw new Error("Purchase cart cannot be edited after receiving starts. Only admin can edit it now.");
      }
      const product = await one<Record<string, unknown>>("SELECT default_weight_kg FROM products WHERE sku = $1", [productSku], client);
      if (!product) throw new Error("Product not found.");
      const amounts = calculateTaxAmounts(
        line.quantityOrdered,
        line.rate,
        line.gstRate ?? 0,
        line.taxMode || "Exclusive"
      );
      const { taxableAmount, gstRate, gstAmount, taxMode, totalAmount } = amounts;
      const expectedWeightKg = line.quantityOrdered * numberValue(product.default_weight_kg);
      if (existing) {
        await query(
          `UPDATE purchase_orders
           SET quantity_ordered = $1,
               rate = $2,
               taxable_amount = $3,
               gst_rate = $4,
               gst_amount = $5,
               tax_mode = $6,
               total_amount = $7,
               expected_weight_kg = $8,
               payment_mode = $9,
               cash_timing = $10,
               delivery_mode = $11,
               note = $12,
               status = $13
           WHERE id = $14`,
          [
            line.quantityOrdered,
            line.rate,
            taxableAmount,
            gstRate,
            gstAmount,
            taxMode,
            totalAmount,
            expectedWeightKg,
            payload.paymentMode,
            payload.cashTiming || null,
            payload.deliveryMode,
            payload.note.trim(),
            payload.status,
            stringValue(existing.id)
          ],
          client
        );
      } else {
        const newId = makeId("POL");
        await query(
          `INSERT INTO purchase_orders (
            id, cart_id, supplier_id, product_sku, purchaser_id, warehouse_id, quantity_ordered, quantity_received, rate, taxable_amount, gst_rate, gst_amount, tax_mode, total_amount,
            expected_weight_kg, delivery_mode, payment_mode, cash_timing, note, status, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
          [
            newId,
            publicOrderId,
            supplierId,
            productSku,
            currentUser.id,
            line.warehouseId?.trim() || stringValue(firstLine.warehouse_id),
            line.quantityOrdered,
            line.rate,
            taxableAmount,
            gstRate,
            gstAmount,
            taxMode,
            totalAmount,
            expectedWeightKg,
            payload.deliveryMode,
            payload.paymentMode,
            payload.cashTiming || null,
            payload.note.trim(),
            payload.status,
            new Date().toISOString()
          ],
          client
        );
      }
    }
    await recalculateLedger("Purchase", publicOrderId, client);
    if (payload.status === "Cancelled") {
      await removePurchaseOrderFromOperationalFlow(publicOrderId, client);
    }
  });
  return getSnapshot();
}

async function assertSalesOrderEditable(orderId: string, currentUser: CurrentUser, client?: DbClient, warehouseQuantityAmend = false) {
  const linesResult = await query<Record<string, unknown>>(
    `SELECT *
     FROM sales_orders
     WHERE cart_id = $1 OR id = $1
     ORDER BY created_at ASC, id ASC`,
    [orderId],
    client
  );
  if (linesResult.rows.length === 0) throw new Error("Sales order not found.");
  const publicOrderId = stringValue(linesResult.rows[0].cart_id) || stringValue(linesResult.rows[0].id);
  const isAdmin = currentUserHasRole(currentUser, "Admin");
  if(client)await lockSalesStock(client);
  if(isSalesTeamManager(currentUser)){const team=(await query<{id:string}>("SELECT id FROM users WHERE username=ANY($1)",[["s1","s2","s3","s4","amar","ashish","gaurav","sachin","sm"]],client)).rows;if(linesResult.rows.some(row=>!team.some(member=>Number(member.id)===numberValue(row.salesman_id))))throw Error("SM may govern only the managed sales team.");}
  if (!isAdmin) {
    const ownsOrder = linesResult.rows.some((row) => currentUser.id === numberValue(row.salesman_id));
    const warehouseAmendAllowed = warehouseQuantityAmend && currentUserHasRole(currentUser, "Warehouse Manager") && linesResult.rows.every((row) => stringValue(row.status) === "Booked" && (!currentUser.warehouseIds?.length || currentUser.warehouseIds.includes(stringValue(row.warehouse_id))));
    if (warehouseQuantityAmend && !warehouseAmendAllowed) throw new Error("Warehouse quantity amendment is allowed only for unpacked orders in your assigned warehouse.");
    if (!ownsOrder && !warehouseAmendAllowed && !isSalesTeamManager(currentUser)) {
      throw new Error("Only the salesman or admin can edit this sales order.");
    }
    if (linesResult.rows.some((row) => {
      const status = stringValue(row.status);
      return status === "Delivered" || status === "Closed" || status === "Cancelled";
    })) {
      throw new Error("Sales order is closed. Only admin can edit it now.");
    }
  }
  const salesTasks = await query<Record<string, unknown>>(
    `SELECT id
     FROM delivery_tasks
     WHERE side = 'Sales'
       AND (linked_order_id = $1 OR linked_order_ids_json::text LIKE $2)`,
    [publicOrderId, `%${publicOrderId}%`],
    client
  );
  if (!isAdmin && salesTasks.rows.length > 0) {
    throw new Error("Delivery is assigned. Only admin can edit this sales order now.");
  }
  return {
    publicOrderId,
    lines: linesResult.rows
  };
}

export async function updateSalesOrder(orderId: string, payload: {
  rate: number;
  paymentMode: PaymentMode;
  cashTiming?: SalesOrder["cashTiming"];
  deliveryMode: SalesOrder["deliveryMode"];
  note: string;
  status: SalesOrder["status"];
  containerWeightKg?: number;
  weighingProofName?: string;
}, currentUser?:CurrentUser) {
  await ready;
  const order = await one<Record<string, unknown>>("SELECT * FROM sales_orders WHERE id = $1", [orderId]);
  if (!order) throw new Error("Sales order not found.");
  const settings = await mapSettings();
  const quantity = numberValue(order.quantity);
  const amounts = calculateSalesAmounts({
    quantity,
    rate: payload.rate,
    cdTodRate: numberValue(order.cd_tod_rate) || payload.rate,
    cdAmount: numberValue(order.cd_amount),
    todAmount: numberValue(order.tod_amount),
    gstRate: numberValue(order.gst_rate) as SalesOrder["gstRate"],
    taxMode: stringValue(order.tax_mode) as SalesOrder["taxMode"]
  });
  const { taxableAmount, gstAmount, totalAmount } = amounts;
  const deliveryCharge = payload.deliveryMode === "Delivery"
    ? ((order.cart_id ? numberValue(order.delivery_charge) : settings.deliveryCharge.amount))
    : 0;
  await withTransaction(async (client) => {
    await lockSalesStock(client);
    if(currentUser&&isStockControlledSalesAccount(currentUser)){await assertSalesOrderEditable(orderId,currentUser,client);}
    if(currentUser)await client.query("SELECT set_config('app.actor', $1, true)",[currentUser.username]);
    await assertNoPackingHold(client,[orderId]);
    if(currentUser&&[currentUser.role,...currentUser.roles||[]].some(r=>['Admin','Warehouse Manager'].includes(r))&&['Ready for Dispatch','Self Pickup','Delivered'].includes(payload.status))await assertWarehousePickingReady(client,orderId,currentUser as AppUser);
    const currentStatus = stringValue(order.status) as SalesOrder["status"];
    const shouldPostOutboundInventory =
      payload.deliveryMode !== "Delivery" &&
      payload.status === "Delivered" &&
      currentStatus !== "Delivered" &&
      currentStatus !== "Closed";
    if (shouldPostOutboundInventory && !await one("SELECT 1 FROM legacy_stock_history_orders WHERE order_id=$1",[orderId],client)) {
      await consumeInventory(stringValue(order.warehouse_id), stringValue(order.product_sku), quantity, client);
    }
    await query(
      `UPDATE sales_orders
       SET rate = $1, taxable_amount = $2, gst_amount = $3, total_amount = $4, payment_mode = $5, cash_timing = $6, delivery_mode = $7, delivery_charge = $8, note = $9, status = $10
       WHERE id = $11`,
      [payload.rate, taxableAmount, gstAmount, totalAmount, payload.paymentMode, payload.cashTiming || null, payload.deliveryMode, deliveryCharge, payload.note.trim(), payload.status, orderId],
      client
    );
    if (payload.status === "Cancelled") {
      await removeSalesOrderFromOperationalFlow(stringValue(order.cart_id) || orderId, [orderId], client);
    }
    if (payload.containerWeightKg !== undefined || payload.weighingProofName) {
      await query(
        `UPDATE delivery_dockets
         SET container_weight_kg = COALESCE($1, container_weight_kg),
             weighing_proof_name = COALESCE($2, weighing_proof_name)
         WHERE sales_order_id = $3`,
        [payload.containerWeightKg ?? null, payload.weighingProofName?.trim() || null, orderId],
        client
      );
    }
    await recalculateLedger("Sales", stringValue(order.cart_id) || orderId, client);
  });
  return getSnapshot();
}

export async function updateSalesOrderGroup(orderId: string, payload: {
  allowProbationarySale?: boolean;
  beforePacking?: Array<{ id: string; quantity: number }>;
  paymentMode: PaymentMode;
  cashTiming?: SalesOrder["cashTiming"];
  deliveryMode: SalesOrder["deliveryMode"];
  note: string;
  status: SalesOrder["status"];
  lines: Array<{
    id?: string;
    productSku: string;
    warehouseId?: string;
    quantity: number;
    rate: number;
    cdTodRate?: number;
    cdAmount?: number;
    todAmount?: number;
    taxableAmount?: number;
    gstRate?: SalesOrder["gstRate"];
    gstAmount?: number;
    taxMode?: SalesOrder["taxMode"];
  }>;
}, currentUser: CurrentUser, warehouseQuantityAmend = false) {
  await ready;
  if (warehouseQuantityAmend && !payload.beforePacking) throw new Error("Warehouse quantity amendments require a prepacking check.");
  const editable = await assertSalesOrderEditable(orderId, currentUser, undefined, warehouseQuantityAmend);
  if (payload.lines.length === 0) throw new Error("At least one cart product is required.");
  const lineMap = new Map(editable.lines.map((line) => [stringValue(line.id), line]));
  const firstLine = editable.lines[0];
  const settings = await mapSettings();

  await withTransaction(async (client) => {
    await lockSalesStock(client);
    const fresh=await assertSalesOrderEditable(orderId,currentUser,client,warehouseQuantityAmend);
    if(JSON.stringify(fresh.lines)!==JSON.stringify(editable.lines))throw Error("SO changed. Reload before amending.");
    if (payload.beforePacking) {
      await assertNoPackingHold(client,[orderId]);
      const current = await query<Record<string, unknown>>("SELECT id, quantity, status FROM sales_orders WHERE cart_id = $1 OR id = $1 FOR UPDATE", [orderId], client);
      const docket = await one<Record<string, unknown>>("SELECT id FROM delivery_dockets WHERE sales_order_id = ANY($1::text[]) LIMIT 1", [current.rows.map((line) => stringValue(line.id))], client);
      if (!current.rows.length || docket || current.rows.some((line) => stringValue(line.status) !== "Booked")) throw new Error("Amend is available only before Packed.");
      if (current.rows.length !== payload.beforePacking.length || current.rows.some((line) => !payload.beforePacking!.some((original) => original.id === stringValue(line.id) && original.quantity === numberValue(line.quantity)))) throw new Error("SO changed. Select the order again before amending.");
    }
    if (!payload.beforePacking) await assertNoPackingHold(client,[orderId]);
    await client.query("SELECT set_config('app.actor', $1, true)", [currentUser.username]);
    const incomingIds = new Set(payload.lines.map((line) => line.id).filter(Boolean));
    const currentQtyByKey = new Map<string, number>();
    const nextQtyByKey = new Map<string, number>();
    const addQty = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) || 0) + value);
    const inventoryKey = (warehouseId: string, productSku: string) => `${warehouseId}::${productSku}`;

    for (const existing of editable.lines) {
      const warehouseId = stringValue(existing.warehouse_id);
      const productSku = stringValue(existing.product_sku);
      addQty(currentQtyByKey, inventoryKey(warehouseId, productSku), numberValue(existing.quantity));
    }

    for (const line of payload.lines) {
      if (line.quantity <= 0) throw new Error("Quantity must be greater than zero.");
      if (line.rate <= 0) throw new Error("Rate must be greater than zero.");
      const existing = line.id ? lineMap.get(line.id) : undefined;
      const warehouseId = (existing ? stringValue(existing.warehouse_id) : line.warehouseId?.trim()) || stringValue(firstLine.warehouse_id);
      const productSku = (existing ? stringValue(existing.product_sku) : line.productSku.trim());
      if (!productSku) throw new Error("Product is required.");
      addQty(nextQtyByKey, inventoryKey(warehouseId, productSku), line.quantity);
    }

    const shortageByKey = new Map<string, { available: number; remaining: number }>();
    for (const key of nextQtyByKey.keys()) {
      const [warehouseId, productSku] = key.split("::");
      const nextQty = nextQtyByKey.get(key) || 0;
      const currentQty = currentQtyByKey.get(key) || 0;
      const additionalQtyRequired = Math.max(nextQty - currentQty, 0);
      if (additionalQtyRequired <= 0 || payload.status === "Cancelled") continue;
      const available = await one<Record<string, unknown>>(
        `SELECT COALESCE(SUM(quantity_available), 0) AS qty
         FROM inventory_lots
         WHERE warehouse_id = $1 AND product_sku = $2`,
        [warehouseId, productSku],
        client
      );
      const availableQuantity = await salesAvailable(client,warehouseId,productSku);
      if (availableQuantity < additionalQtyRequired) {
        if (strictStockMode() || !payload.allowProbationarySale || warehouseQuantityAmend || (isStockControlledSalesAccount(currentUser)&&!isSalesTeamManager(currentUser))) {
          throw new Error(`Requested additional quantity ${additionalQtyRequired} exceeds available stock ${availableQuantity} for ${productSku} at ${warehouseId}. Confirm probationary sale to continue.`);
        }
        shortageByKey.set(key, { available: availableQuantity, remaining: additionalQtyRequired - availableQuantity });
      }
    }

    for (const existing of editable.lines) {
      const existingId = stringValue(existing.id);
      if (incomingIds.has(existingId)) continue;
      await query("DELETE FROM sales_orders WHERE id = $1", [existingId], client);
    }

    for (const [index, line] of payload.lines.entries()) {
      const existing = line.id ? lineMap.get(line.id) : undefined;
      const warehouseId = (existing ? stringValue(existing.warehouse_id) : line.warehouseId?.trim()) || stringValue(firstLine.warehouse_id);
      const productSku = existing ? stringValue(existing.product_sku) : line.productSku.trim();
      const amounts = calculateSalesAmounts({
        quantity: line.quantity,
        rate: line.rate,
        cdTodRate: line.cdTodRate ?? (existing && numberValue(existing.cd_tod_rate) > 0 ? numberValue(existing.cd_tod_rate) : line.rate),
        cdAmount: line.cdAmount ?? (existing ? numberValue(existing.cd_amount) : undefined),
        todAmount: line.todAmount ?? (existing ? numberValue(existing.tod_amount) : undefined),
        gstRate: line.gstRate ?? 0,
        taxMode: line.taxMode || "Exclusive"
      });
      const { taxableAmount, gstRate, gstAmount, taxMode, cdTodRate, cdAmount, todAmount, totalAmount } = amounts;
      const deliveryCharge = payload.deliveryMode === "Delivery" ? (index === 0 ? settings.deliveryCharge.amount : 0) : 0;

      const salesLineId = existing ? stringValue(existing.id) : makeId("SO");
      if (existing) {
        await query(
          `UPDATE sales_orders
           SET quantity = $1,
               rate = $2,
               cd_tod_rate = $3,
               cd_amount = $4,
               tod_amount = $5,
               taxable_amount = $6,
               gst_rate = $7,
               gst_amount = $8,
               tax_mode = $9,
               total_amount = $10,
               payment_mode = $11,
               cash_timing = $12,
               delivery_mode = $13,
               delivery_charge = $14,
               note = $15,
               status = $16
           WHERE id = $17`,
          [
            line.quantity,
            line.rate,
            cdTodRate,
            cdAmount,
            todAmount,
            taxableAmount,
            gstRate,
            gstAmount,
            taxMode,
            totalAmount,
            payload.paymentMode,
            payload.cashTiming || null,
            payload.deliveryMode,
            deliveryCharge,
            payload.note.trim(),
            payload.status,
            stringValue(existing.id)
          ],
          client
        );
      } else {
        await query(
          `INSERT INTO sales_orders (
            id, cart_id, shop_id, billing_type, product_sku, salesman_id, warehouse_id, quantity, rate, cd_tod_rate, cd_amount, tod_amount, taxable_amount, gst_rate, gst_amount, tax_mode, total_amount, payment_mode, cash_timing,
            delivery_mode, delivery_charge, note, status, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)`,
          [
            salesLineId,
            editable.publicOrderId,
            stringValue(firstLine.shop_id),
            stringValue(firstLine.billing_type) === "B2B" ? "B2B" : "B2C",
            productSku,
            currentUser.id,
            warehouseId,
            line.quantity,
            line.rate,
            cdTodRate,
            cdAmount,
            todAmount,
            taxableAmount,
            gstRate,
            gstAmount,
            taxMode,
            totalAmount,
            payload.paymentMode,
            payload.cashTiming || null,
            payload.deliveryMode,
            deliveryCharge,
            payload.note.trim(),
            payload.status,
            new Date().toISOString()
          ],
          client
        );
      }
      const shortage = shortageByKey.get(inventoryKey(warehouseId, productSku));
      const probationaryQuantity = Math.min(line.quantity, shortage?.remaining || 0);
      if (shortage && probationaryQuantity > 0) {
        shortage.remaining -= probationaryQuantity;
        const ratio = probationaryQuantity / line.quantity;
        const note = `Probationary shortage recorded on order update: excess ${probationaryQuantity} kept for accounts review.`;
        await query(
          `INSERT INTO probationary_sales (
            id, sales_order_id, sales_cart_id, shop_id, salesman_id, warehouse_id, product_sku,
            available_quantity_at_sale, sold_quantity, probationary_quantity, original_probationary_quantity, pending_probationary_quantity,
            rate, taxable_amount, gst_rate, gst_amount, tax_mode, total_amount, note, status, created_at, cleared_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$10,$11,$12,$13,$14,$15,$16,$17,'Pending',$18,NULL)`,
          [makeId("PRB"), salesLineId, editable.publicOrderId, stringValue(firstLine.shop_id), currentUser.id,
            warehouseId, productSku, shortage.available, line.quantity, probationaryQuantity, line.rate,
            taxableAmount * ratio, gstRate, gstAmount * ratio, taxMode, totalAmount * ratio, note, new Date().toISOString()], client
        );
        await query(
          `INSERT INTO note_records (id, entity_type, entity_id, note, created_by, visibility, created_at)
           VALUES ($1,'Sales Order',$2,$3,$4,'Operational',$5)`,
          [makeId("NOTE"), editable.publicOrderId, note, currentUser.fullName, new Date().toISOString()], client
        );
      }
    }
    if (payload.status === "Cancelled") {
      await removeSalesOrderFromOperationalFlow(
        editable.publicOrderId,
        editable.lines.map((line) => stringValue(line.id)).filter(Boolean),
        client
      );
    }
    await recalculateLedger("Sales", editable.publicOrderId, client);
  });
  return getSnapshot();
}

export async function updatePayment(paymentId: string, payload: {
  amount: number;
  referenceNumber: string;
  voucherNumber?: string;
  utrNumber?: string;
  proofName?: string;
  verificationStatus: "Pending" | "Submitted" | "Verified" | "Rejected" | "Disputed" | "Resolved";
  verificationNote: string;
  operationDate?: string;
}, currentUser: CurrentUser) {
  await ready;
  await withTransaction(async client=>{
  const payment = await one<Record<string, unknown>>("SELECT * FROM payments WHERE id = $1", [paymentId],client);
  if (!payment) throw new Error("Payment not found.");
  const submittedAt = payload.operationDate ? operationalDate(payload.operationDate) : now();
  await query(
    `UPDATE payments
     SET amount = $1, reference_number = $2, voucher_number = $3, utr_number = $4, proof_name = $5, verification_status = $6,
         verification_note = $7, verified_by = $8, submitted_at = $9
     WHERE id = $10`,
    [
      payload.amount,
      payload.referenceNumber.trim(),
      payload.voucherNumber?.trim() || null,
      payload.utrNumber?.trim() || null,
      payload.proofName?.trim() || null,
      payload.verificationStatus,
      payload.verificationNote.trim(),
      payload.verificationStatus === "Verified" || payload.verificationStatus === "Resolved" ? currentUser.fullName : null,
      payload.verificationStatus === "Submitted" || payload.verificationStatus === "Disputed" ? submittedAt : null,
      paymentId
    ],client
  );
  if ((payment.payment_kind ? stringValue(payment.payment_kind) : "Order") === "Order") {
    await recalculateLedger(stringValue(payment.side) as "Purchase" | "Sales", stringValue(payment.linked_order_id),client);
  } else if ((payment.payment_kind ? stringValue(payment.payment_kind) : "Order") === "Advance") {
    await upsertLedger(
      stringValue(payment.side) as "Purchase" | "Sales",
      stringValue(payment.linked_order_id),
      payment.counterparty_name ? stringValue(payment.counterparty_name) : stringValue(payment.linked_order_id),
      0,
      payload.verificationStatus === "Rejected" ? 0 : payload.amount,
      client,
      isoValue(payment.created_at) || now()
    );
  }
  });
  return getSnapshot();
}

export async function updateReceiptCheck(grcNumber: string, payload: {
  note: string;
  flagged: boolean;
}) {
  await ready;
  const receipt = await one<Record<string, unknown>>("SELECT * FROM receipt_checks WHERE grc_number = $1", [grcNumber]);
  if (!receipt) throw new Error("Receipt check not found.");
  const notes = Array.isArray(receipt.notes_json) ? (receipt.notes_json as string[]) : [];
  await query(
    "UPDATE receipt_checks SET flagged = $1, notes_json = $2::jsonb WHERE grc_number = $3",
    [payload.flagged, JSON.stringify([...notes, payload.note.trim()].filter(Boolean)), grcNumber]
  );
  return getSnapshot();
}

export async function updateDeliveryTask(taskId: string, payload: {
  expectedStatus?: DeliveryTask["status"];
  linkedOrderIds?: string[];
  consignmentId?: string;
  assignedTo: string;
  transportType?: DeliveryTask["transportType"];
  vehicleNumber?: string;
  freightAmount?: number;
  routeStops?: DeliveryTask["routeStops"];
  pickupAt?: string;
  dropAt?: string;
  routeHint?: string;
  paymentAction?: DeliveryTask["paymentAction"];
  status: DeliveryTask["status"];
  cashCollectionRequired: boolean;
  cashHandoverMarked?: boolean;
  weightProofName?: string;
  cashProofName?: string;
  lastActionAt?: string;
}) {
  await ready;
  await withTransaction(async (client) => {
    const task = await one<Record<string, unknown>>("SELECT * FROM delivery_tasks WHERE id = $1 FOR UPDATE", [taskId], client);
    if (!task) throw new Error("Delivery task not found.");
    await assertDeliveryExceptionUpdate(client,task,payload);
    if (payload.expectedStatus && task.status !== payload.expectedStatus) throw new Error("DCO status changed. Open a fresh DCO list before handover.");
    if (payload.expectedStatus === "Planned" && payload.status === "Handed Over") {
      const agent = await one<{ active: boolean; role: string; roles: string[]; mobileNumber: string }>('SELECT active,role,roles_json AS roles,mobile_number AS "mobileNumber" FROM users WHERE username=$1 AND active=TRUE AND (role=ANY($2::text[]) OR roles_json ?| $2::text[]) FOR SHARE', [payload.assignedTo, ["Delivery", "Out Delivery"]], client);
      if (!agent || !isDeliveryCollectionAgent(agent)) throw new Error("Select an active Delivery + Collection agent with a valid WhatsApp number.");
    }
    const assignedTo = await normalizeDeliveryAssignee(payload.assignedTo, client, stringValue(task.side) as DeliveryTask["side"]);
    const linkedOrderId = stringValue(task.linked_order_id);
    const storedOrderIds = Array.isArray(task.linked_order_ids_json) ? task.linked_order_ids_json as string[] : [];
    const linkedOrderIds = payload.linkedOrderIds ?? (storedOrderIds.length ? storedOrderIds : [linkedOrderId]);
    const routeStops = payload.routeStops ?? (Array.isArray(task.route_json) ? task.route_json : []);
    const transportType = payload.transportType || (task.transport_type ? stringValue(task.transport_type) : "Internal");
    const vehicleNumber = payload.vehicleNumber?.trim() || (task.vehicle_number ? stringValue(task.vehicle_number) : "");
    const freightAmount = payload.freightAmount !== undefined ? Math.max(payload.freightAmount || 0, 0) : numberValue(task.freight_amount);
    if (transportType === "External") {
      if (!vehicleNumber) throw new Error("Vehicle number is required for external delivery.");
      if (freightAmount <= 0) throw new Error("Freight amount is required for external delivery.");
    }
    await query(
      `UPDATE delivery_tasks
       SET linked_order_ids_json = $1::jsonb, consignment_id = $2, assigned_to = $3, transport_type = $4, vehicle_number = $5, freight_amount = $6,
           pickup_at = $7, drop_at = $8, route_hint = $9, route_json = $10::jsonb, payment_action = $11,
           status = $12, cash_collection_required = $13, cash_handover_marked = $14, weight_proof_name = $15, cash_proof_name = $16, last_action_at = $17
       WHERE id = $18`,
        [
          JSON.stringify(linkedOrderIds),
          payload.consignmentId === undefined ? task.consignment_id || null : payload.consignmentId.trim() || null,
          assignedTo,
          transportType,
          vehicleNumber || null,
          freightAmount,
          payload.pickupAt || null,
          payload.dropAt || null,
          payload.routeHint?.trim() || null,
          JSON.stringify(routeStops),
          payload.paymentAction || "None",
          payload.status,
          payload.cashCollectionRequired,
          payload.cashHandoverMarked || false,
          payload.weightProofName?.trim() || null,
          payload.cashProofName?.trim() || null,
          payload.lastActionAt || now(),
          taskId
        ],
      client
    );
    const side = stringValue(task.side) as DeliveryTask["side"];

    if (side === "Purchase") {
      const relatedPurchaseOrders = await query<Record<string, unknown>>(
        `SELECT id, cart_id, quantity_ordered, quantity_received, status
         FROM purchase_orders
         WHERE cart_id = ANY($1::text[]) OR id = ANY($1::text[])`,
        [linkedOrderIds],
        client
      );
      for (const order of relatedPurchaseOrders.rows) {
        const orderedQty = numberValue(order.quantity_ordered);
        const receivedQty = numberValue(order.quantity_received);
        const currentStatus = stringValue(order.status);
        const nextStatus =
          receivedQty >= orderedQty && orderedQty > 0
            ? (currentStatus === "Closed" ? "Closed" : "Received")
            : receivedQty > 0
              ? "Partially Received"
              : payload.status === "Delivered" || payload.status === "Handed Over"
                ? "Order Delivered - Warehouse Check"
                : payload.status === "Picked"
                  ? "In Pickup"
                  : "Pickup Assigned";
        await query(
          `UPDATE purchase_orders
           SET status = $1
           WHERE id = $2`,
          [nextStatus, stringValue(order.id)],
          client
        );
      }
    }
    if (side === "Sales") {
      const affectedSalesOrders = await query<Record<string, unknown>>(
        `SELECT id, warehouse_id, product_sku, quantity, status, delivery_mode,
           EXISTS(SELECT 1 FROM legacy_stock_history_orders h WHERE h.order_id=sales_orders.id) AS historical
         FROM sales_orders
         WHERE id = ANY($1::text[]) OR cart_id = ANY($1::text[])`,
        [linkedOrderIds],
        client
      );
      const affectedSalesOrderIds = affectedSalesOrders.rows.map((row) => stringValue(row.id)).filter(Boolean);
      const shouldPostOutboundInventory = payload.status === "Handed Over" || payload.status === "Delivered";
      if (shouldPostOutboundInventory) {
        for (const order of affectedSalesOrders.rows) {
          if (order.historical) continue;
          const currentStatus = stringValue(order.status) as SalesOrder["status"];
          if (currentStatus === "Out for Delivery" || currentStatus === "Delivered" || currentStatus === "Closed" || (currentStatus==='Cancelled' && numberValue(order.quantity)===0)) continue;
          if (stringValue(order.delivery_mode) !== "Delivery") continue;
          await consumeInventory(
            stringValue(order.warehouse_id),
            stringValue(order.product_sku),
            numberValue(order.quantity),
            client
          );
        }
      }
      const affectedConsignments = affectedSalesOrderIds.length > 0
        ? await query<Record<string, unknown>>(
          `SELECT DISTINCT consignment_id
           FROM delivery_dockets
           WHERE sales_order_id = ANY($1::text[]) AND consignment_id IS NOT NULL`,
          [affectedSalesOrderIds],
          client
        )
        : { rows: [] as Record<string, unknown>[] };
      const affectedConsignmentIds = affectedConsignments.rows.map((row) => stringValue(row.consignment_id)).filter(Boolean);
      const consignmentId = payload.consignmentId?.trim() || stringValue(task.consignment_id);
      if (consignmentId || affectedConsignmentIds.length > 0) {
        const consignmentStatus =
          payload.status === "Delivered"
            ? "Delivered"
            : payload.status === "Planned"
              ? "Pending Pickup"
              : "Out for Delivery";
        const docketStatus =
          payload.status === "Delivered"
            ? "Delivered"
            : payload.status === "Planned"
              ? "Pending Pickup"
              : "Out for Delivery";
        await query(
          `UPDATE delivery_consignments
           SET assigned_to = $1, status = $2
           WHERE id = ANY($3::text[])`,
          [assignedTo, consignmentStatus, affectedConsignmentIds.length > 0 ? affectedConsignmentIds : [consignmentId]],
          client
        );
        await query(
          `UPDATE delivery_dockets
           SET status = $1
           WHERE sales_order_id = ANY($2::text[])`,
          [docketStatus, affectedSalesOrderIds],
          client
        );
      }
      const salesStatus =
        payload.status === "Delivered"
          ? "Delivered"
          : payload.status === "Planned"
            ? "Pending Pickup"
            : "Out for Delivery";
      await query(
        `UPDATE sales_orders
         SET status = $1
         WHERE (id = ANY($2::text[]) OR cart_id = ANY($2::text[])) AND NOT (status='Cancelled' AND quantity=0)`,
        [salesStatus, linkedOrderIds],
        client
      );
      const financeShops=(await client.query('SELECT DISTINCT shop_id FROM sales_orders WHERE id=ANY($1::text[]) OR cart_id=ANY($1::text[]) ORDER BY shop_id',[linkedOrderIds])).rows;
      for(const shop of financeShops)await client.query("SELECT pg_advisory_xact_lock(hashtextextended('retailer-finance:'||$1,0))",[shop.shop_id]);
      for(const id of [...linkedOrderIds].sort())await reconcileRetailerFinance(client,id);
      const completedCashStops = (payload.routeStops || [])
        .filter((stop) => stop.paymentRequired && stop.paymentMode === "Cash" && stop.paid && stop.amountToPay > 0 && !stop.collectionMode);
      if (completedCashStops.length > 0) {
        for (const stop of completedCashStops) {
          await assertCollectionActor(client,stop.orderId,{id:0,username:assignedTo,fullName:assignedTo,role:'Delivery',roles:['Delivery']});
          const balance=await settlement(client,stop.orderId);
          const cashDue=Math.max(0,Number(balance?.pending??stop.amountToPay));
          if(cashDue<=.005)continue;
          const existingPayment = await one<Record<string, unknown>>(
            `SELECT *
             FROM payments
             WHERE side = 'Sales' AND linked_order_id = $1 AND mode = 'Cash'
               AND verification_status IN ('Pending', 'Submitted', 'Disputed', 'Rejected')
             ORDER BY created_at DESC
             LIMIT 1`,
            [stop.orderId],
            client
          );
          const submittedAt = payload.lastActionAt || now();
          if (existingPayment) {
            await query(
              `UPDATE payments
               SET amount = $1,
                   reference_number = $2,
                   proof_name = COALESCE($3, proof_name),
                   verification_status = 'Submitted',
                   verification_note = $4,
                   created_by = $5,
                   submitted_at = $6
               WHERE id = $7`,
              [
                cashDue,
                stop.paymentReference?.trim() || "",
                stop.paymentProofName?.trim() || null,
                `Cash collected by ${assignedTo} during delivery.`,
                assignedTo,
                submittedAt,
                stringValue(existingPayment.id)
              ],
              client
            );
          } else {
            await query(
              `INSERT INTO payments (
                id, side, linked_order_id, amount, mode, cash_timing, reference_number, voucher_number, utr_number,
                proof_name, verification_status, verification_note, created_by, verified_by, created_at, submitted_at
              ) VALUES ($1, 'Sales', $2, $3, 'Cash', $4, $5, NULL, NULL, $6, 'Submitted', $7, $8, NULL, $9, $9)`,
              [
                makeId("PAY"),
                stop.orderId,
                cashDue,
                stop.cashTiming || null,
                stop.paymentReference?.trim() || "",
                stop.paymentProofName?.trim() || null,
                `Cash collected by ${assignedTo} during delivery.`,
                assignedTo,
                submittedAt
              ],
              client
            );
          }
          await recalculateLedger("Sales", stop.orderId, client);
        }
      }
    }
    if (
      side === "Purchase" &&
      (payload.paymentAction || stringValue(task.payment_action) as DeliveryTask["paymentAction"]) === "Deliver Payment" &&
      (payload.status === "Delivered" || payload.status === "Handed Over") &&
      payload.cashHandoverMarked &&
      payload.cashProofName
    ) {
      for (const orderId of linkedOrderIds) {
        const payment = await one<Record<string, unknown>>(
          `SELECT * FROM payments
           WHERE side = 'Purchase' AND linked_order_id = $1 AND mode = 'Cash'
             AND verification_status IN ('Pending', 'Submitted', 'Disputed', 'Rejected')
           ORDER BY created_at DESC
           LIMIT 1`,
          [orderId],
          client
        );
        if (payment) {
          await query(
            `UPDATE payments
             SET verification_status = 'Verified',
                 verification_note = $1,
                 proof_name = COALESCE($2, proof_name),
                 verified_by = $3
             WHERE id = $4`,
              [
                `Cash delivered to supplier by ${assignedTo} and proof uploaded.`,
                payload.cashProofName.trim(),
                assignedTo,
                stringValue(payment.id)
              ],
            client
          );
          await recalculateLedger("Purchase", orderId, client);
        }
      }
    }
  });
  return getSnapshot();
}

export async function mergeDeliveryTasks(taskIds: string[]) {
  await ready;
  const normalizedTaskIds = Array.from(new Set(taskIds.map((item) => item.trim()).filter(Boolean)));
  if (normalizedTaskIds.length < 2) throw new Error("Select at least two delivery tasks to merge.");
  await withTransaction(async (client) => {
    const tasks = await query<Record<string, unknown>>(
      "SELECT * FROM delivery_tasks WHERE id = ANY($1::text[]) ORDER BY created_at ASC",
      [normalizedTaskIds],
      client
    );
    if (tasks.rows.length !== normalizedTaskIds.length) throw new Error("One or more delivery tasks were not found.");
    const parsedTasks = tasks.rows.map((row) => ({
      id: stringValue(row.id),
      side: stringValue(row.side) as DeliveryTask["side"],
      mode: stringValue(row.mode) as DeliveryTask["mode"],
      status: stringValue(row.status) as DeliveryTask["status"],
      assignedTo: stringValue(row.assigned_to),
      transportType: (row.transport_type ? stringValue(row.transport_type) : "Internal") as DeliveryTask["transportType"],
      vehicleNumber: row.vehicle_number ? stringValue(row.vehicle_number) : undefined,
      freightAmount: numberValue(row.freight_amount),
      linkedOrderIds: Array.isArray(row.linked_order_ids_json) ? (row.linked_order_ids_json as string[]) : [stringValue(row.linked_order_id)],
      consignmentId: row.consignment_id ? stringValue(row.consignment_id) : "",
      routeHint: row.route_hint ? stringValue(row.route_hint) : "",
      routeStops: Array.isArray(row.route_json) ? (row.route_json as DeliveryTask["routeStops"]) : [],
      pickupAt: row.pickup_at ? stringValue(row.pickup_at) : undefined,
      dropAt: row.drop_at ? stringValue(row.drop_at) : undefined,
      paymentAction: stringValue(row.payment_action) as DeliveryTask["paymentAction"],
      cashCollectionRequired: Boolean(row.cash_collection_required),
      cashHandoverMarked: Boolean(row.cash_handover_marked),
      weightProofName: row.weight_proof_name ? stringValue(row.weight_proof_name) : undefined,
      cashProofName: row.cash_proof_name ? stringValue(row.cash_proof_name) : undefined
    }));
    if (parsedTasks.some((task) => task.side !== "Sales" || task.mode !== "Delivery")) throw new Error("Only outbound delivery tasks can be merged.");
    if (parsedTasks.some((task) => task.status !== "Planned")) throw new Error("Only planned outbound delivery tasks can be merged.");
    const assignees = Array.from(new Set(parsedTasks.map((task) => task.assignedTo).filter(Boolean)));
    if (assignees.length > 1) throw new Error("Selected delivery tasks must have the same assigned delivery person.");
    const transportTypes = Array.from(new Set(parsedTasks.map((task) => task.transportType)));
    if (transportTypes.length > 1) throw new Error("Selected delivery tasks must have the same transport type.");
    const vehicleNumbers = Array.from(new Set(parsedTasks.map((task) => task.vehicleNumber || "").filter(Boolean)));
    if (vehicleNumbers.length > 1) throw new Error("Selected delivery tasks must have the same vehicle number.");
    const freightAmounts = Array.from(new Set(parsedTasks.map((task) => task.freightAmount || 0)));
    if (freightAmounts.length > 1) throw new Error("Selected delivery tasks must have the same freight amount.");

    const keeper = parsedTasks[0];
    const mergedLinkedOrderIds = Array.from(new Set(parsedTasks.flatMap((task) => task.linkedOrderIds)));
    const mergedRouteStops = Array.from(
      parsedTasks
        .flatMap((task) => task.routeStops)
        .reduce((map, stop) => map.set(stop.orderId, map.get(stop.orderId) || stop), new Map<string, DeliveryTask["routeStops"][number]>())
        .values()
    );
    const mergedRouteHint = Array.from(new Set(parsedTasks.map((task) => task.routeHint).filter(Boolean))).join(" | ");
    await query(
      `UPDATE delivery_tasks
       SET linked_order_id = $1,
           linked_order_ids_json = $2::jsonb,
           consignment_id = $3,
           assigned_to = $4,
           transport_type = $5,
           vehicle_number = $6,
           freight_amount = $7,
           pickup_at = $8,
           drop_at = $9,
           route_hint = $10,
           route_json = $11::jsonb,
           payment_action = $12,
           cash_collection_required = $13,
           cash_handover_marked = $14,
           weight_proof_name = $15,
           cash_proof_name = $16,
           last_action_at = $17
       WHERE id = $18`,
      [
        mergedLinkedOrderIds[0],
        JSON.stringify(mergedLinkedOrderIds),
        keeper.consignmentId || null,
        keeper.assignedTo,
        keeper.transportType,
        keeper.vehicleNumber || null,
        keeper.freightAmount || 0,
        parsedTasks.map((task) => task.pickupAt).find(Boolean) || null,
        parsedTasks.map((task) => task.dropAt).find(Boolean) || null,
        mergedRouteHint || null,
        JSON.stringify(mergedRouteStops),
        parsedTasks.some((task) => task.paymentAction === "Collect Payment") ? "Collect Payment" : parsedTasks.some((task) => task.paymentAction === "Deliver Payment") ? "Deliver Payment" : "None",
        parsedTasks.some((task) => task.cashCollectionRequired),
        parsedTasks.some((task) => task.cashHandoverMarked),
        keeper.weightProofName || null,
        keeper.cashProofName || null,
        now(),
        keeper.id
      ],
      client
    );
    const redundantTaskIds = parsedTasks.slice(1).map((task) => task.id);
    if (redundantTaskIds.length > 0) {
      await query("DELETE FROM delivery_tasks WHERE id = ANY($1::text[])", [redundantTaskIds], client);
    }
    const affectedSalesOrders = await query<Record<string, unknown>>(
      `SELECT id
       FROM sales_orders
       WHERE id = ANY($1::text[]) OR cart_id = ANY($1::text[])`,
      [mergedLinkedOrderIds],
      client
    );
    const affectedSalesOrderIds = affectedSalesOrders.rows.map((row) => stringValue(row.id)).filter(Boolean);
    if (affectedSalesOrderIds.length > 0) {
      const affectedConsignments = await query<Record<string, unknown>>(
        `SELECT DISTINCT consignment_id
         FROM delivery_dockets
         WHERE sales_order_id = ANY($1::text[]) AND consignment_id IS NOT NULL`,
        [affectedSalesOrderIds],
        client
      );
      const affectedConsignmentIds = affectedConsignments.rows.map((row) => stringValue(row.consignment_id)).filter(Boolean);
      if (affectedConsignmentIds.length > 0) {
        await query(
          `UPDATE delivery_consignments
           SET assigned_to = $1, status = 'Pending Pickup'
           WHERE id = ANY($2::text[])`,
          [keeper.assignedTo, affectedConsignmentIds],
          client
        );
      }
      await query(`UPDATE delivery_dockets SET status = 'Pending Pickup' WHERE sales_order_id = ANY($1::text[])`, [affectedSalesOrderIds], client);
      await query(`UPDATE sales_orders SET status = 'Pending Pickup' WHERE id = ANY($1::text[])`, [affectedSalesOrderIds], client);
    }
  });
  return getSnapshot();
}
