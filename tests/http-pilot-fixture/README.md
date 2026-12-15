# Built customer login / PDF acceptance
From the repository root, on Node 24 with `pdftotext` installed:

```sh
npm ci
NEXT_TELEMETRY_DISABLED=1 npm run build -- --webpack
npm ci --prefix tests/http-pilot-fixture --legacy-peer-deps
node tests/http-pilot-fixture/run.mjs
node tests/http-pilot-fixture/run.mjs --fixture-mail
```

Runs the compiled app over loopback HTTP with a disposable local PGlite instance and a generated pilot credential. Checks password rejection, cookie flags, own panel, dated PDF appendix, matching answer, tenant separation, revoked access and error behavior without email configuration. The optional mail mode intercepts outbound email in the test process, requires a fixture-only sender and recipient, compares the downloaded and captured attachment text, and asserts one delivery after a repeated click. Only the application process runs with the outbound fetch guard; no actual Gemini, email, or payment call is made. This verifies application behavior, not production Neon, Vercel alias, email inbox, or pilot acceptance.
