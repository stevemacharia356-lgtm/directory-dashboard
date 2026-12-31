function escapeListingHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAdminStandingSummary(listing) {
  if (!listing) return { label: 'New Listing', color: '#64748b', bg: '#f1f5f9', isLocked: false };
  if (listing.verified !== true) return { label: 'Unclaimed (Publicly Open)', color: '#92400e', bg: '#fef3c7', isLocked: false };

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
      return { label: `🔒 45-Day Trial Expired (${dateStr})`, color: '#b91c1c', bg: '#fee2e2', isLocked: true };
    }
    return { label: `⏳ Active 45-Day Trial (ends ${dateStr})`, color: '#b45309', bg: '#fef3c7', isLocked: false };
  }

  return { label: '✅ Claimed & Open', color: '#15803d', bg: '#dcfce7', isLocked: false };
}

function buildPendingDraftHtml(directorySlug, listing) {
  if (!listing || !listing.draft || typeof listing.draft !== 'object') return '';
  const draft = listing.draft;
  const keys = Object.keys(draft).filter(k => k !== 'editedAt' && k !== 'editCount');
  const editedText = draft.editedAt ? new Date(draft.editedAt).toLocaleString('en-KE') : 'Unknown';
  const editCount = Number(draft.editCount || 1);

  const fieldsHtml = keys.map(k => {
    const v = draft[k];
    const display = (v && typeof v === 'object') ? JSON.stringify(v) : String(v || '');
    return `<div style="margin:0.35rem 0; font-size:0.88rem; border-bottom:1px dashed #cbd5e1; padding-bottom:0.3rem;"><strong>${escapeListingHtml(k)}:</strong> ${escapeListingHtml(display)}</div>`;
  }).join('');

  return `
    <div style="margin-top:1.25rem; background:#eff6ff; border:1px solid #93c5fd; border-radius:8px; padding:1rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
        <strong style="color:#1e40af;">📝 Pending Owner Draft (${editCount} edit${editCount === 1 ? '' : 's'})</strong>
        <span style="font-size:0.8rem; color:#475569;">Last edited: ${escapeListingHtml(editedText)}</span>
      </div>
      <div style="margin-bottom:0.75rem;">${fieldsHtml || '<p style="margin:0; color:#64748b;">No changed fields in draft.</p>'}</div>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button type="button" class="btn-primary" id="btnApproveDraft" onclick="handleListingDraft('${escapeListingHtml(directorySlug)}', '${escapeListingHtml(listing.id)}', 'approve')" style="width:auto;">✅ Approve Draft (Go Live + AI)</button>
        <button type="button" class="btn-danger" id="btnRejectDraft" onclick="handleListingDraft('${escapeListingHtml(directorySlug)}', '${escapeListingHtml(listing.id)}', 'reject')" style="width:auto;">❌ Reject Draft</button>
      </div>
    </div>
  `;
}

function buildOwnerStoryReadOnlyHtml(listing) {
  if (!listing) return '';
  const cleaned = (listing.ownerStory || '').trim();
  const raw = (listing.ownerStoryRaw || '').trim();
  if (!cleaned && !raw) return '';

  const cleanedAtText = listing.ownerStoryCleanedAt
    ? new Date(listing.ownerStoryCleanedAt).toLocaleString('en-KE')
    : 'Not yet cleaned';

  const rawDetailsHtml = (raw && raw !== cleaned) ? `
    <details style="margin-top:0.5rem; font-size:0.82rem; color:#475569;">
      <summary style="cursor:pointer; font-weight:600;">View original raw text</summary>
      <p style="margin:0.4rem 0 0 0; white-space:pre-wrap; background:white; padding:0.5rem; border-radius:6px; border:1px solid #e2e8f0;">${escapeListingHtml(raw)}</p>
    </details>
  ` : '';

  return `
    <div style="margin-top:1.25rem; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:1rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.4rem;">
        <strong style="color:#0f172a;">📖 Owner Story (Read-Only E-E-A-T Context)</strong>
        <span style="font-size:0.78rem; color:#64748b;">AI cleaned: ${escapeListingHtml(cleanedAtText)}</span>
      </div>
      <p style="margin:0; font-size:0.9rem; color:#334155; white-space:pre-wrap; line-height:1.5;">${escapeListingHtml(cleaned || raw)}</p>
      ${rawDetailsHtml}
    </div>
  `;
}

function applyAutoFillToListingForm(ext) {
  if (!ext || typeof ext !== 'object') return;
  const setIf = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== undefined && val !== null && String(val).trim() !== '') {
      el.value = String(val).trim();
    }
  };

  setIf('listingName', ext.name);
  setIf('listingSummary', ext.summary);
  if (ext.phone) setIf('listingPhone', typeof formatPhoneInternational === 'function' ? formatPhoneInternational(ext.phone) : ext.phone);
  if (ext.whatsapp || ext.phone) {
    const w = ext.whatsapp || ext.phone;
    setIf('listingWhatsapp', typeof formatPhoneInternational === 'function' ? formatPhoneInternational(w) : w);
  }
  setIf('listingEmail', ext.email);
  setIf('listingWebsite', ext.website);
  setIf('listingHours', ext.hours || ext.openingHours);
  setIf('listingDirections', ext.directions);

  const lat = ext.coordinates?.lat ?? ext.lat;
  const lng = ext.coordinates?.lng ?? ext.lng;
  if (Number.isFinite(Number(lat)) && Number(lat) !== 0) setIf('listingLat', lat);
  if (Number.isFinite(Number(lng)) && Number(lng) !== 0) setIf('listingLng', lng);

  if (ext.socialLinks && typeof ext.socialLinks === 'object') {
    setIf('listingSocialFacebook', ext.socialLinks.facebook);
    setIf('listingSocialInstagram', ext.socialLinks.instagram);
    setIf('listingSocialTwitter', ext.socialLinks.twitter);
  }
}

function triggerListingSmartAutoFill() {
  if (typeof openSmartAutoFillModal !== 'function') {
    alert('Smart Auto-Fill helper not loaded. Refresh the page.');
    return;
  }
  openSmartAutoFillModal(applyAutoFillToListingForm);
}

