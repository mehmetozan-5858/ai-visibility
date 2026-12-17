import test from 'node:test';
import assert from 'node:assert/strict';
import {runOwnerReportMail} from '../scripts/owner-report-mail-resend-adapter.mjs';
const time=1_800_000_000_000;
const env={ADMIN_RECOVERY_EMAIL:'owner@example.invalid',RESEND_FROM_EMAIL:'send@example.invalid',RESEND_API_KEY:'fixture-only'};
test('private operator adapter dry-run and rejected approval have no fetch',async()=>{
 let count=0;const http=async()=>{count++;throw Error('unexpected network');};
 assert.equal((await runOwnerReportMail({env,http})).status,'dry-run-no-send');
 await assert.rejects(runOwnerReportMail({env,http,confirmSend:true}),/owner-approval-verifier-required/);
 await assert.rejects(runOwnerReportMail({env,http,confirmSend:true,approvedReceipt:{},verifyApproval:async()=>null}),/owner-approval-not-verified/);
 assert.equal(count,0);
});
test('private operator adapter fixes Resend destination, owner and idempotency across retries',async()=>{
 const calls=[],receipt={id:'fixture'},verifyApproval=async(got,fingerprint)=>{
  assert.equal(got,receipt);
  return {kind:'owner-approved-one-shot',id:'owner-smoke-test',fingerprint,approvedAt:time,expiresAt:time+1000};
 };
 const http=async(url,request)=>{calls.push({url,request});return Response.json({id:'provider-accepted'});};
 const input={env,http,confirmSend:true,approvedReceipt:receipt,verifyApproval,now:()=>time};
 for(let i=0;i<2;i++)assert.equal((await runOwnerReportMail(input)).status,'provider-accepted-not-inbox-confirmed');
 assert.equal(calls[0].url,'https://api.resend.com/emails');
 assert.equal(calls[0].request.redirect,'error');
 assert.equal(calls[0].request.headers['Idempotency-Key'],calls[1].request.headers['Idempotency-Key']);
 assert.equal(calls[0].request.body,calls[1].request.body);
 assert.deepEqual(JSON.parse(calls[0].request.body).to,['owner@example.invalid']);
});
