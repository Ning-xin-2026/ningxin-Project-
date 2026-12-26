// 生成标准 XLSX。文本单元格保留条码前导零，并把公式形状的条码当作原文。
const xml = value => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function column(n) {
  let s="";
  while(n){ n--; s=String.fromCharCode(65+n%26)+s; n=Math.floor(n/26); }
  return s;
}
// 使用无压缩 ZIP 封装 Open XML 部件，兼容手机 Excel 和 WPS。
function zipParts(parts) {
  const chunks=[], central=[]; let offset=0;
  function header(size){const bytes=new Uint8Array(size);const v=new DataView(bytes.buffer);
    return {bytes,u16:(p,n)=>v.setUint16(p,n,true),u32:(p,n)=>v.setUint32(p,n,true)};}
  for(const [path,content] of Object.entries(parts)){
    const name=utf8.encode(path), data=utf8.encode(content);
    let crc=-1;
    for(const byte of data){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    crc=(~crc)>>>0;
    const h=header(30);h.u32(0,0x04034b50);h.u16(4,20);h.u32(14,crc);h.u32(18,data.length);h.u32(22,data.length);h.u16(26,name.length);
    const c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u32(16,crc);c.u32(20,data.length);c.u32(24,data.length);c.u16(28,name.length);c.u32(42,offset);
    chunks.push(h.bytes,name,data);central.push(c.bytes,name);offset+=30+name.length+data.length;
  }
  const end=header(22), count=central.length/2;end.u32(0,0x06054b50);end.u16(8,count);end.u16(10,count);
  end.u32(12,central.reduce((n,c)=>n+c.length,0));end.u32(16,offset);
  return new Blob([...chunks,...central,end.bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function workbook(sheets) {
  const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main", rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships", pkg="http://schemas.openxmlformats.org/package/2006/relationships";
  const parts={}, tabs=[], refs=[], types=[];
  for(const [i,[title,rows]] of sheets.entries()){
    const n=i+1, path="worksheets/sheet"+n+".xml";
    tabs.push('<sheet name="'+xml(title)+'" sheetId="'+n+'" r:id="rId'+n+'"/>');
    refs.push('<Relationship Id="rId'+n+'" Type="'+rel+'/worksheet" Target="'+path+'"/>');
    types.push('<Override PartName="/xl/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
    const body=rows.map((values,r)=>'<row r="'+(r+1)+'">'+values.map((v,c)=>{
      if(v==null)return "";
      const addr=column(c+1)+(r+1);
      return typeof v==="number"?'<c r="'+addr+'"><v>'+v+'</v></c>':'<c r="'+addr+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
    }).join("")+'</row>').join("");
    parts["xl/"+path]='<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="'+rows[0].length+'" width="27" customWidth="1"/></cols><sheetData>'+body+'</sheetData></worksheet>';
  }
  parts["xl/workbook.xml"]='<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+tabs.join("")+'</sheets></workbook>';
  parts["xl/_rels/workbook.xml.rels"]='<Relationships xmlns="'+pkg+'">'+refs.join("")+'</Relationships>';
  parts["_rels/.rels"]='<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  parts["[Content_Types].xml"]='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+types.join("")+'</Types>';
  return zipParts(parts);
}
// 使用北京时间划班，早上 08:30 这一分钟仍归前一天夜班。
function shiftAt(t){
  const date=new Date(t+8*3600000);
  const min=date.getUTCHours()*60+date.getUTCMinutes();
  const night=min<=510 || min>=1200;
  if(min<=510)date.setUTCDate(date.getUTCDate()-1);
  return date.toISOString().slice(0,10)+(night?" 夜班":" 白班");
}
// 用批次保留首次补录的时间和账号；减数时从最新一批扣除。
function unknownBatches(round,previous,person,time){
  const result={};
  round.counts.forEach((n,i)=>{
    const id=i+1;
    let need=n-(round.codes?.[id]?.length||0);
    if(need<=0)return;
    const batches=result[id]=[];
    const legacy=previous?(previous.counts[i]||0)-(previous.codes?.[id]?.length||0):0;
    const older=previous?.unknown?.[id] || (legacy>0?[{count:legacy,time:previous.time,person:previous.person,legacy:true}]:[]);
    for(const old of older){
      if(!need)break;
      const count=Math.min(old.count,need);
      batches.push({...old,count});need-=count;
    }
    if(need)batches.push({count:need,time,person});
  });
  return result;
}
function workbookSheets(records,kind,catalog){
  const defects=catalog.map(item=>item.name);
  const log=kind==="log", ordered=records.slice().sort((a,b)=>a.time-b.time);
  const groups=["蓝膜类","壳体类","其他类"].map(title=>[title,catalog.filter(item=>item.group===title).map(item=>item.id)]);
  // 自定义项按编号和历史名称区分，避免后续改名误标旧条码。
  const columns=[];
  for(const [group,ids] of groups){
    if(log)columns.push({group,ids});
    for(const id of ids){
      const labels=id>=30&&id<=33 ? [...new Set(ordered.map(r=>r.labels?.[id]||"未知"))] : [];
      for(const label of labels.length?labels:[defects[id-1]])columns.push({id,label});
    }
  }
  const header=columns.map(c=>c.group||c.id+". "+c.label);
  const pages=new Map();
  if(log){
    const rows=[["轮次编号","数量","保存时间（北京时间）","填写人",...header,"备注"]];
    for(const r of ordered)rows.push([r.id,r.counts.reduce((a,b)=>a+b,0),new Date(r.time+28800000).toISOString().slice(0,19).replace("T"," "),r.person,
      ...columns.map(c=>c.group?c.ids.reduce((v,id)=>v+(r.counts[id-1]||0),0):((r.labels?.[c.id]||defects[c.id-1])===c.label?(r.counts[c.id-1]||0):0)),r.note||""]);
    pages.set("轮次日志",rows);
  }else{
    for(const r of ordered)columns.forEach((c,i)=>{
      if((r.labels?.[c.id]||defects[c.id-1])!==c.label)return;
      // 旧轮次只知道当轮的填写信息，显示来源避免误认成实际补录时间。
      const missing=(r.counts[c.id-1]||0)-(r.codes?.[c.id]?.length||0);
      const batches=r.unknown?.[c.id]||(missing>0?[{count:missing,time:r.time,person:r.person,legacy:true}]:[]);
      for(const batch of batches){
        const sheet="条码收集";
        if(!pages.has(sheet))pages.set(sheet,columns.map(()=>[]));
        const hhmm=new Date(batch.time+28800000).toISOString().slice(11,16);
        const label="未知 "+hhmm+" "+batch.person+(batch.legacy?"（原轮次信息）":"");
        const list=pages.get(sheet)[i];
        if(batch.count>10000)list.push(label+" × "+batch.count+" 件");
        else for(let n=0;n<batch.count;n++)list.push(label);
      }
      for(const code of r.codes?.[c.id]||[]){
        const sheet="条码收集";
        if(!pages.has(sheet))pages.set(sheet,columns.map(()=>[]));
        if(c.id===14){
          const rank=filmPositions.indexOf(r.positions?.["code:"+code]);
          pages.get(sheet)[i].push({text:filmCodeText(r,code),rank:rank<0?filmPositions.length:rank});
        }else{
          const type=Number(r.damageTypes?.["code:"+code]||0);
          const subtype=shellSubtypeTitles[c.id]?.[type-1];
          pages.get(sheet)[i].push(subtype?code+"（"+subtype+"）":code);
        }
      }
    });
    for(const [title,cols] of pages){
      const filmColumn=columns.findIndex(c=>c.id===14);
      if(filmColumn>=0)cols[filmColumn]=cols[filmColumn]
        .sort((a,b)=>(a.rank??filmPositions.length)-(b.rank??filmPositions.length)).map(v=>v.text??v);
      const rows=[header];for(let i=0;i<Math.max(...cols.map(c=>c.length));i++)rows.push(cols.map(c=>c[i]));
      pages.set(title,rows);
    }
    if(!pages.size)pages.set("条码收集",[header]);
    // 仅在条码表预留外部模板列，不占用不良项编号。
    const index20=columns.findIndex(c=>c.id===20);
    if(index20>=0){
      header.splice(index20+1,0,"反膜异物");
      for(const rows of pages.values()){
        for(const row of rows.slice(1))row.splice(index20+1,0,null);
      }
    }
  }
  return [...pages];
}
// 在线查看与下载使用相同的表头、行和班次规则。
function excelFile(records,kind,catalog){
  return workbook(workbookSheets(records,kind,catalog));
}
