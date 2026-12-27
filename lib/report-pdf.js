import {measuredScans} from './dashboard-snapshot.js';
import {comparisonReportRows} from './customer-comparison-report.mjs';
import {PDFDocument,PDFHexString,StandardFonts,rgb} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {notoSansBase64} from "./assets/noto-sans-regular.mjs";
import {reportArtBase64} from "./report-brand-art.js";


const tr=v=>String(v??"").normalize("NFC").replace(/[\u0000-\u001f\u007f]/g," ");

function wrap(text,max=86){
  const words=tr(text).split(/\s+/).filter(Boolean).flatMap(word=>word.match(new RegExp(".{1,"+max+"}","g"))||[]);
  const lines=[];let line="";
  for(const w of words){
    const next=line?line+" "+w:w;
    if(next.length>max){if(line)lines.push(line);line=w}else line=next;
  }
  if(line)lines.push(line);
  return lines;
}

// Keep the full address in the PDF action, not in the visible report text.
function sourceCaption(label,url){
  if(url.host==="www.google.com" && url.pathname.startsWith("/maps/"))return "Google Haritalar’da aç";
  if(url.host==="www.instagram.com"){
    if(/^\/(?:[\w.]+\/)?p\/[\w-]+\/?$/.test(url.pathname))return "Instagram gönderisini görüntüle";
    if(/^\/[^/]+\/?$/.test(url.pathname))return "Instagram profilini görüntüle";
  }
  if(url.host==="wa.me" && /^\/\d+\/?$/.test(url.pathname))return "WhatsApp’ta aç";
  // For other sources, identify the actual destination even for a generic label.
  const title=tr(label).trim();
  return (title && title!=="Kaynak"?title:"Kaynağı aç")+" · "+url.host;
}

function latestPerClient(rows=[]){
  const map=new Map();
  for(const row of measuredScans(rows)){
    if(!map.has(row.clientId))map.set(row.clientId,row);
  }
  return [...map.values()];
}

