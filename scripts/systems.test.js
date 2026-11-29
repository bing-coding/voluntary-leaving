const assert = require("node:assert/strict");
const SystemViews = require("./views/systems.js");

const h = (strings, ...values) => strings.reduce((out, string, index) => out + string + (values[index] ?? ""), "");
const header = (title, desc, tag = "") => `<div class="panel-head"><div><h1>${title}</h1><p>${desc}</p></div>${tag}</div>`;

function ctx(state = {}) {
  const evidence = state.evidence || [];
  const inspectedFields = state.inspectedFields || [];
  return {
    state: {
      studentStatusRestored: false,
      publicChainVisible: false,
      forumPmUnlocked: false,
      ...state,
      evidence,
      inspectedFields
    },
    h,
    header,
    has: (id) => evidence.includes(id),
    inspected: (id) => inspectedFields.includes(id)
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

test("library view shows B4 record after evidence is collected", () => {
  const html = SystemViews.renderLibrary(ctx({ evidence: ["e09"] }));
  assert.match(html, /B4 档案室调阅登记/);
  assert.match(html, /env_library_archive_room_v3/);
});

test("B4 record names the public attachment and offers comparison after a saved notice", () => {
  const html = SystemViews.renderLibrary(ctx({ evidence: ["e09"], guNoticeSaved: true }));
  assert.match(html, /信息化实践贡献专项加分名单/);
  assert.match(html, /data-action="gu-compare"/);
  assert.doesNotMatch(html, /data-action="gu-record-association"/);
  for (const state of [{}, { evidence: ["e09"] }, { guNoticeSaved: true }]) {
    assert.doesNotMatch(SystemViews.renderLibrary(ctx(state)), /data-action="gu-compare"/);
  }
});

test("library view shows restored B4 attachments after status restoration", () => {
  const html = SystemViews.renderLibrary(ctx({ studentStatusRestored: true }));
  assert.match(html, /B4 处置附件目录/);
  assert.match(html, /B4-incident-attach-C/);
});

test("forum view unlocks warning thread after public chain opens", () => {
  const html = SystemViews.renderForum(ctx({ publicChainVisible: true }));
  assert.match(html, /已锁定/);
  assert.doesNotMatch(html, /data-forum-thread="warning" disabled/);
});

test("forum warning thread is clickable before public chain evidence", () => {
  const html = SystemViews.renderForum(ctx());
  assert.match(html, /data-forum-thread="warning"/);
  assert.match(html, /已锁定/);
  assert.doesNotMatch(html, /需采购附件/);
  assert.doesNotMatch(html, /data-forum-thread="warning" disabled/);
});

test("mail view shows archive search after forward rule evidence", () => {
  const html = SystemViews.renderMail(ctx({ evidence: ["e10"] }));
  assert.match(html, /自动转发规则残留/);
  assert.match(html, /mail-archive-search/);
});

test("parent view shows mismatch after parent evidence", () => {
  const html = SystemViews.renderParent(ctx({ evidence: ["e12", "e13"] }));
  assert.match(html, /随附风险说明/);
  assert.match(html, /教务归档却改写/);
});

test("card view marks B4 and hospital inspected times", () => {
  const html = SystemViews.renderCard(ctx({ inspectedFields: ["card-b4", "card-hospital"], evidence: ["e08"] }));
  assert.match(html, /23:17/);
  assert.match(html, /inspect-token marked/);
  assert.match(html, /23:20/);
  assert.doesNotMatch(html, /evidence_cctv_b4_gate_v3|摄像头随后离线/);
});

test("the card page keeps its basic clue free of monitoring facts and pictures", () => {
  for (const state of [
    {},
    { evidence: ["e08"] },
    { evidence: ["e08"], b4TimelineCompared: true }
  ]) {
    const html = SystemViews.renderCard(ctx(state));
    assert.doesNotMatch(html, /23:19|摄像头|监控|离线|evidence_cctv_b4_gate_v3/);
  }
  const compared = SystemViews.renderCard(ctx({ evidence: ["e08", "e17"], b4TimelineCompared: true }));
  assert.doesNotMatch(compared, /evidence_cctv_b4_gate_v3/);
});

test("either source page offers B4 comparison only after both clues are available", () => {
  for (const evidence of [[], ["e08"], ["e17"], ["e08", "e17"]]) {
    const context = ctx({ evidence, studentStatusRestored: true });
    const ready = evidence.includes("e08") && evidence.includes("e17");
    assert.equal(SystemViews.renderCard(context).includes('data-action="b4-compare"'), ready);
    assert.equal(SystemViews.renderLibrary(context).includes('data-action="b4-compare"'), ready);
  }
});

test("the CCTV still belongs to the collected B4 attachments, not card evidence", () => {
  for (const evidence of [[], ["e08"], ["e17"], ["e08", "e17"]]) {
    const context = ctx({ evidence, studentStatusRestored: true });
    assert.equal(SystemViews.renderLibrary(context).includes("evidence_cctv_b4_gate_v3"), evidence.includes("e17"));
    assert.doesNotMatch(SystemViews.renderCard(context), /evidence_cctv_b4_gate_v3/);
  }
});

test("library print guidance is masked only after the B4 record is obtained", () => {
  const hidden = SystemViews.renderLibrary(ctx());
  assert.doesNotMatch(hidden, /spoiler-hint/);
  const found = SystemViews.renderLibrary(ctx({ evidence: ["e09"] }));
  assert.match(found, /<span class="spoiler-hint">打印残页只能确认调阅关系和同批目录。候选排名历史需到信息公开或统一检索中继续核验。<\/span>/);
  assert.match(found, /<strong>顾天泽相关学生事务旧档<\/strong>/);
});
