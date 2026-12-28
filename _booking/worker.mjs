import {price,seatsById} from './public/plan.mjs'
import {checkout,pay,ready,dayBefore,send} from './integrations.mjs'

function check(ok,message='입력 내용을 확인해 주세요.',status=400){
 if(!ok)throw Object.assign(new Error(message),{status})
}
function db(e){
 const q=(sql,...args)=>args.length?e.DB.prepare(sql).bind(...args):e.DB.prepare(sql)
 return {q,one:(...p)=>q(...p).first(),all:async(...p)=>(await q(...p).all()).results,
  batch:(...a)=>e.DB.batch(a),run:async(...p)=>(await q(...p).run()).meta.changes}
}
const uid=()=>crypto.randomUUID().replaceAll('-','')
const seatOK=id=>typeof id==='string'&&Object.hasOwn(seatsById,id)
const publicOrder='SELECT o.id,o.concert,o.seats,o.status,o.cancel_request,o.amount,s.title,s.start,s.policy FROM orders o JOIN shows s ON o.concert=s.id '
const canOpen=(e,s)=>ready(e)&&s?.start>Date.now()&&s.opened===1
const reviewMsg='결제 결과를 확인 중입니다. 다시 결제하지 마시고 매장에 문의해 주세요.'
async function expire(e,now){
 const {batch,q}=db(e)
 await batch(q("DELETE FROM seats WHERE booking IN (SELECT id FROM orders WHERE status='holding' AND expires<=?)",now),
  q("UPDATE orders SET status='expired',name='',phone='' WHERE status='holding' AND expires<=?",now))
}
async function throttle(e,req,action){
 const {one}=db(e)
 const id=action+':'+(req.headers.get('CF-Connecting-IP')||'local')
 const now=Date.now()
 const row=await one('INSERT INTO limits VALUES(?,?,1) ON CONFLICT(id) DO UPDATE SET n=CASE WHEN until<? THEN 1 ELSE n+1 END, until=CASE WHEN until<? THEN excluded.until ELSE until END RETURNING n',id,now+60000,now,now)
 check(row.n<=10,'잠시 후 다시 시도해 주세요.',429)
}
async function confirm(e,r,s,ctx){
 const {q,batch}=db(e),now=Date.now(),due=dayBefore(s.start)
 const jobs=[q("INSERT INTO notices(booking,kind,due) VALUES(?,'receipt',?)",r.id,now)]
 if(due>now)jobs.push(q("INSERT INTO notices(booking,kind,due) VALUES(?,'reminder',?)",r.id,due))
 await batch(q("UPDATE orders SET status='paid',paid_at=? WHERE id=? AND status='applying'",now,r.id),...jobs)
 ctx.waitUntil(deliver(e,now,r.id))
 return {paid:true}
}
export async function deliver(e,now=Date.now(),id=null){
 const {all,run}=db(e)
 const due=await all(`SELECT o.id,o.mode,o.phone,o.ticket,o.amount,o.seats,s.title,s.start,n.kind
 FROM notices n JOIN orders o ON o.id=n.booking JOIN shows s ON s.id=o.concert
 WHERE n.state='queued' AND n.due<=? AND o.status='paid' AND s.start>? AND o.mode=? AND (? IS NULL OR o.id=?)
 ORDER BY n.due LIMIT 12`,now,now,e.MODE??'',id,id)
 for(const r of due){
  const got=await run("UPDATE notices SET state='sending' WHERE booking=? AND kind=? AND state='queued' AND EXISTS(SELECT 1 FROM orders WHERE id=? AND status='paid')",r.id,r.kind,r.id)
  if(!got)continue
  let ref=null,state='unknown'
  try{ref=await send(e,r);state=ref==='simulation'?'simulated':ref?'accepted':'failed'}catch{}
  await run('UPDATE notices SET state=?,ref=? WHERE booking=? AND kind=?',state,ref,r.id,r.kind)
 }
}
export async function tick(e,now=Date.now()){
 const {run}=db(e)
 await expire(e,now)
 await run('DELETE FROM limits WHERE until<?',now)
 await run("DELETE FROM orders WHERE status='expired' AND expires<?",now-86400000)
 await deliver(e,now)
}
function guest(b){
 check(typeof b.name==='string'&&b.name.trim().length>0&&b.name.length<=24&&!/[\x00-\x1f]/.test(b.name))
 check(typeof b.phone==='string'&&/^(010\d{8}|01[16789]\d{7,8})$/.test(b.phone))
 return [b.name.trim().normalize('NFC'),b.phone]
}
async function admin(e,b){
 const {all,one,run,q,batch}=db(e)
 const id=b.concert
 if(b.action==='dashboard'){
  const shows=await all('SELECT * FROM shows ORDER BY start DESC')
  const active=shows.find(s=>s.id===id)||shows[0]
  return {shows,active,ready:!!ready(e),mode:e.MODE||'closed',
   rows:await all("SELECT id,name,phone,seats,created,amount,status,payment,cancel_request,paid_at FROM orders WHERE concert=? AND status!='expired' ORDER BY created DESC",active.id),
   held:(await all('SELECT seat FROM seats WHERE booking IS NULL AND concert=?',active.id)).map(v=>v.seat),
   notices:await all('SELECT n.* FROM notices n JOIN orders o ON n.booking=o.id WHERE o.concert=?',active.id)}
 }
 if(b.action==='save'){
  const key=id||uid()
  check([b.title,b.subtitle,b.description,b.policy].every(x=>typeof x==='string'&&x.trim()&&x.length<=1500)&&new TextEncoder().encode(b.title).length<=64&&b.subtitle.length<=90&&Number.isSafeInteger(b.start)&&b.start>Date.now())
  const fields=[b.title,b.subtitle,b.description,b.start,b.policy]
  if(id)check(await run("UPDATE shows SET title=?,subtitle=?,description=?,start=?,policy=? WHERE id=? AND opened=0 AND NOT EXISTS (SELECT 1 FROM orders WHERE concert=? AND status NOT IN ('expired','cancelled'))",...fields,key,key),'예매를 닫고 유효한 예약이 없는 공연만 수정할 수 있습니다.',409)
  else await run('INSERT INTO shows(title,subtitle,description,start,policy,id) VALUES(?,?,?,?,?,?)',...fields,key)
  return {concert:key}
 }
 if(b.action==='sale'){
  const s=await one('SELECT * FROM shows WHERE id=?',id)
  check(s&&(!b.open||(ready(e)&&s.start>Date.now()&&s.policy)),'공연 일시, 취소 규정, 결제 및 발송 설정을 확인해 주세요.')
  await run('UPDATE shows SET opened=? WHERE id=?',b.open?1:0,id)
 }else if(b.action==='block'){
  check(seatOK(b.seat))
  if(b.hold)await run('INSERT INTO seats VALUES(?,?,NULL)',id,b.seat)
  else await run('DELETE FROM seats WHERE concert=? AND seat=? AND booking IS NULL',id,b.seat)
 }else if(b.action==='retry'){
  check(await run("UPDATE notices SET state='queued' WHERE booking=? AND kind=? AND state='failed' AND EXISTS(SELECT 1 FROM orders WHERE id=? AND status='paid')",b.id,b.kind,b.id),'명시적으로 거절된 요청만 재시도할 수 있습니다.')
 }else if(b.action==='refund'){
  const r=await one('SELECT * FROM orders WHERE id=?',b.id)
  check(ready(e)&&r?.mode===e.MODE&&r.status==='paid'&&r.amount===b.amount,'예약 상태를 다시 확인해 주세요.',409)
  check(await run("UPDATE orders SET status='refunding' WHERE id=? AND status='paid'",r.id),'처리 중입니다.',409)
  const ok=e.MODE==='demo'||await pay(e,r,true).catch(()=>false)
  check(ok,'환불 결과 확인이 필요합니다. 좌석은 유지됩니다.',409)
  await batch(q("UPDATE orders SET status='cancelled' WHERE id=?",r.id),q('DELETE FROM seats WHERE booking=?',r.id),
   q("UPDATE notices SET state='skipped' WHERE booking=? AND state='queued'",r.id))
 }else check(false)
 return {ok:true}
}
async function route(req,e,ctx){
 const {one,all,run,q,batch}=db(e)
 const url=new URL(req.url),now=Date.now()
 if(e.MODE==='live'||e.MODE==='sandbox')check(e.ORIGIN===url.origin,'등록된 예매 주소를 이용해 주세요.',403)
 if(req.method==='GET'){
  const shows=await all('SELECT * FROM shows WHERE start>? OR start=0 ORDER BY start ASC',now)
  const s=shows.find(x=>x.id===url.searchParams.get('concert'))||shows.find(x=>canOpen(e,x))||shows[0]
  const occupied=s?await all("SELECT seat FROM seats LEFT JOIN orders ON booking=orders.id WHERE seats.concert=? AND (booking IS NULL OR status!='holding' OR expires>?)",s.id,now):[]
  return {shows,concert:s?.id,busy:occupied.map(r=>r.seat),open:!!canOpen(e,s),mode:e.MODE||'closed',privacy:e.PRIVACY_URL}
 }
 check(req.method==='POST'&&req.headers.get('origin')===url.origin&&req.headers.get('content-type')==='application/json','잘못된 요청입니다.',403)
 const raw=await req.text();check(raw.length<=16000)
 const b=JSON.parse(raw),a=b.action
 if(!['hold','apply','list','ticket','request'].includes(a)){
  if(!e.ADMIN_TOKEN||e.ADMIN_TOKEN.length<24||req.headers.get('authorization')!=='Bearer '+e.ADMIN_TOKEN){
   await throttle(e,req,'admin');check(false,'관리자 인증이 필요합니다.',401)
  }
  await expire(e,now)
  return admin(e,b)
 }
 await throttle(e,req,a)
 if(a==='list')return all(publicOrder+"WHERE o.name=? AND o.phone=? AND o.status IN ('paid','refunding') AND s.start>? ORDER BY s.start",...guest(b),now-86400000)
 if(a==='ticket'||a==='request'){
  check(typeof b.ticket==='string'&&b.ticket.length===32)
  const r=await one(publicOrder+"WHERE o.ticket=? AND o.status='paid' AND s.start>?",b.ticket,now-86400000)
  check(r,'유효한 예약을 찾지 못했습니다.',404)
  if(a==='request'){
   check(r.start>now,'공연 시작 후에는 매장에 문의해 주세요.')
   await run("UPDATE orders SET cancel_request=1 WHERE id=? AND status='paid'",r.id)
   return {ok:true}
  }
  return [r]
 }
 check(ready(e),'예매 준비 중입니다.',503)
 if(a==='hold'){
  const [name,phone]=guest(b),ids=b.seats
  check(b.agree===true&&Array.isArray(ids)&&ids.length>=1&&ids.length<=4&&new Set(ids).size===ids.length&&ids.every(seatOK))
  await expire(e,now)
  const s=await one('SELECT * FROM shows WHERE id=?',b.concert)
  check(canOpen(e,s),'예매가 마감되었습니다.',409)
  check(b.start===s.start&&b.policy===s.policy&&b.title===s.title,'공연 정보가 변경되었습니다. 새로고침 후 다시 예약해 주세요.',409)
  const id=uid(),ticket=uid(),amount=price(ids),seats=ids.sort().join(',')
  await batch(q(`INSERT INTO orders(id,concert,name,phone,seats,amount,created,expires,status,mode,ticket)
   SELECT ?,id,?,?,?,?,?,?,'holding',?,? FROM shows WHERE id=? AND opened=1 AND start=? AND policy=? AND title=?`,
   id,name,phone,seats,amount,now,Math.min(s.start,now+600000),e.MODE,ticket,s.id,s.start,s.policy,s.title),
   ...ids.map(x=>q('INSERT INTO seats VALUES(?,?,?)',s.id,x,id)))
  return {id,ticket,...(e.MODE==='demo'?{}:checkout(e,{id,concert:s.id,amount,seats},s))}
 }
 check(typeof b.id==='string'&&typeof b.ticket==='string')
 const r=await one('SELECT * FROM orders WHERE id=? AND ticket=?',b.id,b.ticket)
 check(r&&r.mode===e.MODE,'주문 정보를 찾을 수 없습니다.',404)
 if(r.status==='paid')return {paid:true}
 check(r.status==='holding'&&r.expires>now,r.status==='holding'||r.status==='expired'?'좌석 확보 시간이 지났습니다. 다시 예매해 주세요.':reviewMsg,409)
 const payment=e.MODE==='demo'?r.id:b.paymentId
 check(typeof payment==='string'&&payment.length>0&&payment.length<=50)
 check(await run("UPDATE orders SET status='applying', payment=? WHERE id=? AND status='holding' AND expires>?",payment,r.id,Date.now()),reviewMsg,409)
 r.payment=payment
 if(e.MODE!=='demo'&&!await pay(e,r).catch(()=>false)){
  await run("UPDATE orders SET status='review' WHERE id=?",r.id)
  check(false,reviewMsg,409)
 }
 return confirm(e,r,await one('SELECT * FROM shows WHERE id=?',r.concert),ctx)
}
export default {
 async fetch(req,e,ctx){
  const url=new URL(req.url)
  if(url.pathname==='/availability'){
   const live=e.MODE==='live'&&ready(e)&&url.origin===e.ORIGIN
   const available=live&&!!await db(e).one('SELECT 1 FROM shows WHERE opened=1 AND start>? LIMIT 1',Date.now())
   return Response.json({available:!!available},{headers:{'Access-Control-Allow-Origin':'https://las2023.com','Cache-Control':'no-store'}})
  }
  if(url.pathname!=='/api'){
   const asset=await e.ASSETS.fetch(req)
   const out=new Response(asset.body,asset)
   out.headers.set('Referrer-Policy','no-referrer')
   out.headers.set('X-Frame-Options','DENY')
   out.headers.set('X-Content-Type-Options','nosniff')
   return out
  }
  const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private,no-store'}})
  try{return reply(await route(req,e,ctx))}
  catch(err){
   if(err.status)return reply({error:err.message},err.status)
   if(/UNIQUE|FOREIGN KEY/.test(err.message))return reply({error:'이미 처리된 요청이거나 좌석이 변경되었습니다.'},409)
   return reply({error:'처리 결과를 확인할 수 없습니다. 예약 내역을 먼저 확인해 주세요.'},500)
  }
 },
 async scheduled(_,e){await tick(e)}
}