function whatsappListingFromForm(directorySlug, listingId) {
  const waVal = document.getElementById('listingWhatsapp')?.value.trim();
  const phoneVal = document.getElementById('listingPhone')?.value.trim();
  const targetPhone = waVal || phoneVal;
  if (!targetPhone) {
    alert('Enter a Phone or WhatsApp number first.');
    return;
  }
  const bizName = document.getElementById('listingName')?.value.trim() || 'your business';
  const isVerified = document.getElementById('listingVerified')?.value === 'true';
  const claimLink = listingId
    ? `https://owners.kedirectory.co.ke/claim.html?dir=${encodeURIComponent(directorySlug)}&id=${encodeURIComponent(listingId)}`
    : `https://owners.kedirectory.co.ke`;

  const msg = isVerified
    ? `Habari! Reaching out from Kedirectory regarding ${bizName}.`
    : `Habari! Your business "${bizName}" is live on Kedirectory. Claim your page free for 45 days here: ${claimLink}`;

  if (typeof openCustomWhatsApp === 'function') {
    openCustomWhatsApp(targetPhone, msg);
  } else {
    const clean = targetPhone.replace(/\D/g, '');
    window.open('https://wa.me/' + clean + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  }
}

// Show listing form for creating or editing a listing
async function showListingForm(directorySlug, listingId) {
  const doc = await db.collection('directories').doc(directorySlug).get();
  const dirData = doc.data();
  const existingListing = listingId ? (dirData.listings || []).find(l => l.id === listingId || l.slug === listingId) : null;
  
  window._dirLocation = dirData.locationDisplay || '';
  window._dirNiche = dirData.nicheDisplay || '';
  window._dirNicheSlug = (dirData.nicheSlug || dirData.niche || dirData.directory || directorySlug || '').toLowerCase().trim();

  if (typeof navigateToView === 'function') {
    navigateToView('listing-detail', null);
  }

  const standing = getAdminStandingSummary(existingListing);
  const annualPriceVal = (existingListing && existingListing.annualPriceKES !== undefined && existingListing.annualPriceKES !== null)
    ? existingListing.annualPriceKES
    : 2000;
  const positionVal = (existingListing && existingListing.directoryPosition) ? existingListing.directoryPosition : '';
  const bookingsEnabledVal = existingListing?.bookingsEnabled === true;

  const isWorkerCreated = Boolean(existingListing && (existingListing.createdByWorkerUid || existingListing.workerSource === 'worker_app'));
  const workerBadgeHtml = isWorkerCreated
    ? `<span style="background:#e0e7ff; color:#3730a3; padding:4px 10px; border-radius:999px; font-size:0.8rem; font-weight:700;">👷 Created by Marketing Worker</span>`
    : '';

  const standingSectionHtml = existingListing ? `
    <div style="margin-top:1rem; padding:1rem; border-radius:8px; background:${standing.bg}; border:1px solid #e2e8f0;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;">
        <div>
          <strong style="display:block; margin-bottom:0.2rem;">Subscription & Standing</strong>
          <span style="color:${standing.color}; font-weight:600;">${escapeListingHtml(standing.label)}</span>
        </div>
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
          <button type="button" class="btn-danger" id="btnForceLock" onclick="setListingStanding('${escapeListingHtml(directorySlug)}', '${escapeListingHtml(existingListing.id)}', true)" style="width:auto;">🔒 Lock Listing</button>
          <button type="button" class="btn-success" id="btnForceUnlock" onclick="setListingStanding('${escapeListingHtml(directorySlug)}', '${escapeListingHtml(existingListing.id)}', false)" style="width:auto;">🔓 Unlock Listing</button>
        </div>
      </div>
    </div>
    ${buildPendingDraftHtml(directorySlug, existingListing)}
    ${buildOwnerStoryReadOnlyHtml(existingListing)}
  ` : '';

  const bookingAdminSectionHtml = `
    <div style="margin-top:1.25rem; background:#fff7ed; border:1px solid #fed7aa; border-radius:8px; padding:1rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.65rem;">
        <strong style="color:#9a3412;">📅 Bookings & SMS Wallet</strong>
        <button type="button" class="btn-secondary" id="btnRegenBookingForm" onclick="regenerateNicheBookingFormAdmin('${escapeListingHtml(window._dirNicheSlug)}', '${escapeListingHtml(window._dirNiche)}')" style="width:auto; padding:0.35rem 0.75rem; font-size:0.82rem;">🔁 Regenerate Booking Form</button>
      </div>
      <div class="form-group" style="margin-bottom:0.75rem;">
        <label>Online Bookings ("Book Now" Button)</label>
        <select id="listingBookingsEnabled">
          <option value="false" ${bookingsEnabledVal ? '' : 'selected'}>Disabled (Default)</option>
          <option value="true" ${bookingsEnabledVal ? 'selected' : ''}>Enabled (Show Book Now on Public Page)</option>
        </select>
        ${!existingListing?.ownerUid ? '<small style="color:#9a3412; display:block; margin-top:4px;">Note: Public "Book Now" only displays once a listing is claimed by an owner.</small>' : ''}
      </div>
      <div id="listingWalletBox" style="background:white; border:1px solid #e2e8f0; border-radius:6px; padding:0.7rem; margin-bottom:0.75rem; font-size:0.88rem;">
        ${existingListing?.ownerUid ? 'Loading owner SMS wallet...' : '<span style="color:#64748b;">Owner SMS wallet links automatically after this listing is claimed.</span>'}
      </div>
      <div id="listingBookingPreviewBox" style="background:white; border:1px solid #e2e8f0; border-radius:6px; padding:0.7rem; font-size:0.85rem;">
        Loading AI booking form fields for ${escapeListingHtml(window._dirNiche)}...
      </div>
    </div>
  `;

  const content = document.getElementById('content');
  content.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.75rem;">
      <div style="display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap;">
        <button class="back-button-header" onclick="goBackView()" style="display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:50%; border:1px solid #ddd; background:white; cursor:pointer; font-size:1.2rem;">←</button>
        <h2 style="margin:0;">${existingListing ? 'Edit' : 'Add'} Listing - ${escapeListingHtml(dirData.nicheDisplay)} in ${escapeListingHtml(dirData.locationDisplay)}</h2>
        ${workerBadgeHtml}
      </div>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button type="button" class="btn-secondary" style="width:auto; background:#eff6ff; color:#1d4ed8; border-color:#93c5fd;" onclick="triggerListingSmartAutoFill()">⚡ Smart Auto-Fill (URL / Text)</button>
        ${existingListing ? `<button type="button" class="btn-success" style="width:auto;" onclick="whatsappListingFromForm('${escapeListingHtml(directorySlug)}', '${escapeListingHtml(existingListing.id)}')">💬 WhatsApp Owner</button>` : ''}
      </div>
    </div>
    
    <div class="card">
      <h3>Common Details</h3>
      <div class="form-group">
        <label>Business Name *</label>
        <input type="text" id="listingName" value="${escapeListingHtml(existingListing?.name || '')}">
      </div>
      <div class="form-group">
        <label>Claim Status</label>
        <select id="listingVerified">
          <option value="false" ${existingListing?.verified === true ? '' : 'selected'}>Unclaimed (Created by Kedirectory)</option>
          <option value="true" ${existingListing?.verified === true ? 'selected' : ''}>✓ Claimed by Business Owner</option>
        </select>
      </div>
      <div style="display:flex; gap:1rem; flex-wrap:wrap;">
        <div class="form-group" style="flex:1; min-width:180px;">
          <label>Annual Price (KES)</label>
          <input type="number" id="listingAnnualPrice" min="0" step="100" value="${annualPriceVal}">
        </div>
        <div class="form-group" style="flex:1; min-width:180px;">
          <label>Directory Position (optional)</label>
          <input type="number" id="listingPosition" min="1" step="1" placeholder="e.g., 1, 2, 3" value="${positionVal}">
        </div>
      </div>
      ${standingSectionHtml}
      ${bookingAdminSectionHtml}
      <div class="form-group" style="margin-top:1rem;">
        <label>Summary Description</label>
        <textarea id="listingSummary">${escapeListingHtml(existingListing?.summary || '')}</textarea>
        <button class="btn-secondary" id="btnGenSummary" onclick="generateSummary()" style="width:auto; margin-top:0.5rem;">✨ Generate Summary</button>
      </div>
      <div class="form-group">
        <label>Phone Number</label>
        <input type="text" id="listingPhone" value="${escapeListingHtml(existingListing?.phoneDisplay || '')}" onblur="this.value = formatPhoneInternational(this.value)">
      </div>
      <div class="form-group">
        <label>WhatsApp Number</label>
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center;">
          <input type="text" id="listingWhatsapp" style="flex:1; min-width:180px;" value="${escapeListingHtml(existingListing?.whatsapp || '')}" onblur="this.value = formatPhoneInternational(this.value)">
          <button type="button" class="btn-success" style="width:auto;" onclick="whatsappListingFromForm('${escapeListingHtml(directorySlug)}', '${escapeListingHtml(existingListing?.id || '')}')">💬 1-Tap WhatsApp</button>
        </div>
      </div>
      <div class="form-group">
        <label>WhatsApp Message Template</label>
        <textarea id="listingWhatsappMsg">${escapeListingHtml(existingListing?.whatsappMessage || 'Hello, I saw this on ' + dirData.nicheDisplay + ' in ' + dirData.locationDisplay + '. Is there availability?')}</textarea>
      </div>
      <div style="display:flex; gap:1rem; flex-wrap:wrap;">
        <div class="form-group" style="flex:1; min-width:180px;">
          <label>Business Email (optional)</label>
          <input type="email" id="listingEmail" value="${escapeListingHtml(existingListing?.email || '')}" placeholder="info@business.co.ke">
        </div>
        <div class="form-group" style="flex:1; min-width:180px;">
          <label>Website URL (optional)</label>
          <input type="url" id="listingWebsite" value="${escapeListingHtml(existingListing?.website || '')}" placeholder="https://...">
        </div>
      </div>
      <div class="form-group">
        <label>Operating Hours (optional)</label>
        <input type="text" id="listingHours" value="${escapeListingHtml(existingListing?.hours || existingListing?.openingHours || '')}" placeholder="e.g., Mon-Sat 8:00 AM - 6:00 PM">
      </div>
      <div style="display:flex; gap:0.75rem; flex-wrap:wrap;">
        <div class="form-group" style="flex:1; min-width:160px;">
          <label>Facebook URL</label>
          <input type="url" id="listingSocialFacebook" value="${escapeListingHtml(existingListing?.socialLinks?.facebook || '')}" placeholder="https://facebook.com/...">
        </div>
        <div class="form-group" style="flex:1; min-width:160px;">
          <label>Instagram URL</label>
          <input type="url" id="listingSocialInstagram" value="${escapeListingHtml(existingListing?.socialLinks?.instagram || '')}" placeholder="https://instagram.com/...">
        </div>
        <div class="form-group" style="flex:1; min-width:160px;">
          <label>X / Twitter URL</label>
          <input type="url" id="listingSocialTwitter" value="${escapeListingHtml(existingListing?.socialLinks?.twitter || '')}" placeholder="https://x.com/...">
        </div>
      </div>
      <div class="form-group">
        <label>Written Directions</label>
        <textarea id="listingDirections" placeholder="e.g., From the bus stop, walk 200m towards the market...">${escapeListingHtml(existingListing?.directions || '')}</textarea>
      </div>
      <div class="form-group" style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:0.85rem;">
        <label style="display:block; margin-bottom:0.35rem;">📍 Google Maps Link Extractor ($0 API cost)</label>
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
          <input type="url" id="listingMapsUrl" style="flex:1; min-width:210px;" placeholder="Paste Google Maps Share Link (maps.app.goo.gl/... or full URL)">
          <button type="button" class="btn-secondary" style="width:auto;" onclick="resolveGoogleMapLinkInput('listingMapsUrl', 'listingLat', 'listingLng', 'listingName', this)">📍 Extract Pin</button>
        </div>
        <small style="color:#64748b; display:block; margin-top:4px;">In Google Maps: Share → Copy link → Paste here to auto-fill Latitude &amp; Longitude.</small>
      </div>
      <div style="display:flex; gap:1rem; flex-wrap:wrap;">
        <div class="form-group" style="flex:1; min-width:160px;">
          <label>Latitude (Kenya: -5 to 5)</label>
          <input type="number" id="listingLat" step="any" value="${existingListing?.coordinates?.lat || ''}">
        </div>
        <div class="form-group" style="flex:1; min-width:160px;">
          <label>Longitude (Kenya: 33 to 42)</label>
          <input type="number" id="listingLng" step="any" value="${existingListing?.coordinates?.lng || ''}">
        </div>
      </div>
      <div class="form-group">
        <label>Thumbnail Photo (optional)</label>
        <input type="file" id="listingPhoto" accept="image/*">
        <div id="thumbnailPreview">${existingListing?.thumbnail ? '<img src="' + escapeListingHtml(existingListing.thumbnail) + '" alt="' + escapeListingHtml(existingListing.thumbnailAlt || '') + '" class="image-preview">' : ''}</div>
      </div>
      <div class="form-group">
        <label>Photo Alt Text</label>
        <input type="text" id="listingPhotoAlt" value="${escapeListingHtml(existingListing?.thumbnailAlt || '')}">
        <button class="btn-secondary" id="btnGenThumbnailAlt" onclick="generateThumbnailAlt()" style="width:auto; margin-top:0.5rem;">✨ Generate Alt Text</button>
      </div>

      <h3 style="margin-top:1.5rem;">${escapeListingHtml(dirData.nicheDisplay)} Specific Details</h3>
      <div id="nicheSpecificContainer"><p style="color:#666;">Loading fields...</p></div>

      <h3 style="margin-top:1.5rem;">FAQs</h3>
      <div id="listingFaqsContainer">
        ${(existingListing?.faqs || []).map((faq, idx) => '<div class="faq-row"><div class="form-group"><input value="' + escapeListingHtml(faq.question) + '" id="lfaqQ' + idx + '"></div><div class="form-group"><textarea id="lfaqA' + idx + '">' + escapeListingHtml(faq.answer) + '</textarea></div><button class="btn-danger" onclick="this.parentElement.remove()">X</button></div>').join('')}
      </div>
      <button class="btn-primary" id="btnGenerateFaqs" onclick="generateFAQsForListing('${escapeListingHtml(directorySlug)}')" style="width:auto; margin-top:0.5rem;">✨ Generate FAQs with AI</button>
      <button class="btn-secondary" onclick="addListingFaqRow()" style="margin-left:0.5rem;">+ Add FAQ</button>

      <h3 style="margin-top:1.5rem;">Blog Review</h3>
      <div class="form-group">
        <label>Target Keyword</label>
        <input type="text" id="blogKeyword" value="${escapeListingHtml(existingListing?.blogKeyword || '')}" placeholder="e.g., best bakery in Hindi">
      </div>
      <div class="form-group">
        <label>Standout Feature</label>
        <textarea id="blogStandout">${escapeListingHtml(existingListing?.blogStandout || '')}</textarea>
      </div>
      <div class="form-group">
        <label>Owner Story (Admin override)</label>
        <textarea id="blogOwnerStory">${escapeListingHtml(existingListing?.blogOwnerStory || '')}</textarea>
      </div>
      <button class="btn-primary" id="btnGenerateBlog" onclick="generateBlogForListing('${escapeListingHtml(directorySlug)}')" style="width:auto; margin-bottom:1rem;">✨ Generate Blog with AI</button>
      <div class="form-group">
        <label>Blog Title</label>
        <input type="text" id="blogTitle" value="${escapeListingHtml(existingListing?.blog?.title || '')}">
      </div>
      <div class="form-group">
        <label>Blog Excerpt</label>
        <textarea id="blogExcerpt">${escapeListingHtml(existingListing?.blog?.excerpt || '')}</textarea>
      </div>
      <div class="form-group">
        <label>Blog Body</label>
        <textarea id="blogBody" style="min-height:200px;">${escapeListingHtml(existingListing?.blog?.body || '')}</textarea>
      </div>

      <div style="margin-top:1.25rem; padding:0.75rem; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.65rem;">
        <label style="display:inline-flex; align-items:center; gap:0.45rem; font-size:0.86rem; font-weight:600; color:#334155; margin:0; cursor:pointer;">
          <input type="checkbox" id="listingKeepExactSpelling"> Keep my exact spelling (skip auto-correction)
        </label>
        <button type="button" class="btn-secondary" style="width:auto; background:#eff6ff; color:#1d4ed8; border-color:#93c5fd;" onclick="proofreadListingForm(this)">✨ Proofread (Kenyan-Safe)</button>
      </div>
      <div style="display:flex; gap:1rem; margin-top:1rem; flex-wrap:wrap;">
        <button class="btn-secondary" onclick="goBackView()">Cancel</button>
        <button class="btn-primary" id="saveListingBtn" onclick="saveListing('${escapeListingHtml(directorySlug)}', '${escapeListingHtml(listingId || '')}')">Save Listing</button>
      </div>
    </div>
  `;

  if (typeof updateBackButtonVisibility === 'function') {
    updateBackButtonVisibility();
  }

  const nicheContainer = document.getElementById('nicheSpecificContainer');
  const nicheForm = await renderNicheForm(dirData.nicheSlug, nicheContainer, existingListing?.nicheSpecific || {});
  window._nicheForm = nicheForm;
  window._existingThumbnail = existingListing?.thumbnail || '';
  window._existingThumbnailStatus = existingListing?.thumbnailStatus || 'pending';
  window._existingListingId = existingListing?.id || '';
  window._existingOwnerUid = existingListing?.ownerUid || null;
  window._existingCoOwnerUids = existingListing?.coOwnerUids || [];
  window._existingListing = existingListing ? JSON.parse(JSON.stringify(existingListing)) : null;
  window._listingProofBaseline = {
    name: existingListing?.name || '',
    summary: existingListing?.summary || '',
    directions: existingListing?.directions || '',
    hours: existingListing?.hours || existingListing?.openingHours || ''
  };

  // Load owner wallet & booking form preview asynchronously
  if (existingListing?.ownerUid) {
    loadListingWalletSummary(existingListing.ownerUid);
  }
  loadNicheBookingPreview(window._dirNicheSlug, window._dirNiche);
}

async function loadListingWalletSummary(ownerUid) {
  const box = document.getElementById('listingWalletBox');
  if (!box) return;
  try {
    const wDoc = await db.collection('wallets').doc(ownerUid).get();
    const w = wDoc.exists ? wDoc.data() : { balanceKES: 0, smsPriceKES: 1.00 };
    const bal = Number(w.balanceKES || 0).toFixed(2);
    const price = Number(w.smsPriceKES || 1.00).toFixed(2);
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
        <div>
          <strong>Owner SMS Wallet:</strong> <span style="color:${Number(bal) > 0 ? '#15803d' : '#b91c1c'}; font-weight:700;">KES ${bal}</span>
          <span style="color:#64748b; margin-left:0.5rem;">(SMS Price: KES ${price})</span>
        </div>
        <div style="display:flex; gap:0.4rem;">
          <button type="button" class="btn-secondary" style="width:auto; padding:0.25rem 0.65rem; font-size:0.8rem;" onclick="quickCreditOwnerFromListing('${escapeListingHtml(ownerUid)}', '${escapeListingHtml(w.ownerEmail || '')}', ${price})">+ Credit / Set Price</button>
        </div>
      </div>
    `;
  } catch (err) {
    box.innerHTML = '<span style="color:#64748b;">Could not load wallet summary.</span>';
  }
}

