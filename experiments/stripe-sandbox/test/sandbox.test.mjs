import test from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import {SANDBOX_BANNER,prepareStripeSandbox} from '../src/sandbox.ts';

process.env.NODE_ENV='test';
const operation='2fc371ab-98b2-44fe-b40b-d348dc611922';
const sessionId='cs_test_fixtureOne';
const sessionUrl='https://checkout.stripe.com/c/pay/'+sessionId+'#fixture';
const secretKey=['sk','test','fixture0'.repeat(4)].join('_');
const webhookSecret=['whsec','0'.repeat(32)].join('_');
const config={enabled:true,returnOrigin:'http://127.0.0.1:3737',secretKey,webhookSecret};
const metadata={liza_flow:'sandbox-probe-v1',liza_operation:operation};
const ready={id:sessionId,object:'checkout.session',status:'open',payment_status:'unpaid',
 livemode:false,mode:'payment',currency:'eur',amount_total:100,client_reference_id:operation,metadata,url:sessionUrl};
const completed={...ready,status:'complete',payment_status:'paid',url:null};
const expected={operationId:operation,sessionId};

function offline(body=ready,status=200){
 const requests=[];
 const httpClient=Stripe.createFetchHttpClient(async (url,init)=>{
  requests.push({url:new URL(url),method:init.method,headers:new Headers(init.headers),fields:new URLSearchParams(init.body)});
  return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Request-Id':'req_fixture'}});
 });
 return {httpClient,requests};
}
function signed(httpClient,fields={},payload=completed){
 const event=JSON.stringify({
  id:'evt_fixtureCompleted',object:'event',livemode:false,type:'checkout.session.completed',data:{object:payload},...fields,
 });
 const sdk=new Stripe(secretKey,{httpClient,telemetry:false});
 return {body:Buffer.from(event),signature:sdk.webhooks.generateTestHeaderString({payload:event,secret:webhookSecret})};
}
test('disabled by default; no real key or non-loopback origin; SDK not called',()=>{
 const {httpClient,requests}=offline();
 assert.equal(prepareStripeSandbox({},httpClient),null);
 assert.throws(()=>prepareStripeSandbox(config),/offline transport/i);
 for(const bad of [
  {...config,secretKey:['sk','live','0'.repeat(32)].join('_')},
  {...config,secretKey:' '+secretKey},{...config,secretKey:undefined},
  {...config,returnOrigin:'https://example.invalid'},{...config,returnOrigin:'http://127.0.0.1:3737/test'},
  {...config,webhookSecret:undefined},
 ])assert.throws(()=>prepareStripeSandbox(bad,httpClient),/sandbox/i);
 process.env.NODE_ENV='production';
 try{assert.throws(()=>prepareStripeSandbox(config,httpClient),/sandbox/i)}
 finally{process.env.NODE_ENV='test'}
 assert.equal(requests.length,0);
});
test('official SDK serializes one fixed synthetic cart with banner and retry-safe identity',async()=>{
 const {httpClient,requests}=offline(),shell=prepareStripeSandbox(config,httpClient);
 await assert.rejects(()=>shell.createDiagnosticCheckout('customer@example.invalid'),/invalid/i);
 assert.equal(requests.length,0);
 const value=await shell.createDiagnosticCheckout(operation);
 assert.deepEqual(value,{sandbox:true,operationId:operation,sessionId,url:sessionUrl});
 await shell.createDiagnosticCheckout(operation);
 assert.equal(requests.length,2);
 for(const request of requests){
  assert.equal(request.url.origin,'https://api.stripe.com');assert.equal(request.url.pathname,'/v1/checkout/sessions');
  assert.equal(request.method,'POST');
  assert.equal(request.headers.get('Idempotency-Key'),'liza-sandbox:'+operation);
  assert.equal(request.headers.get('Stripe-Version'),'2026-12-16.endive');
  assert.equal(request.fields.get('mode'),'payment');assert.equal(request.fields.get('allowed_payment_method_types[0]'),'card');
  assert.equal(request.fields.get('line_items[0][price_data][unit_amount]'),'100');
  assert.equal(request.fields.get('line_items[0][price_data][currency]'),'eur');
  assert.equal(request.fields.get('custom_text[submit][message]'),SANDBOX_BANNER);
  assert.match(request.fields.get('success_url'),/^http:\/\/127\.0\.0\.1:3737\/sandbox-only\//);
  assert.equal(request.fields.get('client_reference_id'),operation);
  assert.equal(request.fields.has('customer_email'),false);
  assert.equal(request.fields.get('customer_creation'),'if_required');
 }
});
test('fail closed on Stripe live or incoherent response; never surface raw provider error',async()=>{
 for(const bad of [
  {...ready,livemode:true},{...ready,livemode:undefined},{...ready,id:'cs_live_fixture'},
  {...ready,url:'https://checkout.stripe.com.example.invalid/c/pay/'+sessionId},
  {...ready,url:'https://checkout.stripe.com/c/pay/cs_test_another'}, {...ready,amount_total:200},
 ]){
  const adapter=prepareStripeSandbox(config,offline(bad).httpClient);
  await assert.rejects(()=>adapter.createDiagnosticCheckout(operation),/sandbox/i);
 }
 const privateText='provider-error-only-offline';
 const broken=prepareStripeSandbox(config,offline({error:{type:'api_error',message:privateText}},500).httpClient);
 await assert.rejects(()=>broken.createDiagnosticCheckout(operation),error=>/sandbox/i.test(error.message)&&!JSON.stringify(error).includes(privateText)&&!error.message.includes(privateText));
});
test('official local signature verification returns only a verified offline diagnostic',()=>{
 const {httpClient,requests}=offline(),adapter=prepareStripeSandbox(config,httpClient);
 const valid=signed(httpClient);
 assert.deepEqual(adapter.verifyDiagnosticCompletion(valid.body,valid.signature,expected),{
  sandbox:true,verified:true,operationId:operation,sessionId,eventId:'evt_fixtureCompleted',
 });
 assert.throws(()=>adapter.verifyDiagnosticCompletion(valid.body,'not-a-signature',expected),/signature/i);
 for(const fixture of [
  signed(httpClient,{livemode:true}),signed(httpClient,{}, {...completed,livemode:true}),
  signed(httpClient,{}, {...completed,payment_status:'unpaid'}),signed(httpClient,{}, {...completed,currency:'usd'}),
  signed(httpClient,{type:'checkout.session.expired'}),
  signed(httpClient,{}, {...completed,metadata:{...metadata,liza_operation:'other'}}),
 ]){
  assert.throws(()=>adapter.verifyDiagnosticCompletion(fixture.body,fixture.signature,expected),/sandbox/i);
 }
 assert.throws(()=>adapter.verifyDiagnosticCompletion(valid.body,valid.signature,{...expected,sessionId:'cs_test_other'}),/sandbox/i);
 assert.equal(requests.length,0);
});
