import Stripe from 'stripe';

export const SANDBOX_BANNER='SOLO PRUEBAS: no se cobra dinero ni se entregan cosméticos. Usa datos de prueba.';
const FLOW='sandbox-probe-v1';
const CURRENCY='eur';
const AMOUNT=100;
const testKey=/^(?:sk|rk)_test_[A-Za-z0-9]{16,192}$/;
const signingKey=/^whsec_[A-Za-z0-9]{16,192}$/;
const operationFormat=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sessionFormat=/^cs_test_[A-Za-z0-9]{1,128}$/;
const eventFormat=/^evt_[A-Za-z0-9]{1,128}$/;
const loopback=/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/;

type Config={
 enabled?:boolean;
 secretKey?:string;
 webhookSecret?:string;
 returnOrigin?:string;
};
type Expected={operationId:string,sessionId:string};
type DiagnosticCheckout=Expected&{sandbox:true,url:string};
type DiagnosticReceipt=Expected&{sandbox:true,verified:true,eventId:string};

function checkOperation(operationId:string){
 if(typeof operationId!=='string'||!operationFormat.test(operationId))
  throw Error('Invalid sandbox diagnostic operation ID.');
}

function isSandboxSession(value:Stripe.Checkout.Session,operationId:string,expectedId?:string){
 return !!value&&typeof value==='object'&&value.object==='checkout.session'&&value.livemode===false&&value.mode==='payment'&&
  sessionFormat.test(value.id)&&(!expectedId||value.id===expectedId)&&
  value.currency===CURRENCY&&value.amount_total===AMOUNT&&value.client_reference_id===operationId&&
  value.metadata?.liza_flow===FLOW&&value.metadata?.liza_operation===operationId;
}

function checkoutUrl(value:Stripe.Checkout.Session){
 if(!value.url)return null;
 try{
  const url=new URL(value.url);
  return url.origin==='https://checkout.stripe.com'&&!url.username&&!url.password&&
   url.pathname==='/c/pay/'+value.id&&!url.search?url.href:null;
 }catch{return null}
}

/** An unmounted diagnostic. There is deliberately no fulfillment, order storage or HTTP route. */
export function prepareStripeSandbox(config:Config,offlineTransport?:Stripe.HttpClient){
 if(config.enabled!==true)return null;
 const env=process.env.NODE_ENV;
 if(env!=='development'&&env!=='test')throw Error('Stripe sandbox is disabled outside local development.');
 if(env==='test'&&!offlineTransport)throw Error('Stripe sandbox tests require an offline transport.');
 if(env!=='test'&&offlineTransport)throw Error('Stripe sandbox transport overrides are for tests only.');
 const {secretKey,webhookSecret,returnOrigin}=config;
 if(typeof secretKey!=='string'||!testKey.test(secretKey)||typeof webhookSecret!=='string'||!signingKey.test(webhookSecret)||
  typeof returnOrigin!=='string'||!loopback.test(returnOrigin)||Number(returnOrigin.split(':').at(-1))>65535)
  throw Error('Stripe sandbox requires test keys and an explicit loopback return origin.');
 const signingSecret=webhookSecret, callbackOrigin=returnOrigin;
 const stripe=new Stripe(secretKey,{httpClient:offlineTransport,telemetry:false,timeout:6000,maxNetworkRetries:0});

 async function createDiagnosticCheckout(operationId:string):Promise<DiagnosticCheckout>{
  checkOperation(operationId);
  let session:Stripe.Checkout.Session;
  try{
   session=await stripe.checkout.sessions.create({
    mode:'payment',ui_mode:'hosted_page',locale:'es',allowed_payment_method_types:['card'],customer_creation:'if_required',
    success_url:callbackOrigin+'/sandbox-only/finished',
    cancel_url:callbackOrigin+'/sandbox-only/cancelled',
    client_reference_id:operationId,
    metadata:{liza_flow:FLOW,liza_operation:operationId},
    line_items:[{quantity:1,price_data:{currency:CURRENCY,unit_amount:AMOUNT,
      product_data:{name:'La Liza | Artículo sintético sin entrega',description:SANDBOX_BANNER}}}],
    custom_text:{submit:{message:SANDBOX_BANNER}},
   },{idempotencyKey:'liza-sandbox:'+operationId});
  }catch{throw Error('Stripe sandbox checkout did not complete its diagnostic request.')}
  const url=isSandboxSession(session,operationId)&&session.status==='open'&&session.payment_status==='unpaid'?checkoutUrl(session):null;
  if(!url)throw Error('Stripe did not confirm an open sandbox session for this diagnostic.');
  return {sandbox:true,operationId,sessionId:session.id,url};
 }

 function verifyDiagnosticCompletion(raw:Buffer,signature:string,expected:Expected):DiagnosticReceipt{
  checkOperation(expected.operationId);
  if(!sessionFormat.test(expected.sessionId))throw Error('Invalid sandbox session ID.');
  if(!Buffer.isBuffer(raw)||raw.length===0||raw.length>65536||typeof signature!=='string'||signature.length>4096)
   throw Error('Invalid Stripe sandbox signature input.');
  let event:Stripe.Event;
  try{event=stripe.webhooks.constructEvent(raw,signature,signingSecret)}
  catch{throw Error('Invalid Stripe sandbox signature.')}
  if(!event||event.livemode!==false||event.type!=='checkout.session.completed'||!eventFormat.test(event.id))
   throw Error('Not a Stripe sandbox completion.');
  const session=event.data?.object;
  if(!session||!isSandboxSession(session,expected.operationId,expected.sessionId)||
   session.status!=='complete'||session.payment_status!=='paid')
   throw Error('Stripe sandbox completion did not match the diagnostic session.');
  return {sandbox:true,verified:true,operationId:expected.operationId,sessionId:expected.sessionId,eventId:event.id};
 }

 return Object.freeze({createDiagnosticCheckout,verifyDiagnosticCompletion});
}
