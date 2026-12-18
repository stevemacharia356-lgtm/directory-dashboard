// js/payments.js

function setPaymentsHtml(elementId, html) {
  const el = document.getElementById(elementId);
  if (!el) {
    console.warn('[payments] #' + elementId + ' not in DOM — skipping render (tab not active).');
    return false;
  }
  el.innerHTML = html;
  return true;
}

function escapePaymentHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolvePaymentOwnerPhone(directoryId, listingId, listingSlug, fallbackPhone) {
  if (fallbackPhone) return fallbackPhone;
  try {
    if (directoryId === '__business__' && listingId) {
      const bizDoc = await db.collection('businesses').doc(listingId).get();
      if (bizDoc.exists) {
        const b = bizDoc.data();
        return b.whatsapp || b.phoneDisplay || b.phone || '';
      }
    } else if (directoryId) {
      const dirDoc = await db.collection('directories').doc(directoryId).get();
      if (dirDoc.exists) {
        const listings = dirDoc.data().listings || [];
        const target = listings.find(
          l => l.id === listingId || l.slug === listingId || (listingSlug && l.slug === listingSlug)
        );
        if (target) {
          return target.whatsapp || target.phoneDisplay || target.phone || '';
        }
      }
    }
  } catch (err) {
    console.warn('Could not resolve owner phone for payment:', err.message);
  }
  return '';
}

