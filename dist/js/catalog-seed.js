// 初始目录只定义一次；线上变更由共享存储持久化。
const seedItems = [
  {
    "id": 1,
    "name": "负极焊接区划痕/非脏污类暗痕",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 2,
    "name": "负极焊接区脏污",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 3,
    "name": "极柱划痕",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 4,
    "name": "极柱凹坑",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 5,
    "name": "铝钉焊接",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 6,
    "name": "极柱残缺",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 7,
    "name": "绝缘片破损",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 8,
    "name": "R角残缺",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 9,
    "name": "R角划伤",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 10,
    "name": "绝缘膜划伤",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 11,
    "name": "绝缘膜脏污",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 12,
    "name": "绝缘膜气泡",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 13,
    "name": "绝缘膜压痕",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 14,
    "name": "绝缘膜破损",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 15,
    "name": "绝缘膜重叠区起翘褶皱",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 16,
    "name": "绝缘膜超出",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 17,
    "name": "绝缘膜重叠区翘边",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 18,
    "name": "绝缘膜底部褶皱",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 19,
    "name": "二维码模糊",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 20,
    "name": "绝缘膜异物",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 21,
    "name": "二维码偏移",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 22,
    "name": "盖板脏污",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 23,
    "name": "盖板/扣边生锈",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 24,
    "name": "绝缘圈泛黄变色",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 25,
    "name": "绝缘圈封口歪斜",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 26,
    "name": "盖板划伤",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 27,
    "name": "封口毛刺",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 28,
    "name": "扣边变形",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 29,
    "name": "柱面凹坑",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 30,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 31,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 32,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 33,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 34,
    "name": "HV不良",
    "group": "其他类",
    "enabled": true
  }
];

// 细类编号只在所属父项内有效。前端和服务端读取同一张表。
const subtypeNames={
  6:["轻","中","重"],
  1:["划痕","划痕深度"],3:["探针","正常"],14:["点状","线状","顶部","普通"],
  26:["普通","太阳纹","刻痕"],28:["普通","点状","太阳纹","点状 · 轻","点状 · 中","点状 · 重","开裂 · 轻","开裂 · 中","开裂 · 重"],
  35:["点状凹坑 · 轻","点状凹坑 · 中","点状凹坑 · 重","普通凹坑 · 轻","普通凹坑 · 中","普通凹坑 · 重","点状凹坑 · 程度未分类","普通凹坑 · 程度未分类","圆形凹坑 · 轻","圆形凹坑 · 中","圆形凹坑 · 重","弧形凹坑 · 轻","弧形凹坑 · 中","弧形凹坑 · 重"],
  36:["点状凹坑 · 轻","点状凹坑 · 中","点状凹坑 · 重","普通凹坑 · 轻","普通凹坑 · 中","普通凹坑 · 重","点状凹坑 · 程度未分类","普通凹坑 · 程度未分类","圆形凹坑 · 轻","圆形凹坑 · 中","圆形凹坑 · 重","弧形凹坑 · 轻","弧形凹坑 · 中","弧形凹坑 · 重"]
};
// 旧编号 4–6、8 永远代表普通凹坑。新增形状从 9 开始，旧条码无需改写。
const pitShapes=[
  {name:"点状凹坑",base:1,key:"Point",types:[1,2,3,7]},
  {name:"圆形凹坑",base:9,key:"Circle",types:[9,10,11]},
  {name:"弧形凹坑",base:12,key:"Arc",types:[12,13,14]},
  {name:"普通凹坑",base:4,key:"Normal",types:[4,5,6,8],legacy:true}
];
const shellSubtypeTitles={
  6:subtypeNames[6].map(x=>"极柱残缺（"+x+"）"),
  1:["负极焊接区划痕","负极焊接区划痕深度"],3:["极柱划痕探针","极柱划痕（正常）"],
  26:["盖板划伤（普通）","盖板划伤（太阳纹）","盖板（刻痕）"],28:["扣边变形（普通）","扣边变形（点状）",null,...subtypeNames[28].slice(3).map(x=>"扣边变形（"+x+"）")],
  35:subtypeNames[35].map(x=>"负极焊接区凹坑（"+x+"）"),
  36:subtypeNames[36].map(x=>"负极焊接区凹坑（"+x+"）")
};

