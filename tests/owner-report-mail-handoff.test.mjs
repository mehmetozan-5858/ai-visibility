import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareOwnerMailHandoff} from '../scripts/owner-report-mail-handoff.mjs';
const time=1_800_000_000_000;
const options={configuredOwner:'owner@example.invalid',configuredSender:'report@example.invalid',now:()=>time};
const approve=fingerprint=>({kind:'owner-approved-one-shot',id:'owner-smoke-fixture',fingerprint,approvedAt:time,expiresAt:time+60000});
test('owner mail handoff defaults dry and blocks unbound approval before the adapter',async()=>{
 const h=await prepareOwnerMailHandoff(options);
 let calls=0;const transport=async()=>{calls++;return {id:'simulated'};};
 assert.equal((await h.run({transport})).status,'dry-run-no-send');
 for(const approval of [undefined,approve('f'.repeat(64)),{...approve(h.preview.fingerprint),expiresAt:time}])
  await assert.rejects(h.run({confirmSend:true,approval,transport}),/fresh-exact-owner-approval-required/);
 assert.equal(calls,0);
});
test('one owner fixture attempt binds the PDF and provider key, without claiming inbox receipt',async()=>{
 const h=await prepareOwnerMailHandoff(options),calls=[];
 const args={confirmSend:true,approval:approve(h.preview.fingerprint),transport:async data=>{calls.push(data);return {id:'simulated'};}};
 assert.equal((await h.run(args)).status,'provider-accepted-not-inbox-confirmed');
 await assert.rejects(h.run(args),/one-shot-already-attempted/);
 const recreated=await prepareOwnerMailHandoff(options);
 await recreated.run(args);
 assert.deepEqual(calls[0],calls[1]);
 assert.deepEqual(calls[0].payload.to,['owner@example.invalid']);
 assert.equal(calls[0].payload.attachments[0].filename,h.preview.filename);
});
test('an uncertain provider response does not allow an automatic second attempt',async()=>{
 const h=await prepareOwnerMailHandoff(options);
 const args={confirmSend:true,approval:approve(h.preview.fingerprint),transport:async()=>({})};
 await assert.rejects(h.run(args),/provider-acceptance-unconfirmed/);
 await assert.rejects(h.run(args),/one-shot-already-attempted/);
});
