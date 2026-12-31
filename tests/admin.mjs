import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const source=["dist/js/catalog-seed.js","worker/catalog.mjs","worker/excel.mjs","worker/archive.mjs","worker/rounds.mjs","worker/service.mjs","worker/admin.mjs"].map(read).join("\n");
const app=(await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"))).default;
function setup(t){
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  for(const f of ["drizzle/0000_day_archive.sql","drizzle/0002_barcode_lookup.sql","drizzle/0003_round_history.sql","scripts/admin.sql"])db.exec(read(f));
  const env={ROUND_SESSION_SECRET:crypto.randomUUID(),ROUND_ADMIN_PASSWORD:"test",ROUND_EDITOR_J_PASSWORD:"test",ROUND_VIEW_BOARD_PASSWORD:"test",BUCKET:{get:async()=>null},DB:{prepare(sql){
    const stmt=db.prepare(sql);
    const build=args=>({bind:(...a)=>build(a),all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})});
    return build([]);
  }}};
  async function req(path,body,token){
    return app.fetch(new Request("https://test/api/"+path,{headers:{"oai-authenticated-user-id":"local",...(token?{Authorization:"Bearer "+token}:{})},method:body?"POST":"GET",body:JSON.stringify(body)}),env);
  }
  async function client(name){
    const {token}=await (await req("login",{name,password:"test"})).json();
    return (path,body)=>req("admin/"+path,body,token);
  }
  return {db,client};
}
test("按归档顺序关联投入，同日两期独立，空值不算零，过期客户端拒写",async t=>{
 const {db,client}=setup(t),api=await client("宁欣"),user=await client("进博");
 const values={good:"80100",direction:"欧洲",miss:"14",start:"21",pack:"30"};
 const body={slot:0,version:0,values};
 assert.equal((await user("report",body)).status,200);
 assert.equal((await api("report",body)).status,409);
 const code="0ZZCE11431B00SGBG0021142",at=Date.now();
 for(const id of ["a","b"]){
   db.prepare("INSERT INTO closed_days VALUES(?,?,?,?,?,?)").run(id,at,"宁欣",1,547,1);
   db.prepare("INSERT INTO closed_logs VALUES(?,?,?)").run(id,id,JSON.stringify({time:at,person:"进博",filmOverkill:100,shellOverkill:0,pointOverkill:80,counts:[112,...Array(12).fill(0),435],codes:{14:[code]},damageTypes:{["code:"+code]:1},positions:{["code:"+code]:"密集（小）"}}));
   db.prepare("INSERT INTO closed_codes VALUES(?,?,?)").run(id,14,code);
 }
 assert.equal((await user("report",{...body,version:1})).status,409);
 assert.equal((await user("report?id=a")).status,403);
 assert.equal((await (await user("report")).json()).version,0);
 const {days}=await (await api("summary")).json();
 assert.deepEqual([days[0].over,days[0].released],[100,80]);
 assert.equal(days[0].input,null);assert.equal(days[1].input,80647);
 assert.equal(days[1].areas.翻包.total,547);assert.equal(days[1].points.密集,1);
 assert.equal((await (await api("trace?code="+code)).json()).length,2);
 assert.equal((await (await api("detail?lot=GBG")).json()).matched,2);
 assert.equal((await api("report?id=b",body)).status,200);
 assert.equal((await api("report?id=b",{...body,version:1,values:{...values,good:"-2"}})).status,400);
});
test("未授权、只读、导出、权限撤回均由服务端校验",async t=>{
 const {client}=setup(t),api=await client("宁欣"),viewer=await client("建军");
 assert.equal((await viewer("summary")).status,403);
 for(const [version,level] of ["read","export",null].entries()){
   assert.equal((await api("access",{version,values:level?{建军:level}:{}})).status,200);
   assert.equal((await viewer("summary")).status,level?200:403);
   assert.equal((await viewer("excel")).status,level==="export"?200:403);
   for(const path of ["access","report"])assert.equal((await viewer(path,{})).status,403);
 }
});
test("批量追溯跨本期和归档，保留同码历史并限制权限与批量大小",async t=>{
 const {db,client}=setup(t),api=await client("宁欣"),other=await client("进博");
 const body={codes:["abc","ABC","DEF","missing"]};
 assert.equal((await other("trace",body)).status,403);
 for(const codes of [[],Array(41).fill("abc"),[" "],[1],["x".repeat(257)]])assert.equal((await api("trace",{codes})).status,400);
 const data={time:Date.now(),person:"进博",codes:{14:["ABC","DEF","PRIVATE"]},damageTypes:{"code:ABC":1},positions:{"code:ABC":"单点"}};
 db.prepare("INSERT INTO live_rounds VALUES(?,?,?)").run("now","rev",JSON.stringify(data));
 db.prepare("INSERT INTO closed_days VALUES(?,?,?,?,?,?)").run("day",data.time,"宁欣",1,1,1);
 db.prepare("INSERT INTO closed_logs VALUES(?,?,?)").run("prev","day",JSON.stringify({...data,time:data.time-2000,codes:{14:["ABC"]}}));
 db.prepare("INSERT INTO closed_codes VALUES(?,?,?)").run("prev",14,"ABC");
 const r=await (await api("trace",body)).json();
 assert.deepEqual(r.map(x=>x.code),["ABC","DEF","ABC"]);
 assert.equal(r[0].date,"本期");assert.equal(r[2].id,"prev");assert.match(r[0].kind,/单点/);
 assert.equal((await (await api("trace?code=abc")).json()).length,2);
});
test("跨天归档按首条有效日志的北京时间筛选，保留实际归档时间",async t=>{
 const {db,client}=setup(t),api=await client("宁欣");
 const at=Date.parse("2026-12-31T08:30:00+08:00");
 db.prepare("INSERT INTO closed_days VALUES(?,?,?,?,?,?)").run("night",at,"宁欣",2,2,0);
 for(const [id,time,deleted] of [["late",at-60000,false],["early",Date.parse("2026-12-30T00:01:00+08:00"),false],["removed",at-172800000,true]]){
   db.prepare("INSERT INTO closed_logs VALUES(?,?,?)").run(id,"night",JSON.stringify({time,deleted,person:"进博",counts:[1],codes:{}}));
 }
 const get=async day=>(await (await api("summary?from="+day+"&to="+day)).json()).days;
 assert.deepEqual((await get("2026-12-30")).map(d=>[d.date,d.closed_at,d.total]),[["2026-12-30",at,2]]);
 assert.deepEqual(await get("2026-12-31"),[]);
});
