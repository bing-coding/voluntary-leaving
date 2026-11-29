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
  const app = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [], contains: () => false, addEventListener() {} };
  const details = [];
  const document = {
    defaultView: {},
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
  app.ownerDocument = document;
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

function conclusion(html, id) {
  return panel(html, id).split('<div class="story-chain-evidence">')[0];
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
  assert.doesNotMatch(flow, /离校流程异常|部门确认早于本人提交/);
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

test("chain conclusions need their named sources even when every other clue is collected", () => {
  const allIds = Object.keys(renderGame().evidence);
  const cases = [
    { id: "flow", required: ["e01", "e07", "e14"], text: /离校流程异常|部门确认早于本人提交/ },
    { id: "interest", required: ["e18", "e21"], text: /顾天泽的加分与候选资格|顾天泽排名随即上移/ },
    { id: "motive", required: ["e10", "e13", "e21"], text: /林华灿被处理的可能动机|推动他离校可能与此有关/ }
  ];
  for (const item of cases) {
    for (const missing of item.required) {
      const html = renderGame({ evidence: allIds.filter((id) => id !== missing) }).dock;
      assert.doesNotMatch(conclusion(html, item.id), item.text, `${item.id} leaked without ${missing}`);
      assert.match(conclusion(html, item.id), /关联尚待核验/);
    }
    const ready = renderGame({ evidence: item.required }).dock;
    assert.match(conclusion(ready, item.id), item.text);
    const reverse = renderGame({ evidence: [...item.required].reverse() }).dock;
    assert.equal(panel(ready, item.id), panel(reverse, item.id));
  }
});

test("old evidence counts no longer unlock unsupported conclusions", () => {
  for (const [id, evidence] of [
    ["flow", ["e03", "e06", "e13"]],
    ["b4", ["e08", "e09", "e11"]],
    ["interest", ["e18", "e19", "e20"]],
    ["motive", ["e08", "e10", "e11", "e13"]]
  ]) {
    const text = conclusion(renderGame({ evidence }).dock, id);
    assert.match(text, /关联尚待核验/);
    assert.doesNotMatch(text, /离校流程异常|孟清与 B4 记录|顾天泽的加分与候选资格|林华灿被处理的可能动机/);
  }
});

test("B4 summaries progress from the volunteer role to source records without losing either", () => {
  for (const evidence of [[], ["e09"], ["e15"], ["e17"], ["e15", "e17"]]) {
    const text = conclusion(renderGame({ evidence }).dock, "b4");
    assert.match(text, /关联尚待核验/);
    assert.doesNotMatch(text, /孟清|调阅|监控|救援/);
  }
  for (const evidence of [["e09", "e15"], ["e15", "e09"]]) {
    const text = conclusion(renderGame({ evidence }).dock, "b4");
    assert.match(text, /参与档案整理.*实际调阅过顾天泽/);
    assert.doesNotMatch(text, /监控离线|救援联络/);
  }
  for (const evidence of [["e09", "e17"], ["e17", "e09"]]) {
    const text = conclusion(renderGame({ evidence }).dock, "b4");
    assert.match(text, /她的批注.*监控离线和救援联络记录/);
    assert.doesNotMatch(text, /参与档案整理/);
  }
  const complete = panel(renderGame({ evidence: ["e15", "e09", "e17"] }).dock, "b4");
  for (const evidence of [["e09", "e17", "e15"], ["e17", "e15", "e09"]]) {
    const text = panel(renderGame({ evidence }).dock, "b4");
    assert.equal(text, complete);
    assert.match(conclusion(text, "b4"), /参与档案整理.*监控离线和救援联络记录/);
  }
});

test("procurement supplement needs both sources and does not expose Gu's conclusion", () => {
  for (const evidence of [[], ["e19"], ["e20"], ["e18", "e21"]]) {
    const text = conclusion(renderGame({ evidence }).dock, "interest");
    assert.doesNotMatch(text, /采购文件显示平台接入|会议纪要要求先处理/);
  }
  for (const evidence of [["e19", "e20"], ["e20", "e19"]]) {
    const text = conclusion(renderGame({ evidence }).dock, "interest");
    assert.match(text, /采购文件显示平台接入.*先处理学生状态，再刷新候选名单/);
    assert.doesNotMatch(text, /顾天泽|林华灿|孟清/);
  }
  const text = conclusion(renderGame({ evidence: ["e18", "e19", "e20", "e21"] }).dock, "interest");
  assert.match(text, /顾天泽排名随即上移/);
  assert.match(text, /采购文件显示平台接入/);
});

test("evidence 08 gains the camera finding only after both sources and explicit comparison", () => {
  const line = /B4 处置附件记载，摄像头于 23:19 离线/;
  for (const [evidence, b4TimelineCompared] of [
    [["e08"], false], [["e08"], true], [["e17"], true], [["e08", "e17"], false]
  ]) {
    const html = renderGame({ evidence, b4TimelineCompared }).dock;
    assert.doesNotMatch(html, line);
  }
  const ready = renderGame({ evidence: ["e08", "e17"], b4TimelineCompared: true }).dock;
  assert.match(ready, line);
  assert.match(ready, /持卡人身份及设备离线原因尚不能确定/);
  assert.equal((ready.match(/evidence_08_/g) || []).length, 2);
  const reverse = renderGame({ evidence: ["e17", "e08"], b4TimelineCompared: true }).dock;
  assert.equal(ready, reverse);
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