async function quickCreditOwnerFromListing(ownerUid, ownerEmail, currentPrice) {
  const amtStr = prompt('Enter KES amount to credit to this owner wallet (enter 0 to only change SMS price):', '20');
  if (amtStr === null) return;
  const amountKES = Number(amtStr);
  if (isNaN(amountKES) || amountKES < 0) {
    alert('Invalid amount.');
    return;
  }

  const priceStr = prompt('SMS Price per alert (KES):', String(currentPrice || 1));
  if (priceStr === null) return;
  const smsPriceKES = Number(priceStr);
  if (isNaN(smsPriceKES) || smsPriceKES <= 0) {
    alert('Invalid SMS price.');
    return;
  }

  try {
    const fn = functions.httpsCallable('adminAdjustWallet');
    await fn({
      ownerUid,
      ownerEmail,
      amountKES,
      mode: 'credit',
      reason: amountKES > 0 ? 'Admin starter / bonus SMS credit' : 'SMS rate update',
      smsPriceKES
    });
    alert('Wallet updated!');
    loadListingWalletSummary(ownerUid);
  } catch (err) {
    alert('Failed to update wallet: ' + err.message);
  }
}

async function loadNicheBookingPreview(nicheSlug, nicheName) {
  const box = document.getElementById('listingBookingPreviewBox');
  if (!box || !nicheSlug) return;
  try {
    const doc = await db.collection('nicheFields').doc(nicheSlug).get();
    const fields = (doc.exists && Array.isArray(doc.data().bookingFormFields)) ? doc.data().bookingFormFields : [];
    if (fields.length === 0) {
      box.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
          <span style="color:#64748b;">No AI booking form generated yet for <strong>${escapeListingHtml(nicheName)}</strong>.</span>
          <button type="button" class="btn-secondary" style="width:auto; padding:0.25rem 0.65rem; font-size:0.8rem;" onclick="regenerateNicheBookingFormAdmin('${escapeListingHtml(nicheSlug)}', '${escapeListingHtml(nicheName)}')">✨ Generate Booking Form</button>
        </div>
      `;
      return;
    }

    const listHtml = fields.map(f => {
      const opts = (f.options && f.options.length) ? ` [${f.options.join(', ')}]` : '';
      return `<li style="margin:2px 0;"><strong>${escapeListingHtml(f.label)}</strong> <span style="color:#64748b;">(${escapeListingHtml(f.inputType)}${f.required ? ', required' : ''}${escapeListingHtml(opts)})</span></li>`;
    }).join('');

    box.innerHTML = `
      <div style="font-weight:700; margin-bottom:0.35rem; color:#0f172a;">AI Booking Form Preview (Read-Only for "${escapeListingHtml(nicheName)}"):</div>
      <ul style="margin:0 0 0.35rem 1.2rem; padding:0;">${listHtml}</ul>
      <div style="font-size:0.78rem; color:#64748b;">+ Universal fields added automatically: Full Name, Phone Number, Email (optional), Notes (optional)</div>
    `;
  } catch (err) {
    box.innerHTML = '<span style="color:#64748b;">Could not load booking form preview.</span>';
  }
}

async function regenerateNicheBookingFormAdmin(nicheSlug, nicheName) {
  const btn = document.getElementById('btnRegenBookingForm');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
  try {
    if (typeof ensureNicheBookingFields === 'function') {
      await ensureNicheBookingFields(nicheSlug, nicheName, null, true);
    } else {
      const fn = functions.httpsCallable('getOrGenerateBookingForm');
      await fn({ nicheSlug, nicheName, forceRegenerate: true });
    }
    await loadNicheBookingPreview(nicheSlug, nicheName);
    alert(`Booking form fields regenerated for "${nicheName}"!`);
  } catch (err) {
    alert('Failed to regenerate booking form: ' + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔁 Regenerate Booking Form'; }
  }
}

async function setListingStanding(directorySlug, listingId, locked) {
  const actionLabel = locked ? 'LOCK' : 'UNLOCK';
  if (!confirm(`${actionLabel} this listing's contact actions? (Unsaved edits on this form will be reloaded.)`)) return;

  const lockBtn = document.getElementById('btnForceLock');
  const unlockBtn = document.getElementById('btnForceUnlock');
  if (lockBtn) lockBtn.disabled = true;
  if (unlockBtn) unlockBtn.disabled = true;

  try {
    const fn = functions.httpsCallable('adminSetListingStanding');
    await fn({ directoryId: directorySlug, listingId: listingId, locked: locked });
    alert(`Listing ${locked ? 'locked' : 'unlocked'}! Run a Build in the Build Status tab to publish to kedirectory.co.ke.`);
    showListingForm(directorySlug, listingId);
  } catch (error) {
    console.error('Standing update failed:', error);
    alert('Failed to update standing: ' + error.message);
    if (lockBtn) lockBtn.disabled = false;
    if (unlockBtn) unlockBtn.disabled = false;
  }
}

async function handleListingDraft(directorySlug, listingId, action) {
  const msg = action === 'approve'
    ? 'Approve this owner draft? Changes will be applied live and AI Summary/FAQs/Blog will regenerate if content changed.'
    : 'Reject and discard this owner draft? Live listing content will remain unchanged.';
  if (!confirm(msg)) return;

  const approveBtn = document.getElementById('btnApproveDraft');
  const rejectBtn = document.getElementById('btnRejectDraft');
  if (approveBtn) {
    approveBtn.disabled = true;
    if (action === 'approve') approveBtn.textContent = 'Approving & Running AI...';
  }
  if (rejectBtn) {
    rejectBtn.disabled = true;
    if (action === 'reject') rejectBtn.textContent = 'Rejecting...';
  }

  try {
    const fn = functions.httpsCallable('adminHandleDraft');
    const res = await fn({ directoryId: directorySlug, listingId: listingId, action: action });
    const d = res.data || {};

    if (action === 'approve') {
      try {
        const indexFn = functions.httpsCallable('rebuildSemanticIndex');
        await indexFn();
      } catch (e) {
        console.warn('Semantic index rebuild warning:', e);
      }

      alert(
        d.aiRan
          ? `Draft approved and AI updated (${(d.functionsRun || []).join(', ')})!`
          : d.quotaExceeded
            ? 'Draft approved! (Monthly AI limit reached — core fields updated.)'
            : 'Draft approved and applied to the live listing!'
      );
    } else {
      alert('Draft rejected and cleared.');
    }

    showListingForm(directorySlug, listingId);
  } catch (error) {
    console.error('Draft action failed:', error);
    alert('Draft action failed: ' + error.message);
    if (approveBtn) { approveBtn.disabled = false; approveBtn.textContent = '✅ Approve Draft (Go Live + AI)'; }
    if (rejectBtn) { rejectBtn.disabled = false; rejectBtn.textContent = '❌ Reject Draft'; }
  }
}

async function generateSummary() {
  const btn = document.getElementById('btnGenSummary');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
  try {
    const name = document.getElementById('listingName').value.trim();
    const phoneDisplay = document.getElementById('listingPhone').value.trim();
    const directions = document.getElementById('listingDirections').value.trim();
    const nicheSpecific = window._nicheForm ? window._nicheForm.getValues() : {};
    const ownerStory = (window._existingListing && window._existingListing.ownerStory) || '';
    const location = window._dirLocation || '';
    const niche = window._dirNiche || 'business';

    const nicheValues = Object.values(nicheSpecific).filter(v => 
      v !== undefined && v !== '' && v !== null && 
      !(Array.isArray(v) && v.length === 0)
    );

    if (!name) {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Generate Summary'; }
      return;
    }

    if (nicheValues.length === 0 && !directions && !phoneDisplay && !ownerStory) {
      if (btn) { btn.disabled = false; btn.textContent = 'Fill more details first'; }
      return;
    }

    const listingData = {
      name: name,
      niche: niche,
      location: location,
      phoneDisplay: phoneDisplay,
      directions: directions,
      ownerStory: ownerStory,
      nicheSpecific: nicheSpecific
    };

    const genFn = functions.httpsCallable('generateBusinessSummary');
    const result = await genFn({ listingData: listingData });
    document.getElementById('listingSummary').value = result.data.summary || '';
    if (btn) { btn.textContent = '✓ Generated'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Summary'; }, 2000); }
  } catch (error) {
    console.error('Summary generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Summary'; }, 2000); }
  }
}

async function generateBlogForListing(directorySlug) {
  const btn = document.getElementById('btnGenerateBlog');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }

  try {
    const name = document.getElementById('listingName').value.trim();
    const summary = document.getElementById('listingSummary').value.trim();
    const phoneDisplay = document.getElementById('listingPhone').value.trim();
    const directions = document.getElementById('listingDirections').value.trim();
    const nicheSpecific = window._nicheForm ? window._nicheForm.getValues() : {};
    const keyword = document.getElementById('blogKeyword').value.trim();
    const standout = document.getElementById('blogStandout').value.trim();
    const adminStory = document.getElementById('blogOwnerStory').value.trim();
    const ownerStory = adminStory || (window._existingListing && window._existingListing.ownerStory) || '';
    const location = window._dirLocation || '';
    const niche = window._dirNiche || 'business';

    const listingData = {
      name: name, summary: summary, phoneDisplay: phoneDisplay,
      directions: directions, nicheSpecific: nicheSpecific,
      targetKeyword: keyword, standoutFeature: standout, ownerStory: ownerStory,
      location: location, niche: niche, directorySlug: directorySlug
    };

    if (!name || !summary || !directions || !keyword) {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Generate Blog with AI'; }
      return;
    }

    const generateFn = functions.httpsCallable('generateBlog');
    const result = await generateFn({ listingData: listingData });
    const blog = result.data;
    document.getElementById('blogTitle').value = blog.title || '';
    document.getElementById('blogExcerpt').value = blog.excerpt || '';
    document.getElementById('blogBody').value = blog.body || '';
    if (btn) { btn.textContent = '✓ Generated. Click again to regenerate'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Blog with AI'; }, 2500); }
  } catch (error) {
    console.error('Blog generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Blog with AI'; }, 2500); }
  }
}

