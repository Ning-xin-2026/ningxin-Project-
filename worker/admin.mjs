// 附加表只追加版本。第 N 期以它之前最后一条归档的 rowid 为键，不依赖日期和班次。
const adminFields=["direction","good","miss","start","pack"];
function adminRecord(entry){
  return entry?{version:entry.version_no,by:entry.editor,at:entry.saved_at,values:JSON.parse(entry.body)}:{version:0,values:{}};
}
async function adminApi(request,env,action){
  const session=await auth(new Request(request.url,{headers:request.headers}),env,"/api/session");
  if(!session.ok)return session;
  const {name}=await session.json(),owner=name==="宁欣",db=env.DB;
  const q=new URL(request.url).searchParams;
  const all=async(sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
  const latest=async key=>adminRecord(await db.prepare("SELECT * FROM quality_admin_entries WHERE scope_key=? ORDER BY version_no DESC LIMIT 1").bind(key).first());
  const access=await latest("access"),level=owner?"owner":access.values[name];
  const writer=owner||roles.get(name)?.startsWith("ROUND_EDITOR");
  const post=request.method==="POST";
  if(!post&&request.method!=="GET")return json({},405);
  if(action==="me"&&!post)return json({name,level:level||null,writer});
  if(action==="access"&&!owner)return json({},403);
  if(action==="report"&&!writer)return json({},403);
  if(!level&&action!=="report")return json({},403);
  if(post&&!["report","access","trace"].includes(action))return json({},405);
  const users=[...roles.keys()].filter(n=>n!=="宁欣");
  if(action==="access"&&!post){
    const log=await all("SELECT * FROM quality_admin_entries ORDER BY saved_at DESC LIMIT 40");
    return json({users,...access,log:log.map(x=>[x.saved_at,x.editor,x.scope_key==="access"?"权限调整":"报表保存",x.version_no])});
  }
  const days=await all("SELECT rowid,id,closed_at,pieces,rounds FROM closed_days ORDER BY rowid");
  let period=0;
  for(const day of days){day.period=period;period=day.rowid}
  if(action!=="report"&&action!=="access")await archiveDates(db,days);
  if(action==="report"||action==="access"){
    const id=q.get("id"),live=action==="report"&&!id;
    if(id&&!owner)return json({},403);
    const slot=id?days.find(d=>d.id===id)?.period:period;
    if(slot==null)return json({},404);
    const key=action==="access"?"access":"report:"+slot;
    const current=await latest(key);
    if(!post)return json({...current,slot});
    let data;try{data=await request.json()}catch{return json({},400)}
    if(data?.version!==current.version||live&&data.slot!==period)return json({},409);
    const values=data.values;
    if(!values||typeof values!=="object"||Array.isArray(values))return json({},400);
    if(action==="access"){
      if(Object.entries(values).some(([user,l])=>!users.includes(user)||!["read","export"].includes(l)))return json({},400);
    }else{
      if(Object.keys(values).some(k=>!adminFields.includes(k))||!["BBA","欧洲"].includes(values.direction))return json({},400);
      for(const k of adminFields.slice(1)){
        const re=["good","miss"].includes(k)?/^\d{0,10}$/:/^(?:\d{1,10}(?:\.\d{1,6})?)?$/;
        if(typeof values[k]!=="string"||!re.test(values[k]))return json({},400);
      }
    }
    // 与归档共用写锁，在实际写入时再次核对当前期。联合主键拒绝并发覆盖。
    const args=[key,current.version+1,name,Date.now(),JSON.stringify(values)];
    try{
      const sql="INSERT INTO quality_admin_entries(scope_key,version_no,editor,saved_at,body) SELECT ?,?,?,?,?"+
        (live?" WHERE (SELECT COALESCE(MAX(rowid),0) FROM closed_days)=?":"");
      if(live)args.push(period);
      const saved=await db.prepare(sql).bind(...args).run();
      if(!saved.meta.changes)return json({},409);
    }catch(e){if(e.code==="ER_DUP_ENTRY"||/UNIQUE constraint/.test(e.message))return json({},409);throw e}
    return json({version:current.version+1,slot,values,by:name});
  }
  if(!["summary","detail","excel","trace"].includes(action))return json({},404);
  if(action==="excel"&&level==="read")return json({},403);
  const {items}=await readCatalog(env.BUCKET);
  const title=i=>items[i-1]?.name||("项目 "+i);
  const line=r=>r.blackBoxLine===true?"黑箱线体":r.blackBoxLine===false?"正常线体":"未分类";
  const subtype=(r,i,c)=>{
    const key="code:"+c,t=r.damageTypes?.[key];
    return [subtypeNames[i]?.[t-1],i===14&&t===1?pointGroup(r.positions?.[key]):r.positions?.[key]].filter(Boolean).join(" · ");
  };
  if(action==="trace"){
    const raw=post?(await request.json().catch(()=>null))?.codes:[q.get("code")];
    if(!Array.isArray(raw)||!raw.length||raw.length>40||raw.some(x=>typeof x!=="string"||!x.trim()||x.toUpperCase().length>256))return json({},400);
    const codes=new Set(raw.map(x=>x.trim().toUpperCase()));
    const list=Array.from(codes,()=>"?").join(",");
    // 同轮多个条码只读取一次轮次，批量结果的操作记录按需展开。
    const hits=await all(`SELECT id,day_id,payload FROM closed_logs WHERE id IN (SELECT round_id FROM closed_codes WHERE code IN (${list}))
      UNION ALL SELECT id,NULL,payload FROM live_rounds WHERE id IN (SELECT round_id FROM live_code_lookup WHERE code IN (${list}))`,...codes,...codes);
    const result=[];
    for(const hit of hits){
      const r=JSON.parse(hit.payload);
      if(r.deleted)continue;
      for(const [i,values] of Object.entries(r.codes||{}))for(const c of values){
        if(typeof c!=="string"||!codes.has(c.toUpperCase()))continue;
        const edits=post?undefined:await all("SELECT changed_at,actor,action FROM round_changes WHERE id=? ORDER BY seq",hit.id);
        result.push({code:c.toUpperCase(),id:hit.id,date:days.find(d=>d.id===hit.day_id)?.date||"本期",time:r.codeTimes?.["code:"+c]||r.time,person:r.person,item:title(i),kind:subtype(r,i,c),line:line(r),area:roundOrigin(r),note:r.note,edits});
      }
    }
    result.sort((a,b)=>b.time-a.time);
    return json(result);
  }
  const reports=new Map((await all("SELECT e.* FROM quality_admin_entries e JOIN (SELECT scope_key,MAX(version_no) v FROM quality_admin_entries GROUP BY scope_key) m ON e.scope_key=m.scope_key AND e.version_no=m.v")).map(e=>[e.scope_key,adminRecord(e)]));
  const selected=days.filter(d=>{
    d.report=reports.get("report:"+d.period)||adminRecord();
    return (!q.get("from")||d.date>=q.get("from"))&&(!q.get("to")||d.date<=q.get("to"))&&
      (!q.get("id")||d.id===q.get("id"))&&(!q.get("direction")||d.report.values.direction===q.get("direction"));
  });
  const detail=action==="detail"||action==="excel",rows=[],totals=[];
  const lot=(q.get("lot")||"").trim().toUpperCase(),item=Number(q.get("item"));
  const page=Math.max(0,parseInt(q.get("page"))||0);
  let matched=0;
  for(const d of selected.reverse()){
    const day={...d,counts:[],film:0,shell:0,total:0,areas:{},lines:{},points:{},types:{},over:0,released:null,missing:0};
    const logs=await all("SELECT id,payload FROM closed_logs WHERE day_id=?",d.id);
    for(const log of logs){
      const r=JSON.parse(log.payload),area=roundOrigin(r),group=line(r);
      if(r.deleted)continue;
      const o=roundOverkill(r);
      if(r.pointOverkill!=null)day.released=(day.released??0)+r.pointOverkill;
      day.over+=(o.film||0)+(o.shell||0);day.missing+=Number(o.film==null&&o.shell==null);
      const add=(obj,k,n)=>{obj[k]=(obj[k]||0)+n};
      const lineStats=day.lines[group]??={total:0,film:0,shell:0,points:{}};
      const areaStats=day.areas[area]??={total:0,film:0,shell:0};
      const include=(!q.get("person")||r.person===q.get("person"))&&(!q.get("area")||q.get("area")===area)&&(!q.get("line")||q.get("line")===group);
      for(const [j,n] of r.counts.entries()){
        if(!n)continue;
        const i=j+1,g=items[j]?.group,field=g==="蓝膜类"?"film":g==="壳体类"?"shell":"other";
        for(const obj of [day,lineStats,areaStats]){obj.total+=n;add(obj,field,n)}
        add(day.counts,j,n);
        const list=r.codes?.[i]||[];
        const emit=(code,kind,count)=>{
          if(!detail||!include||item&&i!==item||lot&&code.slice(14,17).toUpperCase()!==lot||q.get("kind")&&kind!==q.get("kind"))return;
          const index=matched++;
          if(action==="detail"&&Math.floor(index/100)!==page)return;
          if(rows.length>=50000)return;
          rows.push([d.date,log.id,r.person,area,group,title(i),kind,code,count,r.codeTimes?.["code:"+code]||r.time,r.note||""]);
        };
        for(const code of list){
          const kind=subtype(r,i,code);
          if(kind)add(day.types[i]??={},kind,1);
          if(i===14&&r.damageTypes?.["code:"+code]===1){
            const k=pointGroup(r.positions?.["code:"+code])||"未分类";
            add(day.points,k,1);add(lineStats.points,k,1);
          }
          emit(code,kind,1);
        }
        if(n>list.length)emit("","无码补录",n-list.length);
      }
    }
    day.good=day.report.values.good?Number(day.report.values.good):null;
    day.input=day.good==null?null:day.good+day.total;
    totals.push(day);
  }
  if(action==="summary")return json({days:totals,items:items.map(i=>[i.name,i.group]),name,level});
  if(action==="detail")return json({rows,matched});
  if(matched>50000)return json({message:"明细超过 5 万行，请缩短日期范围"},413);
  const sheets=[["明细",[["归属日","轮次","录入人","区域","线体","不良项","子类","条码","件数","录入时间","备注"],...rows.map(row=>{row[9]=new Date(row[9]+28800000).toISOString().slice(0,19).replace("T"," ");return row})]]];
  if(!["lot","item","line","person","area","kind"].some(k=>q.get(k)))sheets.unshift(["归档汇总",[["归属日","出货方向","投入","良品翻包","蓝膜","壳体","不良","PPM","过杀","漏杀","开班速率","装箱速率","点状放行数量（不计入过杀）"],...totals.map(d=>{
    const v=d.report.values;
    return [d.date,v.direction,d.input,d.good,d.film,d.shell,d.total,d.input?Math.round(1e6*d.total/d.input):null,d.missing?null:d.over,...["miss","start","pack"].map(k=>v[k]?+v[k]:null),d.released];
  })]]);
  return new Response(workbook(sheets),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Cache-Control":"no-store"}});
}
