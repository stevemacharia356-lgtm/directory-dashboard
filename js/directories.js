// Global state
let activeTab = 'published';
window._dirOpportunitiesCache = [];

function escapeDirHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveCountyForLocation(locName) {
  const clean = String(locName || '').trim();
  if (!clean) return '';
  if (/^hindi(\s+town|\s+lamu)?$/i.test(clean)) return 'Lamu County';
  if (typeof lookupKenyaCounty === 'function') {
    return lookupKenyaCounty(clean) || '';
  }
  return '';
}

function dirQuickWhatsApp(phone, name) {
  if (!phone) return alert('No phone/WhatsApp number saved for this business.');
  const msg = `Habari! Reaching out from Kedirectory regarding ${name || 'your listing'}.`;
  if (typeof openCustomWhatsApp === 'function') {
    openCustomWhatsApp(phone, msg);
    return;
  }
  const digits = String(phone).replace(/[^0-9]/g, '');
  const wa = digits.startsWith('0') ? '254' + digits.slice(1) : digits;
  window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

// Helper function to rebuild the AI Semantic Index
async function autoRebuildIndex() {
  try {
    const indexFn = functions.httpsCallable('rebuildSemanticIndex');
    await indexFn();
    console.log('✅ Semantic index rebuilt successfully');
  } catch (error) {
    console.error('❌ Failed to rebuild semantic index:', error);
  }
}

// Load Directory Hub Opportunities (3+ standalone niche_location pages)
async function loadDirectoryOpportunities(forceRefresh) {
  const panel = document.getElementById('directoryOpportunitiesPanel');
  if (!panel) return;

  if (forceRefresh) {
    panel.innerHTML = '<div class="card" style="background:#fffbeb;border:1px solid #fde68a;margin-bottom:1rem;padding:0.85rem 1rem;"><strong>💡 Checking Directory Hub Opportunities...</strong></div>';
  }

  try {
    const fn = functions.httpsCallable('adminGetDirectoryOpportunities');
    const res = await fn({ minCount: 3 });
    const opps = (res && res.data && Array.isArray(res.data.opportunities)) ? res.data.opportunities : [];
    window._dirOpportunitiesCache = opps;
    renderDirectoryOpportunitiesPanel(opps);
  } catch (err) {
    console.warn('Directory opportunities check failed:', err && err.message ? err.message : err);
    if (forceRefresh && panel) {
      panel.innerHTML = `<div class="card" style="background:#fef2f2;border:1px solid #fecaca;margin-bottom:1rem;padding:0.85rem 1rem;">Could not check opportunities: ${escapeDirHtml(err && err.message ? err.message : err)}</div>`;
    }
  }
}

function renderDirectoryOpportunitiesPanel(opps) {
  const panel = document.getElementById('directoryOpportunitiesPanel');
  if (!panel) return;

  if (!opps || opps.length === 0) {
    panel.innerHTML = '';
    return;
  }

  const cardsHtml = opps.map((opp, idx) => {
    const bizPreview = (opp.businesses || []).slice(0, 5).map(b => escapeDirHtml(b.name)).join(', ');
    const moreCount = Math.max(0, (opp.businesses || []).length - 5);
    return `
      <div style="background:#ffffff;border:1px solid #fde68a;border-radius:10px;padding:12px;margin-top:10px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
        <div style="flex:1;min-width:220px;">
          <div style="font-weight:700;color:#0f172a;font-size:0.98rem;">
            ${escapeDirHtml(opp.nicheDisplay)} in ${escapeDirHtml(opp.locationDisplay)}
            <span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:999px;font-size:0.75rem;margin-left:6px;">${opp.count} standalone pages</span>
          </div>
          <div style="font-size:0.82rem;color:#475569;margin-top:3px;">
            Hub slug: <code>/${escapeDirHtml(opp.suggestedSlug)}/</code> ${opp.county ? `• ${escapeDirHtml(opp.county)}` : ''}
          </div>
          <div style="font-size:0.8rem;color:#64748b;margin-top:3px;">
            Businesses: ${bizPreview}${moreCount > 0 ? ` +${moreCount} more` : ''}
          </div>
        </div>
        <div>
          <button type="button" class="btn-primary" style="width:auto;background:#d97706;border-color:#d97706;" onclick="promoteDirectoryOpportunity(${idx}, this)">🚀 1-Click Promote Hub</button>
        </div>
      </div>
    `;
  }).join('');

  panel.innerHTML = `
    <div class="card" style="background:#fffbeb;border:1px solid #fcd34d;margin-bottom:1.25rem;padding:1rem;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <strong style="color:#92400e;font-size:1rem;">💡 Directory Hub Opportunities (${opps.length})</strong>
          <div style="font-size:0.84rem;color:#78350f;">3+ standalone pages share the same niche &amp; town. Promote to a Directory Hub in 1 click (AI generates description + FAQs automatically).</div>
        </div>
        <button type="button" class="btn-secondary" style="width:auto;padding:6px 12px;font-size:0.82rem;" onclick="loadDirectoryOpportunities(true)">↻ Re-scan</button>
      </div>
      ${cardsHtml}
    </div>
  `;
}

async function promoteDirectoryOpportunity(idx, btn) {
  const opp = (window._dirOpportunitiesCache || [])[idx];
  if (!opp) return;
  if (!confirm(`Promote "${opp.nicheDisplay} in ${opp.locationDisplay}" (${opp.count} standalone pages) into a published Directory Hub at /${opp.suggestedSlug}/?`)) {
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Promoting...';
  }

  try {
    const fn = functions.httpsCallable('adminPromoteDirectoryOpportunity');
    const res = await fn({
      nicheSlug: opp.nicheSlug,
      locationSlug: opp.locationSlug,
      nicheDisplay: opp.nicheDisplay,
      locationDisplay: opp.locationDisplay,
      county: opp.county || resolveCountyForLocation(opp.locationDisplay)
    });
    const msg = (res && res.data && res.data.message) || `Directory Hub /${opp.suggestedSlug}/ created!`;
    alert(msg);
    await loadDirectoryOpportunities(false);
  } catch (err) {
    console.error('Promote directory opportunity failed:', err);
    alert('Failed to promote directory: ' + (err && err.message ? err.message : err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🚀 1-Click Promote Hub';
    }
  }
}

// Load directory list with Published/Drafts tabs
function loadDirectoryList() {
  const content = document.getElementById('content');
  content.innerHTML =
    '<div class="tabs"><button class="tab ' + (activeTab === 'published' ? 'active' : '') + '" onclick="switchTab(\'published\')" id="tabPublished">Published</button><button class="tab ' + (activeTab === 'drafts' ? 'active' : '') + '" onclick="switchTab(\'drafts\')" id="tabDrafts">Drafts</button></div>' +
    '<div style="display:flex;gap:0.65rem;flex-wrap:wrap;align-items:center;margin-bottom:1rem;">' +
      '<button class="btn-primary" onclick="showCreateDirectoryForm()" style="width:auto;">+ Create New Directory</button>' +
      '<button class="btn-secondary" onclick="loadDirectoryOpportunities(true)" style="width:auto;">💡 Scan Hub Opportunities</button>' +
    '</div>' +
    '<div id="directoryOpportunitiesPanel"></div>' +
    '<div id="directoryList" class="card-grid"></div>';

  if (typeof navigateToView === 'function') {
    navigateToView('directories', null);
  }

  if (typeof window._dirUnsub === 'function') {
    window._dirUnsub();
    window._dirUnsub = null;
  }

  window._dirUnsub = db.collection('directories').onSnapshot((snapshot) => {
    const directories = [];
    snapshot.forEach(doc => { directories.push({ id: doc.id, ...doc.data() }); });
    window.allDirectories = directories;
    renderDirectoryCards(directories, activeTab);
  });

  loadDirectoryOpportunities(false);
}

function switchTab(tab) {
  activeTab = tab;
  document.getElementById('tabPublished').classList.toggle('active', tab === 'published');
  document.getElementById('tabDrafts').classList.toggle('active', tab === 'drafts');
  renderDirectoryCards(window.allDirectories || [], tab);
}

function renderDirectoryCards(directories, filter) {
  const container = document.getElementById('directoryList');
  if (!container) return;
  const filtered = directories.filter(d => { if (filter === 'published') return d.status === 'published'; return d.status === 'draft'; });
  if (filtered.length === 0) { container.innerHTML = '<p style="color:#666;">No ' + filter + ' directories yet.</p>'; return; }
  container.innerHTML = filtered.map(dir => {
    let displayTitle = dir.nicheDisplay + ' in ' + dir.locationDisplay;
    if (dir.categoryTag) displayTitle = dir.categoryTag + ' ' + dir.nicheDisplay + ' in ' + dir.locationDisplay;

    const isWorkerCreated = Boolean(dir.createdByWorkerUid || dir.workerSource === 'worker_app');
    const hasWorkerListings = Array.isArray(dir.workerUids) && dir.workerUids.length > 0;
    const workerBadge = isWorkerCreated
      ? '<span class="status-badge" style="background:#e0e7ff;color:#3730a3;">👷 Worker</span>'
      : (hasWorkerListings ? '<span class="status-badge" style="background:#eef2ff;color:#4338ca;">👷 +' + dir.workerUids.length + ' worker</span>' : '');
    const promotedBadge = dir.promotedFromStandalone
      ? '<span class="status-badge" style="background:#fef3c7;color:#92400e;">🚀 Promoted Hub</span>'
      : '';

    const safeId = escapeDirHtml(dir.id);
    return '<div class="card"><div style="display:flex; justify-content:space-between; align-items:start; gap:6px; flex-wrap:wrap;"><span class="status-badge status-' + (dir.status === 'published' ? 'published' : 'draft') + '">' + escapeDirHtml(dir.status) + '</span><div style="display:flex;gap:4px;flex-wrap:wrap;">' + workerBadge + promotedBadge + '</div></div><h3 style="margin:0.5rem 0;">' + escapeDirHtml(displayTitle) + '</h3><p style="color:#666; font-size:0.9rem;">' + (dir.listings ? dir.listings.length : 0) + ' listings' + (dir.county ? ' • ' + escapeDirHtml(dir.county) : '') + '</p><p style="color:#999; font-size:0.8rem;">Last edited: ' + new Date(dir.lastEditedAt).toLocaleDateString('en-KE') + '</p><div style="display:flex; gap:0.5rem; margin-top:0.5rem; flex-wrap:wrap;"><button class="btn-secondary" onclick="editDirectory(\'' + safeId + '\')">Edit</button>' + (dir.status === 'draft' ? '<button class="btn-success" onclick="changeDirectoryStatus(\'' + safeId + '\', \'published\')">Publish</button>' : '<button class="btn-secondary" onclick="changeDirectoryStatus(\'' + safeId + '\', \'draft\')">Unpublish</button>') + '<button class="btn-danger" onclick="deleteDirectory(\'' + safeId + '\', this)">Delete</button></div></div>';
  }).join('');
  
  if (typeof updateBackButtonVisibility === 'function') {
    updateBackButtonVisibility();
  }
}

function autoFillDirectoryCounty() {
  const locEl = document.getElementById('locationName');
  const countyEl = document.getElementById('locationCounty');
  if (!locEl || !countyEl) return;
  const isHindi = /^hindi(\s+town|\s+lamu)?$/i.test(locEl.value.trim());
  const detected = resolveCountyForLocation(locEl.value);
  if (isHindi) {
    countyEl.value = 'Lamu County';
    countyEl.dataset.autoFilled = '1';
  } else if (detected && (!countyEl.value.trim() || countyEl.dataset.autoFilled === '1')) {
    countyEl.value = detected;
    countyEl.dataset.autoFilled = '1';
  }
}

function showCreateDirectoryForm() {
  const content = document.getElementById('content');
  content.innerHTML = '<div style="display:flex; align-items:center; gap:0.75rem; margin-bottom:1rem;"><button class="back-button-header" onclick="goBackView()" style="display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:50%; border:1px solid #ddd; background:white; cursor:pointer; font-size:1.2rem;">←</button><h2>Create New Directory</h2></div><div class="card"><div class="form-group"><label>Business Type / Niche *</label><input type="text" id="nicheType" placeholder="e.g., Guesthouse, Nightclub, Supermarket" oninput="updateSlugPreview()" list="nicheSuggestions"><datalist id="nicheSuggestions"><option value="Guesthouse"><option value="Hotel"><option value="Apartment"><option value="School"><option value="Health Facility"><option value="Nightclub"><option value="Supermarket"><option value="Restaurant"><option value="Gym"><option value="Salon"><option value="Pharmacy"><option value="Hardware"><option value="Church"><option value="Car Wash"></datalist></div><div class="form-group"><label>Location Name *</label><input type="text" id="locationName" placeholder="e.g., Mpeketoni" oninput="autoFillDirectoryCounty(); updateSlugPreview();"></div><div class="form-group"><label>County (auto-fills from Kenyan town)</label><input type="text" id="locationCounty" placeholder="e.g., Lamu County" oninput="this.dataset.autoFilled=\'0\'"></div><div class="form-group"><label>Sub-County</label><input type="text" id="locationSubCounty" placeholder="e.g., Mpeketoni Ward"></div><div class="form-group"><label>Category Tag (optional)</label><input type="text" id="categoryTag" placeholder="e.g., Luxury, Budget, Premium" oninput="updateSlugPreview()"></div><div class="form-group"><label>Directory Slug (auto-generated)</label><input type="text" id="directorySlug" readonly style="background:#f5f5f5;"></div><div class="form-group"><label>Location Description</label><textarea id="locationDescription" placeholder="Describe this location or use AI..."></textarea><button class="btn-secondary" id="btnGenLocDesc" onclick="generateLocationDesc()" style="width:auto; margin-top:0.5rem;">✨ Generate Location Description</button></div><div class="form-group"><label>Hero Image</label><input type="file" id="heroImageFile" accept="image/*"><div id="heroPreview"></div></div><div class="form-group"><label>Hero Image Alt Text</label><input type="text" id="heroImageAlt" placeholder="Describe the hero image"><button class="btn-secondary" id="btnGenHeroAlt" onclick="generateHeroAlt()" style="width:auto; margin-top:0.5rem;">✨ Generate Alt Text</button></div><div style="display:flex; gap:1rem; flex-wrap:wrap;"><button class="btn-secondary" onclick="loadDirectoryList()">Cancel</button><button class="btn-secondary" id="btnDraft" onclick="saveDirectory(\'draft\')">Save as Draft</button><button class="btn-primary" id="btnPublish" onclick="saveDirectory(\'published\')">Save & Publish</button></div></div>';

  if (typeof navigateToView === 'function') {
    navigateToView('create-directory', null);
  }
  if (typeof updateBackButtonVisibility === 'function') {
    updateBackButtonVisibility();
  }
}

async function generateLocationDesc() {
  const btn = document.getElementById('btnGenLocDesc');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
  try {
    const locationName = document.getElementById('locationName').value.trim();
    const county = document.getElementById('locationCounty').value.trim();
    const subCounty = document.getElementById('locationSubCounty').value.trim();
    const niche = document.getElementById('nicheType').value.trim();

    if (!locationName || !niche) {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Generate Location Description'; }
      return;
    }

    const genFn = functions.httpsCallable('generateLocationDescription');
    const result = await genFn({ locationName, county, subCounty, niche });
    document.getElementById('locationDescription').value = result.data.description || '';
    if (btn) { btn.textContent = '✓ Generated'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Location Description'; }, 2000); }
  } catch (error) {
    console.error('Location description generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Location Description'; }, 2000); }
  }
}

async function generateLocationDescEdit() {
  const btn = document.getElementById('btnGenLocDescEdit');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
  try {
    const locationName = window._dirLocation || '';
    const niche = window._dirNiche || '';
    
    const countyInput = document.getElementById('editCounty');
    const subCountyInput = document.getElementById('editSubCounty');
    const county = countyInput ? countyInput.value.trim() : '';
    const subCounty = subCountyInput ? subCountyInput.value.trim() : '';

    if (!locationName || !niche) {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Generate Location Description'; }
      return;
    }

    const genFn = functions.httpsCallable('generateLocationDescription');
    const result = await genFn({ locationName, county, subCounty, niche });
    document.getElementById('editDescription').value = result.data.description || '';
    if (btn) { btn.textContent = '✓ Generated'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Location Description'; }, 2000); }
  } catch (error) {
    console.error('Location description generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Location Description'; }, 2000); }
  }
}

