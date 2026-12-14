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
