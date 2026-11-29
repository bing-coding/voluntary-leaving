const assert = require("node:assert/strict");
const State = require("./state.js");

function createStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key, value) {
      store[key] = value;
    },
    removeItem(key) {
      delete store[key];
    },
    dump() {
      return { ...store };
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

test("loadState merges saved data with initial defaults", () => {
  const storage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ loggedIn: true, evidence: ["e01"] })
  });
  const loaded = State.loadState({ storage, evidenceMap: { e01: true } });
  assert.equal(loaded.loggedIn, true);
  assert.deepEqual(loaded.evidence, ["e01"]);
  assert.equal(loaded.screen, "academic");
});

test("loadState filters evidence ids that are no longer defined", () => {
  const storage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ evidence: ["e01", "missing"], recentEvidenceId: "missing" })
  });
  const loaded = State.loadState({ storage, evidenceMap: { e01: true } });
  assert.deepEqual(loaded.evidence, ["e01"]);
  assert.equal(loaded.recentEvidenceId, "");
});

test("loadState reopens intro modal for legacy saved states", () => {
  const legacyStorage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ introSeen: true })
  });
  const migrated = State.loadState({ storage: legacyStorage, evidenceMap: {} });
  assert.equal(migrated.introSeen, false);
  assert.equal(migrated.introVersion, State.INTRO_VERSION);

  const currentStorage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ introSeen: true, introVersion: State.INTRO_VERSION })
  });
  const current = State.loadState({ storage: currentStorage, evidenceMap: {} });
  assert.equal(current.introSeen, true);
});

test("loadState preserves guide flag without hiding session intro", () => {
  const storage = createStorage({
    [State.GUIDE_STORAGE_KEY]: "1",
    [State.STORAGE_KEY]: JSON.stringify({ introSeen: false })
  });
  const loaded = State.loadState({ storage, evidenceMap: {} });
  assert.equal(loaded.guideSeen, true);
  assert.equal(loaded.introSeen, false);
});

test("loadState can split session game state from persistent guide flag", () => {
  const sessionStorage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ loggedIn: true, evidence: ["e01"] })
  });
  const guideStorage = createStorage({
    [State.GUIDE_STORAGE_KEY]: "1"
  });
  const loaded = State.loadState({ storage: sessionStorage, guideStorage, evidenceMap: { e01: true } });
  assert.equal(loaded.loggedIn, true);
  assert.equal(loaded.guideSeen, true);
  assert.equal(loaded.introSeen, false);
  assert.deepEqual(loaded.evidence, ["e01"]);
});