async function generateHeroAlt() {
  const btn = document.getElementById('btnGenHeroAlt');
  const isEdit = !!document.getElementById('editHeroAlt');
  const fileInput = isEdit ? document.getElementById('editHeroFile') : document.getElementById('heroImageFile');
  const altInput = isEdit ? document.getElementById('editHeroAlt') : document.getElementById('heroImageAlt');

  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    alert('Please select a hero image first, then click Generate Alt Text.');
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }

  try {
    const file = fileInput.files[0];
    const { base64, mimeType } = await fileToBase64(file);
    const nicheName = document.getElementById('nicheType') ? document.getElementById('nicheType').value.trim() : (window._dirNiche || '');
    const locationName = document.getElementById('locationName') ? document.getElementById('locationName').value.trim() : (window._dirLocation || '');
    const businessName = (nicheName ? nicheName + ' in ' + locationName : 'Directory hero image').trim();

    const genFn = functions.httpsCallable('generatePhotoAltText');
    const result = await genFn({ imageBase64: base64, mimeType: mimeType, businessName: businessName, niche: nicheName });
    altInput.value = result.data.altText || '';
    if (btn) { btn.textContent = '✓ Generated'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Alt Text'; }, 2000); }
  } catch (error) {
    console.error('Hero alt text generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Alt Text'; }, 2000); }
  }
}

