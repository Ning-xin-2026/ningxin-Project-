"use strict";

// 只读取轮次键，并保留原始字符串供修改时检查数据是否已变化。
function readRows() {
  const keys = username==="建军" ? [...sharedRows.keys()] : [...Object.keys(localStorage), ...sharedRows.keys()];
  return [...new Set(keys)]
    .filter((k) => k.startsWith(rowPrefix))
    .map((key) => {
      const raw = roundRaw(key);
      return { key, raw, record: JSON.parse(raw) };
    })
    .filter(row => row.record)
    .sort((a, b) => b.record.time - a.record.time);
}

// 按项目累加，排名只选正数，数量相同按项目编号排序。
function boardStats(rows) {
  const items = names.map((name, i) => ({
    id: i + 1,
    name,
    count: rows.reduce((total, row) => total + (row.record.counts[i] ?? 0), 0),
  }));
  const total = sum(items.map((item) => item.count));
  const top = items
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || a.id - b.id)
    .slice(0, 5);
  return { items, total, top };
}

// 占比分母为全部不良数，空轮次显示 0.00%。
const percent = (count, total) =>
  (total ? (count / total) * 100 : 0).toFixed(2) + "%";
const serial = (id) => String(id).padStart(2, "0");

// 通过 textContent 生成动态文字，避免把产品码等内容解释为 HTML。
function boardNode(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

// 三张环形图复用相同的动画、点选逻辑，每张图使用独立的遮罩。
function ringPanel(title,description,centerLabel,slices,total,maskId,palette,withCounts=false){
  const share = boardNode("section", null, "panel");
  share.append(
    boardNode("h2", title),
    boardNode("p", description),
  );
  const ring = boardNode("div", null, "donut");
  const center = boardNode("div", null, "donutCenter");
  center.append(
    boardNode("strong", String(total)),
    boardNode("small", centerLabel),
  );
  ring.append(center);
  const legend = boardNode("div", null, "legend");
  let start = 0;
  // 创建 SVG 节点，配置刻度和展开动画遮罩。
  const svgNode = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs))
      node.setAttribute(key, value);
    return node;
  };
  const dial = svgNode("svg", {
    viewBox: "0 0 120 120",
    "aria-hidden": "true",
  });
  const defs = svgNode("defs", {});
  const mask = svgNode("mask", {
    id: maskId,
    maskUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width: 120,
    height: 120,
  });
  const circle = (attrs) =>
    svgNode("circle", {
      cx: 60,
      cy: 60,
      r: 47,
      pathLength: 100,
      fill: "none",
      ...attrs,
    });
  mask.append(
    circle({
      stroke: "white",
      "stroke-width": 20,
      "stroke-dasharray": "100 100",
      class: "ringSweep",
    }),
  );
  defs.append(mask);
  dial.append(defs);
  dial.append(
    circle({ stroke: "#344558", "stroke-width": 10 }),
    circle({
      r: 58,
      stroke: "#718391",
      "stroke-width": 1,
      "stroke-dasharray": "0.2 1.8",
    }),
  );
  const arcs = svgNode("g", { mask: "url(#"+maskId+")" });
  dial.append(arcs);
  ring.prepend(dial);
  let selectedSlice = -1;
  const lines = [];

  // 点选图例或弧段时同步更新圆心读数和高亮。
  function selectSlice(index) {
    selectedSlice = selectedSlice === index ? -1 : index;
    const item = slices[selectedSlice];
    center.replaceChildren(
      boardNode("strong", item ? percent(item.count, total) : String(total)),
      boardNode(
        "small",
        item ? item.name + " · " + item.count + " 件" : centerLabel,
      ),
    );
    lines.forEach((line, i) => {
      line.setAttribute("aria-pressed", i === selectedSlice);
      arcs.children[i].style.opacity =
        selectedSlice < 0 || selectedSlice === i ? "1" : ".32";
    });
  }

  // 每段从上一项结束的位置继续绘制。
  slices.forEach((item, i) => {
    const length = (item.count / total) * 100;
    const arc = circle({
      stroke: palette[i],
      "stroke-width": 10,
      "stroke-dasharray": length + " " + (100 - length),
      "stroke-dashoffset": -start,
    });
    start += length;
    arc.onclick = () => selectSlice(i);
    arcs.append(arc);
    const line = boardNode("button", null, "legendRow");
    line.setAttribute("aria-pressed", "false");
    line.style.setProperty("--ink", palette[i]);
    line.append(
      boardNode("span", withCounts ? item.name+" · "+item.count+" pcs" : item.name),
      boardNode("b", percent(item.count, total)),
    );
    line.onclick = () => selectSlice(i);
    lines.push(line);
    legend.append(line);
  });
  if (!slices.length)
    legend.append(boardNode("p", "暂无可统计数据"));
  share.append(ring, legend);

  return share;
}

