// js/claims.js

let activeClaimsTab = 'pending';
let claimedListingsCache = [];
let claimedFilter = 'all';

// SAFE HTML SETTER (V3.3): never throws if the target element is missing.
// Returns false when the element isn't in the DOM (e.g. tab not mounted).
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
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
  // GUARD (V3.3): if the claims container isn't mounted (page loaded on
  // another tab), exit quietly instead of throwing twice.
  const content = document.getElementById('content');
  if (!content) {
    console.warn('[claims] #content not found — claims list not loaded on this view.');
    return;
  }

  content.innerHTML = `
    <h2>Claims Management</h2>
    <div class="tabs" style="margin-bottom: 1rem;">
      <button class="tab ${activeClaimsTab === 'pending' ? 'active' : ''}" id="tabPendingClaims" onclick="switchClaimsTab('pending')">Pending Claims</button>
      <button class="tab ${activeClaimsTab === 'claimed' ? 'active' : ''}" id="tabClaimedListings" onclick="switchClaimsTab('claimed')">Claimed Listings</button>
    </div>
    <div id="claimsList"><p>Loading...</p></div>
  `;

  if (activeClaimsTab === 'claimed') {
    await renderClaimedListings();
  } else {
    await renderPendingClaims();
  }
}

function switchClaimsTab(tab) {
  activeClaimsTab = tab;
  const pendingBtn = document.getElementById('tabPendingClaims');
  const claimedBtn = document.getElementById('tabClaimedListings');
  if (pendingBtn) pendingBtn.classList.toggle('active', tab === 'pending');
  if (claimedBtn) claimedBtn.classList.toggle('active', tab === 'claimed');

  if (tab === 'claimed') {
    renderClaimedListings();
  } else {
    renderPendingClaims();
  }
}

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
      let directoryName = claim.directoryId;

      try {
        const dirDoc = await db.collection('directories').doc(claim.directoryId).get();
        if (dirDoc.exists) {
          const dirData = dirDoc.data();
          directoryName = dirData.nicheDisplay + ' in ' + dirData.locationDisplay;
          const listing = (dirData.listings || []).find(l => l.id === claim.listingId || l.slug === claim.listingId);
          if (listing) listingName = listing.name;
        }
      } catch (e) {
        console.error("Error fetching directory context:", e);
      }

      const safeClaimId = escapeClaimsHtml(claim.id);
      const safeDirId = escapeClaimsHtml(claim.directoryId);
      const safeListingId = escapeClaimsHtml(claim.listingId);
      const safeOwnerUid = escapeClaimsHtml(claim.ownerUid);

      html += `
        <div class="card" style="margin-bottom: 1rem; border-left: 4px solid #ffc107;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 1rem;">
            <div>
              <h3 style="margin: 0;">${escapeClaimsHtml(listingName)}</h3>
              <p style="color: #666; margin: 5px 0;">Directory: ${escapeClaimsHtml(directoryName)}</p>
              <p style="margin: 5px 0;"><strong>Claimed by:</strong> ${escapeClaimsHtml(claim.ownerEmail)}</p>
            </div>
            <div>
              <button class="btn-primary" onclick="approveClaim('${safeClaimId}', '${safeDirId}', '${safeListingId}', '${safeOwnerUid}')">Approve</button>
              <button class="btn-secondary" onclick="rejectClaim('${safeClaimId}')" style="margin-top: 5px; background: #dc3545; color: white; border: none;">Reject</button>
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

async function renderClaimedListings() {
  setClaimsHtml('claimsList', '<p>Loading claimed listings across all directories...</p>');

  try {
    const dirsSnap = await db.collection('directories').get();
    const claimed = [];

    dirsSnap.forEach(doc => {
      const dirData = doc.data();
      const dirName = (dirData.nicheDisplay || '') + ' in ' + (dirData.locationDisplay || '');
      const listings = dirData.listings || [];

      listings.forEach((listing, idx) => {
        if (listing && (listing.verified === true || listing.ownerUid)) {
          claimed.push({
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

    const borderColor = st.isLocked ? '#dc2626' : '#16a34a';
    const toggleBtn = st.isLocked
      ? `<button class="btn-success" style="width:auto;" onclick="toggleClaimedListingStanding('${safeDirId}', '${safeLid}', false, this)">🔓 Unlock</button>`
      : `<button class="btn-danger" style="width:auto;" onclick="toggleClaimedListingStanding('${safeDirId}', '${safeLid}', true, this)">🔒 Lock</button>`;

    html += `
      <div class="card" style="margin-bottom: 1rem; border-left: 4px solid ${borderColor};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:1rem;">
          <div style="flex:1; min-width:240px;">
            <h3 style="margin:0 0 0.25rem 0;">${escapeClaimsHtml(l.name || 'Unnamed Listing')}</h3>
            <p style="color:#666; margin:4px 0;">${escapeClaimsHtml(item.directoryName)} • Position #${posDisplay} • KES ${priceKES.toLocaleString('en-KE')}/yr</p>
            <p style="margin:6px 0;">
              <span style="display:inline-block; background:${st.bg}; color:${st.color}; padding:0.2rem 0.65rem; border-radius:12px; font-size:0.82rem; font-weight:600;">${escapeClaimsHtml(st.label)}</span>
              ${hasDraft ? `<span style="display:inline-block; background:#dbeafe; color:#1e40af; padding:0.2rem 0.65rem; border-radius:12px; font-size:0.82rem; font-weight:600; margin-left:0.35rem;">📝 ${draftCountNum} pending draft edit${draftCountNum === 1 ? '' : 's'}</span>` : ''}
            </p>
            <p style="font-size:0.8rem; color:#64748b; margin:4px 0 0 0;">Owner UID: ${escapeClaimsHtml(l.ownerUid || 'Manual verified')}</p>
          </div>
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center;">
            <button class="btn-secondary" style="width:auto;" onclick="quickSetClaimedPosition('${safeDirId}', '${safeLid}')">📍 Pos #${posDisplay}</button>
            <button class="btn-secondary" style="width:auto;" onclick="quickSetClaimedPrice('${safeDirId}', '${safeLid}')">💰 Price</button>
            <button class="btn-secondary" style="width:auto;" onclick="showListingForm('${safeDirId}', '${safeLid}')">Edit / Manage</button>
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
    await fn({ directoryId, listingId, locked });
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