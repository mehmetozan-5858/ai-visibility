import {test} from 'node:test';
import assert from 'node:assert/strict';
import {testDhl} from './dhl-test.cjs';
test('DHL validation is sandbox-only and cannot create a shipment',async()=>{
 const fixture={profile:'SYNTHETIC',shipments:[{refNo:'TEST-ABC',shipper:{name1:'Synthetic sender'},consignee:{name1:'Synthetic recipient'},details:{weight:{uom:'kg',value:1}}}]};
 let calls=0;
 const carrier=testDhl({apiKey:'synthetic-key',accessToken:'synthetic-token',fetcher:async(url,options)=>{
 calls++;assert.equal(url,'https://api-sandbox.dhl.com/parcel/de/shipping/v2/orders?validate=true');assert.equal(options.redirect,'error');assert.equal(options.method,'POST');assert.deepEqual(JSON.parse(options.body),fixture);
 return Response.json({status:{status:200},items:[{sstatus:{status:200}}]});
 }});
 await assert.rejects(carrier.validate({...fixture,shipments:[{...fixture.shipments[0],refNo:'REAL'}]}));
 assert.deepEqual(await carrier.validate(fixture),{validated:true,mode:'sandbox-validation-only'});assert.equal(calls,1);
 const invalid=testDhl({apiKey:'synthetic',accessToken:'synthetic',fetcher:async()=>Response.json({status:{status:200},items:[{sstatus:{status:400}}]})});
 await assert.rejects(invalid.validate(fixture));
 const label=testDhl({apiKey:'synthetic',accessToken:'synthetic',fetcher:async()=>Response.json({status:{status:200},items:[{sstatus:{status:200},label:{b64:'unexpected'}}]})});
 await assert.rejects(label.validate(fixture));
});
