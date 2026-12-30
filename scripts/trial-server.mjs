import {fishRead} from "./fish-read.mjs";
// 仅供 IDEA 单机联调。运行时加载源码，浏览器静态文件可直接刷新。
import {DatabaseSync} from "node:sqlite";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {scrypt,timingSafeEqual,randomBytes,randomUUID} from "node:crypto";
const root=fileURLToPath(new URL("../",import.meta.url));
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const source=["dist/js/catalog-seed.js","worker/catalog.mjs","worker/excel.mjs","worker/archive.mjs","worker/rounds.mjs","worker/service.mjs","worker/admin.mjs"].map(read).join("\n");
const app=(await import("data:text/javascript;base64,"+Buffer.from("const assets={};\n"+source).toString("base64"))).default;
// 同一进程中同步比较版本并原子替换一个 JSON 文件，重启后仍能读取测试轮次。
const dir=process.env.QUALITY_TEST_DIR||"/var/lib/quality-trial";fs.mkdirSync(dir,{recursive:true});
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
// 本机测试账号使用临时密码，生产凭据不随源码分发。
// 与托管端共用 SQLite 事务和归档 SQL；只在本地测试库首次启动时建表。
const mysqlConfig=process.env.QUALITY_MYSQL_CONFIG;
const sqlite=mysqlConfig?null:new DatabaseSync(path.join(dir,"quality.sqlite"));
if(!mysqlConfig){
if(!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name='live_rounds'").get()){
  sqlite.exec("BEGIN");
  try{sqlite.exec(read("drizzle/0000_day_archive.sql"));sqlite.exec("COMMIT");}
  catch(error){sqlite.exec("ROLLBACK");throw error;}
}
// 已上线的数据库已有查重索引。新装或旧版升级时仅补齐缺失的结构。
sqlite.exec("PRAGMA busy_timeout=5000");
sqlite.exec(read("scripts/admin.sql"));
for(const [object,file] of [["live_code_lookup","0002_barcode_lookup"],["quality_capture_round","0003_round_history"]]){
  if(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(object))continue;
  sqlite.exec("BEGIN IMMEDIATE");
  try{sqlite.exec(read("drizzle/"+file+".sql"));sqlite.exec("COMMIT");}
  catch(error){sqlite.exec("ROLLBACK");throw error;}
}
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
const env={ROUND_VIEW_BOARD_PASSWORD:process.env.ROUND_VIEW_BOARD_PASSWORD,ROUND_VIEW_TABLES_PASSWORD:process.env.ROUND_VIEW_TABLES_PASSWORD,DB:db,BUCKET:bucket,ROUND_SESSION_SECRET:process.env.ROUND_SESSION_SECRET};
if(mysqlConfig){
  const {mysqlStore}=await import("./mysql-store.mjs");
  env.DB=await mysqlStore(JSON.parse(fs.readFileSync(mysqlConfig,"utf8")));
  env.fishRead=env.DB.fishRead;
}else env.fishRead=sql=>fishRead(path.join(dir,"quality.sqlite"),sql);
const pwd=process.env.QUALITY_TRIAL_PASSWORD;
for(const key of ["ROUND_ADMIN_PASSWORD","ROUND_EDITOR_Y_PASSWORD","ROUND_EDITOR_R_PASSWORD","ROUND_EDITOR_J_PASSWORD"])env[key]=process.env[key] || pwd;
// 附加录入账号仅加载服务器私有目录中的加盐校验值，不回退到通用试用密码。
const editorFile=path.join(dir,"editor-mz.json");
const derive=promisify(scrypt);
if(fs.existsSync(editorFile)){
  const config=JSON.parse(fs.readFileSync(editorFile,"utf8"));
  for(const key of ["ROUND_EDITOR_M_PASSWORD","ROUND_EDITOR_Z_PASSWORD"]){
    const item=config[key];
    if(!item||!/^[a-f0-9]{32}$/.test(item.salt)||!/^[a-f0-9]{64}$/.test(item.digest))continue;
    const salt=Buffer.from(item.salt,"hex"),digest=Buffer.from(item.digest,"hex");
    env[key]=async password=>password.length>0&&password.length<=256&&
      timingSafeEqual(await derive(password,salt,32,{N:16384,r:8,p:5}),digest);
  }
}
const mime={html:"text/html; charset=utf-8",js:"text/javascript",css:"text/css",png:"image/png",jpg:"image/jpeg",webp:"image/webp",svg:"image/svg+xml"};
const port=Number(process.env.PORT||8080);
const server=http.createServer(async(req,res)=>{
  try{
    const origin=process.env.QUALITY_TRIAL_ORIGIN,url=new URL(req.url,origin);
    if(req.headers.host!==url.host || (req.headers.origin && req.headers.origin!==origin)){res.writeHead(403).end();return;}
    if(fs.existsSync(path.join(root,"ops/maintenance.on"))){
      const api=url.pathname.startsWith("/api/");
      const body=api?JSON.stringify({error:"系统维护中，请保留现场记录"}):fs.readFileSync(path.join(root,"ops/maintenance.html"));
      res.writeHead(503,{"Cache-Control":"no-store","Retry-After":"300","Content-Type":(api?"application/json":"text/html")+"; charset=utf-8"});
      res.end(body);
      return;
    }
    if(!url.pathname.startsWith("/api/")){
      if(/^\/admin\/?$/.test(url.pathname))url.pathname="/admin.html";
      const base=path.join(root,"dist"),filename=path.resolve(base,"."+decodeURIComponent(url.pathname==="/"?"/index.html":url.pathname));
      if(!filename.startsWith(base+path.sep)||!fs.statSync(filename,{throwIfNoEntry:false})?.isFile()){res.writeHead(404).end();return;}
      res.setHeader("Content-Type",mime[filename.split(".").pop()]||"application/octet-stream");fs.createReadStream(filename).pipe(res);return;
    }
    const chunks=[];for await(const data of req)chunks.push(data);
    const headers={...req.headers,"oai-authenticated-user-id":"local-dev"};
    if ((headers.authorization || "").startsWith("Bearer ")) { const session = await app.fetch(new Request(origin+"/api/session",{headers}),env); if (!session.ok) { res.writeHead(401).end(); return; } }
                const cookieName = "__Host-quality_session";
                const flags = "; Path=/; Secure; HttpOnly; SameSite=Strict";
                const isLogin = url.pathname === "/api/login" && req.method === "POST";
                if (url.pathname === "/api/trial/logout" && req.method === "POST") {
                  res.writeHead(204, {"Set-Cookie":cookieName+"=; Max-Age=0"+flags}).end(); return;
                  }
                  if (!isLogin) {
                    const prefix = cookieName+"=";
                      const cookie = (req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(prefix));
                        if (!headers.authorization && cookie) headers.authorization = "Bearer "+cookie.slice(prefix.length);
                          const session = await app.fetch(new Request(origin+"/api/session",{headers}),env);
                            if (!session.ok) {res.writeHead(401).end();return;}
                            }
    // 音轨存放在静态目录外，仅在上面的会话校验通过后读取。支持 Safari 分段请求。
    if(url.pathname==="/api/home-music"){
      if(!["GET","HEAD"].includes(req.method))return res.writeHead(405).end();
      const music=path.join(dir,"home-whistle.mp3");
      const size=fs.statSync(music,{throwIfNoEntry:false})?.size;
      if(!size)return res.writeHead(404).end();
      const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||"");
      let start=0,end=size-1;
      if(range){
        if(!range[1])start=Math.max(0,size-Number(range[2]));
        else{
          start=Number(range[1]);
          if(range[2])end=Math.min(end,Number(range[2]));
        }
        if(start>end)return res.writeHead(416,{"Content-Range":"bytes */"+size}).end();
        res.setHeader("Content-Range",`bytes ${start}-${end}/${size}`);
      }
      res.writeHead(range?206:200,{"Content-Type":"audio/mpeg","Content-Length":end-start+1,
        "Cache-Control":"private, no-store","Accept-Ranges":"bytes"});
      if(req.method==="HEAD")return res.end();
      const stream=fs.createReadStream(music,{start,end});
      res.on("close",()=>stream.destroy());
      stream.on("error",()=>res.destroy()).pipe(res);
      return;
    }
    const reply=await app.fetch(new Request(url,{headers,method:req.method,body:chunks.length?Buffer.concat(chunks):undefined}),env);
                            if (isLogin && reply.ok) { const {token} = await reply.clone().json(); res.setHeader("Set-Cookie",cookieName+"="+token+"; Max-Age=43200"+flags); }
    res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
  }catch{res.writeHead(500).end("本地服务处理失败");}
});
server.listen(port,"127.0.0.1",()=>console.log("Quality trial ready"));
