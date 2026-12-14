export const zeraInstagram = 'https://www.instagram.com/zeraclothing.official/';
const checkedOn = '2026-12-13';
const maps = 'https://www.google.com/maps/search/?api=1&query=ZERA%20Clothing%20Wetzlar&query_place_id=ChIJNYnV-EJbvEcRQIfY_BcLu98';
const whatsapp = 'https://wa.me/4915756994308';
const shops = 'https://www.forum-wetzlar.de/shops/alle/';
const altstadt = 'https://www.wetzlar.de/tourismus/entdecken-und-erleben/einkaufen-in-wetzlar/index.php';
const source = (label,url) => ({label,url});
const instagram = source('ZERA Instagram profili',zeraInstagram);
const googleMaps = source('ZERA Clothing · Google Haritalar',maps);

const baseline = [
  ['website','Web sitesi','Teyit bekliyor','İşletmeye ait yayında bir web sitesi doğrulanmadı. ze-ra.de e-posta alan adı olarak doğrulandı; web sitesi olarak teyit bekliyor.','Varsa resmî URL','URL açılışını, işletme adı ve iletişim bilgilerini kontrol et.',[instagram]],
  ['google','Google görünürlüğü','Harita kaydı eşleşti','Google Haritalar kaydındaki ZERA Clothing adı, Wetzlarer Straße 47, 35584 Wetzlar-Naunheim adresi ve telefon, Instagram profiliyle eşleşiyor. Google sıralaması ölçülmedi.','İşletme Profili yönetim durumu ve randevu saatleri','Harita kaydındaki saatleri randevu kuralıyla karşılaştır.',[googleMaps,instagram]],
  ['social','Sosyal medya','Instagram doğrulandı','@zeraclothing.official hesabının kontrolü biyografi koduyla doğrulandı. Facebook, TikTok, Pinterest ve YouTube için işletmeye bağlanabilen resmî profil teyit edilmedi.','Varsa diğer resmî profil adresleri','Yalnızca ZERA tarafından doğrulanan profilleri ekle.',[instagram]],
  ['contact','İletişim','Adres ve kanallar eşleşti','Profil showroom ziyaretinde randevu istiyor ve sipariş için Instagram DM ile WhatsApp gösteriyor. WhatsApp hedefi ve Haritalar telefonu eşleşiyor.','Randevu saatleri ve tercih edilen iletişim yolu','Adres ve randevu bilgisini iki kanalda tutarlı göster.',[instagram,googleMaps,source('Instagram profilindeki WhatsApp hedefi',whatsapp)]],
  ['trust','Güven unsurları','Kısmi kanıt','Instagram’da müşteri geri bildirimi öne çıkanları ve Haritalar’da değerlendirmeler mevcut. İade, teslimat ve sipariş koşulları teyit bekliyor.','Yazılı iade, teslimat ve sipariş koşulları','Onaylı koşulları müşterinin siparişten önce göreceği yerde sun.',[instagram,googleMaps]],
  ['content','İçerik','Ürün içeriği görüldü','Profilde ürün ve koleksiyon gönderileri, Yeniler ve Kundenfeedback öne çıkanları var. Fiyat, beden, model kodu ve stok bilgisinin her üründe bulunduğu doğrulanmadı.','Bir ürün için fiyat, beden ve model kodu','Bir ürün içeriğinde bu alanları ve sipariş çağrısını birlikte göster.',[instagram,source('ZERA ürün gönderisi','https://www.instagram.com/zeraclothing.official/p/DgDNnQ8CLLA/')]],
  ['seo','Teknik SEO','Ölçülmedi','Resmî web sitesi doğrulanana kadar indeksleme, performans, sayfa başlıkları ve yapılandırılmış veri ölçümü açık. Instagram ve Haritalar işletme adı, adres ve telefon için karşılaştırılabilir.','Resmî site URL’si ve varsa Search Console raporu','URL doğrulanırsa indekslenebilirliği ve mobil performansı ölç.',[instagram,googleMaps]],
  ['conversion','Dönüşüm','İletişim yolu görüldü','Instagram biyografisi siparişi DM veya WhatsApp’a, showroom ziyaretini randevuya yönlendiriyor. Mesaj gönderimi ve sipariş tamamlama test edilmedi; dönüşüm oranı ölçülmedi.','Sipariş, ödeme, kargo ve randevu adımları','Mesaj göndermeden mobilde hedefi aç; tamamlanan siparişi ayrı ölç.',[instagram,source('Instagram profilindeki WhatsApp hedefi',whatsapp)]]
];

