import styles from './page.module.css';
import ZeraFirstCustomerTrial from '../../../../components/ZeraFirstCustomerTrial';
import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import {verifyClientToken} from '../../../../lib/admin-auth';
import {getDatabaseUrl} from '../../../../lib/db';
import {databasePool} from '../../../../lib/database-runtime';
import {buildZeraChannelReport,hasZeraChannelReportAccess,zeraInstagram} from '../../../../lib/zera-channel-report.mjs';

export const dynamic = 'force-dynamic';
export const metadata = {title:'ZERA Kanal Raporu',robots:{index:false,follow:false},referrer:'no-referrer'};

export default async function Page({searchParams}) {
  const store = await cookies();
  const session = await verifyClientToken(store.get('ai_client')?.value || '');
  const pilotId = process.env.ZERA_CHANNEL_REPORT_CLIENT_ID;
  if (!session?.clientId || session.clientId !== pilotId) notFound();

  let allowed = false;
  try {
    allowed = await hasZeraChannelReportAccess(databasePool(getDatabaseUrl()), session.clientId, pilotId);
  } catch {
    // Missing pilot storage or credentials leave the report inaccessible.
  }
  if (!allowed) notFound();

  const report = buildZeraChannelReport((await searchParams).profil||zeraInstagram);
  return <main className={styles.page}>
    <a className={styles.back} href="/musteri-panel">Müşteri paneli</a>
    <h1>ZERA · Dijital kanal raporu</h1>
    <p>ZERA pilotu için tarihli kaynak incelemesi.</p>
    <form className={styles.profile} method="get" action="/musteri-panel/rapor/zera">
      <label htmlFor="profil">ZERA Instagram profili</label>{' '}
      <input id="profil" name="profil" type="url" required defaultValue={report?.profileUrl || ''}/>{' '}
      <button type="submit">Raporu göster</button>
    </form>
    {!report && <p>Raporu açmak için ZERA’nın Instagram profil adresini girin.</p>}
    {report?.findings.map(item => <details key={item.id}>
      <summary><strong>{item.title}</strong><span className={styles.evidence}>{item.status}</span></summary>
      <p>{item.observation}</p>
      <p><strong>Kaynak tarihi</strong> {item.date}</p>
      <ul>{item.sources.map(itemSource=><li key={itemSource.url}><a href={itemSource.url} rel="noreferrer">{itemSource.label}</a></li>)}</ul>
      <p><strong>Onay sonrası istenecek bilgi</strong> {item.request}</p>
      <p><strong>Sonraki doğrulama</strong> {item.next}</p>
    </details>)}
    {report && <section aria-labelledby="gemini-review">
      <h2 id="gemini-review">Gemini yanıtının kaynak kontrolü</h2>
      <p>{report.date} · {report.query}</p>
      <p>{report.reviewScope}</p>
      <p><a href="/api/client-portal/report?download=1">Güncel PDF raporunu indir</a></p>
      {report.geminiReview.map(item=><details key={item.title}>
        <summary><strong>{item.title}</strong><span className={styles.evidence}>{item.status}</span></summary>
        <p>{item.observation}</p>
        <ul>{item.sources.map(itemSource=><li key={itemSource.url}><a href={itemSource.url} rel="noreferrer">{itemSource.label}</a></li>)}</ul>
      </details>)}
    </section>}
    {report && <ZeraFirstCustomerTrial findings={report.findings}/>}
  </main>;
}
