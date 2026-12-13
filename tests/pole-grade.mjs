import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=name=>readFileSync(new URL("../dist/js/"+name+".js",import.meta.url),"utf8");
const seed=read("catalog-seed"), board=read("dashboard"), damage=read("damage");
const {stats,group,titles}=Function("sum",seed.slice(seed.indexOf("const subtypeNames="))+
  board.slice(board.indexOf("function gradedShellStats"),board.indexOf("function renderBoard"))+
  damage.slice(damage.indexOf("function severityGroup"),damage.indexOf("function resetSeverity"))+
  "return {stats:gradedShellStats,group:severityGroup,titles:shellSubtypeTitles[6]}")(ns=>ns.reduce((a,b)=>a+b,0));
test("极柱残缺分级与建军汇总一致，无码、历史未分级计入分母，扣边独立",()=>{
 const counts=Array(36).fill(0);
 counts[5]=6; counts[27]=1;
 const record={counts,codes:{6:["A","B","C","D","E"],28:["F"]},
 damageTypes:{"code:A":1,"code:B":2,"code:C":3,"code:D":3,"code:F":7}};
 const expected=["轻","中","重","未分类"].map((name,i)=>({name,count:[1,1,2,2][i]}));
 assert.deepEqual(stats([{record}],6),expected);
 assert.deepEqual(stats([{record:{counts,shellTotals:{6:[1,1,2]}}}],6),expected);
 assert.deepEqual(stats([{record}],28),[{name:"开裂 · 轻",count:1}]);
 assert.equal(group(6,0).base,1);
 assert.deepEqual(titles,["极柱残缺（轻）","极柱残缺（中）","极柱残缺（重）"]);
});
