const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const scripts = [...fs.readFileSync(path.join(root, "index.html"), "utf8").matchAll(/<script src="\.\/([^"?]+)(?:\?[^" ]*)?"><\/script>/g)].map((match) => match[1]);

function renderGame(saved = {}) {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  };
  const app = { innerHTML: "", querySelector: () => null };
  const details = [];
  const document = {
    getElementById: (id) => id === "app" ? app : null,
    querySelectorAll(selector) {
      if (selector !== "[data-evidence-details]") return [];
      for (const match of app.innerHTML.matchAll(/<details\b([^>]*data-evidence-details="([^"]+)"[^>]*)>/g)) {
        details.push({
          dataset: { evidenceDetails: match[2] },
          open: /\bopen\b/.test(match[1]),
          isConnected: true,
          handlers: {},
          addEventListener(name, callback) { this.handlers[name] = callback; }
        });
      }
      return details;
    }
  };
  const window = { sessionStorage: storage, localStorage: storage };
  const context = vm.createContext({ window, document, console });
  for (const filename of scripts.filter((filename) => filename !== "app.js")) {
    vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"), context, { filename });
  }
  const State = window.VoluntaryLeaveState;
  storage.setItem(State.STORAGE_KEY, JSON.stringify({
    ...State.createInitialState(),
    loggedIn: true,
    guideSeen: true,
    introSeen: true,
    ...saved
  }));
  vm.runInContext(fs.readFileSync(path.join(root, "app.js"), "utf8"), context, { filename: "app.js" });
  const dock = app.innerHTML.match(/<aside class="evidence-dock[^>]*>([\s\S]*?)<\/aside>/)[1];
  return { dock, details, storage, State, evidence: window.VoluntaryLeaveData.EVIDENCE };
}

function panel(html, id) {
  const match = html.match(new RegExp(`<details\\b[^>]*data-evidence-details="${id}"[^>]*>[\\s\\S]*?<\\/details>`));
  assert.ok(match, `missing panel: ${id}`);
  return match[0];
}

function test(name, fn) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (error) { console.error(`not ok - ${name}`); throw error; }
}

test("one collected clue is readable before its chain conclusion unlocks", () => {
  const { dock } = renderGame({ evidence: ["e01"] });
  assert.equal((dock.match(/<details\b/g) || []).length, 5);
  assert.doesNotMatch(dock, /<details\b[^>]*\bopen\b/);
  const flow = panel(dock, "flow");
  assert.match(flow, /evidence_01_流程节点时间错误\.txt/);
  assert.match(flow, /学院、心理中心和家长确认早于学生本人提交申请。/);
  assert.doesNotMatch(flow, /离校流程伪造链|先存在离校审批/);
  assert.doesNotMatch(dock, /evidence_02_/);
});

test("all 21 clues remain reachable and uncollected evidence files stay hidden", () => {
  const evidence = renderGame().evidence;
  assert.equal(Object.keys(evidence).length, 21);
  for (const id of Object.keys(evidence)) {
    const { dock } = renderGame({ evidence: [id] });
    const filenames = [...dock.matchAll(/evidence_(\d{2})_[^<]*\.txt/g)].map((match) => `e${match[1]}`);
    assert.ok(filenames.length > 0, `${id} was lost when the flat list was removed`);
    assert.deepEqual([...new Set(filenames)], [id]);
  }
  const shared = renderGame({ evidence: ["e20"] }).dock;
  assert.match(panel(shared, "b4"), /evidence_20_/);
  assert.match(panel(shared, "interest"), /evidence_20_/);
});

test("chain titles and conclusions still require their original evidence threshold", () => {
  const below = renderGame({ evidence: ["e08", "e09"] }).dock;
  assert.doesNotMatch(panel(below, "b4"), /孟清与 B4 事故链|孟清的事不是传闻/);
  const ready = renderGame({ evidence: ["e08", "e09", "e11"] }).dock;
  assert.match(panel(ready, "b4"), /孟清与 B4 事故链/);
  assert.match(panel(ready, "b4"), /孟清的事不是传闻/);
  assert.doesNotMatch(panel(ready, "motive"), /林华灿被处理的动机|林华灿危险的地方/);
});

test("summary keeps clues and messages accessible without revealing the full story early", () => {
  const evidence = renderGame().evidence;
  const ids = Object.keys(evidence);
  const pending = renderGame({
    evidence: ids.slice(0, -1),
    messageLog: [{ id: "kept", message: "已记录的调查提示" }]
  }).dock;
  const summary = panel(pending, "summary");
  assert.match(summary, /调查摘要尚未完整/);
  assert.doesNotMatch(summary, /林华灿不是随机被处理的学生/);
  assert.match(summary, /已出现关键词/);
  assert.match(summary, /data-clue-term=/);
  assert.match(summary, /data-clue-search=/);
  assert.match(summary, /已记录的调查提示/);
  assert.equal((pending.match(/class="clue-terms"/g) || []).length, 1);
  assert.equal((pending.match(/class="message-log"/g) || []).length, 1);
  const complete = renderGame({ evidence: ids }).dock;
  assert.match(panel(complete, "summary"), /林华灿不是随机被处理的学生/);
});

test("opening a chain survives saving and a subsequent render", () => {
  const game = renderGame({ evidence: ["e01"] });
  const flow = game.details.find((details) => details.dataset.evidenceDetails === "flow");
  flow.open = true;
  flow.handlers.toggle();
  const saved = JSON.parse(game.storage.getItem(game.State.STORAGE_KEY));
  assert.equal(saved.evidenceDetailsOpen.flow, true);
  assert.deepEqual(saved.evidence, ["e01"]);
  assert.match(panel(renderGame(saved).dock, "flow"), /^<details\b[^>]*\bopen\b/);
  flow.isConnected = false;
  flow.open = false;
  flow.handlers.toggle();
  assert.equal(JSON.parse(game.storage.getItem(game.State.STORAGE_KEY)).evidenceDetailsOpen.flow, true);
});
