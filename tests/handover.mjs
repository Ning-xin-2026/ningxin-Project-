import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const api=Function("window",["dist/js/catalog-seed.js","dist/pet/handover.js"].map(f=>readFileSync(f,"utf8")).join("\n")+"\nconst catalogItems=seedItems;return {handoverCounts,handoverDate,handoverText}")({});
test("交接班只读本期、区分点状与线状，按北京时间填日期",()=>{
 const r={counts:Array(14).fill(0),codes:{14:["A","B"]},damageTypes:{"code:A":1,"code:B":2}};
 r.counts[13]=2;r.counts[1]=3;
 const totals=api.handoverCounts([r,r,{...r,deleted:true},{...r,archived:true}]);
 assert.equal(totals.get("绝缘膜破损（点状）"),2);
 assert.equal(totals.get("绝缘膜破损"),4);
 assert.equal(totals.get("负极焊接区脏污"),6);
 assert.equal(api.handoverDate(Date.parse("2026-12-31T16:01Z")),"1月1日白班");
});
test("累计始终留空，按选择顺序编号，返工独立填写",()=>{
 const s=api.handoverText("12月14日白班","中心库",[["负极焊接区脏污",0,3,1,2],["扣边生锈",0,0,0,0]],[["划伤",52],["绝缘膜破损（点状）",251]]);
 assert.match(s,/白班  中心库/);
 assert.match(s,/脏污已处理OK：1pcs/);
 assert.match(s,/扣边生锈已处理NG：0pcs/);
 assert.match(s,/2.绝缘膜破损（点状）-累计数量 +pcs-当班数量251pcs/);
});
