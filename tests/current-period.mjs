import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const sqlite=new DatabaseSync(":memory:");
for(const f of readdirSync(new URL("../drizzle/",import.meta.url)).sort())if(f.endsWith(".sql"))sqlite.exec(read("drizzle/"+f));
// 只替换身份和目录，用本机开发版的数据库适配器执行真实查重和提交逻辑。
const dev=read("scripts/local-dev.mjs");
const db=Function("sqlite",dev.slice(dev.indexOf("const db={"),dev.indexOf("const env="))+"return db")(sqlite);
const api=Function("json","auth","readCatalog","subtypeNames","unknownBatches",read("worker/archive.mjs")+"\n"+read("worker/rounds.mjs")+"\nreturn {checkBarcodes,rounds}")(
 (x,status=200)=>Response.json(x,{status}),async req=>Response.json({name:req.headers.get("user")==="b"?"进博":"宁欣"}),()=>({items:[{id:1,enabled:true}]}),{},()=>[]);
sqlite.exec("INSERT INTO import_flags VALUES ('r2-v1'); INSERT INTO closed_logs VALUES ('old','day','{}'); INSERT INTO closed_codes VALUES('old',1,'oldCode')");
const env={DB:db,BUCKET:{}}, a=crypto.randomUUID(), b=crypto.randomUUID(), id=crypto.randomUUID();
function req(method,body,lease){return new Request("http://localhost/",{method,headers:{user:lease===b?"b":"a","oai-authenticated-user-id":"test","X-Operation-Id":crypto.randomUUID()},body:JSON.stringify(body)})}
const check=async (codes,lease,round="")=>(await api.checkBarcodes(req("POST",{codes,lease,id:round},lease),env)).json();
const save=(lease,key)=>api.rounds(req("PUT",{filmOverkill:0,shellOverkill:3,counts:[1],codes:{1:["oldCode"]},barcodeLease:lease},lease),env,"/api/rounds/"+key);
assert.deepEqual(await check(["oldCode"]),[]);
assert.deepEqual(await check(["oldCode"],a),[]);
assert.equal((await check(["oldCode"],b))[0].pendingOwner,"宁欣");
assert.equal((await save(b,crypto.randomUUID())).status,409);
assert.equal((await save(a,id)).status,200);
sqlite.exec("UPDATE live_rounds SET payload=json_set(payload,'$.time',1)");
assert.equal((await check(["newCode","oldCode"],b))[0].id,id);
assert.deepEqual(await check(["oldCode"],undefined,id),[]);
assert.equal((await save(b,crypto.randomUUID())).status,409);
assert.equal(sqlite.prepare("SELECT count(*) n FROM closed_codes").get().n,1);
console.log("9 assertions OK");
const stored=JSON.parse(sqlite.prepare("SELECT payload FROM live_rounds WHERE id=?").get(id).payload);
assert.deepEqual([stored.filmOverkill,stored.shellOverkill,stored.counts],[0,3,[1]]);
for(const bad of [undefined,null,"",1.5,-1,1000000000]){
  for(const field of ["filmOverkill","shellOverkill"]){
    const body={counts:[0],filmOverkill:2,shellOverkill:0,[field]:bad};
    assert.equal((await api.rounds(req("PUT",body,a),env,"/api/rounds/"+crypto.randomUUID())).status,400);
  }
}
const edit=req("PUT",{...stored,filmOverkill:11,shellOverkill:0,pointOverkill:4},b);
edit.headers.set("If-Match",stored.revision);
const revised=await (await api.rounds(edit,env,"/api/rounds/"+id)).json();
assert.deepEqual([revised.filmOverkill,revised.shellOverkill,revised.person],[11,0,"宁欣"]);
const totals=Function(read("dist/js/catalog-seed.js")+"\nreturn overkillTotals")();
const rows=[{person:"宁欣",note:"无异常 过12"},{person:"大茹",note:"无异常8"},{person:"一亮",note:"无异常 4过杀"},{person:"进博",note:"无异常 6"},{person:"进博",note:"无异常"},{person:"进博",note:"7:30"},{person:"进博",note:"无异常99",filmOverkill:5,shellOverkill:0},{filmOverkill:16,shellOverkill:12,deleted:true},{filmOverkill:1,shellOverkill:4,archived:true}];
assert.deepEqual(totals(rows),{film:29,shell:6,missing:2});
assert.deepEqual(totals([]),{film:0,shell:0,missing:0});

