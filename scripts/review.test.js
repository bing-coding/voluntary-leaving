const assert = require("node:assert/strict");
const ReviewView = require("./views/review.js");
const Rules = require("./rules.js");
const constants = require("./constants.js");

const h = (strings, ...values) => strings.reduce((out, string, index) => out + string + (values[index] ?? ""), "");
const header = (title, desc, tag = "") => `<div class="panel-head"><div><h1>${title}</h1><p>${desc}</p></div>${tag}</div>`;

const EVIDENCE = {
  e01: ["证据 01", "流程节点时间错误", ""],
  e02: ["证据 02", "申请书创建者不是本人", ""],
  e07: ["证据 07", "多部门审核指向同一IP地址", ""]
};

function ctx(state = {}) {
  const mergedState = {
    evidence: ["e01", "e02", "e07"],
    selectedEvidence: ["e01", "e02", "e07"],
    selectedUnit: "多部门材料互相引用",
    reviewSelectionMode: "flow",
    reviewManualDetailsOpen: false,
    studentStatusRestored: false,
    reviewError: "",
    ...state
  };
  return {
    state: mergedState,
    EVIDENCE,
    constants,
    rules: Rules,
    h,
    header,
    escapeHtml: (value) => String(value),
    getEvidenceProfile: (ids = mergedState.evidence) => Rules.getEvidenceProfile(ids),
    has: (id) => mergedState.evidence.includes(id),
    isFlowReviewReady: (ids = mergedState.evidence) => Rules.isFlowReviewReady(ids),
    isLowRiskReviewRoute: (ids = mergedState.evidence) => Rules.isLowRiskReviewRoute(ids),
    isTrueEndingReady: () => false,
    reviewSubmittedEvidence: () => Rules.reviewSubmittedEvidence(mergedState, EVIDENCE),
    reviewSupportEvidence: (ids = mergedState.evidence) => Rules.reviewSupportEvidence(ids)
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

test("manual evidence details can stay open after review chip changes", () => {
  const closed = ReviewView.renderReview(ctx());
  assert.match(closed, /data-review-details="manual"/);
  assert.doesNotMatch(closed, /data-review-details="manual" open/);

  const opened = ReviewView.renderReview(ctx({ reviewManualDetailsOpen: true }));
  assert.match(opened, /data-review-details="manual" open/);
});

test("true ending guidance stays conditional and masked without enabling submission", () => {
  assert.doesNotMatch(ReviewView.renderReview(ctx()), /spoiler-hint/);
  const restored = ReviewView.renderReview(ctx({ studentStatusRestored: true }));
  assert.match(restored, /<span class="spoiler-hint">真结局材料还不完整：需要恢复身份后的证据 20，并补齐 B4、顾天泽、孟清与利益链关键材料。<\/span>/);
  assert.match(restored, /data-action="submit-true-ending" disabled/);
  const readyContext = ctx({ studentStatusRestored: true });
  readyContext.isTrueEndingReady = () => true;
  const ready = ReviewView.renderReview(readyContext);
  assert.doesNotMatch(ready, /spoiler-hint/);
  assert.doesNotMatch(ready, /data-action="submit-true-ending" disabled/);
});