function cleanDirSlugPart(raw) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildCleanDirectorySlug(niche, category, location) {
  return [cleanDirSlugPart(niche), cleanDirSlugPart(category), cleanDirSlugPart(location)]
    .filter(Boolean)
    .join('-');
}

function updateSlugPreview() {
  const niche = document.getElementById('nicheType').value;
  const location = document.getElementById('locationName').value;
  const category = document.getElementById('categoryTag').value;
  document.getElementById('directorySlug').value = buildCleanDirectorySlug(niche, category, location);
}

async function saveDirectory(status) {
  const btnDraft = document.getElementById('btnDraft');
  const btnPublish = document.getElementById('btnPublish');
  if (btnDraft) { btnDraft.disabled = true; btnDraft.textContent = 'Saving...'; }
  if (btnPublish) { btnPublish.disabled = true; btnPublish.textContent = 'Saving...'; }

  try {
    const nicheType = document.getElementById('nicheType').value.trim();
    const locationName = document.getElementById('locationName').value.trim();
    const countyInput = document.getElementById('locationCounty') ? document.getElementById('locationCounty').value.trim() : '';
    const county = countyInput || resolveCountyForLocation(locationName);
    const subCounty = document.getElementById('locationSubCounty') ? document.getElementById('locationSubCounty').value.trim() : '';
    const categoryTag = document.getElementById('categoryTag').value.trim();
    const locationDescription = document.getElementById('locationDescription').value.trim();
    const slug = buildCleanDirectorySlug(nicheType, categoryTag, locationName);
    const heroAlt = document.getElementById('heroImageAlt').value.trim();
    const heroFile = document.getElementById('heroImageFile').files[0];

    if (!nicheType || !locationName || !slug) { alert('Please enter a valid Business Type and Location Name.'); if (btnDraft) { btnDraft.disabled = false; btnDraft.textContent = 'Save as Draft'; } if (btnPublish) { btnPublish.disabled = false; btnPublish.textContent = 'Save & Publish'; } return; }

    const nicheSlug = cleanDirSlugPart(nicheType);
    const locationSlugClean = cleanDirSlugPart(locationName);
    const nicheDisplay = nicheType.charAt(0).toUpperCase() + nicheType.slice(1);
    const docRef = db.collection('directories').doc(slug);
    const now = new Date().toISOString();

    const data = {
      directory: slug, nicheSlug: nicheSlug, nicheDisplay: nicheDisplay,
      location: locationSlugClean, locationDisplay: locationName,
      county: county, subCounty: subCounty,
      categoryTag: categoryTag, locationDescription: locationDescription,
      heroImage: '', heroImageAlt: heroAlt, heroImageStatus: 'pending',
      status: status, lastModified: now, lastEditedAt: now, listings: [], globalFaqs: []
    };

    if (heroFile) {
      try {
        const imageUrl = await uploadHero(heroFile, slug);
        data.heroImage = imageUrl;
        data.heroImageStatus = 'ready';
      } catch (error) { console.error('Hero image upload failed:', error); }
    }

    await docRef.set(data);
    await autoRebuildIndex();
    activeTab = status === 'draft' ? 'drafts' : 'published';
    loadDirectoryList();
  } catch (error) {
    console.error('Save failed:', error);
    if (btnDraft) { btnDraft.disabled = false; btnDraft.textContent = 'Save as Draft'; }
    if (btnPublish) { btnPublish.disabled = false; btnPublish.textContent = 'Save & Publish'; }
  }
}

