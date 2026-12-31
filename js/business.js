window._bizCache = [];

function escapeBizHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveBizCounty(locText) {
  const clean = String(locText || '').trim();
  if (!clean) return '';
  if (/\bhindi\b/i.test(clean)) return 'Lamu County';
  if (typeof lookupKenyaCounty === 'function') {
    return lookupKenyaCounty(clean) || '';
  }
  return '';
}

function autoFillBusinessCounty() {
  const locEl = document.getElementById('bizLocation');
  const countyEl = document.getElementById('bizCounty');
  if (!locEl || !countyEl) return;
  const isHindi = /\bhindi\b/i.test(locEl.value.trim());
  const detected = resolveBizCounty(locEl.value);
  if (isHindi) {
    countyEl.value = 'Lamu County';
    countyEl.dataset.autoFilled = '1';
  } else if (detected && (!countyEl.value.trim() || countyEl.dataset.autoFilled === '1')) {
    countyEl.value = detected;
    countyEl.dataset.autoFilled = '1';
  }
}

function whatsappBusinessOutreach(phone, name, docId, isVerified) {
  if (!phone) {
    alert('No Phone or WhatsApp number saved for this business.');
    return;
  }
  const claimUrl = docId
    ? `https://owners.kedirectory.co.ke/claim.html?dir=__business__&id=${encodeURIComponent(docId)}`
    : 'https://owners.kedirectory.co.ke';
  const msg = isVerified
    ? `Habari! Reaching out from Kedirectory regarding ${name || 'your business page'}.`
    : `Habari! Your business "${name || ''}" is live on Kedirectory. Claim your page free for 45 days here: ${claimUrl}`;

  if (typeof openCustomWhatsApp === 'function') {
    openCustomWhatsApp(phone, msg);
    return;
  }
  const digits = String(phone).replace(/[^0-9]/g, '');
  const wa = digits.startsWith('0') ? '254' + digits.slice(1) : digits;
  window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

function whatsappBusinessFromForm(docId) {
  const waVal = document.getElementById('bizWhatsapp')?.value.trim();
  const phoneVal = document.getElementById('bizPhone')?.value.trim();
  const nameVal = document.getElementById('bizName')?.value.trim() || 'your business';
  const isVerified = document.getElementById('bizVerified')?.value === 'true';
  whatsappBusinessOutreach(waVal || phoneVal, nameVal, docId, isVerified);
}

function applyAutoFillToBusinessForm(ext) {
  if (!ext || typeof ext !== 'object') return;
  const setIf = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== undefined && val !== null && String(val).trim() !== '') {
      el.value = String(val).trim();
    }
  };

  setIf('bizName', ext.name);
  if (ext.location) {
    setIf('bizLocation', ext.location);
    autoFillBusinessCounty();
  }
  if (ext.county) setIf('bizCounty', ext.county);
  setIf('bizCategory', ext.nicheName || ext.niche || ext.category);
  setIf('bizTagline', ext.tagline);
  setIf('bizDescription', ext.summary || ext.description);

  if (ext.phone) setIf('bizPhone', typeof formatPhoneInternational === 'function' ? formatPhoneInternational(ext.phone) : ext.phone);
  if (ext.whatsapp || ext.phone) {
    const w = ext.whatsapp || ext.phone;
    setIf('bizWhatsapp', typeof formatPhoneInternational === 'function' ? formatPhoneInternational(w) : w);
  }
  setIf('bizEmail', ext.email);
  setIf('bizWebsite', ext.website);
  if (ext.hours || ext.openingHours) {
    const hr = typeof ext.hours === 'string' ? ext.hours : (typeof ext.openingHours === 'string' ? ext.openingHours : '');
    if (hr) setIf('bizHoursWeekdays', hr);
  }
  setIf('bizDirections', ext.directions);

  const lat = ext.coordinates?.lat ?? ext.lat;
  const lng = ext.coordinates?.lng ?? ext.lng;
  if (Number.isFinite(Number(lat)) && Number(lat) !== 0) setIf('bizLat', lat);
  if (Number.isFinite(Number(lng)) && Number(lng) !== 0) setIf('bizLng', lng);

  if (ext.socialLinks && typeof ext.socialLinks === 'object') {
    setIf('bizSocialFacebook', ext.socialLinks.facebook);
    setIf('bizSocialInstagram', ext.socialLinks.instagram);
    setIf('bizSocialTwitter', ext.socialLinks.twitter);
  }

  if (!window._editingBizId) {
    updateBizSlug();
  }
}

function triggerBusinessSmartAutoFill() {
  if (typeof openSmartAutoFillModal !== 'function') {
    alert('Smart Auto-Fill helper not loaded. Refresh the page.');
    return;
  }
  openSmartAutoFillModal(applyAutoFillToBusinessForm);
}

