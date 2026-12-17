import {createPublicKey,verify} from 'node:crypto';
import {runOwnerReportMail} from './owner-report-mail-resend-adapter.mjs';

const text=(a)=>JSON.stringify(['ai-visibility-owner-report-v1',a.kind,a.id,a.fingerprint,a.approvedAt,a.expiresAt]);
const verifiedFixture=({reviewedOwner,reviewedSender})=>[reviewedOwner,reviewedSender];
const normal=v=>String(v??'').trim().toLowerCase();

// Private runtime wiring only; trusted key must come from administrator
// deployment configuration, never from the receipt or its caller.
export async function runApprovedOwnerReport({env={},confirmSend=false,receipt,trustedApprovalPublicKey,reviewedOwner,reviewedSender,http,now}={}){
 const emails=verifiedFixture({reviewedOwner,reviewedSender});
 if(!emails.every(Boolean)||normal(env.ADMIN_RECOVERY_EMAIL)!==normal(emails[0])||normal(env.RESEND_FROM_EMAIL)!==normal(emails[1]))
  throw Error('configured-mailboxes-do-not-match-reviewed-addresses');
 return runOwnerReportMail({env,confirmSend,approvedReceipt:receipt,http,now,verifyApproval:async(r,fingerprint)=>{
  const {approval,signature}=r||{};
  if(!approval||approval.fingerprint!==fingerprint||typeof signature!=='string'||!/^[a-zA-Z0-9_-]{86}$/.test(signature))return null;
  try{
   const key=createPublicKey(trustedApprovalPublicKey);
   if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(text(approval)),key,Buffer.from(signature,'base64url')))return null;
   return approval;
  }catch{return null;}
 }});
}
