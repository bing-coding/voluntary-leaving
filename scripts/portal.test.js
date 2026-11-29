const assert = require("node:assert/strict");
const PortalViews = require("./views/portal.js");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const h = (strings, ...values) => strings.reduce((out, string, index) => out + string + (values[index] ?? ""), "");
const header = (title, desc, tag = "") => `<div class="panel-head"><div><h1>${title}</h1><p>${desc}</p></div>${tag}</div>`;

function ctx(state = {}) {
  const evidence = state.evidence || [];
  const inspectedFields = state.inspectedFields || [];
  return {
    state: {
      riskLogs: [],
      guTimelineVisible: false,
      studentStatusRestored: false,
      ...state,
      evidence,
      inspectedFields
    },
    h,
    header,
    has: (id) => evidence.includes(id),
    inspected: (id) => inspectedFields.includes(id),
    renderRiskLogs: () => "<table><tr><td>risk log</td></tr></table>"
  };
}

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

test("affairs view marks collected Mengqing evidence", () => {
  const html = PortalViews.renderAffairs(ctx({ evidence: ["e15"] }));
  assert.match(html, /学生事务服务大厅/);
  assert.match(html, /inspect-token marked/);
  assert.doesNotMatch(html, /GCZ-2024-discipline-withdraw|recommend_rank_cache|周启明|顾天泽/);
  assert.match(html, /旧档扫描/);
  assert.match(html, /目录核对/);
  assert.match(html, /编号录入/);
});

test("uncollected volunteer notice also keeps case details out of the public page", () => {
  const html = PortalViews.renderAffairs(ctx());
  assert.match(html, /data-action="mengqing-volunteer"/);
  assert.doesNotMatch(html, /GCZ-2024-discipline-withdraw|recommend_rank_cache|周启明|顾天泽|处分、申诉、推免复核/);
});

test("the volunteer clue does not unlock a person absent from its source notice", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "game-data.js"), "utf8"), context);
  const data = context.window.VoluntaryLeaveData;
  const zhou = data.CLUE_TERMS.find((term) => term.label === "周启明");
  assert.ok(zhou);
  assert.equal(zhou.appearsWhen.includes("e15"), false);
  assert.equal(zhou.appearsWhen.includes("e09"), true);
  assert.doesNotMatch(data.EVIDENCE.e15.join(" "), /顾天泽|周启明|处分、申诉、推免复核/);
  assert.doesNotMatch(data.EVIDENCE.e08.join(" "), /摄像头|监控|离线/);
});

test("work view shows risk logs and flow shortcut", () => {
  const html = PortalViews.renderWork(ctx({ riskLogs: ["log"], inspectedFields: ["flow-loop"] }));
  assert.match(html, /学生状态研判与家校协同服务/);
  assert.match(html, /risk log/);
  assert.match(html, /进入学工系统核验/);
});

test("life view shows recorded Gu association without the old timeline conclusion", () => {
  const html = PortalViews.renderLife(ctx({ evidence: ["e09", "e18"], guTimelineVisible: true, guNoticeSaved: true }));
  assert.match(html, /顾天泽同学获信息化实践贡献专项加分/);
  assert.match(html, /证据 18/);
  assert.doesNotMatch(html, /公示紧跟在|结合新闻发布时间和候选资格节点核验/);
});

test("life view offers the Gu comparison when the notice is collected after B4", () => {
  const ready = PortalViews.renderLife(ctx({ evidence: ["e09"], guNoticeSaved: true }));
  assert.match(ready, /data-action="gu-compare"/);
  for (const state of [{}, { evidence: ["e09"] }, { guNoticeSaved: true }]) {
    const html = PortalViews.renderLife(ctx(state));
    assert.doesNotMatch(html, /data-action="gu-compare"/);
    assert.doesNotMatch(html, /公示紧跟在|处分撤回|成绩补录/);
  }
});

test("public view shows restored OCR entry and candidate cache", () => {
  const html = PortalViews.renderPublic(ctx({ evidence: ["e09", "e20", "e21"], studentStatusRestored: true }));
  assert.match(html, /推免候选名单历史/);
  assert.match(html, /周启明会议纪要完整 OCR/);
  assert.match(html, /会议议题/);
});

test("public view marks recommendation cache ready after restored status and B4 source", () => {
  const html = PortalViews.renderPublic(ctx({ evidence: ["e09"], studentStatusRestored: true }));
  assert.match(html, /可核验/);
  assert.match(html, /核验推免候选名单历史记录/);
  assert.doesNotMatch(html, /需要先取得 B4 调阅来源/);
});

test("work summary masks its interpretation while keeping the source action readable", () => {
  const html = PortalViews.renderWork(ctx());
  assert.match(html, /<span class="spoiler-hint">几条普通生活记录被放在同一张表里，读起来就变成了“终止学业意愿”。<\/span>/);
  assert.match(html, /data-action="work-profile">课程留言、拒填量表、夜间出入与论坛发帖<\/button>/);
});

test("public page masks only clue sentences and retains recommendation access conditions", () => {
  const restored = PortalViews.renderPublic(ctx({ studentStatusRestored: true }));
  assert.match(restored, /公开附件包含采购结果、合作备案和项目会议纪要。<span class="spoiler-hint">需打开附件交叉核验。<\/span>/);
  assert.match(restored, /公开页只显示最终名单，不显示候选名单历史版本。<span class="spoiler-hint">需要先取得 B4 调阅来源。<\/span>/);
  assert.equal((restored.match(/class="spoiler-hint"/g) || []).length, 2);
  const beforeRestoration = PortalViews.renderPublic(ctx());
  assert.equal((beforeRestoration.match(/class="spoiler-hint"/g) || []).length, 1);
  assert.doesNotMatch(beforeRestoration, /需要先取得 B4 调阅来源/);
  const ready = PortalViews.renderPublic(ctx({ studentStatusRestored: true, evidence: ["e09"] }));
  assert.equal((ready.match(/class="spoiler-hint"/g) || []).length, 1);
  assert.match(ready, /data-action="search-recommend-cache"/);
});
