import {measuredScans} from '../../../../lib/dashboard-snapshot.js';
import {readCustomerComparisonReport} from '../../../../lib/customer-comparison-report.mjs';
import {databasePool} from '../../../../lib/database-runtime';
import {getDatabaseUrl} from '../../../../lib/db';
import {customerAccess} from "../../../../lib/pilot-access";
import {cookies} from "next/headers";
import {verifyClientToken} from "../../../../lib/admin-auth";
import {getClientAccount} from "../../../../lib/repository";
import {buildReportResponse} from "../../../../lib/report-pdf";
export const runtime="nodejs";
const reportHeaders={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie"};
function reportError(error,status){
 return Response.json({error},{status,headers:reportHeaders});
}
export async function GET(req){
 try{
  const store=await cookies();
  const session=await verifyClientToken(store.get("ai_client")?.value||"");
  if(!session)return reportError("Müşteri oturumu gerekli.",401);
  const account=await getClientAccount(session.clientId);
  if(!account)return reportError("Müşteri bulunamadı.",404);
  const access=await customerAccess(account);
  if(!access.allowed)return reportError("Aktif ücretli hesap veya onaylı pilot erişimi gerekli.",403);
  const scans=measuredScans(account.scans);
  const comparisons=scans.length?[]:await readCustomerComparisonReport(databasePool(getDatabaseUrl()),session.clientId);
  if(!scans.length&&!comparisons.length)return reportError("Tamamlanmış rapor henüz yok.",409);
  const response=await buildReportResponse({comparisons,pilot:access.kind==="pilot",clients:[account.client],clientId:session.clientId,allScans:scans.map(s=>({...s,clientId:session.clientId}))});
  for(const [name,value] of Object.entries(reportHeaders))response.headers.set(name,value);
  const disposition=response.headers.get("content-disposition");
  if(disposition&&(!req||new URL(req.url).searchParams.get("download")!=="1"))response.headers.set("content-disposition",disposition.replace("attachment;","inline;"));
  return response;
 }catch{return reportError("Rapor hazırlanamadı.",500)}
}
