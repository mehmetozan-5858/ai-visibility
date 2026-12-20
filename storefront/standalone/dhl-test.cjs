'use strict';
const {readFile,stat}=require('node:fs/promises');
const ENDPOINT='https://api-sandbox.dhl.com/parcel/de/shipping/v2/orders?validate=true';
function testDhl({apiKey,accessToken,fetcher=fetch}){
 if(typeof apiKey!=='string'||!apiKey.trim()||typeof accessToken!=='string'||!accessToken.trim()||/[\r\n]/.test(apiKey+accessToken))throw Error('Customer sandbox API key and access token required');
 return {
 async validate(input){
 if(!input||typeof input.profile!=='string'||!Array.isArray(input.shipments)||input.shipments.length!==1)throw Error('Use one approved synthetic shipment fixture');
 const shipment=input.shipments[0];
 if(!shipment||typeof shipment.refNo!=='string'||!/^TEST-[A-Z0-9-]{3,30}$/.test(shipment.refNo)||!shipment.shipper||!shipment.consignee||!shipment.details)throw Error('Synthetic shipment reference and details required');
 const body=JSON.stringify(input);if(Buffer.byteLength(body)>32768)throw Error('Fixture too large');
 const r=await fetcher(ENDPOINT,{method:'POST',redirect:'error',headers:{'dhl-api-key':apiKey,Authorization:'Bearer '+accessToken,'Content-Type':'application/json','Accept':'application/json'},body,signal:AbortSignal.timeout(15000)});
 if(r.status!==200)throw Error('DHL sandbox validation rejected');
 const result=await r.json();
 const ok=s=>s&&(s.status??s.statusCode)===200;
 if(!ok(result.status)||!Array.isArray(result.items)||result.items.length!==1||!ok(result.items[0].sstatus)||result.items[0].label||result.items[0].returnLabel||result.items[0].shipmentNo)throw Error('DHL item validation not confirmed');
 return {validated:true,mode:'sandbox-validation-only'};
 }
 };
}
if(require.main===module)(async()=>{
 if(process.env.STORE_DHL_SANDBOX!=='true'||process.env.STORE_DHL_SYNTHETIC_ONLY!=='true')throw Error('Explicit sandbox and synthetic fixture confirmation required');
 const file=process.argv[2];if(!file||(await stat(file)).size>32768)throw Error('Provide synthetic shipment fixture');
 const carrier=testDhl({apiKey:process.env.STORE_DHL_API_KEY,accessToken:process.env.STORE_DHL_ACCESS_TOKEN});
 console.log(JSON.stringify(await carrier.validate(JSON.parse(await readFile(file,'utf8')))));
})().catch(()=>{console.error('DHL dry-run not verified');process.exitCode=1;});
module.exports={testDhl};