function editDirectory(slug) {
  db.collection('directories').doc(slug).get().then(doc => {
    const data = doc.data();
    window._dirNiche = data.nicheDisplay || '';
    window._dirLocation = data.locationDisplay || '';
    let displayTitle = data.nicheDisplay + ' in ' + data.locationDisplay;
    if (data.categoryTag) displayTitle = data.categoryTag + ' ' + data.nicheDisplay + ' in ' + data.locationDisplay;
    const content = document.getElementById('content');
    const safeSlug = escapeDirHtml(slug);

    const listingsHtml = (data.listings || []).map((listing, idx) => {
      const lid = listing.id || listing.slug;
      const safeLid = escapeDirHtml(lid);
      const posDisplay = listing.directoryPosition || (idx + 1);
      const priceDisplay = (Number(listing.annualPriceKES) >= 0 && listing.annualPriceKES !== undefined && listing.annualPriceKES !== null)
        ? Number(listing.annualPriceKES)
        : 2000;
      const claimBadge = listing.verified
        ? '<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:10px; font-size:0.75rem; font-weight:600;">Claimed</span>'
        : '<span style="background:#fef3c7; color:#92400e; padding:2px 8px; border-radius:10px; font-size:0.75rem; font-weight:600;">Unclaimed</span>';
      const workerBadge = (listing.createdByWorkerUid || listing.workerSource === 'worker_app')
        ? '<span style="background:#e0e7ff; color:#3730a3; padding:2px 8px; border-radius:10px; font-size:0.75rem; font-weight:600; margin-left:4px;">👷 Worker</span>'
        : '';
      const waTarget = listing.whatsapp || listing.phone || listing.phoneDisplay || '';

      return `
        <div class="listing-item" onclick="showListingForm('${safeSlug}', '${safeLid}')" style="flex-wrap:wrap; gap:0.75rem;">
          <img src="${escapeDirHtml(listing.thumbnail || '')}" alt="${escapeDirHtml(listing.thumbnailAlt || '')}">
          <div class="listing-item-info" style="flex:1; min-width:180px;">
            <h3 style="margin:0 0 4px 0;">#${posDisplay} • ${escapeDirHtml(listing.name)} ${claimBadge}${workerBadge}</h3>
            <p style="margin:0; font-size:0.85rem; color:#555;">Annual Plan: <strong>KES ${priceDisplay.toLocaleString('en-KE')}/yr</strong> | ${escapeDirHtml(listing.phoneDisplay || 'No phone')}</p>
          </div>
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap; align-items:center;" onclick="event.stopPropagation()">
            <button type="button" class="btn-secondary" style="width:auto; padding:0.4rem 0.7rem; font-size:0.82rem;" onclick="quickUpdateListingPosition('${safeSlug}', '${safeLid}')">📍 Pos #${posDisplay}</button>
            <button type="button" class="btn-secondary" style="width:auto; padding:0.4rem 0.7rem; font-size:0.82rem;" onclick="quickUpdateListingPrice('${safeSlug}', '${safeLid}')">💰 KES ${priceDisplay.toLocaleString('en-KE')}</button>
            ${waTarget ? `<button type="button" class="btn-success" style="width:auto; padding:0.4rem 0.7rem; font-size:0.82rem;" data-phone="${escapeDirHtml(waTarget)}" data-name="${escapeDirHtml(listing.name)}" onclick="dirQuickWhatsApp(this.dataset.phone, this.dataset.name)">💬 WhatsApp</button>` : ''}
            <button type="button" class="btn-danger" style="width:auto;" onclick="deleteListing('${safeSlug}', '${safeLid}')">Delete</button>
          </div>
        </div>
      `;
    }).join('');
    
    content.innerHTML = '<div style="display:flex; align-items:center; gap:0.75rem; margin-bottom:0.5rem;"><button class="back-button-header" onclick="goBackView()" style="display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:50%; border:1px solid #ddd; background:white; cursor:pointer; font-size:1.2rem;">←</button><h2>Edit: ' + escapeDirHtml(displayTitle) + '</h2></div><span class="status-badge status-' + (data.status === 'published' ? 'published' : 'draft') + '">' + escapeDirHtml(data.status) + '</span><div class="card" style="margin-top:1rem;"><div class="form-group"><label>Location Description</label><textarea id="editDescription">' + escapeDirHtml(data.locationDescription || '') + '</textarea><button class="btn-secondary" id="btnGenLocDescEdit" onclick="generateLocationDescEdit()" style="width:auto; margin-top:0.5rem;">✨ Generate Location Description</button></div><div class="form-group"><label>Hero Image</label><input type="file" id="editHeroFile" accept="image/*"><div id="heroPreview">' + (data.heroImage ? '<img src="' + escapeDirHtml(data.heroImage) + '" alt="' + escapeDirHtml(data.heroImageAlt || '') + '" class="image-preview">' : '') + '</div></div><div class="form-group"><label>Hero Alt Text</label><input type="text" id="editHeroAlt" value="' + escapeDirHtml(data.heroImageAlt || '') + '"><button class="btn-secondary" id="btnGenHeroAlt" onclick="generateHeroAlt()" style="width:auto; margin-top:0.5rem;">✨ Generate Alt Text</button></div><button class="btn-primary" id="btnUpdateDir" onclick="updateDirectory(\'' + safeSlug + '\')">Update Directory</button>' + (data.status === 'draft' ? '<button class="btn-success" id="btnPubNow" onclick="changeDirectoryStatus(\'' + safeSlug + '\', \'published\')">Publish Now</button>' : '<button class="btn-secondary" id="btnUnpub" onclick="changeDirectoryStatus(\'' + safeSlug + '\', \'draft\')">Unpublish</button>') + '</div><h3 style="margin-top:1.5rem;">Listings (' + ((data.listings || []).length) + '/10)</h3><button class="btn-primary" onclick="showListingForm(\'' + safeSlug + '\')" style="width:auto;">+ Add Listing</button><div id="listingsList" style="margin-top:1rem;">' + listingsHtml + '</div><h3 style="margin-top:1.5rem;">Global FAQs</h3><button class="btn-secondary" id="btnGenGlobalFaqs" onclick="generateGlobalFaqs(\'' + safeSlug + '\')" style="width:auto; margin-bottom:1rem;">✨ Generate Global FAQs</button><div id="globalFaqsContainer">' + (data.globalFaqs || []).map((faq, idx) => '<div class="faq-row"><div class="form-group"><input value="' + escapeDirHtml(faq.question) + '" id="faqQ' + idx + '"></div><div class="form-group"><textarea id="faqA' + idx + '">' + escapeDirHtml(faq.answer) + '</textarea></div><button class="btn-danger" onclick="this.parentElement.remove()">X</button></div>').join('') + '</div><button class="btn-secondary" onclick="addGlobalFaqRow()">+ Add FAQ</button><button class="btn-primary" id="btnSaveFaqs" onclick="saveGlobalFaqs(\'' + safeSlug + '\')" style="margin-top:1rem;">Save FAQs</button>';

    if (typeof navigateToView === 'function') {
      navigateToView('directory-detail', null);
    }
    if (typeof updateBackButtonVisibility === 'function') {
      updateBackButtonVisibility();
    }
  });
}