async function generateFAQsForListing(directorySlug) {
  const btn = document.getElementById('btnGenerateFaqs');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }

  try {
    const name = document.getElementById('listingName').value.trim();
    const summary = document.getElementById('listingSummary').value.trim();
    const phoneDisplay = document.getElementById('listingPhone').value.trim();
    const directions = document.getElementById('listingDirections').value.trim();
    const nicheSpecific = window._nicheForm ? window._nicheForm.getValues() : {};
    const ownerStory = (window._existingListing && window._existingListing.ownerStory) || '';
    const blogTitle = document.getElementById('blogTitle').value.trim();
    const blogExcerpt = document.getElementById('blogExcerpt').value.trim();
    const blogBody = document.getElementById('blogBody').value.trim();
    const location = window._dirLocation || '';
    const niche = window._dirNiche || 'business';

    if (!name) {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Generate FAQs with AI'; }
      return;
    }

    const listingData = {
      name: name, summary: summary, phoneDisplay: phoneDisplay,
      directions: directions, nicheSpecific: nicheSpecific, ownerStory: ownerStory,
      blog: { title: blogTitle || '', excerpt: blogExcerpt || '', body: blogBody || '' },
      location: location, niche: niche, directorySlug: directorySlug
    };

    const generateFn = functions.httpsCallable('generateFAQs');
    const result = await generateFn({ listingData: listingData });
    const faqs = result.data.faqs || [];

    const container = document.getElementById('listingFaqsContainer');
    if (container) {
      container.innerHTML = '';
      faqs.forEach((faq, idx) => {
        const row = document.createElement('div');
        row.className = 'faq-row';
        row.innerHTML = '<div class="form-group"><input id="lfaqQ' + idx + '" value="' + (faq.question || '').replace(/"/g, '&quot;') + '"></div><div class="form-group"><textarea id="lfaqA' + idx + '">' + (faq.answer || '') + '</textarea></div><button class="btn-danger" onclick="this.parentElement.remove()">X</button>';
        container.appendChild(row);
      });
    }

    if (btn) { btn.textContent = '✓ Generated. Click again to regenerate'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate FAQs with AI'; }, 2500); }
  } catch (error) {
    console.error('FAQ generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate FAQs with AI'; }, 2500); }
  }
}

