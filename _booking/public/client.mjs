import {types,plan,seatsById,price} from './plan.mjs'
function draw(){
 el('map').replaceChildren()
 for(let row in plan){if(row==='J')el('map').insertAdjacentHTML('beforeend','<h3 class="upper">2층 가죽 쿠션석</h3>')
 const line=document.createElement('div');line.className=row==='J'?'row balcony':'row'
 for(let n=1;n<=plan[row].length;n++){
 if(plan[row][n-1]==='-')continue
 const s=row+n,b=document.createElement('button')
 b.textContent=s;b.style.gridColumn=row==='J'?n:n>2?n+1:n
 const [kind,cost,color]=types[seatsById[s]]
 b.style.setProperty('--chair',color);b.title=s+' '+kind+' '+money([s])
 if(row<'E'&&n>2)b.style.transform='translateY('+('ABCD'.indexOf(row)*10)+'px)'
 b.disabled=!state.open||busy.includes(s);b.setAttribute('aria-label',b.title);b.dataset.seat=s;b.setAttribute('aria-pressed',selected.includes(s))
 if(selected.includes(s))b.className='picked'
 b.onclick=()=>{el('notice').textContent=state.mode==='live'?'':'테스트용 정보만 입력해 주세요.'
 if(selected.includes(s))selected=selected.filter(x=>x!==s)
 else if(selected.length<4)selected.push(s)
 else return el('notice').textContent='최대 4매까지 선택할 수 있습니다.'
 draw();el('map').querySelector('[data-seat="'+s+'"]').focus({preventScroll:true})}
 line.append(b)}
 el('map').append(line)}
 el('chosen').textContent=selected.join(', ')||'없음';el('qty').textContent=selected.length+'매';el('total').textContent=money(selected)
 const quick=el('quick');quick.hidden=!selected.length
 quick.querySelector('span').textContent=selected.join(', ')
 quick.querySelector('strong').textContent=selected.length+'매 / '+money(selected)
}
function show(t,h){el('title').textContent=t;el('body').innerHTML=h;el('modal').showModal();el('modal').scrollTop=0}
function formatPhone(value,deleting=false){
 const digits=value.replace(/\D/g,'').slice(0,11)
 const split=digits.length===10&&!digits.startsWith('010')?6:7
 const cut=n=>digits.length>n||(!deleting&&digits.length===n)?'-':''
 return digits.slice(0,3)+cut(3)+digits.slice(3,split)+cut(split)+digits.slice(split)
}
function bindPhone(phone){
 phone.oninput=e=>{
  if(e.isComposing)return
  const raw=phone.value,pos=phone.selectionStart??raw.length
  const count=raw.slice(0,pos).replace(/\D/g,'').length
  const deleting=(e.inputType||'').startsWith('delete')
  const value=formatPhone(raw,deleting)
  let cursor=0,n=0
  while(cursor<value.length&&n<count)if(value[cursor++]!=='-')n++
  if(!deleting&&value[cursor]==='-')cursor++
  phone.value=value
  phone.setSelectionRange(cursor,cursor)
 }
}
function cleanPhone(v){return v.replace(/[\s-]/g,'')}
function ticketMap(ids){
 const owned=new Set(ids)
 let out='<svg class="ticketMap" role="img" aria-label="전체 51석 중 내 좌석 '+ids.join(', ')+'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 522" width="360" height="522" font-family="Apple SD Gothic Neo, sans-serif" text-anchor="middle">'
 function box(x,y,w,h,c,r=7){out+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>'}
 function text(x,y,v,c='#373534',size=14,weight=500){out+='<text x="'+x+'" y="'+y+'" fill="'+c+'" font-size="'+size+'" font-weight="'+weight+'">'+v+'</text>'}
 box(0,0,360,522,'#faf9f7',14)
 text(180,26,'LAS2023   /   예약 좌석표','#665f5d',14)
 text(180,56,'내 좌석   '+ids.join('  '),'#242322',19,700)
 box(20,72,320,31,'#302e2d')
 text(180,93,'무대   |   STAGE','#fff',14)
 text(62,125,'창가');text(133,125,'통로');text(250,125,'음반장 쪽')
 box(115,136,36,301,'#f0eeea')
 text(180,464,'2층 가죽 쿠션석','#504b49',14,600)
 for(const id of Object.keys(seatsById)){
 const i=id.charCodeAt(0)-65,j=Number(id[1])-1,hit=owned.has(id)
 const x=i===9?89+j*48:20+j*47+(j>=2?47:0)
 const y=i===9?476:136+i*34+(i<4&&j>=2?i*7:0)
 box(x,y,38,28,hit?types[seatsById[id]][2]:'#e4e5e7')
 box(x+5,y+23,28,2,hit?'#ffffff55':'#d4d6d9',1)
 text(x+19,y+18,id,hit?'#ffffff':'#73777d',hit?15:13,hit?700:500)
 }
 return out+'</svg>'
}
const el=id=>document.getElementById(id)
const money=ids=>price(ids).toLocaleString('ko-KR')+'원'
const date=ms=>ms?new Date(ms+32400000).toISOString().slice(0,16).replace('T',' '):'일시 미정'
const service='도착하시면 키오스크에서 1인당 음료 한 잔을 고른 뒤 예약한 좌석에 앉아 주세요. 별도 검표는 없습니다.'
let selected=[],busy=[],state={},concert,adminKey='',dashboard,category='전체'
const params=new URLSearchParams(location.search)
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
const linkKey=new URLSearchParams(location.hash.slice(1)).get('ticket')
let current=params.get('concert')||''
history.replaceState(null,'',current?'/?concert='+encodeURIComponent(current):'/')
const remember=id=>'las-ticket-'+id
function message(title,info){
 show(title,'<p class="copy"></p>')
 el('body').firstChild.textContent=info
}
function fail(err){message('확인이 필요합니다',err.message)}
function button(label,fn,cls='primary'){
 const b=document.createElement('button');b.textContent=label;b.className=cls
 b.onclick=async()=>{b.disabled=true;try{await fn()}catch(err){fail(err)}finally{b.disabled=false}}
 return b
}
async function api(action,data={},auth=false){
 const headers={'Content-Type':'application/json'}
 if(auth)headers.Authorization='Bearer '+adminKey
 const res=await fetch(action?'/api':'/api?concert='+encodeURIComponent(current),action?{method:'POST',headers,body:JSON.stringify({...data,action})}:{cache:'no-store'})
 const result=await res.json()
 if(!res.ok)throw Error(result.error||'잠시 후 다시 시도해 주세요.')
 return result
}
function options(input,shows,id){
 input.replaceChildren(...shows.map(s=>new Option(s.title+' / '+date(s.start),s.id,false,s.id===id)))
}
async function refresh(){
 const requested=current
 const next=await api()
 if(current!==requested)return
 state=next;current=state.concert||'';concert=state.shows.find(s=>s.id===current)
 busy=state.busy;selected=selected.filter(x=>!busy.includes(x))
 el('switch').hidden=state.shows.length<2
 options(el('concert'),state.shows,current)
 document.querySelector('h1').textContent=concert?.title||'공연 준비 중'
 document.querySelector('section div').textContent=concert?.subtitle||'LAS2023'
 document.querySelector('.meta span').lastChild.nodeType===3&&document.querySelector('.meta span').lastChild.remove()
 document.querySelector('.meta span').append(date(concert?.start))
 document.title=(concert?.title||'공연 예매')+' | LAS2023'
 const status=state.open?(busy.length===51?'잔여석 없음':state.mode==='live'?'예매 중':'테스트 예매'):'예매 준비 중'
 document.querySelector('aside small').textContent=status
 el('notice').textContent=state.open?(state.mode==='live'?'': '테스트 전용입니다. 실제 개인정보를 입력하지 마세요.'):'현재 예매를 받지 않습니다.'
 document.querySelectorAll('[data-action]').forEach(b=>{b.disabled=!state.open||busy.length===51;b.textContent=b.disabled?status:'예약하기'})
 draw()
}
el('concert').onchange=e=>{location.assign('/?concert='+encodeURIComponent(e.target.value))}
el('close').onclick=()=>el('modal').close()
el('intro').onclick=()=>message(concert?.title||'공연 준비 중',[concert?.description,date(concert?.start),'울산 울주군 소야정길 75, LAS2023',service,concert?.policy].filter(Boolean).join('\n\n'))
el('mine').onclick=()=>details(false)
document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>details(true))
function details(book,prior={}){
 if(book&&!selected.length){el('notice').textContent='좌석을 먼저 선택해 주세요.';el('map').scrollIntoView({block:'center'});return}
 const seats=[...selected]
 show(book?'예약자 정보':'내 예약 조회','<p class="copy"></p><form><label>예약자 이름<input name="guest" autocomplete="name" maxlength="24" required></label><label>휴대폰 번호<input type="tel" inputmode="numeric" autocomplete="tel-national" name="phone" required placeholder="010-1234-5678"></label><div id="agreement"></div><button class="primary">확인</button></form>')
 const f=el('body').querySelector('form'),{guest,phone}=f.elements
 el('body').firstChild.textContent=book?[concert.title,date(concert.start),seats.join(', ')+' / '+money(seats),concert.policy].join('\n'):'예약 시 입력한 이름과 휴대폰 번호를 입력해 주세요.'
 guest.value=prior.name||'';phone.value=formatPhone(prior.phone||'');bindPhone(phone)
 if(book){
  el('agreement').innerHTML='<label><input type="checkbox" required>예약 관리 및 알림톡 발송을 위한 이름과 연락처 수집에 동의합니다.</label>'
  if(state.privacy?.startsWith('https://')){
   const a=document.createElement('a');a.href=state.privacy;a.target='_blank';a.rel='noopener noreferrer';a.textContent='개인정보 처리 안내';el('agreement').prepend(a)
  }
 }
 if(state.mode!=='live')el('agreement').append('시범 운영 중입니다. 테스트용 정보만 사용하세요.')
 f.onsubmit=async ev=>{
  ev.preventDefault()
  const person={name:guest.value.trim(),phone:cleanPhone(phone.value)}
  if(!person.name)return guest.focus()
  if(!/^(010\d{8}|01[16789]\d{7,8})$/.test(person.phone)){
   phone.setCustomValidity('휴대폰 번호를 확인해 주세요.');phone.reportValidity();phone.addEventListener('input',()=>phone.setCustomValidity(''),{once:true});return
  }
  if(!book){try{tickets(await api('list',person))}catch(e){fail(e)}return}
  message('예약 확인',[concert.title,date(concert.start),person.name+' / '+formatPhone(person.phone),seats.join(', ')+' / '+money(seats),'결제는 10분 이내에 완료해 주세요.'].join('\n'))
  el('body').append(button('정보 수정',()=>details(true,person),'link'),button(state.mode==='demo'?'모의 결제':'네이버페이 결제',async()=>{
   if(state.mode!=='demo'&&!window.Naver?.Pay)await new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://nsp.pay.naver.com/sdk/js/naverpay.min.js';script.onload=resolve;script.onerror=()=>reject(Error('결제창을 불러올 수 없습니다.'));document.head.append(script)
   })
   let order
   try{order=await api('hold',{...person,seats,concert:current,agree:true,title:concert.title,start:concert.start,policy:concert.policy})}
   catch(e){await refresh();throw e}
   localStorage.setItem(remember(order.id),order.ticket)
   selected=[]
   if(state.mode==='demo')await finish(order.id,order.ticket)
   else{
    message('결제 진행 중','결제창에서 결제를 완료해 주세요. 중단한 경우 10분 안에 좌석이 자동으로 해제됩니다.')
    window.Naver.Pay.create(order.sdk).open(order.order)
   }
  }))
 }
}
function tickets(rows,key){
 if(!rows.length)return message('내 예약','일치하는 예약이 없습니다.')
 show('내 예약','<p class="sub">'+service+'</p>')
 for(const r of rows){
  const item=document.createElement('div'),token=key||localStorage.getItem(remember(r.id))
  item.innerHTML='<hr><h3></h3><p class="copy"></p>'+ticketMap(r.seats.split(','))
  item.querySelector('h3').textContent=r.title
  item.querySelector('p').textContent=date(r.start)+' / '+r.amount.toLocaleString('ko-KR')+'원\n'+r.policy
  if(r.status==='refunding'||r.cancel_request)item.append('취소 처리 확인 중')
  else if(token&&r.start>Date.now())item.append(button('취소 요청',()=>{
   message('취소 요청',r.seats+' 좌석의 취소를 요청합니다. 관리자가 확인한 후 환불 처리됩니다.')
   el('body').append(button('돌아가기',()=>tickets(rows,key),'link'),button('요청 접수',async()=>{
    await api('request',{ticket:token});message('취소 요청 접수','환불이 완료되면 예약 목록에서 제외됩니다.')
   }))
  },'link'))
  else if(!token)item.append('취소는 예약 알림톡의 내 좌석 링크에서 요청해 주세요.')
  el('body').append(item)
 }
}
async function finish(id,ticket,paymentId){
 await api('apply',{id,ticket,paymentId})
 tickets(await api('ticket',{ticket}),ticket)
 await refresh()
}
async function start(){
 await refresh()
 if(linkKey)tickets(await api('ticket',{ticket:linkKey}),linkKey)
 if(params.has('order')){
  const id=params.get('order')
  if(params.get('resultCode')==='Success')await finish(id,localStorage.getItem(remember(id)),params.get('paymentId'))
  else message('결제 미완료','결제가 완료되지 않았습니다. 임시 확보된 좌석은 10분 이내에 해제됩니다.')
 }
}
const staff=(action,data={})=>api(action,{concert:dashboard?.active.id,...data},true)
el('admin').onclick=()=>{
 show('관리자 로그인','<form><label>관리자 키<input type="password" required autocomplete="off"></label><button class="primary">로그인</button></form>')
 el('body').querySelector('form').onsubmit=async ev=>{
  ev.preventDefault()
  adminKey=ev.target.querySelector('input').value
  try{await loadDesk();el('modal').close();el('body').replaceChildren();window.scrollTo(0,0)}
  catch(err){adminKey='';fail(err)}
 }
}
el('exit').onclick=()=>location.reload()
el('pick').onchange=()=>loadDesk(el('pick').value).catch(fail)
el('reload').onclick=()=>loadDesk().catch(fail)
el('edit').onclick=()=>editShow(dashboard.active)
el('create').onclick=()=>editShow({})
el('search').oninput=listPeople
el('toggle').onclick=()=>operation(dashboard.active.opened?'예매 중지':'예매 시작',dashboard.active.title,'sale',{open:!dashboard.active.opened})
function operation(title,info,action,body){
 const concert=dashboard.active.id
 message(title,info)
 el('body').append(button('돌아가기',()=>el('modal').close(),'link'),button(title,async()=>{
  await staff(action,{...body,concert});el('modal').close();await loadDesk(concert)
 }))
}
function editShow(s){
 show(s.id?'공연 수정':'공연 등록','<form><label>공연명<input name="heading" required maxlength="45"></label><label>부제<input name="subtitle" required maxlength="90"></label><label>공연 일시 (한국 시간)<input type="datetime-local" name="date" required></label><label>공연 소개<textarea name="description" required maxlength="1500"></textarea></label><label>취소 및 환불 안내<textarea name="policy" required maxlength="1500"></textarea></label><button class="primary">저장</button></form>')
 const form=el('body').querySelector('form'),f=form.elements
 f.heading.value=s.title||''
 if(s.start)f.date.value=date(s.start).replace(' ','T')
 for(const k of ['description','policy','subtitle'])f[k].value=s[k]||''
 form.onsubmit=async ev=>{
  ev.preventDefault()
  const data=Object.fromEntries(new FormData(form))
  try{
   const result=await staff('save',{...data,concert:s.id||'',title:data.heading,start:Date.parse(data.date+':00+09:00')})
   el('modal').close();await loadDesk(result.concert)
  }catch(err){let errBox=form.querySelector('p')||document.createElement('p');errBox.textContent=err.message;form.append(errBox)}
 }
}
const names={holding:'결제 대기',applying:'승인 중',review:'결제 확인 필요',paid:'예약 확정',refunding:'환불 확인 필요',cancelled:'취소 완료'}
const statusOf=r=>r.status==='paid'&&r.cancel_request?'취소 요청':names[r.status]
function matches(){
 const norm=t=>t.replace(/[\s-]/g,'').toUpperCase()
 const q=norm(el('search').value)
 return dashboard.rows.filter(r=>(category==='전체'||statusOf(r)===category)&&[r.name,r.phone,r.seats,r.id].some(x=>norm(x).includes(q)))
}
function listPeople(){
 const people=el('people');people.replaceChildren()
 const rows=matches()
 el('csv').disabled=!rows.length
 if(!rows.length)people.textContent='해당하는 예약이 없습니다.'
 for(const r of rows){
  const b=button('',()=>inspect(r),'')
  b.innerHTML='<b></b><span></span><span></span>'
  b.firstChild.textContent=r.name+' / '+statusOf(r)
  b.children[1].textContent=formatPhone(r.phone)+' / '+date(r.created)
  b.lastChild.textContent=r.seats+' / '+money(r.seats.split(','))
  people.append(b)
 }
}
function inspect(r){
 message(statusOf(r),[r.name+' / '+formatPhone(r.phone),r.seats+' / '+money(r.seats.split(',')),'주문번호 '+r.id,r.payment?'결제번호 '+r.payment:''].join('\n'))
 const panel=el('body')
 const states={queued:'대기',sending:'전송 중',failed:'거절',unknown:'결과 확인 필요',simulated:'모의 처리',skipped:'발송 제외',accepted:'접수'}
 for(const n of dashboard.notices.filter(n=>n.booking===r.id)){
  const p=document.createElement('p');p.className='sub'
  p.textContent=(n.kind==='receipt'?'예약 확정':'전날 관람 안내')+' / '+states[n.state]+' / '+date(n.due)+(n.ref&&n.state==='accepted'?' / '+n.ref:'')
  panel.append(p)
  if(n.state==='failed'&&r.status==='paid')panel.append(button('거절된 요청 재시도',()=>operation('발송 재시도',p.textContent,'retry',{id:r.id,kind:n.kind}),'link'))
 }
 if(r.status==='paid')panel.append(button('전액 환불 및 취소',()=>operation('전액 환불 및 취소',r.name+' / '+r.seats+' / '+money(r.seats.split(','))+'\n공연 취소 규정과 금액을 확인하세요. 환불이 완료되면 좌석이 다시 열립니다.','refund',{id:r.id,amount:r.amount})))
 panel.insertAdjacentHTML('beforeend',ticketMap(r.seats.split(',')))
}
async function loadDesk(id=dashboard?.active.id||current){
 const data=await staff('dashboard',{concert:id})
 if(dashboard?.active.id!==data.active.id){el('search').value='';category='전체'}
 dashboard=data
 const {active,shows,rows,held}=data
 el('desk').hidden=false;document.body.classList.add('managing')
 options(el('pick'),shows,active.id)
 el('mode').textContent=({closed:'설정 대기',live:'실결제',demo:'모의 결제',sandbox:'네이버페이 테스트'})[data.mode]
 document.querySelector('#desk h2').textContent=active.title
 const opened=active.opened&&active.start>Date.now()&&data.ready
 el('state').textContent=(opened?'예매 진행 중':'예매 중지')+' / 보류 '+held.length+'석'
 el('toggle').textContent=active.opened?'예매 중지':'예매 시작'
 const paid=rows.filter(r=>r.status==='paid').flatMap(r=>r.seats.split(','))
 const occupied=rows.filter(r=>r.status!=='cancelled')
 const count=occupied.flatMap(r=>r.seats.split(',')).length
 el('counts').innerHTML=[paid.length+' / 51석',(51-held.length-count)+'석',money(paid),rows.filter(r=>r.status==='paid'&&r.cancel_request).length+'건'].map((v,i)=>'<div><span>'+['확정 좌석','판매 가능','확정 금액','취소 요청'][i]+'</span><strong>'+v+'</strong></div>').join('')
 el('filters').replaceChildren()
 for(const k of new Set(['전체',...rows.map(statusOf),category])){
  el('filters').append(button(k,()=>{category=k;listPeople();for(const b of el('filters').children)b.classList.toggle('active',b.textContent===k)},category===k?'active':''))
 }
 listPeople()
 const floor=el('floor');floor.replaceChildren()
 for(const [seat,t] of Object.entries(seatsById)){
  const r=occupied.find(o=>o.seats.split(',').includes(seat)),hold=held.includes(seat)
  if(seat==='J1')floor.insertAdjacentHTML('beforeend','<strong>2층</strong>')
  const n=+seat[1],b=button(seat,()=>r?inspect(r):operation(hold?'보류 해제':'판매 보류',seat+' 좌석','block',{seat,hold:!hold}),'chair')
  b.style.gridColumn=seat[0]==='J'?n+2:n>2?n+1:n
  if(r){b.style.background=types[t][2];b.style.color='white'}
  if(hold)b.insertAdjacentHTML('beforeend','<em>×</em>')
  b.title=seat+' / '+(r?statusOf(r):hold?'보류':'판매 가능')
  floor.append(b)
 }
}
el('csv').onclick=()=>{
 const cell=v=>'"'+String(v).replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"'
 const data=[['이름','연락처','좌석','매수','금액(원)','상태','예약 시각','주문번호'],...matches().map(r=>[r.name,formatPhone(r.phone),r.seats,r.seats.split(',').length,r.amount,statusOf(r),date(r.created),r.id])]
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\uFEFF'+data.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
 a.download='LAS2023-reservations.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
start().catch(fail)
setInterval(()=>{
 if(document.hidden||el('modal').open)return
 if(adminKey&&el('desk').hidden===false&&!el('people').contains(document.activeElement))loadDesk().catch(fail)
 else if(!adminKey&&current)refresh().catch(()=>{el('notice').textContent='새 좌석 정보를 가져오지 못했습니다. 다시 확인해 주세요.'})
},30000)
