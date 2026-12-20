# Independent store — pilot source
This package uses only its customer's PostgreSQL database, HTTPS origin and approved image storage. It has no AI Visibility Works runtime or password dependency.

## Fresh installation
1. Use a new customer-owned PostgreSQL database; never use a builder or existing production database.
2. Run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f standalone/migrations/001_store.sql` and then `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f standalone/migrations/002_admin_orders.sql`. Use a migration role; provision a separate least-privilege runtime role with grants only to this schema.
3. Insert the approved store name and slug into `stores` using parameterized SQL in the customer database. No real data or accounts are included.
4. Run `npm ci` (Node 24). Set `DATABASE_URL`, `STORE_SLUG`, `STORE_ORIGIN` (exact HTTPS origin with no trailing slash), and `STORE_IMAGE_ORIGINS` (comma separated exact approved HTTPS storage origins).
5. Customer sets `STORE_ADMIN_USERNAME` and `STORE_ADMIN_PASSWORD` privately and runs `npm run bootstrap-admin` once. Remove bootstrap credentials from environment afterward. Existing accounts are never overwritten. Serve behind a customer-managed HTTPS proxy, set request size limits and rate limits, and never expose an unsecured port.
6. Optionally set `STORE_MEDIA_DIRECTORY` to a dedicated customer-owned absolute persistent directory, not a shared or publicly served path. Admin can upload PNG/JPEG (5 MB maximum); files are content addressed, registered as unapproved and only served to visitors after approval and product publication. Removing a reference hides the image; customer must back up media and remove orphaned bytes through a reviewed maintenance process. Image signature checks are not full decoding or malware scanning. Run `npm start`. Public catalog is at /; management is at /admin, JSON catalog at /api/catalog. German is default; use ?lang=en for English.
7. Set `STORE_SANDBOX=true` only in an isolated synthetic test database with test stock. Orders reserve stock, simulated payment and shipping are clearly marked, and cancelling an unpaid order restores stock. No payment service or carrier is contacted.

## Still required before commercial launch
- Customer-approved repository/domain/hosting/database/storage ownership, actual photos, pricing and legal policies; approved media, complete media deletion/retention lifecycle and malware scanning.
- Real merchant-owned checkout, verified payment callbacks, refunds, tax, shipping, inventory reservation expiry, buyer identity/address and commercial order management; no live checkout is implemented.
- Native iOS/Android catalog source is included in standalone/mobile. Real checkout, signed native binaries, accessibility, device and security acceptance still required. See mobile README.
- Operational monitoring, hardened rate limits, account recovery, backup and restore drills, customer-controlled deployment and ownership revocation test.
- Merchant-approved German legal notices and return/withdrawal, privacy, tax and shipping terms. Do not enable commercial publication.
