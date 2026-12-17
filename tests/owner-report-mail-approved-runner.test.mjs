import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {runApprovedOwnerReport} from '../scripts/owner-report-mail-approved-runner.mjs';
test('private runner verifies signed exact approval and blocks address drift before provider',async()=>{
 const pair=generateKeyPairSync('ed25519'),now=()=>1000,calls=[];
 const options={env:{ADMIN_RECOVERY_EMAIL:'owner@example.invalid',RESEND_FROM_EMAIL:'from@example.invalid',RESEND_API_KEY:'fixture'},reviewedOwner:'owner@example.invalid',reviewedSender:'from@example.invalid',trustedApprovalPublicKey:pair.publicKey.export({type:'spki',format:'pem'}),now,http:async(...x)=>{calls.push(x);return Response.json({id:'fake'});}};
 const preview=await runApprovedOwnerReport(options);assert.equal(calls.length,0);
 const approval={kind:'owner-approved-one-shot',id:'owner-smoke-test',fingerprint:preview.fingerprint,approvedAt:1000,expiresAt:2000};
 const signature=sign(null,Buffer.from(JSON.stringify(['ai-visibility-owner-report-v1',approval.kind,approval.id,approval.fingerprint,1000,2000])),pair.privateKey).toString('base64url');
 await assert.rejects(runApprovedOwnerReport({...options,reviewedOwner:'different@example.invalid'}),/configured-mailboxes/);
 await assert.rejects(runApprovedOwnerReport({...options,confirmSend:true,receipt:{approval:{...approval,expiresAt:2001},signature}}),/owner-approval-not-verified/);
 assert.equal(calls.length,0);
 const r=await runApprovedOwnerReport({...options,confirmSend:true,receipt:{approval,signature}});
 assert.equal(r.status,'provider-accepted-not-inbox-confirmed');
 assert.equal(calls.length,1);
});
