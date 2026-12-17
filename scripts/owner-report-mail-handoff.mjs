import {createHash,timingSafeEqual} from 'node:crypto';
import {makeOwnerMailPreview} from './owner-report-mail-preview.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const email=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const normal=value=>typeof value==='string'?value.trim().toLowerCase():'';

// This offline module has no provider client, endpoint, CLI send option, or
// environment credentials. A future reviewed operator runner must supply an
// authentic owner approval and a provider adapter honoring idempotencyKey.
export async function prepareOwnerMailHandoff({configuredOwner,configuredSender,now=()=>Date.now()}){
 const to=normal(configuredOwner),from=normal(configuredSender);
 if(!email.test(to)||!email.test(from))throw Error('configured-mailboxes-required');
 const {attachment,toMasked,filename,subject,body,hash:attachmentHash}=await makeOwnerMailPreview(to,to);
 const fingerprint=hash(JSON.stringify({to,from,filename,subject,body,attachmentHash}));
 const preview={status:'dry-run-no-send',toMasked,from,filename,subject,body,attachmentHash,fingerprint};
 let attempted=false;
 return {preview,async run({confirmSend=false,approval,transport}={}){
  if(confirmSend!==true)return preview;
  const time=now();
  if(approval?.kind!=='owner-approved-one-shot'||!/^owner-smoke-[a-z0-9-]{1,64}$/.test(approval.id||'')||
   !/^[a-f0-9]{64}$/.test(approval.fingerprint||'')||
   !timingSafeEqual(Buffer.from(fingerprint,'hex'),Buffer.from(approval.fingerprint,'hex'))||
   !Number.isFinite(approval.approvedAt)||!Number.isFinite(approval.expiresAt)||
   approval.approvedAt>time||approval.expiresAt<=time||approval.expiresAt-approval.approvedAt>10*60000)
    throw Error('fresh-exact-owner-approval-required');
  if(typeof transport!=='function')throw Error('approved-provider-adapter-required');
  if(attempted)throw Error('one-shot-already-attempted');
  attempted=true;
  const idempotencyKey='owner-report-smoke:'+hash(approval.id+':'+fingerprint);
  const accepted=await transport({idempotencyKey,payload:{to:[to],from,subject,text:body,
   attachments:[{filename,content:attachment.toString('base64')}]}});
  if(typeof accepted?.id!=='string'||!accepted.id)throw Error('provider-acceptance-unconfirmed');
  return {status:'provider-accepted-not-inbox-confirmed',id:accepted.id};
 }};
}
