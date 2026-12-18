import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync("dist/"+p,"utf8");
const api=Function("window","names","sum",read("js/dashboard.js").split("// 占比分母")[0]+"\n"+read("pet/top5.js")+"\nreturn {shipmentStats,shipmentText}")({},["绝缘膜破损","绝缘膜异物","极柱划痕","盖板划伤","负极焊接区划痕/非脏污类暗痕","其他","其他2","其他3","其他4","其他5"],a=>a.reduce((n,v)=>n+v,0));
test("本期跨班扫码数、前三批次、主项排名及投入数分母",()=>{
  const codes=(batch,n)=>Array.from({length:n},(_,i)=>"0ZZCE11431B00S"+batch+i);
  const old={codes:{1:codes("OLD",999)}};
  const s=api.shipmentStats([{time:1,codes:{1:codes("GAT",194),2:codes("GAV",126),3:codes("GAW",72)}},
    {time:999999999,codes:{4:codes("AAA",35),5:codes("BBB",33),6:codes("CCC",32),7:codes("DDD",32)}},
    ...Array.from({length:3},(_,i)=>({codes:{[8+i]:codes("EE"+i,i===0?32:31)}})),{deleted:true,...old},{archived:true,...old}]);
  assert.deepEqual(s.lots,["GAT","GAV","GAW"]);
  const sample=s;
  const show=g=>api.shipmentText(sample,"欧洲","夜班",g,Date.parse("2026-12-16T17:00Z"));
  assert.match(show("100658"),/12月17日夜班[\s\S]*101276pcs[\s\S]*6102ppm/);
  assert.deepEqual(show("100658").match(/\d+PPM/g),["1916PPM","1244PPM","711PPM","346PPM","326PPM"]);
  for(const g of ["","-1","1.5","1e3"])assert.equal(show(g),"");
  assert.equal(api.shipmentStats([{counts:[99],codes:{1:["未知",""]}}]).total,0);
  assert.equal(s.total,618);
});
