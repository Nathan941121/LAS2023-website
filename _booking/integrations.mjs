export const dateKR = ms => new Date(ms+32400000).toISOString().slice(0,16).replace('T',' ')
export const dayBefore = ms => Date.parse(dateKR(ms).slice(0,10)+'T18:00:00+09:00')-86400000
export function ready(e) {
 if(e.MODE==='demo') return true
 return e.ADMIN_TOKEN?.length>=24 && ['sandbox','live'].includes(e.MODE) && e.ORIGIN?.startsWith('https://') &&
  ['NPAY_CLIENT_ID','NPAY_CHAIN_ID','NPAY_SECRET','ADMIN_TOKEN'].every(k=>e[k]) &&
  ['taxable','exempt'].includes(e.TAX) && (e.MODE==='sandbox'||['NHN_APP','NHN_SECRET','NHN_SENDER','NHN_RECEIPT','NHN_REMINDER','PRIVACY_URL'].every(k=>e[k])&&e.PRIVACY_URL.startsWith('https://'))
}
function tax(e,n) {
 return {taxScopeAmount:e.TAX==='taxable'?n:0,taxExScopeAmount:e.TAX==='exempt'?n:0}
}
export function checkout(e,r,show){
 const ids=r.seats.split(',')
 return {
  sdk:{mode:e.MODE==='live'?'production':'development',clientId:e.NPAY_CLIENT_ID,chainId:e.NPAY_CHAIN_ID},
  order:{merchantPayKey:r.id,productName:show.title,productCount:ids.length,totalPayAmount:r.amount,...tax(e,r.amount),
   returnUrl:e.ORIGIN+'/?order='+r.id,
   productItems:ids.map(id=>({categoryType:'PLAY',categoryId:'TICKET',uid:r.concert+'-'+id,name:show.title+' '+id,payReferrer:'ETC',count:1}))}
 }
}
export async function pay(e,r,refund=false){
 if(!ready(e)||r.mode!==e.MODE||e.MODE==='demo')throw Error('payment configuration')
 const host=e.MODE==='live'?'pay.paygate.naver.com':'dev-pay.paygate.naver.com'
 const route=refund?'v1/cancel':'v2.2/apply/payment'
 const data={paymentId:r.payment}
 if(refund)Object.assign(data,{cancelAmount:r.amount,cancelReason:'공연 예매 취소',cancelRequester:2,expectedRestAmount:0,...tax(e,r.amount)})
 const response=await fetch('https://'+host+'/naverpay-partner/naverpay/payments/'+route,{
  method:'POST',headers:{'X-Naver-Client-Id':e.NPAY_CLIENT_ID,'X-Naver-Client-Secret':e.NPAY_SECRET,
   'X-NaverPay-Chain-Id':e.NPAY_CHAIN_ID,'X-NaverPay-Idempotency-Key':(refund?'cancel-':'apply-')+r.id},
  body:new URLSearchParams(data),signal:AbortSignal.timeout(20000)})
 const {code,body}=await response.json()
 if(!response.ok||code!=='Success'||body?.paymentId!==r.payment)return false
 if(refund)return body.taxScopeRestAmount===0&&body.taxExScopeRestAmount===0&&
   body.taxScopeAmount+body.taxExScopeAmount===r.amount
 const d=body.detail
 return d?.admissionState==='SUCCESS'&&d.paymentId===r.payment&&d.merchantPayKey===r.id&&d.totalPayAmount===r.amount&&
  d.taxScopeAmount===tax(e,r.amount).taxScopeAmount&&d.taxExScopeAmount===tax(e,r.amount).taxExScopeAmount
}
export async function send(e,r){
 if(r.mode!==e.MODE||!ready(e))throw Error('messaging configuration')
 if(e.MODE!=='live')return 'simulation'
 const endpoint='https://kakaotalk-bizmessage.api.nhncloudservice.com/alimtalk/v2.3/appkeys/'+e.NHN_APP+'/messages'
 const response=await fetch(endpoint,{method:'POST',signal:AbortSignal.timeout(10000),
  headers:{'Content-Type':'application/json;charset=UTF-8','X-Secret-Key':e.NHN_SECRET,
   'X-NC-API-IDEMPOTENCY-KEY':r.id+'-'+r.kind},
  body:JSON.stringify({senderKey:e.NHN_SENDER,templateCode:r.kind==='receipt'?e.NHN_RECEIPT:e.NHN_REMINDER,
   recipientList:[{recipientNo:r.phone,templateParameter:{title:r.title,date:dateKR(r.start),seats:r.seats,
    amount:r.amount.toLocaleString('ko-KR'),ticket:e.ORIGIN+'/#ticket='+r.ticket},resendParameter:{isResend:false}}]})})
 const j=await response.json()
 if(response.ok&&j.header?.isSuccessful&&j.message?.sendResults?.[0]?.resultCode===0&&j.message?.requestId)return j.message.requestId
 if(j.header?.isSuccessful===false||j.message?.sendResults?.[0]?.resultCode>0)return null
 throw Error('delivery unknown')
}