async function quickUpdateListingPrice(directorySlug, listingId) {
  try {
    const docRef = db.collection('directories').doc(directorySlug);
    const snap = await docRef.get();
    if (!snap.exists) return alert('Directory not found.');

    const listings = snap.data().listings || [];
    const target = listings.find(l => l.id === listingId || l.slug === listingId);
    if (!target) return alert('Listing not found.');

    const currentPrice = (target.annualPriceKES !== undefined && target.annualPriceKES !== null) ? target.annualPriceKES : 2000;
    const raw = prompt(`Set Annual Subscription Price (KES) for "${target.name}"\n(Used for Owner payments — never shown to public visitors):`, String(currentPrice));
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

    editDirectory(directorySlug);
  } catch (err) {
    console.error('Quick price update failed:', err);
    alert('Failed to update price: ' + err.message);
  }
}

async function quickUpdateListingPosition(directorySlug, listingId) {
  try {
    const docRef = db.collection('directories').doc(directorySlug);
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

    await autoRebuildIndex();
    editDirectory(directorySlug);
  } catch (err) {
    console.error('Quick position update failed:', err);
    alert('Failed to update position: ' + err.message);
  }
}

async function generateGlobalFaqs(slug) {
  const btn = document.getElementById('btnGenGlobalFaqs');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }

  try {
    const doc = await db.collection('directories').doc(slug).get();
    const data = doc.data();
    
    const listingData = {
      name: data.nicheDisplay + ' in ' + data.locationDisplay,
      niche: data.nicheDisplay,
      location: data.locationDisplay,
      summary: data.locationDescription,
      nicheSpecific: {},
      blog: null
    };

    const genFn = functions.httpsCallable('generateFAQs');
    const result = await genFn({ listingData });

    const faqs = result.data.faqs || [];
    
    const container = document.getElementById('globalFaqsContainer');
    let currentIdx = container.children.length;
    
    faqs.forEach(faq => {
      const row = document.createElement('div');
      row.className = 'faq-row';
      row.innerHTML = '<div class="form-group"><input id="faqQ' + currentIdx + '" value="' + escapeDirHtml(faq.question) + '"></div><div class="form-group"><textarea id="faqA' + currentIdx + '">' + escapeDirHtml(faq.answer) + '</textarea></div><button class="btn-danger" onclick="this.parentElement.remove()">X</button>';
      container.appendChild(row);
      currentIdx++;
    });

    if (btn) { btn.textContent = '✓ Generated'; setTimeout(() => { btn.disabled = false; btn.textContent = '✨ Generate Global FAQs'; }, 2000); }
  } catch (error) {
    console.error('Global FAQ generation failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = '✗ Failed. Try Again'; setTimeout(() => { btn.textContent = '✨ Generate Global FAQs'; }, 2000); }
  }
}

