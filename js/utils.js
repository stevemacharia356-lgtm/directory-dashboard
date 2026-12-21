// js/utils.js — Shared Helpers, Geo/County Lookup, Google Maps Link Resolver, 1-Tap WhatsApp & Smart Auto-Fill

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Generate directory slug from niche and location
function generateSlug(nicheSlug, locationName) {
  const cleanNiche = String(nicheSlug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  const locationSlug = String(locationName || '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '');
  return [cleanNiche, locationSlug].filter(Boolean).join('-');
}

// Validate Kenya coordinates
function validateKenyaCoordinates(lat, lng) {
  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);
  if (isNaN(parsedLat) || isNaN(parsedLng)) return false;
  const isLatValid = parsedLat >= -5.2 && parsedLat <= 5.5;
  const isLngValid = parsedLng >= 33.5 && parsedLng <= 42.2;
  return isLatValid && isLngValid;
}

// Sanitize form values
function sanitizeFormValues(rawValues) {
  const sanitized = {};
  for (const [key, value] of Object.entries(rawValues || {})) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed === '') continue;
      if (trimmed.includes(',')) {
        sanitized[key] = trimmed.split(',').map(item => item.trim()).filter(Boolean);
        continue;
      }
      sanitized[key] = trimmed;
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

// Format phone to international format (+254...)
function formatPhoneInternational(phone) {
  let cleaned = String(phone || '').replace(/[\s\-().]/g, '').trim();
  if (cleaned.startsWith('0')) {
    cleaned = '+254' + cleaned.substring(1);
  } else if (cleaned.startsWith('7') || cleaned.startsWith('1')) {
    cleaned = '+254' + cleaned;
  } else if (cleaned.startsWith('254') && !cleaned.startsWith('+')) {
    cleaned = '+' + cleaned;
  }
  return cleaned;
}

// Normalize phone for WhatsApp API URL (digits only, e.g. 254712345678)
function normalizePhoneForWhatsApp(phone) {
  const clean = formatPhoneInternational(phone).replace(/\D/g, '');
  return clean;
}

// 1-Tap Customized WhatsApp Outreach
function openCustomWhatsApp(phone, message) {
  const cleanPhone = normalizePhoneForWhatsApp(phone);
  if (!cleanPhone || cleanPhone.length < 10) {
    alert('Invalid phone number for WhatsApp.');
    return;
  }
  const encodedMsg = encodeURIComponent(String(message || '').trim());
  const url = `https://wa.me/${cleanPhone}?text=${encodedMsg}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

// Static Kenya Town -> County dictionary (~200 towns & estates)
const KENYA_TOWN_COUNTIES = {
  'hindi': 'Lamu County', 'lamu': 'Lamu County', 'shela': 'Lamu County', 'mokowe': 'Lamu County',
  'mpeketoni': 'Lamu County', 'kiunga': 'Lamu County', 'witu': 'Lamu County',
  'mombasa': 'Mombasa County', 'nyali': 'Mombasa County', 'bamburi': 'Mombasa County', 'shanzu': 'Mombasa County',
  'likoni': 'Mombasa County', 'changamwe': 'Mombasa County', 'kisauni': 'Mombasa County', 'tudor': 'Mombasa County',
  'diani': 'Kwale County', 'diani beach': 'Kwale County', 'ukunda': 'Kwale County', 'kwale': 'Kwale County', 'msambweni': 'Kwale County',
  'kilifi': 'Kilifi County', 'malindi': 'Kilifi County', 'watamu': 'Kilifi County', 'mtwapa': 'Kilifi County', 'mariakani': 'Kilifi County',
  'voi': 'Taita-Taveta County', 'taveta': 'Taita-Taveta County', 'wundanyi': 'Taita-Taveta County',
  'nairobi': 'Nairobi County', 'westlands': 'Nairobi County', 'kilimani': 'Nairobi County', 'karen': 'Nairobi County',
  'kasarani': 'Nairobi County', 'embakasi': 'Nairobi County', 'kileleshwa': 'Nairobi County', 'lavington': 'Nairobi County',
  'runda': 'Nairobi County', 'eastleigh': 'Nairobi County', 'donholm': 'Nairobi County', 'buruburu': 'Nairobi County',
  'kiambu': 'Kiambu County', 'thika': 'Kiambu County', 'ruiru': 'Kiambu County', 'ruaka': 'Kiambu County',
  'kikuyu': 'Kiambu County', 'limuru': 'Kiambu County', 'juja': 'Kiambu County', 'kinoo': 'Kiambu County', 'banana': 'Kiambu County',
  'kitengela': 'Kajiado County', 'ongata rongai': 'Kajiado County', 'rongai': 'Kajiado County', 'ngong': 'Kajiado County', 'kajiado': 'Kajiado County',
  'machakos': 'Machakos County', 'athi river': 'Machakos County', 'mlolongo': 'Machakos County', 'syokimau': 'Machakos County', 'tala': 'Machakos County',
  'nakuru': 'Nakuru County', 'naivasha': 'Nakuru County', 'gilgil': 'Nakuru County', 'molo': 'Nakuru County', 'njoro': 'Nakuru County',
  'eldoret': 'Uasin Gishu County', 'turbo': 'Uasin Gishu County', 'burnt forest': 'Uasin Gishu County',
  'kisumu': 'Kisumu County', 'ahero': 'Kisumu County', 'maseno': 'Kisumu County',
  'nyeri': 'Nyeri County', 'karatina': 'Nyeri County', 'othaya': 'Nyeri County', 'naro moru': 'Nyeri County',
  'kerugoya': 'Kirinyaga County', 'kutus': 'Kirinyaga County', 'sagana': 'Kirinyaga County', 'mwea': 'Kirinyaga County',
  'muranga': "Murang'a County", "murang'a": "Murang'a County", 'kenol': "Murang'a County", 'maragua': "Murang'a County",
  'nanyuki': 'Laikipia County', 'nyahururu': 'Laikipia County',
  'meru': 'Meru County', 'maua': 'Meru County', 'nkubu': 'Meru County', 'chuka': 'Tharaka-Nithi County',
  'embu': 'Embu County', 'kitui': 'Kitui County', 'garissa': 'Garissa County', 'kitale': 'Trans-Nzoia County',
  'kakamega': 'Kakamega County', 'bungoma': 'Bungoma County', 'busia': 'Busia County', 'kisii': 'Kisii County', 'homa bay': 'Homa Bay County'
};

function lookupKenyaCounty(locationText) {
  const raw = String(locationText || '').trim();
  if (!raw) return '';
  if (/\bhindi\b/i.test(raw)) return 'Lamu County';

  const normalized = raw.toLowerCase().replace(/\btown\b|\bkenya\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (KENYA_TOWN_COUNTIES[normalized]) return KENYA_TOWN_COUNTIES[normalized];

  for (const [k, county] of Object.entries(KENYA_TOWN_COUNTIES)) {
    if (normalized === k || new RegExp(`\\b${k}\\b`, 'i').test(normalized)) {
      return county;
    }
  }
  return '';
}

function isValidLocalCoordPair(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180 &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001)
  );
}

// Parse raw coordinates OR Google Maps URL directly in browser (0 Cloud Function calls if full URL)
function extractCoordsFromMapsUrl(urlStr) {
  const s = String(urlStr || '').trim();
  if (!s) return null;

  let decoded = s;
  try { decoded = decodeURIComponent(s); } catch (e) {}

  let lat = null, lng = null, name = '';

  // Priority 0: Raw pasted coordinates (e.g. "-2.388328, 40.697368")
  const rawPair = s.match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (rawPair) {
    lat = Number(rawPair[1]);
    lng = Number(rawPair[2]);
    if (isValidLocalCoordPair(lat, lng)) {
      return { lat: Math.round(lat * 1000000) / 1000000, lng: Math.round(lng * 1000000) / 1000000, name: '' };
    }
    return null;
  }

  for (const cand of [s, decoded]) {
    const pin = cand.match(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
    if (pin && isValidLocalCoordPair(Number(pin[1]), Number(pin[2]))) {
      lat = Number(pin[1]);
      lng = Number(pin[2]);
      break;
    }

    const pathPin = cand.match(/\/maps\/(?:search|place)\/(?:loc:)?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(?:\+|%2B|%20|\s)*(-?\d{1,3}(?:\.\d+)?)/i);
    if (pathPin && isValidLocalCoordPair(Number(pathPin[1]), Number(pathPin[2]))) {
      lat = Number(pathPin[1]);
      lng = Number(pathPin[2]);
      break;
    }

    const q = cand.match(/[?&](?:q|ll|query|center|destination|sll)=(?:loc:)?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(?:\+|%2B|%20|\s)*(-?\d{1,3}(?:\.\d+)?)/i);
    if (q && isValidLocalCoordPair(Number(q[1]), Number(q[2]))) {
      lat = Number(q[1]);
      lng = Number(q[2]);
      break;
    }

    const qPlus = cand.match(/[?&](?:q|ll|query|destination)=loc:(-?\d{1,3}(?:\.\d+)?)(?:\+|%2B|\s+)(-?\d{1,3}(?:\.\d+)?)/i);
    if (qPlus && isValidLocalCoordPair(Number(qPlus[1]), Number(qPlus[2]))) {
      lat = Number(qPlus[1]);
      lng = Number(qPlus[2]);
      break;
    }

    const at = cand.match(/@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
    if (at && isValidLocalCoordPair(Number(at[1]), Number(at[2]))) {
      lat = Number(at[1]);
      lng = Number(at[2]);
      break;
    }
  }

  const place = s.match(/\/maps\/place\/([^/@?]+)/i);
  if (place && place[1]) {
    try {
      name = decodeURIComponent(place[1].replace(/\+/g, ' ')).trim();
      if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(name)) name = '';
    } catch (e) {}
  }

  if (isValidLocalCoordPair(lat, lng)) {
    return { lat: Math.round(lat * 1000000) / 1000000, lng: Math.round(lng * 1000000) / 1000000, name };
  }
  return null;
}

// Universal UI Helper: Click "Get Coordinates" next to Maps Link
async function resolveGoogleMapLinkInput(urlInputId, latInputId, lngInputId, nameInputId = null, btnEl = null) {
  const urlEl = document.getElementById(urlInputId);
  const latEl = document.getElementById(latInputId);
  const lngEl = document.getElementById(lngInputId);
  const nameEl = nameInputId ? document.getElementById(nameInputId) : null;
  const rawUrl = urlEl ? urlEl.value.trim() : '';

  if (!rawUrl) {
    alert('Please paste a Google Maps link or coordinates (e.g. -2.388328, 40.697368) first.');
    return;
  }

  const local = extractCoordsFromMapsUrl(rawUrl);
  if (local) {
    if (latEl) latEl.value = local.lat;
    if (lngEl) lngEl.value = local.lng;
    if (nameEl && !nameEl.value.trim() && local.name) nameEl.value = local.name;
    if (urlEl) urlEl.value = '';
    const warn = !validateKenyaCoordinates(local.lat, local.lng)
      ? '\n\n⚠️ Warning: These coordinates appear OUTSIDE Kenya. Please double-check your pin!'
      : '';
    alert(`✓ Pin extracted: Latitude ${local.lat}, Longitude ${local.lng}${warn}`);
    return;
  }

  const origText = btnEl ? btnEl.textContent : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Resolving link...';
  }

  try {
    const fn = functions.httpsCallable('resolveMapLink');
    const res = await fn({ url: rawUrl });
    const d = res.data || {};
    if (latEl) latEl.value = d.lat;
    if (lngEl) lngEl.value = d.lng;
    if (nameEl && !nameEl.value.trim() && d.suggestedName) nameEl.value = d.suggestedName;
    if (urlEl) urlEl.value = '';

    let msg = `✓ Pin extracted: Latitude ${d.lat}, Longitude ${d.lng}`;
    if (d.outsideKenyaWarning) {
      msg += '\n\n⚠️ Note: These coordinates appear outside Kenya. Please verify your pin.';
    }
    alert(msg);
  } catch (err) {
    alert('Could not read coordinates from that link: ' + err.message);
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = origText;
    }
  }
}

// =========================================================================
// UNIVERSAL ⚡ SMART AUTO-FILL MODAL (URL OR PASTED TEXT)
// =========================================================================
let smartAutoFillCallback = null;

function ensureSmartAutoFillModalInDOM() {
  if (document.getElementById('smartAutoFillModal')) return;
  const div = document.createElement('div');
  div.id = 'smartAutoFillModal';
  div.style.cssText = 'display:none; position:fixed; inset:0; background:rgba(15,23,42,0.65); z-index:10000; align-items:center; justify-content:center; padding:1rem;';
  div.innerHTML = `
    <div style="background:white; border-radius:12px; max-width:540px; width:100%; padding:1.5rem; box-shadow:0 20px 40px rgba(0,0,0,0.25);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
        <h3 style="margin:0; color:#0f172a;">⚡ Smart Auto-Fill from Online Info</h3>
        <button type="button" class="btn-secondary" style="width:auto; padding:0.25rem 0.55rem;" onclick="closeSmartAutoFillModal()">✕</button>
      </div>
      <p style="margin:0 0 0.85rem 0; font-size:0.86rem; color:#475569;">
        Paste a <strong>business website link</strong>, a <strong>Google Maps link</strong>, or <strong>copied About/Bio text</strong>. AI will extract and pre-fill this form in seconds!
      </p>
      <div style="margin-bottom:0.75rem;">
        <label style="display:block; font-weight:600; font-size:0.85rem; margin-bottom:0.25rem;">Website or Google Maps URL (optional)</label>
        <input type="url" id="smartAutoFillUrl" placeholder="https://example.co.ke or https://maps.app.goo.gl/..." style="width:100%; padding:0.5rem; border:1px solid #cbd5e1; border-radius:6px; font-size:0.9rem;">
      </div>
      <div style="margin-bottom:1rem;">
        <label style="display:block; font-weight:600; font-size:0.85rem; margin-bottom:0.25rem;">Or Paste Business Details / Bio Text</label>
        <textarea id="smartAutoFillText" rows="5" placeholder="e.g. Paste About Us text, contacts, opening hours, directions, or Instagram bio here..." style="width:100%; padding:0.5rem; border:1px solid #cbd5e1; border-radius:6px; font-size:0.88rem;"></textarea>
      </div>
      <div id="smartAutoFillStatus" style="display:none; margin-bottom:0.85rem; padding:0.5rem 0.75rem; border-radius:6px; font-size:0.85rem;"></div>
      <div style="display:flex; gap:0.5rem; justify-content:flex-end;">
        <button type="button" class="btn-secondary" style="width:auto;" onclick="closeSmartAutoFillModal()">Cancel</button>
        <button type="button" class="btn-primary" style="width:auto;" id="btnRunSmartAutoFill" onclick="runSmartAutoFill()">⚡ Extract &amp; Pre-Fill</button>
      </div>
    </div>
  `;
  document.body.appendChild(div);
}

function openSmartAutoFillModal(callback) {
  ensureSmartAutoFillModalInDOM();
  smartAutoFillCallback = callback;
  const modal = document.getElementById('smartAutoFillModal');
  const urlEl = document.getElementById('smartAutoFillUrl');
  const textEl = document.getElementById('smartAutoFillText');
  const stEl = document.getElementById('smartAutoFillStatus');
  if (urlEl) urlEl.value = '';
  if (textEl) textEl.value = '';
  if (stEl) stEl.style.display = 'none';
  if (modal) modal.style.display = 'flex';
}

function closeSmartAutoFillModal() {
  const modal = document.getElementById('smartAutoFillModal');
  if (modal) modal.style.display = 'none';
  smartAutoFillCallback = null;
}

async function runSmartAutoFill() {
  const url = document.getElementById('smartAutoFillUrl')?.value.trim();
  const rawText = document.getElementById('smartAutoFillText')?.value.trim();
  const st = document.getElementById('smartAutoFillStatus');
  const btn = document.getElementById('btnRunSmartAutoFill');

  if (!url && !rawText) {
    alert('Please enter a URL or paste some text.');
    return;
  }

  if (st) {
    st.style.display = 'block';
    st.style.background = '#eff6ff';
    st.style.color = '#1e40af';
    st.style.border = '1px solid #bfdbfe';
    st.textContent = 'Reading and extracting details...';
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Extracting...';
  }

  try {
    const fn = functions.httpsCallable('extractBusinessDetails');
    const res = await fn({ url, rawText });
    const data = res.data || {};

    if (data.blockedBySite) {
      if (st) {
        st.style.background = '#fef2f2';
        st.style.color = '#991b1b';
        st.style.border = '1px solid #fecaca';
        st.textContent = data.message || 'Site blocked automated reading. Please copy the text and paste it into the box above!';
      }
      return;
    }

    const ext = data.extracted || {};
    if (typeof smartAutoFillCallback === 'function') {
      smartAutoFillCallback(ext);
    }

    closeSmartAutoFillModal();
    alert('✓ Form pre-filled! Please review all details and upload your cover photo before saving.');
  } catch (err) {
    if (st) {
      st.style.background = '#fef2f2';
      st.style.color = '#991b1b';
      st.style.border = '1px solid #fecaca';
      st.textContent = 'Extraction failed: ' + err.message;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⚡ Extract & Pre-Fill';
    }
  }
}

// ============================================
// PHONE BACK BUTTON NAVIGATION HELPERS
// ============================================

let navHistory = ['directories'];
let currentNavView = 'directories';

function isMobileDevice() {
  return window.innerWidth <= 768 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function navigateToView(view, loadFunction) {
  if (navHistory[navHistory.length - 1] === view) return;
  navHistory.push(view);
  currentNavView = view;
  history.pushState({ view: view }, '', '#' + view);
  if (typeof loadFunction === 'function') loadFunction();
  updateBackButtonVisibility();
}

function goBackView() {
  if (navHistory.length <= 1) {
    if (currentNavView !== 'directories') {
      navHistory = ['directories'];
      currentNavView = 'directories';
      history.pushState({ view: 'directories' }, '', '#directories');
      if (typeof loadDirectoryList === 'function') loadDirectoryList();
      updateBackButtonVisibility();
      updateNavButtons('directories');
    }
    return;
  }
  navHistory.pop();
  const previousView = navHistory[navHistory.length - 1] || 'directories';
  currentNavView = previousView;
  history.pushState({ view: previousView }, '', '#' + previousView);

  if (previousView === 'directories' && typeof loadDirectoryList === 'function') loadDirectoryList();
  else if (previousView === 'business' && typeof showBusinessList === 'function') showBusinessList();
  else if (previousView === 'claims' && typeof loadClaimsList === 'function') loadClaimsList();
  else if (previousView === 'payments' && typeof loadPaymentsList === 'function') loadPaymentsList();
  else if (previousView === 'bookings' && typeof loadBookingsTab === 'function') loadBookingsTab();
  else if (previousView === 'wallets' && typeof loadWalletsTab === 'function') loadWalletsTab();
  else if (previousView === 'workers' && typeof loadWorkersTab === 'function') loadWorkersTab();
  else if (previousView === 'analytics' && typeof loadAnalyticsTab === 'function') loadAnalyticsTab();
  else if (previousView === 'build' && typeof loadBuildStatus === 'function') loadBuildStatus();

  updateNavButtons(previousView);
  updateBackButtonVisibility();
}

function updateNavButtons(activeView) {
  const views = ['directories', 'business', 'claims', 'payments', 'bookings', 'wallets', 'workers', 'analytics', 'build'];
  views.forEach(v => {
    const capitalized = v.charAt(0).toUpperCase() + v.slice(1);
    const btn = document.getElementById('nav' + capitalized);
    if (btn) btn.classList.toggle('active', activeView === v);
  });
}

function updateBackButtonVisibility() {
  const showBack = navHistory.length > 1;
  const isMobile = isMobileDevice();
  const backBtn = document.getElementById('backButton');
  if (backBtn) backBtn.style.display = showBack && isMobile ? 'flex' : 'none';
  const backHeader = document.getElementById('backButtonHeader');
  if (backHeader) backHeader.style.display = showBack && !isMobile ? 'inline-flex' : 'none';
}

window.addEventListener('popstate', function(e) {
  if (e.state && e.state.view) {
    const view = e.state.view;
    const index = navHistory.indexOf(view);
    if (index !== -1) navHistory = navHistory.slice(0, index + 1);
    else navHistory.push(view);
    currentNavView = view;

    if (view === 'directories' && typeof loadDirectoryList === 'function') loadDirectoryList();
    else if (view === 'business' && typeof showBusinessList === 'function') showBusinessList();
    else if (view === 'claims' && typeof loadClaimsList === 'function') loadClaimsList();
    else if (view === 'payments' && typeof loadPaymentsList === 'function') loadPaymentsList();
    else if (view === 'bookings' && typeof loadBookingsTab === 'function') loadBookingsTab();
    else if (view === 'wallets' && typeof loadWalletsTab === 'function') loadWalletsTab();
    else if (view === 'workers' && typeof loadWorkersTab === 'function') loadWorkersTab();
    else if (view === 'analytics' && typeof loadAnalyticsTab === 'function') loadAnalyticsTab();
    else if (view === 'build' && typeof loadBuildStatus === 'function') loadBuildStatus();

    updateNavButtons(view);
    updateBackButtonVisibility();
  }
});

let resizeTimeout;
window.addEventListener('resize', function() {
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(updateBackButtonVisibility, 250);
});

document.addEventListener('DOMContentLoaded', function() {
  navHistory = ['directories'];
  currentNavView = 'directories';
  const hash = window.location.hash.replace('#', '');
  if (hash && ['directories', 'business', 'claims', 'payments', 'bookings', 'wallets', 'workers', 'analytics', 'build'].includes(hash)) {
    navHistory = [hash];
    currentNavView = hash;
    updateNavButtons(hash);
  }
  updateBackButtonVisibility();
});

// Expose globals
window.escapeHtml = escapeHtml;
window.lookupKenyaCounty = lookupKenyaCounty;
window.normalizePhoneForWhatsApp = normalizePhoneForWhatsApp;
window.openCustomWhatsApp = openCustomWhatsApp;
window.extractCoordsFromMapsUrl = extractCoordsFromMapsUrl;
window.resolveGoogleMapLinkInput = resolveGoogleMapLinkInput;
window.openSmartAutoFillModal = openSmartAutoFillModal;
window.closeSmartAutoFillModal = closeSmartAutoFillModal;
window.runSmartAutoFill = runSmartAutoFill;
window.goBackView = goBackView;
window.navigateToView = navigateToView;
window.isMobileDevice = isMobileDevice;
window.updateBackButtonVisibility = updateBackButtonVisibility;
window.updateNavButtons = updateNavButtons;