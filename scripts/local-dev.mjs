// Node 负责 HTTP 和本地存储，浏览器与托管端共用业务源码。
import {DatabaseSync} from "node:sqlite";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomBytes,randomUUID} from "node:crypto";
const root=fileURLToPath(new URL("../",import.meta.url));
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const source=["dist/js/catalog-seed.js","worker/catalog.mjs","worker/excel.mjs","worker/archive.mjs","worker/rounds.mjs","worker/service.mjs"].map(read).join("\n");
const app=(await import("data:text/javascript;base64,"+Buffer.from("const assets={};\n"+source).toString("base64"))).default;
// 同一进程中同步比较版本并原子替换一个 JSON 文件，重启后仍能读取测试轮次。
const dir=process.env.WORKBENCH_DATA_DIR||path.join(root,"local-data");fs.mkdirSync(dir,{recursive:true});
const file=path.join(dir,"store.json");
let objects=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):{};
const bucket={
  async get(key){const v=objects[key];return v?{etag:v.etag,json:async()=>JSON.parse(v.text)}:null;},
  async put(key,text,{onlyIf}){
    const old=objects[key];
    if(old?old.etag!==onlyIf.etagMatches:!!onlyIf.etagMatches)return null;
    const value={etag:randomUUID(),text},next={...objects,[key]:value};
    fs.writeFileSync(file+".tmp",JSON.stringify(next));fs.renameSync(file+".tmp",file);objects=next;
    return {etag:value.etag};
  },
  async list({prefix}){return {objects:Object.keys(objects).filter(key=>key.startsWith(prefix)).map(key=>({key})),truncated:false};}
};
// 旧库按顺序补齐缺失迁移，新库与旧库使用同一套查询和事务。
const sqlite=new DatabaseSync(path.join(dir,"quality.sqlite"));
sqlite.exec("PRAGMA busy_timeout=5000");
for(const [table,migration] of [
  ["live_rounds","0000_day_archive"],
  ["round_revisions","0001_round_revisions"],
  ["live_code_lookup","0002_barcode_lookup"],
  ["quality_capture_round","0003_round_history"],
]){
  if(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(table))continue;
  sqlite.exec("BEGIN");
  try{sqlite.exec(read("drizzle/"+migration+".sql"));sqlite.exec("COMMIT");}
  catch(error){sqlite.exec("ROLLBACK");throw error;}
}
const db={
  prepare(sql){
    const stmt=sqlite.prepare(sql);
    const build=args=>({bind:(...v)=>build(v),first:()=>stmt.get(...args)||null,
      all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})});
    return build([]);
  },
  batch(statements){
    sqlite.exec("BEGIN");
    try{const result=statements.map(s=>s.run());sqlite.exec("COMMIT");return result;}
    catch(error){sqlite.exec("ROLLBACK");throw error;}
  }
};
const env={DB:db,BUCKET:bucket,ROUND_SESSION_SECRET:randomUUID()};
const pwd=randomBytes(6).toString("hex");
// 开发账号都可以用同一个本机随机密码联调，联网部署时由环境变量提供。
const accountKeys=[
  "ROUND_ADMIN_PASSWORD","ROUND_EDITOR_Y_PASSWORD","ROUND_EDITOR_R_PASSWORD",
  "ROUND_EDITOR_J_PASSWORD","ROUND_VIEW_BOARD_PASSWORD","ROUND_VIEW_TABLES_PASSWORD",
];
const port=Number(process.env.PORT||8080);
const publicOrigin=process.env.WORKBENCH_ORIGIN?new URL(process.env.WORKBENCH_ORIGIN):null;
const origin=publicOrigin?.origin||"http://127.0.0.1:"+port;
if(publicOrigin){
  if(publicOrigin.protocol!=="https:"||publicOrigin.href!==origin+"/")throw Error("WORKBENCH_ORIGIN must be an HTTPS origin");
  for(const key of ["ROUND_SESSION_SECRET",...accountKeys]){
    const value=process.env[key];
    if(!value||value.length<16)throw Error(key+" must have at least 16 characters");
    env[key]=value;
  }
}else for(const key of [...accountKeys,"ROUND_EDITOR_M_PASSWORD","ROUND_EDITOR_Z_PASSWORD"])env[key]=pwd;
const mime={html:"text/html; charset=utf-8",js:"text/javascript",css:"text/css",png:"image/png",jpg:"image/jpeg",webp:"image/webp",svg:"image/svg+xml",wav:"audio/wav"};
const cookieName = publicOrigin ? "__Host-quality_session" : "quality_local_session";
const cookieFlags = "; Path=/; HttpOnly; SameSite=Strict" + (publicOrigin ? "; Secure" : "");
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,origin);
    if(url.origin!==origin||req.headers.host!==url.host || (req.headers.origin && req.headers.origin!==origin)){res.writeHead(403).end();return;}
    if(!url.pathname.startsWith("/api/")){
      const base=path.join(root,"dist"),filename=path.resolve(base,"."+decodeURIComponent(url.pathname==="/"?"/index.html":url.pathname));
      if(!filename.startsWith(base+path.sep)||!fs.statSync(filename,{throwIfNoEntry:false})?.isFile()){res.writeHead(404).end();return;}
      res.setHeader("Content-Type",mime[filename.split(".").pop()]||"application/octet-stream");fs.createReadStream(filename).pipe(res);return;
    }
    const headers = new Headers(req.headers);
    headers.set("oai-authenticated-user-id", "node-workbench");
    const isLogin = url.pathname === "/api/login" && req.method === "POST";
    if (url.pathname === "/api/trial/logout" && req.method === "POST") {
      res.writeHead(204, {"Set-Cookie":cookieName+"=; Max-Age=0"+cookieFlags}).end();
      return;
    }
    // 普通表格请求和下载可使用 HttpOnly Cookie，浏览器内的写入请求也可显式携带令牌。
    if (!isLogin) {
      const cookiePrefix = cookieName+"=";
      const cookie = (headers.get("cookie") || "").split(";").map(value => value.trim())
        .find(value => value.startsWith(cookiePrefix));
      if (!headers.has("authorization") && cookie) {
        headers.set("authorization", "Bearer "+cookie.slice(cookiePrefix.length));
      }
      const session = await app.fetch(new Request(origin+"/api/session",{headers}),env);
      if (!session.ok) { res.writeHead(401).end(); return; }
    }
    const chunks=[];
    let size=0;
    for await(const data of req){
      size+=data.length;
      if(size>8*1024*1024){res.writeHead(413).end();return;}
      chunks.push(data);
    }
    const reply=await app.fetch(new Request(url,{headers,method:req.method,body:chunks.length?Buffer.concat(chunks):undefined}),env);
    if (isLogin && reply.ok) {
      const {token} = await reply.clone().json();
      res.setHeader("Set-Cookie", cookieName+"="+token+"; Max-Age=43200"+cookieFlags);
    }
    res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
  }catch{res.writeHead(500).end("本地服务处理失败");}
});
server.listen(port,"127.0.0.1",()=>console.log(publicOrigin?"工作台入口 "+origin:"本地联调 "+origin+"  六个测试账号本次密码："+pwd));