async function generateThumbnailAlt() {
  const btn = document.getElementById('btnGenThumbnailAlt');
  const fileInput = document.getElementById('listingPhoto');
  const altInput = document.getElementById('listingPhotoAlt');

  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    alert('Please select a thumbnail photo first, then click Generate Alt Text.');
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }

  try {
    const file = fileInput.files[0];
    const { base64, mimeType } = await fileToBase64(file);
    const businessName = document.getElementById('listingName').value.trim() || 'Business';
    const niche = window._dirNiche || '';

    const genFn = functions.httpsCallable('generatePhotoAltText');
    const result = await genFn({ imageBase64: base64, mimeType: mimeType, businessName: businessName, niche: niche });
    altInput.value = result.data.altText || '';
    if (btn) { btn.textContent = '✓ Generated'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Alt Text'; }, 2000); }
  } catch (error) {
    console.error('Thumbnail alt text generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Alt Text'; }, 2000); }
  }
}

function addListingFaqRow() {
  const container = document.getElementById('listingFaqsContainer');
  const idx = container.children.length;
  const row = document.createElement('div');
  row.className = 'faq-row';
  row.innerHTML = '<div class="form-group"><input id="lfaqQ' + idx + '" placeholder="Question"></div><div class="form-group"><textarea id="lfaqA' + idx + '" placeholder="Answer"></textarea></div><button class="btn-danger" onclick="this.parentElement.remove()">X</button>';
  container.appendChild(row);
}

