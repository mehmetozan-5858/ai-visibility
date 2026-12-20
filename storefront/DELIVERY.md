# Standalone customer delivery
Approved product direction: AI Visibility Works is the builder, not a runtime dependency.
Existing tenant catalog modules are internal prototypes, not the delivered runtime.

## Required export
Generate a separate customer-owned repository with storefront, admin portal, API, database migrations, mobile clients (iOS/Android), tests, lockfiles, deployment configuration and handover instructions. No dependency on AI Visibility authentication, database, API keys, domains or billing. Use a standalone store identity and customer-owned authentication. Do not copy existing AI Visibility passwords, customer records or secrets.

## Ownership and acceptance
Customer owns repository, hosting, database, object storage, domain, payment merchant and Apple/Google developer accounts. Customer enters credentials directly in their own accounts. Builder access is optional, revocable and least privilege.
No deployment, billing activation or store submission before account ownership and customer approval are confirmed.
Use approved product images and real customer-confirmed pricing, inventory and legal policies. No invented claims.
Require independent fresh installation, migration, admin login, product/image/stock CRUD, public catalog, checkout sandbox, backup/restore, mobile builds, accessibility and security tests. Verify that revoking builder access does not interrupt service.
For Germany, obtain merchant-approved Impressum, privacy, withdrawal/returns, tax and shipping terms before commerce launch.
Provide source, data export, operational documentation and credential rotation checklist. Maintenance and visibility services are optional and never required for runtime.


## Pilot increment (2026-12-20)
The standalone source exporter now includes its runnable web server, admin UI, separate customer-owned admin bootstrap, sessions, isolated migrations, locked dependencies, smoke test and SHA-256 source inventory. It refuses to overwrite the destination. No builder runtime configuration or customer data are copied.
German/English public web and admin screens support catalog management, approved HTTPS image references, stock and sandbox orders with transactional stock decrement, duplicate-request protection, simulated payment/shipping and unpaid cancellation. Real checkout is disabled by design. No signed native mobile binaries, merchant integration, carrier integration, customer data or commercial publication are claimed.
Local verification: 4 passing tests across storefront standalone lifecycle, HTTP journey, export manifest/overwrite and independent smoke; separately exported fresh directory installed with npm ci and passed the standalone smoke test. These use PGlite and synthetic data; no real PostgreSQL server, customer account or device acceptance has been performed.

### Mobile source increment
The independent exporter now includes a locked Expo / React Native iOS and Android catalog client. It reads only the customer's configured HTTPS API and supports German/English, catalog images, prices, stock sizes, refresh and a customer web-store link. Mobile checkout remains disabled. Synthetic iOS and Android Hermes bundles compiled successfully, the catalog validation test passed, and Expo project fingerprint generation passed. These bundles are not signed iOS/Android app binaries and have not been run on physical devices.
Dependency security: upgraded Expo to 58.1.4 with its compatible React Native 0.88.2 and React 19.3.0; narrowed a fingerprint dependency override to patched minimatch 11.0.19 and retested. npm audit --omit=dev reported zero known advisories in both standalone web and mobile lockfiles at this check; this is not a security audit of a live system.
A branch-only GitHub Actions workflow runs independent database/HTTP, source export, mobile tests and synthetic bundles without production secrets or deployments.

### Customer-hosted media increment
Optional dedicated customer storage supports bounded JPEG/PNG upload with content-addressed filenames and authorization/approval before visitor access. Reference removal blocks visitor access; orphaned bytes require customer retention cleanup. Synthetic HTTP tests cover unauthorized and cross-store upload denial, malformed image rejection, approved publication and reference removal. Full image decoding, malware scanning and backup/restore acceptance are still required.

