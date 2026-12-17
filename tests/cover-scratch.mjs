import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const damage=read("dist/js/damage.js");
const {damageTitle,damageDetail,validRound,seedItems}=Function(
  read("dist/js/catalog-seed.js")+"\n"+read("worker/rounds.mjs")+"\n"+
  damage.slice(damage.indexOf("const damageTitle="),damage.indexOf("function updateScanTotal"))+
  "return {damageTitle,damageDetail,validRound,seedItems}"
)();
test("盖板划伤保留旧编号，刻痕独立计数并通过提交校验",()=>{
  assert.deepEqual([1,2,3].map(type=>damageTitle(type,26)),
    ["26.1 盖板划伤（普通）","26.2 盖板划伤（太阳纹）","26.3 盖板（刻痕）"]);
  const counts=Array(seedItems.length).fill(0);
  counts[25]=4;
  const round={counts,codes:{26:["A","B","C"]},damageTypes:{"code:A":1,"code:B":2,"code:C":3}};
  assert.equal(validRound(round,seedItems),true);
  assert.equal(damageDetail(round,26),"普通 1 件 · 太阳纹 1 件 · 刻痕 1 件 · 未分类 1 件");
  round.damageTypes["code:C"]=4;
  assert.equal(validRound(round,seedItems),false);
});
