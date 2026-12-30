"use strict";

// 页面元素统一通过 id 查找。
const el = (id) => document.getElementById(id);

// 编号固定；名称、分类和启用状态由同一份目录提供。
let catalogItems=seedItems;
const names=seedItems.map(item=>item.name);
const groups=["蓝膜类","壳体类","其他类"].map(title=>({title,ids:seedItems.filter(item=>item.group===title).map(item=>item.id)}));
const isEnabled=id=>Boolean(catalogItems[id-1]?.enabled);

// 四个可命名项目保留固定编号。轮次保存名称快照，本机记住下次录入的默认名称。
const labelKey = "quality-custom-names-v1";
function loadLabels() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(labelKey)) || {}; } catch {}
  for (let id = 30; id <= 33; id++)
    names[id - 1] = typeof saved[id] === "string" && saved[id].trim() || "未知";
}
loadLabels();
function itemName(id, round) {
  return round?.labels?.[id] || names[id - 1];
}

// 保留旧版存储键，让升级后的浏览器可以继续读取原有记录。
const draftKey = "quality-round-draft-v1";
const rowPrefix = "quality-round-record-v1:";
const fresh = () => ({ person: "", counts: Array(names.length).fill(0) });

// 当前身份按标签页保存；写入和删除操作分别检查权限。
const accounts = ["大茹", "进博", "一亮", "美少女", "燕子", "宁欣"];
const sessionKey = "quality-active-user";
let username = "";
const tokenKey = "quality-session-v2";
const canWrite = () => accounts.includes(username);
const canDelete = () => username === "宁欣";

// 优先恢复本人的草稿，旧版轮次会自动补齐新项目。
function readDraft() {
  const value = fresh();
  if (!canWrite()) return value;
  value.person = username;
  try {
    const legacy = JSON.parse(localStorage.getItem(draftKey));
    const saved =
      JSON.parse(localStorage.getItem(draftKey + ":" + username)) ||
      (legacy?.person === username ? legacy : null);
    if (
      saved &&
      Array.isArray(saved.counts) &&
      saved.counts.length >= 28 &&
      saved.counts.every(
        (n) => Number.isSafeInteger(n) && n >= 0 && n <= 999999999,
      )
    ) {
      value.labels = saved.labels || {};
      value.cloudId = saved.cloudId;
      if(typeof saved.barcodeLease==="string" && /^[0-9a-f-]{36}$/.test(saved.barcodeLease))value.barcodeLease=saved.barcodeLease;
      value.retryRevision=saved.retryRevision;
      // 旧版草稿的 false 来自默认值，不能当作主动勾选。
      if(saved.blackBoxLine===true || (saved.lineVersion===2 && saved.blackBoxLine===false))
        value.blackBoxLine=saved.blackBoxLine;
      if(["翻包","中心库"].includes(saved.originArea))value.originArea=saved.originArea;
      value.note=saved.note||"";
      for(const key of ["filmOverkill","shellOverkill","pointOverkill"]){
        if(Number.isSafeInteger(saved[key])&&saved[key]>=0)value[key]=saved[key];
      }
      value.codeTimes = saved.codeTimes || {};
      value.positions=saved.positions||{};
      value.damageTypes = saved.damageTypes || {};
      value.codes = saved.codes || {};
      convertMorningDraft(value);
      value.scanHits = saved.scanHits || {};
      value.scanStarted = saved.scanStarted || {};
      value.counts = saved.counts.slice();
      while(value.counts.length<names.length)value.counts.push(0);
    }
  } catch {}
  return value;
}

// 编辑历史记录时使用独立副本，返回新建页面后恢复原草稿。
let draft = readDraft();
const sum = (counts) => counts.reduce((a, b) => a + b, 0);
let editing = null;
let entryDraft = draft;

// 新建轮次即时写入本机；历史记录在用户确认修改后才覆盖。
function persist() {
  if (!canWrite()) return;
  if (editing) {
    el("status").textContent = "修改后请保存";
    return;
  }
  try {
    localStorage.setItem(draftKey + ":" + username, JSON.stringify({...draft,lineVersion:2}));
    el("status").textContent = "草稿已保存到本机";
  } catch {
    el("status").textContent = "浏览器存储不可用，草稿尚未保存";
  }
}