## Buyer/merchant pilot increment (2026-12-20)
- Separate synthetic buyer registration, scrypt password hashing, secure buyer sessions, buyer-scoped orders and order history. Existing admin account/session schema and production passwords untouched; new migration is for standalone customer DB only.
- Stripe-hosted card checkout adapter hard-rejects live keys. Authoritative stock/price snapshot, stable idempotency key, signature/time-window checking, store/order/session/amount/currency/test-mode reconciliation, duplicate webhook handling, verified expiry stock restoration, full test refund before shipment and synthetic tracking. Unknown or aged provider requests require reconciliation. No card data handled in customer code, no actual provider transaction initiated.
- DHL Parcel DE dry-run adapter fixed to sandbox and validate=true; one synthetic fixture, no label or shipment creation. Local mock verifies API boundary only; actual DHL portal access and sandbox result remain unverified.
- Customer-owned AES-256-GCM encrypted data/media backup, owner key, no sessions/provider secrets, refuses overwrite and restore to nonempty DB, and rejects ongoing payment reservations. Complete simulated backup/restore test including photographed product, wrong key, tampering and tenant exclusion. External images and production PITR remain separate.
- Export includes the new migration, adapters, tests and procedures. CI adds PostgreSQL 17 service for buyer/payment and restore acceptance, no production DB or customer secrets. Local isolated tests: 8/8 including mobile catalog test; provider HTTP responses were synthetic. New exact-head remote CI must be checked separately.
- Not commercial-ready: merchant-owned provider sandbox and live acceptance, customer legal/tax/address/privacy/returns policies, real shipment labels/tracking, buyer verified email and account recovery, multi-item cart, signed native apps/device tests, actual customer account ownership/hosting transfer and operational security sign-off. Maintain zero spend and do not publish without consent.
- Customer deployment package adds an empty-store atomic bootstrap (preserves existing passwords and refuses existing stores), locked non-root container build, persistent dedicated PostgreSQL/media volumes, loopback-only app bind and customer HTTPS proxy instructions. CI exercises fresh container provisioning and catalog/admin startup. Docker is not installed in the local execution environment, so container acceptance awaits the exact-head CI result.

## Cart, identity and policy pilot increment
- Migration 004 preserves existing buyer passwords and backfills existing single-product orders. Multi-item cart uses customer database, checks current stock/price, reserves all lines atomically, snapshots amount/line items, and restores every line on signed expiry. Refund reconciles full total including configured synthetic shipping.
- Optional customer-owned TLS SMTP test transport with explicit recipient allowlist, hashed one-time verification/reset tokens, bounded expiry and recovery invalidation, checkout gate for verified buyers. Local transport was mocked; no live SMTP message sent. Existing admin and customer passwords untouched.
- Bilingual synthetic-only merchant policy page, versioned immutable order policy snapshot, explicit current-version confirmation, configurable test shipping fee and fixed DE Stripe test shipping collection. Not legally approved terms or tax calculation. No real shipping label or actual commerce.
- Mobile catalogs now link to individual product page in independent shop, where web cart/test checkout runs. Native signed build and real-device acceptance remain open. Local iOS and Android bundle compilation and mobile catalog validation passed.
- Local tests 10/10 (including backup/restore, anonymous/cross-store denial, atomic multi-line reservation, tampered amount, duplicate request, token replay, reset/session invalidation and policy confirmation). Dependency audit of standalone production packages returned zero known advisories; not a full security audit. Exact-head remote CI includes PostgreSQL, independent container, mobile bundles and fresh export.

## Payment recovery increment
- Buyer-owned unpaid test cancellation, authenticated Stripe test session GET reconciliation, exact amount and identity checks, idempotent webhook/poll races, and confirmed pre-shipment full-refund stock restoration are covered by regression tests. No stock release is inferred from customer redirects.
- Bounded customer-owned scheduled reconciliation command emits aggregate counts only. Real provider connectivity, commercial checkout implementation, physical returns, legal/tax approval and customer account ownership remain unverified. No production modification.

## Gated commercial-mode implementation
- Migration 005 adds explicit mode, commercial customer address snapshots, and activation record keyed to customer store, approved profile, origin and Stripe account. Existing synthetic statuses are preserved. Checkout, authenticated status/event, cancellation, refund and tracking are mode-bound. Initial activation rejects synthetic buyer/order contamination. Separate owner-approved file and actual Stripe account readiness are required; no approval file or live account supplied or invoked.
- Live-shaped Stripe and SMTP mock tests cover account mismatch, synthetic data denial, verified email, exact paid amount and German address, cross-mode webhook rejection, confirmed pre-shipment refund and tracking. Commercial reconciliation command only retrieves existing provider state. Neither customer-owned real providers nor publishing are verified; actual DHL label creation, taxes/invoicing and post-shipment returns remain unimplemented. Source includes no customer secrets. No paid operations.
