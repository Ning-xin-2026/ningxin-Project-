import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=f=>readFileSync("dist/pet/"+f+".js","utf8");
const {parsePrevious,followText}=Function("window",src("handover")+"\n"+src("previous")+"\nreturn {parsePrevious,followText}")({});
const name="绝缘膜破损（点状）";
const msg=followText("12月14日白班","中心库",name,"2026-11-13","白班",7480,300);
const read=s=>parsePrevious(s,new Set([name]),Date.parse("2026-12-14T14:00Z"));
test("合算兼容第二栏原文、换行、双地点和细分类",()=>{
 const x=read(msg);
 assert.equal(x.total,7780);
 assert.equal(x.found,"2026-11-13");
 assert.equal(x.place,"中心库");
 assert.equal(read(msg.replaceAll("\n","\r\n")+"\r\n").key,x.key);
 assert.notEqual(read(msg.replace("中心库","BBA")).key,x.key);
 assert.equal(read(msg.replace("300pcs","301pcs")).key,x.key);
});
test("跨年夜班发现日期不丢失",()=>{
 const x=read(followText("1月1日白班","BBA",name,"2025-12-31","夜班",0,25));
 assert.equal(x.found,"2025-12-31");assert.equal(x.date,"2026-01-01");
 assert.equal(x.total,25);
});
test("拒绝不可识别、日期错误、拼接播报、负数与超大数量",()=>{
 for(const v of [msg+"\n"+msg,msg.replace(name,"别的项目"),msg.replace("11月13","2月29"),msg.replace("11月13日白班","12月14日夜班"),msg.replace("300pcs","-2pcs"),msg.replace("300pcs","99999999999999999pcs"),msg.replace("中心库","别处")])assert.throws(()=>read(v));
});

const pair=Function("window",src("previous")+"\nreturn pairReports")({});
const hand=`12月14日  夜班  中心库
一、返工类型汇总
负极焊接区脏污当班总数：15pcs
二、当班批量问题汇总：
1.绝缘膜破损（点状）-累计数量4521pcs-当班数量121pcs
2.极柱残缺-累计数量91pcs-当班数量15pcs
[图片]`;
const track=`❌批量问题持续跟踪❌
日期：12月14日夜班 （中心库）
异常类型：绝缘膜破损（点状）
发现批量日期：11月13日白班
往期异常总数量：4400pcs
当班次异常数量：120pcs
条码
上部破损
TEST001
[图片]`;
const parsePair=s=>pair(s,new Set([name,"极柱残缺"]),Date.parse("2026-12-15T06:00Z"));
test("整段企微原文任意顺序，取交接班累计和跟踪发现日期",()=>{
 for(const s of [hand+"\n"+track,track+"\r\n"+hand,(hand+"\n"+track).replaceAll("：",":").replaceAll("中心库","（BBA）").replace("（（BBA））","（BBA）")]){
   const x=parsePair(s);
   assert.equal(x.total,4521);assert.equal(x.b,121);assert.equal(x.found,"2026-11-13");assert.equal(x.first,"11月13日白班");
   assert.ok(!JSON.stringify(x).includes("TEST001"));
 }
});
test("缺失、重名、不同地点和类型不能混填",()=>{
 for(const s of [hand,track,hand+"\n"+track.replace("中心库","BBA"),hand+"\n"+track.replace(name,"极柱划痕"),hand.replace("极柱残缺",name)+"\n"+track])assert.throws(()=>parsePair(s));
});

test("跨日跨班按交接班保存累计，跟踪只提供发现时间",()=>{
 const next=track.replace("12月14日夜班","12月15日白班").split("当班次异常数量")[0];
 for(const other of [next,track.replace("夜班","白班")]){
   const x=parsePair(hand+"\n"+other);
   assert.equal(x.crossShift,true);
   assert.equal(x.total,4521);
   assert.equal(x.day,"12月14日夜班");
   assert.equal(x.found,"2026-11-13");
   assert.equal(x.first,"11月13日白班");
 }
 assert.throws(()=>parsePair(hand+"\n"+next.replace("中心库","BBA")));
 assert.throws(()=>parsePair(hand+"\n"+next.replace("12月15日","2月30日")));
});

test("手动与自动取相同基数，交接、跟踪与发现分别记时",()=>{
 const {handoverBase,shiftTotal}=Function("window",src("handover")+"\nreturn {handoverBase,shiftTotal}")({});
 const x=parsePair(hand.replace("4521","120").replace("121pcs","20pcs")+"\n"+track.replace("12月14日夜班","12月15日白班"));
 assert.deepEqual([x.date,x.shift,x.source,x.sourceShift,x.found],["2026-12-14","夜班","2026-12-15","白班","2026-11-13"]);
 assert.equal(shiftTotal(handoverBase(x,x),20),120);
 assert.equal(handoverBase(x,{date:x.source,shift:x.sourceShift}),120);
 assert.equal(handoverBase(x,{date:x.date,shift:"白班"}),null);
});
test("普通盖板旧称匹配新称，刻痕独立",()=>{
 const label="盖板划伤（普通）";
 for(const old of ["盖板划伤普通","普通盖板划伤",label]){
  const x=pair(hand.replace(name,old)+"\n"+track.replace(name,label),new Set([label]),Date.parse("2026-12-15T06:00Z"));
  assert.equal(x.name,label);
 }
 assert.throws(()=>parsePair(hand+"\n"+track.replace(name,"盖板（刻痕）")));
});
test("不将未来日期默认为去年，支持明确年份与跨年核对",()=>{
 assert.throws(()=>read(msg.replace("11月13日","12月18日")),/晚于/);
 assert.throws(()=>read(msg.replace("12月14日","12月15日")),/晚于/);
 assert.equal(read(msg.replace("11月13日","2025年12月18日")).found,"2025-12-18");
 assert.equal(read(msg.replace("12月14日","1月1日").replace("11月13日","12月31日")).inferred,true);
 assert.throws(()=>read(msg.replace("11月13日","2025年2月29日")));
});