const geminiReview = [
  ['Altstadt ve FORUM konumu','Doğrulandı','Belediye, Altstadt’ta bağımsız butik ve uzman mağazaları, tren istasyonu yakınında FORUM’u doğruluyor. Mağaza yoğunluğu iddiası sayısal olarak ölçülmedi.',[source('Wetzlar Belediyesi · Alışveriş',altstadt)]],
  ['Silhöfer Straße, Eisenmarkt, Schillerplatz, Krämerstraße','Doğrulandı','Bu dört yer belediyenin Altstadt haritasında yer alıyor. Harita, yanıtta adı verilen mağazaları doğrulamıyor.',[source('Wetzlar Belediyesi · Kent haritası','https://wetzlar.de/medien/bindata/aktuelleDateien/2022/Stadtplan-A5-1-fach.pdf')]],
  ['Frauenzimmer Boutique ve La Strada','Doğrulanamadı','Silhöfer Straße’de Frauenzimmer adı ve Wetzlar’da La Strada moda mağazası için eşleşen güncel resmî kaynak bulunmadı. Silhöfer Straße 34’te Anne – NaturModen, yerel esnaf birliği tarafından listeleniyor.',[source('Altstadt Wetzlar e.V. · Anne NaturModen','https://www.altstadt-wetzlar.de/einkaufen/haendler/anne-naturmoden')]],
  ['Modehaus Kaps','Düzeltme','FORUM’un resmî kaydı işletmeyi Am Forum 1’de Sporthaus Kaps olarak listeliyor. Burada kadın ve erkek modası da satılıyor.',[source('FORUM · Sporthaus Kaps','https://www.forum-wetzlar.de/shops/sporthaus-kaps/')]],
  ['H&M','Düzeltme','H&M kendi mağaza bulucusunda Wetzlar şubesini FORUM yerine Herkules Center, Bahnhofstraße 19 adresinde gösteriyor.',[source('H&M · Wetzlar mağaza kaydı','https://www2.hm.com/de_de/customer-service/shopping-at-hm/store-locator/germany/wetzlar/herkules-center-wetzlar/de0044.html')]],
  ['ONLY, Vero Moda, Jack & Jones ve s.Oliver','Doğrulandı','FORUM’un resmî mağaza sayfalarında veya çalışma saatleri listesinde yer alıyor.',[source('FORUM · ONLY','https://www.forum-wetzlar.de/shops/only/'),source('FORUM · Vero Moda','https://www.forum-wetzlar.de/shops/vero-moda/'),source('FORUM · Jack & Jones','https://www.forum-wetzlar.de/shops/jack-jones/'),source('FORUM · Çalışma saatleri','https://www.forum-wetzlar.de/en/service/opening-hours/')]],
  ['Mango, Zara ve bağımsız konsept mağazaları','Teyit bekliyor','Mango ve Zara için güncel resmî FORUM şube kanıtı bulunmadı. Belediye bağımsız mağazaları genel olarak doğruluyor; belirli dekorasyon ve yaşam tarzı mağazaları bu yanıtta tanımlanmadı.',[source('FORUM · Mağaza dizini',shops),source('Wetzlar Belediyesi · Alışveriş',altstadt)]],
  ['ZERA Clothing','Yanıtta adı geçmedi','Gemini bu sorguda ZERA’yı anmadı. Instagram ve Haritalar kaydı mağazanın Naunheim’daki adresini destekliyor. Tek yanıt, sıralama veya genel görünürlük ölçümü sayılmaz.',[instagram,googleMaps]]
];
export function buildZeraChannelReport(profileUrl) {
  let url;
  try { url = new URL(profileUrl); } catch { return null; }
  if (url.origin !== 'https://www.instagram.com' || url.username || url.password ||
      !['/zeraclothing.official', '/zeraclothing.official/'].includes(url.pathname)) return null;

  return {
    profileUrl: zeraInstagram,
    date: checkedOn,
    query: 'Welche Modeboutiquen gibt es in Wetzlar?',
    reviewScope: 'Bu kaynak kontrolü yalnızca 13 Aralık 2026 saat 01.01’deki (TSİ) ilk Gemini yanıtına aittir. Sonraki yanıtlar bu kontrolü devralmaz.',
    findings: baseline.map(([id,title,status,observation,request,next,sources]) => ({
      id,title,status,observation,request,next,date:checkedOn,source:sources[0],sources
    })),
    geminiReview:geminiReview.map(([title,status,observation,sources])=>({title,status,observation,sources}))
  };
}

export async function hasZeraChannelReportAccess(pool, sessionClientId, configuredClientId) {
  if (!sessionClientId || sessionClientId !== configuredClientId ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(configuredClientId)) return false;
  const result = await pool.query(`
    SELECT EXISTS (
      SELECT 1 FROM public.clients c
      JOIN public.client_pilot_access p ON p.client_id = c.id
      WHERE c.id = $1 AND c.name = 'ZERA Clothing' AND c.plan = 'Pilot'
        AND c.status <> 'payment-review' AND p.revoked_at IS NULL AND p.expires_at > NOW()
    ) AS allowed`, [sessionClientId]);
  return result.rows[0]?.allowed === true;
}

// This public-source review is an optional appendix to an already authorized
// customer PDF. Keep downloaded and explicitly emailed copies on the same rule.
export function zeraAppendixForCustomerReport({clientId,client,access,configuredClientId}){
  return access?.allowed===true && access.kind==='pilot' && Boolean(configuredClientId) &&
    clientId===configuredClientId && client?.id===clientId &&
    client.name==='ZERA Clothing' && client.plan==='Pilot'
    ? buildZeraChannelReport(zeraInstagram) : null;
}
