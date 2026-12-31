import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync("dist/"+p,"utf8");
const api=Function("window","names","sum",read("js/dashboard.js").split("// 占比分母")[0]+"\n"+read("js/catalog-seed.js").slice(read("js/catalog-seed.js").indexOf("function roundOverkill"))+"\n"+read("pet/handover.js")+"\n"+read("pet/top5.js")+"\nreturn {shipmentStats,shipmentText,overkillReport,missReport}")({},["绝缘膜破损","绝缘膜异物","极柱划痕","盖板划伤","负极焊接区划痕/非脏污类暗痕","其他","其他2","其他3","其他4","其他5"],a=>a.reduce((n,v)=>n+v,0));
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
总过杀率：280788ppm
点状放行数量：0pcs（不计入过杀）`);
  assert.match(report(rows,"白班"),/12月18日  白班/);
  assert.equal(report([]),"");
  const example=report([{filmOverkill:100,shellOverkill:0,pointOverkill:80,codes:{1:["A"]}}]);
  assert.match(example,/抽检不良总数：101pcs\n抽检过杀总数: 100pcs/);
  assert.match(example,/总过杀率：990099ppm\n点状放行数量：80pcs/);
  assert.match(report([{filmOverkill:0,shellOverkill:0,pointOverkill:80}]),/总过杀率：—\n点状放行数量：80pcs/);
  assert.match(report([{codes:{1:["A"]},filmOverkill:1,shellOverkill:1}]),/总过杀率：666667ppm/);
  assert.match(report([{codes:{1:["A"]},filmOverkill:0,shellOverkill:0}]),/总过杀率：0ppm/);
});
test("企微按件数计入无码补录，保留公式占位，样例 50 列与 32 小项一致",()=>{
 const {wecomRow,wecomStats}=Function("window","names","sum",read("js/dashboard.js").split("// 占比分母")[0]+read("js/catalog-seed.js").slice(read("js/catalog-seed.js").indexOf("function roundOverkill"))+read("pet/top5.js")+";return {wecomRow,wecomStats}")({},Array(36).fill("测试"),a=>a.reduce((n,v)=>n+v,0));
 const counts=[13,0,10,2,6,66,1,2,3,13,11,3,31,286,2,0,0,3,10,75,0,1,0,0,4,1,0,3,0,0,0,0,0,0,1,0];
 const data=wecomStats([{counts,lots:{GBF:4,GBG:8,GAR:2},filmOverkill:200,shellOverkill:45,pointOverkill:400},{deleted:true,counts}],true);
 const row=direction=>wecomRow(data,direction,"80100","14","21","30").split("\t");
 assert.deepEqual(row("欧洲"),"GBG/GBF 80647 80100 _ _ _ _ _ 0 99.97% 792 245 _ _ 14 _ 21 30 13 11 3 31 286 2 0 0 3 10 75 0 0 13 0 10 2 6 66 1 2 3 1 0 0 4 1 0 3 0 0 1".replaceAll("_","").split(" "));
 assert.equal(row("BBA")[9],"99.98%");
 assert.equal(wecomStats([{counts:[3],codes:{1:["未知","0ZZCE11431B00SGBG0000001"]}}]).uncoded,2);
});
test("漏杀复用企微抽检口径，方向、日期和零件数边界",()=>{
 const report=(good,miss,direction="欧洲")=>api.missReport(direction,"夜班",good,miss,"2026-12-19");
 assert.equal(report("67500","15"),`G11-欧洲出货电芯抽检漏杀统计（目检翻包）
日期: 12月19日 夜班
抽检总数:33765pcs
漏杀总数:15pcs
漏杀率:444PPM`);
 assert.match(report("67500","15","BBA"),/67515pcs[\s\S]*222PPM/);
 assert.match(report("101","0"),/50\.5pcs[\s\S]*:0PPM/);
 for(const v of ["","-1","1.5","1e3"])assert.equal(report("10",v),"");
 assert.equal(report("0","0"),"");
});

test("12月19日欧洲白班为40064件、14件、349PPM，不能混用夜班样例",()=>{
 assert.equal(api.missReport("欧洲","白班","80100","14","2026-12-19"),`G11-欧洲出货电芯抽检漏杀统计（目检翻包）
日期: 12月19日 白班
抽检总数:40064pcs
漏杀总数:14pcs
漏杀率:349PPM`);
});
