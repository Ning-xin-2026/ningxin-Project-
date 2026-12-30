import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const seed=read("dist/js/catalog-seed.js");
const specs=Function("sum",seed.slice(seed.indexOf("const subtypeNames="))+read("dist/js/dashboard.js")+"\nreturn ringSpecs")(ns=>ns.reduce((a,b)=>a+b,0));
test("各项开关与圆心件数一致，零件数也能设置",()=>{
  const counts=Array(36).fill(0);
  counts[5]=3;counts[13]=4;counts[27]=3;counts[34]=2;
  const rows=[{record:{counts,codes:{14:["A"],28:["B","C"],35:["D","E"]},positions:{"code:A":"中"},damageTypes:{"code:A":1,"code:B":4,"code:C":7,"code:D":1,"code:E":4}}}];
  assert.deepEqual(specs(rows,12,[]).map(x=>x.count),[12,4,1,1,0,3,3,1,1,2,1,0,0,1]);
  assert.deepEqual(specs([],0,[]).map(x=>x.count),Array(13).fill(0));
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
 assert.deepEqual(ring.slices,[{name:"下",count:1},{name:"未分类",count:1}]);
 }
});

test("35、36 同时支持三类凹坑九档，新旧条码可保存、导出，汇总件数不变",()=>{
 const damage=read("dist/js/damage.js");
 const api=Function(seed+read("worker/excel.mjs")+read("worker/rounds.mjs")+
   damage.slice(damage.indexOf("function severityGroup"),damage.indexOf("function resetSeverity"))+
   "\nreturn {severityGroup,workbookSheets,validRound,pitShapes}")();
 const catalog=Array.from({length:36},(_,n)=>({id:n+1,name:"项目"+(n+1),enabled:true,group:"壳体类"}));
 const counts=Array(36).fill(0);
 const record={counts,codes:{},damageTypes:{}};
 assert.deepEqual(api.pitShapes.filter(s=>!s.legacy).map(s=>s.name),["点状凹坑","圆形凹坑","弧形凹坑"]);
 for(const id of [35,36]){
   const codes=record.codes[id]=[];
   for(const [base,shape] of [[1,"点状"],[9,"圆形"],[12,"弧形"],[4,"普通"]]){
     for(let i=0;i<3;i++){
       const code=id+"-"+(base+i);
       codes.push(code);record.damageTypes["code:"+code]=base+i;
       assert.equal(api.severityGroup(id,base+i).name,shape+"凹坑");
     }
   }
   counts[id-1]=codes.length;
 }
 assert.ok(api.validRound(record,catalog));
 const sheet=api.workbookSheets([record],"codes",catalog)[0][1];
 const col=id=>sheet[0].findIndex(label=>label.startsWith(id+". "));
 assert.equal(sheet[4][col(35)],"35-9（负极焊接区凹坑（圆形凹坑 · 轻））");
 assert.equal(sheet[9][col(36)],"36-14（负极焊接区凹坑（弧形凹坑 · 重））");
 assert.match(sheet[10][col(35)],/普通凹坑 · 轻/);
 const rings=specs([{record}],24,[]).filter(r=>r.id.startsWith("ringPit"));
 assert.deepEqual(rings.map(r=>r.count),[24,6,6,6,6]);
 assert.deepEqual(rings[0].slices.map(s=>s.name),["点状凹坑","圆形凹坑","弧形凹坑","普通凹坑（历史）"]);
 record.damageTypes["code:35-1"]=15;
 assert.equal(api.validRound(record,catalog),false);
});

test("黑色不良品箱整轮归属，点状来源和位置使用不同分母，汇总权限结果一致",()=>{
 const make=(n,flag)=>{const codes=Array.from({length:n+1},(_,i)=>String(i));
 const counts=Array(36).fill(0);counts[13]=codes.length;
 return {record:{counts,blackBoxLine:flag,codes:{14:codes},
   damageTypes:Object.fromEntries(codes.map((c,i)=>["code:"+c,i===n?2:1])),
   positions:Object.fromEntries(codes.map((c,i)=>["code:"+c,i<40?"上":i<50?"中":"下"]))}}};
 const selected=make(80,true),other=make(30,false),legacy=make(120);
 const summary={record:{counts:[],filmTotals:{forms:[230,3],positions:[110,20,100],linePoints:{count:80,other:30,positions:[40,10,30]}}}};
 const pair=rows=>specs(rows,232,[]).filter(r=>r.id.startsWith("ringLine"));
 for(const rows of [[selected,other,legacy],[summary]]){
   const [source,pos]=pair(rows);
   assert.equal(source.count,230);assert.deepEqual(source.slices.map(x=>x.count),[80,30,120]);
   assert.equal(source.slices[2].name,"未分类");
   assert.equal(pos.count,80);assert.deepEqual(pos.slices.map(x=>x.count),[40,10,30]);
 }
 delete selected.record.positions["code:0"];
 assert.deepEqual(pair([selected])[1].slices.at(-1),{name:"未分类",count:1});
 selected.record.blackBoxLine=false;
 assert.equal(pair([selected,other])[1].count,0);
});

