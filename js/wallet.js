// js/wallet.js

function escapeWalletHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setWalletHtml(elementId, html) {
  const el = document.getElementById(elementId);
  if (!el) return false;
  el.innerHTML = html;
  return true;
}

let cachedClaimedOwners = [];
let cachedOwnersByUid = {};

async function fetchClaimedOwnersLookup() {
  const map = {};
  try {
    const [dirsSnap, bizSnap, claimsSnap] = await Promise.all([
      db.collection('directories').get(),
      db.collection('businesses').get(),
      db.collection('claims').where('status', '==', 'approved').get()
    ]);

    claimsSnap.forEach(doc => {
      const c = doc.data();
      if (c.ownerUid) {
        if (!map[c.ownerUid]) map[c.ownerUid] = { ownerUid: c.ownerUid, email: c.ownerEmail || '', phone: '', businesses: [] };
        if (c.ownerEmail && !map[c.ownerUid].email) map[c.ownerUid].email = c.ownerEmail;
      }
    });

    dirsSnap.forEach(doc => {
      const listings = doc.data().listings || [];
      listings.forEach(l => {
        if (l.ownerUid) {
          if (!map[l.ownerUid]) map[l.ownerUid] = { ownerUid: l.ownerUid, email: '', phone: '', businesses: [] };
          if (l.name) map[l.ownerUid].businesses.push(l.name);
          if (!map[l.ownerUid].phone) {
            map[l.ownerUid].phone = l.whatsapp || l.phoneDisplay || l.phone || '';
          }
        }
      });
    });

    bizSnap.forEach(doc => {
      const b = doc.data();
      if (b.ownerUid) {
        if (!map[b.ownerUid]) map[b.ownerUid] = { ownerUid: b.ownerUid, email: b.ownerEmail || '', phone: '', businesses: [] };
        if (b.ownerEmail && !map[b.ownerUid].email) map[b.ownerUid].email = b.ownerEmail;
        if (b.name) map[b.ownerUid].businesses.push(b.name);
        if (!map[b.ownerUid].phone) {
          map[b.ownerUid].phone = b.whatsapp || b.phoneDisplay || b.phone || '';
        }
      }
    });
  } catch (e) {
    console.warn('Could not build claimed owners lookup:', e);
  }
  cachedOwnersByUid = map;
  cachedClaimedOwners = Object.values(map);
  return map;
}

function whatsappWalletOwner(btn) {
  if (!btn) return;
  const ownerUid = btn.dataset.uid || '';
  const ownerLabel = btn.dataset.label || 'Business Owner';
  const kind = btn.dataset.kind || 'wallet';
  const amount = btn.dataset.amount || '0';
  const mpesaRef = btn.dataset.mpesa || '';
  const balance = btn.dataset.balance || '0';

  const info = cachedOwnersByUid[ownerUid] || {};
  let phone = btn.dataset.phone || info.phone || '';

  if (!phone) {
    const manual = prompt(`No phone number found for ${ownerLabel}. Enter Kenyan phone number to WhatsApp (e.g. 0712345678):`, '');
    if (!manual || !manual.trim()) return;
    phone = manual.trim();
  }

  let msg = '';
  if (kind === 'topup_approved') {
    msg = `Habari! Your M-Pesa SMS wallet top-up of KES ${amount}${mpesaRef ? ` (Ref: ${mpesaRef})` : ''} has been approved and credited on Kedirectory. Your wallet is ready for customer booking SMS alerts!`;
  } else if (kind === 'topup_pending') {
    msg = `Habari! We received your M-Pesa SMS wallet top-up notice of KES ${amount}${mpesaRef ? ` (Ref: ${mpesaRef})` : ''} on Kedirectory and are verifying it now.`;
  } else if (kind === 'topup_rejected') {
    msg = `Habari! Regarding your SMS wallet top-up request of KES ${amount}${mpesaRef ? ` (Ref: ${mpesaRef})` : ''} on Kedirectory — please confirm the M-Pesa reference code so we can assist.`;
  } else if (Number(balance) <= 5) {
    msg = `Habari! Your Kedirectory SMS wallet balance is currently KES ${balance}. Top up anytime via M-Pesa 0741 986 556 at https://owners.kedirectory.co.ke so customer booking SMS alerts keep flowing!`;
  } else {
    msg = `Habari! Checking in from Kedirectory regarding your SMS wallet (Balance: KES ${balance}).`;
  }

  if (typeof openCustomWhatsApp === 'function') {
    openCustomWhatsApp(phone, msg);
  } else {
    const digits = phone.replace(/[^0-9]/g, '');
    const wa = digits.startsWith('0') ? '254' + digits.slice(1) : digits;
    window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  }
}

