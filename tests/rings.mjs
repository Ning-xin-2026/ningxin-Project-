import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const seed=read("dist/js/catalog-seed.js");
const specs=Function("sum",seed.slice(seed.indexOf("const subtypeNames="))+read("dist/js/dashboard.js")+"\nreturn ringSpecs")(ns=>ns.reduce((a,b)=>a+b,0));
test("十个开关与圆心件数一致，零件数也能设置",()=>{
  const counts=Array(36).fill(0);
  counts[5]=3;counts[13]=4;counts[27]=3;counts[34]=2;
  const rows=[{record:{counts,codes:{14:["A"],28:["B","C"],35:["D","E"]},positions:{"code:A":"中"},damageTypes:{"code:A":1,"code:B":4,"code:C":7,"code:D":1,"code:E":4}}}];
  assert.deepEqual(specs(rows,12,[]).map(x=>x.count),[12,4,1,3,3,1,1,2,1,1]);
  assert.deepEqual(specs([],0,[]).map(x=>x.count),Array(10).fill(0));
});
test("只允许宁欣操作，独立保存，旧版本冲突拒绝，逐项恢复",async()=>{
 const api=Function("json","auth",read("worker/catalog.mjs")+"\nreturn catalogApi")((v,status=200)=>Response.json(v,{status}),async r=>Response.json({name:r.headers.get("x-test")==="yes"?"宁欣":"进博"}));
 let value,n=0;
 const env={BUCKET:{get:async k=>{assert.equal(k,"quality-settings/hidden-rings");return value},put:async(k,text)=>{assert.equal(k,"quality-settings/hidden-rings");return value={etag:String(++n),json:()=>JSON.parse(text)}}}};
 const req=(body,admin=true)=>api(new Request("https://local/api/catalog?rings=1",{headers:{"oai-authenticated-user-id":"1","x-test":admin?"yes":"no"},method:body?"POST":"GET",body:JSON.stringify(body)}),env);
 let state=await (await req()).json();
 for(const {id} of specs([],0,[])){
  const body={action:"ring",revision:state.revision,id,visible:false};
  assert.equal((await req(body,false)).status,403);
  assert.deepEqual((await (await req(body)).json()).hidden,[id]);
  assert.equal((await req(body)).status,409);
  state=await (await req()).json();
  state=await (await req({...body,revision:state.revision,visible:true})).json();
  assert.deepEqual(state.hidden,[]);
 }
});
test("点状分布排除其他形态的位置，未标点状保留在分母",()=>{
 const counts=Array(36).fill(0);counts[13]=4;
 const record={counts,codes:{14:["a","b","c","d"]},damageTypes:{"code:a":1,"code:b":1,"code:c":2,"code:d":4},positions:{"code:a":"下","code:c":"上","code:d":"中"}};
 for(const r of [record,{counts,filmTotals:{forms:[2,1,0,1],positions:[0,0,1]}}]){
 const ring=specs([{record:r}],4,[]).find(x=>x.id==="ringFilmPosition");
 assert.equal(ring.count,2);
 assert.deepEqual(ring.slices,[{name:"下",count:1},{name:"未标位置",count:1}]);
 }
});