const changeLine=async (record,flag,lineVersion)=>{
 const body={...record,blackBoxLine:flag,lineVersion};
 const request=req("PUT",body,a);
 request.headers.set("If-Match",record.revision);
 return api.rounds(request,env,"/api/rounds/"+id);
};
assert.equal((await changeLine(revised,"false")).status,400);
assert.equal(revised.blackBoxLine,undefined);
const preserved=await (await changeLine(revised,false)).json();
assert.equal(preserved.blackBoxLine,undefined);
const marked=await (await changeLine(preserved,true)).json();
assert.equal(marked.blackBoxLine,true);
const legacyEdit=await (await changeLine(marked,undefined)).json();
assert.equal(legacyEdit.blackBoxLine,true);
let current=legacyEdit;
for(const flag of [false,null,false,true,null]){
 current=await (await changeLine(current,flag,2)).json();
 assert.equal(current.blackBoxLine,flag??undefined);
 assert.equal(Object.hasOwn(current,"blackBoxLine"),flag!==null);
 assert.equal(current.lineVersion,undefined);
}
assert.equal((await changeLine(current,"false",2)).status,400);
assert.equal((await changeLine(current,undefined,2)).status,400);

const {roundOrigin,originCounts}=Function(read("dist/js/catalog-seed.js")+"\nreturn {roundOrigin,originCounts}")();
for(const person of ["大茹","进博"])assert.equal(roundOrigin({person,note:"无异常"}),"翻包");
for(const person of ["宁欣","一亮"])assert.equal(roundOrigin({person}),"中心库");
assert.equal(roundOrigin({person:"宁欣",note:"翻包无异常"}),"翻包");
assert.equal(roundOrigin({person:"进博",note:"无异常（中心 库）"}),"中心库");
assert.equal(roundOrigin({person:"宁欣",note:"中心库翻包"}),"待确认");
assert.deepEqual(originCounts([
 {person:"宁欣",originArea:"翻包",note:"中心库",counts:[4,1],filmOverkill:3},
 {person:"一亮",counts:[2,0]},{person:"燕子",counts:[1]},
 {deleted:true,counts:[2]},{archived:true,counts:[5]}
]),{"翻包":[4,1],"中心库":[2,0],"待确认":[1]});
assert.equal((await changeLine({...current,originArea:"无效"},null,2)).status,400);
const changed=await (await changeLine({...current,originArea:"翻包"},false,2)).json();
assert.equal(changed.originArea,"翻包");
const kept=await (await changeLine({...changed,originArea:undefined},true,2)).json();
assert.equal(kept.originArea,"翻包");
assert.equal(kept.blackBoxLine,true);

assert.equal(revised.pointOverkill,4);
for(const pointOverkill of [-1,"1",1.5,1000000000]){
  const request=req("PUT",{counts:[0],filmOverkill:2,shellOverkill:0,pointOverkill},a);
  assert.equal((await api.rounds(request,env,"/api/rounds/"+crypto.randomUUID())).status,400);
}
const pointTotals=Function(read("dist/js/catalog-seed.js")+"\nreturn pointOverkillTotals")();
const split=pointTotals([{originArea:"翻包",pointOverkill:5},{person:"一亮",pointOverkill:3},{filmOverkill:4},{deleted:true,pointOverkill:7}]);
assert.deepEqual(split,{翻包:5,中心库:3,待确认:0,missing:1});
assert.deepEqual(pointTotals([{pointSummary:split}]),split);

for(const filmOverkill of [0,2,100]){
  const request=req("PUT",{counts:[0],filmOverkill,shellOverkill:0,pointOverkill:80},a);
  const response=await api.rounds(request,env,"/api/rounds/"+crypto.randomUUID());
  assert.equal(response.status,200);
  const row=await response.json();
  assert.equal(row.pointOverkill,80);
  assert.equal(totals([row]).film,filmOverkill);
}
