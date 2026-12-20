'use strict';
// db must be a trusted server-side PostgreSQL query adapter.
// clientId must originate from the existing verified customer session,
// never from request parameters. HTTP/session integration is separate.
function catalog(db, session) {
  const clientId = session?.clientId;
  if (typeof clientId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)) throw new Error('Unauthorized');
  const title = v => { if(typeof v !== 'string' || !v.trim() || v.trim().length > 200) throw new Error('Invalid title'); return v.trim(); };
  const price = v => { if(v === null) return null; if(!Number.isSafeInteger(v)||v<0||v>2147483647) throw new Error('Invalid price'); return v; };
  return {
    async list() {
      return (await db.query('SELECT * FROM storefront_products WHERE client_id=$1 ORDER BY created_at DESC',[clientId])).rows;
    },
    async create(input) {
      return (await db.query('INSERT INTO storefront_products(client_id,title_de,title_en,price_cents) VALUES($1,$2,$3,$4) RETURNING *',[clientId,title(input.title_de),title(input.title_en),price(input.price_cents ?? null)])).rows[0];
    },
    async update(id,input) {
      return (await db.query('UPDATE storefront_products SET title_de=$3,title_en=$4,price_cents=$5,updated_at=now() WHERE client_id=$1 AND id=$2 RETURNING *',[clientId,id,title(input.title_de),title(input.title_en),price(input.price_cents ?? null)])).rows[0] ?? null;
    },
    async hide(id) {
      return (await db.query('UPDATE storefront_products SET published=false,updated_at=now() WHERE client_id=$1 AND id=$2 RETURNING id',[clientId,id])).rows[0] ?? null;
    }
  };
}
module.exports = {catalog};