function buildWalletMpesaAutoMatcherHtml() {
  return `
    <div class="card" style="margin-bottom:1.25rem; background:#f0fdf4; border:1px solid #86efac;">
      <div style="margin-bottom:0.5rem;">
        <strong style="color:#166534; font-size:1rem;">📱 M-Pesa SMS Auto-Matcher (Wallet Top-Ups &amp; Renewals)</strong>
        <div style="font-size:0.84rem; color:#15803d;">Paste one or more M-Pesa confirmation SMS messages below to auto-match &amp; credit pending SMS wallet top-ups (and annual renewals) in 1 click.</div>
      </div>
      <textarea id="walletMpesaSmsBox" rows="3" placeholder="e.g. UA94K72P1Q Confirmed. Ksh100.00 received from JANE DOE 254712345678 on 18/12/26..." style="width:100%; box-sizing:border-box; padding:0.6rem; border:1px solid #bbf7d0; border-radius:8px; font-size:0.88rem; margin-bottom:0.6rem;"></textarea>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button type="button" class="btn-secondary" id="btnWalletMpesaPreview" style="width:auto;" onclick="runWalletMpesaMatcher(false)">🔍 Preview Matches</button>
        <button type="button" class="btn-success" id="btnWalletMpesaApprove" style="width:auto;" onclick="runWalletMpesaMatcher(true)">⚡ Auto-Match &amp; Approve</button>
      </div>
      <div id="walletMpesaResult" style="display:none; margin-top:0.75rem; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:0.75rem; font-size:0.86rem;"></div>
    </div>
  `;
}

