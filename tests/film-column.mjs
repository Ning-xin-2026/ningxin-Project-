import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const {seedItems,workbookSheets,excelFile}=Function("const utf8=new TextEncoder();"+read("dist/js/catalog-seed.js")+"\n"+read("worker/excel.mjs")+"\nreturn {seedItems,workbookSheets,excelFile}")();
test("反膜异物仅对齐条码表，保留20、21及后续列",async()=>{
  const counts=seedItems.map(x=>[20,21,1].includes(x.id)?1:0);
  const records=[{time:1,counts,codes:{20:["020"],21:["021"],1:["001"]}}];
  const rows=(data,kind)=>workbookSheets(data,kind,seedItems)[0][1];
  const [h,r]=rows(records,"codes"),i=h.indexOf("20. 绝缘膜异物");
  assert.deepEqual(h.slice(i,i+3),["20. 绝缘膜异物","反膜异物","21. 二维码偏移"]);
  assert.deepEqual(r.slice(i,i+4),["020",null,"021","001"]);
  assert.deepEqual(rows([],"codes")[0],h);
  assert.ok(!rows(records,"log")[0].includes("反膜异物"));
  const xml=await excelFile(records,"codes",seedItems).text();
  assert.match(xml,/反膜异物/);
  assert.match(xml,/r="K2"[^]*?>020<[^]*?r="M2"[^]*?>021</);
  assert.ok(!xml.includes('r="L2"'));
});
