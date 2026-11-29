(function (root) {
  function renderEvidenceDock(ctx) {
    const { state, EVIDENCE, chains, renderClueTerms, renderMessageLog, escapeHtml } = ctx;
    const collected = new Set(state.evidence);
    const fullSummaryReady = Object.keys(EVIDENCE).every((id) => collected.has(id));
    const isOpen = (id) => state.evidenceDetailsOpen?.[id] ? "open" : "";

    function renderEvidence(ids) {
      const found = ids.filter((id) => collected.has(id));
      if (!found.length) return `<p class="evidence-empty">这条事件链暂无已归档线索。</p>`;
      return found.map((id) => {
        const item = EVIDENCE[id];
        const fileName = `${item[0].replace("证据 ", "evidence_")}_${item[1]}.txt`;
        const timeline = id === "e08" && state.b4TimelineCompared && collected.has("e17")
          ? "B4 处置附件记载，摄像头于 23:19 离线，时间介于两笔流水之间。持卡人身份及设备离线原因尚不能确定。"
          : "";
        return `<div class="evidence-item ${state.recentEvidenceId === id ? "new" : ""}"><div><strong>□ ${escapeHtml(fileName)}</strong><p>${escapeHtml(item[2])}</p>${timeline ? `<p>${escapeHtml(timeline)}</p>` : ""}</div><small>LOCAL</small></div>`;
      }).join("");
    }

    return `<div class="story-chains">
      ${chains.map((chain) => `<details class="story-chain" data-evidence-details="${chain.id}" ${isOpen(chain.id)}>
        <summary>
          <strong>${escapeHtml(chain.revealed ? chain.title : chain.placeholderTitle)}</strong>
          <span>${chain.ids.includes(state.recentEvidenceId) ? '<em class="story-chain-new">新增</em> ' : ""}${chain.done}/${chain.ids.length}</span>
        </summary>
        <p>${escapeHtml(chain.revealed ? chain.statement : chain.placeholder)}</p>
        ${chain.supplement ? `<p>${escapeHtml(chain.supplement)}</p>` : ""}
        <div class="story-chain-evidence">${renderEvidence(chain.ids)}</div>
      </details>`).join("")}
      <details class="case-summary" data-evidence-details="summary" ${isOpen("summary")}>
        <summary><strong>本地调查摘要</strong><span>${fullSummaryReady ? "已完整" : "待完善"}</span></summary>
        ${fullSummaryReady ? `<p>林华灿不是随机被处理的学生。他同时撞见了 B4 事故线索，也挡在顾天泽推免候选资格之前。孟清曾参与学生事务材料补录，并在 B4 调阅顾天泽处分撤回、成绩补录和推免复核材料。事故发生后，学校没有让事实进入同一个系统，而是把它拆成长期休学、突发疾病、封闭馆藏、舆情缓存和学生风险标签。林华灿的退学流程，就是同一套材料系统的下一次使用。</p>` : `<p>已归档 ${collected.size} 条证据，调查摘要尚未完整。</p>`}
        ${renderClueTerms()}
        ${renderMessageLog()}
      </details>
    </div>`;
  }

  const api = { renderEvidenceDock };
  root.VoluntaryLeaveEvidenceView = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
