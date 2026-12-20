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
