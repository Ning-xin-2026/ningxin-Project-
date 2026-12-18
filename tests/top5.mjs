import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync("dist/"+p,"utf8");
const api=Function("window","names","sum",read("js/dashboard.js").split("// 占比分母")[0]+"\n"+read("js/catalog-seed.js").slice(read("js/catalog-seed.js").indexOf("function roundOverkill"))+"\n"+read("pet/handover.js")+"\n"+read("pet/top5.js")+"\nreturn {shipmentStats,shipmentText,overkillReport}")({},["绝缘膜破损","绝缘膜异物","极柱划痕","盖板划伤","负极焊接区划痕/非脏污类暗痕","其他","其他2","其他3","其他4","其他5"],a=>a.reduce((n,v)=>n+v,0));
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
test("过杀按本期已保存条码与两类过杀计算，跨夜使用开班日期",()=>{
  const rows=[{codes:{1:Array.from({length:584},(_,i)=>String(i))},filmOverkill:171},
    {shellOverkill:57},{archived:true,filmOverkill:50},{deleted:true,shellOverkill:50}];
  const now=Date.parse("2026-12-18T08:32:00+08:00");
  const report=(r,shift="夜班")=>api.overkillReport(api.shipmentStats(r),"BBA",shift,now);
  assert.equal(report(rows),`G11-BBA出货电芯目检过杀数据统计（目检翻包）
日期：12月17日  夜班
抽检不良总数：812pcs
抽检过杀总数: 228pcs
过杀类型
绝缘膜不良过杀:171pcs /210591ppm
壳体类不良过杀:57pcs /70197ppm
总过杀率：280788ppm`);
  assert.match(report(rows,"白班"),/12月18日  白班/);
  assert.equal(report([]),"");
  assert.match(report([{codes:{1:["A"]},filmOverkill:1,shellOverkill:1}]),/总过杀率：666667ppm/);
  assert.match(report([{codes:{1:["A"]},filmOverkill:0,shellOverkill:0}]),/总过杀率：0ppm/);
});
