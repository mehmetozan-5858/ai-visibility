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
