import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

// 夹具仅使用虚构编号，不接触真实工作台。
const code = readFileSync(new URL("../worker/rounds.mjs", import.meta.url), "utf8");
const audit = Function("auth","json","ensureRoundStore","readCatalog", code+"\nreturn shellAudit")(
  async r => Response.json({name:r.headers.get("user")==="admin"?"宁欣":"进博"}),
  (body,status=200)=>Response.json(body,{status}),async()=>{},
  async()=>({items:[{id:1,group:"壳体类"},{id:10,group:"蓝膜类"},{id:40,group:"蓝膜类"}]})
);
function row(codes,archived=0) {
  const counts=Array(40).fill(0);
  for(const [id,values] of Object.entries(codes)) counts[id-1]=values.length;
  if (!archived) { counts[0]++; counts[9]+=2; }
  return {archived,payload:JSON.stringify({counts,codes,time:2-archived})};
}
const results=[row({1:["a","b"],10:[" A ","C"],40:["D"]}),row({10:["c","E"]},1)];
const env={DB:{prepare:()=>({all:async()=>({results})})}};
const req=new Request("http://localhost/",{headers:{user:"admin"}});
test("蓝膜、壳体分别统计，跨类与归档重复保留位置",async()=>{
  const {groups,duplicates,missing}=await (await audit(req,env,true)).json();
  assert.deepEqual(groups.film.map(x=>x.code),["A","C","D","E"]);
  assert.deepEqual(groups.shell.map(x=>x.code),["A","B"]);
  assert.deepEqual(duplicates.map(x=>x.code),["A","C"]);
  assert.deepEqual(duplicates[1].locations.map(l=>l.archived),[0,1]);
  assert.deepEqual(missing.map(x=>[x.shell,x.gap]),[[true,1],[false,2]]);
});
test("旧接口仍只返回壳体，非宁欣不能核查",async()=>{
  const old=await (await audit(req,env)).json();
  assert.equal(old.shellCodes.length,2);
  assert.equal(old.duplicates.length,1);
  assert.equal(old.missing.length,1);
  assert.equal((await audit(new Request(req.url),{},true)).status,403);
});

test("复扫清单、待粘贴内容和清空操作按类别隔离，默认只查本期",async()=>{
  const read=file=>readFileSync(new URL("../dist/js/"+file+".js",import.meta.url),"utf8");
  const scanner=read("scanner");
  const controls={};
  const el=id=>controls[id]??={value:"",focus(){},append(){},replaceChildren(){},setAttribute(){}};
  el("shellAuditScope").value="current";
  const a="0ZZ"+"1".repeat(21), b="0ZZ"+"2".repeat(21);
  const film={film:true,archived:0}, shell={shell:true,archived:0};
  const data={groups:{film:[{code:a,locations:[film]}],shell:[{code:b,locations:[shell]}]},
    duplicates:[{code:a,locations:[film,{...film,archived:1}]}],missing:[{...film,gap:2},{...shell,gap:1}]};
  const src=scanner.match(/function isProductCode[^\n]+/)[0]+"\n"+
    scanner.slice(scanner.indexOf("function splitManualCodes"),scanner.indexOf("// 整轮已录入"))+
    read("shell-audit")+"\nshellAuditData=data;return addShellScans";
  const scan=Function("el","data","window","cameraOnMobile","boardNode","clockFormat","acknowledgeScan",src)(
    el,data,{addEventListener(){}},false,()=>({append(){}}),{format:()=>""},()=>{});
  const status=()=>el("shellAuditStatus").textContent;
  scan(a+"\n"+a+"\n"+b);
  assert.match(status(),/蓝膜系统 1 码，已复扫 2.*未登记 1.*系统重复 0.*现场重复 1.*缺码 2/);
  el("shellScanInput").value=a;
  el("auditShell").onclick();
  assert.equal(el("shellScanInput").value,"");
  assert.match(status(),/壳体系统 1 码，已复扫 0.*缺码 1/);
  scan(b);
  assert.match(status(),/本次未扫到 0/);
  el("clearShellScans").onclick();
  assert.match(status(),/已复扫 0/);
  el("auditFilm").onclick();
  assert.equal(el("shellScanInput").value,a);
  el("shellAuditScope").value="all";
  el("shellAuditScope").onchange();
  assert.match(status(),/已复扫 2.*系统重复 1/);
});
