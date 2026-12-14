import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync("dist/"+p,"utf8");
const api=Function("window","names","sum",read("js/dashboard.js").split("// 占比分母")[0]+"\n"+read("pet/handover.js")+"\n"+read("pet/inspection.js")+"\nreturn {inspectionRanks,inspectionText}")({},["甲","乙","压痕"],a=>a.reduce((n,v)=>n+v,0));
test("沿用汇总盘同数排序，分轮按时间取码，不足10码不跨轮",()=>{
 const codes=Array.from({length:25},(_,i)=>"C"+i);
 const codeTimes=Object.fromEntries(codes.map((c,i)=>["code:"+c,i]));
 const rows=[{time:2,counts:[20,20,12],codes:{3:["Z"]}},{time:1,counts:[20,20,25],codes:{3:codes.slice().reverse()},codeTimes},{deleted:true,counts:[0,0,100]},{archived:true,counts:[0,0,200]}];
 const list=api.inspectionRanks(rows);
 assert.deepEqual(list.map(x=>x.id),[1,2,3]);
 const item=list[2];
 assert.deepEqual(item.rounds[0].groups.map(x=>x.length),[10,10,5]);
 assert.deepEqual(item.rounds[1].groups,[["Z"]]);
 item.g=1;
 assert.deepEqual(api.inspectionText(item,2,"白班","中心库",Date.parse("2026-12-14T02:00Z")).split("\n"),["12月14日  白班 （中心库）","TOP3：压痕","TOP3 数量:37pcs","条码:",...codes.slice(10,20)]);
});
test("空数据、未录码、旧码顺序和整20码",()=>{
 assert.deepEqual(api.inspectionRanks([]),[]);
 const codes=Array.from({length:20},(_,i)=>"X"+(20-i));
 const list=api.inspectionRanks([{time:1,counts:[20,1,0],codes:{1:codes}}]);
 assert.equal(list.length,2);
 assert.deepEqual(list[0].rounds[0].groups,[codes.slice(0,10),codes.slice(10)]);
 assert.equal(list[1].rounds.length,0);
});
