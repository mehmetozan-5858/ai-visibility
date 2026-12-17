import {prepareOwnerMailHandoff} from './owner-report-mail-handoff.mjs';

// Private operator adapter, intentionally not wired to any HTTP route or CLI.
// approvedReceipt must be issued and authenticated by the operator approval
// channel; the verifier is injected by that future reviewed integration.
export async function runOwnerReportMail({env={},confirmSend=false,approvedReceipt,verifyApproval,http=globalThis.fetch,now=()=>Date.now()}={}){
 const handoff=await prepareOwnerMailHandoff({
  configuredOwner:env.ADMIN_RECOVERY_EMAIL,configuredSender:env.RESEND_FROM_EMAIL,now});
 if(confirmSend!==true)return handoff.preview;
 if(!approvedReceipt||typeof verifyApproval!=='function')throw Error('owner-approval-verifier-required');
 const approval=await verifyApproval(approvedReceipt,handoff.preview.fingerprint);
 if(!approval)throw Error('owner-approval-not-verified');
 if(typeof http!=='function'||!env.RESEND_API_KEY)throw Error('app-mail-provider-not-configured');
 return handoff.run({confirmSend:true,approval,transport:async({idempotencyKey,payload})=>{
  const response=await http('https://api.resend.com/emails',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
   body:JSON.stringify(payload),
  });
  if(!response.ok)throw Error('provider-acceptance-unconfirmed');
  try{return {id:(await response.json()).id};}catch{throw Error('provider-acceptance-unconfirmed');}
 }});
}
