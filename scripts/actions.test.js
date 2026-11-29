const assert = require("node:assert/strict");
const Actions = require("./actions.js");
const Rules = require("./rules.js");
const State = require("./state.js");

let fields = {};
global.document = {
  getElementById(id) {
    return fields[id] ? { value: fields[id] } : null;
  }
};

const EVIDENCE = {
  e01: {},
  e02: {},
  e03: {},
  e07: {},
  e08: {},
  e09: {},
  e11: {},
  e14: {},
  e15: {},
  e17: {},
  e18: {},
  e19: {},
  e20: {},
  e21: {}
};

const REVIEW_ROUTE = [
  ["学工", "发起复核", 62],
  ["教务", "回转学籍", 34]
];

function ctx(overrides = {}) {
  const state = {
    evidence: [],
    unlocked: [],
    inspectedFields: [],
    archiveFields: [],
    selectedEvidence: [],
    portalResults: [],
    portalQuery: "",
    riskLogs: [],
    sensitiveSearchCount: 0,
    studentStatusRestored: false,
    hiddenEvidence20Unlocked: false,
    trueEndingReady: false,
    reviewError: "",
    noticeModal: "",
    interactionLockedUntil: 0,
    guNoticeSaved: false,
    guComparisonVisible: false,
    guTimelineModal: false,
    affairsModal: "",
    b4TimelineModal: false,
    b4TimelineCompared: false,
    ...overrides
  };
  const ended = [];
  const context = {
    state,
    EVIDENCE,
    REVIEW_ROUTE,
    setState(patch) {
      Object.assign(state, patch);
    },
    resetGame() {
      state.reset = true;
    },
    act(fn) {
      fn();
    },
    unlock(id) {
      if (!state.unlocked.includes(id)) state.unlocked.push(id);
    },
    addRiskLog(text) {
      state.riskLogs.push(text);
    },
    buildPortalResults(query) {
      return query ? [{ query }] : [];
    },
    inspectField(id) {
      if (!state.inspectedFields.includes(id)) state.inspectedFields.push(id);
    },
    inspected(id) {
      return state.inspectedFields.includes(id);
    },
    addEvidence(id) {
      if (!state.evidence.includes(id)) state.evidence.push(id);
    },
    toast(text) {
      state.toast = text;
    },
    flashAccount() {
      state.flashed = true;
    },
    triggerIdentityGlitch() {
      state.glitched = true;
      state.glitchCount = (state.glitchCount || 0) + 1;
    },
    appendAppealLog() {
      state.appealed = true;
    },
    end(type) {
      ended.push(type);
      state.ended = type;
    },
    has(id) {
      return state.evidence.includes(id);
    },
    flowReviewEvidence() {
      return ["e01", "e02", "e07"];
    },
    reviewSubmittedEvidence() {
      return state.selectedEvidence;
    },
    getEvidenceProfile(evidence = state.evidence) {
      return {
        withdrawalReady: evidence.includes("e01") && evidence.includes("e02") && evidence.includes("e07"),
        b4Ready: evidence.includes("e09") || evidence.includes("e11"),
        publicReady: evidence.includes("e19") || evidence.includes("e21")
      };
    },
    isLowRiskReviewRoute(evidence) {
      return evidence.includes("e01") && evidence.includes("e02") && evidence.includes("e07");
    },
    isTrueEndingReady() {
      return state.evidence.includes("e20") && state.evidence.includes("e09") && state.evidence.includes("e11") && state.evidence.includes("e19") && state.evidence.includes("e21");
    },
    isInteractionLocked() {
      return state.interactionLockedUntil > Date.now();
    },
    ended
  };
  return context;
}

