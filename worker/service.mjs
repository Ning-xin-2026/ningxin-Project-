// Sites 注入登录用户标识；页面会话另绑定工作台账号及有效期。
const roles = new Map([
  ["宁欣", "ROUND_ADMIN_PASSWORD"], ["一亮", "ROUND_EDITOR_Y_PASSWORD"],
  ["大茹", "ROUND_EDITOR_R_PASSWORD"], ["进博", "ROUND_EDITOR_J_PASSWORD"],
  ["建军", "ROUND_VIEW_BOARD_PASSWORD"], ["丁工", "ROUND_VIEW_TABLES_PASSWORD"]
]);
const utf8 = new TextEncoder();
const json = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const hex = bytes => Array.from(new Uint8Array(bytes), n=>n.toString(16).padStart(2,"0")).join("");
async function auth(request,env,path) {
  const user = request.headers.get("oai-authenticated-user-id");
  if (!user || !env.ROUND_SESSION_SECRET) return json({},403);
  const key=await crypto.subtle.importKey("raw",utf8.encode(env.ROUND_SESSION_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
  if (path==="/api/login" && request.method==="POST") {
    let data; try {data=await request.json();} catch {return json({},400);}
    const expected=env[roles.get(data?.name)];
    if(!expected || typeof data.password!=="string" || data.password!==expected) return json({},401);
    const payload=encodeURIComponent(JSON.stringify([data.name,user,Date.now()+12*3600000]));
    const sig=hex(await crypto.subtle.sign("HMAC",key,utf8.encode(payload)));
    return json({name:data.name,token:payload+"|"+sig});
  }
  if(path!=="/api/session" || request.method!=="GET") return json({},404);
  const [payload,sig]=(request.headers.get("Authorization")||"").replace(/^Bearer /,"").split("|");
  if(!sig || !/^[0-9a-f]{64}$/.test(sig)) return json({},401);
  const valid=await crypto.subtle.verify("HMAC",key,Uint8Array.from(sig.match(/../g),s=>parseInt(s,16)),utf8.encode(payload));
  if(!valid)return json({},401);
  const [name,subject,expires]=JSON.parse(decodeURIComponent(payload));
  if(subject!==user || expires<=Date.now() || !env[roles.get(name)]) return json({},401);
  return json({name,deleteAllowed:name==="宁欣"});
}
export default {async fetch(request,env){
  const path=new URL(request.url).pathname;
  // 只读角色的数据范围在服务端确认，网页隐藏入口只是界面行为。
  const sessionToken=request.headers.get("Authorization");
  if(sessionToken?.startsWith("Bearer ") && path.startsWith("/api/") && path!=="/api/session"){
    const session=await auth(new Request(request.url,{headers:request.headers}),env,"/api/session");
    if(!session.ok)return session;
    const {name}=await session.json();
    if(name==="建军" || name==="丁工"){
      if(request.method!=="GET")return json({},403);
      if(name==="建军" && path==="/api/rounds"){
        const counts=[], forms=Array(subtypeNames[14].length).fill(0);
        const positions=Array(filmPositions.length).fill(0);
        const shellTotals=Object.fromEntries([6,28,35,36].map(id=>[id,Array(subtypeNames[id].length).fill(0)]));
        for(const row of await liveRows(env)){
          if(row.deleted)continue;
          for (const id of [6,28,35,36]) {
            for (const code of row.codes?.[id] || []) {
              const type = row.damageTypes?.["code:"+code];
              if (type > 0 && type <= shellTotals[id].length) shellTotals[id][type-1]++;
            }
          }
          row.counts.forEach((count,index)=>{counts[index]=(counts[index]||0)+count;});
          for(const code of row.codes?.[14]||[]){
            const key="code:"+code;
            const shape=(row.damageTypes?.[key]||0)-1;
            const position=filmPositions.indexOf(row.positions?.[key]);
            if(shape>=0 && shape<forms.length)forms[shape]++;
            if(shape===0 && position>=0)positions[position]++;
          }
        }
        return json([{id:"summary",counts,filmTotals:{forms,positions},shellTotals}]);
      }
      const allowed=name==="建军" ? "/api/catalog" : "/api/table-view";
      const canExport = name === "丁工" && ["/api/excel/log", "/api/excel/codes"].includes(path);
      if (path !== allowed && !canExport) return json({},403);
    }
  }
  if(path==="/api/barcode-check")return checkBarcodes(request,env);
  if(path==="/api/barcode-audit")return shellAudit(request,env,true);
  if(path==="/api/shell-audit")return shellAudit(request,env);
  if(path==="/api/end-day")return endDay(request,env);
  if(path==="/api/catalog")return catalogApi(request,env);
  if(path==="/api/table-view")return tableView(request,env);
  if(path==="/api/rounds"||/^\/api\/rounds\/[0-9a-f-]{36}$/.test(path)||["/api/excel/log","/api/excel/codes"].includes(path))return rounds(request,env,path);
  if(path.startsWith("/api/"))return auth(request,env,path);
  const asset=assets[path==="/" ? "/index.html" : path];
  if(!Array.isArray(asset))return new Response("Not found",{status:404});
  return new Response(Uint8Array.from(atob(asset[1]),c=>c.charCodeAt(0)),{headers:{"Content-Type":asset[0],"Cache-Control":"no-cache"}});
}};
