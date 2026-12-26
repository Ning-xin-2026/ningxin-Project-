import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
const code=readFileSync("worker/service.mjs","utf8");
const requests=[];
const mock=readFileSync("dist/js/catalog-seed.js","utf8")+`const fetch=async(url,init)=>{globalThis.fishTest.push(JSON.parse(init.body));return Response.json({choices:[{message:{content:JSON.parse(init.body).response_format?JSON.stringify({sql:"SELECT count(*) FROM closed_logs"}):"OK"}}]})};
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
test("北京时间跨零点，今日归档、本期、缺码、重复与删除轮次分开计算",async()=>{
  const t=Date.parse("2026-12-14T00:00:00+08:00");
  const item=(time,code,scan=time)=>JSON.stringify({time,person:"测试",counts:[2],codes:{1:[code]},codeTimes:{["code:"+code]:scan}});
  db.prepare("INSERT INTO closed_logs VALUES(?,?,?)").run("c","d",item(t,"SAMECODE"));
  const insert=db.prepare("INSERT INTO live_rounds VALUES(?,?,?)");
  insert.run("d","1",item(t+86399999,"SAMECODE"));
  insert.run("e","1",item(t-1,"PRIORCODE",t));
  insert.run("f","1",item(t+86400000,"NEXTCODE"));
  insert.run("g","1",JSON.stringify({deleted:true,time:t,counts:[10]}));
  const source=readFileSync("dist/js/catalog-seed.js","utf8")+code.slice(code.indexOf("// fish-chat-start"))+"\nexport {fishToday};";
  const {fishToday}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
  const day=await fishToday(env.DB,[{id:1,name:"划伤"}],t+1);
  assert.deepEqual(day.summary,{日期:"2026-12-14",轮次:2,件数:4,轮内条码:2,缺码件数:2,今日扫码记录:3,今日去重码:2});
  assert.equal(day.rounds[0][2],"已归档");assert.deepEqual(day.duplicates,[["SAMECODE",2]]);
  const token=await login("宁欣");
  const now=Date.now();
  insert.run("h","1",item(now,"TODAYCODE"));
  const res=await (await send(token,{question:"今天的所有条码你能看见吗",search:true})).json();
  assert.ok(res.day.scans.some(r=>r[0]==="TODAYCODE"));
  assert.ok(JSON.stringify(requests.at(-1)).includes("TODAYCODE"));
});
test("近七天位置含未标、跨归档、排除删除及线状，范围查询只传汇总",async()=>{
 const now=Date.now(),token=await login("宁欣");
 const record=(codes,positions)=>JSON.stringify({time:now,counts:[...Array(13).fill(0),codes.length],codes:{14:codes},positions,damageTypes:Object.fromEntries(codes.map(c=>["code:"+c,c==="LINE"?2:1]))});
 db.prepare("INSERT INTO closed_logs VALUES(?,?,?)").run("prev","D",record(["PA","PB"],{"code:PA":"上","code:PB":"下"}));
 db.prepare("INSERT INTO live_rounds VALUES(?,?,?)").run("live","V",record(["POINT_PRIVATE","PN","LINE"],{"code:POINT_PRIVATE":"中","code:LINE":"上"}));
 const q={question:"查数据库过去七天点状破损上中下占比",search:true,think:true};
 const r=await (await send(token,q)).json();
 assert.match(r.answer,/点状破损 4 件/);
 for(const p of ["上","中","下","未标"])assert.ok(r.answer.includes(p+" 1（25.00%）"));
 const prompt=JSON.stringify(requests.at(-1));
 assert.ok(prompt.includes("未标")&&!prompt.includes("POINT_PRIVATE"));
 const count=requests.length;
 assert.match((await (await send(token,{...q,think:false})).json()).answer,/点状破损 4 件/);
 assert.equal(requests.length,count);
 assert.equal((await send(await login("进博"),q)).status,403);
});
test("历史窗口按北京时间区分自然日、滚动小时和明确日期",()=>{
 const range=Function(code.slice(code.indexOf("function fishRange("),code.indexOf("async function fishRangeReport"))+"return fishRange")();
 const now=Date.parse("2026-12-17T10:50:00+08:00");
 for(const q of ["过去七天","近7天","最近一周","12月11日至12月17日","2026-12-11至2026-12-17"])assert.equal(range(q,now).start,Date.parse("2026-12-11T00:00:00+08:00"));
 assert.equal(range("过去168小时",now).start,now-168*3600000);
 assert.equal(range("昨天",now).end,Date.parse("2026-12-17T00:00:00+08:00")-1);
 assert.ok(range("2月30日至3月1日",now).error);
});
test("全部归档跨年统计，不混入本期，不调用模型",async()=>{
 const token=await login("宁欣");
 const old={time:Date.UTC(2020,1,1),counts:[...Array(13).fill(0),1],codes:{14:["OLD"]},damageTypes:{"code:OLD":1},positions:{"code:OLD":"上"}};
 db.prepare("INSERT INTO closed_logs VALUES(?,?,?)").run("old","old",JSON.stringify(old));
 const n=requests.length;
 const r=await (await send(token,{question:"全部归档点状破损上中下占比",search:true,think:false})).json();
 assert.match(r.answer,/点状破损 3 件/);
 assert.match(r.answer,/上 2/);
 assert.equal(n,requests.length);
});
test("复杂归档问题进入只读查询，关闭查询或非宁欣账户不访问数据库",async()=>{
 const token=await login("宁欣"),q={question:"从最早归档到今天总共有多少轮？",search:true};
 let calls=0;
 env.fishRead=async sql=>{assert.equal(sql,"SELECT count(*) FROM closed_logs");calls++;return {columns:["轮数"],rows:[[12345]],truncated:false}};
 try{
   assert.ok((await send(token,q)).ok);
   assert.match(JSON.stringify(requests.at(-1)),/12345/);
   await send(token,{...q,search:false});
   assert.equal((await send(await login("进博"),q)).status,403);
   assert.equal(calls,1);
 }finally{delete env.fishRead}
});