function test(name, fn) {
  try {
    fields = {};
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

test("PDF properties preserve the author-only evidence interaction", () => {
  const context = ctx({ pdfMetaVisible: false, pdfAuthorMarked: false });
  Actions.handleAction(context, "pdf-meta");
  assert.equal(context.state.pdfMetaVisible, true);
  assert.deepEqual(context.state.evidence, []);
  assert.match(context.state.riskLogs[0], /附件元数据/);

  Actions.handleAction(context, "pdf-creator");
  Actions.handleAction(context, "pdf-created");
  assert.deepEqual(context.state.evidence, []);
  Actions.handleAction(context, "close-pdf-properties");
  assert.equal(context.state.pdfMetaVisible, false);
  assert.deepEqual(context.state.evidence, []);

  Actions.handleAction(context, "pdf-meta");
  Actions.handleAction(context, "pdf-author");
  assert.equal(context.state.pdfAuthorMarked, true);
  assert.equal(context.state.pdfMetaVisible, true);
  assert.deepEqual(context.state.evidence, ["e02"]);
  Actions.handleAction(context, "pdf-author");
  Actions.handleAction(context, "close-pdf-properties-backdrop");
  assert.equal(context.state.pdfMetaVisible, false);
  assert.deepEqual(context.state.evidence, ["e02"]);
});

test("PDF properties can close while interactions are locked", () => {
  for (const action of ["close-pdf-properties", "close-pdf-properties-backdrop"]) {
    const context = ctx({ pdfMetaVisible: true, interactionLockedUntil: Date.now() + 10000 });
    Actions.handleAction(context, action);
    assert.equal(context.state.pdfMetaVisible, false);
    assert.deepEqual(context.state.evidence, []);
  }
});

test("login action validates captcha and sets login state", () => {
  const context = ctx();
  fields["login-captcha"] = "bad";
  Actions.handleAction(context, "login");
  assert.equal(context.state.loginError, "验证码输入错误，请重新输入。");

  fields["login-captcha"] = "0713";
  Actions.handleAction(context, "login");
  assert.equal(context.state.loggedIn, true);
  assert.equal(context.state.loginError, "");
});

test("guide action keeps the session intro available", () => {
  const context = ctx({ guideSeen: false, introSeen: false });
  Actions.handleAction(context, "guide-seen");
  assert.equal(context.state.guideSeen, true);
  assert.equal(context.state.introSeen, false);
});

test("Mengqing notice records only after the player chooses to keep the job information", () => {
  const context = ctx();
  const addEvidence = context.addEvidence;
  let writes = 0;
  context.addEvidence = (id) => { writes += 1; addEvidence(id); };
  Actions.handleAction(context, "mengqing-record");
  assert.deepEqual(context.state.evidence, []);
  Actions.handleAction(context, "mengqing-volunteer");
  assert.equal(context.state.affairsModal, "mengqing");
  assert.deepEqual(context.state.evidence, []);
  Actions.handleAction(context, "mengqing-record");
  assert.deepEqual(context.state.evidence, ["e15"]);
  Actions.handleAction(context, "mengqing-record");
  assert.equal(writes, 1);
  Actions.handleAction(context, "close-affairs-modal");
  Actions.handleAction(context, "mengqing-volunteer");
  assert.deepEqual(context.state.evidence, ["e15"]);
  assert.equal(writes, 1);
  const wrongModal = ctx({ affairsModal: "xzy" });
  Actions.handleAction(wrongModal, "mengqing-record");
  assert.deepEqual(wrongModal.state.evidence, []);
});

for (const order of ["card-first", "attachments-first"]) {
  test(`B4 monitoring comparison requires both sources and survives an intervening reload (${order})`, () => {
    const context = ctx({ studentStatusRestored: true });
    const reload = () => {
      const values = {};
      const storage = {
        getItem: (key) => values[key] ?? null,
        setItem: (key, value) => { values[key] = value; }
      };
      State.saveState(context.state, { storage });
      Object.assign(context.state, State.loadState({ storage, evidenceMap: EVIDENCE }));
    };
    const collectCard = () => {
      const fields = order === "card-first" ? ["card-b4", "card-hospital"] : ["card-hospital", "card-b4"];
      Actions.handleAction(context, fields[0]);
      assert.equal(context.state.evidence.includes("e08"), false);
      Actions.handleAction(context, fields[1]);
      assert.equal(context.state.evidence.includes("e08"), true);
      assert.equal(context.state.b4TimelineCompared, false);
    };
    if (order === "card-first") collectCard();
    else Actions.handleAction(context, "library-b4-attachments");
    Actions.handleAction(context, "b4-compare");
    assert.equal(context.state.b4TimelineModal, false);
    reload();
    if (order === "card-first") Actions.handleAction(context, "library-b4-attachments");
    else collectCard();
    assert.deepEqual([...context.state.evidence].sort(), ["e08", "e17"]);
    Actions.handleAction(context, "b4-record-comparison");
    assert.equal(context.state.b4TimelineCompared, false);
    Actions.handleAction(context, "b4-compare");
    assert.equal(context.state.b4TimelineModal, true);
    assert.equal(context.state.b4TimelineCompared, false);
    Actions.handleAction(context, "b4-record-comparison");
    assert.equal(context.state.b4TimelineCompared, true);
    const logsAfterRecording = [...context.state.riskLogs];
    Actions.handleAction(context, "b4-record-comparison");
    assert.deepEqual(context.state.riskLogs, logsAfterRecording);
    assert.deepEqual([...context.state.evidence].sort(), ["e08", "e17"]);
    Actions.handleAction(context, "close-b4-timeline");
    assert.equal(context.state.b4TimelineModal, false);
    reload();
    assert.equal(context.state.b4TimelineCompared, true);
    assert.equal(context.state.b4TimelineModal, false);
    Actions.handleAction(context, "b4-compare");
    assert.equal(context.state.b4TimelineModal, true);
    assert.equal(context.state.b4TimelineCompared, true);
  });
}

test("B4 comparison cannot record with either source missing, even with a stale modal flag", () => {
  for (const evidence of [[], ["e08"], ["e17"]]) {
    const context = ctx({ evidence, b4TimelineModal: true });
    Actions.handleAction(context, "b4-record-comparison");
    assert.equal(context.state.b4TimelineCompared, false);
    assert.deepEqual(context.state.evidence, evidence);
  }
});

for (const order of ["notice-first", "library-first"]) {
  test(`Gu evidence requires both sources and explicit comparison (${order})`, () => {
    const context = ctx();
    const addEvidence = context.addEvidence;
    let associationWrites = 0;
    context.addEvidence = (id) => {
      if (id === "e18") associationWrites += 1;
      addEvidence(id);
    };
    const reload = () => {
      const values = {};
      const storage = {
        getItem: (key) => values[key] ?? null,
        setItem: (key, value) => { values[key] = value; }
      };
      State.saveState(context.state, { storage });
      Object.assign(context.state, State.loadState({ storage, evidenceMap: EVIDENCE }));
    };
    const saveNotice = () => {
      Actions.handleAction(context, "gu-news");
      assert.equal(context.state.guTimelineModal, true);
      assert.equal(context.state.guNoticeSaved, false);
      assert.equal(context.state.evidence.includes("e18"), false);
      Actions.handleAction(context, "gu-save-notice");
      assert.equal(context.state.guNoticeSaved, true);
      assert.equal(context.state.evidence.includes("e18"), false);
      Actions.handleAction(context, "close-gu-timeline");
    };
    if (order === "notice-first") {
      saveNotice();
      Actions.handleAction(context, "gu-compare");
      assert.equal(context.state.guComparisonVisible, false);
      reload();
      Actions.handleAction(context, "library-print");
    } else {
      Actions.handleAction(context, "library-print");
      Actions.handleAction(context, "gu-compare");
      assert.equal(context.state.guComparisonVisible, false);
      reload();
      saveNotice();
    }
    assert.deepEqual(context.state.evidence, ["e09"]);
    Actions.handleAction(context, "gu-record-association");
    assert.equal(context.state.evidence.includes("e18"), false);
    Actions.handleAction(context, "gu-compare");
    assert.equal(context.state.guComparisonVisible, true);
    assert.equal(context.state.guTimelineModal, true);
    assert.equal(context.state.evidence.includes("e18"), false);
    Actions.handleAction(context, "gu-record-association");
    assert.deepEqual(context.state.evidence, ["e09", "e18"]);
    assert.equal(context.state.studentStatusRestored, false);
    Actions.handleAction(context, "gu-record-association");
    Actions.handleAction(context, "gu-save-notice");
    Actions.handleAction(context, "library-print");
    assert.deepEqual(context.state.evidence, ["e09", "e18"]);
    assert.equal(associationWrites, 1);
  });
}

test("Gu association cannot be formed from one source or the retired single-click action", () => {
  for (const initial of [
    {},
    { guNoticeSaved: true },
    { evidence: ["e09"] },
    { guTimelineVisible: true, evidence: ["e09"] }
  ]) {
    const context = ctx({ ...initial, guComparisonVisible: true, guTimelineModal: true });
    Actions.handleAction(context, "gu-record-association");
    Actions.handleAction(context, "gu-timeline-node");
    assert.equal(context.state.evidence.includes("e18"), false);
  }
  const closed = ctx({ guNoticeSaved: true, evidence: ["e09"], guComparisonVisible: true });
  Actions.handleAction(closed, "gu-record-association");
  assert.equal(closed.state.evidence.includes("e18"), false);
});

test("closing or reopening the public notice clears comparison state", () => {
  const context = ctx({ guNoticeSaved: true, evidence: ["e09"] });
  Actions.handleAction(context, "gu-compare");
  Actions.handleAction(context, "close-gu-timeline");
  assert.equal(context.state.guComparisonVisible, false);
  assert.equal(context.state.guTimelineModal, false);
  Actions.handleAction(context, "gu-compare");
  Actions.handleAction(context, "gu-news");
  assert.equal(context.state.guComparisonVisible, false);
  assert.equal(context.state.guTimelineModal, true);
  assert.equal(context.state.guNoticeSaved, true);
});

test("locked interaction only allows whitelisted close actions", () => {
  const context = ctx({ interactionLockedUntil: Date.now() + 10_000 });
  Actions.handleAction(context, "login");
  assert.equal(context.state.loggedIn, undefined);

  Actions.handleAction(context, "notice-archive");
  assert.equal(context.state.noticeModal, "");

  Actions.handleAction(context, "close-notice");
  assert.equal(context.state.noticeModal, "");
});

test("portal search records sensitive query and builds results", () => {
  const context = ctx({ mobileNavOpen: true, mobileEvidenceOpen: true });
  fields["portal-search"] = "B4 guest_404";
  Actions.handleAction(context, "portal-search");
  assert.equal(context.state.portalQuery, "B4 guest_404");
  assert.equal(context.state.portalResults.length, 1);
  assert.equal(context.state.sensitiveSearchCount, 1);
  assert.equal(context.state.mobileNavOpen, false);
  assert.equal(context.state.mobileEvidenceOpen, false);
});

test("mobile drawers switch cleanly", () => {
  const context = ctx({ mobileNavOpen: true, mobileEvidenceOpen: false });
  Actions.handleAction(context, "open-mobile-evidence");
  assert.equal(context.state.mobileNavOpen, false);
  assert.equal(context.state.mobileEvidenceOpen, true);

  Actions.handleAction(context, "open-mobile-nav");
  assert.equal(context.state.mobileNavOpen, true);
  assert.equal(context.state.mobileEvidenceOpen, false);
});

test("talk source accepts visible hint keywords", () => {
  const context = ctx();
  fields["url-param"] = "原始记录";
  Actions.handleAction(context, "source-param");
  assert.ok(context.state.evidence.includes("e03"));
  assert.equal(context.state.talkSourceModal, true);
});

test("withdraw identity glitch only appears on first failed attempt", () => {
  const context = ctx();
  Actions.handleAction(context, "withdraw");
  Actions.handleAction(context, "withdraw");
  assert.equal(context.state.withdrawAttempts, 2);
  assert.equal(context.state.glitchCount, 1);
  assert.ok(context.state.unlocked.includes("student"));
});

test("voluntary ending requires a second confirmation", () => {
  const context = ctx({ evidence: ["e01"] });
  Actions.handleAction(context, "voluntary");
  assert.equal(context.state.voluntaryConfirmOpen, true);
  assert.equal(context.state.ended, undefined);

  Actions.handleAction(context, "cancel-voluntary");
  assert.equal(context.state.voluntaryConfirmOpen, false);

  Actions.handleAction(context, "voluntary");
  Actions.handleAction(context, "confirm-voluntary");
  assert.equal(context.state.ended, "voluntary");
});

test("recommendation cache evidence requires restored student status", () => {
  const leaving = ctx({ evidence: ["e09"] });
  Actions.handleAction(leaving, "search-recommend-cache");
  assert.equal(leaving.state.evidence.includes("e21"), false);
  assert.equal(leaving.state.toast, "候选排名缓存需要在籍学生权限。请先完成流程回转。");

  const restored = ctx({ studentStatusRestored: true, evidence: ["e09"] });
  Actions.handleAction(restored, "search-recommend-cache");
  assert.equal(restored.state.evidence.includes("e21"), true);
});

test("public full OCR requires restored student status", () => {
  const context = ctx();
  Actions.handleAction(context, "public-full-ocr");
  assert.equal(context.state.reviewError, "当前账号仍处于离校过渡期，无法查看完整 OCR。");
  assert.equal(context.state.hiddenEvidence20Unlocked, false);

  const restored = ctx({ studentStatusRestored: true, evidence: ["e09", "e11", "e19", "e21"] });
  Actions.handleAction(restored, "public-full-ocr");
  assert.equal(restored.state.hiddenEvidence20Unlocked, true);
  assert.equal(restored.state.trueEndingReady, true);
  assert.ok(restored.state.evidence.includes("e20"));
  assert.ok(restored.state.unlocked.includes("review"));
});

test("archive fields unlock review evidence after comparison", () => {
  const context = ctx();
  Actions.handleAction(context, "archive-source");
  Actions.handleAction(context, "archive-parent");
  Actions.handleAction(context, "archive-parent");
  Actions.handleAction(context, "archive-final");
  Actions.handleAction(context, "archive-compare");
  assert.deepEqual(context.state.archiveFields, ["archive-source", "archive-parent", "archive-final"]);
  assert.ok(context.state.evidence.includes("e14"));
  assert.ok(context.state.unlocked.includes("review"));
});

test("review actions select route evidence and submit rollback", () => {
  const context = ctx({ selectedUnit: "不存在明确责任单位" });
  Actions.handleAction(context, "select-flow-review-evidence");
  assert.deepEqual(context.state.selectedEvidence, ["e01", "e02", "e07"]);

  Actions.handleAction(context, "submit-review");
  assert.equal(context.state.permissionLevel, "reviewing");
  assert.equal(context.state.reviewRouteStep, 1);
});


test("reset action requires confirmation", () => {
  const context = ctx({ mobileNavOpen: true, mobileEvidenceOpen: true });
  Actions.handleAction(context, "reset");
  assert.equal(context.state.resetConfirmOpen, true);
  assert.equal(context.state.mobileNavOpen, false);
  assert.equal(context.state.mobileEvidenceOpen, false);
  assert.equal(context.state.reset, undefined);

  Actions.handleAction(context, "cancel-reset");
  assert.equal(context.state.resetConfirmOpen, false);

  Actions.handleAction(context, "reset");
  Actions.handleAction(context, "confirm-reset");
  assert.equal(context.state.reset, true);
});

test("single unit review error hints at multi-system responsibility", () => {
  const context = ctx({ selectedUnit: "心理中心", selectedEvidence: ["e01", "e02", "e07"] });
  Actions.handleAction(context, "submit-review");
  assert.match(context.state.reviewError, /或许不是只有这个部门的问题/);
});

test("submitting an explicitly cleared manual selection stays on review", () => {
  const context = ctx({
    evidence: ["e01", "e02", "e07", "e09"],
    selectedEvidence: [],
    reviewSelectionMode: "manual"
  });
  context.reviewSubmittedEvidence = () => Rules.reviewSubmittedEvidence(context.state, EVIDENCE);
  Actions.handleAction(context, "submit-review");
  assert.deepEqual(context.ended, []);
  assert.equal(context.state.permissionLevel, undefined);
  assert.match(context.state.reviewError, /至少选择一份/);
  assert.deepEqual(context.state.selectedEvidence, []);
});

test("submitting default empty progress still reaches the original ending", () => {
  const context = ctx({ reviewSelectionMode: "flow" });
  context.reviewSubmittedEvidence = () => Rules.reviewSubmittedEvidence(context.state, EVIDENCE);
  Actions.handleAction(context, "submit-review");
  assert.deepEqual(context.ended, ["default"]);
  assert.equal(context.state.reviewError, "");
});