async function updateDirectory(slug) {
  const btn = document.getElementById('btnUpdateDir');
  if (btn) { btn.disabled = true; btn.textContent = 'Updating...'; }
  try {
    const desc = document.getElementById('editDescription').value;
    const heroAlt = document.getElementById('editHeroAlt').value;
    const heroFile = document.getElementById('editHeroFile').files[0];
    
    // CRITICAL: Only update fields, NEVER change the slug or directory ID
    const updates = { locationDescription: desc, heroImageAlt: heroAlt, lastEditedAt: new Date().toISOString() };
    
    if (heroFile) {
      try {
        const imageUrl = await uploadHero(heroFile, slug);
        updates.heroImage = imageUrl;
        updates.heroImageStatus = 'ready';
      } catch (error) { console.error('Hero image upload failed:', error); }
    }
    
    // Use update() instead of set() to preserve the document ID
    await db.collection('directories').doc(slug).update(updates);
    
    await autoRebuildIndex();
    loadDirectoryList();
  } catch (error) {
    console.error('Update failed:', error);
    if (btn) { btn.disabled = false; btn.textContent = 'Update Directory'; }
  }
}

async function changeDirectoryStatus(slug, newStatus) {
  const btn = document.getElementById(newStatus === 'published' ? 'btnPubNow' : 'btnUnpub');
  if (btn) { btn.disabled = true; btn.textContent = 'Processing...'; }
  
  try {
    // Use update() instead of set() to preserve the document ID
    await db.collection('directories').doc(slug).update({ status: newStatus, lastEditedAt: new Date().toISOString() });
    
    await autoRebuildIndex();
    activeTab = newStatus === 'draft' ? 'drafts' : 'published';
    loadDirectoryList();
  } catch (error) {
    console.error(error);
    if (btn) { btn.disabled = false; btn.textContent = newStatus === 'published' ? 'Publish Now' : 'Unpublish'; }
  }
}

