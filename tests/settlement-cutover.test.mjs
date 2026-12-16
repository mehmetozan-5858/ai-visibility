import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHmac} from 'node:crypto'
const code=name=>fs.readFileSync(new URL('../lib/'+name,import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace(/export /g,'')
const env={env:{CUSTOMER_SETTLEMENT_PROOF_ENABLED:'true'}}
const id='11111111-1111-4111-8111-111111111111'
const account={client:{id,status:'active'},payments:[{status:'paid'}]}
test('only a verified payment or an existing bank grant opens the paid portal',async()=>{
 for(const [bank,proof,allowed] of [[false,false,false],[true,false,true],[false,true,true]]){
  let refunded=false
  const pool={query:async(sql,args)=>{
   assert.equal(args[0],id)
   if(sql.includes('preexisting_bank_access_20261216')){
    assert.match(sql,/p.id=g.payment_id AND p.client_id=g.client_id/)
    assert.ok(sql.includes("p.status='paid'"))
    return {rows:bank&&!refunded?[{}]:[]}
   }
   if(sql.includes('verified_customer_settlements')){
    assert.match(sql,/e.entity_id=s.transaction_id/)
    assert.match(sql,/e.payment_id=s.payment_id/)
    assert.ok(sql.includes("p.status='paid'"))
    return {rows:proof&&!refunded?[{}]:[]}
   }
   return {rows:[]}
  }}
  const access=new Function('process','databasePool','getDatabaseUrl','initializeSchema',code('customer-settlement-proof.mjs')+'\n'+code('pilot-access.js')+';return customerAccess')(env,()=>pool,()=>'offline',async()=>{})
  assert.equal((await access(account)).allowed,allowed)
  assert.equal((await access({...account,client:{id,status:'payment-review'}})).allowed,false)
  assert.equal((await access({...account,payments:Array.from({length:20},()=>({status:'pending'}))})).allowed,allowed)
  refunded=true
  assert.equal((await access({...account,payments:[{status:'refunded'}]})).allowed,false)
 }
})
test('signed synthetic checkout requires exact customer, currency and full final amount',async()=>{
 const crypto=await import('node:crypto')
 const api=new Function('createHmac','timingSafeEqual','randomUUID',code('paddle-live.js')+';return {verifyPaddleLiveSignature,normalizePaddleLiveEvent,applyTransaction}')(crypto.createHmac,crypto.timingSafeEqual,crypto.randomUUID)
 const pid='22222222-2222-4222-8222-222222222222'
 const totals={subtotal:'11900',discount:'0',tax:'0',total:'11900',credit:'0',credit_to_balance:'0',balance:'0',grand_total:'11900',currency_code:'EUR'}
 const event={event_id:'evt_offline',event_type:'transaction.completed',occurred_at:new Date().toISOString(),data:{id:'txn_offline',status:'completed',currency_code:'EUR',custom_data:{client_id:id,payment_id:pid},items:[{quantity:1,price:{tax_mode:'internal',unit_price:{currency_code:'EUR',amount:'11900'}}}],details:{totals}}}
 const raw=JSON.stringify(event),ts=Math.floor(Date.now()/1000),key=crypto.randomUUID()
 const signature='ts='+ts+';h1='+createHmac('sha256',key).update(ts+':'+raw).digest('hex')
 assert.equal(api.verifyPaddleLiveSignature(raw,signature,key),true)
 assert.equal(api.verifyPaddleLiveSignature(raw+' ',signature,key),false)
 const tx={query:async(sql,args)=>({rows:args[0]===pid&&args[1]===id?[{id:pid,client_id:id,setup_amount:119,monthly_amount:0,currency:'EUR',status:'pending'}]:[]})}
 const item=api.normalizePaddleLiveEvent(event)
 assert.equal((await api.applyTransaction(tx,item)).paymentChanged,true)
 assert.equal((await api.applyTransaction(tx,{...item,clientId:pid})).linked,false)
 for(const bad of [{grand_total:'0'},{currency_code:'TRY'},{balance:'100'}]){
  const changed=structuredClone(item);Object.assign(changed.data.details.totals,bad)
  assert.equal((await api.applyTransaction(tx,changed)).linked,false)
 }
})
