// Sites 注入登录用户标识；页面会话另绑定工作台账号及有效期。
const roles = new Map([
  ["宁欣", "ROUND_ADMIN_PASSWORD"], ["一亮", "ROUND_EDITOR_Y_PASSWORD"],
  ["大茹", "ROUND_EDITOR_R_PASSWORD"], ["进博", "ROUND_EDITOR_J_PASSWORD"]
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
  if(path==="/api/end-day")return endDay(request,env);
  if(path==="/api/catalog")return catalogApi(request,env);
  if(path==="/api/table-view")return tableView(request,env);
  if(path==="/api/rounds"||/^\/api\/rounds\/[0-9a-f-]{36}$/.test(path)||["/api/excel/log","/api/excel/codes"].includes(path))return rounds(request,env,path);
  if(path.startsWith("/api/"))return auth(request,env,path);
  const asset=assets[path==="/" ? "/index.html" : path];
  if(!Array.isArray(asset))return new Response("Not found",{status:404});
  return new Response(Uint8Array.from(atob(asset[1]),c=>c.charCodeAt(0)),{headers:{"Content-Type":asset[0],"Cache-Control":"no-cache"}});
}};