async function runWalletMpesaMatcher(autoApprove) {
  const box = document.getElementById('walletMpesaSmsBox');
  const resBox = document.getElementById('walletMpesaResult');
  const btnPrev = document.getElementById('btnWalletMpesaPreview');
  const btnApp = document.getElementById('btnWalletMpesaApprove');
  const smsText = box ? box.value.trim() : '';

  if (!smsText) {
    alert('Paste one or more M-Pesa confirmation SMS messages first.');
    return;
  }

  if (autoApprove && !confirm('Auto-approve all exact M-Pesa Code + Amount matches found in the pasted SMS text?')) {
    return;
  }

  if (btnPrev) btnPrev.disabled = true;
  if (btnApp) btnApp.disabled = true;
  if (resBox) {
    resBox.style.display = 'block';
    resBox.innerHTML = '<span style="color:#475569;">Scanning M-Pesa messages against pending requests...</span>';
  }

  try {
    const fn = functions.httpsCallable('reconcileMpesaMessages');
    const res = await fn({ smsText, autoApprove });
    const d = res.data || {};
    const mt = d.matchedTopUps || [];
    const mp = d.matchedPayments || [];
    const at = d.approvedTopUps || [];
    const ap = d.approvedPayments || [];
    const un = d.unmatched || [];

    const topList = (autoApprove ? at : mt).map(t =>
      `<li><strong>${escapeWalletHtml(t.ownerEmail || t.ownerUid || t.requestId)}</strong> — KES ${Number(t.amountKES || 0).toLocaleString('en-KE')} ${t.balanceKES !== undefined ? `(New Bal: KES ${Number(t.balanceKES).toFixed(2)})` : ''}</li>`
    ).join('');

    const payList = (autoApprove ? ap : mp).map(p =>
      `<li><strong>${escapeWalletHtml(p.listingName || p.requestId)}</strong> — Ref <code>${escapeWalletHtml(p.mpesaReference || p.mpesaCode)}</code> • KES ${Number(p.amountKES || 0).toLocaleString('en-KE')}</li>`
    ).join('');

    const unList = un.map(u =>
      `<li style="color:#64748b;"><code>${escapeWalletHtml(u.mpesaCode)}</code> • KES ${Number(u.amountKES || 0).toLocaleString('en-KE')} (no pending match)</li>`
    ).join('');

    const summaryHtml = `
      <div style="font-weight:700; color:#0f172a; margin-bottom:6px;">
        Parsed ${Number(d.parsedCount || 0)} incoming M-Pesa SMS message(s)
      </div>
      <div style="margin-bottom:4px;"><strong>SMS Wallet Top-Ups ${autoApprove ? 'Credited' : 'Matched'} (${autoApprove ? at.length : mt.length}):</strong></div>
      ${topList ? `<ul style="margin:0 0 8px 1.2rem;padding:0;">${topList}</ul>` : '<p style="margin:0 0 8px 0;color:#64748b;">None</p>'}
      <div style="margin-bottom:4px;"><strong>Annual Payments ${autoApprove ? 'Approved' : 'Matched'} (${autoApprove ? ap.length : mp.length}):</strong></div>
      ${payList ? `<ul style="margin:0 0 8px 1.2rem;padding:0;">${payList}</ul>` : '<p style="margin:0 0 8px 0;color:#64748b;">None</p>'}
      ${un.length > 0 ? `<div style="margin-bottom:4px;"><strong>Unmatched (${un.length}):</strong></div><ul style="margin:0 0 0 1.2rem;padding:0;">${unList}</ul>` : ''}
    `;

    if (autoApprove && (at.length > 0 || ap.length > 0)) {
      alert(`Auto-approved ${at.length} SMS wallet top-up(s) and ${ap.length} annual payment(s)!`);
      await loadWalletsTab();
      const refreshedResBox = document.getElementById('walletMpesaResult');
      if (refreshedResBox) {
        refreshedResBox.style.display = 'block';
        refreshedResBox.innerHTML = summaryHtml;
      }
      return;
    }

    if (resBox) resBox.innerHTML = summaryHtml;
  } catch (err) {
    console.error('Wallet M-Pesa reconciliation failed:', err);
    if (resBox) {
      resBox.innerHTML = `<span style="color:#dc2626;">Reconciliation failed: ${escapeWalletHtml(err.message)}</span>`;
    }
  } finally {
    if (btnPrev) btnPrev.disabled = false;
    if (btnApp) btnApp.disabled = false;
  }
}