async function deleteDirectory(slug, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Deleting...'; }
  try {
    try {
      const res = await storage.ref('directories/' + slug).listAll();
      res.items.forEach(item => item.delete().catch(() => {}));
      res.prefixes.forEach(prefix => prefix.listAll().then(r => r.items.forEach(i => i.delete().catch(() => {}))).catch(() => {}));
    } catch (storageErr) {
      console.warn('Legacy storage cleanup skipped:', storageErr && storageErr.message ? storageErr.message : storageErr);
    }
    
    await db.collection('directories').doc(slug).delete();
    await autoRebuildIndex();
    loadDirectoryList();
  } catch (error) {
    console.error(error);
    if (btn) { btn.disabled = false; btn.textContent = 'Delete'; }
  }
}

function addGlobalFaqRow() {
  const container = document.getElementById('globalFaqsContainer');
  const idx = container.children.length;
  const row = document.createElement('div');
  row.className = 'faq-row';
  row.innerHTML = '<div class="form-group"><input id="faqQ' + idx + '" placeholder="Question"></div><div class="form-group"><textarea id="faqA' + idx + '" placeholder="Answer"></textarea></div><button class="btn-danger" onclick="this.parentElement.remove()">X</button>';
  container.appendChild(row);
}

function saveGlobalFaqs(slug) {
  const btn = document.getElementById('btnSaveFaqs');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  const container = document.getElementById('globalFaqsContainer');
  const rows = container.querySelectorAll('.faq-row');
  const faqs = [];
  rows.forEach(row => {
    const q = row.querySelector('input')?.value?.trim();
    const a = row.querySelector('textarea')?.value?.trim();
    if (q && a) faqs.push({ question: q, answer: a });
  });
  
  // Use update() instead of set() to preserve the document ID
  db.collection('directories').doc(slug).update({ globalFaqs: faqs, lastEditedAt: new Date().toISOString() }).then(() => editDirectory(slug)).catch(error => { console.error(error); if (btn) { btn.disabled = false; btn.textContent = 'Save FAQs'; } });
}