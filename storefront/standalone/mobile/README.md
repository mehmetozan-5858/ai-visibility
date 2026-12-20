# Customer-owned iOS and Android catalog client
One Expo / React Native source project for the two platforms. Uses only the customer's HTTPS catalog API, with German/English, approved images and sizes, price rendering, refresh and a customer storefront link. Commercial checkout, buyer accounts, native payments and shipping are not implemented here.

Customer chooses their app name, reverse-domain app identifier and origin. Set CUSTOMER_APP_NAME, CUSTOMER_APP_ID and EXPO_PUBLIC_STORE_ORIGIN (HTTPS, no trailing slash). For isolated tests use a synthetic identifier and origin only. Run npm ci, npm test, npm run bundle:ios and npm run bundle:android. Bundles are compilation evidence, not signed device apps. Customer must own signing credentials and Apple/Google accounts; do not submit or initiate paid builds without approval.

Each native catalog item links to the exact product on the customer's HTTPS web store, using the same catalog UUID and language. The customer web store handles test cart and checkout; native payment processing and account sessions are not implemented.