async function loadWalletsTab() {
  const content = document.getElementById('content');
  if (!content) return;

  content.innerHTML = '<h2>SMS Wallets &amp; Top-Ups</h2><div id="walletsContent"><p>Loading wallet requests and balances...</p></div>';

  try {
    const getTopUpsFn = functions.httpsCallable('adminGetWalletTopUps');
    const [res, ownersMap] = await Promise.all([
      getTopUpsFn(),
      fetchClaimedOwnersLookup()
    ]);

    const data = res.data || {};
    const requests = data.requests || [];
    const wallets = data.wallets || [];

    const pending = requests.filter(r => r.status === 'pending');
    const history = requests.filter(r => r.status !== 'pending');

    let html = buildWalletMpesaAutoMatcherHtml();

    // 1. PENDING TOP-UPS
    html += `<h3 style="margin-top: 1rem;">Pending M-Pesa Top-Ups (${pending.length})</h3>`;
    if (pending.length === 0) {
      html += '<div class="card"><p style="margin:0; color:#666;">No pending wallet top-up requests right now.</p></div>';
    } else {
      for (const req of pending) {
        const safeId = escapeWalletHtml(req.id);
        const ownerInfo = ownersMap[req.ownerUid] || {};
        const bizNames = ownerInfo.businesses && ownerInfo.businesses.length
          ? ownerInfo.businesses.join(', ')
          : 'Claimed Business';
        const amtText = Number(req.amountKES || 0).toFixed(2);
        const curBal = Number(req.currentBalanceKES || 0).toFixed(2);
        const dateText = req.createdAt ? new Date(req.createdAt).toLocaleString('en-KE') : '-';

        html += `
          <div class="card" style="margin-bottom: 1rem; border-left: 4px solid #ea580c;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:1rem;">
              <div style="flex:1; min-width:240px;">
                <h3 style="margin: 0 0 0.35rem 0;">+ KES ${escapeWalletHtml(amtText)}</h3>
                <p style="margin:4px 0;"><strong>Owner:</strong> ${escapeWalletHtml(req.ownerEmail || req.ownerUid)}</p>
                <p style="margin:4px 0; color:#555;"><strong>Businesses:</strong> ${escapeWalletHtml(bizNames)}</p>
                <p style="margin:4px 0;"><strong>M-Pesa Ref:</strong> <span style="background:#fef3c7; padding:2px 8px; border-radius:6px; font-weight:700;">${escapeWalletHtml(req.mpesaReference || 'N/A')}</span></p>
                <p style="margin:4px 0;"><strong>Current Wallet:</strong> KES ${escapeWalletHtml(curBal)} (SMS price: KES ${Number(req.smsPriceKES || 1).toFixed(2)})</p>
                <p style="margin:4px 0; font-size:0.85rem; color:#666;"><strong>Submitted:</strong> ${escapeWalletHtml(dateText)}</p>
              </div>
              <div style="display:flex; flex-direction:column; gap:0.5rem; min-width:155px;">
                <button class="btn-primary" id="btnApproveTopUp_${safeId}" onclick="handleWalletTopUp('${safeId}', 'approve', '${escapeWalletHtml(amtText)}')">✅ Approve &amp; Credit</button>
                <button type="button" class="btn-success" data-uid="${escapeWalletHtml(req.ownerUid || '')}" data-label="${escapeWalletHtml(req.ownerEmail || bizNames)}" data-kind="topup_pending" data-amount="${escapeWalletHtml(amtText)}" data-mpesa="${escapeWalletHtml(req.mpesaReference || '')}" data-phone="${escapeWalletHtml(ownerInfo.phone || '')}" onclick="whatsappWalletOwner(this)">💬 WhatsApp</button>
                <button class="btn-danger" id="btnRejectTopUp_${safeId}" onclick="handleWalletTopUp('${safeId}', 'reject', '${escapeWalletHtml(amtText)}')">❌ Reject</button>
              </div>
            </div>
          </div>
        `;
      }
    }

    // 2. OWNER WALLETS & QUICK ADJUSTMENT
    html += `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; margin-top:2rem;">
        <h3 style="margin:0;">Owner SMS Wallets (${wallets.length})</h3>
        <button class="btn-primary" style="width:auto;" onclick="openWalletAdjustModal()">+ Credit / Adjust Any Owner</button>
      </div>
    `;

    if (wallets.length === 0) {
      html += '<div class="card" style="margin-top:0.75rem;"><p style="margin:0; color:#666;">No owner wallets initialized yet. Click "+ Credit / Adjust Any Owner" above to gift starter SMS credit to a claimed business.</p></div>';
    } else {
      html += `
        <div class="card" style="margin-top:0.75rem; overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:0.9rem;">
            <thead>
              <tr style="border-bottom:2px solid #e2e8f0; text-align:left;">
                <th style="padding:0.6rem;">Owner &amp; Businesses</th>
                <th style="padding:0.6rem;">Balance</th>
                <th style="padding:0.6rem;">SMS Price</th>
                <th style="padding:0.6rem;">SMS This Month</th>
                <th style="padding:0.6rem;">Actions</th>
              </tr>
            </thead>
            <tbody>
      `;

      const sortedWallets = [...wallets].sort((a, b) => Number(b.balanceKES || 0) - Number(a.balanceKES || 0));
      for (const w of sortedWallets) {
        const uid = w.ownerUid || w.id;
        const ownerInfo = ownersMap[uid] || {};
        const bizNames = ownerInfo.businesses && ownerInfo.businesses.length
          ? ownerInfo.businesses.join(', ')
          : 'No listings linked';
        const emailLabel = w.ownerEmail || ownerInfo.email || uid;
        const bal = Number(w.balanceKES || 0).toFixed(2);
        const price = Number(w.smsPriceKES || 1).toFixed(2);
        const curMonth = new Date().toISOString().slice(0, 7);
        const monthCount = w.monthKey === curMonth ? Number(w.smsSentThisMonth || 0) : 0;

        html += `
          <tr style="border-bottom:1px solid #f1f5f9;">
            <td style="padding:0.6rem;">
              <strong>${escapeWalletHtml(emailLabel)}</strong>
              <div style="font-size:0.78rem; color:#64748b;">${escapeWalletHtml(bizNames)}</div>
              <div style="font-size:0.72rem; color:#94a3b8;">UID: ${escapeWalletHtml(uid)}</div>
            </td>
            <td style="padding:0.6rem; white-space:nowrap; font-weight:700; color:${Number(bal) > 0 ? '#15803d' : '#b91c1c'};">KES ${escapeWalletHtml(bal)}</td>
            <td style="padding:0.6rem; white-space:nowrap;">KES ${escapeWalletHtml(price)}</td>
            <td style="padding:0.6rem;">${monthCount}</td>
            <td style="padding:0.6rem; white-space:nowrap;">
              <button class="btn-secondary" style="width:auto; padding:0.35rem 0.65rem; font-size:0.82rem;" onclick="openWalletAdjustModal('${escapeWalletHtml(uid)}', '${escapeWalletHtml(emailLabel)}', '${escapeWalletHtml(price)}')">Adjust / Price</button>
              <button class="btn-secondary" style="width:auto; padding:0.35rem 0.65rem; font-size:0.82rem;" onclick="toggleOwnerStatement('${escapeWalletHtml(uid)}')">📜 Statement</button>
              <button type="button" class="btn-success" style="width:auto; padding:0.35rem 0.65rem; font-size:0.82rem;" data-uid="${escapeWalletHtml(uid)}" data-label="${escapeWalletHtml(emailLabel)}" data-kind="wallet" data-balance="${escapeWalletHtml(bal)}" data-phone="${escapeWalletHtml(ownerInfo.phone || '')}" onclick="whatsappWalletOwner(this)">💬 WhatsApp</button>
            </td>
          </tr>
          <tr id="stmtRow_${escapeWalletHtml(uid)}" style="display:none; background:#f8fafc;">
            <td colspan="5" style="padding:0.8rem;" id="stmtBox_${escapeWalletHtml(uid)}">Loading statement...</td>
          </tr>
        `;
      }

      html += '</tbody></table></div>';
    }

    // 3. TOP-UP HISTORY
    html += `<h3 style="margin-top:2rem;">Top-Up History (${history.length})</h3>`;
    if (history.length === 0) {
      html += '<div class="card"><p style="margin:0; color:#666;">No processed top-ups yet.</p></div>';
    } else {
      html += `
        <div class="card" style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:0.9rem;">
            <thead>
              <tr style="border-bottom:2px solid #e2e8f0; text-align:left;">
                <th style="padding:0.6rem;">Date</th>
                <th style="padding:0.6rem;">Owner</th>
                <th style="padding:0.6rem;">Amount</th>
                <th style="padding:0.6rem;">M-Pesa Ref</th>
                <th style="padding:0.6rem;">Status</th>
                <th style="padding:0.6rem;">Outreach</th>
              </tr>
            </thead>
            <tbody>
      `;
      for (const req of history) {
        const isApp = req.status === 'approved';
        const dStr = (isApp ? req.approvedAt : req.rejectedAt) || req.createdAt;
        const amtText = Number(req.amountKES || 0).toFixed(2);
        const ownerInfo = ownersMap[req.ownerUid] || {};
        const badge = isApp
          ? '<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:12px; font-weight:600; font-size:0.8rem;">Approved</span>'
          : '<span style="background:#fee2e2; color:#b91c1c; padding:2px 8px; border-radius:12px; font-weight:600; font-size:0.8rem;">Rejected</span>';
        html += `
          <tr style="border-bottom:1px solid #f1f5f9;">
            <td style="padding:0.6rem;">${dStr ? escapeWalletHtml(new Date(dStr).toLocaleDateString('en-KE')) : '-'}</td>
            <td style="padding:0.6rem;">${escapeWalletHtml(req.ownerEmail || req.ownerUid)}</td>
            <td style="padding:0.6rem;">KES ${escapeWalletHtml(amtText)}</td>
            <td style="padding:0.6rem;">${escapeWalletHtml(req.mpesaReference || '-')}</td>
            <td style="padding:0.6rem;">${badge}</td>
            <td style="padding:0.6rem;">
              <button type="button" class="btn-success" style="width:auto; padding:0.3rem 0.6rem; font-size:0.78rem;" data-uid="${escapeWalletHtml(req.ownerUid || '')}" data-label="${escapeWalletHtml(req.ownerEmail || req.ownerUid)}" data-kind="${isApp ? 'topup_approved' : 'topup_rejected'}" data-amount="${escapeWalletHtml(amtText)}" data-mpesa="${escapeWalletHtml(req.mpesaReference || '')}" data-phone="${escapeWalletHtml(ownerInfo.phone || '')}" onclick="whatsappWalletOwner(this)">💬 WhatsApp</button>
            </td>
          </tr>
        `;
      }
      html += '</tbody></table></div>';
    }

    // ADJUSTMENT MODAL CONTAINER
    html += `
      <div id="walletAdjustModal" style="display:none; position:fixed; inset:0; background:rgba(15,23,42,0.65); z-index:9999; align-items:center; justify-content:center; padding:1rem;">
        <div style="background:white; border-radius:12px; max-width:460px; width:100%; padding:1.5rem; box-shadow:0 20px 40px rgba(0,0,0,0.2);">
          <h3 style="margin-top:0;">Credit / Adjust Owner Wallet</h3>
          <div id="walletOwnerSelectWrap" style="margin-bottom:0.85rem;">
            <label style="display:block; font-weight:600; margin-bottom:0.3rem;">Select Claimed Owner</label>
            <select id="adjOwnerDropdown" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;" onchange="onAdjOwnerDropdownChange()">
              <option value="">-- Choose owner --</option>
            </select>
          </div>
          <div style="margin-bottom:0.85rem;">
            <label style="display:block; font-weight:600; margin-bottom:0.3rem;">Owner UID</label>
            <input type="text" id="adjOwnerUid" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;" placeholder="Firebase ownerUid">
          </div>
          <div style="margin-bottom:0.85rem;">
            <label style="display:block; font-weight:600; margin-bottom:0.3rem;">Owner Email (optional)</label>
            <input type="text" id="adjOwnerEmail" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;" placeholder="owner@example.com">
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:0.85rem;">
            <div>
              <label style="display:block; font-weight:600; margin-bottom:0.3rem;">Action</label>
              <select id="adjMode" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;">
                <option value="credit">+ Credit (Add)</option>
                <option value="debit">- Debit (Deduct)</option>
              </select>
            </div>
            <div>
              <label style="display:block; font-weight:600; margin-bottom:0.3rem;">Amount (KES)</label>
              <input type="number" id="adjAmount" min="0" step="1" value="20" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;">
            </div>
          </div>
          <div style="margin-bottom:0.85rem;">
            <label style="display:block; font-weight:600; margin-bottom:0.3rem;">SMS Price per Alert (KES)</label>
            <input type="number" id="adjSmsPrice" min="0.1" step="0.1" value="1.00" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;">
          </div>
          <div style="margin-bottom:1rem;">
            <label style="display:block; font-weight:600; margin-bottom:0.3rem;">Reason / Note (shown on Owner Statement)</label>
            <input type="text" id="adjReason" value="Starter / Bonus SMS Credit" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;">
          </div>
          <div style="display:flex; gap:0.75rem; justify-content:flex-end;">
            <button class="btn-secondary" style="width:auto;" onclick="closeWalletAdjustModal()">Cancel</button>
            <button class="btn-primary" style="width:auto;" id="btnSaveWalletAdj" onclick="saveWalletAdjustment()">Save Adjustment</button>
          </div>
        </div>
      </div>
    `;

    setWalletHtml('walletsContent', html);
  } catch (err) {
    console.error('Error loading wallets tab:', err);
    setWalletHtml('walletsContent', '<div class="card"><p style="color:red;">Error loading wallets: ' + escapeWalletHtml(err.message) + '</p></div>');
  }
}