// 形态以第14项总件数为分母；分类仅统计点状破损，旧位置单列。
function groupCount(values,name){
  return filmPositions.reduce((n,key,i)=>n+(pointGroup(key)===name?(values[i]||0):0),0);
}
function filmStats(rows){
  const forms=subtypeNames[14].map(name=>({name,count:0}));
  const positions=[...pointKinds,...priorKinds,...legacyPositions].map(name=>({name,count:0}));
  let total=0;
  for(const {record} of rows){
    total+=record.counts[13]||0;
    if(record.filmTotals){
      forms.forEach((item,i)=>{item.count+=record.filmTotals.forms[i]||0;});
      positions.forEach(item=>{item.count+=groupCount(record.filmTotals.positions,item.name);});
      continue;
    }
    for(const code of record.codes?.[14]||[]){
      const key="code:"+code;
      const form=forms[(record.damageTypes?.[key]||0)-1];
      if(form)form.count++;
      const position=positions.find(item=>item.name===pointGroup(record.positions?.[key]));
      if(form===forms[0] && position)position.count++;
    }
  }
  const unknown=total-sum(forms.map(item=>item.count));
  if(unknown>0)forms.push({name:"未分类",count:unknown});
  const marked=sum(positions.map(item=>item.count));
  const points=forms[0].count;
  if(points>marked)positions.push({name:"未分类",count:points-marked});
  return {total,marked,points,forms:forms.filter(item=>item.count),positions:positions.filter(item=>item.count)};
}

// 线体总量按 14 号全部件数，分类仅按该线体 14.1 点状件数。
function lineBreakdown(rows){
  const summary=rows.find(row=>row.record.filmTotals);
  if(summary)return summary.record.filmTotals.lines;
  return [true,false,undefined].map(flag=>{
    const film=filmStats(rows.filter(row=>row.record.blackBoxLine===flag));
    return {total:film.total,points:film.points,positions:filmPositions.map(name=>
      film.positions.find(item=>item.name===name)?.count||0)};
  });
}

function originComparison(rows){
  const panel=boardNode("section",null,"panel lineComparison");
  const title="翻包与中心库不良汇总（件）";
  panel.append(boardNode("h2",title));
  const records=rows.map(row=>row.record);
  const areas=records[0]?.originCounts||originCounts(records);
  const table=boardNode("table",null,"lineTable originTable");
  table.setAttribute("aria-label",title);
  const totals=[0,0,0,0];
  const data=[];
  for(const [name,counts] of Object.entries(areas)){
    const values=[0,0,0,0];
    counts.forEach((n,i)=>{
      const group=catalogItems[i]?.group;
      values[0]+=n;
      values[group==="壳体类"?1:group==="蓝膜类"?2:3]+=n;
    });
    values.forEach((n,i)=>totals[i]+=n);
    if(name!=="待确认" || values[0])data.push([name,...values]);
  }
  function add(section,items,head=false){
    const row=section.insertRow();
    items.slice(0,totals[3]?5:4).forEach((value,i)=>{
      const cell=boardNode(head||!i?"th":"td",String(value));
      if(head||!i)cell.scope=head?"col":"row";
      row.append(cell);
    });
  }
  add(table.createTHead(),["来源","不良总数","壳体","蓝膜","其他"],true);
  const body=table.createTBody();
  for(const row of data)add(body,row);
  add(table.createTFoot(),["合计",...totals]);
  panel.append(table);
  return panel;
}

