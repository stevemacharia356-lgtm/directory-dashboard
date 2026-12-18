// js/claims.js

let activeClaimsTab = 'pending';
let claimedListingsCache = [];
let claimedFilter = 'all';
let submissionsCache = [];
let directoriesListCache = [];
let submissionsFilter = 'pending';

function setClaimsHtml(elementId, html) {
  const el = document.getElementById(elementId);
  if (!el) {
    console.warn('[claims] #' + elementId + ' not in DOM — skipping render (tab not active).');
    return false;
  }
  el.innerHTML = html;
  return true;
}

function escapeClaimsHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugifySubmissionPart(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function claimsWhatsAppOutreach(phone, msg) {
  if (!phone) {
    alert('No Phone or WhatsApp number available for this record.');
    return;
  }
  if (typeof openCustomWhatsApp === 'function') {
    openCustomWhatsApp(phone, msg);
    return;
  }
  const digits = String(phone).replace(/[^0-9]/g, '');
  const wa = digits.startsWith('0') ? '254' + digits.slice(1) : digits;
  window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

function getClaimedStandingInfo(listing) {
  if (!listing || (listing.verified !== true && !listing.ownerUid)) {
    return { label: 'Unclaimed', color: '#92400e', bg: '#fef3c7', isLocked: false };
  }

  const nowMs = Date.now();
  const rawLock = listing.actionsLocked;

  if (rawLock === true) {
    return { label: '🔒 Force-Locked by Admin', color: '#b91c1c', bg: '#fee2e2', isLocked: true };
  }

  if (rawLock === false) {
    if (listing.actionsUnlockedUntil) {
      const unlockMs = new Date(listing.actionsUnlockedUntil).getTime();
      const dateStr = new Date(listing.actionsUnlockedUntil).toLocaleDateString('en-KE');
      if (Number.isFinite(unlockMs) && nowMs > unlockMs) {
        return { label: `🔒 Paid Period Expired (${dateStr})`, color: '#b91c1c', bg: '#fee2e2', isLocked: true };
      }
      return { label: `🔓 Paid & Unlocked (until ${dateStr})`, color: '#15803d', bg: '#dcfce7', isLocked: false };
    }
    return { label: '🔓 Manually Unlocked', color: '#15803d', bg: '#dcfce7', isLocked: false };
  }

  if (listing.trialEndsAt) {
    const trialMs = new Date(listing.trialEndsAt).getTime();
    const dateStr = new Date(listing.trialEndsAt).toLocaleDateString('en-KE');
    if (Number.isFinite(trialMs) && nowMs > trialMs) {
      return { label: `🔒 14-Day Trial Expired (${dateStr})`, color: '#b91c1c', bg: '#fee2e2', isLocked: true };
    }
    return { label: `⏳ Active Trial (ends ${dateStr})`, color: '#b45309', bg: '#fef3c7', isLocked: false };
  }

  return { label: '✅ Claimed & Open', color: '#15803d', bg: '#dcfce7', isLocked: false };
}

async function loadClaimsList() {
  const content = document.getElementById('content');
  if (!content) {
    console.warn('[claims] #content not found — claims list not loaded on this view.');
    return;
  }

  content.innerHTML = `
    <h2>Claims &amp; New Businesses</h2>
    <div class="tabs" style="margin-bottom: 1rem; display:flex; gap:0.5rem; flex-wrap:wrap;">
      <button class="tab ${activeClaimsTab === 'pending' ? 'active' : ''}" id="tabPendingClaims" onclick="switchClaimsTab('pending')">Pending Claims</button>
      <button class="tab ${activeClaimsTab === 'submissions' ? 'active' : ''}" id="tabNewSubmissions" onclick="switchClaimsTab('submissions')">New Businesses</button>
      <button class="tab ${activeClaimsTab === 'claimed' ? 'active' : ''}" id="tabClaimedListings" onclick="switchClaimsTab('claimed')">Claimed Listings</button>
    </div>
    <div id="claimsList"><p>Loading...</p></div>
  `;

  refreshSubmissionsBadgeCount();

  if (activeClaimsTab === 'claimed') {
    await renderClaimedListings();
  } else if (activeClaimsTab === 'submissions') {
    await renderNewSubmissions();
  } else {
    await renderPendingClaims();
  }
}

async function refreshSubmissionsBadgeCount() {
  try {
    const snap = await db.collection('listingSubmissions').where('status', '==', 'pending').get();
    const btn = document.getElementById('tabNewSubmissions');
    if (btn) {
      btn.textContent = `New Businesses (${snap.size})`;
    }
  } catch (e) {
    console.warn('Could not refresh submissions badge count:', e.message);
  }
}

function switchClaimsTab(tab) {
  activeClaimsTab = tab;
  const pendingBtn = document.getElementById('tabPendingClaims');
  const submissionsBtn = document.getElementById('tabNewSubmissions');
  const claimedBtn = document.getElementById('tabClaimedListings');
  if (pendingBtn) pendingBtn.classList.toggle('active', tab === 'pending');
  if (submissionsBtn) submissionsBtn.classList.toggle('active', tab === 'submissions');
  if (claimedBtn) claimedBtn.classList.toggle('active', tab === 'claimed');

  if (tab === 'claimed') {
    renderClaimedListings();
  } else if (tab === 'submissions') {
    renderNewSubmissions();
  } else {
    renderPendingClaims();
  }
}

// =========================================================================
// TAB 1: PENDING CLAIMS (SUPPORTS BOTH DIRECTORIES AND __business__)
// =========================================================================
async function renderPendingClaims() {
  setClaimsHtml('claimsList', '<p>Loading pending claims...</p>');

  try {
    const getClaimsFn = functions.httpsCallable('adminGetClaims');
    const result = await getClaimsFn();
    const claims = result.data.claims || [];

    const pendingTabBtn = document.getElementById('tabPendingClaims');
    if (pendingTabBtn) pendingTabBtn.textContent = `Pending Claims (${claims.length})`;

    if (claims.length === 0) {
      setClaimsHtml('claimsList', '<div class="card"><p>No pending claims at the moment.</p></div>');
      return;
    }

    let html = '<div class="claims-grid">';

    for (const claim of claims) {
      let listingName = claim.listingName || 'Unknown Listing';
      let directoryName = claim.directoryId || '';
      let ownerPhone = '';
      let isWorkerCreated = false;
      const isStandaloneBiz = claim.directoryId === '__business__';

      try {
        if (isStandaloneBiz) {
          const bizDoc = await db.collection('businesses').doc(claim.listingId).get();
          if (bizDoc.exists) {
            const b = bizDoc.data();
            listingName = b.name || listingName;
            const routePath = (b.routeType === 'niche_location' && b.routeDirectory)
              ? `/${b.routeDirectory}/${b.slug || bizDoc.id}/`
              : `/business/${b.slug || bizDoc.id}/`;
            directoryName = `Standalone Business (${b.nicheDisplay || b.category || ''} in ${b.locationDisplay || b.location || ''}) • ${routePath}`;
            ownerPhone = b.whatsapp || b.phoneDisplay || b.phone || '';
            isWorkerCreated = Boolean(b.createdByWorkerUid || b.workerSource === 'worker_app');
          } else {
            directoryName = 'Standalone Business (__business__)';
          }
        } else {
          const dirDoc = await db.collection('directories').doc(claim.directoryId).get();
          if (dirDoc.exists) {
            const dirData = dirDoc.data();
            directoryName = (dirData.nicheDisplay || '') + ' in ' + (dirData.locationDisplay || '');
            const listing = (dirData.listings || []).find(l => l.id === claim.listingId || l.slug === claim.listingId);
            if (listing) {
              listingName = listing.name || listingName;
              ownerPhone = listing.whatsapp || listing.phoneDisplay || listing.phone || '';
              isWorkerCreated = Boolean(listing.createdByWorkerUid || listing.workerSource === 'worker_app');
            }
          }
        }
      } catch (e) {
        console.error('Error fetching claim target context:', e);
      }

      const safeClaimId = escapeClaimsHtml(claim.id);
      const safeDirId = escapeClaimsHtml(claim.directoryId);
      const safeListingId = escapeClaimsHtml(claim.listingId);
      const safeOwnerUid = escapeClaimsHtml(claim.ownerUid);
      const workerBadge = isWorkerCreated
        ? '<span style="background:#e0e7ff; color:#3730a3; padding:2px 8px; border-radius:10px; font-size:0.75rem; font-weight:700; margin-left:6px;">👷 Worker Page</span>'
        : '';
      const standaloneBadge = isStandaloneBiz
        ? '<span style="background:#f1f5f9; color:#334155; padding:2px 8px; border-radius:10px; font-size:0.75rem; font-weight:600; margin-left:6px;">Standalone</span>'
        : '';

      html += `
        <div class="card" style="margin-bottom: 1rem; border-left: 4px solid #ffc107;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 1rem;">
            <div style="flex:1; min-width:220px;">
              <h3 style="margin: 0;">${escapeClaimsHtml(listingName)}${standaloneBadge}${workerBadge}</h3>
              <p style="color: #666; margin: 5px 0;">Target: ${escapeClaimsHtml(directoryName)}</p>
              <p style="margin: 5px 0;"><strong>Claimed by:</strong> ${escapeClaimsHtml(claim.ownerEmail)}</p>
              ${ownerPhone ? `<p style="margin: 5px 0; font-size:0.88rem; color:#334155;"><strong>Business Phone:</strong> ${escapeClaimsHtml(ownerPhone)}</p>` : ''}
            </div>
            <div style="display:flex; flex-direction:column; gap:6px; min-width:130px;">
              <button class="btn-primary" onclick="approveClaim('${safeClaimId}', '${safeDirId}', '${safeListingId}', '${safeOwnerUid}')">✅ Approve</button>
              ${ownerPhone ? `<button type="button" class="btn-success" data-phone="${escapeClaimsHtml(ownerPhone)}" data-name="${escapeClaimsHtml(listingName)}" onclick="claimsWhatsAppOutreach(this.dataset.phone, 'Habari! Reaching out from Kedirectory regarding your claim for ' + this.dataset.name + '.')">💬 WhatsApp</button>` : ''}
              <button class="btn-secondary" onclick="rejectClaim('${safeClaimId}')" style="background: #dc3545; color: white; border: none;">❌ Reject</button>
            </div>
          </div>
        </div>
      `;
    }

    html += '</div>';
    setClaimsHtml('claimsList', html);
  } catch (error) {
    console.error("Error loading claims:", error);
    setClaimsHtml('claimsList', '<div class="card"><p style="color: red;">Error loading claims: ' + escapeClaimsHtml(error.message) + '</p></div>');
  }
}

// =========================================================================
// TAB 2: NEW BUSINESS SUBMISSIONS (BRAIN MATCHER + APPROVAL)
// =========================================================================
async function renderNewSubmissions() {
  setClaimsHtml('claimsList', '<p>Loading new business submissions &amp; running Brain Match...</p>');

  try {
    const fn = functions.httpsCallable('adminGetListingSubmissions');
    const res = await fn();
    submissionsCache = res.data?.submissions || [];
    directoriesListCache = res.data?.directories || [];

    const pendingCount = submissionsCache.filter(s => s.status === 'pending').length;
    const tabBtn = document.getElementById('tabNewSubmissions');
    if (tabBtn) tabBtn.textContent = `New Businesses (${pendingCount})`;

    drawSubmissionsFilter();
  } catch (error) {
    console.error('Error loading submissions:', error);
    setClaimsHtml('claimsList', '<div class="card"><p style="color:red;">Error loading submissions: ' + escapeClaimsHtml(error.message) + '</p></div>');
  }
}

function setSubmissionsFilter(filter) {
  submissionsFilter = filter;
  drawSubmissionsFilter();
}

function updateSubmissionUrlPreview(subId) {
  const routeEl = document.getElementById(`subRoute_${subId}`);
  const slugEl = document.getElementById(`subSlug_${subId}`);
  const previewEl = document.getElementById(`subUrlPreview_${subId}`);
  if (!routeEl || !slugEl || !previewEl) return;

  const r = slugifySubmissionPart(routeEl.value) || 'category-town';
  const s = slugifySubmissionPart(slugEl.value) || 'business';
  previewEl.textContent = `https://kedirectory.co.ke/${r}/${s}/`;
}

function drawSubmissionsFilter() {
  const all = submissionsCache || [];
  const pendingCnt = all.filter(s => s.status === 'pending').length;
  const approvedCnt = all.filter(s => s.status === 'approved').length;
  const rejectedCnt = all.filter(s => s.status === 'rejected').length;

  const filtered = all.filter(s => {
    if (submissionsFilter === 'all') return true;
    return s.status === submissionsFilter;
  });

  let html = `
    <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
      <button class="${submissionsFilter === 'pending' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setSubmissionsFilter('pending')">Pending (${pendingCnt})</button>
      <button class="${submissionsFilter === 'approved' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setSubmissionsFilter('approved')">Approved (${approvedCnt})</button>
      <button class="${submissionsFilter === 'rejected' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setSubmissionsFilter('rejected')">Rejected (${rejectedCnt})</button>
      <button class="${submissionsFilter === 'all' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setSubmissionsFilter('all')">All (${all.length})</button>
    </div>
  `;

  if (filtered.length === 0) {
    html += '<div class="card"><p style="margin:0; color:#666;">No business submissions in this category.</p></div>';
    setClaimsHtml('claimsList', html);
    return;
  }

  for (const sub of filtered) {
    const safeId = escapeClaimsHtml(sub.id);
    const bm = sub.brainMatch || {};
    const dupes = Array.isArray(sub.duplicateWarnings) ? sub.duplicateWarnings : [];
    const createdStr = sub.createdAt ? new Date(sub.createdAt).toLocaleString('en-KE') : '';
    const statusColors = {
      pending: { border: '#f59e0b', badgeBg: '#fef3c7', badgeText: '#92400e', label: '⏳ Pending Review' },
      approved: { border: '#16a34a', badgeBg: '#dcfce7', badgeText: '#15803d', label: '✅ Approved' },
      rejected: { border: '#dc2626', badgeBg: '#fee2e2', badgeText: '#b91c1c', label: '❌ Rejected' }
    };
    const st = statusColors[sub.status] || statusColors.pending;
    const subPhone = sub.whatsapp || sub.phoneDisplay || sub.phone || '';

    let dupesHtml = '';
    if (dupes.length > 0 && sub.status === 'pending') {
      dupesHtml = `
        <div style="background:#fff7ed; border:1px solid #fdba74; border-radius:8px; padding:0.75rem; margin:0.75rem 0;">
          <strong style="color:#9a3412;">⚠️ Potential Duplicate Detected (${dupes.length})</strong>
          <ul style="margin:0.35rem 0 0 1.2rem; padding:0; font-size:0.86rem; color:#7c2d12;">
            ${dupes.map(d => `
              <li>
                <strong>${escapeClaimsHtml(d.name)}</strong> (${escapeClaimsHtml(d.location)}) — ${escapeClaimsHtml(d.matchReason)}
                ${d.url ? `• <a href="${escapeClaimsHtml(d.url)}" target="_blank" rel="noopener">View</a>` : ''}
              </li>
            `).join('')}
          </ul>
          <label style="display:inline-flex; align-items:center; gap:0.4rem; margin-top:0.5rem; font-size:0.84rem; color:#9a3412; cursor:pointer;">
            <input type="checkbox" id="subAllowDupe_${safeId}">
            Confirm this is a genuinely separate business (allow same phone if needed)
          </label>
        </div>
      `;
    }

    let actionPanelHtml = '';
    if (sub.status === 'pending') {
      const bestDir = bm.bestDirectory || null;
      const isDirRec = bm.recommendedAction === 'existing_directory' && bestDir;
      const defaultRouteDir = bm.proposedRouteDirectory || `${sub.nicheSlug || 'business'}-${sub.locationSlug || 'kenya'}`;
      const defaultBizSlug = bm.proposedBusinessSlug || slugifySubmissionPart(sub.name) || 'business';

      const dirOptionsHtml = (directoriesListCache || []).map(d => {
        const selected = bestDir && bestDir.directoryId === d.id ? 'selected' : '';
        return `<option value="${escapeClaimsHtml(d.id)}" ${selected}>${escapeClaimsHtml(d.nicheDisplay || d.directory)} in ${escapeClaimsHtml(d.locationDisplay)} (${d.listingCount} listings, ${escapeClaimsHtml(d.status)})</option>`;
      }).join('');

      actionPanelHtml = `
        <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:0.9rem; margin-top:0.85rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
            <strong style="color:#1e3a8a;">🧠 Brain Matcher Recommendation</strong>
            <span style="font-size:0.8rem; background:${isDirRec ? '#dbeafe' : '#e0e7ff'}; color:#1e40af; padding:0.2rem 0.6rem; border-radius:12px; font-weight:600;">
              ${isDirRec ? 'Add to Existing Directory' : 'Standalone Niche-Location Page'}
            </span>
          </div>
          ${isDirRec ? `
            <p style="margin:0 0 0.5rem 0; font-size:0.88rem; color:#1e40af;">
              Best Match: <strong>${escapeClaimsHtml(bestDir.nicheDisplay)} in ${escapeClaimsHtml(bestDir.locationDisplay)}</strong>
              (${bestDir.listingCount} listings • ${escapeClaimsHtml(bestDir.matchReason)} • Score ${bestDir.matchScore}/100)
            </p>
          ` : `
            <p style="margin:0 0 0.5rem 0; font-size:0.88rem; color:#3730a3;">
              No matching directory exists in <strong>${escapeClaimsHtml(sub.location)}</strong> for <strong>${escapeClaimsHtml(sub.nicheDisplay)}</strong>.
              ${bm.nicheExists ? 'Existing niche template will be used.' : 'Custom niche — <code>nicheFields</code> layout &amp; fields will auto-generate on approval.'}
            </p>
          `}

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:0.75rem; margin-top:0.65rem;">
            <div>
              <label style="display:block; font-size:0.78rem; font-weight:600; color:#334155; margin-bottom:0.25rem;">Existing Directory (for Option A)</label>
              <select id="subDir_${safeId}" style="width:100%; padding:0.45rem; border:1px solid #cbd5e1; border-radius:6px; background:white;">
                <option value="">-- Select directory --</option>
                ${dirOptionsHtml}
              </select>
            </div>
            <div>
              <label style="display:block; font-size:0.78rem; font-weight:600; color:#334155; margin-bottom:0.25rem;">Standalone Route Prefix (Option B)</label>
              <input type="text" id="subRoute_${safeId}" value="${escapeClaimsHtml(defaultRouteDir)}" oninput="updateSubmissionUrlPreview('${safeId}')" style="width:100%; padding:0.45rem; border:1px solid #cbd5e1; border-radius:6px;">
            </div>
            <div>
              <label style="display:block; font-size:0.78rem; font-weight:600; color:#334155; margin-bottom:0.25rem;">Business URL Slug</label>
              <input type="text" id="subSlug_${safeId}" value="${escapeClaimsHtml(defaultBizSlug)}" oninput="updateSubmissionUrlPreview('${safeId}')" style="width:100%; padding:0.45rem; border:1px solid #cbd5e1; border-radius:6px;">
            </div>
            <div>
              <label style="display:block; font-size:0.78rem; font-weight:600; color:#334155; margin-bottom:0.25rem;">Annual Subscription Price (KES)</label>
              <input type="number" id="subPrice_${safeId}" value="5000" min="0" style="width:100%; padding:0.45rem; border:1px solid #cbd5e1; border-radius:6px;">
            </div>
          </div>

          <div style="margin-top:0.65rem; padding:0.45rem 0.65rem; background:white; border:1px dashed #93c5fd; border-radius:6px; font-size:0.84rem;">
            <strong>Standalone URL Preview:</strong>
            <code id="subUrlPreview_${safeId}" style="color:#0f172a;">https://kedirectory.co.ke/${escapeClaimsHtml(defaultRouteDir)}/${escapeClaimsHtml(defaultBizSlug)}/</code>
            ${bm.urlConflictDetected ? '<span style="color:#b45309; font-weight:600; margin-left:0.5rem;">(Auto-suffixed to avoid collision)</span>' : ''}
          </div>

          <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.85rem;">
            <button class="btn-primary" style="width:auto;" onclick="approveSubmissionExisting('${safeId}', this)">
              ✅ Approve → Add to Existing Directory
            </button>
            <button class="btn-success" style="width:auto;" onclick="approveSubmissionStandalone('${safeId}', this)">
              🚀 Approve → Standalone Page
            </button>
            ${subPhone ? `<button type="button" class="btn-success" style="width:auto; background:#16a34a;" data-phone="${escapeClaimsHtml(subPhone)}" data-name="${escapeClaimsHtml(sub.name)}" onclick="claimsWhatsAppOutreach(this.dataset.phone, 'Habari! Reaching out from Kedirectory regarding your new business submission for ' + this.dataset.name + '.')">💬 WhatsApp Owner</button>` : ''}
            <button class="btn-danger" style="width:auto;" onclick="rejectSubmission('${safeId}', this)">
              ❌ Reject
            </button>
          </div>
        </div>
      `;
    } else if (sub.status === 'approved' && sub.approvedTarget) {
      const targetUrl = sub.approvedTarget.url ? `https://kedirectory.co.ke${sub.approvedTarget.url}` : '';
      actionPanelHtml = `
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:0.65rem; margin-top:0.75rem; font-size:0.86rem; color:#166534; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem;">
          <div>
            <strong>Approved (${escapeClaimsHtml(sub.approvedMode === 'existing_directory' ? 'Added to Directory' : 'Standalone Page')})</strong>
            ${targetUrl ? `• URL: <a href="${escapeClaimsHtml(targetUrl)}" target="_blank" rel="noopener">${escapeClaimsHtml(targetUrl)}</a>` : ''}
            ${sub.approvedBy ? `• By: ${escapeClaimsHtml(sub.approvedBy)}` : ''}
          </div>
          ${subPhone ? `<button type="button" class="btn-success" style="width:auto; padding:0.3rem 0.7rem; font-size:0.82rem;" data-phone="${escapeClaimsHtml(subPhone)}" data-name="${escapeClaimsHtml(sub.name)}" data-url="${escapeClaimsHtml(targetUrl)}" onclick="claimsWhatsAppOutreach(this.dataset.phone, 'Habari! Your business ' + this.dataset.name + ' has been approved on Kedirectory: ' + (this.dataset.url || 'https://owners.kedirectory.co.ke'))">💬 WhatsApp</button>` : ''}
        </div>
      `;
    } else if (sub.status === 'rejected') {
      actionPanelHtml = `
        <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:0.65rem; margin-top:0.75rem; font-size:0.86rem; color:#991b1b;">
          <strong>Rejected</strong> ${sub.rejectionReason ? `— Reason: ${escapeClaimsHtml(sub.rejectionReason)}` : ''}
        </div>
      `;
    }

    html += `
      <div class="card" style="margin-bottom: 1rem; border-left: 4px solid ${st.border};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem;">
          <div>
            <h3 style="margin:0;">${escapeClaimsHtml(sub.name)}</h3>
            <p style="margin:0.25rem 0; color:#475569; font-size:0.9rem;">
              <strong>${escapeClaimsHtml(sub.nicheDisplay)}</strong>
              ${sub.isCustomNiche ? '<span style="background:#ede9fe; color:#5b21b6; padding:0.1rem 0.45rem; border-radius:10px; font-size:0.75rem; font-weight:600; margin-left:0.3rem;">Custom Niche</span>' : ''}
              • ${escapeClaimsHtml(sub.location)}${sub.county ? ` (${escapeClaimsHtml(sub.county)})` : ''}
            </p>
          </div>
          <span style="background:${st.badgeBg}; color:${st.badgeText}; padding:0.25rem 0.65rem; border-radius:12px; font-size:0.8rem; font-weight:600;">${st.label}</span>
        </div>

        <div style="margin-top:0.6rem; font-size:0.88rem; color:#334155; display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.35rem 1rem;">
          <div><strong>Owner:</strong> ${escapeClaimsHtml(sub.ownerEmail || sub.ownerUid)}</div>
          <div><strong>Phone:</strong> ${escapeClaimsHtml(sub.phoneDisplay || sub.phone)}</div>
          <div><strong>WhatsApp:</strong> ${escapeClaimsHtml(sub.whatsapp || 'Same as phone')}</div>
          <div><strong>Submitted:</strong> ${escapeClaimsHtml(createdStr)}</div>
          ${sub.hours ? `<div><strong>Hours:</strong> ${escapeClaimsHtml(sub.hours)}</div>` : ''}
          ${sub.directions ? `<div><strong>Directions:</strong> ${escapeClaimsHtml(sub.directions)}</div>` : ''}
        </div>
        <p style="margin:0.55rem 0 0 0; font-size:0.88rem; color:#1e293b; background:#f8fafc; padding:0.55rem 0.7rem; border-radius:6px;">
          <strong>Summary:</strong> ${escapeClaimsHtml(sub.summary)}
        </p>
        ${dupesHtml}
        ${actionPanelHtml}
      </div>
    `;
  }

  setClaimsHtml('claimsList', html);
}

async function approveSubmissionExisting(subId, btn) {
  const dirSelect = document.getElementById(`subDir_${subId}`);
  const slugEl = document.getElementById(`subSlug_${subId}`);
  const priceEl = document.getElementById(`subPrice_${subId}`);
  const dupeCb = document.getElementById(`subAllowDupe_${subId}`);

  const targetDirectoryId = dirSelect ? dirSelect.value.trim() : '';
  if (!targetDirectoryId) {
    alert('Please select an existing directory first, or use "Approve → Standalone Page".');
    return;
  }

  const customBusinessSlug = slugEl ? slugifySubmissionPart(slugEl.value) : '';
  const annualPriceKES = priceEl ? Number(priceEl.value) : 5000;
  const allowDuplicatePhone = Boolean(dupeCb && dupeCb.checked);

  if (!confirm(`Approve and insert into directory "${targetDirectoryId}"? AI Summary, FAQs & Blog will be generated automatically.`)) {
    return;
  }

  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Approving & generating AI...';
  }

  try {
    const fn = functions.httpsCallable('adminApproveListingSubmission');
    const res = await fn({
      submissionId: subId,
      mode: 'existing_directory',
      targetDirectoryId,
      customBusinessSlug,
      annualPriceKES,
      allowDuplicatePhone
    });
    const url = res.data?.approvedTarget?.url || '';
    alert(`Approved & added to directory!\nURL: https://kedirectory.co.ke${url}\n\nRemember to run a Build in the Build Status tab to publish on kedirectory.co.ke.`);
    await renderNewSubmissions();
  } catch (err) {
    console.error('Approval failed:', err);
    alert('Approval failed: ' + err.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

async function approveSubmissionStandalone(subId, btn) {
  const routeEl = document.getElementById(`subRoute_${subId}`);
  const slugEl = document.getElementById(`subSlug_${subId}`);
  const priceEl = document.getElementById(`subPrice_${subId}`);
  const dupeCb = document.getElementById(`subAllowDupe_${subId}`);

  const customRouteDirectory = routeEl ? slugifySubmissionPart(routeEl.value) : '';
  const customBusinessSlug = slugEl ? slugifySubmissionPart(slugEl.value) : '';
  const annualPriceKES = priceEl ? Number(priceEl.value) : 5000;
  const allowDuplicatePhone = Boolean(dupeCb && dupeCb.checked);

  if (!customRouteDirectory || !customBusinessSlug) {
    alert('Route prefix and business URL slug are required.');
    return;
  }

  if (!confirm(`Approve as standalone page at:\nhttps://kedirectory.co.ke/${customRouteDirectory}/${customBusinessSlug}/\n\nAI Summary, FAQs, Blog (and custom nicheFields if needed) will be generated automatically.`)) {
    return;
  }

  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Approving & generating AI...';
  }

  try {
    const fn = functions.httpsCallable('adminApproveListingSubmission');
    const res = await fn({
      submissionId: subId,
      mode: 'standalone',
      customRouteDirectory,
      customBusinessSlug,
      annualPriceKES,
      allowDuplicatePhone
    });
    const url = res.data?.approvedTarget?.url || '';
    alert(`Approved as standalone page!\nURL: https://kedirectory.co.ke${url}\n\nRemember to run a Build in the Build Status tab to publish on kedirectory.co.ke.`);
    await renderNewSubmissions();
  } catch (err) {
    console.error('Standalone approval failed:', err);
    alert('Approval failed: ' + err.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

async function rejectSubmission(subId, btn) {
  const reason = prompt('Optional rejection reason (shown to owner, or leave blank):', '');
  if (reason === null) return;

  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Rejecting...';
  }

  try {
    const fn = functions.httpsCallable('adminRejectListingSubmission');
    await fn({ submissionId: subId, rejectionReason: reason });
    alert('Submission rejected.');
    await renderNewSubmissions();
  } catch (err) {
    console.error('Rejection failed:', err);
    alert('Failed to reject: ' + err.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

// =========================================================================
// TAB 3: CLAIMED LISTINGS (DIRECTORIES + STANDALONE BUSINESSES)
// =========================================================================
async function renderClaimedListings() {
  setClaimsHtml('claimsList', '<p>Loading claimed listings across all directories &amp; standalone pages...</p>');

  try {
    const [dirsSnap, bizSnap] = await Promise.all([
      db.collection('directories').get(),
      db.collection('businesses').get()
    ]);
    const claimed = [];

    dirsSnap.forEach(doc => {
      const dirData = doc.data();
      const dirName = (dirData.nicheDisplay || '') + ' in ' + (dirData.locationDisplay || '');
      const listings = dirData.listings || [];

      listings.forEach((listing, idx) => {
        if (listing && (listing.verified === true || listing.ownerUid)) {
          claimed.push({
            isBusiness: false,
            directoryId: doc.id,
            directoryName: dirName,
            arrayPos: idx + 1,
            totalInDir: listings.length,
            listing: listing,
            standing: getClaimedStandingInfo(listing)
          });
        }
      });
    });

    bizSnap.forEach(doc => {
      const biz = doc.data();
      if (biz && (biz.verified === true || biz.ownerUid)) {
        const isNicheLoc = biz.routeType === 'niche_location' && biz.routeDirectory;
        const pathLabel = isNicheLoc
          ? `Standalone: /${biz.routeDirectory}/${biz.slug || doc.id}/`
          : `Standalone: /business/${biz.slug || doc.id}/`;
        claimed.push({
          isBusiness: true,
          businessId: doc.id,
          directoryId: '__business__',
          directoryName: `${biz.nicheDisplay || biz.category || 'Business'} in ${biz.locationDisplay || biz.location || 'Kenya'} (${pathLabel})`,
          arrayPos: biz.directoryPosition || 100,
          totalInDir: 1,
          listing: { id: doc.id, ...biz },
          standing: getClaimedStandingInfo(biz)
        });
      }
    });

    claimedListingsCache = claimed;

    const claimedTabBtn = document.getElementById('tabClaimedListings');
    if (claimedTabBtn) claimedTabBtn.textContent = `Claimed Listings (${claimed.length})`;

    drawClaimedListingsFilter();
  } catch (error) {
    console.error('Error loading claimed listings:', error);
    setClaimsHtml('claimsList', '<div class="card"><p style="color:red;">Error loading claimed listings: ' + escapeClaimsHtml(error.message) + '</p></div>');
  }
}

function setClaimedFilter(filter) {
  claimedFilter = filter;
  drawClaimedListingsFilter();
}

function drawClaimedListingsFilter() {
  const all = claimedListingsCache || [];
  const filtered = all.filter(item => {
    if (claimedFilter === 'active') return !item.standing.isLocked;
    if (claimedFilter === 'locked') return item.standing.isLocked;
    if (claimedFilter === 'draft') return !!(item.listing && item.listing.draft);
    return true;
  });

  const activeCount = all.filter(i => !i.standing.isLocked).length;
  const lockedCount = all.filter(i => i.standing.isLocked).length;
  const draftCount = all.filter(i => !!(i.listing && i.listing.draft)).length;

  let html = `
    <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
      <button class="${claimedFilter === 'all' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setClaimedFilter('all')">All (${all.length})</button>
      <button class="${claimedFilter === 'active' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setClaimedFilter('active')">Active / Trial (${activeCount})</button>
      <button class="${claimedFilter === 'locked' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setClaimedFilter('locked')">Locked (${lockedCount})</button>
      <button class="${claimedFilter === 'draft' ? 'btn-primary' : 'btn-secondary'}" style="width:auto;" onclick="setClaimedFilter('draft')">Has Draft (${draftCount})</button>
    </div>
  `;

  if (filtered.length === 0) {
    html += '<div class="card"><p style="margin:0; color:#666;">No claimed listings match this filter.</p></div>';
    setClaimsHtml('claimsList', html);
    return;
  }

  for (const item of filtered) {
    const l = item.listing;
    const st = item.standing;
    const lid = l.id || l.slug;
    const safeDirId = escapeClaimsHtml(item.directoryId);
    const safeLid = escapeClaimsHtml(lid);
    const priceKES = (Number(l.annualPriceKES) >= 0 && l.annualPriceKES !== undefined && l.annualPriceKES !== null)
      ? Number(l.annualPriceKES)
      : 5000;
    const posDisplay = l.directoryPosition || item.arrayPos;
    const hasDraft = !!(l.draft && typeof l.draft === 'object');
    const draftCountNum = hasDraft ? Number(l.draft.editCount || 1) : 0;
    const isWorker = Boolean(l.createdByWorkerUid || l.workerSource === 'worker_app');
    const waTarget = l.whatsapp || l.phoneDisplay || l.phone || '';

    const borderColor = st.isLocked ? '#dc2626' : '#16a34a';
    const toggleBtn = st.isLocked
      ? `<button class="btn-success" style="width:auto;" onclick="toggleClaimedListingStanding('${safeDirId}', '${safeLid}', false, this)">🔓 Unlock</button>`
      : `<button class="btn-danger" style="width:auto;" onclick="toggleClaimedListingStanding('${safeDirId}', '${safeLid}', true, this)">🔒 Lock</button>`;

    const posBtn = item.isBusiness
      ? ''
      : `<button class="btn-secondary" style="width:auto;" onclick="quickSetClaimedPosition('${safeDirId}', '${safeLid}')">📍 Pos #${posDisplay}</button>`;
    const editBtn = item.isBusiness
      ? `<button class="btn-secondary" style="width:auto;" onclick="if(typeof editBusiness==='function'){if(typeof setActiveNav==='function')setActiveNav('business');editBusiness('${safeLid}');}else{navigateTo('business');}">Edit Business</button>`
      : `<button class="btn-secondary" style="width:auto;" onclick="showListingForm('${safeDirId}', '${safeLid}')">Edit / Manage</button>`;

    const waDefaultMsg = st.isLocked
      ? `Habari! Your Kedirectory plan for "${l.name || 'your business'}" (KES ${priceKES}) needs renewal to reactivate Call & WhatsApp buttons. Renew anytime at https://owners.kedirectory.co.ke`
      : `Habari! Checking in from Kedirectory regarding "${l.name || 'your business'}".`;

    html += `
      <div class="card" style="margin-bottom: 1rem; border-left: 4px solid ${borderColor};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:1rem;">
          <div style="flex:1; min-width:240px;">
            <h3 style="margin:0 0 0.25rem 0;">
              ${escapeClaimsHtml(l.name || 'Unnamed Listing')}
              ${isWorker ? '<span style="background:#e0e7ff; color:#3730a3; padding:2px 8px; border-radius:10px; font-size:0.75rem; font-weight:700; margin-left:6px;">👷 Worker</span>' : ''}
            </h3>
            <p style="color:#666; margin:4px 0;">${escapeClaimsHtml(item.directoryName)} ${item.isBusiness ? '' : `• Position #${posDisplay}`} • KES ${priceKES.toLocaleString('en-KE')}/yr</p>
            <p style="margin:6px 0;">
              <span style="display:inline-block; background:${st.bg}; color:${st.color}; padding:0.2rem 0.65rem; border-radius:12px; font-size:0.82rem; font-weight:600;">${escapeClaimsHtml(st.label)}</span>
              ${hasDraft ? `<span style="display:inline-block; background:#dbeafe; color:#1e40af; padding:0.2rem 0.65rem; border-radius:12px; font-size:0.82rem; font-weight:600; margin-left:0.35rem;">📝 ${draftCountNum} pending draft edit${draftCountNum === 1 ? '' : 's'}</span>` : ''}
            </p>
            <p style="font-size:0.8rem; color:#64748b; margin:4px 0 0 0;">Owner UID: ${escapeClaimsHtml(l.ownerUid || 'Manual verified')}</p>
          </div>
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center;">
            ${posBtn}
            <button class="btn-secondary" style="width:auto;" onclick="quickSetClaimedPrice('${safeDirId}', '${safeLid}')">💰 Price</button>
            ${waTarget ? `<button type="button" class="btn-success" style="width:auto;" data-phone="${escapeClaimsHtml(waTarget)}" data-msg="${escapeClaimsHtml(waDefaultMsg)}" onclick="claimsWhatsAppOutreach(this.dataset.phone, this.dataset.msg)">💬 WhatsApp</button>` : ''}
            ${editBtn}
            ${toggleBtn}
          </div>
        </div>
      </div>
    `;
  }

  setClaimsHtml('claimsList', html);
}

async function quickSetClaimedPrice(directoryId, listingId) {
  try {
    if (directoryId === '__business__') {
      const bizRef = db.collection('businesses').doc(listingId);
      const snap = await bizRef.get();
      if (!snap.exists) return alert('Business not found.');
      const target = snap.data();
      const currentPrice = (target.annualPriceKES !== undefined && target.annualPriceKES !== null) ? target.annualPriceKES : 5000;
      const raw = prompt(`Set Annual Subscription Price (KES) for "${target.name}"\n(Used for Owner payments — never shown on public website):`, String(currentPrice));
      if (raw === null) return;
      const newPrice = parseInt(raw.trim(), 10);
      if (isNaN(newPrice) || newPrice < 0) {
        alert('Please enter a valid number (0 or higher).');
        return;
      }
      await bizRef.update({ annualPriceKES: newPrice, lastEditedAt: new Date().toISOString() });
      await renderClaimedListings();
      return;
    }

    const docRef = db.collection('directories').doc(directoryId);
    const snap = await docRef.get();
    if (!snap.exists) return alert('Directory not found.');

    const listings = snap.data().listings || [];
    const target = listings.find(l => l.id === listingId || l.slug === listingId);
    if (!target) return alert('Listing not found.');

    const currentPrice = (target.annualPriceKES !== undefined && target.annualPriceKES !== null) ? target.annualPriceKES : 5000;
    const raw = prompt(`Set Annual Subscription Price (KES) for "${target.name}"\n(Used for Owner payments — never shown on public website):`, String(currentPrice));
    if (raw === null) return;

    const newPrice = parseInt(raw.trim(), 10);
    if (isNaN(newPrice) || newPrice < 0) {
      alert('Please enter a valid number (0 or higher).');
      return;
    }

    const now = new Date().toISOString();
    await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(docRef);
      if (!doc.exists) throw new Error('Directory not found');
      const arr = doc.data().listings || [];
      const idx = arr.findIndex(l => l.id === listingId || l.slug === listingId);
      if (idx === -1) throw new Error('Listing not found');
      arr[idx] = { ...arr[idx], annualPriceKES: newPrice, lastEditedAt: now };
      transaction.update(docRef, { listings: arr, lastEditedAt: now });
    });

    await renderClaimedListings();
  } catch (err) {
    console.error('Error setting price:', err);
    alert('Failed to update price: ' + err.message);
  }
}

async function quickSetClaimedPosition(directoryId, listingId) {
  try {
    const docRef = db.collection('directories').doc(directoryId);
    const snap = await docRef.get();
    if (!snap.exists) return alert('Directory not found.');

    const listings = snap.data().listings || [];
    const currentIdx = listings.findIndex(l => l.id === listingId || l.slug === listingId);
    if (currentIdx === -1) return alert('Listing not found.');

    const target = listings[currentIdx];
    const currentPos = target.directoryPosition || (currentIdx + 1);
    const total = listings.length;

    const raw = prompt(`Set Directory Position for "${target.name}" (1 to ${total}):\nPosition #1 appears first on kedirectory.co.ke and in AI Assistant slots.`, String(currentPos));
    if (raw === null) return;

    const newPos = parseInt(raw.trim(), 10);
    if (isNaN(newPos) || newPos < 1) {
      alert('Please enter a valid position number (1 or higher).');
      return;
    }

    const now = new Date().toISOString();
    await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(docRef);
      if (!doc.exists) throw new Error('Directory not found');
      const arr = [...(doc.data().listings || [])];
      const idx = arr.findIndex(l => l.id === listingId || l.slug === listingId);
      if (idx === -1) throw new Error('Listing not found');

      const [moved] = arr.splice(idx, 1);
      const insertIdx = Math.min(arr.length, Math.max(0, newPos - 1));
      arr.splice(insertIdx, 0, moved);

      const renumbered = arr.map((item, i) => ({
        ...item,
        directoryPosition: i + 1,
        lastEditedAt: (item.id === moved.id || item.slug === moved.slug) ? now : item.lastEditedAt
      }));

      transaction.update(docRef, { listings: renumbered, lastEditedAt: now });
    });

    try {
      const indexFn = functions.httpsCallable('rebuildSemanticIndex');
      await indexFn();
    } catch (idxErr) {
      console.warn('Semantic index rebuild warning:', idxErr);
    }

    await renderClaimedListings();
  } catch (err) {
    console.error('Error setting position:', err);
    alert('Failed to update position: ' + err.message);
  }
}

async function toggleClaimedListingStanding(directoryId, listingId, locked, btn) {
  const label = locked ? 'LOCK' : 'UNLOCK';
  if (!confirm(`${label} this listing?`)) return;

  if (btn) {
    btn.disabled = true;
    btn.textContent = locked ? 'Locking...' : 'Unlocking...';
  }

  try {
    const fn = functions.httpsCallable('adminSetListingStanding');
    await fn({
      directoryId,
      listingId,
      businessId: directoryId === '__business__' ? listingId : null,
      locked
    });
    alert(`Listing ${locked ? 'locked' : 'unlocked'}! Run a Build in Build Status tab to update kedirectory.co.ke.`);
    await renderClaimedListings();
  } catch (error) {
    console.error('Error toggling standing:', error);
    alert('Failed to update standing: ' + error.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = locked ? '🔒 Lock' : '🔓 Unlock';
    }
  }
}

async function approveClaim(claimId, directoryId, listingId, ownerUid) {
  if (!confirm("Approve this claim? The listing will be linked to their account.")) return;

  try {
    const approveFn = functions.httpsCallable('adminApproveClaim');
    await approveFn({ claimId, directoryId, listingId, ownerUid });
    
    alert("Claim approved successfully!");
    loadClaimsList(); 
  } catch (error) {
    console.error("Error approving claim:", error);
    alert("Failed to approve claim: " + error.message);
  }
}

async function rejectClaim(claimId) {
  if (!confirm("Reject this claim?")) return;
  try {
    await db.collection('claims').doc(claimId).update({ status: 'rejected', rejectedAt: new Date().toISOString() });
    alert("Claim rejected.");
    loadClaimsList();
  } catch (error) {
    console.error("Error rejecting claim:", error);
    alert("Failed to reject claim: " + error.message);
  }
}