export async function buildReportResponse({allScans,clients,clientId="",pilot=false,comparisons=[],comparisonEvidenceUnavailable=false,zeraReview=null}){
    const client=clientId?clients.find(x=>x.id===clientId):null;

    // Customer routes pass OpenRouter rows already checked by readCustomerComparisonReport.
    const evidenceRows=comparisonReportRows(comparisons,clientId,{includeFreeEvidence:true});
    let completed;
    if(clientId){
      completed=measuredScans(allScans).filter(x=>x.clientId===clientId).slice(0,1);
    }else{
      completed=latestPerClient(allScans);
    }

    const pdf=await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const regular=await pdf.embedFont(Buffer.from(notoSansBase64,"base64"),{subset:true});
    const supported=new Set(regular.getCharacterSet());
    const latin=await pdf.embedFont(StandardFonts.Helvetica);
    const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
    const artwork=await pdf.embedJpg(Buffer.from(reportArtBase64,"base64"));
    const W=595,H=842,M=42;
    const decorate=page=>{
      page.drawImage(artwork,{x:62,y:180,width:471,height:471,opacity:.055});
      page.drawRectangle({x:0,y:H-9,width:W,height:9,color:rgb(.035,.12,.23)});
      page.drawText("AI",{x:M,y:H-54,size:25,font:bold,color:rgb(.04,.65,.82)});
      page.drawText("Visibility",{x:M+39,y:H-54,size:25,font:bold,color:rgb(.035,.12,.23)});
      page.drawText("DIGITAL VISIBILITY INTELLIGENCE",{x:M,y:H-72,size:8,font:regular,color:rgb(.4,.5,.58)});
      page.drawText("aivisibilityworks.com",{x:W-M-118,y:H-54,size:10,font:regular,color:rgb(.15,.37,.52)});
      page.drawLine({start:{x:M,y:H-88},end:{x:W-M,y:H-88},thickness:1,color:rgb(.1,.67,.77)});
    };
    let page=pdf.addPage([W,H]),y=H-112;
    decorate(page);

    const newPage=()=>{page=pdf.addPage([W,H]);decorate(page);y=H-112;};
    const need=h=>{if(y-h<70)newPage();};
    const clean=text=>[...tr(text)].map(c=>supported.has(c.codePointAt(0))?c:" ").join("");
    const fontFor=(text,font)=>{
      const preferred=font===bold?bold:latin;
      try{preferred.encodeText(text);return preferred;}catch{return regular;}
    };
    const fit=(text,size,font,width=W-2*M)=>{
      const rows=[];let row="";
      for(const c of clean(text)){
        const next=row+c;
        if(row&&fontFor(next,font).widthOfTextAtSize(next,size)>width){rows.push(row);row=c;}else row=next;
      }
      if(row||!rows.length)rows.push(row);
      return rows;
    };
    const line=(text,size=10,font=regular,color=rgb(.12,.18,.22),gap=4)=>{
      for(const output of fit(text,size,font)){
        need(size+gap);
        page.drawText(output,{x:M,y:y-size,size,font:fontFor(output,font),color});
        y-=size+gap;
      }
    };
    const paragraph=(text,size=9,font=regular,color=rgb(.2,.28,.33),max=86)=>{
      for(const l of wrap(text,max))line(l,size,font,color,2);y-=2;
    };
    const sourceLink=(label,value)=>{
      let target;
      try{
        const url=new URL(value);
        if(url.protocol==="https:"&&!url.username&&!url.password&&url.href.length<=2000)target=url;
      }catch{}
      if(!target){paragraph(label+": Kaynak bağlantısı doğrulanamadı.",8);return;}
      const caption=sourceCaption(label,target);
      const uri=PDFHexString.of(Buffer.from(target.href,"ascii").toString("hex"));
      const size=10, gap=5, color=rgb(.04,.29,.48);
      for(const text of fit(caption,size,regular)){
        need(size+gap);
        const bottom=y-size;
        line(text,size,regular,color,gap);
        const right=Math.min(W-M,M+fontFor(text,regular).widthOfTextAtSize(text,size));
        page.drawLine({start:{x:M,y:bottom-2},end:{x:right,y:bottom-2},thickness:.5,color});
        const annotation=pdf.context.obj({
          Type:"Annot",Subtype:"Link",Rect:[M,bottom-3,Math.min(W-M,right+4),bottom+size+1],
          Border:[0,0,0],A:{S:"URI",URI:uri}
        });
        page.node.addAnnot(pdf.context.register(annotation));
      }
      y-=2;
    };
    const bullets=(arr=[],maxItems=4)=>{
      for(const item of arr.slice(0,maxItems)){
        for(const [i,l] of wrap(item,78).entries())line((i===0?"- ":"  ")+l,8.5,regular,rgb(.22,.3,.34),1.5);
      }
      y-=2;
    };

    if(pilot)line("ÜCRETSİZ PİLOT RAPORU - Tahsilat kanıtı değildir.",9,bold,rgb(.1,.35,.5),8);
    if(client?.domain?.endsWith(".local")||completed.some(scan=>scan.results?.some(r=>r.provider==="Test Provider")))line("TEST RAPORU - Gercek isletme analizi veya tahsilat kaniti degildir.",9,bold,rgb(.7,.25,.08),8);
    line(client?"AI Görünürlük Raporu":"AI Gorunurluk Portfoy Ozeti",22,bold,rgb(.05,.12,.16),6);
    line(client?client.name:"Son taramasi bulunan musteriler",13,regular,rgb(.35,.44,.5),12);

    if(comparisonEvidenceUnavailable)paragraph("Kayitli AI yanitlari okunamadi; bu bolumun guncel durumu bilinmiyor. Asagidaki tarama kaydi bu eksigi gidermez.",9,bold);
    if(!completed.length){
      if(!evidenceRows.length)paragraph("Tamamlanmis tarama bulunamadi.");
    } else if(!clientId){
      const avg=Math.round(completed.reduce((a,x)=>a+Number(x.score),0)/completed.length);
      line("Musteri: "+completed.length+"    Ortalama skor: "+avg+"/100",11,bold,rgb(.08,.24,.31),12);
      line("Son gorunurluk sonuclari",14,bold,rgb(.05,.12,.16),7);
      for(const scan of completed){
        need(34);
        line((scan.clientName||"Musteri")+"    "+scan.score+"/100",10,bold,rgb(.04,.19,.28),2);
        const results=Array.isArray(scan.results)?scan.results:[];
        if(results.length)line(results.map(r=>(r.provider||"AI")+" "+(r.score??"-")+"/100").join("   "),8.5,regular,rgb(.38,.47,.52),5);
      }
      y-=6;
      paragraph("Detayli musteri raporu icin uygulamada tek bir musteri secin ve PDF raporunu yeniden indirin.",8,regular,rgb(.45,.52,.56));
    } else {
      const scan=completed[0];
      line("Kayitli tarama skoru: "+scan.score+"/100",14,bold,rgb(.04,.25,.36),8);
      const dt=new Date(scan.completedAt||scan.createdAt);
      line("Son tarama: "+dt.toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}),9,regular,rgb(.42,.5,.55),12);

      const results=Array.isArray(scan.results)?scan.results:[];
      line("Saglayici sonuclari",14,bold,rgb(.05,.12,.16),7);
      line(results.map(r=>(r.provider||"AI")+": "+(r.score??"-")+"/100").join("    "),10,bold,rgb(.08,.35,.48),12);

      const findings=[...new Set(results.flatMap(r=>Array.isArray(r.findings)?r.findings:[]).filter(Boolean))].slice(0,3);
      const recs=[...new Set(results.flatMap(r=>Array.isArray(r.recommendations)?r.recommendations:[]).filter(Boolean))].slice(0,4);

      line("Yonetici ozeti",14,bold,rgb(.05,.12,.16),7);
      paragraph("Bu bolum tarihli tarama kaydini ozetler; bugunku gorunurluk veya siralama kaniti degildir. Kayitli AI yanitlari varsa ayri bolumde gosterilir.",9);

      if(findings.length){
        line("En onemli bulgular",12,bold,rgb(.05,.12,.16),5);
        bullets(findings,3);
      }

      if(recs.length){
        line("Bizim uygulayacagimiz oncelikli isler",12,bold,rgb(.05,.12,.16),5);
        bullets(recs,4);
      }

      line("Musteriden gerekenler",12,bold,rgb(.05,.12,.16),5);
      bullets([
        "Web sitesi yonetim erisimi veya teknik ekip ile iletisim izni",
        "Google Isletme Profili icin gerekli yonetici yetkisi",
        "Adres, telefon, calisma saatleri, fiyat ve menu gibi gercek isletme bilgilerinin onayi"
      ],3);

      line("Sonraki adim",12,bold,rgb(.05,.12,.16),5);
      paragraph("Onaydan sonra uygulama gorevleri siraya alinir, gerekli duzenlemeler yapilir ve sonraki taramada skor degisimi ChatGPT, Gemini ve Perplexity uzerinde tekrar olculur.",9);
    }

    if(zeraReview){
      line("ZERA - Dijital kanallar ve Gemini kaynak kontrolu",13,bold,rgb(.05,.12,.16),8);
      paragraph("Kontrol tarihi: "+zeraReview.date+". Sorgu: "+zeraReview.query,9);
      if(zeraReview.reviewScope)paragraph(zeraReview.reviewScope,9);
      for(const item of [...zeraReview.findings,...zeraReview.geminiReview]){
        paragraph(item.title+" - "+item.status,10,bold);
        paragraph(item.observation,9);
        for(const source of item.sources)sourceLink(source.label,source.url);
        if(item.next)paragraph("Sonraki adim: "+item.next,8);
      }
    }

    if(evidenceRows.length){
      line("Kayitli AI yanitlari - kaynak ve dogrulama durumu",13,bold,rgb(.05,.12,.16),8);
      paragraph("Bu bolum gorunurluk skoru veya siralama olcumu degildir. Kaynak destegi yalnizca alintilanan bolume aittir; isletmenin onerildigini kanitlamaz.");
      for(const row of evidenceRows){
        paragraph("Sorgu: "+row.query,10,bold);
        const date=new Date(row.createdAt);
        if(Number.isFinite(date.getTime()))paragraph("Kayit: "+date.toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}),8);
        if(typeof row.pilotBrandMentioned==="boolean"){
          paragraph("Otomatik pilot olcumu - ucretsiz OpenRouter API sorgusu.",9,bold);
          paragraph(row.pilotBrandMentioned
            ?"Tam marka adi veya alan adi bu yanitta eslesti. Sonraki adim, eslesmeyi isletmenin resmi bir kaynagiyla dogrulamak."
            :"Bu yanitta tam marka adi veya alan adi eslesmedi. Sonraki adim, isletmenin resmi profilini dogrulamak ve baska markasiz sorgularla olcumu genisletmek.");
          paragraph("Arama sonuclari, haritalar ve sosyal profil icerigi bu sorguda incelenmedi.",8);
        }
        for(const result of row.results){
          const provider=result.provider==="openrouter"?"OpenRouter":result.provider;
          paragraph(provider+" - "+(result.supported?"Kaynak destekli bolum mevcut":"Dogrulanmamis AI yaniti"),9,bold);
          paragraph("AI yaniti (alinti): "+result.answer);
          if(result.supported){sourceLink("Kaynak",result.sourceUrl);paragraph("Desteklenen bolum: "+result.observation,8)}
        }
      }
    }

    need(28);
    line("AI Visibility - ChatGPT, Gemini ve Perplexity gorunurluk analizi",8,regular,rgb(.52,.59,.63),0);

    for(const [index,p] of pdf.getPages().entries()){
      p.drawLine({start:{x:M,y:51},end:{x:W-M,y:51},thickness:.5,color:rgb(.77,.84,.88)});
      p.drawText("AI Visibility | aivisibilityworks.com",{x:M,y:35,size:8,font:regular,color:rgb(.4,.5,.58)});
      p.drawText(`${index+1} / ${pdf.getPageCount()}`,{x:W-M-28,y:35,size:8,font:regular,color:rgb(.4,.5,.58)});
    }

    const bytes=await pdf.save();
    const filename="ai-visibility-"+tr(client?.name||"portfoy-ozeti").toLowerCase().replace(/[^a-z0-9]+/g,"-")+".pdf";
    return new Response(bytes,{headers:{
      "content-type":"application/pdf",
      "content-disposition":`attachment; filename="${filename}"`,
      "cache-control":"no-store"
    }});
}