function lineComparison(rows){
  const panel=boardNode("section",null,"panel lineComparison");
  const title="黑色不良品箱线体与正常线体汇总";
  panel.append(boardNode("h2",title));
  const lines=lineBreakdown(rows);
  if(!lines){
    panel.append(boardNode("p","线体汇总尚未同步，请刷新页面。"));
    return panel;
  }
  const table=boardNode("table",null,"detailTable lineTable");
  table.setAttribute("aria-label",title);
  const header=table.createTHead().insertRow();
  for(const name of ["本期合计","黑箱线体","正常线体","未分类"]){
    const th=boardNode("th",name);
    th.scope="col";
    if(name==="本期合计"){th.colSpan=2;th.scope="colgroup";}
    header.append(th);
  }
  function metric(label,values,position=false){
    const total=sum(values);
    const group=table.createTBody();
    const counts=group.insertRow(),rates=group.insertRow();
    const th=boardNode("th",label);
    th.scope="rowgroup";
    th.rowSpan=2;
    th.append(boardNode("small",total+" pcs"));
    counts.append(th);
    for(const [row,name] of [[counts,"件数"],[rates,"占比"]]){
      const unit=boardNode("th",name,"lineUnit");
      unit.scope="row";
      row.append(unit);
    }
    values.forEach((value,i)=>{
      const base=position?lines[i].points:total;
      counts.insertCell().textContent=String(value);
      rates.insertCell().textContent=base?percent(value,base):"—";
    });
  }
  metric("全部破损",lines.map(line=>line.total));
  metric("点状破损",lines.map(line=>line.points));
  for(const name of [...pointKinds,...priorKinds,...legacyPositions]){
    const values=lines.map(line=>groupCount(line.positions,name));
    const old=legacyPositions.includes(name);
    if(pointKinds.includes(name)||values.some(Boolean))metric((old?"旧位置 · ":priorKinds.includes(name)?"旧分类 · ":"点状 · ")+name,values,true);
  }
  const missing=lines.map(line=>line.points-sum(line.positions));
  if(missing.some(n=>n>0))metric("点状 · 未分类",missing,true);
  panel.append(table,boardNode("p","破损、点状破损按本期同类总数计算占比。点状各分类按所属线体的点状破损总数计算占比。"));
  return panel;
}

