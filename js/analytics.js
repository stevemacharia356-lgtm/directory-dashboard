// js/analytics.js — Admin System Health, Money Collected, Page Performance & Employee Leaderboard

let analyticsDays = 30;
let analyticsDataCache = null;
let analyticsPageFilter = 'all'; // 'all' | 'claimed' | 'unclaimed' | 'zero'
let analyticsSearchTerm = '';

function anEsc(str) {
  if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function anNum(n) {
  return Number(n || 0).toLocaleString('en-KE');
}

function anKes(n) {
  return 'KES ' + Math.round(Number(n || 0)).toLocaleString('en-KE');
}

function anSafeUrl(raw) {
  const s = String(raw || '').trim();
  if (!/^https?:\/\//i.test(s)) return '#';
  return s;
}

function anStandingBadge(status) {
  if (status === 'paid') return '<span class="an-pill an-pill-green">Paid</span>';
  if (status === 'renewal_due') return '<span class="an-pill an-pill-amber">Renewal Due</span>';
  if (status === 'trial') return '<span class="an-pill an-pill-blue">Free Trial</span>';
  if (status === 'locked') return '<span class="an-pill an-pill-red">Locked</span>';
  return '<span class="an-pill an-pill-slate">Unclaimed</span>';
}

function anHealthBadge(score) {
  const s = Number(score || 0);
  const cls = s >= 80 ? 'an-pill-green' : s >= 55 ? 'an-pill-amber' : 'an-pill-red';
  return `<span class="an-pill ${cls}">${s}/100</span>`;
}

function renderDailySvgChart(dailySeries) {
  const series = Array.isArray(dailySeries) ? dailySeries : [];
  if (!series.length) {
    return '<p class="an-muted">No daily traffic data in this period yet.</p>';
  }

  const maxViews = Math.max(1, ...series.map((d) => Number(d.views || 0)));
  const maxLeads = Math.max(1, ...series.map((d) => Number(d.leads || 0)));
  const maxVal = Math.max(maxViews, maxLeads, 4);

  const w = 640;
  const h = 190;
  const padL = 32;
  const padR = 10;
  const padT = 16;
  const padB = 28;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;
  const step = chartW / series.length;
  const barW = Math.max(2, Math.min(14, step * 0.44));

  const gridLines = [0, 0.5, 1].map((frac) => {
    const y = padT + chartH - frac * chartH;
    const val = Math.round(frac * maxVal);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3" />
      <text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${val}</text>
    `;
  }).join('');

  const bars = series.map((d, idx) => {
    const v = Number(d.views || 0);
    const l = Number(d.leads || 0);
    const xCenter = padL + idx * step + step / 2;
    const vH = (v / maxVal) * chartH;
    const lH = (l / maxVal) * chartH;
    const vY = padT + chartH - vH;
    const lY = padT + chartH - lH;
    const labelTxt = `${d.date}: ${v} views, ${l} leads (${d.callClicks || 0} calls, ${d.whatsappClicks || 0} WA)`;

    const showTick = idx === 0 || idx === series.length - 1 || (series.length > 10 && idx === Math.floor(series.length / 2));
    const tickLabel = showTick
      ? `<text x="${xCenter.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#64748b">${anEsc(String(d.date || '').slice(5))}</text>`
      : '';

    return `
      <g class="an-chart-col" data-tip="${anEsc(labelTxt)}" onmouseover="showAnalyticsChartTip(this)" onclick="showAnalyticsChartTip(this)">
        <rect x="${(xCenter - barW).toFixed(1)}" y="${vY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, vH).toFixed(1)}" rx="2" fill="#0066cc" opacity="0.88" />
        <rect x="${xCenter.toFixed(1)}" y="${lY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(l > 0 ? 2 : 0, lH).toFixed(1)}" rx="2" fill="#ea580c" />
        <rect x="${(xCenter - step / 2).toFixed(1)}" y="${padT}" width="${step.toFixed(1)}" height="${chartH}" fill="transparent" />
        ${tickLabel}
      </g>
    `;
  }).join('');

  return `
    <div class="an-chart-head">
      <div class="an-chart-legend">
        <span><i class="an-dot" style="background:#0066cc;"></i> Views</span>
        <span><i class="an-dot" style="background:#ea580c;"></i> High-Intent Leads (Call + WA + Book)</span>
      </div>
      <div id="anChartTip" class="an-chart-tip">Tap or hover a day for details</div>
    </div>
    <div class="an-svg-wrap">
      <svg viewBox="0 0 ${w} ${h}" class="an-svg" role="img" aria-label="Daily views and leads chart">
        ${gridLines}
        ${bars}
      </svg>
    </div>
  `;
}

function showAnalyticsChartTip(el) {
  const tipEl = document.getElementById('anChartTip');
  if (tipEl && el) {
    tipEl.textContent = el.getAttribute('data-tip') || '';
  }
}

function renderFilteredPagesList() {
  const wrap = document.getElementById('anPagesListContainer');
  if (!wrap || !analyticsDataCache) return;

  const br = analyticsDataCache.breakdowns || {};
  const top = Array.isArray(br.topBusinesses) ? br.topBusinesses : [];
  const zeroList = Array.isArray(br.underperformingPages) ? br.underperformingPages : [];

  let source = analyticsPageFilter === 'zero' ? zeroList : top;
  if (analyticsPageFilter === 'claimed') {
    source = top.filter((p) => p.verified === true);
  } else if (analyticsPageFilter === 'unclaimed') {
    source = top.filter((p) => p.verified !== true);
  }

  const q = analyticsSearchTerm.trim().toLowerCase();
  if (q) {
    source = source.filter((p) =>
      String(p.name || '').toLowerCase().includes(q) ||
      String(p.nicheDisplay || '').toLowerCase().includes(q) ||
      String(p.locationDisplay || '').toLowerCase().includes(q)
    );
  }

  if (!source.length) {
    wrap.innerHTML = '<p class="an-muted" style="padding:0.75rem 0;">No pages match this filter.</p>';
    return;
  }

  wrap.innerHTML = source.map((p) => {
    const pm = p.period || {};
    const am = p.allTime || {};
    const safeUrl = anSafeUrl(p.url);
    return `
      <div class="an-page-row">
        <div class="an-page-main">
          <div class="an-page-title">
            <a href="${anEsc(safeUrl)}" target="_blank" rel="noopener noreferrer">${anEsc(p.name)} ↗</a>
          </div>
          <div class="an-page-sub">
            ${anEsc(p.nicheDisplay)} · ${anEsc(p.locationDisplay)}
          </div>
          <div class="an-page-badges">
            ${p.verified ? '<span class="an-pill an-pill-blue">✓ Claimed</span>' : '<span class="an-pill an-pill-amber">Unclaimed</span>'}
            ${anStandingBadge(p.standingStatus)}
            ${anHealthBadge(p.healthScore)}
          </div>
        </div>
        <div class="an-page-metrics">
          <div class="an-metric-chip"><strong>${anNum(pm.views)}</strong><span>Views (${analyticsDays}d)</span></div>
          <div class="an-metric-chip"><strong>${anNum(am.views)}</strong><span>All-Time</span></div>
          <div class="an-metric-chip"><strong>${anNum(pm.callClicks)}</strong><span>Calls</span></div>
          <div class="an-metric-chip"><strong>${anNum(pm.whatsappClicks)}</strong><span>WhatsApp</span></div>
          <div class="an-metric-chip"><strong>${anNum(pm.mapClicks)}</strong><span>Maps</span></div>
          <div class="an-metric-chip"><strong>${anNum(pm.bookClicks)}</strong><span>Book</span></div>
          <div class="an-metric-chip"><strong>${anNum(pm.chatOpens)}</strong><span>AI Chat</span></div>
          <div class="an-metric-chip an-chip-accent"><strong>${anNum(pm.leads)}</strong><span>Leads</span></div>
          <div class="an-metric-chip"><strong>${anNum(p.bookingsCount)}</strong><span>Bookings</span></div>
        </div>
      </div>
    `;
  }).join('');
}

function setAnalyticsPageFilter(filter) {
  analyticsPageFilter = filter;
  document.querySelectorAll('.an-filter-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-filter') === filter);
  });
  renderFilteredPagesList();
}

function onAnalyticsSearchInput(val) {
  analyticsSearchTerm = String(val || '');
  renderFilteredPagesList();
}

function renderAdminAnalyticsView(data) {
  const container = document.getElementById('content');
  if (!container) return;

  const sh = data.systemHealth || {};
  const inv = data.inventory || {};
  const rev = data.revenue || {};
  const q = data.queues || {};
  const bf = data.bookingsFunnel || {};
  const tr = data.traffic || {};
  const pm = tr.period || {};
  const am = tr.allTime || {};
  const cvu = tr.claimedVsUnclaimed || {};
  const br = data.breakdowns || {};

  const scoreCls = sh.status === 'healthy' ? 'healthy' : sh.status === 'attention' ? 'attention' : 'critical';
  const scoreLabel = sh.status === 'healthy' ? 'System Healthy' : sh.status === 'attention' ? 'Needs Attention' : 'Action Required';
  const buildDirty = sh.buildStatus && sh.buildStatus.dirty === true;
  const lastDep = sh.buildStatus && sh.buildStatus.lastDeployedAt
    ? new Date(sh.buildStatus.lastDeployedAt).toLocaleString('en-KE', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'Unknown';

  const channels = [
    { label: 'Phone Calls', val: pm.callClicks || 0, color: '#0066cc' },
    { label: 'WhatsApp Clicks', val: pm.whatsappClicks || 0, color: '#16a34a' },
    { label: 'Google Maps Pins', val: pm.mapClicks || 0, color: '#0ea5e9' },
    { label: 'Book Now Clicks', val: pm.bookClicks || 0, color: '#ea580c' },
    { label: 'Website & Socials', val: pm.websiteClicks || 0, color: '#6366f1' },
    { label: 'AI Chat Opens', val: pm.chatOpens || 0, color: '#0f172a' },
    { label: 'AI Chat Questions', val: pm.chatMessages || 0, color: '#475569' }
  ];
  const maxChan = Math.max(1, ...channels.map((c) => c.val));

  const workers = Array.isArray(br.workerLeaderboard) ? br.workerLeaderboard : [];
  const topDirs = Array.isArray(br.topDirectories) ? br.topDirectories : [];
  const topTowns = Array.isArray(br.topTowns) ? br.topTowns : [];
  const topNiches = Array.isArray(br.topNiches) ? br.topNiches : [];

  container.innerHTML = `
    <div class="an-toolbar">
      <div>
        <h2 style="margin:0; font-size:1.25rem; color:#0f172a;">📊 System Health &amp; Analytics</h2>
        <p class="an-muted" style="margin:2px 0 0;">Updated ${anEsc(new Date(data.generatedAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }))} · East Africa Time</p>
      </div>
      <div class="an-toolbar-actions">
        <div class="an-range-group">
          <button type="button" class="an-range-btn ${analyticsDays === 7 ? 'active' : ''}" onclick="loadAnalyticsTab(7)">7d</button>
          <button type="button" class="an-range-btn ${analyticsDays === 30 ? 'active' : ''}" onclick="loadAnalyticsTab(30)">30d</button>
          <button type="button" class="an-range-btn ${analyticsDays === 90 ? 'active' : ''}" onclick="loadAnalyticsTab(90)">90d</button>
        </div>
        <button type="button" class="btn-secondary" style="padding:0.42rem 0.8rem;" onclick="loadAnalyticsTab(${analyticsDays})">↻ Refresh</button>
      </div>
    </div>

    <!-- SYSTEM HEALTH BANNER -->
    <div class="card an-health-card ${scoreCls}">
      <div class="an-health-top">
        <div class="an-score-ring ${scoreCls}">
          <strong>${Number(sh.score || 0)}</strong>
          <span>/100</span>
        </div>
        <div style="flex:1; min-width:0;">
          <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
            <h3 style="margin:0; font-size:1.08rem; color:#0f172a;">${scoreLabel}</h3>
            <span class="an-pill ${buildDirty ? 'an-pill-amber' : 'an-pill-green'}">${buildDirty ? '⚠ Unpublished Changes' : '✓ Build Synced'}</span>
            <span class="an-pill an-pill-slate">Avg Page Health: ${Number(inv.avgPageHealthScore || 0)}/100</span>
          </div>
          <p class="an-muted" style="margin:4px 0 0;">Last live deploy: ${anEsc(lastDep)} · Unread admin alerts: ${anNum(sh.unreadAlerts)}</p>
        </div>
      </div>
      <div class="an-checks-grid">
        ${(sh.checks || []).map((c) => `
          <button type="button" class="an-check-pill ${c.ok ? 'ok' : 'warn'}" onclick="navigateTo('${anEsc(c.actionTab || 'directories')}')">
            <span>${c.ok ? '✓' : '⚠'} <strong>${anEsc(c.label)}</strong></span>
            <small>${anEsc(c.detail)}</small>
          </button>
        `).join('')}
      </div>
    </div>

    <!-- TOP 4 KPI CARDS -->
    <div class="an-kpi-grid">
      <div class="card an-kpi-card">
        <div class="an-kpi-label">Total Cash Collected</div>
        <div class="an-kpi-value" style="color:#16a34a;">${anKes(rev.totalCashCollectedKES)}</div>
        <div class="an-kpi-sub">This mo: <strong>${anKes(rev.collectedThisMonthKES)}</strong> · Last mo: ${anKes(rev.collectedLastMonthKES)}</div>
      </div>
      <div class="card an-kpi-card">
        <div class="an-kpi-label">Visitor Views (${analyticsDays}d)</div>
        <div class="an-kpi-value" style="color:#0066cc;">${anNum(pm.views)}</div>
        <div class="an-kpi-sub">All-time views: <strong>${anNum(am.views)}</strong></div>
      </div>
      <div class="card an-kpi-card">
        <div class="an-kpi-label">Customer Leads (${analyticsDays}d)</div>
        <div class="an-kpi-value" style="color:#ea580c;">${anNum(pm.leads)}</div>
        <div class="an-kpi-sub">CTR: <strong>${pm.leadConversionPct || 0}%</strong> · All-time: ${anNum(am.leads)}</div>
      </div>
      <div class="card an-kpi-card">
        <div class="an-kpi-label">Business Pages</div>
        <div class="an-kpi-value">${anNum(inv.totalBusinessPages)}</div>
        <div class="an-kpi-sub"><strong>${anNum(inv.claimedCount)}</strong> Claimed (${inv.claimRatePct || 0}%) · ${anNum(inv.unclaimedCount)} Unclaimed</div>
      </div>
    </div>

    <!-- DAILY TRAFFIC & LEADS CHART -->
    <div class="card">
      <h3 style="margin:0 0 0.65rem; font-size:1rem;">📈 Daily Traffic &amp; Leads (Last ${analyticsDays} Days)</h3>
      ${renderDailySvgChart(tr.dailySeries)}
    </div>

    <!-- MONEY COLLECTED & REVENUE PIPELINE + STANDING/CLAIMED SPLIT -->
    <div class="an-two-col">
      <div class="card">
        <h3 style="margin:0 0 0.75rem; font-size:1rem;">💰 Money Collected &amp; Revenue Health</h3>
        <div class="an-stat-list">
          <div class="an-stat-row"><span>Annual Subscriptions Collected</span><strong>${anKes(rev.collectedAnnualKES)} (${anNum(rev.approvedPaymentsCount)})</strong></div>
          <div class="an-stat-row"><span>Annual Collected This Month</span><strong>${anKes(rev.collectedAnnualThisMonthKES)}</strong></div>
          <div class="an-stat-row"><span>SMS Wallet Top-Ups Collected</span><strong>${anKes(rev.collectedWalletTopUpsKES)}</strong></div>
          <div class="an-stat-row"><span>Pending M-Pesa Approvals</span><strong style="color:#d97706;">${anKes(rev.pendingPaymentsKES)} (${anNum(rev.pendingPaymentsCount)} sub, ${anNum(rev.pendingWalletTopUpsCount)} wallet)</strong></div>
          <div class="an-stat-row"><span>Upcoming Renewals (Next 30d)</span><strong style="color:#0066cc;">${anKes(rev.upcomingRenewal30dKES)} (${anNum(rev.upcomingRenewal30dCount)} pages)</strong></div>
          <div class="an-stat-row"><span>Active Annual Run-Rate</span><strong>${anKes(rev.activePayingAnnualKES)} / yr</strong></div>
          <div class="an-stat-row"><span>Full Catalog Potential (KES 2k/pg)</span><span class="an-muted">${anKes(rev.potentialAnnualKES)} / yr</span></div>
          <div class="an-stat-row"><span>Total Owner SMS Wallet Float</span><strong>${anKes(rev.totalWalletBalanceKES)} (${anNum(rev.smsSentThisMonth)} SMS/mo)</strong></div>
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 0.75rem; font-size:1rem;">🏢 Inventory, Standing &amp; Claimed Impact</h3>
        <div class="an-standing-grid">
          <div class="an-mini-box" onclick="navigateTo('directories')" style="cursor:pointer;"><strong>${anNum(inv.publishedDirectories)}</strong><span>Live Hubs (${anNum(inv.draftDirectories)} draft)</span></div>
          <div class="an-mini-box" onclick="navigateTo('claims')" style="cursor:pointer;"><strong style="color:#16a34a;">${anNum(inv.activePaidCount)}</strong><span>Active Paid</span></div>
          <div class="an-mini-box" onclick="navigateTo('claims')" style="cursor:pointer;"><strong style="color:#0066cc;">${anNum(inv.activeTrialCount)}</strong><span>Free Trial</span></div>
          <div class="an-mini-box" onclick="navigateTo('claims')" style="cursor:pointer;"><strong style="color:#d97706;">${anNum(inv.renewalDueCount)}</strong><span>Renewal Due</span></div>
          <div class="an-mini-box" onclick="navigateTo('claims')" style="cursor:pointer;"><strong style="color:#dc2626;">${anNum(inv.lockedCount)}</strong><span>Locked</span></div>
          <div class="an-mini-box"><strong>${anNum(inv.bookingsEnabledCount)}</strong><span>Bookings ON</span></div>
        </div>

        <div class="an-compare-box">
          <div class="an-compare-title">Claimed vs. Unclaimed Performance (${analyticsDays}d)</div>
          <div class="an-stat-row"><span>✓ Claimed (${anNum(cvu.claimedPages)} pages)</span><strong>${anNum(cvu.claimedViewsPeriod)} views · ${anNum(cvu.claimedLeadsPeriod)} leads</strong></div>
          <div class="an-stat-row"><span>○ Unclaimed (${anNum(cvu.unclaimedPages)} pages)</span><strong>${anNum(cvu.unclaimedViewsPeriod)} views · ${anNum(cvu.unclaimedLeadsPeriod)} leads</strong></div>
          <div class="an-stat-row"><span>🚀 Directory Hub Opportunities (3+ standalone)</span><strong style="color:#0066cc;">${anNum(q.directoryOpportunitiesCount)}</strong></div>
          <div class="an-stat-row"><span>⚠ Published 0-View Pages</span><strong style="color:${inv.zeroViewPagesCount > 0 ? '#d97706' : '#16a34a'};">${anNum(inv.zeroViewPagesCount)}</strong></div>
        </div>
      </div>
    </div>

    <!-- LEAD CHANNELS & BOOKINGS FUNNEL -->
    <div class="an-two-col">
      <div class="card">
        <h3 style="margin:0 0 0.75rem; font-size:1rem;">🎯 Visitor Actions Breakdown (${analyticsDays}d)</h3>
        <div class="an-bars">
          ${channels.map((ch) => {
            const pct = Math.round((ch.val / maxChan) * 100);
            return `
              <div class="an-bar-row">
                <div class="an-bar-head"><span>${anEsc(ch.label)}</span><strong>${anNum(ch.val)}</strong></div>
                <div class="an-bar-track"><div class="an-bar-fill" style="width:${pct}%; background:${ch.color};"></div></div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 0.75rem; font-size:1rem;">📅 Online Bookings Funnel (All-Time)</h3>
        <div class="an-standing-grid">
          <div class="an-mini-box" onclick="navigateTo('bookings')" style="cursor:pointer;"><strong>${anNum(bf.total)}</strong><span>Total Requests</span></div>
          <div class="an-mini-box" onclick="navigateTo('bookings')" style="cursor:pointer;"><strong style="color:#d97706;">${anNum(bf.pending)}</strong><span>Pending</span></div>
          <div class="an-mini-box"><strong style="color:#0066cc;">${anNum(bf.confirmed)}</strong><span>Confirmed</span></div>
          <div class="an-mini-box"><strong style="color:#16a34a;">${anNum(bf.completed)}</strong><span>Completed</span></div>
          <div class="an-mini-box"><strong style="color:#64748b;">${anNum((bf.declined || 0) + (bf.cancelled || 0) + (bf.expired || 0))}</strong><span>Declined / Exp</span></div>
          <div class="an-mini-box"><strong style="color:#16a34a;">${bf.conversionRatePct || 0}%</strong><span>Confirm Rate</span></div>
        </div>
        <div class="an-compare-box">
          <div class="an-stat-row"><span>Total Requested Order Value</span><strong>${anKes(bf.totalEstimatedKES)}</strong></div>
          <div class="an-stat-row"><span>Confirmed + Completed Value</span><strong style="color:#16a34a;">${anKes(bf.confirmedOrCompletedKES)}</strong></div>
        </div>
      </div>
    </div>

    <!-- PAGE PERFORMANCE (TOP 25 + CLAIMED/UNCLAIMED + 0-VIEW WATCHLIST) -->
    <div class="card">
      <div class="an-pages-header">
        <div>
          <h3 style="margin:0; font-size:1.05rem;">🏆 Page Performance &amp; Health</h3>
          <p class="an-muted" style="margin:2px 0 0;">Shows Claimed, Unclaimed, Standing, Health Score &amp; Lead Conversions</p>
        </div>
        <input
          type="search"
          class="an-search-input"
          placeholder="Search page, town, or niche..."
          value="${anEsc(analyticsSearchTerm)}"
          oninput="onAnalyticsSearchInput(this.value)"
        />
      </div>

      <div class="an-filter-row">
        <button type="button" class="an-filter-btn ${analyticsPageFilter === 'all' ? 'active' : ''}" data-filter="all" onclick="setAnalyticsPageFilter('all')">Top Performing (${(br.topBusinesses || []).length})</button>
        <button type="button" class="an-filter-btn ${analyticsPageFilter === 'claimed' ? 'active' : ''}" data-filter="claimed" onclick="setAnalyticsPageFilter('claimed')">Claimed Only</button>
        <button type="button" class="an-filter-btn ${analyticsPageFilter === 'unclaimed' ? 'active' : ''}" data-filter="unclaimed" onclick="setAnalyticsPageFilter('unclaimed')">Unclaimed Only</button>
        <button type="button" class="an-filter-btn ${analyticsPageFilter === 'zero' ? 'active' : ''}" data-filter="zero" onclick="setAnalyticsPageFilter('zero')">0-View Watchlist (${anNum(inv.zeroViewPagesCount)})</button>
      </div>

      <div id="anPagesListContainer"></div>
    </div>

    <!-- EMPLOYEE LEADERBOARD -->
    <div class="card">
      <h3 style="margin:0 0 0.75rem; font-size:1.05rem;">👷 Employee Performance Leaderboard</h3>
      ${workers.length === 0 ? '<p class="an-muted">No employees provisioned yet.</p>' : `
        <div class="an-worker-list">
          ${workers.map((w) => `
            <div class="an-worker-row">
              <div>
                <div style="font-weight:700; color:#0f172a;">
                  ${anEsc(w.name)}
                  ${w.active ? '<span class="an-pill an-pill-green">Active</span>' : '<span class="an-pill an-pill-red">Inactive</span>'}
                </div>
                <div class="an-muted">${anEsc(w.email || w.uid)}</div>
              </div>
              <div class="an-page-metrics">
                <div class="an-metric-chip"><strong>${anNum(w.pagesCreated)}</strong><span>Created</span></div>
                <div class="an-metric-chip"><strong>${anNum(w.claimedCount)} (${w.claimRatePct}%)</strong><span>Claimed</span></div>
                <div class="an-metric-chip"><strong>${anNum(w.paidCount)} (${w.paidRatePct}%)</strong><span>Paid</span></div>
                <div class="an-metric-chip"><strong>${anNum(w.views)}</strong><span>Views (${analyticsDays}d)</span></div>
                <div class="an-metric-chip an-chip-accent"><strong>${anNum(w.leads)}</strong><span>Leads (${analyticsDays}d)</span></div>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </div>

    <!-- TOP DIRECTORIES, TOWNS & NICHES -->
    <div class="an-three-col">
      <div class="card">
        <h3 style="margin:0 0 0.65rem; font-size:0.98rem;">📁 Top Directory Hubs</h3>
        ${topDirs.length === 0 ? '<p class="an-muted">No directories yet.</p>' : `
          <div class="an-stat-list">
            ${topDirs.map((d) => `
              <div class="an-stat-row">
                <a href="${anEsc(anSafeUrl(d.url))}" target="_blank" rel="noopener noreferrer" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${anEsc(d.name)}</a>
                <strong>${anNum(d.period?.views || 0)} views</strong>
              </div>
            `).join('')}
          </div>
        `}
      </div>

      <div class="card">
        <h3 style="margin:0 0 0.65rem; font-size:0.98rem;">📍 Top Towns</h3>
        ${topTowns.length === 0 ? '<p class="an-muted">No towns yet.</p>' : `
          <div class="an-stat-list">
            ${topTowns.map((t) => `
              <div class="an-stat-row">
                <span>${anEsc(t.label)} <small class="an-muted">(${anNum(t.listings)} pgs)</small></span>
                <strong>${anNum(t.views)} views · ${anNum(t.leads)} leads</strong>
              </div>
            `).join('')}
          </div>
        `}
      </div>

      <div class="card">
        <h3 style="margin:0 0 0.65rem; font-size:0.98rem;">🏷️ Top Niches</h3>
        ${topNiches.length === 0 ? '<p class="an-muted">No niches yet.</p>' : `
          <div class="an-stat-list">
            ${topNiches.map((n) => `
              <div class="an-stat-row">
                <span>${anEsc(n.label)} <small class="an-muted">(${anNum(n.listings)} pgs)</small></span>
                <strong>${anNum(n.views)} views · ${anNum(n.leads)} leads</strong>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>
  `;

  renderFilteredPagesList();
}

async function loadAnalyticsTab(days = analyticsDays) {
  analyticsDays = Number(days) || 30;
  const container = document.getElementById('content');
  if (container) {
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:2.5rem 1rem;">
        <div class="spinner" style="margin:0 auto 0.85rem;"></div>
        <p style="font-weight:600; color:#0f172a; margin:0;">Loading System Health &amp; Analytics (${analyticsDays}d)...</p>
      </div>
    `;
  }

  try {
    const fn = firebase.functions().httpsCallable('adminGetAnalytics');
    const res = await fn({ days: analyticsDays });
    const data = res && res.data ? res.data : null;
    if (!data || !data.success) {
      throw new Error('Empty analytics response');
    }
    analyticsDataCache = data;
    renderAdminAnalyticsView(data);
  } catch (err) {
    console.error('loadAnalyticsTab error:', err);
    if (container) {
      container.innerHTML = `
        <div class="card">
          <div class="error-message">Failed to load analytics: ${anEsc(err && err.message ? err.message : err)}</div>
          <button type="button" class="btn-secondary" onclick="loadAnalyticsTab(${analyticsDays})">Retry</button>
        </div>
      `;
    }
  }
}

window.loadAnalyticsTab = loadAnalyticsTab;
window.setAnalyticsPageFilter = setAnalyticsPageFilter;
window.onAnalyticsSearchInput = onAnalyticsSearchInput;
window.showAnalyticsChartTip = showAnalyticsChartTip;