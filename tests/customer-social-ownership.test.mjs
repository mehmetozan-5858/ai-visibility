import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {hasVerifiedCustomerInstagram} from '../lib/customer-social-ownership.mjs';
test('social proof is scoped to the exact customer, live email verification and original handle',async()=>{
 const own='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',lead='00000000-0000-4000-8000-000000000003';
 const db=new PGlite();try{
  await db.exec(`CREATE TABLE public.clients(id uuid primary key); CREATE TABLE public.customer_leads(id uuid primary key,email text,website text);
   CREATE TABLE public.lead_email_challenges(lead_id uuid,email text,verified_at timestamptz,consumed_at timestamptz);
   INSERT INTO public.clients VALUES ('${own}'),('${other}');
   INSERT INTO public.customer_leads VALUES ('${lead}','biz@example.test','https://www.instagram.com/pilot.test/');
   INSERT INTO public.lead_email_challenges VALUES ('${lead}','biz@example.test',now(),now());`);
  await db.exec(await readFile(new URL('../migrations/20261212_applicant_social_ownership.sql',import.meta.url),'utf8'));
  await db.query(`INSERT INTO public.applicant_social_ownership(lead_id,client_id,platform,profile_handle,evidence_method,review_reference,verified_at)
   VALUES($1,$2,'instagram','pilot.test','operator-observed-bio-challenge',$1,now())`,[lead,own]);
  assert.equal(await hasVerifiedCustomerInstagram(db,own),true);
  assert.equal(await hasVerifiedCustomerInstagram(db,other),false);
  await db.exec("UPDATE public.customer_leads SET website='https://evil.test/pilot.test/'");
  assert.equal(await hasVerifiedCustomerInstagram(db,own),false);
  await db.exec("UPDATE public.customer_leads SET website='pilot.test/'");
  assert.equal(await hasVerifiedCustomerInstagram(db,own),false);
  await db.exec("UPDATE public.customer_leads SET website='https://instagram.com/pilot.test'; UPDATE public.lead_email_challenges SET consumed_at=NULL");
  assert.equal(await hasVerifiedCustomerInstagram(db,own),false);
  await db.exec("UPDATE public.lead_email_challenges SET consumed_at=now(); UPDATE public.applicant_social_ownership SET revoked_at=now()");
  assert.equal(await hasVerifiedCustomerInstagram(db,own),false);
 }finally{await db.close()}
});
