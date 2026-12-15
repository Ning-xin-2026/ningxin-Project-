import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const api=Function("window",["dist/js/catalog-seed.js","dist/pet/handover.js"].map(f=>readFileSync(f,"utf8")).join("\n")+"\nconst catalogItems=seedItems;return {handoverCounts,handoverDate,handoverText,shiftTotal,handoverBase}")({});
test("交接班只读本期、区分点状与线状，按北京时间填日期",()=>{
 const r={counts:Array(14).fill(0),codes:{14:["A","B"]},damageTypes:{"code:A":1,"code:B":2}};
 r.counts[13]=2;r.counts[1]=3;
 const totals=api.handoverCounts([r,r,{...r,deleted:true},{...r,archived:true}]);
 assert.equal(totals.get("绝缘膜破损（点状）"),2);
 assert.equal(totals.get("绝缘膜破损"),4);
 assert.equal(totals.get("负极焊接区脏污"),6);
 assert.equal(api.handoverDate(Date.parse("2026-12-31T16:01Z")),"1月1日白班");
});
test("累计往期和当班，按选择顺序编号，返工独立填写",()=>{
 const s=api.handoverText("12月14日白班","中心库",[["负极焊接区脏污",0,3,1,2],["扣边生锈",0,0,0,0]],[["划伤",52,0],["绝缘膜破损（点状）",181,8111]]);
 assert.match(s,/白班  中心库/);
 assert.match(s,/脏污已处理OK：1pcs/);
 assert.match(s,/扣边生锈已处理NG：0pcs/);
 assert.match(s,/2.绝缘膜破损（点状）-累计数量8292pcs-当班数量181pcs/);
});
const tracking=Function("window",readFileSync("dist/pet/handover.js","utf8")+"\nreturn {reportShift,followText}")({});
test("北京时间自动识别班次，夜班跨年，重叠时段可手选",()=>{
 const now=Date.parse("2026-12-31T18:10Z");
 assert.equal(tracking.reportShift(now).label,"12月31日夜班");
 assert.equal(tracking.reportShift(Date.parse("2026-12-14T00:10Z")).label,"12月14日白班");
 assert.equal(tracking.reportShift(Date.parse("2026-12-14T00:10Z"),"夜班").label,"12月13日夜班");
});
test("持续跟踪按照模板分行，往期与当班独立",()=>{
 assert.equal(tracking.followText("12月14日白班","中心库","绝缘膜破损（点状）","2026-11-13","白班",7480,300),
"❌批量问题持续跟踪❌\n日期：12月14日白班 （中心库）\n异常类型：绝缘膜破损（点状）\n发现批量日期：11月13日白班\n往期异常总数量：7480pcs\n当班次异常数量：300pcs");
});

test("上一班累计与同班重报，空值不当零",()=>{
 const r={found:"2026-11-13",date:"2026-12-14",shift:"夜班",a:7910,total:8111};
 assert.equal(api.handoverBase(r,r),7910);
 assert.equal(api.handoverBase(r,{date:"2026-12-15",shift:"白班"}),8111);
 assert.equal(api.handoverBase(r,{...r,shift:"白班"}),null);
 assert.equal(api.shiftTotal("",181),null);
 assert.equal(api.shiftTotal("0","181"),181);
});