async function saveListing(directorySlug, listingId) {
  const btn = document.getElementById('saveListingBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

  try {
    const name = document.getElementById('listingName').value.trim();
    const verified = document.getElementById('listingVerified').value === 'true';
    const annualPriceRaw = parseInt(document.getElementById('listingAnnualPrice').value, 10);
    const annualPriceKES = (!isNaN(annualPriceRaw) && annualPriceRaw >= 0) ? annualPriceRaw : 2000;
    const positionRaw = parseInt(document.getElementById('listingPosition').value, 10);
    const directoryPosition = (!isNaN(positionRaw) && positionRaw > 0) ? positionRaw : null;
    const bookingsEnabled = document.getElementById('listingBookingsEnabled')?.value === 'true';

    const summary = document.getElementById('listingSummary').value.trim();
    const phoneDisplay = document.getElementById('listingPhone').value.trim();
    const phone = formatPhoneInternational(phoneDisplay);
    const whatsapp = formatPhoneInternational(document.getElementById('listingWhatsapp').value.trim()) || phone;
    const whatsappMessage = document.getElementById('listingWhatsappMsg').value.trim();
    const email = document.getElementById('listingEmail')?.value.trim() || '';
    const website = document.getElementById('listingWebsite')?.value.trim() || '';
    const hours = document.getElementById('listingHours')?.value.trim() || '';
    const socialLinks = {
      facebook: document.getElementById('listingSocialFacebook')?.value.trim() || '',
      instagram: document.getElementById('listingSocialInstagram')?.value.trim() || '',
      twitter: document.getElementById('listingSocialTwitter')?.value.trim() || ''
    };
    const directions = document.getElementById('listingDirections').value.trim();
    const lat = parseFloat(document.getElementById('listingLat').value) || 0;
    const lng = parseFloat(document.getElementById('listingLng').value) || 0;
    const photoAlt = document.getElementById('listingPhotoAlt').value.trim();
    const photoFile = document.getElementById('listingPhoto').files[0];
    const blogTitle = document.getElementById('blogTitle').value.trim();
    const blogExcerpt = document.getElementById('blogExcerpt').value.trim();
    const blogBody = document.getElementById('blogBody').value.trim();
    const blogKeyword = document.getElementById('blogKeyword').value.trim();
    const blogStandout = document.getElementById('blogStandout').value.trim();
    const blogOwnerStory = document.getElementById('blogOwnerStory').value.trim();

    if (!name) { if (btn) { btn.disabled = false; btn.textContent = 'Save Listing'; } return; }

    const id = listingId || Date.now().toString();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const now = new Date().toISOString();
    const existingThumbnail = window._existingThumbnail || '';

    const existingOwnerUid = window._existingOwnerUid || null;
    const existingCoOwnerUids = window._existingCoOwnerUids || [];

    const base = window._existingListing ? JSON.parse(JSON.stringify(window._existingListing)) : {};

    const listingData = Object.assign({}, base, {
      id: id, name: name, slug: slug, verified: verified,
      annualPriceKES: annualPriceKES,
      directoryPosition: directoryPosition,
      bookingsEnabled: bookingsEnabled,
      ownerUid: existingOwnerUid,
      coOwnerUids: existingCoOwnerUids,
      summary: summary, thumbnail: existingThumbnail, thumbnailAlt: photoAlt, thumbnailStatus: 'ready',
      phone: phone, phoneDisplay: phoneDisplay, whatsapp: whatsapp, whatsappMessage: whatsappMessage,
      email: email, website: website, hours: hours, socialLinks: socialLinks,
      directions: directions, coordinates: { lat: lat, lng: lng }, faqs: [],
      gallery: base.gallery || [],
      blogKeyword: blogKeyword, blogStandout: blogStandout, blogOwnerStory: blogOwnerStory,
      blog: { title: blogTitle || '', slug: (blogTitle || 'review').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), excerpt: blogExcerpt || '', body: blogBody || '', lastModified: now },
      nicheSpecific: window._nicheForm ? window._nicheForm.getValues() : {}, lastEditedAt: now
    });

    const faqContainer = document.getElementById('listingFaqsContainer');
    if (faqContainer) {
      const rows = faqContainer.querySelectorAll('.faq-row');
      rows.forEach(row => {
        const q = row.querySelector('input')?.value?.trim();
        const a = row.querySelector('textarea')?.value?.trim();
        if (q && a) listingData.faqs.push({ question: q, answer: a });
      });
    }

    const docRef = db.collection('directories').doc(directorySlug);

    if (photoFile) {
      try {
        const imageUrl = await uploadThumbnail(photoFile, directorySlug, slug);
        listingData.thumbnail = imageUrl;
        listingData.thumbnailStatus = 'ready';
      } catch (error) {
        console.error('Photo upload failed:', error);
        if (btn) { btn.disabled = false; btn.textContent = 'Save Listing'; }
        return;
      }
    }

    await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(docRef);
      if (!doc.exists) throw new Error('Directory not found');
      const data = doc.data();
      let listings = [...(data.listings || [])];
      if (listingId) {
        const index = listings.findIndex(l => l.id === listingId || l.slug === listingId);
        if (index !== -1) {
          if (!listingData.thumbnail) listingData.thumbnail = listings[index].thumbnail;
          listings[index] = listingData;
          if (directoryPosition && directoryPosition > 0) {
            const [moved] = listings.splice(index, 1);
            const insertIdx = Math.min(listings.length, Math.max(0, directoryPosition - 1));
            listings.splice(insertIdx, 0, moved);
            listings = listings.map((item, i) => ({ ...item, directoryPosition: i + 1 }));
          }
        }
      } else {
        if (directoryPosition && directoryPosition > 0) {
          const insertIdx = Math.min(listings.length, Math.max(0, directoryPosition - 1));
          listings.splice(insertIdx, 0, listingData);
          listings = listings.map((item, i) => ({ ...item, directoryPosition: i + 1 }));
        } else {
          listings.push(listingData);
        }
      }
      transaction.update(docRef, { listings: listings, lastEditedAt: now });
    });

    if (bookingsEnabled && window._dirNicheSlug && typeof ensureNicheBookingFields === 'function') {
      await ensureNicheBookingFields(window._dirNicheSlug, window._dirNiche, null, false);
    }

    try {
      const indexFn = functions.httpsCallable('rebuildSemanticIndex');
      await indexFn();
    } catch (e) {
      console.error('Index rebuild failed:', e);
    }

    editDirectory(directorySlug);
  } catch (error) {
    console.error('Save failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = 'Save Listing'; }
  }
}

