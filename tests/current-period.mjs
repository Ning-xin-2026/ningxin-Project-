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
const save=(lease,key)=>api.rounds(req("PUT",{counts:[1],codes:{1:["oldCode"]},barcodeLease:lease},lease),env,"/api/rounds/"+key);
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
