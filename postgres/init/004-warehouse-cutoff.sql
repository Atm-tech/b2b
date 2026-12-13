-- Activate only after reconciling a physical opening. Retain order, receipt
-- and accounting history, including the original balances of excluded lots.
CREATE TABLE IF NOT EXISTS warehouse_stock_cutoffs (
  warehouse_id text PRIMARY KEY,
  cutoff timestamptz NOT NULL,
  source_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS historical_stock_lots (
  lot_id text PRIMARY KEY,
  cutoff timestamptz NOT NULL,
  original_lot jsonb NOT NULL
);

CREATE OR REPLACE FUNCTION mark_historical_sale() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO legacy_stock_history_orders(order_id,warehouse_id,product_sku,source_hash)
  SELECT NEW.id,NEW.warehouse_id,NEW.product_sku,c.source_hash
  FROM warehouse_stock_cutoffs c
  WHERE c.warehouse_id=NEW.warehouse_id AND NEW.created_at<=c.cutoff
  ON CONFLICT(order_id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER stock_sale_cutoff AFTER INSERT OR UPDATE OF created_at,warehouse_id
ON sales_orders FOR EACH ROW EXECUTE FUNCTION mark_historical_sale();

CREATE OR REPLACE FUNCTION check_warehouse_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE boundary timestamptz;
BEGIN
  SELECT cutoff INTO boundary FROM warehouse_stock_cutoffs WHERE warehouse_id=NEW.warehouse_id;
  IF boundary IS NULL THEN RETURN NEW; END IF;
  IF NEW.created_at<=boundary OR NOT EXISTS (
    SELECT 1 FROM purchase_orders p JOIN receipt_checks r ON r.purchase_order_id=p.id
    WHERE p.id=NEW.source_order_id AND p.warehouse_id=NEW.warehouse_id
      AND r.grc_number=NEW.receipt_reference AND r.warehouse_id=NEW.warehouse_id
      AND p.created_at>boundary AND r.created_at>boundary
      AND r.received_quantity>0 AND (NOT r.flagged OR NEW.quantity_available=0)
  ) THEN
    RAISE EXCEPTION 'Stock requires a warehouse receipt and purchase order after the opening cutoff (%)', boundary;
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER stock_purchase_cutoff BEFORE INSERT ON inventory_lots
FOR EACH ROW WHEN (NEW.source_type='Purchase') EXECUTE FUNCTION check_warehouse_receipt();

CREATE OR REPLACE FUNCTION activate_stock_cutoff(site text, fingerprint text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE boundary timestamptz;
BEGIN
  LOCK TABLE sales_orders, purchase_orders, inventory_lots IN SHARE ROW EXCLUSIVE MODE;
  SELECT DISTINCT cutoff INTO STRICT boundary FROM legacy_stock_baselines
    WHERE warehouse_id=site AND source_hash=fingerprint;
  IF EXISTS (SELECT FROM warehouse_stock_cutoffs WHERE warehouse_id=site AND source_hash=fingerprint) THEN
    RETURN;
  END IF;
  INSERT INTO warehouse_stock_cutoffs VALUES(site,boundary,fingerprint);
  INSERT INTO legacy_stock_history_orders(order_id,warehouse_id,product_sku,source_hash)
    SELECT id,warehouse_id,product_sku,fingerprint FROM sales_orders
    WHERE warehouse_id=site AND created_at<=boundary ON CONFLICT(order_id) DO NOTHING;

  -- The opening importer reconciles existing mapped balances in place.
  -- Those balances form part of opening even where the lot originated on an old PO.
  WITH excluded AS (
    INSERT INTO historical_stock_lots(lot_id,cutoff,original_lot)
    SELECT l.lot_id,boundary,to_jsonb(l) FROM inventory_lots l
    WHERE l.warehouse_id=site AND l.source_type NOT IN ('Closing opening','Closing barcode split')
      AND ((l.created_at<=boundary AND NOT EXISTS (
        SELECT FROM legacy_stock_baselines b WHERE b.warehouse_id=site
          AND b.product_sku=l.product_sku AND b.source_hash=fingerprint))
        OR (l.created_at>boundary AND l.source_type='Purchase' AND NOT EXISTS (
          SELECT FROM purchase_orders p JOIN receipt_checks r ON r.purchase_order_id=p.id
          WHERE p.id=l.source_order_id AND p.warehouse_id=site AND r.warehouse_id=site
            AND r.grc_number=l.receipt_reference AND p.created_at>boundary
            AND r.created_at>boundary AND r.received_quantity>0)))
    RETURNING lot_id
  )
  UPDATE inventory_lots SET quantity_available=0,quantity_reserved=0,quantity_blocked=0
    WHERE lot_id IN (SELECT lot_id FROM excluded);
END $$;