async function handleWalletTopUp(requestId, action, amountText) {
  let rejectionReason = '';
  if (action === 'approve') {
    if (!confirm(`Approve M-Pesa wallet top-up of KES ${amountText}?\n\nThis will immediately credit the owner's SMS wallet.`)) return;
  } else {
    const r = prompt(`Reject wallet top-up of KES ${amountText}?\n\nOptional reason:`, '');
    if (r === null) return;
    rejectionReason = r.trim();
  }

  const btnA = document.getElementById('btnApproveTopUp_' + requestId);
  const btnR = document.getElementById('btnRejectTopUp_' + requestId);
  if (btnA) btnA.disabled = true;
  if (btnR) btnR.disabled = true;

  try {
    const fn = functions.httpsCallable('adminHandleWalletTopUp');
    const res = await fn({ requestId, action, rejectionReason });
    if (action === 'approve') {
      alert(`Wallet credited! New owner balance: KES ${Number(res.data.balanceKES || 0).toFixed(2)}`);
    } else {
      alert('Top-up request rejected.');
    }
    loadWalletsTab();
  } catch (err) {
    alert('Failed: ' + err.message);
    if (btnA) btnA.disabled = false;
    if (btnR) btnR.disabled = false;
  }
}

function openWalletAdjustModal(uid = '', email = '', smsPrice = '1.00') {
  const modal = document.getElementById('walletAdjustModal');
  if (!modal) return;

  const dd = document.getElementById('adjOwnerDropdown');
  if (dd) {
    dd.innerHTML = '<option value="">-- Choose claimed owner --</option>';
    cachedClaimedOwners.forEach(o => {
      const label = `${o.email || o.ownerUid} (${o.businesses.slice(0, 2).join(', ') || 'Owner'})`;
      const opt = document.createElement('option');
      opt.value = o.ownerUid;
      opt.dataset.email = o.email || '';
      opt.textContent = label;
      dd.appendChild(opt);
    });
    if (uid) dd.value = uid;
  }

  document.getElementById('adjOwnerUid').value = uid || '';
  document.getElementById('adjOwnerEmail').value = email || '';
  document.getElementById('adjSmsPrice').value = smsPrice || '1.00';
  document.getElementById('adjAmount').value = uid ? '0' : '20';
  modal.style.display = 'flex';
}

