import {mkdir,copyFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
if(!process.argv[2]) throw Error('Usage: node export.mjs NEW_DIRECTORY');
const out=resolve(process.argv[2]);
// Refuse existing destination; never export customer data or credentials.
await mkdir(out,{recursive:false});
await mkdir(resolve(out,'migrations'));
for(const file of ['catalog.cjs','inventory.cjs','images.cjs']) await copyFile(resolve(root,'..',file),resolve(out,file));
await copyFile(resolve(root,'auth.cjs'),resolve(out,'auth.cjs'));
await copyFile(resolve(root,'migrations/001_store.sql'),resolve(out,'migrations/001_store.sql'));
await writeFile(resolve(out,'package.json'),JSON.stringify({name:'independent-store-catalog',version:'0.1.0',private:true,engines:{node:'>=22'},dependencies:{pg:'^8.16.3'}},null,2));
await writeFile(resolve(out,'README.md'),'# Independent catalog foundation\nThis is a partial source export, not a deployable storefront. Connect customer-owned authentication, database, storage, HTTP API, web/admin UI and mobile clients before deployment. Apply migrations only to a fresh database. No credentials or customer data included.\n');
console.log('Exported catalog foundation:',out);
