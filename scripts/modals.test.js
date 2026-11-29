const assert = require("node:assert/strict");
const Modals = require("./modals/index.js");

const h = (strings, ...values) => strings.reduce((out, string, index) => out + string + (values[index] ?? ""), "");

const baseContext = {
  h,
  has: () => false,
  LIBRARY_EGGS: {
    qingchuan: {
      title: "旧刊标题",
      tag: "旧刊",
      image: "./assets/evidence_b4_archive_zhou_qiming.jpg",
      body: ["旧刊正文"],
      footer: "旧刊编号"
    }
  },
  FORUM_THREADS: {
    warning: {
      title: "锁帖标题",
      tag: "已锁定",
      posts: [["楼主", "帖子内容"]],
      footer: "锁定原因"
    }
  }
};

function ctx(state, overrides = {}) {
  return {
    ...baseContext,
    ...overrides,
    state: {
      noticeModal: "",
      affairsModal: "",
      talkSourceModal: false,
      workOrderFlowModal: false,
      publicChainModal: false,
      publicChainFields: [],
      guTimelineModal: false,
      guNoticeSaved: false,
      guComparisonVisible: false,
      introSeen: true,
      loggedIn: true,
      libraryEgg: "",
      forumThread: "",
      forumPmPopup: false,
      appealHorrorPopup: false,
      appealCount: 0,
      restoreNoticePopup: false,
      ...state
    }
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

test("notice modal renders selected notice", () => {
  const html = Modals.renderNoticeModal(ctx({ noticeModal: "archive" }));
  assert.match(html, /学籍数据归档/);
  assert.match(html, /data-action="close-notice"/);
});

test("PDF properties show Chinese fields only when opened", () => {
  assert.equal(Modals.renderPdfPropertiesModal(ctx({ pdfMetaVisible: false })), "");
  const html = Modals.renderPdfPropertiesModal(ctx({ pdfMetaVisible: true }));
  assert.match(html, /role="dialog" aria-modal="true" aria-labelledby="pdf-properties-title"/);
  assert.match(html, /id="pdf-properties-title">文档属性/);
  for (const label of ["文件名称", "文件类型", "作者", "创建时间", "创建程序"]) {
    assert.match(html, new RegExp(`<dt>${label}</dt>`));
  }
  assert.match(html, /自愿退学申请书\.pdf/);
  assert.match(html, /data-action="pdf-author">xzy_admin/);
  assert.match(html, /2026-06-19 09:02:11/);
  assert.match(html, /QCU-Office-Template/);
  assert.doesNotMatch(html, /<dt>(Creator|Author|Created)<\/dt>|inspect-field marked|作者字段并非学生账号/);
  assert.equal((html.match(/data-action="close-pdf-properties"/g) || []).length, 2);
  assert.match(html, /data-action="close-pdf-properties-backdrop"/);
});

test("PDF properties retain the recorded author clue after reopening or loading evidence", () => {
  for (const context of [
    ctx({ pdfMetaVisible: true, pdfAuthorMarked: true }),
    ctx({ pdfMetaVisible: true }, { has: (id) => id === "e02" })
  ]) {
    const html = Modals.renderPdfPropertiesModal(context);
    assert.match(html, /inspect-field marked/);
    assert.match(html, /作者字段并非学生账号，且创建时间早于学生端提交时间/);
  }
});

test("affairs evidence modal renders xzy variant", () => {
  const html = Modals.renderAffairsEvidenceModal(ctx({ affairsModal: "xzy" }));
  assert.match(html, /谈话材料历史版本记录/);
  assert.match(html, /材料归档历史版本缓存/);
  assert.match(html, /历史草稿 A/);
});

test("Mengqing public notice shows the job without internal case information", () => {
  for (const collected of [false, true]) {
    const html = Modals.renderAffairsEvidenceModal(ctx({ affairsModal: "mengqing" }, {
      has: (id) => id === "e15" && collected
    }));
    assert.match(html, /孟清/);
    assert.match(html, /旧档扫描/);
    assert.match(html, /目录核对/);
    assert.match(html, /编号录入/);
    assert.doesNotMatch(html, /GCZ|recommend_rank_cache|周启明|顾天泽|处分撤回|保研复核|接触机会/);
    const recordButton = html.match(/<button\b[^>]*data-action="mengqing-record"[^>]*>/);
    assert.ok(recordButton);
    assert.equal(/\bdisabled\b/.test(recordButton[0]), collected);
    if (!collected) assert.doesNotMatch(html, /已写入本地取证夹/);
  }
});

test("B4 comparison dialog is hidden until both source records have been collected", () => {
  for (const evidence of [[], ["e08"], ["e17"]]) {
    assert.equal(Modals.renderB4TimelineModal(ctx({ b4TimelineModal: true }, {
      has: (id) => evidence.includes(id)
    })), "");
  }
  assert.equal(Modals.renderB4TimelineModal(ctx({ b4TimelineModal: false }, {
    has: (id) => ["e08", "e17"].includes(id)
  })), "");
});

test("B4 comparison keeps the monitoring timestamp between the two card records", () => {
  const html = Modals.renderB4TimelineModal(ctx({ b4TimelineModal: true }, {
    has: (id) => ["e08", "e17"].includes(id)
  }));
  assert.match(html, /role="dialog"/);
  assert.match(html, /B4/);
  assert.match(html, /处置附件/);
  assert.match(html, /校医院/);
  assert.ok(html.indexOf("23:17") < html.indexOf("23:19"));
  assert.ok(html.indexOf("23:19") < html.indexOf("23:20"));
  const recordButton = html.match(/<button\b[^>]*data-action="b4-record-comparison"[^>]*>/);
  assert.ok(recordButton);
  assert.doesNotMatch(recordButton[0], /\bdisabled\b/);
  assert.doesNotMatch(html, /随后离线|故意关闭|持卡人是林华灿/);
  const recorded = Modals.renderB4TimelineModal(ctx({ b4TimelineModal: true, b4TimelineCompared: true }, {
    has: (id) => ["e08", "e17"].includes(id)
  }));
  assert.match(recorded.match(/<button\b[^>]*data-action="b4-record-comparison"[^>]*>/)[0], /\bdisabled\b/);
});

test("public chain modal enables evidence action after three fields", () => {
  const html = Modals.renderPublicChainModal(ctx({ publicChainModal: true, publicChainFields: ["supplier", "partner", "minutes"] }));
  assert.match(html, /形成核验记录 3\/3/);
  assert.match(html, /联系人：<strong>顾兴学<\/strong>/);
  assert.doesNotMatch(html, /<strong>青川智教信息技术有限公司/);
  assert.doesNotMatch(html, /public-chain-evidence" disabled/);
});

test("library and forum content render from data maps", () => {
  const libraryHtml = Modals.renderLibraryEggModal(ctx({ libraryEgg: "qingchuan" }));
  assert.match(libraryHtml, /旧刊标题/);
  assert.match(libraryHtml, /evidence_b4_archive_zhou_qiming\.jpg/);
  assert.doesNotMatch(libraryHtml, /evidence_b4_archive_zhou_qiming\.png/);
  assert.match(Modals.renderForumThreadModal(ctx({ forumThread: "warning" })), /锁帖标题/);
});

test("restore notice modal renders rollback receipt", () => {
  const html = Modals.renderRestoreNoticeModal(ctx({ restoreNoticePopup: true }));
  assert.match(html, /XJBD-0713-ROLLBACK/);
  assert.match(html, /close-restore-notice/);
});

test("voluntary confirmation modal blocks accidental ending", () => {
  const html = Modals.renderVoluntaryConfirmModal(ctx({ voluntaryConfirmOpen: true, evidence: ["e01", "e02"] }));
  assert.match(html, /你确认“自愿离校”吗？/);
  assert.match(html, /点击确认，即可离开。/);
  assert.match(html, /class="voluntary-confirm-command">点击确认。/);
  assert.match(html, /class="voluntary-confirm-exit">离开。/);
  assert.match(html, /data-action="cancel-voluntary"/);
  assert.match(html, /data-action="confirm-voluntary"/);
});

test("public attachment masks guidance without changing the three-field evidence gate", () => {
  const html = Modals.renderPublicChainModal(ctx({ publicChainModal: true, publicChainFields: [] }));
  assert.match(html, /<span class="spoiler-hint">请依次标记这 3 个公开字段，让供应商、合作备案与会议纪要互相印证。<\/span>/);
  assert.match(html, /public-chain-evidence" disabled/);
  assert.equal((html.match(/class="spoiler-hint"/g) || []).length, 1);
});

test("restoration receipt softens only its three next steps", () => {
  const html = Modals.renderRestoreNoticeModal(ctx({ restoreNoticePopup: true }));
  const steps = html.match(/<div class="archive-result restore-next-steps"[^>]*>([\s\S]*?)<\/div>\s*<div class="actions"/);
  assert.ok(steps);
  assert.equal((steps[1].match(/下一步 [123]：/g) || []).length, 3);
  assert.doesNotMatch(steps[1], /撤销申请已接收|学籍状态已恢复|继续调查/);
  assert.doesNotMatch(Modals.renderAffairsEvidenceModal(ctx({ affairsModal: "xzy" })), /restore-next-steps/);
});

test("Gu public notice contains public facts without an unexplained investigation timeline", () => {
  const html = Modals.renderGuTimelineModal(ctx({ guTimelineModal: true }));
  assert.match(html, /信息化实践贡献专项加分公示/);
  assert.match(html, /顾天泽/);
  assert.match(html, /学生事务数据治理演示/);
  assert.match(html, /信息化实践贡献专项加分名单/);
  assert.match(html, /data-action="gu-save-notice"/);
  assert.doesNotMatch(html, /处分|成绩补录|推免候选资格复核|06-14|06-18|06-19|与前序|gu-timeline-node/);
  assert.doesNotMatch(html, /data-action="gu-record-association"|data-action="gu-compare"/);
});

test("Gu comparison is offered only when the notice is saved and B4 record is collected", () => {
  for (const saved of [false, true]) {
    for (const b4 of [false, true]) {
      const html = Modals.renderGuTimelineModal(ctx({ guTimelineModal: true, guNoticeSaved: saved }, {
        has: (id) => id === "e09" && b4
      }));
      assert.equal(html.includes('data-action="gu-compare"'), saved && b4);
      assert.doesNotMatch(html, /data-action="gu-record-association"/);
    }
  }
});

test("Gu comparison shows both source records before offering to record the association", () => {
  const html = Modals.renderGuTimelineModal(ctx({
    guTimelineModal: true,
    guNoticeSaved: true,
    guComparisonVisible: true
  }, { has: (id) => id === "e09" }));
  assert.match(html, /信息化实践贡献专项加分名单/);
  assert.match(html, /B4/);
  assert.match(html, /孟清/);
  assert.match(html, /处分撤回/);
  assert.match(html, /成绩补录/);
  assert.match(html, /保研资格复核/);
  assert.match(html, /data-action="gu-record-association"/);
  assert.doesNotMatch(html, /06-14|06-18|06-19|候选池刷新/);
});

test("a stale Gu comparison flag cannot expose source records before collection", () => {
  for (const [saved, b4] of [[false, false], [false, true], [true, false]]) {
    const html = Modals.renderGuTimelineModal(ctx({
      guTimelineModal: true,
      guComparisonVisible: true,
      guNoticeSaved: saved
    }, { has: (id) => id === "e09" && b4 }));
    assert.doesNotMatch(html, /data-action="gu-record-association"|孟清|处分撤回|成绩补录/);
    assert.match(html, /信息化实践贡献专项加分公示/);
  }
});
