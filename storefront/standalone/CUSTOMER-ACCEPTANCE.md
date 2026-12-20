# Customer-owned ZERA pilot acceptance / Kundenabnahme
This is a handoff checklist, not an attestation or production authorization. Never paste credentials into a chat, repository, ticket or exported archive.

| Gate | Responsible owner | Evidence required |
|---|---|---|
| Domain and hosting / Domain und Hosting | ZERA | Existing domain and HTTPS staging address under ZERA-controlled account; delegated limited access; no DNS changes until approved |
| Database and private storage / Datenbank und Speicher | ZERA | Separate database, media volume, encrypted backup key kept by ZERA; fresh restore exercise with synthetic data |
| Source code / Quellcode | ZERA + developer | Customer repository invite, allowlisted export, manifest hashes verified; build from customer copy without builder credentials |
| Catalog and stock / Sortiment und Bestand | ZERA | Approved product images, prices, stock counts, languages and ownership/usage rights; no unapproved real catalog imports |
| Stripe / Zahlung | ZERA | ZERA-owned test account, test webhook, actual signed test payment, expiry, reconciliation and refund evidence; separate gated live adapter exists; enable only after real approval and staging acceptance |
| SMTP / E-Mail | ZERA | Customer-owned authenticated TLS mailbox; controlled inbox test for verification and reset; no existing password changes |
| DHL / Versand | ZERA | Customer-owned sandbox credentials and synthetic validation fixture; separately approve any label or shipping expense |
| Terms, tax, privacy, returns / AGB, Steuer, Datenschutz, Widerruf | ZERA + qualified local adviser | Approved bilingual merchant-specific texts, tax/pricing behavior and return/fulfillment procedures; synthetic profile is not legally approved |
| Mobile / Mobilgeräte | ZERA | Owned app IDs, Apple/Google accounts and signing key custody, real iPhone/Android acceptance; fee and publishing approval separately |
| Commercial launch / Verkaufsstart | ZERA + developer | Live implementation and acceptance, security review, monitoring, rollback, actual merchant ownership, explicit approval of publishing and any spend |

Test mode deliberately rejects Stripe live credentials and does not create a DHL shipment. A separate gated commercial adapter is implemented; the actual owner approval file, live account connection, and acceptance remain absent. A successful local test, mock or CI run is not proof of real checkout or delivery. Native apps currently open web checkout. Do not label the project commercially ready until each external gate has direct evidence. Existing AI Visibility Works systems and passwords are out of scope. Maintenance must be optional; no agency runtime account is required by the standalone source.
