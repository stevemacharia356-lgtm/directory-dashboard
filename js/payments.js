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
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

    let html = '';

    // 1. PENDING REQUESTS SECTION
    html += `<h3 style="margin-top: 1rem;">Pending Requests (${pending.length})</h3>`;
    if (pending.length === 0) {
      html += '<div class="card"><p style="margin:0; color:#666;">No pending payment requests at the moment.</p></div>';
    } else {
      html += '<div class="payments-grid">';
      for (const req of pending) {
        const createdText = req.createdAt ? new Date(req.createdAt).toLocaleString('en-KE') : 'Unknown date';
        const amountText = Number(req.amountKES || 5000).toLocaleString('en-KE');
        const safeReqId = escapePaymentHtml(req.id);
        const safeDirId = escapePaymentHtml(req.directoryId);
        const safeListingId = escapePaymentHtml(req.businessId || req.listingId);
        const safeSlug = escapePaymentHtml(req.listingSlug || '');
        const safeListingName = escapePaymentHtml(req.listingName || 'Unnamed Listing');

        html += `
          <div class="card" style="margin-bottom: 1rem; border-left: 4px solid #f59e0b;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 1rem;">
              <div style="flex: 1; min-width: 240px;">
                <h3 style="margin: 0 0 0.35rem 0;">${safeListingName}</h3>
                <p style="color: #666; margin: 4px 0;"><strong>Directory:</strong> ${escapePaymentHtml(req.directoryName || req.directoryId)}</p>
                <p style="margin: 4px 0;"><strong>Owner:</strong> ${escapePaymentHtml(req.ownerEmail || req.ownerUid)}</p>
                <p style="margin: 4px 0;"><strong>Amount:</strong> KES ${amountText}/year</p>
                <p style="margin: 4px 0;"><strong>M-Pesa Ref:</strong> ${req.mpesaReference ? escapePaymentHtml(req.mpesaReference) : '<span style="color:#999;">Not entered</span>'}</p>
                <p style="margin: 4px 0; font-size: 0.85rem; color: #666;"><strong>Submitted:</strong> ${escapePaymentHtml(createdText)}</p>
                ${req.hasDraft
                  ? `<p style="margin: 6px 0 0 0;"><span style="background:#dbeafe; color:#1e40af; padding:0.2rem 0.6rem; border-radius:12px; font-size:0.8rem; font-weight:600;">📝 Has Pending Draft (${Number(req.draftEditCount || 1)} edit${Number(req.draftEditCount || 1) === 1 ? '' : 's'})</span></p>`
                  : `<p style="margin: 6px 0 0 0; font-size: 0.85rem; color: #666;">No pending draft edits — approving unlocks listing for 1 year.</p>`
                }
              </div>
              <div style="display: flex; flex-direction: column; gap: 0.5rem; min-width: 150px;">
                <button class="btn-secondary" onclick="togglePaymentDraftPreview('${safeReqId}', '${safeDirId}', '${safeListingId}', '${safeSlug}')">👁️ View Draft</button>
                <button class="btn-primary" id="btnApprovePay_${safeReqId}" onclick="approvePaymentRequest('${safeReqId}', '${safeListingName}', ${req.hasDraft ? 'true' : 'false'})">✅ Approve & Unlock</button>
                <button class="btn-danger" id="btnRejectPay_${safeReqId}" onclick="rejectPaymentRequest('${safeReqId}', '${safeListingName}')">❌ Reject</button>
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
              </tr>
            </thead>
            <tbody>
      `;

      for (const req of history) {
        const isApproved = req.status === 'approved';
        const actionDate = (isApproved ? req.approvedAt : req.rejectedAt) || req.createdAt;
        const dateText = actionDate ? new Date(actionDate).toLocaleDateString('en-KE') : '-';
        const amountText = 'KES ' + Number(req.amountKES || 5000).toLocaleString('en-KE');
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
      ? `<button class="btn-secondary" style="width:auto;" onclick="navigateTo('business')">Open Business Pages →</button>`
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