function showBusinessList() {
  const content = document.getElementById('content');
  content.innerHTML = '<div style="display:flex; align-items:center; gap:0.75rem; margin-bottom:0.5rem;"><button class="back-button-header" onclick="goBackView()" style="display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:50%; border:1px solid #ddd; background:white; cursor:pointer; font-size:1.2rem;">←</button><h2>Business Pages</h2></div><div style="margin-bottom:1rem;"><button class="btn-primary" onclick="showCreateBusinessForm()" style="width:auto;">+ Create Business Page</button></div><div id="businessList" class="card-grid"></div>';

  // Add to navigation history
  if (typeof navigateToView === 'function') {
    navigateToView('business', null);
  }
  if (typeof updateBackButtonVisibility === 'function') {
    updateBackButtonVisibility();
  }

  if (typeof window._bizUnsub === 'function') {
    window._bizUnsub();
    window._bizUnsub = null;
  }

  window._bizUnsub = db.collection('businesses').onSnapshot((snapshot) => {
    const businesses = [];
    snapshot.forEach(doc => { businesses.push({ id: doc.id, ...doc.data() }); });
    window._bizCache = businesses;
    const container = document.getElementById('businessList');
    if (!container) return;
    if (businesses.length === 0) { container.innerHTML = '<p style="color:#666;">No business pages yet.</p>'; return; }

    container.innerHTML = businesses.map(b => {
      const safeId = escapeBizHtml(b.id);
      const isWorker = Boolean(b.createdByWorkerUid || b.workerSource === 'worker_app');
      const isNicheLoc = b.routeType === 'niche_location' && b.routeDirectory;
      const routeLabel = isNicheLoc
        ? `/${b.routeDirectory}/${b.slug || b.id}/`
        : `/business/${b.slug || b.id}/`;
      const waTarget = b.whatsapp || b.phone || b.phoneDisplay || '';

      return '<div class="card">' +
        '<div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;margin-bottom:0.4rem;">' +
          '<span class="status-badge status-' + (b.status === 'published' ? 'published' : 'draft') + '">' + escapeBizHtml(b.status || 'draft') + '</span>' +
          '<span class="status-badge ' + (b.verified ? 'status-published' : 'status-draft') + '">' + (b.verified ? '✓ Verified' : 'Unclaimed') + '</span>' +
          (b.bookingsEnabled ? '<span class="status-badge status-published" style="background:#ffedd5; color:#9a3412;">📅 Bookings On</span>' : '') +
          (isWorker ? '<span class="status-badge" style="background:#e0e7ff; color:#3730a3;">👷 Worker</span>' : '') +
          (isNicheLoc ? '<span class="status-badge" style="background:#f1f5f9; color:#334155;">Standalone Hub</span>' : '') +
        '</div>' +
        '<h3 style="margin:0.35rem 0;">' + escapeBizHtml(b.name || 'Unnamed Business') + '</h3>' +
        '<p style="color:#666;margin:0.2rem 0;">' + escapeBizHtml(b.locationDisplay || b.location || '') + (b.county ? ' • ' + escapeBizHtml(b.county) : '') + '</p>' +
        '<p style="color:#475569;font-size:0.8rem;margin:0.2rem 0;"><code>' + escapeBizHtml(routeLabel) + '</code></p>' +
        (b.tagline ? '<p style="color:#666;font-size:0.88rem;">' + escapeBizHtml(b.tagline) + '</p>' : '') +
        '<div style="display:flex; gap:0.5rem; margin-top:0.65rem; flex-wrap:wrap;">' +
          '<button class="btn-secondary" onclick="editBusiness(\'' + safeId + '\')">Edit</button>' +
          (b.status === 'draft'
            ? '<button class="btn-success" onclick="publishBusiness(\'' + safeId + '\', this)">Publish</button>'
            : '<button class="btn-secondary" onclick="unpublishBusiness(\'' + safeId + '\', this)">Unpublish</button>') +
          (waTarget
            ? '<button class="btn-success" data-phone="' + escapeBizHtml(waTarget) + '" data-name="' + escapeBizHtml(b.name || '') + '" data-id="' + safeId + '" data-verified="' + (b.verified === true ? '1' : '0') + '" onclick="whatsappBusinessOutreach(this.dataset.phone, this.dataset.name, this.dataset.id, this.dataset.verified === \'1\')">💬 WhatsApp</button>'
            : '') +
          '<button class="btn-danger" onclick="deleteBusiness(\'' + safeId + '\', this)">Delete</button>' +
        '</div>' +
      '</div>';
    }).join('');
    
    if (typeof updateBackButtonVisibility === 'function') {
      updateBackButtonVisibility();
    }
  });
}