test("线体对比区分全部破损、点状、未分类与无归属轮次",()=>{
 const stats=Function("sum",seed.slice(seed.indexOf("const subtypeNames="))+read("dist/js/dashboard.js")+"\nreturn lineBreakdown")(ns=>ns.reduce((a,b)=>a+b,0));
 const make=(n,flag,pos)=>({record:{counts:[...Array(13).fill(0),n],blackBoxLine:flag,codes:{14:["x","y"]},damageTypes:{"code:x":1,"code:y":2},positions:{"code:x":pos}}});
 const lines=stats([make(4,true,"上"),make(2,false,"下"),make(3,undefined)]);
 assert.deepEqual(lines.map(x=>[x.total,x.points,...x.positions]),[[4,1,1,0,0,0,0,0,0,0,0,0],[2,1,0,0,1,0,0,0,0,0,0,0],[3,1,0,0,0,0,0,0,0,0,0,0]]);
 assert.deepEqual(stats([{record:{filmTotals:{lines}}}]),lines);
 assert.deepEqual(stats([]).map(x=>x.total),[0,0,0]);
});

test("14.1 三类与未分类分母一致，14.2 不混入线条，导出保留分类",()=>{
 const api=Function(seed+read("worker/excel.mjs")+read("worker/rounds.mjs")+"\nreturn {validRound,seedItems,workbookSheets}")();
 const counts=api.seedItems.map(()=>0); counts[13]=6;
 const record={counts,codes:{14:["a","b","c","d","e","f"]},positions:{},damageTypes:{},blackBoxLine:true,time:1};
 const kinds=["单点","线条","密集（小）","密集（大）"];
 record.codes[14].forEach((code,i)=>{
   record.damageTypes["code:"+code]=i===5?2:1;
   if(i<4)record.positions["code:"+code]=kinds[i];
 });
 assert.ok(api.validRound(record,api.seedItems));
 const ring=specs([{record}],6,[]).find(s=>s.id==="ringFilmPosition");
 assert.equal(ring.count,5);
 assert.deepEqual(ring.slices,[{name:"单点",count:1},{name:"密集",count:2},{name:"线状",count:1},{name:"未分类",count:1}]);
 const summary={counts,filmTotals:{forms:[7],positions:[0,0,0,1,1,1,0,1,1,1]}};
 const merged=specs([{record:summary}],7,[]).find(s=>s.id==="ringFilmPosition");
 assert.deepEqual(merged.slices.map(x=>x.count),[1,3,2,1]);
 const text=JSON.stringify(api.workbookSheets([record],"codes",api.seedItems));
 for(const k of kinds)assert.ok(text.includes("点状 "+k));
 record.positions["code:b"]="线状";
 assert.ok(api.validRound(record,api.seedItems));
 record.positions["code:f"]="线状";
 assert.equal(api.validRound(record,api.seedItems),false);
});
test("12月26日上午一次性转换，保护历史、正午、其他形态和未标",async()=>{
 const {convert}=await import("../scripts/point-1226.mjs");
 const time=Date.parse("2026-12-26T11:59:59+08:00");
 const r={time,codes:{14:[1,2,3,4,5,6,7]},positions:{},damageTypes:{},codeTimes:{"code:5":time+1000,"code:6":time-86400000}};
 for(const [i,p] of ["上","中","下","中","上","下"].entries())r.positions["code:"+(i+1)]=p;
 for(const id of r.codes[14])r.damageTypes["code:"+id]=id===4?2:1;
 assert.deepEqual(convert(r),["单点","线条","密集"]);
 assert.deepEqual(convert(r),[]);
 assert.deepEqual(Object.values(r.positions),["单点","线条","密集","中","上","下"]);
});
