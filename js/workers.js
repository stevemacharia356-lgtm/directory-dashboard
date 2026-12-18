// Admin Dashboard — Workers Tab (Provisioning, Instant Revocation, Pages & Worker Niches)

let workersCache = [];
let workerNichesCache = [];
let workersFilterStatus = 'all';
let workersSearchTerm = '';

function getWorkersDb() {
  return typeof db !== 'undefined' ? db : firebase.firestore();
}

function getWorkersFunctions() {
  return typeof functions !== 'undefined' ? functions : firebase.functions();
}

function escWorkerHtml(str) {
  if (typeof escapeHtml === 'function') return escapeHtml(str);
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatWorkerDate(iso) {
  if (!iso) return 'Never';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('en-KE', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (e) {
    return String(iso);
  }
}

function sendWorkerWhatsApp(phone, message) {
  if (!phone) {
    alert('No phone number saved for this worker.');
    return;
  }
  if (typeof openCustomWhatsApp === 'function') {
    openCustomWhatsApp(phone, message);
    return;
  }
  const digits = String(phone).replace(/[^0-9]/g, '');
  const waNum = digits.startsWith('0') ? '254' + digits.slice(1) : digits;
  window.open('https://wa.me/' + waNum + '?text=' + encodeURIComponent(message), '_blank', 'noopener');
}

function injectWorkersStylesOnce() {
  if (document.getElementById('workersTabStyles')) return;
  const style = document.createElement('style');
  style.id = 'workersTabStyles';
  style.textContent = `
    .wk-wrap { max-width: 1180px; margin: 0 auto; }
    .wk-header-row {
      display: flex; flex-wrap: wrap; justify-content: space-between;
      align-items: center; gap: 12px; margin-bottom: 18px;
    }
    .wk-stats-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px; margin-bottom: 18px;
    }
    .wk-stat-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px;
      padding: 14px 16px; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .wk-stat-label { font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase; }
    .wk-stat-val { font-size: 24px; font-weight: 800; color: #0f172a; margin-top: 4px; }
    .wk-panel {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;
      padding: 16px; margin-bottom: 18px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
    }
    .wk-toolbar {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 14px;
    }
    .wk-input {
      padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px;
      font-size: 14px; background: #ffffff; color: #0f172a;
    }
    .wk-btn {
      padding: 8px 13px; border-radius: 8px; border: 1px solid #cbd5e1;
      background: #ffffff; color: #0f172a; font-size: 13px; font-weight: 600; cursor: pointer;
      text-decoration: none; display: inline-flex; align-items: center; gap: 5px;
    }
    .wk-btn:hover { background: #f8fafc; }
    .wk-btn-primary { background: #0f172a; color: #ffffff; border-color: #0f172a; }
    .wk-btn-primary:hover { background: #1e293b; }
    .wk-btn-blue { background: #0066cc; color: #ffffff; border-color: #0066cc; }
    .wk-btn-green { background: #16a34a; color: #ffffff; border-color: #16a34a; }
    .wk-btn-danger { background: #dc2626; color: #ffffff; border-color: #dc2626; }
    .wk-card {
      border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px;
      margin-bottom: 10px; background: #ffffff;
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    }
    .wk-card.inactive { background: #fef2f2; border-color: #fecaca; }
    .wk-badge {
      display: inline-block; font-size: 11px; font-weight: 700; padding: 3px 9px;
      border-radius: 999px;
    }
    .wk-badge-active { background: #dcfce7; color: #166534; }
    .wk-badge-inactive { background: #fee2e2; color: #991b1b; }
    .wk-badge-info { background: #dbeafe; color: #1e40af; }
    .wk-badge-warn { background: #fef3c7; color: #92400e; }
    .wk-actions { display: flex; flex-wrap: wrap; gap: 6px; }
    .wk-modal-backdrop {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
      z-index: 9980; display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .wk-modal {
      background: #ffffff; border-radius: 12px; width: min(640px, 100%);
      max-height: 88vh; overflow-y: auto; padding: 20px;
      box-shadow: 0 20px 45px rgba(15, 23, 42, 0.25);
    }
    .wk-creds-box {
      background: #f0fdf4; border: 2px solid #86efac; border-radius: 10px;
      padding: 14px; margin-top: 12px;
    }
    .wk-creds-box code {
      background: #ffffff; padding: 2px 6px; border-radius: 4px;
      border: 1px solid #cbd5e1; font-size: 13px;
    }
  `;
  document.head.appendChild(style);
}

async function loadWorkersTab() {
  injectWorkersStylesOnce();
  const content = document.getElementById('content');
  if (!content) return;

  content.innerHTML = `
    <div class="wk-wrap">
      <div class="wk-header-row">
        <div>
          <h2 style="margin:0;">👷 Marketing Workers</h2>
          <p style="margin:4px 0 0;color:#64748b;font-size:13px;">Provision worker accounts for <strong>workers.kedirectory.co.ke</strong>, track pages created/claimed, and revoke access instantly.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="wk-btn" onclick="loadWorkersTab()">↻ Refresh</button>
          <button type="button" class="wk-btn wk-btn-primary" onclick="openCreateWorkerModal()">+ Add Worker</button>
        </div>
      </div>
      <div id="workersTabBody" class="wk-panel">
        <p style="color:#64748b;margin:0;">Loading workers and worker-created niches...</p>
      </div>
    </div>
  `;

  try {
    const fn = getWorkersFunctions().httpsCallable('adminListWorkers');
    const res = await fn({});
    const data = (res && res.data) || {};
    workersCache = Array.isArray(data.workers) ? data.workers : [];
    workerNichesCache = Array.isArray(data.workerNiches) ? data.workerNiches : [];
    renderWorkersTabBody();
  } catch (err) {
    const body = document.getElementById('workersTabBody');
    if (body) {
      body.innerHTML = `<p style="color:#dc2626;margin:0;">Failed to load workers: ${escWorkerHtml(err && err.message ? err.message : err)}</p>`;
    }
  }
}

function renderWorkersTabBody() {
  const body = document.getElementById('workersTabBody');
  if (!body) return;

  const totalWorkers = workersCache.length;
  const activeWorkers = workersCache.filter(w => w.active === true).length;
  const totalPages = workersCache.reduce((s, w) => s + (Number(w.pagesCreated) || 0), 0);
  const totalClaimed = workersCache.reduce((s, w) => s + (Number(w.pagesClaimed) || 0), 0);

  const q = workersSearchTerm.trim().toLowerCase();
  const filteredWorkers = workersCache.filter((w) => {
    if (workersFilterStatus === 'active' && w.active !== true) return false;
    if (workersFilterStatus === 'inactive' && w.active === true) return false;
    if (!q) return true;
    return (
      String(w.name || '').toLowerCase().includes(q) ||
      String(w.email || '').toLowerCase().includes(q) ||
      String(w.phone || '').toLowerCase().includes(q)
    );
  });

  const workerNameByUid = new Map();
  workersCache.forEach((w) => workerNameByUid.set(w.uid || w.id, w.name || w.email || w.uid));

  const workersHtml = filteredWorkers.length === 0
    ? '<p style="color:#64748b;margin:8px 0 0;">No workers match this filter yet. Click <strong>+ Add Worker</strong> to create one.</p>'
    : filteredWorkers.map((w) => {
        const idx = workersCache.indexOf(w);
        const isActive = w.active === true;
        return `
          <div class="wk-card ${isActive ? '' : 'inactive'}">
            <div style="min-width:240px;flex:1;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong style="font-size:15px;color:#0f172a;">${escWorkerHtml(w.name || 'Unnamed Worker')}</strong>
                <span class="wk-badge ${isActive ? 'wk-badge-active' : 'wk-badge-inactive'}">${isActive ? 'Active' : 'Deactivated'}</span>
                <span class="wk-badge wk-badge-info">${Number(w.pagesCreated) || 0} pages</span>
                <span class="wk-badge wk-badge-warn">${Number(w.pagesClaimed) || 0} claimed</span>
              </div>
              <div style="font-size:13px;color:#475569;margin-top:4px;">
                📧 ${escWorkerHtml(w.email || '')}
                ${w.phone ? ` &nbsp;•&nbsp; 📞 ${escWorkerHtml(w.phone)}` : ''}
              </div>
              <div style="font-size:12px;color:#64748b;margin-top:3px;">
                Added: ${escWorkerHtml(formatWorkerDate(w.createdAt))} &nbsp;•&nbsp; Last seen: ${escWorkerHtml(formatWorkerDate(w.lastSeenAt))}
              </div>
            </div>
            <div class="wk-actions">
              <button type="button" class="wk-btn wk-btn-blue" onclick="openWorkerPagesModal(${idx})">📄 View Pages</button>
              ${w.phone ? `<button type="button" class="wk-btn wk-btn-green" onclick="whatsAppWorker(${idx})">💬 WhatsApp</button>` : ''}
              <button type="button" class="wk-btn" onclick="resetWorkerTempPassword(${idx})">🔑 Reset Password</button>
              <button type="button" class="wk-btn ${isActive ? 'wk-btn-danger' : 'wk-btn-green'}" onclick="toggleWorkerActiveStatus(${idx})">
                ${isActive ? '⛔ Deactivate' : '✅ Activate'}
              </button>
            </div>
          </div>
        `;
      }).join('');

  const nichesHtml = workerNichesCache.length === 0
    ? '<p style="color:#64748b;margin:0;font-size:13px;">No niches have been auto-created by workers yet.</p>'
    : workerNichesCache.map((n) => {
        const creator = workerNameByUid.get(n.createdByWorkerUid) || n.createdByWorkerUid || 'Worker';
        const warnings = Array.isArray(n.warnings) ? n.warnings : [];
        return `
          <div style="border-bottom:1px solid #e2e8f0;padding:10px 0;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;">
            <div>
              <strong style="color:#0f172a;">${escWorkerHtml(n.nicheName || n.nicheSlug)}</strong>
              <span style="font-size:12px;color:#64748b;">(${escWorkerHtml(n.nicheSlug)})</span>
              ${warnings.length > 0 ? `<span class="wk-badge wk-badge-warn" style="margin-left:6px;">${warnings.length} validator note(s)</span>` : ''}
              <div style="font-size:12px;color:#475569;margin-top:2px;">
                Created by: <strong>${escWorkerHtml(creator)}</strong> &nbsp;•&nbsp; ${escWorkerHtml(formatWorkerDate(n.createdAt))}
              </div>
              ${warnings.length > 0 ? `<div style="font-size:11px;color:#92400e;margin-top:3px;">${escWorkerHtml(warnings.join('; '))}</div>` : ''}
            </div>
          </div>
        `;
      }).join('');

  body.innerHTML = `
    <div class="wk-stats-grid">
      <div class="wk-stat-card">
        <div class="wk-stat-label">Total Workers</div>
        <div class="wk-stat-val">${totalWorkers}</div>
      </div>
      <div class="wk-stat-card">
        <div class="wk-stat-label">Active Workers</div>
        <div class="wk-stat-val" style="color:#16a34a;">${activeWorkers}</div>
      </div>
      <div class="wk-stat-card">
        <div class="wk-stat-label">Pages Created</div>
        <div class="wk-stat-val" style="color:#0066cc;">${totalPages}</div>
      </div>
      <div class="wk-stat-card">
        <div class="wk-stat-label">Pages Claimed</div>
        <div class="wk-stat-val" style="color:#ea580c;">${totalClaimed}</div>
      </div>
      <div class="wk-stat-card">
        <div class="wk-stat-label">Worker Niches</div>
        <div class="wk-stat-val">${workerNichesCache.length}</div>
      </div>
    </div>

    <div class="wk-toolbar">
      <input type="text" class="wk-input" style="flex:1;min-width:210px;" placeholder="Search workers by name, email, or phone..." value="${escWorkerHtml(workersSearchTerm)}" oninput="workersSearchTerm=this.value;renderWorkersTabBody();">
      <button type="button" class="wk-btn ${workersFilterStatus === 'all' ? 'wk-btn-primary' : ''}" onclick="workersFilterStatus='all';renderWorkersTabBody();">All (${totalWorkers})</button>
      <button type="button" class="wk-btn ${workersFilterStatus === 'active' ? 'wk-btn-primary' : ''}" onclick="workersFilterStatus='active';renderWorkersTabBody();">Active (${activeWorkers})</button>
      <button type="button" class="wk-btn ${workersFilterStatus === 'inactive' ? 'wk-btn-primary' : ''}" onclick="workersFilterStatus='inactive';renderWorkersTabBody();">Deactivated (${totalWorkers - activeWorkers})</button>
    </div>

    <div style="margin-bottom:22px;">
      ${workersHtml}
    </div>

    <div style="border-top:2px solid #e2e8f0;padding-top:16px;">
      <h3 style="margin:0 0 8px;font-size:16px;">✨ Worker-Created Niches (${workerNichesCache.length})</h3>
      <p style="margin:0 0 10px;font-size:12px;color:#64748b;">Auto-generated &amp; validated in <code>nicheFields</code> when a worker entered a custom category.</p>
      ${nichesHtml}
    </div>
  `;
}

function closeWorkersModal() {
  const el = document.getElementById('workersModalBackdrop');
  if (el) el.remove();
}

function openCreateWorkerModal() {
  closeWorkersModal();
  const backdrop = document.createElement('div');
  backdrop.id = 'workersModalBackdrop';
  backdrop.className = 'wk-modal-backdrop';
  backdrop.innerHTML = `
    <div class="wk-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h3 style="margin:0;">➕ Add Marketing Worker</h3>
        <button type="button" class="wk-btn" onclick="closeWorkersModal()">✕ Close</button>
      </div>
      <p style="font-size:13px;color:#475569;margin:0 0 14px;">
        Creates or upgrades a Firebase Auth account with the <code>worker: true</code> claim and generates a one-time temporary password you can WhatsApp in 1 tap.
      </p>
      <form id="createWorkerForm" onsubmit="submitCreateWorkerForm(event)">
        <div style="margin-bottom:10px;">
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;">Full Name *</label>
          <input type="text" id="wkNewName" class="wk-input" style="width:100%;box-sizing:border-box;" required placeholder="e.g. Grace Wanjiku">
        </div>
        <div style="margin-bottom:10px;">
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;">Email Address *</label>
          <input type="email" id="wkNewEmail" class="wk-input" style="width:100%;box-sizing:border-box;" required placeholder="e.g. grace@gmail.com">
        </div>
        <div style="margin-bottom:10px;">
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;">Phone / WhatsApp Number</label>
          <input type="text" id="wkNewPhone" class="wk-input" style="width:100%;box-sizing:border-box;" placeholder="e.g. 0712 345 678">
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#475569;margin-bottom:14px;cursor:pointer;">
          <input type="checkbox" id="wkResetIfExists">
          If this email already has an account, reset to a new temporary password
        </label>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="wk-btn" onclick="closeWorkersModal()">Cancel</button>
          <button type="submit" id="wkCreateSubmitBtn" class="wk-btn wk-btn-primary">Create Worker Account</button>
        </div>
      </form>
      <div id="wkCreateResultBox"></div>
    </div>
  `;
  document.body.appendChild(backdrop);
}

async function submitCreateWorkerForm(e) {
  e.preventDefault();
  const btn = document.getElementById('wkCreateSubmitBtn');
  const resultBox = document.getElementById('wkCreateResultBox');
  const name = document.getElementById('wkNewName').value.trim();
  const email = document.getElementById('wkNewEmail').value.trim();
  const phone = document.getElementById('wkNewPhone').value.trim();
  const resetTempPassword = document.getElementById('wkResetIfExists').checked;

  btn.disabled = true;
  btn.textContent = 'Creating...';
  resultBox.innerHTML = '';

  try {
    const fn = getWorkersFunctions().httpsCallable('adminCreateWorker');
    const res = await fn({ name, email, phone, resetTempPassword });
    const data = (res && res.data) || {};
    showWorkerCredentialsResult(resultBox, data, phone);
    // Reload list behind modal
    const listFn = getWorkersFunctions().httpsCallable('adminListWorkers');
    const listRes = await listFn({});
    if (listRes && listRes.data) {
      workersCache = listRes.data.workers || [];
      workerNichesCache = listRes.data.workerNiches || [];
      renderWorkersTabBody();
    }
  } catch (err) {
    resultBox.innerHTML = `<p style="color:#dc2626;font-size:13px;margin-top:12px;">Error: ${escWorkerHtml(err && err.message ? err.message : err)}</p>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Worker Account';
  }
}

function showWorkerCredentialsResult(container, data, fallbackPhone) {
  const w = data.worker || {};
  const loginUrl = data.loginUrl || 'https://workers.kedirectory.co.ke';
  const phone = w.phone || fallbackPhone || '';
  const pwd = data.tempPassword || '';

  const inviteMsg = pwd
    ? `Habari ${w.name || ''}! Your Kedirectory Worker account is ready.\n\nLogin: ${loginUrl}\nEmail: ${w.email}\nTemporary Password: ${pwd}\n\nPlease sign in and change your password.`
    : `Habari ${w.name || ''}! Worker access is now active on your Kedirectory account (${w.email}).\n\nLogin here: ${loginUrl}`;

  const copyPayload = pwd
    ? `Kedirectory Worker Login\nURL: ${loginUrl}\nEmail: ${w.email}\nTemp Password: ${pwd}`
    : `Kedirectory Worker Login\nURL: ${loginUrl}\nEmail: ${w.email}`;

  container.innerHTML = `
    <div class="wk-creds-box">
      <div style="font-weight:700;color:#166534;margin-bottom:6px;">
        ✅ Worker Account Ready!
      </div>
      <div style="font-size:13px;line-height:1.7;color:#0f172a;">
        <div><strong>Login URL:</strong> <code>${escWorkerHtml(loginUrl)}</code></div>
        <div><strong>Email:</strong> <code>${escWorkerHtml(w.email || '')}</code></div>
        ${pwd
          ? `<div><strong>Temporary Password (shown once):</strong> <code>${escWorkerHtml(pwd)}</code></div>`
          : `<div style="color:#475569;">Existing account upgraded — uses their current password.</div>`}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
        <button type="button" id="wkCopyCredsBtn" class="wk-btn">📋 Copy Credentials</button>
        ${phone ? `<button type="button" id="wkSendCredsWaBtn" class="wk-btn wk-btn-green">💬 Send via WhatsApp</button>` : ''}
      </div>
    </div>
  `;

  const copyBtn = document.getElementById('wkCopyCredsBtn');
  if (copyBtn) {
    copyBtn.onclick = () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(copyPayload).then(() => {
          copyBtn.textContent = '✓ Copied!';
          setTimeout(() => { copyBtn.textContent = '📋 Copy Credentials'; }, 2000);
        });
      } else {
        alert(copyPayload);
      }
    };
  }
  const waBtn = document.getElementById('wkSendCredsWaBtn');
  if (waBtn) {
    waBtn.onclick = () => sendWorkerWhatsApp(phone, inviteMsg);
  }
}

function whatsAppWorker(idx) {
  const w = workersCache[idx];
  if (!w) return;
  const msg = `Habari ${w.name || ''}, checking in from Kedirectory Admin! How is your outreach going on workers.kedirectory.co.ke?`;
  sendWorkerWhatsApp(w.phone, msg);
}

async function resetWorkerTempPassword(idx) {
  const w = workersCache[idx];
  if (!w) return;
  if (!confirm(`Generate a new temporary password for ${w.name || w.email}?`)) return;

  try {
    const fn = getWorkersFunctions().httpsCallable('adminCreateWorker');
    const res = await fn({
      name: w.name || 'Worker',
      email: w.email,
      phone: w.phone || '',
      resetTempPassword: true
    });
    const data = (res && res.data) || {};
    closeWorkersModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'workersModalBackdrop';
    backdrop.className = 'wk-modal-backdrop';
    backdrop.innerHTML = `
      <div class="wk-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;">🔑 New Temporary Password</h3>
          <button type="button" class="wk-btn" onclick="closeWorkersModal()">✕ Close</button>
        </div>
        <div id="wkResetCredsHolder"></div>
      </div>
    `;
    document.body.appendChild(backdrop);
    showWorkerCredentialsResult(document.getElementById('wkResetCredsHolder'), data, w.phone);
  } catch (err) {
    alert('Failed to reset password: ' + (err && err.message ? err.message : err));
  }
}

async function toggleWorkerActiveStatus(idx) {
  const w = workersCache[idx];
  if (!w) return;
  const nextActive = w.active !== true;
  const actionLabel = nextActive ? 'ACTIVATE' : 'DEACTIVATE';
  const warnText = nextActive
    ? `Re-activate ${w.name || w.email}? They will be able to sign into workers.kedirectory.co.ke.`
    : `DEACTIVATE ${w.name || w.email}? Their worker claim will be removed and active sessions will be revoked immediately.`;
  if (!confirm(warnText)) return;

  try {
    const fn = getWorkersFunctions().httpsCallable('adminSetWorkerActive');
    await fn({ uid: w.uid || w.id, active: nextActive });
    w.active = nextActive;
    renderWorkersTabBody();
  } catch (err) {
    alert(`Failed to ${actionLabel.toLowerCase()} worker: ` + (err && err.message ? err.message : err));
  }
}

async function openWorkerPagesModal(idx) {
  const w = workersCache[idx];
  if (!w) return;
  const uid = w.uid || w.id;

  closeWorkersModal();
  const backdrop = document.createElement('div');
  backdrop.id = 'workersModalBackdrop';
  backdrop.className = 'wk-modal-backdrop';
  backdrop.innerHTML = `
    <div class="wk-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <div>
          <h3 style="margin:0;">📄 Pages by ${escWorkerHtml(w.name || w.email)}</h3>
          <div style="font-size:12px;color:#64748b;">${escWorkerHtml(w.email || '')}</div>
        </div>
        <button type="button" class="wk-btn" onclick="closeWorkersModal()">✕ Close</button>
      </div>
      <div id="workerPagesModalBody">
        <p style="color:#64748b;font-size:13px;">Loading pages...</p>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  try {
    const fs = getWorkersDb();
    const [dirsSnap, bizSnap] = await Promise.all([
      fs.collection('directories').where('workerUids', 'array-contains', uid).get(),
      fs.collection('businesses').where('createdByWorkerUid', '==', uid).get()
    ]);

    const pages = [];

    dirsSnap.forEach((doc) => {
      const d = doc.data();
      const dirSlug = d.directory || doc.id;
      const listings = Array.isArray(d.listings) ? d.listings : [];
      listings.forEach((l) => {
        if (l && l.createdByWorkerUid === uid) {
          pages.push({
            kind: 'Directory Listing',
            name: l.name || l.slug || 'Listing',
            place: `${d.nicheDisplay || d.nicheSlug || ''} • ${d.locationDisplay || d.location || ''}`,
            claimed: l.verified === true && Boolean(l.ownerUid),
            phone: l.phoneDisplay || l.phone || '',
            url: `https://kedirectory.co.ke/${dirSlug}/${l.slug || l.id}/`,
            createdAt: l.createdAt || d.createdAt || ''
          });
        }
      });
    });

    bizSnap.forEach((doc) => {
      const b = doc.data();
      const rel = (b.routeType === 'niche_location' && b.routeDirectory)
        ? `/${b.routeDirectory}/${b.slug || doc.id}/`
        : `/business/${b.slug || doc.id}/`;
      pages.push({
        kind: b.routeType === 'niche_location' ? 'Standalone (Niche+Town)' : 'Standalone Business',
        name: b.name || b.slug || doc.id,
        place: `${b.nicheDisplay || b.category || ''} • ${b.locationDisplay || b.location || ''}`,
        claimed: b.verified === true && Boolean(b.ownerUid),
        phone: b.phoneDisplay || b.phone || '',
        url: `https://kedirectory.co.ke${rel}`,
        createdAt: b.createdAt || ''
      });
    });

    pages.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    const container = document.getElementById('workerPagesModalBody');
    if (!container) return;
    if (pages.length === 0) {
      container.innerHTML = '<p style="color:#64748b;font-size:13px;">This worker has not created any pages yet.</p>';
      return;
    }

    container.innerHTML = pages.map((p, pIdx) => `
      <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin-bottom:8px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <div style="font-weight:700;color:#0f172a;">${escWorkerHtml(p.name)}</div>
          <div style="font-size:12px;color:#475569;">${escWorkerHtml(p.kind)} &nbsp;•&nbsp; ${escWorkerHtml(p.place)}</div>
          <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <span class="wk-badge ${p.claimed ? 'wk-badge-active' : 'wk-badge-warn'}">${p.claimed ? 'Claimed' : 'Unclaimed'}</span>
            <span style="font-size:11px;color:#64748b;">${escWorkerHtml(formatWorkerDate(p.createdAt))}</span>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <a class="wk-btn" href="${escWorkerHtml(p.url)}" target="_blank" rel="noopener noreferrer">View ↗</a>
          ${p.phone ? `<button type="button" class="wk-btn wk-btn-green" data-wp-phone="${escWorkerHtml(p.phone)}" data-wp-name="${escWorkerHtml(p.name)}" onclick="sendWorkerWhatsApp(this.dataset.wpPhone, 'Habari! Checking in from Kedirectory about ' + this.dataset.wpName + '.')">💬 WhatsApp</button>` : ''}
        </div>
      </div>
    `).join('');
  } catch (err) {
    const container = document.getElementById('workerPagesModalBody');
    if (container) {
      container.innerHTML = `<p style="color:#dc2626;font-size:13px;">Failed to load pages: ${escWorkerHtml(err && err.message ? err.message : err)}</p>`;
    }
  }
}

window.loadWorkersTab = loadWorkersTab;
window.openCreateWorkerModal = openCreateWorkerModal;
window.closeWorkersModal = closeWorkersModal;
window.submitCreateWorkerForm = submitCreateWorkerForm;
window.whatsAppWorker = whatsAppWorker;
window.resetWorkerTempPassword = resetWorkerTempPassword;
window.toggleWorkerActiveStatus = toggleWorkerActiveStatus;
window.openWorkerPagesModal = openWorkerPagesModal;