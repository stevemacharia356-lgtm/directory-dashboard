let _revActiveStatus = 'pending';
let _revCache = [];
let _revCounts = { pending: 0, approved: 0, rejected: 0, total: 0 };

function revEsc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function revStars(n) {
  const r = Math.max(1, Math.min(5, Math.round(Number(n) || 5)));
  return '★'.repeat(r) + '☆'.repeat(5 - r);
}

function revFormatDate(iso) {
  if (!iso) return '';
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
  } catch (_) {
    return String(iso);
  }
}

function revWhatsAppCheck(reviewId) {
  const r = _revCache.find((x) => x.id === reviewId);
  if (!r || !r.reviewerWhatsapp) return;
  const msg = `Habari ${r.reviewerName || ''}! This is Kedirectory confirming the ${r.rating}-star review you left for ${r.businessName || 'this business'}. Could you briefly confirm you visited or bought from them? Asante!`;
  if (typeof openCustomWhatsApp === 'function') {
    openCustomWhatsApp(r.reviewerWhatsapp, msg);
    return;
  }
  window.open('https://wa.me/' + encodeURIComponent(r.reviewerWhatsapp) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

async function loadReviewsTab(statusOverride) {
  if (statusOverride) _revActiveStatus = statusOverride;
  const container = document.getElementById('content');
  if (!container) return;

  container.innerHTML = `
    <div class="card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
        <div>
          <h2 style="margin:0;">Customer Reviews</h2>
          <p style="margin:4px 0 0;color:#64748b;font-size:13px;">
            Only <strong>Approved</strong> genuine reviews appear publicly and count toward Google <code>AggregateRating</code> stars.
          </p>
        </div>
        <button type="button" class="btn" onclick="loadReviewsTab('${revEsc(_revActiveStatus)}')">↻ Refresh</button>
      </div>
      <div id="revTabsBar" class="tabs" style="margin-bottom:14px;"></div>
      <div id="revListWrap"><p style="color:#64748b;font-size:13px;margin:0;">Loading reviews...</p></div>
    </div>
  `;

  try {
    const fn = firebase.functions().httpsCallable('adminListReviews');
    const res = await fn({ status: _revActiveStatus, limit: 120 });
    const data = (res && res.data) || {};
    _revCache = Array.isArray(data.reviews) ? data.reviews : [];
    _revCounts = data.counts || { pending: 0, approved: 0, rejected: 0, total: _revCache.length };
    renderReviewsSubTabs();
    renderReviewsList();
  } catch (err) {
    const wrap = document.getElementById('revListWrap');
    if (wrap) {
      wrap.innerHTML = `<p style="color:#b91c1c;font-size:13px;">Failed to load reviews: ${revEsc(err && err.message ? err.message : err)}</p>`;
    }
  }
}

function renderReviewsSubTabs() {
  const bar = document.getElementById('revTabsBar');
  if (!bar) return;
  const tabs = [
    { key: 'pending', label: `Pending (${_revCounts.pending || 0})` },
    { key: 'approved', label: `Approved (${_revCounts.approved || 0})` },
    { key: 'rejected', label: `Rejected (${_revCounts.rejected || 0})` },
    { key: 'all', label: `All (${_revCounts.total || 0})` }
  ];
  bar.innerHTML = tabs.map((t) => `
    <button type="button" class="tab ${_revActiveStatus === t.key ? 'active' : ''}" onclick="loadReviewsTab('${t.key}')">
      ${revEsc(t.label)}
    </button>
  `).join('');
}

function renderReviewsList() {
  const wrap = document.getElementById('revListWrap');
  if (!wrap) return;
  if (!_revCache.length) {
    const emptyMsg = _revActiveStatus === 'pending'
      ? 'Zero walk-in reviews waiting for check right now!'
      : 'No reviews in this filter yet.';
    wrap.innerHTML = `<div style="padding:18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;color:#475569;font-size:14px;">${revEsc(emptyMsg)}</div>`;
    return;
  }

  wrap.innerHTML = _revCache.map((r) => {
    const isVerified = Boolean(r.verifiedBuyer);
    const badgeHtml = isVerified
      ? '<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#dcfce7;color:#166534;font-size:11px;font-weight:700;">✓ Verified Buyer</span>'
      : '<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:700;">Walk-In</span>';
    const statusColor = r.status === 'approved' ? '#166534' : (r.status === 'rejected' ? '#991b1b' : '#92400e');
    const statusBg = r.status === 'approved' ? '#f0fdf4' : (r.status === 'rejected' ? '#fef2f2' : '#fffbeb');
    const telHref = r.reviewerWhatsapp ? `tel:+${revEsc(r.reviewerWhatsapp)}` : '';

    return `
      <div style="border:1px solid #e2e8f0;border-left:4px solid ${isVerified ? '#16a34a' : (r.status === 'pending' ? '#f59e0b' : '#94a3b8')};border-radius:10px;padding:14px;margin-bottom:12px;background:#fff;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
          <div>
            <strong style="font-size:15px;color:#0f172a;">${revEsc(r.businessName || 'Business')}</strong>
            ${r.locationDisplay ? `<span style="color:#64748b;font-size:12px;"> · ${revEsc(r.locationDisplay)}</span>` : ''}
            ${r.pageUrl ? ` <a href="${revEsc(r.pageUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;color:#0066cc;">View ↗</a>` : ''}
          </div>
          <span style="padding:2px 8px;border-radius:999px;background:${statusBg};color:${statusColor};font-size:11px;font-weight:700;text-transform:uppercase;">${revEsc(r.status)}</span>
        </div>

        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px;">
          <span style="color:#d97706;font-size:16px;letter-spacing:1px;" aria-label="${revEsc(r.rating)} out of 5 stars">${revStars(r.rating)}</span>
          ${badgeHtml}
          ${r.bookingRef ? `<span style="font-size:11px;font-weight:600;padding:2px 7px;border-radius:6px;background:#e0f2fe;color:#075985;">Ref: ${revEsc(r.bookingRef)}</span>` : ''}
          <span style="font-size:12px;color:#64748b;">${revEsc(revFormatDate(r.createdAt))}</span>
        </div>

        <p style="margin:0 0 10px;font-size:14px;color:#1e293b;line-height:1.5;white-space:pre-line;">${revEsc(r.comment)}</p>

        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;background:#f8fafc;border-radius:8px;font-size:13px;margin-bottom:10px;">
          <strong>${revEsc(r.reviewerName || 'Customer')}</strong>
          ${r.reviewerPhoneDisplay ? `<span style="color:#475569;">· ${revEsc(r.reviewerPhoneDisplay)}</span>` : ''}
          ${telHref ? `<a href="${telHref}" style="padding:3px 8px;border-radius:6px;background:#e2e8f0;color:#0f172a;text-decoration:none;font-size:12px;font-weight:600;">📞 Call</a>` : ''}
          ${r.reviewerWhatsapp ? `<button type="button" onclick="revWhatsAppCheck('${revEsc(r.id)}')" style="padding:3px 9px;border-radius:6px;border:none;background:#16a34a;color:#fff;font-size:12px;font-weight:600;cursor:pointer;">💬 WhatsApp Check</button>` : ''}
        </div>

        <input type="text" id="revNote_${revEsc(r.id)}" value="${revEsc(r.adminNote || '')}" placeholder="Optional moderation note (e.g. Called — verified real customer)" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;margin-bottom:10px;">

        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${r.status !== 'approved' ? `<button type="button" id="revBtn_approve_${revEsc(r.id)}" onclick="moderateReview('${revEsc(r.id)}', 'approve')" style="padding:7px 12px;border:none;border-radius:8px;background:#16a34a;color:#fff;font-size:13px;font-weight:700;cursor:pointer;">✓ Approve &amp; Publish</button>` : ''}
          ${r.status !== 'rejected' ? `<button type="button" id="revBtn_reject_${revEsc(r.id)}" onclick="moderateReview('${revEsc(r.id)}', 'reject')" style="padding:7px 12px;border:1px solid #fecaca;border-radius:8px;background:#fef2f2;color:#b91c1c;font-size:13px;font-weight:700;cursor:pointer;">✕ Reject</button>` : ''}
          <button type="button" id="revBtn_delete_${revEsc(r.id)}" onclick="moderateReview('${revEsc(r.id)}', 'delete')" style="padding:7px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#334155;font-size:13px;font-weight:600;cursor:pointer;">🗑 Delete</button>
        </div>
      </div>
    `;
  }).join('');
}

async function moderateReview(reviewId, action) {
  if (action === 'delete' && !confirm('Delete this review permanently? This will also recalculate the business star rating.')) {
    return;
  }
  const noteEl = document.getElementById('revNote_' + reviewId);
  const adminNote = noteEl ? noteEl.value.trim() : '';
  const btn = document.getElementById('revBtn_' + action + '_' + reviewId);
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Working...';
  }
  try {
    const fn = firebase.functions().httpsCallable('adminModerateReview');
    await fn({ reviewId, action, adminNote });
    await loadReviewsTab(_revActiveStatus);
  } catch (err) {
    alert('Action failed: ' + (err && err.message ? err.message : err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = action === 'approve' ? '✓ Approve & Publish' : (action === 'reject' ? '✕ Reject' : '🗑 Delete');
    }
  }
}

window.loadReviewsTab = loadReviewsTab;
window.moderateReview = moderateReview;
window.revWhatsAppCheck = revWhatsAppCheck;