// 汇总盘同时支持实际记录和仅供预览的示例数量。
function gradedShellStats(rows,id){
  const counts=Array(subtypeNames[id].length).fill(0);
  let pieces=0;
  for(const {record} of rows){
    for(const itemId of id===35?[35,36]:[id]){
      pieces+=record.counts[itemId-1]||0;
      const summary=record.shellTotals?.[itemId];
      if(summary){counts.forEach((_,i)=>{counts[i]+=summary[i]||0;});continue;}
      for(const code of record.codes?.[itemId]||[]){
        const type=record.damageTypes?.["code:"+code];
        if(type>0&&type<=counts.length)counts[type-1]++;
      }
    }
  }
  const slices=id===28?[
    ...subtypeNames[28].slice(3).map((name,i)=>({name,count:counts[i+3]})),{name:"点状未分级",count:counts[1]},
    {name:"普通",count:counts[0]},
    {name:"太阳纹",count:counts[2]},
  ]:subtypeNames[id].map((name,i)=>({name,count:counts[i]}));
  slices.push({name:"未分类",count:Math.max(0,pieces-sum(counts))});
  return slices.filter(x=>x.count);
}
function renderBoard(demo = false) {
  const box = el("breakdown");
  const focus=box.contains(document.activeElement)?document.activeElement:null;
  box.replaceChildren();
  try {
    const rows = readRows();
    if(username==="建军" && !rows.length){
      el("boardTotal").textContent="正在读取共享汇总…";
      return;
    }
    const sampleCounts = [
      8, 3, 7, 1, 2, 0, 2, 4, 8, 31, 9, 12, 17, 24, 4, 2, 6, 9, 2, 13, 5, 3, 6,
      1, 4, 7, 3, 1, 8,
    ];
    let reportRows=rows;
    if(demo){
      const codes=Array.from({length:sampleCounts[13]},(_,i)=>"示例"+i);
      const sample={counts:sampleCounts,codes:{14:codes},damageTypes:{},positions:{}};
      codes.forEach((code,i)=>{
        sample.damageTypes["code:"+code]=1+i%4;
        if(i%5!==4)sample.positions["code:"+code]=pointKinds[i%pointKinds.length];
      });
      reportRows=[{record:sample}];
    }
    const {items,total,top}=boardStats(reportRows);
    el("boardTotal").textContent =
      (username==="建军" ? "" : "已保存 " + rows.length + " 轮 · ") + "不良品共 " + total + " 件";
    if (demo) el("boardTotal").textContent = "示例数据 · 仅用于预览图表";
    const toggle = boardNode(
      "button",
      demo ? "返回实际数据" : "预览示例数据",
      "demoToggle",
    );
    toggle.onclick = () => renderBoard(!demo);
    if(username!=="建军")el("boardTotal").append(toggle);

    // 依次生成五个排名位，样本不足时保留空位。
    const palette = [
      "#65cdff",
      "#ffbc72",
      "#b8a0ff",
      "#6ed5cb",
      "#f39cc4",
      "#9badbf",
    ];
    const ranks = boardNode("div", null, "ranks");
    for (let i = 0; i < 5; i++) {
      const item = top[i];
      const card = boardNode("div", null, "rank");
      card.style.setProperty("--ink", palette[i]);
      card.append(
        boardNode("small", "TOP " + (i + 1)),
        boardNode("h3", item ? item.name : "暂无上榜项"),
      );
      if (item)
        card.append(
          boardNode("strong", item.count + " 件"),
          boardNode("span", percent(item.count, total)),
        );
      ranks.append(card);
    }

    // 环形图单列前五项并合并其余项。
    const charts = boardNode("div", null, "charts");
    // 柱状图按编号排列，最大值决定柱高比例。
    const bars = boardNode("section", null, "panel barPanel");
    bars.append(
      boardNode("h2", "各项不良数量"),
      boardNode("p", "横轴为不良项编号，柱顶为件数。"),
    );
    const scroll = boardNode("div", null, "boardScroll");
    scroll.tabIndex = 0;
    const plot = boardNode("div", null, "barsPlot");
    const max = top[0]?.count || 1;
    const readout = boardNode(
      "div",
      "点选柱形查看名称、数量与占比",
      "barReadout",
    );
    readout.setAttribute("role", "status");
    let activeColumn = null;
    for (const item of items) {
      const column = boardNode("button", null, "barColumn");
      column.title =
        serial(item.id) +
        " " +
        item.name +
        " · " +
        item.count +
        " 件 · " +
        percent(item.count, total);
      column.setAttribute("aria-label", column.title);
      column.style.setProperty("--delay", item.id * 16 + "ms");
      const inspect = () => {
        activeColumn?.classList.remove("inspected");
        activeColumn = column;
        column.classList.add("inspected");
        readout.textContent = column.title;
      };
      column.onfocus = inspect;
      column.onclick = inspect;
      column.onpointerenter = (event) => {
        if (event.pointerType === "mouse") inspect();
      };
      const bar = boardNode("i");
      bar.style.height = (item.count / max) * 135 + "px";
      column.append(
        boardNode("small", String(item.count)),
        bar,
        boardNode("span", serial(item.id)),
      );
      plot.append(column);
    }
    scroll.append(plot);
    bars.append(scroll, readout);

    // 分别计算三个分类的件数和占比。
    const subtotals = boardNode("div", null, "subtotals");
    for (const group of groups) {
      const count = sum(group.ids.map((id) => items[id - 1].count));
      const stat = boardNode("div");
      stat.append(
        boardNode("small", group.title),
        boardNode("b", count + " 件"),
        boardNode("span", percent(count, total)),
      );
      subtotals.append(stat);
    }
    bars.append(subtotals);
    charts.append(bars);

    // 明细表保留数量为零的项目。
    const detail = boardNode("section", null, "panel");
    detail.append(
      boardNode("h2", "全部不良项明细"),
      boardNode("p", "按编号 01–"+names.length+" 排列，可左右滑动查看。"),
    );
    const wrapper = boardNode("div", null, "boardScroll");
    wrapper.tabIndex = 0;
    const table = boardNode("table", null, "detailTable");
    table.setAttribute("aria-label", "全部不良项明细");
    for (const [label, values] of [
      ["编号", items.map((item) => serial(item.id))],
      ["不良项", names],
      ["数量（件）", items.map((item) => item.count)],
      ["占比", items.map((item) => percent(item.count, total))],
    ]) {
      const row = table.insertRow();
      const head = boardNode("th", label);
      head.scope = "row";
      row.append(head);
      for (const value of values)
        row.append(boardNode(label === "编号" ? "th" : "td", String(value)));
    }
    wrapper.append(table);
    detail.append(wrapper);
    const extra=boardNode("div",null,"charts filmCharts");
    const pair=boardNode("div",null,"charts lineCharts");
    for(const r of ringSpecs(reportRows,total,top)){
      if(hiddenRings.has(r.id))continue;
      const node=ringPanel(r.title,r.description,r.center,r.slices,r.count,r.id,palette,r.id!=="ringTop");
      if(r.id==="ringTop")charts.prepend(node);
      else if(r.id==="ringLineSource" || r.id==="ringLinePosition"){
        if(!pair.childElementCount)extra.append(pair);
        pair.append(node);
      }else extra.append(node);
    }
    if(charts.childElementCount===1)bars.style.gridColumn="1 / -1";
    box.append(ranks,charts);
    if(extra.childElementCount)box.append(extra);
    box.append(originComparison(reportRows),lineComparison(reportRows),detail);
    if(!demo && canWrite())window.mountWecom?.(box,rows.map(row=>row.record));
    if(!demo){
      const totals=overkillTotals(rows.map(row=>row.record));
      const card=boardNode("section",null,"panel overkillTotals");
      for(const [name,count] of [["蓝膜",totals.film],["壳体",totals.shell]]){
        const line=boardNode("div");
        line.append(boardNode("span",name+"今日过杀："),boardNode("strong",count+" 件"));
        card.append(line);
        if(name==="蓝膜"){
          const p=pointOverkillTotals(rows.map(row=>row.record));
          const n=p.翻包+p.中心库+p.待确认;
          const small=boardNode("small","点状过杀数量 "+n+" pcs","pointDetail");
          small.append(boardNode("br"),"（翻包："+p.翻包+" pcs　中心库："+p.中心库+" pcs）");
          if(p.待确认)small.append("来源待确认："+p.待确认+" pcs");
          if(p.missing)small.append(boardNode("br"),p.missing+" 轮未填点状数，仅统计已填数量。");
          card.append(small);
        }
      }
      if(totals.missing)card.append(boardNode("small",totals.missing+" 轮旧记录未填过杀数量，合计仅含已知件数。"));
      box.append(card);
      if(focus?.isConnected)focus.focus({preventScroll:true});
    }
  } catch {
    el("boardTotal").textContent = "无法读取本机记录。";
  }
}

