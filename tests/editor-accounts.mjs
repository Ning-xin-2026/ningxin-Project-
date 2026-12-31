import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import app from "../worker/service.mjs";

test("两个新增账号与现有录入员同权限，未配置时拒绝登录",async()=>{
  const env={ROUND_SESSION_SECRET:crypto.randomUUID(),ROUND_EDITOR_R_PASSWORD:crypto.randomUUID()};
  const request=(path,body,token)=>app.fetch(new Request("https://test.invalid/api/"+path,{
    headers:{"oai-authenticated-user-id":"local",...(token?{Authorization:"Bearer "+token}:{})},
    ...(body?{method:"POST",body:JSON.stringify(body)}:{})
  }),env);
  for(const [name,key] of [["美少女","ROUND_EDITOR_M_PASSWORD"],["燕子","ROUND_EDITOR_Z_PASSWORD"],["大茹","ROUND_EDITOR_R_PASSWORD"]]){
    const password=env[key]||crypto.randomUUID();
    if(!env[key]){
      assert.equal((await request("login",{name,password})).status,401);
      env[key]=async input=>input===password;
    }
    assert.equal((await request("login",{name,password:"wrong"})).status,401);
    const {token}=await (await request("login",{name,password})).json();
    assert.deepEqual(await (await request("session",null,token)).json(),{name,deleteAllowed:false});
    for(const path of ["wecom-archive","batch-journal"])assert.equal((await request(path,null,token)).status,403);
    for(const file of ["dist/js/state.js","dist/pet/handover.js","worker/rounds.mjs","worker/service.mjs"])
      assert.ok(readFileSync(file,"utf8").split("\n").some(line=>line.includes("大茹")&&line.includes("进博")&&line.includes("一亮")&&line.includes(name)));
  }
});

test("录入员可确认删除一件无码，不能删整轮，取消或验证失败不扣件",async()=>{
  const state=readFileSync("dist/js/state.js","utf8"),scan=readFileSync("dist/js/scanner.js","utf8");
  const build=Function("name","draft","confirmDelete","authorizeWrite",state.slice(state.indexOf("const accounts ="),state.indexOf("// 优先恢复"))+
    'username=name; const el=()=>({}),scanId=1,damageType=0,boardNode=()=>({append(b){if(b.type==="button")this.button=b}}),document={createElement:()=>({})},persist=()=>{},renderCodes=()=>{},updateScanTotal=()=>{};'+
    scan.slice(scan.indexOf("function renderUnknownRow"),scan.indexOf("function markStarted"))+
    'return {canDelete,renderUnknownRow}');
  for(const name of ["进博","一亮","大茹","美少女","燕子","宁欣","建军","丁工","访客"]){
    let allow=false,verified=false,button;
    const draft={counts:[2],codes:{1:["A"]}};
    const api=build(name,draft,async()=>allow,async(deletion=false)=>verified&&!deletion);
    assert.equal(api.canDelete(),name==="宁欣");
    api.renderUnknownRow({append:row=>{button=row.button}});
    const editable=!["建军","丁工","访客"].includes(name);
    assert.equal(!!button,editable);
    if(!editable)continue;
    await button.onclick();assert.equal(draft.counts[0],2);
    allow=true;await button.onclick();assert.equal(draft.counts[0],2);
    verified=true;await button.onclick();await button.onclick();
    assert.deepEqual(draft,{counts:[1],codes:{1:["A"]}});
  }
});