function buildBusinessForm(data, docId) {
  const d = data || {};
  window._editingBizDoc = data ? JSON.parse(JSON.stringify(data)) : null;
  window._editingBizId = docId || '';
  window._existingBizHero = d.heroImage || d.thumbnail || '';
  window._bizProofBaseline = {
    name: d.name || '',
    tagline: d.tagline || '',
    description: d.description || d.summary || '',
    directions: d.directions || ''
  };

  const isExistingEdit = Boolean(docId);
  const isNicheLocation = d.routeType === 'niche_location';
  const isWorker = Boolean(d.createdByWorkerUid || d.workerSource === 'worker_app');
  const slugVal = isNicheLocation ? (d.slug || docId) : (docId || d.slug || '');

  const faqRows = (d.faqs || []).map((faq, idx) =>
    '<div class="faq-row">' +
      '<div class="form-group"><input value="' + escapeBizHtml(faq.question || '') + '" id="bizFaqQ' + idx + '"></div>' +
      '<div class="form-group"><textarea id="bizFaqA' + idx + '">' + escapeBizHtml(faq.answer || '') + '</textarea></div>' +
      '<button class="btn-danger" onclick="this.parentElement.remove()">X</button>' +
    '</div>'
  ).join('');

  // Add to navigation history
  if (typeof navigateToView === 'function') {
    navigateToView('business-detail', null);
  }

  const lockedRouteNotice = isNicheLocation
    ? `<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:0.85rem;color:#1e40af;">🔒 <strong>niche_location Page:</strong> Live URL <code>/${escapeBizHtml(d.routeDirectory || '')}/${escapeBizHtml(d.slug || docId)}/</code> is locked to prevent breaking SEO links.</div>`
    : (isExistingEdit ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:0.85rem;color:#334155;">🔒 Document ID / Slug <code>${escapeBizHtml(docId)}</code> is locked on edit.</div>` : '');

  const workerBadgeHtml = isWorker
    ? '<span style="background:#e0e7ff;color:#3730a3;padding:4px 10px;border-radius:999px;font-size:0.8rem;font-weight:700;">👷 Created by Marketing Worker</span>'
    : '';

  const weekdaysVal = (d.openingHours && d.openingHours.weekdays) || (typeof d.hours === 'string' ? d.hours : '') || '';

  const content = document.getElementById('content');
  content.innerHTML =
    '<div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.75rem;">' +
      '<div style="display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap;">' +
        '<button class="back-button-header" onclick="goBackView()" style="display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:50%; border:1px solid #ddd; background:white; cursor:pointer; font-size:1.2rem;">←</button>' +
        '<h2 style="margin:0;">' + (docId ? 'Edit' : 'Create') + ' Business Page</h2>' +
        workerBadgeHtml +
      '</div>' +
      '<div style="display:flex; gap:0.5rem; flex-wrap:wrap;">' +
        '<button type="button" class="btn-secondary" style="width:auto; background:#eff6ff; color:#1d4ed8; border-color:#93c5fd;" onclick="triggerBusinessSmartAutoFill()">⚡ Smart Auto-Fill (URL / Text)</button>' +
        (docId ? '<button type="button" class="btn-success" style="width:auto;" onclick="whatsappBusinessFromForm(\'' + escapeBizHtml(docId) + '\')">💬 WhatsApp Owner</button>' : '') +
      '</div>' +
    '</div>' +
    '<div class="card">' +
      lockedRouteNotice +
      '<div class="form-group"><label>Business Name *</label><input type="text" id="bizName" value="' + escapeBizHtml(d.name || '') + '"' + (isExistingEdit ? '' : ' oninput="updateBizSlug()"') + '></div>' +
      '<div style="display:flex; gap:1rem; flex-wrap:wrap;">' +
        '<div class="form-group" style="flex:1; min-width:180px;"><label>Location / Town *</label><input type="text" id="bizLocation" value="' + escapeBizHtml(d.locationDisplay || d.location || '') + '" oninput="autoFillBusinessCounty();' + (isExistingEdit ? '' : ' updateBizSlug();') + '"></div>' +
        '<div class="form-group" style="flex:1; min-width:180px;"><label>County (auto-fills from town)</label><input type="text" id="bizCounty" value="' + escapeBizHtml(d.county || resolveBizCounty(d.locationDisplay || d.location || '')) + '" placeholder="e.g., Lamu County" oninput="this.dataset.autoFilled=\'0\'"></div>' +
      '</div>' +
      '<div class="form-group"><label>URL Slug ' + (isExistingEdit ? '(locked on edit)' : '(auto-generated)') + '</label><input type="text" id="bizSlug" readonly style="background:#f5f5f5;" value="' + escapeBizHtml(slugVal) + '"></div>' +
      '<div class="form-group"><label>Verified Status</label><select id="bizVerified"><option value="false" ' + (d.verified === true ? '' : 'selected') + '>Free / Unclaimed (unverified)</option><option value="true" ' + (d.verified === true ? 'selected' : '') + '>✓ Verified</option></select></div>' +
      '<div class="form-group"><label>Online Bookings ("Book Now" Button)</label><select id="bizBookingsEnabled"><option value="false" ' + (d.bookingsEnabled === true ? '' : 'selected') + '>Disabled (Default)</option><option value="true" ' + (d.bookingsEnabled === true ? 'selected' : '') + '>Enabled (Show Book Now on Public Page)</option></select></div>' +
      '<div class="form-group"><label>Category / Niche</label><input type="text" id="bizCategory" value="' + escapeBizHtml(d.nicheDisplay || d.category || '') + '" placeholder="e.g., Nightclub, Supermarket, Gym, Salon"></div>' +
      '<div class="form-group"><label>Tagline</label><input type="text" id="bizTagline" value="' + escapeBizHtml(d.tagline || '') + '"></div>' +
      '<div class="form-group"><label>About / Summary Description</label><textarea id="bizDescription">' + escapeBizHtml(d.description || d.summary || '') + '</textarea></div>' +
      '<div class="form-group"><label>Phone Number</label><input type="text" id="bizPhone" value="' + escapeBizHtml(d.phoneDisplay || '') + '" onblur="this.value = formatPhoneInternational(this.value)"></div>' +
      '<div class="form-group"><label>WhatsApp Number</label><div style="display:flex;gap:0.5rem;flex-wrap:wrap;"><input type="text" id="bizWhatsapp" style="flex:1;min-width:180px;" value="' + escapeBizHtml(d.whatsapp || '') + '" onblur="this.value = formatPhoneInternational(this.value)"><button type="button" class="btn-success" style="width:auto;" onclick="whatsappBusinessFromForm(\'' + escapeBizHtml(docId || '') + '\')">💬 1-Tap WhatsApp</button></div></div>' +
      '<div class="form-group"><label>WhatsApp Message</label><textarea id="bizWhatsappMsg">' + escapeBizHtml(d.whatsappMessage || 'Hello, I visited your website.') + '</textarea></div>' +
      '<div style="display:flex; gap:1rem; flex-wrap:wrap;">' +
        '<div class="form-group" style="flex:1; min-width:180px;"><label>Business Email</label><input type="email" id="bizEmail" value="' + escapeBizHtml(d.email || '') + '" placeholder="info@business.co.ke"></div>' +
        '<div class="form-group" style="flex:1; min-width:180px;"><label>Website URL</label><input type="url" id="bizWebsite" value="' + escapeBizHtml(d.website || '') + '" placeholder="https://..."></div>' +
      '</div>' +
      '<div style="display:flex; gap:0.75rem; flex-wrap:wrap;">' +
        '<div class="form-group" style="flex:1; min-width:160px;"><label>Facebook URL</label><input type="url" id="bizSocialFacebook" value="' + escapeBizHtml(d.socialLinks?.facebook || '') + '"></div>' +
        '<div class="form-group" style="flex:1; min-width:160px;"><label>Instagram URL</label><input type="url" id="bizSocialInstagram" value="' + escapeBizHtml(d.socialLinks?.instagram || '') + '"></div>' +
        '<div class="form-group" style="flex:1; min-width:160px;"><label>X / Twitter URL</label><input type="url" id="bizSocialTwitter" value="' + escapeBizHtml(d.socialLinks?.twitter || '') + '"></div>' +
      '</div>' +
      '<div class="form-group"><label>Services (comma separated)</label><input type="text" id="bizServices" value="' + escapeBizHtml((d.services || []).join(', ')) + '"></div>' +
      '<div class="form-group"><label>Mon-Fri / Operating Hours</label><input type="text" id="bizHoursWeekdays" value="' + escapeBizHtml(weekdaysVal) + '"></div>' +
      '<div class="form-group"><label>Saturday Hours</label><input type="text" id="bizHoursSaturday" value="' + escapeBizHtml((d.openingHours && d.openingHours.saturday) || '') + '"></div>' +
      '<div class="form-group"><label>Sunday Hours</label><input type="text" id="bizHoursSunday" value="' + escapeBizHtml((d.openingHours && d.openingHours.sunday) || '') + '"></div>' +
      '<div class="form-group"><label>Written Directions</label><textarea id="bizDirections">' + escapeBizHtml(d.directions || '') + '</textarea></div>' +
      '<div class="form-group" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:0.85rem;">' +
        '<label style="display:block;margin-bottom:0.35rem;">📍 Google Maps Link Extractor ($0 API cost)</label>' +
        '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;">' +
          '<input type="url" id="bizMapsUrl" style="flex:1;min-width:210px;" placeholder="Paste Google Maps Share Link (maps.app.goo.gl/... or full URL)">' +
          '<button type="button" class="btn-secondary" style="width:auto;" onclick="resolveGoogleMapLinkInput(\'bizMapsUrl\', \'bizLat\', \'bizLng\', \'bizName\', this)">📍 Extract Pin</button>' +
        '</div>' +
        '<small style="color:#64748b;display:block;margin-top:4px;">Google Maps → Share → Copy link → Paste here to extract Latitude &amp; Longitude.</small>' +
      '</div>' +
      '<div style="display:flex; gap:1rem; flex-wrap:wrap;">' +
        '<div class="form-group" style="flex:1; min-width:160px;"><label>Latitude</label><input type="number" id="bizLat" step="any" value="' + ((d.coordinates && d.coordinates.lat) || '') + '"></div>' +
        '<div class="form-group" style="flex:1; min-width:160px;"><label>Longitude</label><input type="number" id="bizLng" step="any" value="' + ((d.coordinates && d.coordinates.lng) || '') + '"></div>' +
      '</div>' +
      '<div class="form-group"><label>Hero / Cover Image</label><input type="file" id="bizHeroFile" accept="image/*"><div id="heroPreview">' + (window._existingBizHero ? '<img src="' + escapeBizHtml(window._existingBizHero) + '" alt="' + escapeBizHtml(d.heroImageAlt || d.thumbnailAlt || '') + '" class="image-preview">' : '') + '</div></div>' +
      '<div class="form-group"><label>Hero / Cover Alt Text</label><input type="text" id="bizHeroAlt" value="' + escapeBizHtml(d.heroImageAlt || d.thumbnailAlt || '') + '"></div>' +
      '<h3 style="margin-top:1.5rem;">Photo Gallery (Verified)</h3><div id="bizGalleryContainer"></div><button class="btn-secondary" onclick="addBizGalleryCategory()">+ Add Photo Category</button>' +
      '<h3 style="margin-top:1.5rem;">FAQs</h3><div id="bizFaqsContainer">' + faqRows + '</div><button class="btn-secondary" onclick="addBizFaqRow()">+ Add FAQ</button>' +
      '<h3 style="margin-top:1.5rem;">Blog (optional)</h3>' +
      '<div class="form-group"><label>Target Keyword</label><input type="text" id="bizBlogKeyword" value="' + escapeBizHtml(d.blogKeyword || '') + '" placeholder="e.g., best gym in Hindi"></div>' +
      '<div class="form-group"><label>Standout Feature</label><textarea id="bizBlogStandout">' + escapeBizHtml(d.blogStandout || '') + '</textarea></div>' +
      '<div class="form-group"><label>Owner Story</label><textarea id="bizBlogOwnerStory">' + escapeBizHtml(d.blogOwnerStory || d.ownerStory || '') + '</textarea></div>' +
      '<button class="btn-primary" id="btnBizGenerateBlog" onclick="generateBizBlog(\'' + escapeBizHtml(docId || '') + '\')" style="width:auto; margin-bottom:1rem;">✨ Generate Blog with AI</button>' +
      '<div class="form-group"><label>Blog Title</label><input type="text" id="bizBlogTitle" value="' + escapeBizHtml((d.blog && d.blog.title) || '') + '"></div>' +
      '<div class="form-group"><label>Blog Body</label><textarea id="bizBlogBody" style="min-height:150px;">' + escapeBizHtml((d.blog && d.blog.body) || '') + '</textarea></div>' +
      '<div style="margin-top:1.25rem; padding:0.75rem; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.65rem;"><label style="display:inline-flex; align-items:center; gap:0.45rem; font-size:0.86rem; font-weight:600; color:#334155; margin:0; cursor:pointer;"><input type="checkbox" id="bizKeepExactSpelling"> Keep my exact spelling (skip auto-correction)</label><button type="button" class="btn-secondary" style="width:auto; background:#eff6ff; color:#1d4ed8; border-color:#93c5fd;" onclick="proofreadBusinessForm(this)">✨ Proofread (Kenyan-Safe)</button></div>' +
      '<div style="display:flex; gap:1rem; margin-top:1rem; flex-wrap:wrap;"><button class="btn-secondary" onclick="goBackView()">Cancel</button><button class="btn-secondary" id="btnBizDraft" onclick="saveBusiness(\'draft\', \'' + escapeBizHtml(docId || '') + '\')">Save as Draft</button><button class="btn-primary" id="btnBizPublish" onclick="saveBusiness(\'published\', \'' + escapeBizHtml(docId || '') + '\')">Save & Publish</button></div>' +
    '</div>';

  // Update back button
  if (typeof updateBackButtonVisibility === 'function') {
    updateBackButtonVisibility();
  }

  // Load existing gallery
  if (d.gallery && d.gallery.length > 0) {
    d.gallery.forEach((cat, idx) => {
      addBizGalleryCategoryWithData(cat.category, cat.photos || [], idx);
    });
  }
  window._bizGalleryCounter = d.gallery ? d.gallery.length : 0;
}

function addBizGalleryCategoryWithData(categoryName, photos, catIdx) {
  const container = document.getElementById('bizGalleryContainer');
  const div = document.createElement('div');
  div.className = 'gallery-category';
  div.id = 'bizGalleryCat' + catIdx;
  div.style.border = '1px solid #e0e0e0';
  div.style.borderRadius = '8px';
  div.style.padding = '0.75rem';
  div.style.margin = '0.5rem 0';
  let photosHtml = '';
  (photos || []).forEach(photo => {
    photosHtml += '<img src="' + escapeBizHtml(photo.src) + '" alt="' + escapeBizHtml(photo.alt || '') + '" style="width:100px; height:75px; object-fit:cover; border-radius:4px;" data-url="' + escapeBizHtml(photo.src) + '">';
  });
  div.innerHTML = '<div style="display:flex; gap:0.5rem; align-items:center; margin-bottom:0.5rem;"><input type="text" value="' + escapeBizHtml(categoryName || '') + '" placeholder="Category name" style="flex:1; font-weight:600;"><button class="btn-danger" onclick="this.parentElement.parentElement.remove()">Remove</button></div><div class="gallery-photos" style="display:flex; flex-wrap:wrap; gap:0.5rem;">' + photosHtml + '</div><button class="btn-secondary" onclick="addBizSinglePhoto(' + catIdx + ')">+ Add Photo</button><input type="file" id="bizPhotoInput' + catIdx + '" accept="image/*" style="display:none;" onchange="uploadBizSinglePhoto(this, ' + catIdx + ')">';
  container.appendChild(div);
}

function addBizGalleryCategory() {
  const container = document.getElementById('bizGalleryContainer');
  const idx = window._bizGalleryCounter || 0;
  const div = document.createElement('div');
  div.className = 'gallery-category';
  div.id = 'bizGalleryCat' + idx;
  div.style.border = '1px solid #e0e0e0';
  div.style.borderRadius = '8px';
  div.style.padding = '0.75rem';
  div.style.margin = '0.5rem 0';
  div.innerHTML = '<div style="display:flex; gap:0.5rem; align-items:center; margin-bottom:0.5rem;"><input type="text" placeholder="Category name" style="flex:1; font-weight:600;"><button class="btn-danger" onclick="this.parentElement.parentElement.remove()">Remove</button></div><div class="gallery-photos" style="display:flex; flex-wrap:wrap; gap:0.5rem;"></div><button class="btn-secondary" onclick="addBizSinglePhoto(' + idx + ')">+ Add Photo</button><input type="file" id="bizPhotoInput' + idx + '" accept="image/*" style="display:none;" onchange="uploadBizSinglePhoto(this, ' + idx + ')">';
  container.appendChild(div);
  window._bizGalleryCounter = idx + 1;
}

function addBizSinglePhoto(catIdx) {
  document.getElementById('bizPhotoInput' + catIdx).click();
}

async function uploadBizSinglePhoto(input, catIdx) {
  const file = input.files[0];
  if (!file) return;
  const categoryDiv = document.getElementById('bizGalleryCat' + catIdx);
  if (!categoryDiv) return;
  const photosContainer = categoryDiv.querySelector('.gallery-photos');
  try {
    const imageUrl = await uploadAnyImage(file, 'business-galleries/' + Date.now() + '-' + file.name, '');
    const img = document.createElement('img');
    img.src = imageUrl;
    img.alt = '';
    img.style.width = '100px';
    img.style.height = '75px';
    img.style.objectFit = 'cover';
    img.style.borderRadius = '4px';
    img.dataset.url = imageUrl;
    photosContainer.appendChild(img);
  } catch (error) { console.error('Gallery photo upload failed:', error); }
  input.value = '';
}

function collectBizGalleryData() {
  const categories = [];
  const categoryDivs = document.querySelectorAll('#bizGalleryContainer .gallery-category');
  categoryDivs.forEach(div => {
    const categoryInput = div.querySelector('input[type="text"]');
    const categoryName = categoryInput ? categoryInput.value.trim() : '';
    const photos = [];
    const photoImgs = div.querySelectorAll('.gallery-photos img');
    photoImgs.forEach(img => { photos.push({ src: img.dataset.url || img.src, alt: img.alt || '' }); });
    if (categoryName && photos.length > 0) categories.push({ category: categoryName, photos: photos });
  });
  return categories;
}

async function generateBizBlog(slug) {
  const btn = document.getElementById('btnBizGenerateBlog');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
  try {
    const name = document.getElementById('bizName').value.trim();
    const description = document.getElementById('bizDescription').value.trim();
    const phoneDisplay = document.getElementById('bizPhone').value.trim();
    const directions = document.getElementById('bizDirections').value.trim();
    const category = document.getElementById('bizCategory').value.trim();
    const keyword = document.getElementById('bizBlogKeyword').value.trim();
    const standout = document.getElementById('bizBlogStandout').value.trim();
    const ownerStory = document.getElementById('bizBlogOwnerStory').value.trim();

    const listingData = {
      name: name, summary: description, phoneDisplay: phoneDisplay,
      directions: directions, priceCategory: category, targetKeyword: keyword,
      standoutFeature: standout, ownerStory: ownerStory
    };

    if (!name || !description || !keyword) {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Generate Blog with AI'; }
      return;
    }

    const generateFn = functions.httpsCallable('generateBlog');
    const result = await generateFn({ listingData: listingData });
    const blog = result.data;
    document.getElementById('bizBlogTitle').value = blog.title || '';
    document.getElementById('bizBlogBody').value = blog.body || '';
    if (btn) { btn.textContent = '✓ Generated. Click again to regenerate'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Blog with AI'; }, 2500); }
  } catch (error) {
    console.error('Blog generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Blog with AI'; }, 2500); }
  }
}