function onAdjOwnerDropdownChange() {
  const dd = document.getElementById('adjOwnerDropdown');
  const selected = dd.options[dd.selectedIndex];
  if (dd.value) {
    document.getElementById('adjOwnerUid').value = dd.value;
    document.getElementById('adjOwnerEmail').value = selected?.dataset?.email || '';
  }
}

function closeWalletAdjustModal() {
  const modal = document.getElementById('walletAdjustModal');
  if (modal) modal.style.display = 'none';
}

async function saveWalletAdjustment() {
  const ownerUid = document.getElementById('adjOwnerUid').value.trim();
  const ownerEmail = document.getElementById('adjOwnerEmail').value.trim();
  const mode = document.getElementById('adjMode').value;
  const amountKES = Number(document.getElementById('adjAmount').value || 0);
  const smsPriceKES = Number(document.getElementById('adjSmsPrice').value || 1);
  const reason = document.getElementById('adjReason').value.trim();

  if (!ownerUid) {
    alert('Please select or enter an Owner UID.');
    return;
  }

  const btn = document.getElementById('btnSaveWalletAdj');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const fn = functions.httpsCallable('adminAdjustWallet');
    const res = await fn({ ownerUid, ownerEmail, amountKES, mode, reason, smsPriceKES });
    closeWalletAdjustModal();
    alert(`Wallet updated! Balance is now KES ${Number(res.data.balanceKES || 0).toFixed(2)}`);
    loadWalletsTab();
  } catch (err) {
    alert('Error updating wallet: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Save Adjustment';
  }
}