// 管理页与汇总盘共用分母，隐藏的圆环仍参与管理页计数。
let hiddenRings=new Set();
function ringSpecs(reportRows,total,top){
    const spec=(title,description,center,slices,count,id)=>({title,description,center,slices,count,id});
    const slices=top.slice();
    const remaining=total-sum(top.map(item=>item.count));
    if(remaining)slices.push({name:"其余不良项",count:remaining});
    const specs=[spec("不良项占比","按全部不良件数计算，前五项单列。","不良总件数",slices,total,"ringTop")];

    const film=filmStats(reportRows);
    specs.push(
      spec("绝缘膜破损 · 形态占比","按全部绝缘膜破损件数计算。","破损总数（pcs）",film.forms,film.total,"ringFilmShape"),
      spec("绝缘膜破损 · 点状分类分布","单点、密集、线状按全部点状破损计算占比。","点状总数（pcs）",film.positions,film.points,"ringFilmPosition")
    );
    // 普通账号按整轮标记筛选，汇总账号只接收点状数量与分类合计。
    const line=filmStats(reportRows.flatMap(row=>{
      const points=row.record.filmTotals?.linePoints;
      if(points)return [{record:{counts:[],filmTotals:{forms:[points.count],positions:points.positions}}}];
      return row.record.blackBoxLine===true?[row]:[];
    }));
    const other=filmStats(reportRows.flatMap(row=>{
      const totals=row.record.filmTotals;
      if(totals)return [{record:{counts:[],filmTotals:{forms:[totals.linePoints?.other||0],positions:[]}}}];
      return row.record.blackBoxLine===false?[row]:[];
    })).points;
    const sources=[
      {name:"黑色不良品箱所属线体",count:line.points},
      {name:"正常线体",count:other},
      {name:"未分类",count:film.points-line.points-other}
    ];
    specs.push(
      spec("点状破损 · 线体占比","按本期全部点状破损计算，未选线体的轮次计入未分类。","本期点状总数",film.points?sources:[],film.points,"ringLineSource"),
      spec("黑色不良品箱所属线体 · 点状分类","仅统计该线体的点状破损，未分类单列。","该线体点状总数",line.positions,line.points,"ringLinePosition")
    );
    // 旧记录只计入未分类，分母仍包含无码件。
    const poleGrades=gradedShellStats(reportRows,6);
    specs.push(spec("极柱残缺 · 轻中重","按全部极柱残缺件数计算。","件数（pcs）",
      poleGrades,sum(poleGrades.map(x=>x.count)),"ringPoleGrade"));
    for(const id of [28,35]){
      const slices=gradedShellStats(reportRows,id);
      if(id===35){
        const title="负极焊接区凹坑", total=sum(slices.map(s=>s.count));
        const by=(name,predicate)=>({name,count:sum(slices.filter(s=>predicate(s.name)).map(s=>s.count))});
        const types=pitShapes.map(({name,legacy})=>by(legacy?"普通凹坑（历史）":name,n=>n.startsWith(name)));
        types.push(by("未分类",n=>n==="未分类"));
        specs.push(spec(title+" · 类型","按全部负极焊接区凹坑件数计算。","件数（pcs）",types.filter(s=>s.count),total,"ringPitForm"));
        for(const {name:shape,key,legacy} of pitShapes){
          const grades=["轻","中","重","未分类"].map(name=>by(name,n=>n===shape+" · "+(name==="未分类"?"程度未分类":name)));
          const pieces=sum(grades.map(s=>s.count));
          if(legacy&&!pieces)continue;
          specs.push(spec(shape+(legacy?"（历史）":"")+" · 轻中重","按本类凹坑件数计算。","件数（pcs）",grades,pieces,"ringPit"+key));
        }
        continue;
      }
      const edgeTypes = ["普通","点状","开裂","太阳纹","未分类"].map(name => ({
        name,count:sum(slices.filter(slice => slice.name.startsWith(name)).map(slice => slice.count)),
      }));
      specs.push(spec("扣边变形 · 类型占比","按全部扣边变形件数计算。","件数（pcs）",
        edgeTypes.filter(type => type.count),sum(edgeTypes.map(type => type.count)),"ringEdgeType"));
      for (const shape of ["点状","开裂"]) {
        const grades = slices.filter(slice => slice.name.startsWith(shape));
        specs.push(spec("扣边变形 · "+shape+"轻中重","按本分类件数计算。","件数（pcs）",
          grades,sum(grades.map(x=>x.count)),shape==="点状"?"ringShell28":"ringEdgeCrack"));
      }
    }
    return specs;
}