async function whatsappPaymentOwner(btn) {
  if (!btn) return;
  const directoryId = btn.dataset.dir || '';
  const listingId = btn.dataset.listingId || '';
  const listingSlug = btn.dataset.slug || '';
  const listingName = btn.dataset.name || 'your business';
  const amountKES = btn.dataset.amount || '5000';
  const mpesaRef = btn.dataset.mpesa || '';
  const isApproved = btn.dataset.status === 'approved';
  const fallbackPhone = btn.dataset.phone || '';

  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Opening...';

  try {
    let phone = await resolvePaymentOwnerPhone(directoryId, listingId, listingSlug, fallbackPhone);
    if (!phone) {
      const manual = prompt(`No phone number found on "${listingName}". Enter Kenyan phone number to WhatsApp (e.g. 0712345678):`, '');
      if (!manual || !manual.trim()) return;
      phone = manual.trim();
    }

    const msg = isApproved
      ? `Habari! Your M-Pesa payment of KES ${amountKES}${mpesaRef ? ` (Ref: ${mpesaRef})` : ''} for "${listingName}" on Kedirectory has been confirmed. Your page is unlocked and active for 1 year!`
      : `Habari! We received your Kedirectory payment notice of KES ${amountKES}${mpesaRef ? ` (Ref: ${mpesaRef})` : ''} for "${listingName}" and are verifying it now.`;

    if (typeof openCustomWhatsApp === 'function') {
      openCustomWhatsApp(phone, msg);
    } else {
      const digits = phone.replace(/[^0-9]/g, '');
      const wa = digits.startsWith('0') ? '254' + digits.slice(1) : digits;
      window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function buildMpesaAutoMatcherHtml() {
  return `
    <div class="card" style="margin-bottom:1.25rem; background:#f0fdf4; border:1px solid #86efac;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
        <div>
          <strong style="color:#166534; font-size:1rem;">📱 M-Pesa SMS Auto-Matcher</strong>
          <div style="font-size:0.84rem; color:#15803d;">Paste one or more M-Pesa confirmation SMS messages below to match &amp; approve pending annual payments or SMS wallet top-ups automatically.</div>
        </div>
      </div>
      <textarea id="mpesaSmsPasteBox" rows="3" placeholder="e.g. UA94K72P1Q Confirmed. Ksh5,000.00 received from JOHN DOE 254712345678 on 18/12/26..." style="width:100%; box-sizing:border-box; padding:0.6rem; border:1px solid #bbf7d0; border-radius:8px; font-size:0.88rem; margin-bottom:0.6rem;"></textarea>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button type="button" class="btn-secondary" id="btnMpesaPreview" style="width:auto;" onclick="runPaymentsMpesaMatcher(false)">🔍 Preview Matches</button>
        <button type="button" class="btn-success" id="btnMpesaApprove" style="width:auto;" onclick="runPaymentsMpesaMatcher(true)">⚡ Auto-Match &amp; Approve</button>
      </div>
      <div id="mpesaReconcileResult" style="display:none; margin-top:0.75rem; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:0.75rem; font-size:0.86rem;"></div>
    </div>
  `;
}

async function runPaymentsMpesaMatcher(autoApprove) {
  const box = document.getElementById('mpesaSmsPasteBox');
  const resBox = document.getElementById('mpesaReconcileResult');
  const btnPrev = document.getElementById('btnMpesaPreview');
  const btnApp = document.getElementById('btnMpesaApprove');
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
    const mp = d.matchedPayments || [];
    const mt = d.matchedTopUps || [];
    const ap = d.approvedPayments || [];
    const at = d.approvedTopUps || [];
    const un = d.unmatched || [];

    const payList = (autoApprove ? ap : mp).map(p =>
      `<li><strong>${escapePaymentHtml(p.listingName || p.requestId)}</strong> — Ref <code>${escapePaymentHtml(p.mpesaReference || p.mpesaCode)}</code> • KES ${Number(p.amountKES || 0).toLocaleString('en-KE')}</li>`
    ).join('');

    const topList = (autoApprove ? at : mt).map(t =>
      `<li><strong>${escapePaymentHtml(t.ownerEmail || t.ownerUid || t.requestId)}</strong> — Ref <code>${escapePaymentHtml(t.mpesaCode || '')}</code> • KES ${Number(t.amountKES || 0).toLocaleString('en-KE')}</li>`
    ).join('');

    const unList = un.map(u =>
      `<li style="color:#64748b;"><code>${escapePaymentHtml(u.mpesaCode)}</code> • KES ${Number(u.amountKES || 0).toLocaleString('en-KE')} (no pending match)</li>`
    ).join('');

    const summaryHtml = `
      <div style="font-weight:700; color:#0f172a; margin-bottom:6px;">
        Parsed ${Number(d.parsedCount || 0)} incoming M-Pesa SMS message(s)
      </div>
      <div style="margin-bottom:4px;"><strong>Annual Payments ${autoApprove ? 'Approved' : 'Matched'} (${autoApprove ? ap.length : mp.length}):</strong></div>
      ${payList ? `<ul style="margin:0 0 8px 1.2rem;padding:0;">${payList}</ul>` : '<p style="margin:0 0 8px 0;color:#64748b;">None</p>'}
      <div style="margin-bottom:4px;"><strong>SMS Wallet Top-Ups ${autoApprove ? 'Approved' : 'Matched'} (${autoApprove ? at.length : mt.length}):</strong></div>
      ${topList ? `<ul style="margin:0 0 8px 1.2rem;padding:0;">${topList}</ul>` : '<p style="margin:0 0 8px 0;color:#64748b;">None</p>'}
      ${un.length > 0 ? `<div style="margin-bottom:4px;"><strong>Unmatched (${un.length}):</strong></div><ul style="margin:0 0 0 1.2rem;padding:0;">${unList}</ul>` : ''}
    `;

    if (autoApprove && (ap.length > 0 || at.length > 0)) {
      alert(`Auto-approved ${ap.length} annual payment(s) and ${at.length} SMS wallet top-up(s)!`);
      await loadPaymentsList();
      const refreshedResBox = document.getElementById('mpesaReconcileResult');
      if (refreshedResBox) {
        refreshedResBox.style.display = 'block';
        refreshedResBox.innerHTML = summaryHtml;
      }
      return;
    }

    if (resBox) resBox.innerHTML = summaryHtml;
  } catch (err) {
    console.error('M-Pesa reconciliation failed:', err);
    if (resBox) {
      resBox.innerHTML = `<span style="color:#dc2626;">Reconciliation failed: ${escapePaymentHtml(err.message)}</span>`;
    }
  } finally {
    if (btnPrev) btnPrev.disabled = false;
    if (btnApp) btnApp.disabled = false;
  }
}

async function loadPaymentsList() {
  const content = document.getElementById('content');
  if (!content) {
    console.warn('[payments] #content not found — payments list not loaded on this view.');
    return;
  }

  content.innerHTML = '<h2>Payments Management</h2><div id="paymentsList"><p>Loading payment requests...</p></div>';

  try {
    const getPaymentsFn = functions.httpsCallable('adminGetPaymentRequests');
    const result = await getPaymentsFn();
    const requests = (result.data && result.data.requests) || [];

    const pending = requests.filter(r => r.status === 'pending');
    const history = requests.filter(r => r.status !== 'pending');

    let html = buildMpesaAutoMatcherHtml();

    // 1. PENDING REQUESTS SECTION
    html += `<h3 style="margin-top: 1rem;">Pending Requests (${pending.length})</h3>`;
    if (pending.length === 0) {
      html += '<div class="card"><p style="margin:0; color:#666;">No pending payment requests at the moment.</p></div>';
    } else {
      html += '<div class="payments-grid">';
      for (const req of pending) {
        const createdText = req.createdAt ? new Date(req.createdAt).toLocaleString('en-KE') : 'Unknown date';
        const amountNum = Number(req.amountKES || 5000);
        const amountText = amountNum.toLocaleString('en-KE');
        const safeReqId = escapePaymentHtml(req.id);
        const safeDirId = escapePaymentHtml(req.directoryId);
        const safeListingId = escapePaymentHtml(req.businessId || req.listingId);
        const safeSlug = escapePaymentHtml(req.listingSlug || '');
        const safeListingName = escapePaymentHtml(req.listingName || 'Unnamed Listing');
        const safeMpesa = escapePaymentHtml(req.mpesaReference || '');
        const safePhone = escapePaymentHtml(req.ownerPhone || req.phone || '');

        html += `
          <div class="card" style="margin-bottom: 1rem; border-left: 4px solid #f59e0b;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 1rem;">
              <div style="flex: 1; min-width: 240px;">
                <h3 style="margin: 0 0 0.35rem 0;">${safeListingName}</h3>
                <p style="color: #666; margin: 4px 0;"><strong>Directory:</strong> ${escapePaymentHtml(req.directoryName || req.directoryId)}</p>
                <p style="margin: 4px 0;"><strong>Owner:</strong> ${escapePaymentHtml(req.ownerEmail || req.ownerUid)}</p>
                <p style="margin: 4px 0;"><strong>Amount:</strong> KES ${amountText}/year</p>
                <p style="margin: 4px 0;"><strong>M-Pesa Ref:</strong> ${req.mpesaReference ? safeMpesa : '<span style="color:#999;">Not entered</span>'}</p>
                <p style="margin: 4px 0; font-size: 0.85rem; color: #666;"><strong>Submitted:</strong> ${escapePaymentHtml(createdText)}</p>
                ${req.hasDraft
                  ? `<p style="margin: 6px 0 0 0;"><span style="background:#dbeafe; color:#1e40af; padding:0.2rem 0.6rem; border-radius:12px; font-size:0.8rem; font-weight:600;">📝 Has Pending Draft (${Number(req.draftEditCount || 1)} edit${Number(req.draftEditCount || 1) === 1 ? '' : 's'})</span></p>`
                  : `<p style="margin: 6px 0 0 0; font-size: 0.85rem; color: #666;">No pending draft edits — approving unlocks listing for 1 year.</p>`
                }
              </div>
              <div style="display: flex; flex-direction: column; gap: 0.5rem; min-width: 155px;">
                <button class="btn-secondary" onclick="togglePaymentDraftPreview('${safeReqId}', '${safeDirId}', '${safeListingId}', '${safeSlug}')">👁️ View Draft</button>
                <button class="btn-primary" id="btnApprovePay_${safeReqId}" data-id="${safeReqId}" data-name="${safeListingName}" data-draft="${req.hasDraft ? '1' : '0'}" onclick="approvePaymentRequest(this.dataset.id, this.dataset.name, this.dataset.draft === '1')">✅ Approve &amp; Unlock</button>
                <button type="button" class="btn-success" data-dir="${safeDirId}" data-listing-id="${safeListingId}" data-slug="${safeSlug}" data-name="${safeListingName}" data-amount="${escapePaymentHtml(amountNum)}" data-mpesa="${safeMpesa}" data-status="pending" data-phone="${safePhone}" onclick="whatsappPaymentOwner(this)">💬 WhatsApp</button>
                <button class="btn-danger" id="btnRejectPay_${safeReqId}" data-id="${safeReqId}" data-name="${safeListingName}" onclick="rejectPaymentRequest(this.dataset.id, this.dataset.name)">❌ Reject</button>
              </div>
            </div>
            <div id="draftPreview_${safeReqId}" style="display:none; margin-top: 1rem; padding-top: 1rem; border-top: 1px solid #e2e8f0;"></div>
          </div>
        `;
      }
      html += '</div>';
    }

    // 2. PAYMENT HISTORY TABLE
    html += `<h3 style="margin-top: 2rem;">Payment History (${history.length})</h3>`;
    if (history.length === 0) {
      html += '<div class="card"><p style="margin:0; color:#666;">No completed or rejected payments yet.</p></div>';
    } else {
      html += `
        <div class="card" style="overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
            <thead>
              <tr style="border-bottom: 2px solid #e2e8f0; text-align: left;">
                <th style="padding: 0.6rem;">Date</th>
                <th style="padding: 0.6rem;">Listing</th>
                <th style="padding: 0.6rem;">Owner</th>
                <th style="padding: 0.6rem;">Amount</th>
                <th style="padding: 0.6rem;">M-Pesa Ref</th>
                <th style="padding: 0.6rem;">Status</th>
                <th style="padding: 0.6rem;">Reviewed By</th>
                <th style="padding: 0.6rem;">Outreach</th>
              </tr>
            </thead>
            <tbody>
      `;

      for (const req of history) {
        const isApproved = req.status === 'approved';
        const actionDate = (isApproved ? req.approvedAt : req.rejectedAt) || req.createdAt;
        const dateText = actionDate ? new Date(actionDate).toLocaleDateString('en-KE') : '-';
        const amountNum = Number(req.amountKES || 5000);
        const amountText = 'KES ' + amountNum.toLocaleString('en-KE');
        const reviewer = isApproved ? (req.approvedBy || '-') : (req.rejectedBy || '-');
        const statusBadge = isApproved
          ? '<span style="background:#dcfce7; color:#15803d; padding:0.2rem 0.55rem; border-radius:12px; font-weight:600; font-size:0.8rem;">Approved</span>'
          : '<span style="background:#fee2e2; color:#b91c1c; padding:0.2rem 0.55rem; border-radius:12px; font-weight:600; font-size:0.8rem;">Rejected</span>';
        const reasonLine = (!isApproved && req.rejectionReason)
          ? `<div style="font-size:0.78rem; color:#666; margin-top:2px;">Reason: ${escapePaymentHtml(req.rejectionReason)}</div>`
          : '';

        html += `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 0.6rem; white-space: nowrap;">${escapePaymentHtml(dateText)}</td>
            <td style="padding: 0.6rem;">
              <strong>${escapePaymentHtml(req.listingName || req.listingId)}</strong>
              <div style="font-size:0.78rem; color:#666;">${escapePaymentHtml(req.directoryName || req.directoryId)}</div>
            </td>
            <td style="padding: 0.6rem;">${escapePaymentHtml(req.ownerEmail || req.ownerUid)}</td>
            <td style="padding: 0.6rem; white-space: nowrap;">${escapePaymentHtml(amountText)}</td>
            <td style="padding: 0.6rem;">${req.mpesaReference ? escapePaymentHtml(req.mpesaReference) : '-'}</td>
            <td style="padding: 0.6rem;">${statusBadge}${reasonLine}</td>
            <td style="padding: 0.6rem;">${escapePaymentHtml(reviewer)}</td>
            <td style="padding: 0.6rem;">
              <button type="button" class="btn-success" style="width:auto; padding:0.3rem 0.6rem; font-size:0.78rem;" data-dir="${escapePaymentHtml(req.directoryId || '')}" data-listing-id="${escapePaymentHtml(req.businessId || req.listingId || '')}" data-slug="${escapePaymentHtml(req.listingSlug || '')}" data-name="${escapePaymentHtml(req.listingName || req.listingId || '')}" data-amount="${escapePaymentHtml(amountNum)}" data-mpesa="${escapePaymentHtml(req.mpesaReference || '')}" data-status="${isApproved ? 'approved' : 'rejected'}" data-phone="${escapePaymentHtml(req.ownerPhone || req.phone || '')}" onclick="whatsappPaymentOwner(this)">💬 WhatsApp</button>
            </td>
          </tr>
        `;
      }

      html += '</tbody></table></div>';
    }

    setPaymentsHtml('paymentsList', html);
  } catch (error) {
    console.error('Error loading payment requests:', error);
    setPaymentsHtml('paymentsList', '<div class="card"><p style="color: red;">Error loading payments: ' + escapePaymentHtml(error.message) + '</p></div>');
  }
}

async function togglePaymentDraftPreview(requestId, directoryId, listingId, listingSlug) {
  const box = document.getElementById('draftPreview_' + requestId);
  if (!box) return;

  if (box.style.display === 'block') {
    box.style.display = 'none';
    return;
  }

  box.style.display = 'block';
  box.innerHTML = '<p style="color:#666; margin:0;">Loading draft preview...</p>';

  try {
    let listing = null;
    const isBusinessDoc = directoryId === '__business__';

    if (isBusinessDoc) {
      const bizDoc = await db.collection('businesses').doc(listingId).get();
      if (!bizDoc.exists) {
        box.innerHTML = '<p style="color:#dc2626; margin:0;">Business listing not found.</p>';
        return;
      }
      listing = { id: bizDoc.id, ...bizDoc.data() };
    } else {
      const dirDoc = await db.collection('directories').doc(directoryId).get();
      if (!dirDoc.exists) {
        box.innerHTML = '<p style="color:#dc2626; margin:0;">Directory not found.</p>';
        return;
      }

      const listings = dirDoc.data().listings || [];
      listing = listings.find(l => l.id === listingId || l.slug === listingId || (listingSlug && l.slug === listingSlug));
      if (!listing) {
        box.innerHTML = '<p style="color:#dc2626; margin:0;">Listing not found.</p>';
        return;
      }
    }

    if (!listing.draft || typeof listing.draft !== 'object') {
      box.innerHTML = '<p style="color:#666; margin:0;">No draft saved on this listing right now. Approving will unlock the current live page for 1 year.</p>';
      return;
    }

    const draft = listing.draft;
    const keys = Object.keys(draft).filter(k => k !== 'editedAt' && k !== 'editCount');

    let rowsHtml = `
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:0.9rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.6rem;">
          <strong>Pending Draft Details (${Number(draft.editCount || 1)} edit${Number(draft.editCount || 1) === 1 ? '' : 's'})</strong>
          <span style="font-size:0.8rem; color:#64748b;">Last edited: ${draft.editedAt ? escapePaymentHtml(new Date(draft.editedAt).toLocaleString('en-KE')) : '-'}</span>
        </div>
    `;

    keys.forEach(key => {
      const val = draft[key];
      const formattedVal = (val && typeof val === 'object') ? JSON.stringify(val) : String(val || '');
      rowsHtml += `
        <div style="margin:0.4rem 0; font-size:0.88rem; border-bottom:1px dashed #e2e8f0; padding-bottom:0.35rem;">
          <strong>${escapePaymentHtml(key)}:</strong> ${escapePaymentHtml(formattedVal)}
        </div>
      `;
    });

    const editorBtn = isBusinessDoc
      ? `<button class="btn-secondary" style="width:auto;" onclick="if(typeof editBusiness==='function'){if(typeof setActiveNav==='function')setActiveNav('business');editBusiness('${escapePaymentHtml(listing.id)}');}else{navigateTo('business');}">Open Business Editor →</button>`
      : `<button class="btn-secondary" style="width:auto;" onclick="showListingForm('${escapePaymentHtml(directoryId)}', '${escapePaymentHtml(listing.id)}')">Open Full Listing Editor →</button>`;

    rowsHtml += `
        <div style="margin-top:0.75rem;">
          ${editorBtn}
        </div>
      </div>
    `;

    box.innerHTML = rowsHtml;
  } catch (err) {
    console.error('Error loading draft preview:', err);
    box.innerHTML = '<p style="color:#dc2626; margin:0;">Failed to load draft: ' + escapePaymentHtml(err.message) + '</p>';
  }
}

async function approvePaymentRequest(requestId, listingName, hasDraft) {
  const msg = hasDraft
    ? `Approve payment for "${listingName}"?\n\nThis will:\n• Apply the pending draft to the live listing\n• Run AI Summary/FAQ/Blog updates if content changed\n• Unlock the listing for 1 year`
    : `Approve payment for "${listingName}" and unlock the listing for 1 year?`;

  if (!confirm(msg)) return;

  const approveBtn = document.getElementById('btnApprovePay_' + requestId);
  const rejectBtn = document.getElementById('btnRejectPay_' + requestId);
  if (approveBtn) {
    approveBtn.disabled = true;
    approveBtn.textContent = hasDraft ? 'Approving & Running AI...' : 'Approving...';
  }
  if (rejectBtn) rejectBtn.disabled = true;

  try {
    const approveFn = functions.httpsCallable('approvePayment');
    const res = await approveFn({ requestId });
    const d = res.data || {};

    if (d.draftApplied) {
      try {
        const indexFn = functions.httpsCallable('rebuildSemanticIndex');
        await indexFn();
      } catch (idxErr) {
        console.warn('Semantic index rebuild warning:', idxErr);
      }
    }

    let successMsg = `Payment approved! "${listingName}" is now unlocked until ${new Date(d.actionsUnlockedUntil).toLocaleDateString('en-KE')}.`;
    if (d.draftApplied) {
      successMsg += d.aiRan
        ? `\n\nDraft applied & AI updated (${(d.functionsRun || []).join(', ')}).`
        : d.quotaExceeded
          ? '\n\nDraft applied (monthly AI limit reached, core fields updated).'
          : '\n\nDraft applied to live listing.';
    }
    alert(successMsg + '\n\nRemember to run a Build in the Build Status tab so kedirectory.co.ke reflects the unlock.');
    loadPaymentsList();
  } catch (error) {
    console.error('Error approving payment:', error);
    alert('Failed to approve payment: ' + error.message);
    if (approveBtn) {
      approveBtn.disabled = false;
      approveBtn.textContent = '✅ Approve & Unlock';
    }
    if (rejectBtn) rejectBtn.disabled = false;
  }
}

async function rejectPaymentRequest(requestId, listingName) {
  const reason = prompt(`Reject payment request for "${listingName}"?\n\nOptional reason (draft edits will stay safe):`, '');
  if (reason === null) return;

  const approveBtn = document.getElementById('btnApprovePay_' + requestId);
  const rejectBtn = document.getElementById('btnRejectPay_' + requestId);
  if (rejectBtn) {
    rejectBtn.disabled = true;
    rejectBtn.textContent = 'Rejecting...';
  }
  if (approveBtn) approveBtn.disabled = true;

  try {
    const rejectFn = functions.httpsCallable('rejectPayment');
    await rejectFn({ requestId, rejectionReason: reason.trim() });
    alert('Payment request rejected. Any pending owner draft remains intact.');
    loadPaymentsList();
  } catch (error) {
    console.error('Error rejecting payment:', error);
    alert('Failed to reject payment: ' + error.message);
    if (rejectBtn) {
      rejectBtn.disabled = false;
      rejectBtn.textContent = '❌ Reject';
    }
    if (approveBtn) approveBtn.disabled = false;
  }
}