async function toggleOwnerStatement(ownerUid) {
  const row = document.getElementById('stmtRow_' + ownerUid);
  const box = document.getElementById('stmtBox_' + ownerUid);
  if (!row || !box) return;

  if (row.style.display === 'table-row') {
    row.style.display = 'none';
    return;
  }

  row.style.display = 'table-row';
  box.innerHTML = 'Loading statement...';

  try {
    const snap = await db.collection('walletTransactions')
      .where('ownerUid', '==', ownerUid)
      .limit(50)
      .get();

    const txs = [];
    snap.forEach(doc => txs.push({ id: doc.id, ...doc.data() }));
    txs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    if (txs.length === 0) {
      box.innerHTML = '<p style="margin:0; color:#64748b;">No wallet transactions recorded yet for this owner.</p>';
      return;
    }

    let sHtml = '<div style="font-weight:700; margin-bottom:0.5rem;">Recent Wallet Statement (Latest 50)</div><div style="display:flex; flex-direction:column; gap:0.35rem;">';
    for (const tx of txs) {
      const isCredit = tx.type === 'credit';
      const sign = isCredit ? '+' : '-';
      const color = isCredit ? '#15803d' : '#b91c1c';
      const dt = tx.createdAt ? new Date(tx.createdAt).toLocaleString('en-KE') : '-';
      sHtml += `
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; padding:0.4rem 0.6rem; background:white; border:1px solid #e2e8f0; border-radius:6px; font-size:0.84rem;">
          <div>
            <strong style="color:${color};">${sign}KES ${Number(tx.amountKES || 0).toFixed(2)}</strong>
            <span style="margin-left:0.5rem; color:#1e293b;">${escapeWalletHtml(tx.description || '')}</span>
          </div>
          <div style="color:#64748b;">
            Bal: <strong>KES ${Number(tx.balanceAfterKES || 0).toFixed(2)}</strong> · ${escapeWalletHtml(dt)}
          </div>
        </div>
      `;
    }
    sHtml += '</div>';
    box.innerHTML = sHtml;
  } catch (err) {
    box.innerHTML = '<p style="color:red; margin:0;">Failed to load statement: ' + escapeWalletHtml(err.message) + '</p>';
  }
}