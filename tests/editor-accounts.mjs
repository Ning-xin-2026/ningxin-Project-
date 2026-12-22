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
