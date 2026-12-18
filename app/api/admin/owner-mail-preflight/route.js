import {requireAdmin,checkRateLimit} from '../../../../lib/api-security';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow'};
const reply=(body,status=200)=>Response.json(body,{status,headers});
const normalize=value=>typeof value==='string'?value.trim().toLowerCase():'';
const valid=value=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);

export async function GET(req){
 if(await requireAdmin(req))return reply({error:'Yetkisiz erişim.'},401);
 if(process.env.OWNER_MAIL_PREFLIGHT_ENABLED!=='true')return reply({error:'Bulunamadı.'},404);
 const limited=checkRateLimit(req,{bucket:'owner-report-mail-preflight',limit:3,windowMs:60000});
 if(limited)return reply({error:'Çok fazla deneme.'},429);
 if(new URL(req.url).search)return reply({error:'Parametre kabul edilmez.'},400);
 const owner=normalize(process.env.ADMIN_RECOVERY_EMAIL),sender=normalize(process.env.RESEND_FROM_EMAIL);
 const reviewedOwner=normalize(process.env.OWNER_MAIL_REVIEWED_RECIPIENT),reviewedSender=normalize(process.env.OWNER_MAIL_REVIEWED_SENDER);
 const result={
  outboundCredentialPresent:Boolean(String(process.env.RESEND_API_KEY??'').trim()),
  senderMatchesReviewed:valid(sender)&&valid(reviewedSender)&&sender===reviewedSender,
  ownerMatchesReviewed:valid(owner)&&valid(reviewedOwner)&&owner===reviewedOwner,
 };
 return reply({...result,configurationMatched:Object.values(result).every(Boolean),providerContacted:false});
}