function deleteListing(directorySlug, listingId) {
  db.runTransaction(async (transaction) => {
    const docRef = db.collection('directories').doc(directorySlug);
    const doc = await transaction.get(docRef);
    const data = doc.data();
    const listings = (data.listings || []).filter(l => l.id !== listingId);
    const listing = (data.listings || []).find(l => l.id === listingId);
    if (listing) {
      storage.ref('directories/' + directorySlug + '/' + listing.slug).listAll().then(res => { res.items.forEach(item => item.delete()); });
    }
    transaction.update(docRef, { listings: listings, lastEditedAt: new Date().toISOString() });
  }).then(async () => {
    try {
      const indexFn = functions.httpsCallable('rebuildSemanticIndex');
      await indexFn();
    } catch (e) {
      console.error('Index rebuild failed:', e);
    }
    editDirectory(directorySlug);
  });
}

function proofreadListingForm(btnEl) {
  if (typeof runKenyanProofreadForFields !== 'function') {
    alert('Proofread helper not loaded. Refresh the page.');
    return;
  }
  runKenyanProofreadForFields({
    specs: [
      { key: 'name', id: 'listingName', mode: 'title' },
      { key: 'summary', id: 'listingSummary', mode: 'prose' },
      { key: 'directions', id: 'listingDirections', mode: 'prose' },
      { key: 'hours', id: 'listingHours', mode: 'prose' }
    ],
    keepExactCheckboxId: 'listingKeepExactSpelling',
    btnEl,
    baseline: window._listingProofBaseline || null
  });
}
window.proofreadListingForm = proofreadListingForm;