import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
const code=readFileSync("worker/service.mjs","utf8");
const requests=[];
const mock=`const fetch=async(url,init)=>{globalThis.fishTest.push(JSON.parse(init.body));return Response.json({choices:[{message:{content:"OK"}}]})};
const readCatalog=async()=>({items:[{id:1,name:"划伤"}]});`;
globalThis.fishTest=requests;
const app=(await import("data:text/javascript;base64,"+Buffer.from(mock+code).toString("base64"))).default;
const db=new DatabaseSync(":memory:");
for(const file of ["0000_day_archive","0002_barcode_lookup"])db.exec(readFileSync("drizzle/"+file+".sql","utf8"));
db.prepare("INSERT INTO live_rounds VALUES(?,?,?)").run("a","v",JSON.stringify({counts:[51],codes:{1:["ABC123456","PRIVATE999"]},note:"NOT_SHARED"}));
db.exec("INSERT INTO closed_logs VALUES('b','day','{}');INSERT INTO closed_codes VALUES('b',1,'ABC123456')");
let stored;
const env={ROUND_SESSION_SECRET:crypto.randomUUID(),ROUND_ADMIN_PASSWORD:"test",ROUND_EDITOR_J_PASSWORD:"test",
 DB:{prepare(sql){assert.match(sql.trim(),/^SELECT/);const stmt=db.prepare(sql);return {all:()=>({results:stmt.all()}),bind:(...v)=>({all:()=>({results:stmt.all(...v)})})}}},
 BUCKET:{get:()=>stored&&{json:()=>JSON.parse(stored)},put:(k,v)=>(stored=v)}};
const send=(token,data,path="/api/fish-chat")=>app.fetch(new Request("https://test.invalid"+path,{method:"POST",body:JSON.stringify(data),headers:{"content-type":"application/json","oai-authenticated-user-id":"user",Authorization:"Bearer "+token}}),env);
const login=async name=>(await (await send("",{name,password:"test"},"/api/login")).json()).token;
test("问答只允许宁欣，验证密钥加密保存，查本期和归档，排除无关条码和备注",async()=>{
  assert.equal((await send("",{})).ok,false);
  assert.equal((await send(await login("进博"),{question:"test"})).status,403);
  const token=await login("宁欣");
  assert.equal((await send(token,{question:"test"})).status,428);
  const key="sk-"+crypto.randomUUID();
  assert.equal((await send(token,{action:"connect",key})).status,200);
  assert.ok(!stored.includes(key));
  assert.equal((await send(token,{question:"查ABC123456",search:true})).status,200);
  const prompt=JSON.stringify(requests.at(-1));
  for(const term of ["归档","本期","划伤","51","ABC123456"])assert.ok(prompt.includes(term));
  for(const term of ["PRIVATE999","NOT_SHARED",key])assert.ok(!prompt.includes(term));
  await send(token,{question:"hello",search:false});
  assert.ok(!JSON.stringify(requests.at(-1)).includes("划伤"));
});