function addBizFaqRow() {
  const container = document.getElementById('bizFaqsContainer');
  const idx = container.children.length;
  const row = document.createElement('div');
  row.className = 'faq-row';
  row.innerHTML = '<div class="form-group"><input id="bizFaqQ' + idx + '" placeholder="Question"></div><div class="form-group"><textarea id="bizFaqA' + idx + '" placeholder="Answer"></textarea></div><button class="btn-danger" onclick="this.parentElement.remove()">X</button>';
  container.appendChild(row);
}

function updateBizSlug() {
  if (window._editingBizId) return;
  const name = document.getElementById('bizName').value;
  const location = document.getElementById('bizLocation').value;
  const nameSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const locationSlug = location.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  document.getElementById('bizSlug').value = 'business-' + locationSlug + '-' + nameSlug;
}

function showCreateBusinessForm() { 
  buildBusinessForm(null, ''); 
}

function editBusiness(docId) {
  db.collection('businesses').doc(docId).get().then(doc => { 
    if (doc.exists) buildBusinessForm(doc.data(), docId); 
  });
}

async function saveBusiness(status, existingDocId) {
  const btnDraft = document.getElementById('btnBizDraft');
  const btnPublish = document.getElementById('btnBizPublish');
  if (btnDraft) { btnDraft.disabled = true; btnDraft.textContent = 'Saving...'; }
  if (btnPublish) { btnPublish.disabled = true; btnPublish.textContent = 'Saving...'; }

  try {
    const base = window._editingBizDoc || {};
    const name = document.getElementById('bizName').value.trim();
    const category = document.getElementById('bizCategory').value.trim();
    const nicheSlug = base.nicheSlug || (category ? category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '');
    const bookingsEnabled = document.getElementById('bizBookingsEnabled')?.value === 'true';
    const tagline = document.getElementById('bizTagline').value.trim();
    const description = document.getElementById('bizDescription').value.trim();
    const location = document.getElementById('bizLocation').value.trim();
    const county = document.getElementById('bizCounty')?.value.trim() || resolveBizCounty(location);
    const docId = existingDocId || document.getElementById('bizSlug').value;
    const verified = document.getElementById('bizVerified').value === 'true';
    const phoneDisplay = document.getElementById('bizPhone').value.trim();
    const phone = formatPhoneInternational(phoneDisplay);
    const whatsapp = formatPhoneInternational(document.getElementById('bizWhatsapp').value.trim()) || phone;
    const whatsappMessage = document.getElementById('bizWhatsappMsg').value.trim();
    const email = document.getElementById('bizEmail')?.value.trim() || '';
    const website = document.getElementById('bizWebsite')?.value.trim() || '';
    const socialLinks = {
      facebook: document.getElementById('bizSocialFacebook')?.value.trim() || '',
      instagram: document.getElementById('bizSocialInstagram')?.value.trim() || '',
      twitter: document.getElementById('bizSocialTwitter')?.value.trim() || ''
    };
    const servicesRaw = document.getElementById('bizServices').value.trim();
    const services = servicesRaw ? servicesRaw.split(',').map(s => s.trim()).filter(s => s) : [];
    const hoursWeekdays = document.getElementById('bizHoursWeekdays').value.trim();
    const hoursSaturday = document.getElementById('bizHoursSaturday').value.trim();
    const hoursSunday = document.getElementById('bizHoursSunday').value.trim();
    const directions = document.getElementById('bizDirections').value.trim();
    const lat = parseFloat(document.getElementById('bizLat').value) || 0;
    const lng = parseFloat(document.getElementById('bizLng').value) || 0;
    const heroAlt = document.getElementById('bizHeroAlt').value.trim();
    const heroFile = document.getElementById('bizHeroFile').files[0];
    const blogTitle = document.getElementById('bizBlogTitle').value.trim();
    const blogBody = document.getElementById('bizBlogBody').value.trim();
    const blogKeyword = document.getElementById('bizBlogKeyword').value.trim();
    const blogStandout = document.getElementById('bizBlogStandout').value.trim();
    const blogOwnerStory = document.getElementById('bizBlogOwnerStory').value.trim();
    const gallery = collectBizGalleryData();

    const faqs = [];
    const faqContainer = document.getElementById('bizFaqsContainer');
    if (faqContainer) {
      const rows = faqContainer.querySelectorAll('.faq-row');
      rows.forEach(row => {
        const q = row.querySelector('input')?.value?.trim();
        const a = row.querySelector('textarea')?.value?.trim();
        if (q && a) faqs.push({ question: q, answer: a });
      });
    }

    if (!name || !location || !docId) {
      if (btnDraft) { btnDraft.disabled = false; btnDraft.textContent = 'Save as Draft'; }
      if (btnPublish) { btnPublish.disabled = false; btnPublish.textContent = 'Save & Publish'; }
      return;
    }

    const now = new Date().toISOString();
    const docRef = db.collection('businesses').doc(docId);

    const data = {
      name: name,
      category: category || base.category || '',
      nicheDisplay: category || base.nicheDisplay || base.category || '',
      nicheSlug: nicheSlug,
      bookingsEnabled: bookingsEnabled,
      tagline: tagline,
      description: description,
      summary: description,
      location: location,
      locationDisplay: location,
      locationSlug: base.locationSlug || location.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      county: county,
      verified: verified,
      phone: phone,
      phoneDisplay: phoneDisplay,
      whatsapp: whatsapp,
      whatsappMessage: whatsappMessage,
      email: email,
      website: website,
      socialLinks: socialLinks,
      services: services,
      hours: hoursWeekdays || base.hours || '',
      openingHours: { weekdays: hoursWeekdays, saturday: hoursSaturday, sunday: hoursSunday },
      directions: directions,
      coordinates: { lat: lat, lng: lng },
      heroImage: base.heroImage || window._existingBizHero || '',
      heroImageAlt: heroAlt,
      thumbnail: base.thumbnail || window._existingBizHero || '',
      thumbnailAlt: heroAlt,
      photos: base.photos || [],
      gallery: gallery,
      faqs: faqs,
      blogKeyword: blogKeyword,
      blogStandout: blogStandout,
      blogOwnerStory: blogOwnerStory,
      blog: {
        ...(base.blog || {}),
        title: blogTitle,
        body: blogBody,
        lastModified: now
      },
      status: status,
      lastEditedAt: now
    };

    if (!existingDocId) {
      data.id = docId;
      data.slug = docId;
      data.createdAt = now;
    } else if (base.slug) {
      data.slug = base.slug;
    }

    if (heroFile) {
      try {
        const imageUrl = await uploadBusinessHero(heroFile, docId);
        data.heroImage = imageUrl;
        data.thumbnail = imageUrl;
        data.thumbnailStatus = 'ready';
      } catch (error) { console.error('Upload failed:', error); }
    }

    await docRef.set(data, { merge: true });

    if (bookingsEnabled && nicheSlug && typeof ensureNicheBookingFields === 'function') {
      await ensureNicheBookingFields(nicheSlug, category || base.nicheDisplay || nicheSlug, null, false);
    }

    showBusinessList();
  } catch (error) {
    console.error('Save failed:', error);
    if (btnDraft) { btnDraft.disabled = false; btnDraft.textContent = 'Save as Draft'; }
    if (btnPublish) { btnPublish.disabled = false; btnPublish.textContent = 'Save & Publish'; }
  }
}

