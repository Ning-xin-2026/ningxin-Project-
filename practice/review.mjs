// Safe Launch · 代码审查练习（独立运行，无数据库和网络访问）
// Node.js 20+   node review.mjs
// 规则：北京时间每天 08:00 换日，20:00 换班。白夜班合并计数。
// 同一生产日，同一条码只保留最后一次有效操作。撤销后允许重新录入。
// 不同生产日、不同方向互不影响。凹坑计入总数，不计入壳体。
// 输入可能乱序，seq 全局唯一且递增。练习数据均为虚构。
import assert from 'node:assert/strict';

const types = new Map([
  ['单点', '蓝膜'], ['线条', '蓝膜'], ['密集', '蓝膜'],
  ['深度', '蓝膜'], ['盖板划伤', '壳体'], ['扣边变形', '壳体'],
  ['负极焊接区凹坑', '凹坑']
]);

function productionDay(time) {
  const ms = Date.parse(time);
  if (!Number.isFinite(ms)) throw Error('无效时间');
  return new Date(ms).toISOString().slice(0, 10);
}

function normalize(record) {
  const barcode = record.code.trim().toUpperCase();
  if (!/^TEST-\d{4}$/.test(barcode)) throw Error('条码格式错误');
  if (!['欧洲', 'BBA'].includes(record.line)) throw Error('方向错误');
  if (!['记录', '撤销'].includes(record.op)) throw Error('动作错误');
  if (record.op === '记录' && !types.has(record.type)) throw Error('未知分类');
  return {
    ...record, barcode, day: productionDay(record.time),
    shift: shiftOf(record.time)
  };
}

function shiftOf(time) {
  const hour = (new Date(time).getUTCHours() + 8) % 24;
  return hour >= 8 && hour < 20 ? '白' : '夜';
}

function select(records, day, line) {
  return records.map(normalize)
    .filter(r => r.day === day && r.line === line)
    .sort((a, b) => a.seq - b.seq);
}

function replay(events) {
  const live = new Map();
  for (const event of events) {
    const key = [event.shift, event.barcode].join('/');
    if (event.op === '撤销') {
      live.delete(key);
    } else {
      live.set(key, event);
    }
  }
  return Array.from(live.values());
}

function group(rows, column) {
  const counts = new Map();
  for (const row of rows) {
    const label = column(row);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Object.fromEntries(counts);
}

function ppm(bad, input) {
  return input === 0 ? 0 : Math.round(bad / input * 1e6);
}

function rank(counts) {
  return Object.entries(counts)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'zh-CN'))
    .slice(0, 5);
}

export function report(records, day, line, good) {
  if (!Number.isSafeInteger(good) || good < 0) throw Error('良品数量错误');
  const events = select(records, day, line);
  const rows = replay(events);
  const byType = group(rows, r => r.type);
  const byGroup = group(rows, r => types.get(r.type));
  const total = rows.length;
  const input = total + good;
  return {
    day, line, input, good, total,
    blue: byGroup.蓝膜 ?? 0,
    shell: byGroup.壳体 ?? 0,
    pit: byGroup.凹坑 ?? 0,
    ppm: ppm(total, input),
    top5: rank(byType)
  };
}

export function scan(seq, time, code, type, line = '欧洲') {
  return {seq, time: time + ':00+08:00', code, type, line,
    op: type === null ? '撤销' : '记录'};
}

const sample = [
  scan(1, '2026-12-26T07:59', 'TEST-0001', '密集'),
  scan(2, '2026-12-26T08:00', 'TEST-0002', '单点'),
  scan(3, '2026-12-26T09:10', 'test-0002', '线条'),
  scan(4, '2026-12-26T11:00', 'TEST-0003', '盖板划伤'),
  scan(5, '2026-12-26T12:10', 'TEST-0004', '密集', 'BBA'),
  scan(6, '2026-12-26T13:00', 'TEST-0003', null),
  scan(7, '2026-12-26T20:00', 'TEST-0005', '扣边变形'),
  scan(8, '2026-12-27T01:10', 'TEST-0006', '负极焊接区凹坑'),
  scan(9, '2026-12-27T07:59', 'TEST-0007', '深度'),
  scan(10,'2026-12-27T08:00', 'TEST-0008', '单点')
];

const result = report([...sample].reverse(), '2026-12-26', '欧洲', 996);
assert.equal(result.total, 4);
assert.equal(result.blue, 2);
assert.equal(result.shell, 1);
assert.equal(result.pit, 1);
assert.equal(result.ppm, 4000);
console.log(result);
console.log('基础测试通过。请构造一个反例，给出预期值、实际值和最小修复。');
