import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';

export const subject='AI Visibility Works | PDF teslimat testi';
export const body='Bu tek seferlik teknik testtir. Ekteki PDF yalnızca örnek veriler içerir; ödeme veya müşteri işlemi yapılmamıştır.';
export const filename='ai-visibility-test-raporu.pdf';

export async function makeOwnerMailPreview(recipient, expectedOwner){
 const email=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
 const normal=v=>typeof v==='string'?v.trim().toLowerCase():'';
 const owner=normal(expectedOwner),to=normal(recipient);
 if(!email.test(owner)||to!==owner)throw Error('confirmed-owner-recipient-required');
 const pdf=await PDFDocument.create({updateMetadata:false});
 const font=await pdf.embedFont(StandardFonts.Helvetica);
 const page=pdf.addPage([595,842]);
 page.drawText('AI Visibility Works - PDF teslimat testi',{x:48,y:770,size:22,font,color:rgb(.05,.2,.35)});
 for(const [i,line] of ['SENTETIK TEST - MUSTERI VERISI VEYA ODEME YOK.','Ornek rapor: demo.invalid','Bu dosya yalnizca PDF e-posta teslimatini dogrulamak icindir.'].entries())
  page.drawText(line,{x:48,y:710-i*22,size:13,font});
 const attachment=Buffer.from(await pdf.save());
 const hash=createHash('sha256').update(attachment).digest('hex');
 const [name,domain]=to.split('@');
 return {toMasked:`${name.slice(0,1)}***@${domain}`,subject,body,filename,hash,attachment};
}

async function main(){
 const [mode]=process.argv.slice(2);
 if(!['--preview','--pdf'].includes(mode)||process.argv.length!==3)throw Error('use --preview or --pdf');
 const {attachment,...summary}=await makeOwnerMailPreview(process.env.OWNER_SMOKE_RECIPIENT,process.env.ADMIN_RECOVERY_EMAIL);
 if(mode==='--pdf')process.stdout.write(attachment);
 else process.stdout.write(JSON.stringify({...summary,bytes:attachment.length,mode:'dry-run-no-send'},null,2)+'\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 main().catch(error=>{console.error(String(error.message));process.exitCode=1;});