function publishBusiness(slug, btnEl) {
  const btn = btnEl || (typeof event !== 'undefined' ? event.target : null);
  if (btn) { btn.disabled = true; btn.textContent = 'Publishing...'; }
  db.collection('businesses').doc(slug).update({ status: 'published', lastEditedAt: new Date().toISOString() })
    .then(() => showBusinessList())
    .catch(error => { console.error(error); if (btn) { btn.disabled = false; btn.textContent = 'Publish'; } });
}

function unpublishBusiness(slug, btnEl) {
  const btn = btnEl || (typeof event !== 'undefined' ? event.target : null);
  if (btn) { btn.disabled = true; btn.textContent = 'Unpublishing...'; }
  db.collection('businesses').doc(slug).update({ status: 'draft', lastEditedAt: new Date().toISOString() })
    .then(() => showBusinessList())
    .catch(error => { console.error(error); if (btn) { btn.disabled = false; btn.textContent = 'Unpublish'; } });
}

function deleteBusiness(slug, btnEl) {
  if (!confirm(`Delete business page "${slug}"?`)) return;
  const btn = btnEl || (typeof event !== 'undefined' ? event.target : null);
  if (btn) { btn.disabled = true; btn.textContent = 'Deleting...'; }
  storage.ref('businesses/' + slug).listAll().then(res => { res.items.forEach(item => item.delete()); });
  db.collection('businesses').doc(slug).delete()
    .then(() => showBusinessList())
    .catch(error => { console.error(error); if (btn) { btn.disabled = false; btn.textContent = 'Delete'; } });
}

function proofreadBusinessForm(btnEl) {
  if (typeof runKenyanProofreadForFields !== 'function') {
    alert('Proofread helper not loaded. Refresh the page.');
    return;
  }
  runKenyanProofreadForFields({
    specs: [
      { key: 'name', id: 'bizName', mode: 'title' },
      { key: 'tagline', id: 'bizTagline', mode: 'prose' },
      { key: 'description', id: 'bizDescription', mode: 'prose' },
      { key: 'directions', id: 'bizDirections', mode: 'prose' }
    ],
    keepExactCheckboxId: 'bizKeepExactSpelling',
    btnEl,
    baseline: window._bizProofBaseline || null
  });
}
window.proofreadBusinessForm = proofreadBusinessForm;