test("saveState omits transient UI fields", () => {
  const storage = createStorage();
  const state = {
    ...State.createInitialState(),
    loggedIn: true,
    toasts: [{ id: "toast", message: "x" }],
    noticeModal: "archive",
    mobileEvidenceOpen: true,
    recentEvidenceId: "e01",
    interactionLockedUntil: 123,
    voluntaryConfirmOpen: true
  };
  State.saveState(state, { storage });
  const saved = JSON.parse(storage.dump()[State.STORAGE_KEY]);
  assert.equal(saved.loggedIn, true);
  assert.equal(Object.prototype.hasOwnProperty.call(saved, "toasts"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(saved, "noticeModal"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(saved, "mobileEvidenceOpen"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(saved, "recentEvidenceId"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(saved, "interactionLockedUntil"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(saved, "voluntaryConfirmOpen"), false);
});

test("saveState writes first-run guide flag to persistent guide storage", () => {
  const sessionStorage = createStorage();
  const guideStorage = createStorage();
  State.saveState({ ...State.createInitialState(), guideSeen: true }, { storage: sessionStorage, guideStorage });
  assert.equal(guideStorage.dump()[State.GUIDE_STORAGE_KEY], "1");
  assert.equal(sessionStorage.dump()[State.GUIDE_STORAGE_KEY], undefined);
  assert.ok(sessionStorage.dump()[State.STORAGE_KEY]);
});

test("resetStoredState removes storage and returns a fresh initial state", () => {
  const storage = createStorage({ [State.STORAGE_KEY]: JSON.stringify({ loggedIn: true }) });
  const state = State.resetStoredState({ storage });
  assert.equal(storage.dump()[State.STORAGE_KEY], undefined);
  assert.equal(state.loggedIn, false);
  assert.deepEqual(state.unlocked, ["academic"]);
});

test("resetStoredState preserves first-run guide flag", () => {
  const storage = createStorage({
    [State.GUIDE_STORAGE_KEY]: "1",
    [State.STORAGE_KEY]: JSON.stringify({ loggedIn: true, introSeen: false })
  });
  const state = State.resetStoredState({ storage });
  assert.equal(storage.dump()[State.STORAGE_KEY], undefined);
  assert.equal(storage.dump()[State.GUIDE_STORAGE_KEY], "1");
  assert.equal(state.guideSeen, true);
  assert.equal(state.introSeen, false);
  assert.equal(state.loggedIn, false);
});

test("legacy saves get closed evidence panels without changing collected clues", () => {
  const storage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ evidence: ["e01", "e20"], studentStatusRestored: true })
  });
  const loaded = State.loadState({ storage, evidenceMap: { e01: true, e20: true } });
  assert.deepEqual(loaded.evidenceDetailsOpen, {});
  assert.deepEqual(loaded.evidence, ["e01", "e20"]);
  assert.equal(loaded.studentStatusRestored, true);
});

test("evidence panel choices survive save and load while game reset closes them", () => {
  const storage = createStorage();
  State.saveState({
    ...State.createInitialState(),
    evidence: ["e01"],
    evidenceDetailsOpen: { flow: true, b4: false, summary: true }
  }, { storage });
  const loaded = State.loadState({ storage, evidenceMap: { e01: true } });
  assert.deepEqual(loaded.evidenceDetailsOpen, { flow: true, b4: false, summary: true });
  assert.deepEqual(loaded.evidence, ["e01"]);
  assert.deepEqual(State.resetStoredState({ storage }).evidenceDetailsOpen, {});
});

test("saved Gu notice survives reload but its comparison dialog does not", () => {
  const storage = createStorage();
  const state = {
    ...State.createInitialState(),
    guNoticeSaved: true,
    guTimelineModal: true,
    guComparisonVisible: true,
    evidence: ["e09"]
  };
  State.saveState(state, { storage });
  const saved = JSON.parse(storage.getItem(State.STORAGE_KEY));
  assert.equal(saved.guNoticeSaved, true);
  assert.equal(Object.hasOwn(saved, "guComparisonVisible"), false);
  const loaded = State.loadState({ storage, evidenceMap: { e09: true, e18: true } });
  assert.equal(loaded.guNoticeSaved, true);
  assert.equal(loaded.guTimelineModal, false);
  assert.equal(loaded.guComparisonVisible, false);
  assert.deepEqual(loaded.evidence, ["e09"]);
  const reset = State.resetStoredState({ storage });
  assert.equal(reset.guNoticeSaved, false);
  assert.equal(reset.guComparisonVisible, false);
  assert.deepEqual(reset.evidence, []);
});

test("legacy Gu evidence remains collected without treating a viewed notice as saved", () => {
  const collectedStorage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ guTimelineVisible: true, evidence: ["e18"] })
  });
  const collected = State.loadState({ storage: collectedStorage, evidenceMap: { e09: true, e18: true } });
  assert.deepEqual(collected.evidence, ["e18"]);
  assert.equal(collected.guNoticeSaved, true);
  assert.equal(collected.guComparisonVisible, false);

  const viewedStorage = createStorage({
    [State.STORAGE_KEY]: JSON.stringify({ guTimelineVisible: true, evidence: ["e09"] })
  });
  const viewed = State.loadState({ storage: viewedStorage, evidenceMap: { e09: true, e18: true } });
  assert.equal(viewed.guNoticeSaved, false);
  assert.deepEqual(viewed.evidence, ["e09"]);
});

test("B4 comparison persists only its recorded result and resets with the game", () => {
  const storage = createStorage();
  State.saveState({
    ...State.createInitialState(),
    evidence: ["e08", "e17"],
    b4TimelineCompared: true,
    b4TimelineModal: true
  }, { storage });
  const saved = JSON.parse(storage.getItem(State.STORAGE_KEY));
  assert.equal(saved.b4TimelineCompared, true);
  assert.equal(Object.hasOwn(saved, "b4TimelineModal"), false);
  const loaded = State.loadState({ storage, evidenceMap: { e08: true, e17: true } });
  assert.equal(loaded.b4TimelineCompared, true);
  assert.equal(loaded.b4TimelineModal, false);
  assert.deepEqual(loaded.evidence, ["e08", "e17"]);
  const reset = State.resetStoredState({ storage });
  assert.equal(reset.b4TimelineCompared, false);
  assert.equal(reset.b4TimelineModal, false);
  assert.deepEqual(reset.evidence, []);
});

test("legacy B4 clues do not imply that monitoring records were already compared", () => {
  for (const evidence of [["e08"], ["e17"], ["e08", "e17"]]) {
    const storage = createStorage({ [State.STORAGE_KEY]: JSON.stringify({ evidence }) });
    const loaded = State.loadState({ storage, evidenceMap: { e08: true, e17: true } });
    assert.deepEqual(loaded.evidence, evidence);
    assert.equal(loaded.b4TimelineCompared, false);
    assert.equal(loaded.b4TimelineModal, false);
  }
  for (const evidence of [[], ["e08"], ["e17"]]) {
    const storage = createStorage({
      [State.STORAGE_KEY]: JSON.stringify({ evidence, b4TimelineCompared: true })
    });
    const loaded = State.loadState({ storage, evidenceMap: { e08: true, e17: true } });
    assert.equal(loaded.b4TimelineCompared, false);
    assert.deepEqual(loaded.evidence, evidence);
  }
});
