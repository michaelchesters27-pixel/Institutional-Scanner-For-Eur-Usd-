const els = {
  refreshViewBtn: document.getElementById('refreshViewBtn'),
  stateBadge: document.getElementById('stateBadge'),
  statusTitle: document.getElementById('statusTitle'),
  statusMessage: document.getElementById('statusMessage'),
  lastUpdated: document.getElementById('lastUpdated'),
  biasValue: document.getElementById('biasValue'),
  nextScanValue: document.getElementById('nextScanValue'),
  ideaDirection: document.getElementById('ideaDirection'),
  ideaEntry: document.getElementById('ideaEntry'),
  ideaStop: document.getElementById('ideaStop'),
  ideaTarget: document.getElementById('ideaTarget'),
  ideaRR: document.getElementById('ideaRR'),
  ideaStatus: document.getElementById('ideaStatus'),
  totalIdeas: document.getElementById('totalIdeas'),
  winsCount: document.getElementById('winsCount'),
  lossesCount: document.getElementById('lossesCount'),
  passedCount: document.getElementById('passedCount'),
  expiredCount: document.getElementById('expiredCount'),
  winRate: document.getElementById('winRate'),
  pdhValue: document.getElementById('pdhValue'),
  pdlValue: document.getElementById('pdlValue'),
  asiaHighValue: document.getElementById('asiaHighValue'),
  asiaLowValue: document.getElementById('asiaLowValue'),
  checklist: document.getElementById('checklist'),
  ideasTableBody: document.getElementById('ideasTableBody')
};

function fmt(value, digits = 5) {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(digits) : String(value);
}

function setStateVisual(state) {
  const badge = els.stateBadge;
  badge.className = 'state-badge';
  const s = (state || 'NO_TRADE').toUpperCase();
  if (s.includes('BUY')) badge.classList.add('buy');
  else if (s.includes('SELL')) badge.classList.add('sell');
  else if (s.includes('PASSED')) badge.classList.add('passed');
  else if (s.includes('CLOSED')) badge.classList.add('closed');
  else badge.classList.add('neutral');
  badge.textContent = s;
}

function renderChecklist(items = []) {
  if (!items.length) {
    els.checklist.innerHTML = '<div class="tick"><span>No checklist data</span><strong>-</strong></div>';
    return;
  }
  els.checklist.innerHTML = items.map((item) => `
    <div class="tick ${item.ok ? 'pass' : 'fail'}">
      <span>${item.label}</span>
      <strong>${item.ok ? 'YES' : 'NO'}</strong>
    </div>
  `).join('');
}

function renderIdeas(rows = []) {
  if (!rows.length) {
    els.ideasTableBody.innerHTML = '<tr><td colspan="8">No trade ideas logged yet.</td></tr>';
    return;
  }
  els.ideasTableBody.innerHTML = rows.map((row) => `
    <tr>
      <td>${row.created_at_display || row.created_at || '-'}</td>
      <td>${row.signal_state || '-'}</td>
      <td>${row.direction || '-'}</td>
      <td>${fmt(row.entry)}</td>
      <td>${fmt(row.stop_loss)}</td>
      <td>${fmt(row.take_profit)}</td>
      <td>${row.rr_ratio ? Number(row.rr_ratio).toFixed(2) : '-'}</td>
      <td>${row.status || '-'}</td>
    </tr>
  `).join('');
}

async function loadDashboard() {
  const res = await fetch('/.netlify/functions/get-dashboard');
  if (!res.ok) throw new Error('Failed to load dashboard');
  const data = await res.json();
  const state = data.state || {};
  const latest = data.latestIdea || {};
  const stats = data.stats || {};

  setStateVisual(state.current_state);
  els.statusTitle.textContent = state.title || 'Scanner ready';
  els.statusMessage.textContent = state.message || 'No message';
  els.lastUpdated.textContent = state.last_scan_display ? `Last updated ${state.last_scan_display}` : 'Awaiting first scan';
  els.biasValue.textContent = state.bias || '-';
  els.nextScanValue.textContent = state.next_scan_display || '-';

  els.ideaDirection.textContent = latest.direction || '-';
  els.ideaEntry.textContent = fmt(latest.entry);
  els.ideaStop.textContent = fmt(latest.stop_loss);
  els.ideaTarget.textContent = fmt(latest.take_profit);
  els.ideaRR.textContent = latest.rr_ratio ? `${Number(latest.rr_ratio).toFixed(2)}R` : '-';
  els.ideaStatus.textContent = latest.status || '-';

  els.totalIdeas.textContent = stats.total || 0;
  els.winsCount.textContent = stats.won || 0;
  els.lossesCount.textContent = stats.lost || 0;
  els.passedCount.textContent = stats.passed || 0;
  els.expiredCount.textContent = stats.expired || 0;
  els.winRate.textContent = `${stats.winRate || 0}%`;

  els.pdhValue.textContent = fmt(state.pdh);
  els.pdlValue.textContent = fmt(state.pdl);
  els.asiaHighValue.textContent = fmt(state.asia_high);
  els.asiaLowValue.textContent = fmt(state.asia_low);

  renderChecklist(state.checklist || []);
  renderIdeas(data.ideas || []);
}

els.refreshViewBtn.addEventListener('click', async () => {
  els.refreshViewBtn.disabled = true;
  els.refreshViewBtn.textContent = 'Refreshing...';
  try { await loadDashboard(); }
  finally {
    els.refreshViewBtn.disabled = false;
    els.refreshViewBtn.textContent = 'Refresh View';
  }
});

loadDashboard().catch((err) => {
  els.statusTitle.textContent = 'Dashboard error';
  els.statusMessage.textContent = err.message;
});
setInterval(() => loadDashboard().catch(() => {}), 10000);
