// Dependency-free, loopback-only server for the submitted production frontend.
import {createServer, request} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {resolve, extname, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=resolve(fileURLToPath(new URL('../frontend/dist/',import.meta.url)))
const port=Number(process.env.NEXUS_WEB_PORT||5173), apiPort=Number(process.env.NEXUS_API_PORT||8080)
for(const value of [port,apiPort])if(!Number.isInteger(value)||value<1||value>65535)throw Error('Invalid local port')
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf'}
const server=createServer(async(req,res)=>{
 const fail=(status,code)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:{code,message:code}}))}
 if(req.url==='/api'||req.url?.startsWith('/api/')){
  const upstream=request({host:'127.0.0.1',port:apiPort,method:req.method,path:req.url,headers:{...req.headers,host:`127.0.0.1:${apiPort}`},timeout:120000},reply=>{res.writeHead(reply.statusCode,reply.headers);reply.pipe(res)})
  upstream.on('timeout',()=>upstream.destroy());upstream.on('error',()=>{if(!res.headersSent)fail(503,'backend_offline');else res.destroy()});req.on('aborted',()=>upstream.destroy());req.pipe(upstream);return
 }
 if(!['GET','HEAD'].includes(req.method)){fail(405,'method_not_allowed');return}
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  let file=resolve(root,'.'+pathname)
  if(file!==root&&!file.startsWith(root+sep)){fail(403,'forbidden');return}
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');await stat(file)}catch{if(extname(pathname)){fail(404,'not_found');return}file=resolve(root,'index.html')}
  const info=await stat(file);if(!info.isFile()){fail(404,'not_found');return}
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Content-Length':info.size,'Cache-Control':extname(file)==='.html'?'no-store':'public, max-age=3600','X-Content-Type-Options':'nosniff'})
  if(req.method==='HEAD')res.end();else createReadStream(file).on('error',()=>res.destroy()).pipe(res)
 }catch{fail(400,'invalid_request')}
})
server.on('error',e=>{console.error(`NEXUS web server failed: ${e.code||'error'}`);process.exitCode=1})
server.listen(port,'127.0.0.1',()=>console.log(`NEXUS 3.0: http://127.0.0.1:${port}`))
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close())
