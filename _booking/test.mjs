import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {database} from './local.mjs'
import worker,{tick,deliver} from './worker.mjs'
import {dayBefore,dateKR} from './integrations.mjs'
import {seatsById,price} from './public/plan.mjs'

const site='https://tickets.example.org',concert='newyear',start=Date.now()+4*86400000
const guest={name:'예약테스트',phone:'01000000000'}
const base={title:'테스트 공연',policy:'테스트용',start,...guest,agree:true,concert,seats:['A1','F1','H1','J4']}
const info={title:'테스트 공연',subtitle:'온라인 테스트',description:'모의 예매',policy:'테스트용',start}
async function setup(settings={}){
 const DB=database()
 const env={DB,MODE:'demo',ADMIN_TOKEN:crypto.randomUUID(),...settings}
 const call=async (action,data={},authorized=false,status=200)=>{
  const headers={'Content-Type':'application/json',origin:site}
  if(authorized)headers.Authorization='Bearer '+env.ADMIN_TOKEN
  const pending=[]
  const req=new Request(site+'/api'+(action?'':'?concert='+concert),action?{method:'POST',headers,body:JSON.stringify({action,...data})}:{})
  const response=await worker.fetch(req,env,{waitUntil:promise=>pending.push(promise)})
  await Promise.all(pending)
  const val=await response.json()
  assert.equal(response.status,status,action+' '+(val.error||''))
  return val
 }
 const admin=(action,v={},status)=>call(action,{concert,...v},true,status)
 const hold=opts=>call('hold',{...base,...opts})
 const apply=(r,status)=>call('apply',{id:r.id,ticket:r.ticket,paymentId:r.id},false,status)
 await admin('save',info)
 await admin('sale',{open:true})
 return {call,admin,hold,apply,env,sql:DB.sql}
}
test('seat inventory and server pricing',()=>{
 assert.deepEqual([0,1,2,3].map(n=>Object.values(seatsById).filter(i=>i===n).length),[26,4,17,4])
 assert.equal(price(Object.keys(seatsById)),1712000)
 assert.equal(price(base.seats),138000)
})
test('simultaneous bookings are atomic, expired holds can be reused',async()=>{
 const {hold,env,call,admin}=await setup()
 const req=await Promise.all([call('hold',base),call('hold',{...base,seats:['B1','A1']},false,409)])
 assert.equal(req.length,2)
 assert.deepEqual((await call()).busy.sort(),base.seats)
 assert.equal((await admin('dashboard')).rows.length,1)
 await tick(env,Date.now()+601000)
 assert.deepEqual((await call()).busy,[])
 await call('apply',req[0],false,409)
 await hold()
})
test('privacy and access, invalid seats, agreement and max quantity',async()=>{
 const {call,hold,apply}=await setup()
 for(const seats of [['I1'],[],['A1','A1'],[...base.seats,'A2']])await call('hold',{...base,seats},false,400)
 await call('hold',{...base,agree:false},false,400)
 await call('dashboard',{},false,401)
 const r=await hold({amount:1})
 await call('apply',{id:r.id,ticket:'wrong'},false,404)
 await apply(r)
 const list=await call('list',guest)
 assert.equal(list[0].amount,138000)
 for(const key of ['phone','name','payment','ticket'])assert.ok(!(key in list[0]))
 assert.deepEqual(await call('list',{...guest,phone:'01000000001'}),[])
 assert.deepEqual(await call('list',{...guest,name:'다른이름'}),[])
 assert.equal((await call('ticket',{ticket:r.ticket}))[0].seats,base.seats.join(','))
 await call('request',{ticket:'0'.repeat(32)},false,404)
 await call('request',{ticket:r.ticket})
 assert.equal((await call('list',guest))[0].cancel_request,1)
})
test('block, reopen, close, isolate inventory per concert',async()=>{
 const {admin,call,hold}=await setup()
 await admin('block',{seat:'F1',hold:true})
 await call('hold',base,false,409)
 await admin('block',{seat:'F1',hold:false})
 await hold()
 await admin('sale',{open:false})
 await call('hold',{...base,seats:['E2']},false,409)
 await admin('save',info,409)
 const s=await admin('save',{...info,concert:''})
 await admin('sale',{...s,open:true})
 await hold(s)
 assert.equal((await admin('dashboard',s)).rows.length,1)
})
test('two notices, no duplicate scheduling, KST clock, late sale and refunds',async()=>{
 const {hold,apply,admin,call,env}=await setup()
 const r=await hold()
 await apply(r);await apply(r)
 assert.equal(dateKR(dayBefore(Date.parse('2027-01-01T17:00:00+09:00'))),'2026-12-31 18:00')
 let d=await admin('dashboard')
 assert.equal(d.notices.length,2)
 assert.equal(d.notices.find(n=>n.kind==='receipt').state,'simulated')
 assert.equal(d.notices.find(n=>n.kind==='reminder').state,'queued')
 await tick(env,dayBefore(start))
 d=await admin('dashboard')
 assert.ok(d.notices.every(n=>n.state==='simulated'))
 await admin('refund',{id:r.id,amount:138000})
 await admin('refund',{id:r.id,amount:138000},409)
 assert.deepEqual(await call('list',guest),[])
 assert.deepEqual((await call()).busy,[])
 const late=Date.now()+600000,s=await admin('save',{...info,start:late,concert:''})
 await admin('sale',{...s,open:true})
 await apply(await hold({...s,start:late}))
 assert.equal((await admin('dashboard',s)).notices.length,1)
})
function live(){
 return {MODE:'live',ORIGIN:site,PRIVACY_URL:site+'/privacy',TAX:'taxable',
 ...Object.fromEntries(['NPAY_CLIENT_ID','NPAY_CHAIN_ID','NPAY_SECRET','NHN_APP','NHN_SECRET','NHN_SENDER','NHN_RECEIPT','NHN_REMINDER'].map(k=>[k,'mock']))}
}
function mocked(t,callback){
 const original=globalThis.fetch
 globalThis.fetch=callback
 t.after(()=>{globalThis.fetch=original})
}
function success(id,amount=138000){
 return Response.json({code:'Success',body:{paymentId:id,detail:{paymentId:id,merchantPayKey:id,totalPayAmount:amount,admissionState:'SUCCESS',taxScopeAmount:amount,taxExScopeAmount:0}}})
}
test('sandbox settings incomplete fail closed; uncertain or mismatched approval keeps seats',async t=>{
 const {call,admin,hold,apply,env}=await setup(live())
 env.NPAY_SECRET=''
 assert.equal((await call()).open,false)
 await call('hold',base,false,503)
 env.NPAY_SECRET='mock'
 const r=await hold()
 assert.equal(r.order.totalPayAmount,138000)
 assert.equal(r.order.productItems.length,4)
 mocked(t,async()=>success(r.id,1))
 await apply(r,409)
 await tick(env,Date.now()+86400000)
 assert.equal((await admin('dashboard')).rows[0].status,'review')
 assert.equal((await call()).busy.length,4)
 assert.equal((await admin('dashboard')).notices.length,0)
})
test('simulated external services verify callback, receipt, reminder, full refund and retry protection',async t=>{
 const {hold,apply,env,admin,call}=await setup(live())
 const r=await hold()
 const log=[]
 mocked(t,async(url,opts)=>{
  log.push(url)
  if(url.endsWith('/payment'))return success(r.id)
  if(url.endsWith('/cancel'))return Response.json({code:'Success',body:{paymentId:r.id,taxScopeRestAmount:0,taxExScopeRestAmount:0,taxScopeAmount:138000,taxExScopeAmount:0}})
  assert.equal(JSON.parse(opts.body).recipientList[0].templateParameter.ticket,site+'/#ticket='+r.ticket)
  return Response.json({header:{isSuccessful:true},message:{requestId:'mock',sendResults:[{resultCode:0}]}})
 })
 await apply(r);await apply(r)
 await Promise.all([deliver(env,dayBefore(start)),deliver(env,dayBefore(start))])
 assert.equal(log.filter(x=>x.endsWith('/messages')).length,2)
 assert.equal((await admin('dashboard')).notices.filter(n=>n.state==='accepted').length,2)
 await admin('refund',{id:r.id,amount:138000})
 assert.equal(log.length,4);assert.deepEqual((await call()).busy,[])
})
test('failed refund never releases seats or triggers reminders',async t=>{
 const {hold,apply,env,admin,call}=await setup(live())
 const r=await hold()
 mocked(t,async url=>{if(url.endsWith('/payment'))return success(r.id);throw Error('timeout')})
 await apply(r);await admin('refund',{id:r.id,amount:138000},409)
 await tick(env,dayBefore(start))
 const d=await admin('dashboard')
 assert.equal(d.rows[0].status,'refunding')
 assert.equal(d.notices.find(n=>n.kind==='receipt').state,'unknown')
 assert.equal(d.notices.find(n=>n.kind==='reminder').state,'queued')
 assert.equal((await call()).busy.length,4)
})
test('refunded reservations skip reminders',async()=>{
 const {hold,apply,admin,env}=await setup()
 const r=await hold();await apply(r)
 await admin('refund',{id:r.id,amount:138000})
 await tick(env,dayBefore(start))
 assert.equal((await admin('dashboard')).notices.find(n=>n.kind==='reminder').state,'skipped')
})
test('browser seat maps, phone formatting and markup hooks',()=>{
 const html=readFileSync('public/index.html','utf8'),js=readFileSync('public/client.mjs','utf8')
 const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
 assert.equal(new Set(ids).size,ids.length)
 for(const [,id] of js.matchAll(/el\('([a-zA-Z]+)'\)/g))assert.ok(ids.includes(id)||id==='agreement',id)
 const {formatPhone,ticketMap}=new Function('seatsById','types',js.slice(js.indexOf('function formatPhone'),js.indexOf('const el=id'))+';return {formatPhone,ticketMap}')(seatsById,Array.from({length:4},()=>[0,0,'#test']))
 assert.equal(formatPhone('010'),'010-');assert.equal(formatPhone('0101234'),'010-1234-')
 assert.equal(formatPhone('010-1234-5678'),'010-1234-5678')
 for(const id of Object.keys(seatsById))assert.equal(ticketMap([id]).split('#e4e5e7').length,51)
})
test('Event link is gated by live config and an open upcoming show',async()=>{
 const {env,admin}=await setup(live())
 const available=async()=> (await (await worker.fetch(new Request(site+'/availability'),env,{})).json()).available
 assert.equal(await available(),true)
 env.MODE='sandbox';assert.equal(await available(),false)
 env.MODE='live';await admin('sale',{open:false});assert.equal(await available(),false)
})
test('stale terms, other origins, limit repeated requests and keep credentials private',async()=>{
 const {env,call}=await setup(live())
 await call('hold',{...base,policy:'변경 전'},false,409)
 const res=await worker.fetch(new Request(site+'/api',{method:'POST',headers:{origin:'https://unrelated.example.org','Content-Type':'application/json'},body:'{}'}),env,{})
 assert.equal(res.status,403)
 assert.ok(!JSON.stringify(await call()).includes(env.ADMIN_TOKEN))
 for(let i=0;i<10;i++)await call('list',guest)
 await call('list',guest,false,429)
})
test('notification rejection can be retried but successful requests cannot',async t=>{
 const {env,hold,admin,apply}=await setup(live())
 const r=await hold()
 mocked(t,async url=>url.endsWith('/payment')?success(r.id):Response.json({header:{isSuccessful:false}}))
 await apply(r)
 assert.equal((await admin('dashboard')).notices.find(n=>n.kind==='receipt').state,'failed')
 await admin('retry',{id:r.id,kind:'receipt'})
 globalThis.fetch=async()=>Response.json({header:{isSuccessful:true},message:{requestId:'mock',sendResults:[{resultCode:0}]}})
 await tick(env)
 await admin('retry',{id:r.id,kind:'receipt'},400)
})
