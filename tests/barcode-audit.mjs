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
  const el=id=>controls[id]??={value:"",focus(){},append(){},replaceChildren(...nodes){this.lines=nodes.map(n=>n.textContent)},setAttribute(){}};
  el("shellAuditScope").value="current";
  const a="0ZZ"+"1".repeat(21), b="0ZZ"+"2".repeat(21);
  const film={film:true,archived:0}, shell={shell:true,archived:0};
  const data={groups:{film:[{code:a,locations:[film]}],shell:[{code:b,locations:[shell]}]},
    duplicates:[{code:a,locations:[film,{...film,archived:1}]}],missing:[{...film,gap:2},{...shell,gap:1}]};
  const src=scanner.match(/function isProductCode[^\n]+/)[0]+"\n"+
    scanner.slice(scanner.indexOf("function splitManualCodes"),scanner.indexOf("// 整轮已录入"))+
    read("shell-audit")+"\nshellAuditData=data;return addShellScans; function stopCamera(){}";
  const scan=Function("cameraWindow","el","data","window","cameraOnMobile","boardNode","clockFormat","acknowledgeScan",src)(
    {},el,data,{addEventListener(){},confirm:()=>true},false,(_,text)=>({textContent:text,append(...nodes){this.textContent=nodes.map(n=>n.textContent).join(" ")}}),{format:()=>""},()=>{});
  const lines=()=>el("shellAuditStatus").lines;
  scan(b);
  assert.deepEqual(lines().slice(0,6),["系统条码数量 1 码","实物数量 1 件","已核对数量 0 件","漏扫条码 1 码","多余条码 1 码待复扫","剩余差异 2 码（暂计）"]);
  el("finishAudit").onclick();
  assert.equal(lines()[4],"多余条码 1 码");
  assert.equal(lines()[5],"剩余差异 2 码");
  scan(a);
  assert.equal(lines()[2],"已核对数量 0 件");
  el("finishAudit").onclick();
  el("nextAuditRound").onclick();
  assert.equal(el("auditCount").textContent,"0");
  scan(b+"\n"+a);
  assert.equal(el("auditCount").textContent,"1");
  assert.match(el("auditRounds").textContent,/第1轮  1 件.*第2轮  1 件/);
  assert.equal(lines()[1],"实物数量 2 件");
  assert.equal(lines()[2],"已核对数量 1 件");
  assert.match(lines()[6],/蓝膜.*系统重复 0.*现场重复 1.*缺码 2/);
  el("shellScanInput").value=a;
  el("auditShell").onclick();
  assert.equal(el("shellScanInput").value,"");
  assert.match(lines()[6],/壳体.*缺码 1/);
  scan(b);
  el("finishAudit").onclick();
  assert.equal(lines()[5],"剩余差异 0 码");
  el("clearShellScans").onclick();
  assert.equal(lines()[1],"实物数量 0 件");
  el("auditFilm").onclick();
  assert.equal(el("shellScanInput").value,a);
  el("shellAuditScope").value="all";
  el("shellAuditScope").onchange();
  assert.equal(lines()[1],"实物数量 2 件");
  assert.match(lines()[6],/系统重复 1/);
});

test("核查与录入共用相机，复扫不写草稿，手动录入释放镜头，电脑端常闭",async()=>{
  const read=file=>readFileSync(new URL("../dist/js/"+file+".js",import.meta.url),"utf8");
  const scanner=read("scanner");
  const part=(start,end)=>scanner.slice(scanner.indexOf(start),scanner.indexOf(end,scanner.indexOf(start)));
  const code=part('"use strict";',"// 次数统计")+part("function stopCamera()", "\n}\n")+"\n}\n"+
    part("// 两页共用镜头","// 手动录入时释放镜头")+read("shell-audit")+
    "\nreturn {mountScanner,setAuditMode,stopCamera,startCamera,rotateCamera}";
  for (const mobile of [true,false]) {
    let frame,stopped=0,opened=0,recorded=0;
    const nodes={};
    const el=id=>nodes[id]??={style:{},value:"",focus(){},append(){},before(){},after(){},setAttribute(){},
      closest:()=>el("window"),clientWidth:320,clientHeight:180,videoWidth:640,videoHeight:480,readyState:2,play:async()=>{}};
    el("camera").parentElement=el("tools");
    const track={stop(){stopped++}};
    const navigator={userAgent:mobile?"iPhone":"Windows",mediaDevices:{async getUserMedia(){
      opened++;return {getTracks:()=>[track],getVideoTracks:()=>[track]};
    }}};
    const document={createComment:()=>el("comment"),createElement:()=>({getContext:()=>({drawImage(){},getImageData(){}})})};
    const product="0ZZ"+"1".repeat(21);
    const context={el,navigator,document,window:{addEventListener(){}},username:"宁欣",classifyDialog:{},
      cancelAnimationFrame(){},requestAnimationFrame(fn){frame=fn},recordScannedCode(){recorded++},
      decodeProduct:()=>product,splitManualCodes:s=>[s],isProductCode:()=>true,acknowledgeScan(){}};
    const api=Function(...Object.keys(context),code)(...Object.values(context));
    api.stopCamera();
    api.mountScanner(true);
    api.setAuditMode(false);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(opened,Number(mobile));
    if(mobile){
      frame(300);frame(600);
      assert.equal(el("auditCount").textContent,"1");
      await el("zoom").onclick();
      api.rotateCamera.onclick();
      assert.match(el("scanVideo").style.transform,/rotate\(90deg\) scale\(2\)/);
      api.setAuditMode(true);
      assert.equal(stopped,1);
      assert.equal(el("scanVideo").srcObject,null);
      frame(900);
    }
    el("auditShell").onclick();
    assert.equal(el("auditCount").textContent,"0");
    el("auditGun").value=product;
    el("auditGunForm").onsubmit({preventDefault(){}});
    assert.equal(el("auditCount").textContent,"1");
    assert.equal(recorded,0);
    api.mountScanner(false);
  }
});
