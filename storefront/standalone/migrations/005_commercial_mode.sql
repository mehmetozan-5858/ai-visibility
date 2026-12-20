BEGIN;
ALTER TABLE buyer_orders ADD COLUMN payment_mode text NOT NULL DEFAULT 'test' CHECK(payment_mode IN ('test','live'));
ALTER TABLE buyer_orders ADD COLUMN shipping_address_json text;
ALTER TABLE buyer_orders DROP CONSTRAINT buyer_orders_status_check;
ALTER TABLE buyer_orders ADD CHECK (
 (payment_mode='test' AND status IN ('reserved','checkout_open','test_paid','expired','test_shipped','refund_pending','test_refunded'))
 OR (payment_mode='live' AND status IN ('reserved','checkout_open','paid','expired','shipped','refund_pending','refunded')));
ALTER TABLE buyer_orders ADD CHECK (payment_mode='test' OR (policy_version IS NOT NULL AND shipping_country='DE' AND cart_checkout));
ALTER TABLE buyer_orders ADD CHECK (payment_mode='test' OR status NOT IN ('paid','shipped','refund_pending','refunded') OR shipping_address_json IS NOT NULL);
CREATE INDEX buyer_orders_mode ON buyer_orders(store_id,payment_mode,status,created_at);
CREATE TABLE store_commercial_activation (
 store_id uuid PRIMARY KEY REFERENCES stores(id),
 account_id text NOT NULL, origin text NOT NULL, approved_profile_version text NOT NULL,
 activated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
