import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
const read=p=>readFileSync(p,"utf8");
const uuid=()=>crypto.randomUUID();
const code="0ZZ"+"A".repeat(21),lower=code.toLowerCase();
const src=["dist/js/catalog-seed.js","worker/catalog.mjs","worker/excel.mjs","worker/archive.mjs","worker/rounds.mjs","worker/service.mjs"].map(read).join("\n");
const app=(await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"))).default;
async function setup(){
 const sqlite=new DatabaseSync(":memory:");
 for(const f of readdirSync("drizzle").sort())if(f.endsWith(".sql"))sqlite.exec(read("drizzle/"+f));
 const trial=read("scripts/trial-server.mjs");
 const db=Function("sqlite",trial.slice(trial.indexOf("const db={"),trial.indexOf("const env="))+"return db")(sqlite);
 const env={DB:db,BUCKET:{list:()=>({objects:[]}),get:()=>null},ROUND_SESSION_SECRET:uuid(),ROUND_ADMIN_PASSWORD:uuid(),ROUND_EDITOR_J_PASSWORD:uuid()};
 async function call(path,token,data,method=data?"POST":"GET",headers={}){
   const request=new Request("http://localhost/api/"+path,{method,headers:{"oai-authenticated-user-id":"local-dev",Authorization:token?"Bearer "+token:"",...headers},body:JSON.stringify(data)});
   const res=await app.fetch(request,env);
   return [res.status,await res.json()];
 }
 const admin=(await call("login","",{name:"宁欣",password:env.ROUND_ADMIN_PASSWORD}))[1].token;
 const user=(await call("login","",{name:"进博",password:env.ROUND_EDITOR_J_PASSWORD}))[1].token;
 const write=(id,rev,c,op=uuid())=>call("rounds/"+id,c?user:admin,c?{
    counts:[...Array(13).fill(0),2],codes:{14:[c]},damageTypes:{["code:"+c]:1},positions:{["code:"+c]:"单点"},
    codeTimes:{["code:"+c]:1},scanHits:{["code:"+c]:2},filmOverkill:7,shellOverkill:4
  }:undefined,c?"PUT":"DELETE",{"If-Match":rev,"X-Operation-Id":op});
 const history=(seq,base)=>call("round-history"+(seq?"?seq="+seq:""),admin,base?{seq,base,confirm:true}:undefined);
 return {sqlite,call,write,admin,user,history};
}
test("新旧大小写、批量粘贴、草稿占用与并发写入使用相同产品码",async()=>{
 const {sqlite,call,write,admin,user}=await setup();
 const scanner=read("dist/js/scanner.js");
 const split=Function(scanner.slice(scanner.indexOf("function splitManualCodes"),scanner.indexOf("// 整轮已录入"))+"return splitManualCodes")();
 assert.deepEqual([...new Set(split(code+lower))],[code]);
 const lease=uuid();
 const claim=(token,c,l,action="claim")=>call("barcode-check",token,{codes:[c],lease:l,action});
 assert.deepEqual((await claim(user,lower,lease))[1],[]);
 assert.equal((await claim(admin,code,uuid()))[1][0].pendingOwner,"进博");
 await claim(user,code,lease,"release");
 const id=uuid();
 const [ok,r]=await write(id,"",lower);
 assert.equal(ok,200);
 assert.deepEqual(r.codes[14],[code]);
 for(const k of ["damageTypes","positions","codeTimes","scanHits"])assert.deepEqual(Object.keys(r[k]),["code:"+code]);
 assert.equal((await write(uuid(),"",code))[0],409);
 const other=code.replaceAll("A","B");
 assert.deepEqual((await Promise.all([write(uuid(),"",other),write(uuid(),"",other.toLowerCase())])).map(x=>x[0]).sort(),[200,409]);
 sqlite.close();
});
test("单轮回档保留明细、验证权限及版本，重复点击不覆盖新记录",async()=>{
 const {sqlite,call,write,admin,user,history}=await setup();
 const id=uuid(),r=(await write(id,"",lower))[1],op=uuid();
 const edited=(await write(id,r.revision,code.replaceAll("A","C"),op))[1];
 assert.equal((await write(id,r.revision,code,op))[1].revision,edited.revision);
 assert.equal((await call("round-history",user))[0],403);
 const list=(await history())[1];assert.equal(list.length,1);
 const seq=list[0].seq,preview=(await history(seq))[1];
 assert.deepEqual(preview.snapshot,r);assert.equal(preview.base,edited.revision);
 assert.equal((await call("round-history",user,{seq,base:preview.base,confirm:true}))[0],403);
 assert.equal((await history(seq,r.revision))[0],409);
 const [status,restored]=await history(seq,preview.base);
 assert.equal(status,200);
 for(const k of ["time","person","unknown","codes","positions","damageTypes","filmOverkill","shellOverkill"])assert.deepEqual(restored[k],r[k]);
 assert.equal((await history(seq,preview.base))[0],409);
 assert.equal((await history())[1][0].action,"回档");
 assert.equal((await write(id,restored.revision))[0],200);
 const deleted=(await history())[1][0];
 assert.equal(deleted.action,"删除");
 assert.equal((await history(deleted.seq,(await history(deleted.seq))[1].base))[0],200);
 sqlite.close();
});
test("回档拒绝活动条码、草稿冲突及归档后恢复，保留历史原码",async()=>{
 const {sqlite,call,write,admin,user,history}=await setup();
 const id=uuid(),r=(await write(id,"",code))[1];
 const deleted=(await write(id,r.revision))[1];
 const seq=(await history())[1][0].seq;
 const lease=uuid();
 await call("barcode-check",user,{codes:[lower],lease});
 assert.equal((await history(seq,deleted.revision))[0],409);
 await call("barcode-check",user,{codes:[lower],lease,action:"release"});
 const live=(await write(uuid(),"",lower))[1];
 assert.equal((await history(seq,deleted.revision))[0],409);
 const edited=(await write(live.id,live.revision,lower))[1];
 const close={id:uuid(),versions:[[live.id,edited.revision]]};
 assert.equal((await call("end-day",admin,close))[0],200);
 assert.equal((await history(seq,deleted.revision))[0],409);
 assert.deepEqual((await history())[1],[]);
 assert.equal(sqlite.prepare("select code from closed_codes").get().code,code);
 sqlite.close();
});
test("班次按北京时间判断，覆盖跨年夜班、重叠、删除与归档",()=>{
 const s=read("dist/js/shared.js");
 const warn=Function(s.slice(s.indexOf("function periodWarning"))+";return periodWarning")();
 const row=t=>({time:Date.parse(t+"+08:00"),counts:[5]});
 const night={date:"2026-12-31",shift:"夜班"};
 const overlap=row("2027-01-01T08:30"),old=row("2026-12-31T19:59");
 assert.equal(warn([overlap,{...old,deleted:true},{...old,archived:true}],night),"");
 assert.equal(warn([overlap],{date:"2027-01-01",shift:"白班"}),"");
 assert.match(warn([old,overlap],night),/1 轮（5 件）/);
});
test("生成后重新粘贴仍保留跨年发现日期",()=>{
 const api=Function("window",read("dist/pet/handover.js")+"\n"+read("dist/pet/previous.js")+"\nreturn {pairReports,followText,handoverText}")({});
 const name="极柱残缺",day="2026年12月17日白班";
 const h=api.handoverText(day,"中心库",[],[[name,20,100]]);
 const t=api.followText(day,"中心库",name,"2025-11-13","白班",100,20);
 const x=api.pairReports(h+"\n"+t,new Set([name]),Date.parse("2026-12-17T10:00+08:00"));
 assert.deepEqual([x.date,x.source,x.found,x.total],["2026-12-17","2026-12-17","2025-11-13",120]);
});
test("企微归档限管理员并仅返回批次统计，按归档 ID 隔离",async()=>{
 const {sqlite,call,admin,user}=await setup();
 const path="wecom-archive";
 assert.equal((await call(path,user))[0],403);
 assert.notEqual((await call(path,""))[0],200);
 sqlite.prepare("INSERT INTO closed_days VALUES(?,?,?,?,?,?)").run("sample",1797697000000,"宁欣",1,3,2);
 sqlite.prepare("INSERT INTO closed_logs VALUES(?,?,?)").run("r","sample",JSON.stringify({
   counts:[3],codes:{1:["0ZZCE11431B00SGBG0000001","0ZZCE11431B00SGBG0000002"]},note:"private",filmOverkill:3,shellOverkill:2
 }));
 assert.equal((await call(path,admin))[1][0].pieces,3);
 assert.equal((await call(path+"?id=missing",admin))[0],404);
 assert.deepEqual((await call(path+"?id=sample",admin))[1],[{counts:[3],lots:{GBG:2},filmOverkill:3,shellOverkill:2}]);
});
test("14.1 新增和修改必须选择三类之一，其他破损不受影响",async()=>{
 const {call,user}=await setup();
 const save=(id,pos,type=1,rev="")=>call("rounds/"+id,user,{
   counts:[...Array(13).fill(0),1],codes:{14:[code]},damageTypes:{["code:"+code]:type},
   positions:pos?{["code:"+code]:pos}:{},filmOverkill:0,shellOverkill:0
 },"PUT",{"If-Match":rev,"X-Operation-Id":uuid()});
 for(const pos of ["","上","深度","线条","密集（大）"])assert.equal((await save(uuid(),pos))[0],400);
 const id=uuid();
 let [status,r]=await save(id,"",2);
 assert.equal(status,200);
 for(const pos of ["密集","线状","单点"]){
   assert.equal((await save(id,"",1,r.revision))[0],400);
   [status,r]=await save(id,pos,1,r.revision);
   assert.equal(status,200);
   assert.equal(r.positions["code:"+code],pos);
 }
});