// 条码用于去重，分类和位置只在展示条码时拼接。
// 汇总接口保留旧位置的前三个下标，历史记录不推断为新分类。
const legacyPositions=["上","中","下"];
const pointKinds=["单点","密集","线状"];
const priorKinds=["深度"];
// 保留旧汇总数组索引，历史原值只在统计和分类复制时归并。
const filmPositions=[...legacyPositions,"单点","线条","密集","深度","密集（小）","密集（大）","线状"];
function pointGroup(name){
  if(name==="线条")return "线状";
  if(name==="密集（小）"||name==="密集（大）")return "密集";
  return name;
}
// 更新前扫入但尚未保存的草稿也按扫码时刻转换，下午不再猜测旧位置。
function convertMorningDraft(r){
  if(!Array.isArray(r?.codes?.[14]))return;
  const start=Date.parse("2026-12-26T00:00:00+08:00");
  for(const code of r.codes[14]){
    const key="code:"+code,at=r.codeTimes?.[key],i=legacyPositions.indexOf(r.positions?.[key]);
    if(r.damageTypes?.[key]===1&&i>=0&&at>=start&&at<start+43200000)r.positions[key]=["单点","线条","密集"][i];
  }
}
function filmCodeText(round,code){
  const key="code:"+code;
  const parts=[subtypeNames[14][(round.damageTypes?.[key]||0)-1],round.positions?.[key]].filter(Boolean);
  return parts.length?code+"（"+parts.join(" ")+"）":code;
}

// 仅兼容旧轮次的备注。新字段一旦存在（含 0），不再按人名或备注推算。
function roundOverkill(row){
  const {filmOverkill:film,shellOverkill:shell}=row;
  if(film!=null||shell!=null)return {film,shell};
  const s=String(row.note||"").normalize("NFKC").replace(/\s/g,"");
  const m=/^(?:无异常)?(?:过杀?|过杀:)?([0-9]{1,9})(?:过杀)?(?:件|pcs)?$/i.exec(s);
  const value=m?Number(m[1]):null;
  if(row.person==="进博")return {film:null,shell:value};
  return {film:["宁欣","大茹","一亮"].includes(row.person)?value:null,shell:null};
}
function pointOverkillTotals(rows){
  const result={"翻包":0,"中心库":0,"待确认":0,missing:0};
  for(const row of rows){
    if(row.deleted||row.archived)continue;
    if(row.pointSummary){
      for(const key of Object.keys(result))result[key]+=row.pointSummary[key]||0;
    }else if(row.pointOverkill!=null)result[roundOrigin(row)]+=row.pointOverkill;
    else if(roundOverkill(row).film>0)result.missing++;
  }
  return result;
}
function overkillTotals(rows){
  const totals={film:0,shell:0,missing:0};
  for(const row of rows){
    if(row.deleted||row.archived)continue;
    const {film,shell}=roundOverkill(row);
    totals.film+=film??0;totals.shell+=shell??0;
    totals.missing+=row.overkillMissing??Number(film==null&&shell==null);
  }
  return totals;
}

// 来源与线体独立。旧轮次只在读取时推断，保留原始备注和填写人。
function roundOrigin(row){
  if(["翻包","中心库"].includes(row.originArea))return row.originArea;
  const note=String(row.note||"").replace(/\s/g,"");
  const matches=["翻包","中心库"].filter(name=>note.includes(name));
  if(matches.length)return matches.length===1?matches[0]:"待确认";
  if(["大茹","进博"].includes(row.person))return "翻包";
  if(["一亮","宁欣"].includes(row.person))return "中心库";
  return "待确认";
}

// 只汇总父项件数，含无码补录。按编号汇总以兼容管理员新增的分类。
function originCounts(rows){
  const counts={"翻包":[],"中心库":[],"待确认":[]};
  for(const row of rows){
    if(row.deleted||row.archived)continue;
    const values=counts[roundOrigin(row)];
    row.counts.forEach((n,i)=>{values[i]=(values[i]||0)+n;});
  }
  return counts;
}
