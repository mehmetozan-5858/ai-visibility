import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=dirname(fileURLToPath(import.meta.url));
if(!process.argv[2]) throw Error('Usage: node export.mjs NEW_DIRECTORY');
const out=resolve(process.argv[2]);
const sourceBase=resolve(root,'..');
// Fixed allowlist only. Never export secrets, customer data or builder code.
const files=['catalog.cjs','inventory.cjs','images.cjs','standalone/auth.cjs','standalone/sessions.cjs','standalone/media.cjs','standalone/buyer-auth.cjs','standalone/buyer-identity.cjs','standalone/cart.cjs','standalone/merchant-profile.cjs','standalone/commercial-activation.cjs','standalone/commercial-reconcile.cjs','standalone/commercial.test.mjs','standalone/merchant-test-profile.example.json','standalone/CUSTOMER-ACCEPTANCE.md','standalone/cart-identity.test.mjs','standalone/reconcile-test.cjs','standalone/reconcile.test.mjs','standalone/buyer-orders.cjs','standalone/buyer-http.cjs','standalone/stripe-test.cjs','standalone/dhl-test.cjs','standalone/dhl-test.test.mjs','standalone/backup.cjs','standalone/test-db.mjs','standalone/buyer-checkout.test.mjs','standalone/backup.test.mjs','standalone/bootstrap-admin.cjs','standalone/bootstrap-store.cjs','standalone/bootstrap-store.test.mjs','standalone/orders.cjs','standalone/admin-render.cjs','standalone/render.cjs','standalone/server.cjs','standalone/smoke.test.mjs','standalone/migrations/001_store.sql','standalone/migrations/002_admin_orders.sql','standalone/migrations/003_buyer_checkout.sql','standalone/migrations/004_cart_identity.sql','standalone/migrations/005_commercial_mode.sql',...['App.js','index.js','app.config.js','catalog.cjs','catalog.test.cjs','package.json','package-lock.json','README.md','.gitignore'].map(name=>'standalone/mobile/'+name)];
await mkdir(out,{recursive:false});
const hashes={};
for(const name of files){
 const dest=resolve(out,name);
 await mkdir(dirname(dest),{recursive:true});
 await copyFile(resolve(sourceBase,name),dest);
 hashes[name]=createHash('sha256').update(await readFile(dest)).digest('hex');
}
for(const name of ['package.json','package-lock.json','README.md','.gitignore','Dockerfile','.dockerignore','compose.yaml']){
 await copyFile(resolve(root,name),resolve(out,name));
 hashes[name]=createHash('sha256').update(await readFile(resolve(out,name))).digest('hex');
}
await writeFile(resolve(out,'source-manifest.json'),JSON.stringify({format:1,scope:'pilot; not commercial release',sha256:hashes},null,2)+'\n',{flag:'wx'});
console.log('Exported independent pilot source:',out);
