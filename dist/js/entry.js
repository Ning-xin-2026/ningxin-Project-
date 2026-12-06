"use strict";

// 用同一份数量数组刷新总件数和已计数项数。
function refresh() {
  const used = draft.counts.filter(Boolean).length;
  el("total").textContent = sum(draft.counts);
  el("active").textContent = used + " / " + names.length;
  el("meter").replaceChildren(
    ...names.map((_, i) => {
      const bar = document.createElement("i");
      bar.className = i < used ? "on" : "";
      return bar;
    }),
  );
}

// 新轮次点填入进入扫码；历史记录允许手动修正已有数量。
function buildCounter(id) {
  const i = id - 1;
  const name = id + ". " + itemName(id, draft);
  const label = boardNode("span", name);
  // 自定义名称在本轮草稿里修改，确认保存后再用于之后的轮次。
  if (id >= 30 && id <= 33) {
    const input = document.createElement("input");
    input.className = "customName";
    input.maxLength = 40;
    input.setAttribute("aria-label", "修改第 " + id + " 项名称");
    input.value = itemName(id, draft);
    label.replaceChildren(document.createTextNode(id + ". "), input);
    input.onchange = () => {
      if (!canWrite()) return;
      input.value = input.value.trim() || "未知";
      (draft.labels ||= {})[id] = input.value;
      persist();
    };
  }
  const node = document.createElement("div");
  node.className = "item";
  if (!isEnabled(id)) {
    node.append(label,boardNode("small",draft.counts[i]+" 件 · 已停用"));
    return node;
  }
  if (!editing) {
    const link = boardNode("a", "填入", "scanLink");
    link.href = "#scan/" + id;
    if(subtypeNames[id])link.onclick=event=>{
      event.preventDefault();
      classificationParent=id;
      el("damageQuestion").textContent=names[id-1]+"是否分类？";
      const dialog=el("damagePrompt");
      dialog.returnValue="cancel";
      dialog.showModal();
    };
    link.setAttribute("aria-label", "填入 " + name);
    node.append(
      label,
      boardNode("small", draft.counts[i] + " 件"),
      link,
    );
    return node;
  }
  const step = boardNode("div", null, "step");
  const minus = boardNode("button", "−");
  const plus = boardNode("button", "+");
  const value = document.createElement("input");
  value.inputMode = "numeric";
  value.maxLength = 9;
  value.setAttribute("aria-label", name + "数量");
  minus.setAttribute("aria-label", "减少" + name);
  plus.setAttribute("aria-label", "增加" + name);
  step.append(minus, value, plus);
  node.append(label, step);
  function update(n, allowBlank = false) {
    if (!canWrite()) return;
    draft.counts[i] = n;
    value.value = allowBlank ? "" : String(n);
    minus.disabled = n === 0;
    plus.disabled = n === 999999999;
    refresh();
    persist();
  }
  value.value = draft.counts[i];
  minus.disabled = draft.counts[i] === 0;
  plus.disabled = draft.counts[i] === 999999999;
  minus.onclick = () => update(draft.counts[i] - 1);
  plus.onclick = () => update(draft.counts[i] + 1);
  value.onfocus = () => value.select();
  value.oninput = () => {
    if (/^\d{0,9}$/.test(value.value))
      update(Number(value.value), value.value === "");
    else value.value = draft.counts[i];
  };
  value.onblur = () => (value.value = draft.counts[i]);
  return node;
}

// 按固定分类生成录入表单，再同步侧栏汇总。
function build() {
  el("catalogCount").textContent=catalogItems.filter(i=>i.enabled).length+" 项启用";
  el("person").value = draft.person;
  el("fields").replaceChildren(
    ...groups.map((group) => {
      const section = document.createElement("section");
      const heading = document.createElement("h3");
      const count = document.createElement("small");
      heading.textContent = group.title;
      const visible=group.ids.filter(id=>isEnabled(id)||draft.counts[id-1]);
      count.textContent = visible.length + " 项";
      heading.append(count);
      const grid = document.createElement("div");
      grid.className = "grid";
      grid.append(...visible.map(buildCounter));
      section.append(heading, grid);
      return section;
    }),
  );
  refresh();
}

// 显示时间统一使用北京时间；存储仍使用毫秒时间戳。
const clockFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const dayFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "long",
  day: "numeric",
  weekday: "long",
});

// 新建时显示当前时间，编辑时显示原始记录时间。
function updateClock() {
  const now = Date.now();
  el("clock").value = clockFormat.format(editing ? editing.record.time : now);
  el("dateLabel").textContent = dayFormat.format(now);
}
