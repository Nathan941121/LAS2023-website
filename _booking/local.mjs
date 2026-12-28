import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {pathToFileURL} from 'node:url'
import worker,{tick} from './worker.mjs'
export function database(path=':memory:'){
 const sql=new DatabaseSync(path)
 sql.exec('PRAGMA foreign_keys = ON')
 sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
 return {sql,prepare(query){
  const stmt=sql.prepare(query)
  let args=[]
  return {bind(...params){args=params;return this},first:()=>stmt.get(...args),
   all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})}
 },batch(items){
  sql.exec('BEGIN IMMEDIATE')
  try{const result=items.map(a=>a.run());sql.exec('COMMIT');return result}
  catch(e){sql.exec('ROLLBACK');throw e}
 }}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const host='127.0.0.1:4178'
 const env={MODE:'demo',DB:database('demo.sqlite'),ADMIN_TOKEN:crypto.randomUUID(),
  ASSETS:{fetch(req){
   const path=new URL(req.url).pathname.replace(/^\/$/,'/index.html')
   const type={mjs:'text/javascript',html:'text/html',css:'text/css',jpg:'image/jpeg'}[path.split('.').at(-1)]
   if(!type||!/^\/[a-z]+\.[a-z]+$/.test(path))return new Response('',{status:404})
   try{return new Response(readFileSync(new URL('./public'+path,import.meta.url)),{headers:{'Content-Type':type}})}
   catch{return new Response('',{status:404})}
  }}}
 const server=createServer(async(req,res)=>{
  if(req.headers.host!==host){res.writeHead(403);res.end();return}
  const chunks=[];for await(const data of req)chunks.push(data)
  const request=new Request('http://'+host+req.url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined})
  const result=await worker.fetch(request,env,{waitUntil:p=>p.catch(console.error)})
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()))
 })
 server.listen(4178,'127.0.0.1',()=>console.log('http://'+host+'  /  로컬 테스트 전용 관리자 키',env.ADMIN_TOKEN))
 setInterval(()=>tick(env).catch(console.error),60000).unref()
}
