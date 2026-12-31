const crypto = require('crypto');

const DEFAULT_ANNUAL_PRICE_KES = 2000;
const HOT_LEAD_THRESHOLD = 5;
const HOT_LEAD_EVENTS = new Set(['call', 'whatsapp', 'map', 'book_open', 'chat_open', 'booking_submit']);

const ALLOWED_EVENTS = {
  view: 'views',
  call: 'callClicks',
  whatsapp: 'whatsappClicks',
  map: 'mapClicks',
  website: 'websiteClicks',
  book_open: 'bookClicks',
  chat_open: 'chatOpens',
  chat_message: 'chatMessages',
  booking_submit: 'bookingsSubmitted'
};

const ALLOWED_ORIGINS = new Set([
  'https://kedirectory.co.ke',
  'https://www.kedirectory.co.ke',
  'http://localhost:4321',
  'http://127.0.0.1:4321',
  'http://localhost:3000'
]);

const BOT_UA_REGEX = /bot\b|crawler|spider|slurp|googlebot|bingbot|yandex|baiduspider|duckduckbot|semrush|ahrefs|mj12bot|headlesschrome|lighthouse|pagespeed|curl\/|wget\/|python-requests/i;

const ENTITY_CACHE_TTL_MS = 5 * 60 * 1000;
let entityCache = { fetchedAtMs: 0, byKey: new Map(), byDirListingSlug: new Map(), byRouteSlug: new Map() };
const dedupCache = new Map();
const DEDUP_CACHE_MAX = 5000;

function toDateSafe(val) {
  if (!val) return null;
  try {
    if (typeof val.toDate === 'function') return val.toDate();
    if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch (e) {
    return null;
  }
}

function getNairobiDateStr(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  } catch (e) {
    const eat = new Date(date.getTime() + 3 * 60 * 60 * 1000);
    return eat.toISOString().slice(0, 10);
  }
}

function getPreviousMonthKey(monthKey) {
  const parts = String(monthKey || '').split('-').map(Number);
  if (parts.length !== 2 || !parts[0] || !parts[1]) return '';
  const d = new Date(Date.UTC(parts[0], parts[1] - 2, 1));
  return d.toISOString().slice(0, 7);
}

function getDateWindowStrings(days) {
  const clamped = Math.max(1, Math.min(90, Number(days) || 30));
  const now = new Date();
  const dates = [];
  for (let i = clamped - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    dates.push(getNairobiDateStr(d));
  }
  return { days: clamped, dates, startDate: dates[0], endDate: dates[dates.length - 1] };
}

function emptyMetrics() {
  return { views: 0, callClicks: 0, whatsappClicks: 0, mapClicks: 0, websiteClicks: 0, bookClicks: 0, chatOpens: 0, chatMessages: 0, bookingsSubmitted: 0, leads: 0 };
}

function normalizeMetrics(docData) {
  const d = docData || {};
  const views = Number(d.views || 0);
  const callClicks = Number(d.callClicks || 0);
  const whatsappClicks = Number(d.whatsappClicks || 0);
  const mapClicks = Number(d.mapClicks || 0);
  const websiteClicks = Number(d.websiteClicks || 0);
  const bookClicks = Number(d.bookClicks || 0);
  const chatOpens = Number(d.chatOpens || 0);
  const chatMessages = Number(d.chatMessages || 0);
  const bookingsSubmitted = Number(d.bookingsSubmitted || 0);
  const leads = callClicks + whatsappClicks + bookClicks;
  return { views, callClicks, whatsappClicks, mapClicks, websiteClicks, bookClicks, chatOpens, chatMessages, bookingsSubmitted, leads };
}

function addMetrics(target, source) {
  const s = normalizeMetrics(source);
  target.views += s.views;
  target.callClicks += s.callClicks;
  target.whatsappClicks += s.whatsappClicks;
  target.mapClicks += s.mapClicks;
  target.websiteClicks += s.websiteClicks;
  target.bookClicks += s.bookClicks;
  target.chatOpens += s.chatOpens;
  target.chatMessages += s.chatMessages;
  target.bookingsSubmitted += s.bookingsSubmitted;
  target.leads = target.callClicks + target.whatsappClicks + target.bookClicks;
  return target;
}

async function getDocsByRefs(db, refs) {
  if (!Array.isArray(refs) || refs.length === 0) return [];
  const results = [];
  for (let i = 0; i < refs.length; i += 200) {
    const snaps = await db.getAll(...refs.slice(i, i + 200));
    snaps.forEach((s) => results.push(s));
  }
  return results;
}

async function queryDailyDocsForEntities(db, entityKeys, startDate) {
  const docs = [];
  if (!Array.isArray(entityKeys) || entityKeys.length === 0) return docs;
  for (let i = 0; i < entityKeys.length; i += 30) {
    const snap = await db.collection('analyticsDaily')
      .where('entityKey', 'in', entityKeys.slice(i, i + 30))
      .where('date', '>=', startDate)
      .get();
    snap.forEach((d) => docs.push(d.data()));
  }
  return docs;
}

function computePageHealth(item, isLocked, isWorkerMode = false, contextInfo = {}) {
  let score = 0;
  const tips = [];

  const hasPhone = Boolean(String(item.phone || item.phoneDisplay || '').trim());
  const hasWhatsapp = Boolean(String(item.whatsapp || '').trim());
  const hasHours = Boolean(
    typeof item.hours === 'string'
      ? item.hours.trim()
      : (item.hours && (item.hours.weekdays || item.hours.saturday || item.hours.sunday)) || String(item.openingHours || '').trim()
  );
  const hasThumbnail = Boolean(String(item.thumbnail || item.heroImage || '').trim());
  const isGeneratedBanner = item.thumbnailSource === 'generated_banner';
  const galleryCount = Array.isArray(item.gallery)
    ? item.gallery.reduce((sum, cat) => sum + (Array.isArray(cat?.photos) ? cat.photos.length : 0), 0)
    : 0;
  const coords = item.coordinates;
  const hasCoords = Boolean(coords && Number.isFinite(Number(coords.lat)) && Number.isFinite(Number(coords.lng)) && (Number(coords.lat) !== 0 || Number(coords.lng) !== 0));
  const isTownCenterOnly = hasCoords && item.coordinatesSource === 'town_center';
  const hasDirections = String(item.directions || '').trim().length >= 20;
  const hasSummary = String(item.summary || item.description || '').trim().length >= 40;
  const nicheFieldsCount = item.nicheSpecific && typeof item.nicheSpecific === 'object'
    ? Object.values(item.nicheSpecific).filter((v) => Array.isArray(v) ? v.length > 0 : Boolean(v !== null && v !== undefined && String(v).trim() !== '' && v !== false && v !== 0)).length
    : 0;
  const hasStory = String(item.ownerStory || '').trim().length >= 20;
  const sl = item.socialLinks || {};
  const hasOnlineLink = Boolean(
    String(item.website || '').trim() ||
    String(sl.facebook || '').trim() ||
    String(sl.instagram || '').trim() ||
    String(sl.twitter || '').trim()
  );
  const bookingsEnabled = item.bookingsEnabled === true;
  const bookingItemsCount = Array.isArray(item.bookingItems) ? item.bookingItems.filter((i) => i && i.available !== false).length : 0;

  if (hasPhone) score += 10;
  else tips.push({ tip: 'Add business phone number', points: 10, step: 1 });

  if (hasWhatsapp) score += 5;
  else tips.push({ tip: 'Add WhatsApp number for instant chat leads', points: 5, step: 1 });

  if (hasHours) score += 5;
  else tips.push({ tip: 'Add operating hours', points: 5, step: 1 });

  if (hasThumbnail && !isGeneratedBanner) {
    score += 12;
  } else if (hasThumbnail && isGeneratedBanner) {
    score += 6;
    tips.push({ tip: 'Replace auto cover banner with a real shop photo for higher trust', points: 6, step: 4 });
  } else {
    tips.push({ tip: 'Upload main cover photo', points: 12, step: 4 });
  }

  if (!isWorkerMode) {
    if (galleryCount >= 3) score += 8;
    else if (galleryCount > 0) {
      score += 4;
      tips.push({ tip: `Add ${3 - galleryCount} more gallery photo(s) for full visual trust`, points: 4, step: 4 });
    } else {
      tips.push({ tip: 'Upload 3+ categorized gallery photos', points: 8, step: 4 });
    }
  } else {
    if (hasThumbnail && !isGeneratedBanner) score += 8;
    else if (hasThumbnail) score += 4;
  }

  if (hasCoords && !isTownCenterOnly) {
    score += 10;
  } else if (isTownCenterOnly) {
    score += 5;
    tips.push({ tip: 'Replace auto town-center pin with your exact Google Maps shop pin', points: 5, step: 3 });
  } else {
    tips.push({ tip: 'Pin exact Google Maps location', points: 10, step: 3 });
  }

  if (hasDirections) score += 5;
  else tips.push({ tip: 'Write clear local directions (20+ chars)', points: 5, step: 3 });

  if (hasSummary) score += 8;
  else tips.push({ tip: 'Write a detailed business summary', points: 8, step: 2 });

  if (nicheFieldsCount >= 2) score += 7;
  else tips.push({ tip: 'Fill out category-specific details', points: 7, step: 3 });

  if (!isWorkerMode) {
    if (hasStory) score += 5;
    else tips.push({ tip: 'Add your Business Story (E-E-A-T trust)', points: 5, step: 2 });
  } else {
    if (hasSummary && hasDirections) score += 5;
  }

  if (hasOnlineLink) score += 5;
  else tips.push({ tip: 'Add website or social media link', points: 5, step: 1 });

  if (!isWorkerMode) {
    if (!isLocked) score += 10;
    else tips.push({ tip: 'Renew subscription to unlock Call, WhatsApp & Order/Booking actions', points: 10, step: 'renew' });

    if (bookingsEnabled && bookingItemsCount >= 1) score += 10;
    else if (bookingsEnabled) {
      score += 5;
      tips.push({ tip: 'Add items & KES prices to your Online Shop / Booking Page', points: 5, step: 'booking' });
    } else {
      tips.push({ tip: 'Enable Online Shop / Bookings & direct M-Pesa setup', points: 10, step: 'booking' });
    }
  } else {
    if (contextInfo.liveOnSite) score += 10;
    else tips.push({ tip: 'Publish site so page goes live on kedirectory.co.ke', points: 10, step: 'publish' });

    if (hasPhone && hasThumbnail && !isGeneratedBanner && hasCoords && !isTownCenterOnly && hasSummary) score += 10;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const grade = score >= 85 ? 'Excellent' : score >= 65 ? 'Good' : score >= 45 ? 'Fair' : 'Needs Work';
  return { score, grade, tips };
}

function getStandingDetails(item, isListingLocked, now = new Date()) {
  if (!item || item.verified !== true) {
    return { status: 'unclaimed', daysRemaining: null, locked: false };
  }
  const locked = isListingLocked(item, now);
  if (locked) {
    return { status: 'locked', daysRemaining: 0, locked: true };
  }
  if (item.actionsLocked === false) {
    const end = toDateSafe(item.actionsUnlockedUntil);
    const days = end ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))) : null;
    if (days !== null && days <= 14) {
      return { status: 'renewal_due', daysRemaining: days, locked: false };
    }
    return { status: 'paid', daysRemaining: days, locked: false };
  }
  const trialEnd = toDateSafe(item.trialEndsAt);
  const days = trialEnd ? Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))) : null;
  return { status: 'trial', daysRemaining: days, locked: false };
}

module.exports = function ({ functions, admin, isAdmin, isListingLocked, requireActiveWorker, lifecycleHelpers = null }) {
  const db = admin.firestore();

  async function refreshEntityCacheIfNeeded() {
    const nowMs = Date.now();
    if (entityCache.fetchedAtMs && (nowMs - entityCache.fetchedAtMs) < ENTITY_CACHE_TTL_MS && entityCache.byKey.size > 0) {
      return entityCache;
    }

    const byKey = new Map();
    const byDirListingSlug = new Map();
    const byRouteSlug = new Map();

    const [dirSnap, bizSnap] = await Promise.all([
      db.collection('directories').where('status', '==', 'published').get(),
      db.collection('businesses').where('status', '==', 'published').get()
    ]);

    dirSnap.forEach((doc) => {
      const d = doc.data() || {};
      const dirId = doc.id;
      const hubKey = `hub__${dirId}`;
      byKey.set(hubKey, {
        entityKey: hubKey,
        entityType: 'directory',
        directoryId: dirId,
        listingId: null,
        businessId: null,
        slug: dirId,
        name: `${d.nicheDisplay || d.nicheSlug || ''} in ${d.locationDisplay || d.location || ''}`.trim() || dirId,
        nicheSlug: d.nicheSlug || '',
        nicheDisplay: d.nicheDisplay || d.nicheSlug || '',
        locationSlug: d.location || '',
        locationDisplay: d.locationDisplay || d.location || '',
        ownerUid: null,
        createdByWorkerUid: d.createdByWorkerUid || null,
        verified: false
      });

      const listings = Array.isArray(d.listings) ? d.listings : [];
      listings.forEach((l) => {
        if (!l) return;
        const lId = String(l.id || l.slug || '').trim();
        const lSlug = String(l.slug || l.id || '').trim();
        if (!lId && !lSlug) return;
        const eKey = `dir__${dirId}__${lId}`;
        const meta = {
          entityKey: eKey,
          entityType: 'listing',
          directoryId: dirId,
          listingId: lId,
          businessId: null,
          slug: lSlug,
          name: l.name || lSlug,
          nicheSlug: d.nicheSlug || '',
          nicheDisplay: d.nicheDisplay || d.nicheSlug || '',
          locationSlug: d.location || '',
          locationDisplay: d.locationDisplay || d.location || '',
          phoneDisplay: l.phoneDisplay || l.phone || '',
          url: `https://kedirectory.co.ke/${dirId}/${lSlug}/`,
          ownerUid: l.ownerUid || null,
          createdByWorkerUid: l.createdByWorkerUid || null,
          verified: l.verified === true,
          actionsLocked: l.actionsLocked,
          actionsUnlockedUntil: l.actionsUnlockedUntil || null,
          trialEndsAt: l.trialEndsAt || null
        };
        byKey.set(eKey, meta);
        if (lSlug) byDirListingSlug.set(`${dirId.toLowerCase()}__${lSlug.toLowerCase()}`, meta);
        if (lId) byDirListingSlug.set(`${dirId.toLowerCase()}__${lId.toLowerCase()}`, meta);
      });
    });

    bizSnap.forEach((doc) => {
      const b = doc.data() || {};
      const bizId = doc.id;
      const bSlug = String(b.slug || bizId).trim();
      const eKey = `biz__${bizId}`;
      const routeDir = String(b.routeDirectory || '').trim();
      const liveUrl = b.routeType === 'niche_location' && routeDir
        ? `https://kedirectory.co.ke/${routeDir}/${bSlug}/`
        : `https://kedirectory.co.ke/business/${bSlug}/`;
      const meta = {
        entityKey: eKey,
        entityType: 'business',
        directoryId: '__business__',
        listingId: null,
        businessId: bizId,
        slug: bSlug,
        name: b.name || bSlug,
        nicheSlug: b.nicheSlug || '',
        nicheDisplay: b.nicheDisplay || b.category || b.nicheSlug || '',
        locationSlug: b.locationSlug || b.location || '',
        locationDisplay: b.locationDisplay || b.location || '',
        phoneDisplay: b.phoneDisplay || b.phone || '',
        url: liveUrl,
        ownerUid: b.ownerUid || null,
        createdByWorkerUid: b.createdByWorkerUid || null,
        verified: b.verified === true,
        actionsLocked: b.actionsLocked,
        actionsUnlockedUntil: b.actionsUnlockedUntil || null,
        trialEndsAt: b.trialEndsAt || null
      };
      byKey.set(eKey, meta);
      if (routeDir && bSlug) {
        byRouteSlug.set(`${routeDir.toLowerCase()}__${bSlug.toLowerCase()}`, meta);
      }
      if (bSlug) {
        byRouteSlug.set(`__business__${bSlug.toLowerCase()}`, meta);
        byRouteSlug.set(`business__${bSlug.toLowerCase()}`, meta);
      }
      byRouteSlug.set(`__id__${bizId.toLowerCase()}`, meta);
    });

    byKey.set('site__home', {
      entityKey: 'site__home',
      entityType: 'homepage',
      directoryId: null,
      listingId: null,
      businessId: null,
      slug: '',
      name: 'Kedirectory Homepage',
      nicheSlug: '',
      nicheDisplay: '',
      locationSlug: '',
      locationDisplay: '',
      ownerUid: null,
      createdByWorkerUid: null,
      verified: false
    });

    entityCache = { fetchedAtMs: nowMs, byKey, byDirListingSlug, byRouteSlug };
    return entityCache;
  }

  function resolveTrackingEntity(cache, payload) {
    const type = String(payload.targetType || '').trim().toLowerCase();
    const dirId = String(payload.directoryId || '').trim().slice(0, 140);
    const listingId = String(payload.listingId || '').trim().slice(0, 140);
    const businessId = String(payload.businessId || '').trim().slice(0, 160);
    const slug = String(payload.slug || '').trim().slice(0, 140);

    if (type === 'homepage') return cache.byKey.get('site__home');
    if (type === 'directory' && dirId) return cache.byKey.get(`hub__${dirId}`) || null;

    if (type === 'business') {
      if (businessId && cache.byKey.has(`biz__${businessId}`)) return cache.byKey.get(`biz__${businessId}`);
      if (businessId && cache.byRouteSlug.has(`__id__${businessId.toLowerCase()}`)) return cache.byRouteSlug.get(`__id__${businessId.toLowerCase()}`);
      if (dirId && slug && cache.byRouteSlug.has(`${dirId.toLowerCase()}__${slug.toLowerCase()}`)) return cache.byRouteSlug.get(`${dirId.toLowerCase()}__${slug.toLowerCase()}`);
      if (listingId && cache.byKey.has(`biz__${listingId}`)) return cache.byKey.get(`biz__${listingId}`);
      if (slug && cache.byRouteSlug.has(`__business__${slug.toLowerCase()}`)) return cache.byRouteSlug.get(`__business__${slug.toLowerCase()}`);
      if (dirId && listingId && cache.byRouteSlug.has(`${dirId.toLowerCase()}__${listingId.toLowerCase()}`)) return cache.byRouteSlug.get(`${dirId.toLowerCase()}__${listingId.toLowerCase()}`);
      return null;
    }

    if (type === 'listing') {
      if (businessId && cache.byKey.has(`biz__${businessId}`)) return cache.byKey.get(`biz__${businessId}`);
      if (dirId && listingId && cache.byKey.has(`dir__${dirId}__${listingId}`)) return cache.byKey.get(`dir__${dirId}__${listingId}`);
      if (dirId && slug && cache.byDirListingSlug.has(`${dirId.toLowerCase()}__${slug.toLowerCase()}`)) return cache.byDirListingSlug.get(`${dirId.toLowerCase()}__${slug.toLowerCase()}`);
      if (dirId && listingId && cache.byDirListingSlug.has(`${dirId.toLowerCase()}__${listingId.toLowerCase()}`)) return cache.byDirListingSlug.get(`${dirId.toLowerCase()}__${listingId.toLowerCase()}`);
      if (dirId && slug && cache.byRouteSlug.has(`${dirId.toLowerCase()}__${slug.toLowerCase()}`)) return cache.byRouteSlug.get(`${dirId.toLowerCase()}__${slug.toLowerCase()}`);
      if (slug && cache.byRouteSlug.has(`__business__${slug.toLowerCase()}`)) return cache.byRouteSlug.get(`__business__${slug.toLowerCase()}`);
      return null;
    }
    return null;
  }

  function shouldDedupEvent(ipHash, entityKey, eventType) {
    const nowMs = Date.now();
    const key = `${ipHash}|${entityKey}|${eventType}`;
    const ttlMs = eventType === 'view' ? 15 * 60 * 1000 : eventType === 'chat_message' ? 5 * 1000 : 2 * 60 * 1000;
    const prevMs = dedupCache.get(key);
    if (prevMs && (nowMs - prevMs) < ttlMs) return true;
    if (dedupCache.size >= DEDUP_CACHE_MAX) {
      const oldestKey = dedupCache.keys().next().value;
      if (oldestKey) dedupCache.delete(oldestKey);
    }
    dedupCache.set(key, nowMs);
    return false;
  }

  async function maybeSendHotLead5Alert(entity, totalRef, now, nowIso) {
    if (!lifecycleHelpers || !entity || entity.verified !== true) return;
    if (entity.entityType !== 'listing' && entity.entityType !== 'business') return;
    const standing = getStandingDetails(entity, isListingLocked, now);
    if (standing.status !== 'trial') return;

    const txResult = await db.runTransaction(async (t) => {
      const snap = await t.get(totalRef);
      if (!snap.exists) return { triggered: false };
      const d = snap.data() || {};
      if (d.hotLead5AlertSent === true) return { triggered: false };

      const callClicks = Number(d.callClicks || 0);
      const whatsappClicks = Number(d.whatsappClicks || 0);
      const mapClicks = Number(d.mapClicks || 0);
      const bookClicks = Number(d.bookClicks || 0);
      const chatOpens = Number(d.chatOpens || 0);
      const bookingsSubmitted = Number(d.bookingsSubmitted || 0);
      const hotLeadCount = callClicks + whatsappClicks + mapClicks + bookClicks + chatOpens + bookingsSubmitted;

      if (hotLeadCount < HOT_LEAD_THRESHOLD) return { triggered: false };

      t.set(totalRef, {
        hotLead5AlertSent: true,
        hotLead5AlertSentAt: nowIso,
        hotLead5Count: hotLeadCount
      }, { merge: true });

      return {
        triggered: true,
        hotLeadCount,
        breakdown: { callClicks, whatsappClicks, mapClicks, bookClicks, chatOpens, bookingsSubmitted }
      };
    });

    if (!txResult || !txResult.triggered) return;

    const b = txResult.breakdown;
    const summaryParts = [
      b.callClicks ? `${b.callClicks} call` : '',
      b.whatsappClicks ? `${b.whatsappClicks} WA` : '',
      b.mapClicks ? `${b.mapClicks} map` : '',
      b.bookClicks ? `${b.bookClicks} shop/book` : '',
      b.chatOpens ? `${b.chatOpens} AI chat` : '',
      b.bookingsSubmitted ? `${b.bookingsSubmitted} orders` : ''
    ].filter(Boolean).join(', ');

    const targetId = entity.entityType === 'business' ? entity.businessId : entity.listingId;
    const msg = `"${entity.name}" (${entity.locationDisplay}) just crossed ${txResult.hotLeadCount} trial leads (${summaryParts})! Great time to follow up for conversion.`;

    await lifecycleHelpers.createAdminNotification({
      type: 'hot_lead_milestone',
      title: `Hot Lead (${txResult.hotLeadCount}): ${entity.name}`,
      message: msg,
      targetType: entity.entityType,
      directoryId: entity.directoryId,
      targetId,
      targetName: entity.name,
      ownerPhone: entity.phoneDisplay || '',
      url: entity.url || '',
      actionTab: 'claims',
      meta: { hotLeadCount: txResult.hotLeadCount, ...b }
    }).catch((e) => console.warn('[hotLead5] admin notify failed:', e.message));

    if (entity.createdByWorkerUid) {
      await lifecycleHelpers.createWorkerNotification({
        workerUid: entity.createdByWorkerUid,
        type: 'hot_lead_milestone',
        targetType: entity.entityType,
        directoryId: entity.directoryId,
        targetId,
        targetName: entity.name,
        message: `🔥 Hot Lead! "${entity.name}" just reached ${txResult.hotLeadCount} real customer leads during its free trial (${summaryParts}). Follow up now!`
      }).catch((e) => console.warn('[hotLead5] worker notify failed:', e.message));
    }
  }

  // =========================================================================
  // 1. PUBLIC EVENT TRACKER (HTTP onRequest)
  // =========================================================================
  const trackAnalyticsEvent = functions.runWith({ timeoutSeconds: 30, memory: '256MB' }).https.onRequest(async (req, res) => {
    const origin = String(req.headers.origin || '').trim();
    if (ALLOWED_ORIGINS.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
    } else {
      res.set('Access-Control-Allow-Origin', 'https://kedirectory.co.ke');
    }
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(204).send('');
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

    const ua = String(req.headers['user-agent'] || '');
    if (!ua || BOT_UA_REGEX.test(ua)) return res.status(200).json({ ok: true, ignored: 'bot' });

    let body = {};
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body && typeof req.body === 'object' ? req.body : {});
    } catch (e) {
      return res.status(400).json({ ok: false, error: 'Invalid JSON' });
    }

    const eventType = String(body.eventType || '').trim();
    const metricField = ALLOWED_EVENTS[eventType];
    if (!metricField) return res.status(400).json({ ok: false, error: 'Invalid eventType' });

    const rawIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
    const ipHash = crypto.createHash('sha256').update(`${rawIp}|${ua.slice(0, 80)}`).digest('hex').slice(0, 24);

    try {
      const cache = await refreshEntityCacheIfNeeded();
      const entity = resolveTrackingEntity(cache, body);
      if (!entity) return res.status(200).json({ ok: true, ignored: 'unknown_entity' });
      if (shouldDedupEvent(ipHash, entity.entityKey, eventType)) return res.status(200).json({ ok: true, deduped: true });

      const now = new Date();
      const nowIso = now.toISOString();
      const dateStr = getNairobiDateStr(now);
      const monthStr = dateStr.slice(0, 7);
      const inc = admin.firestore.FieldValue.increment(1);

      const batch = db.batch();
      const totalRef = db.collection('analyticsTotals').doc(entity.entityKey);
      batch.set(totalRef, {
        entityKey: entity.entityKey, entityType: entity.entityType, directoryId: entity.directoryId,
        listingId: entity.listingId, businessId: entity.businessId, slug: entity.slug, name: entity.name,
        nicheSlug: entity.nicheSlug, nicheDisplay: entity.nicheDisplay, locationSlug: entity.locationSlug,
        locationDisplay: entity.locationDisplay, ownerUid: entity.ownerUid, createdByWorkerUid: entity.createdByWorkerUid,
        [metricField]: inc, lastEventAt: nowIso, updatedAt: nowIso
      }, { merge: true });

      const dailyRef = db.collection('analyticsDaily').doc(`${dateStr}__${entity.entityKey}`);
      batch.set(dailyRef, {
        date: dateStr, month: monthStr, entityKey: entity.entityKey, entityType: entity.entityType,
        directoryId: entity.directoryId, listingId: entity.listingId, businessId: entity.businessId,
        ownerUid: entity.ownerUid, createdByWorkerUid: entity.createdByWorkerUid,
        [metricField]: inc, updatedAt: nowIso
      }, { merge: true });

      const siteTotalRef = db.collection('analyticsTotals').doc('site__global');
      batch.set(siteTotalRef, { entityKey: 'site__global', entityType: 'site', name: 'Kedirectory Platform Total', [metricField]: inc, lastEventAt: nowIso, updatedAt: nowIso }, { merge: true });

      const siteDailyRef = db.collection('analyticsDaily').doc(`${dateStr}__SITE`);
      batch.set(siteDailyRef, { date: dateStr, month: monthStr, entityKey: 'site__global', entityType: 'site', [metricField]: inc, updatedAt: nowIso }, { merge: true });

      await batch.commit();

      if (HOT_LEAD_EVENTS.has(eventType)) {
        await maybeSendHotLead5Alert(entity, totalRef, now, nowIso).catch((err) => {
          console.warn('[maybeSendHotLead5Alert] warning:', err.message);
        });
      }

      return res.status(200).json({ ok: true });
    } catch (err) {
      console.error('[trackAnalyticsEvent] error:', err);
      return res.status(500).json({ ok: false });
    }
  });
// =========================================================================
  // 2. ADMIN: FULL SYSTEM HEALTH & ECOSYSTEM ANALYTICS
  // =========================================================================
  const adminGetAnalytics = functions.runWith({ timeoutSeconds: 120, memory: '512MB' }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const now = new Date();
    const currentMonthKey = getNairobiDateStr(now).slice(0, 7);
    const prevMonthKey = getPreviousMonthKey(currentMonthKey);
    const { days, dates, startDate } = getDateWindowStrings(data?.days || 30);

    try {
      const [
        dirSnap, bizSnap, claimsPendingSnap, subsPendingSnap, paymentsSnap, topUpsSnap,
        walletsSnap, bookingsSnap, workersSnap, unreadNotifsSnap, buildStatusSnap, totalsSnap, periodDailySnap
      ] = await Promise.all([
        db.collection('directories').get(),
        db.collection('businesses').get(),
        db.collection('claims').where('status', '==', 'pending').get(),
        db.collection('listingSubmissions').where('status', '==', 'pending').get(),
        db.collection('paymentRequests').orderBy('createdAt', 'desc').limit(500).get(),
        db.collection('walletTopUpRequests').orderBy('createdAt', 'desc').limit(500).get(),
        db.collection('wallets').get(),
        db.collection('bookings').orderBy('createdAt', 'desc').limit(1000).get(),
        db.collection('workers').get(),
        db.collection('adminNotifications').where('read', '==', false).get(),
        db.collection('system').doc('build_status').get(),
        db.collection('analyticsTotals').get(),
        db.collection('analyticsDaily').where('date', '>=', startDate).get()
      ]);

      let totalDirectories = 0, publishedDirectories = 0, draftDirectories = 0;
      let totalDirectoryListings = 0, totalStandaloneBusinesses = 0;
      let claimedCount = 0, unclaimedCount = 0, activePaidCount = 0, activeTrialCount = 0, renewalDueCount = 0, lockedCount = 0;
      let bookingsEnabledCount = 0, potentialAnnualKES = 0, activePayingAnnualKES = 0;
      let upcomingRenewal30dCount = 0, upcomingRenewal30dKES = 0, healthScoreSum = 0;

      const entityMetaMap = new Map(), nicheAgg = new Map(), townAgg = new Map(), workerMap = new Map(), standaloneGroups = new Map();

      workersSnap.forEach((doc) => {
        const w = doc.data() || {};
        workerMap.set(doc.id, { uid: doc.id, name: w.name || w.email || doc.id, email: w.email || '', active: w.active === true, lastSeenAt: w.lastSeenAt || null, pagesCreated: 0, claimedCount: 0, paidCount: 0, views: 0, leads: 0 });
      });

      function ensureWorker(uid) {
        if (!uid) return null;
        if (!workerMap.has(uid)) {
          workerMap.set(uid, { uid, name: uid.slice(0, 8) + '...', email: '', active: false, lastSeenAt: null, pagesCreated: 0, claimedCount: 0, paidCount: 0, views: 0, leads: 0 });
        }
        return workerMap.get(uid);
      }

      function addGroupStat(map, key, label) {
        const k = String(key || '').trim();
        if (!k) return null;
        if (!map.has(k)) map.set(k, { key: k, label: label || k, listings: 0, views: 0, leads: 0 });
        map.get(k).listings += 1;
        return map.get(k);
      }

      dirSnap.forEach((doc) => {
        const d = doc.data() || {};
        totalDirectories += 1;
        const isDirPublished = d.status === 'published';
        if (isDirPublished) publishedDirectories += 1; else draftDirectories += 1;

        const dirId = doc.id;
        const nicheDisplay = d.nicheDisplay || d.nicheSlug || 'Business';
        const locationDisplay = d.locationDisplay || d.location || 'Kenya';
        entityMetaMap.set(`hub__${dirId}`, { entityKey: `hub__${dirId}`, entityType: 'directory', name: `${nicheDisplay} in ${locationDisplay}`, nicheSlug: d.nicheSlug || '', nicheDisplay, locationSlug: d.location || '', locationDisplay, published: isDirPublished, url: `https://kedirectory.co.ke/${dirId}/` });

        (Array.isArray(d.listings) ? d.listings : []).forEach((l) => {
          if (!l) return;
          totalDirectoryListings += 1;
          const priceKES = Number(l.annualPriceKES) > 0 ? Number(l.annualPriceKES) : DEFAULT_ANNUAL_PRICE_KES;
          potentialAnnualKES += priceKES;
          const standing = getStandingDetails(l, isListingLocked, now);
          const isClaimed = l.verified === true;
          if (isClaimed) claimedCount += 1; else unclaimedCount += 1;
          if (standing.status === 'paid') { activePaidCount += 1; activePayingAnnualKES += priceKES; }
          else if (standing.status === 'renewal_due') { activePaidCount += 1; renewalDueCount += 1; activePayingAnnualKES += priceKES; }
          else if (standing.status === 'trial') activeTrialCount += 1;
          else if (standing.status === 'locked') lockedCount += 1;
          if ((standing.status === 'paid' || standing.status === 'renewal_due') && standing.daysRemaining !== null && standing.daysRemaining <= 30) { upcomingRenewal30dCount += 1; upcomingRenewal30dKES += priceKES; }
          if (l.bookingsEnabled === true) bookingsEnabledCount += 1;
          const pageHealth = computePageHealth(l, standing.locked, false);
          healthScoreSum += pageHealth.score;

          const lId = String(l.id || l.slug || '').trim();
          const eKey = `dir__${dirId}__${lId}`;
          entityMetaMap.set(eKey, { entityKey: eKey, entityType: 'listing', directoryId: dirId, name: l.name || lId, nicheSlug: d.nicheSlug || '', nicheDisplay, locationSlug: d.location || '', locationDisplay, url: `https://kedirectory.co.ke/${dirId}/${l.slug || lId}/`, createdByWorkerUid: l.createdByWorkerUid || null, verified: isClaimed, standingStatus: standing.status, healthScore: pageHealth.score, published: isDirPublished });
          addGroupStat(nicheAgg, d.nicheSlug || nicheDisplay, nicheDisplay);
          addGroupStat(townAgg, d.location || locationDisplay, locationDisplay);
          if (l.createdByWorkerUid) { const w = ensureWorker(l.createdByWorkerUid); if (w) { w.pagesCreated += 1; if (isClaimed) w.claimedCount += 1; if (standing.status === 'paid' || standing.status === 'renewal_due') w.paidCount += 1; } }
        });
      });

      bizSnap.forEach((doc) => {
        const b = doc.data() || {};
        totalStandaloneBusinesses += 1;
        const priceKES = Number(b.annualPriceKES) > 0 ? Number(b.annualPriceKES) : DEFAULT_ANNUAL_PRICE_KES;
        potentialAnnualKES += priceKES;
        const standing = getStandingDetails(b, isListingLocked, now);
        const isClaimed = b.verified === true;
        if (isClaimed) claimedCount += 1; else unclaimedCount += 1;
        if (standing.status === 'paid') { activePaidCount += 1; activePayingAnnualKES += priceKES; }
        else if (standing.status === 'renewal_due') { activePaidCount += 1; renewalDueCount += 1; activePayingAnnualKES += priceKES; }
        else if (standing.status === 'trial') activeTrialCount += 1;
        else if (standing.status === 'locked') lockedCount += 1;
        if ((standing.status === 'paid' || standing.status === 'renewal_due') && standing.daysRemaining !== null && standing.daysRemaining <= 30) { upcomingRenewal30dCount += 1; upcomingRenewal30dKES += priceKES; }
        if (b.bookingsEnabled === true) bookingsEnabledCount += 1;
        const pageHealth = computePageHealth(b, standing.locked, false);
        healthScoreSum += pageHealth.score;

        const bizId = doc.id;
        const nicheDisplay = b.nicheDisplay || b.category || b.nicheSlug || 'Business';
        const locationDisplay = b.locationDisplay || b.location || 'Kenya';
        const liveUrl = b.routeType === 'niche_location' && b.routeDirectory ? `https://kedirectory.co.ke/${b.routeDirectory}/${b.slug || bizId}/` : `https://kedirectory.co.ke/business/${b.slug || bizId}/`;
        const isBizPublished = b.status === 'published';
        const eKey = `biz__${bizId}`;
        entityMetaMap.set(eKey, { entityKey: eKey, entityType: 'business', directoryId: '__business__', name: b.name || bizId, nicheSlug: b.nicheSlug || '', nicheDisplay, locationSlug: b.locationSlug || b.location || '', locationDisplay, url: liveUrl, createdByWorkerUid: b.createdByWorkerUid || null, verified: isClaimed, standingStatus: standing.status, healthScore: pageHealth.score, published: isBizPublished });
        addGroupStat(nicheAgg, b.nicheSlug || nicheDisplay, nicheDisplay);
        addGroupStat(townAgg, b.locationSlug || b.location || locationDisplay, locationDisplay);
        if (isBizPublished && b.routeType === 'niche_location' && b.nicheSlug && (b.locationSlug || b.location)) {
          const gKey = `${b.nicheSlug}__${b.locationSlug || b.location}`;
          standaloneGroups.set(gKey, (standaloneGroups.get(gKey) || 0) + 1);
        }
        if (b.createdByWorkerUid) { const w = ensureWorker(b.createdByWorkerUid); if (w) { w.pagesCreated += 1; if (isClaimed) w.claimedCount += 1; if (standing.status === 'paid' || standing.status === 'renewal_due') w.paidCount += 1; } }
      });

      const totalBusinessPages = totalDirectoryListings + totalStandaloneBusinesses;
      const claimRatePct = totalBusinessPages > 0 ? Math.round((claimedCount / totalBusinessPages) * 100) : 0;
      const avgPageHealthScore = totalBusinessPages > 0 ? Math.round(healthScoreSum / totalBusinessPages) : 0;
      let directoryOpportunitiesCount = 0;
      standaloneGroups.forEach((cnt) => { if (cnt >= 3) directoryOpportunitiesCount += 1; });

      let collectedAnnualKES = 0, collectedAnnualThisMonthKES = 0, collectedAnnualLastMonthKES = 0;
      let approvedPaymentsCount = 0, pendingPaymentsCount = 0, pendingPaymentsKES = 0;
      paymentsSnap.forEach((doc) => {
        const p = doc.data() || {};
        const amt = Number(p.amountKES || DEFAULT_ANNUAL_PRICE_KES);
        if (p.status === 'approved') {
          approvedPaymentsCount += 1; collectedAnnualKES += amt;
          const dt = toDateSafe(p.approvedAt || p.createdAt);
          if (dt) { const mk = getNairobiDateStr(dt).slice(0, 7); if (mk === currentMonthKey) collectedAnnualThisMonthKES += amt; else if (mk === prevMonthKey) collectedAnnualLastMonthKES += amt; }
        } else if (p.status === 'pending') { pendingPaymentsCount += 1; pendingPaymentsKES += amt; }
      });

      let collectedWalletTopUpsKES = 0, collectedTopUpsThisMonthKES = 0, collectedTopUpsLastMonthKES = 0, pendingWalletTopUpsCount = 0;
      topUpsSnap.forEach((doc) => {
        const t = doc.data() || {};
        const amt = Number(t.amountKES || 0);
        if (t.status === 'approved') {
          collectedWalletTopUpsKES += amt;
          const dt = toDateSafe(t.approvedAt || t.createdAt);
          if (dt) { const mk = getNairobiDateStr(dt).slice(0, 7); if (mk === currentMonthKey) collectedTopUpsThisMonthKES += amt; else if (mk === prevMonthKey) collectedTopUpsLastMonthKES += amt; }
        } else if (t.status === 'pending') pendingWalletTopUpsCount += 1;
      });

      const totalCashCollectedKES = collectedAnnualKES + collectedWalletTopUpsKES;
      const collectedThisMonthKES = collectedAnnualThisMonthKES + collectedTopUpsThisMonthKES;
      const collectedLastMonthKES = collectedAnnualLastMonthKES + collectedTopUpsLastMonthKES;

      let totalWalletBalanceKES = 0, smsSentThisMonth = 0;
      walletsSnap.forEach((doc) => {
        const w = doc.data() || {};
        totalWalletBalanceKES += Number(w.balanceKES || 0);
        if (!w.monthKey || w.monthKey === currentMonthKey) smsSentThisMonth += Number(w.smsSentThisMonth || 0);
      });

      const bookingsFunnel = { total: 0, pending: 0, confirmed: 0, completed: 0, declined: 0, cancelled: 0, expired: 0, conversionRatePct: 0, totalEstimatedKES: 0, confirmedOrCompletedKES: 0 };
      const bookingsCountByEntity = new Map();
      bookingsSnap.forEach((doc) => {
        const b = doc.data() || {};
        const st = String(b.status || 'pending').toLowerCase();
        const est = Number(b.estimatedTotalKES || 0);
        bookingsFunnel.total += 1; bookingsFunnel.totalEstimatedKES += est;
        if (Object.prototype.hasOwnProperty.call(bookingsFunnel, st)) bookingsFunnel[st] += 1;
        if (st === 'confirmed' || st === 'completed') bookingsFunnel.confirmedOrCompletedKES += est;
        const bKey = b.targetType === 'business' || b.directoryId === '__business__' ? `biz__${b.businessId || b.listingId}` : `dir__${b.directoryId}__${b.listingId || b.listingSlug}`;
        bookingsCountByEntity.set(bKey, (bookingsCountByEntity.get(bKey) || 0) + 1);
      });
      if (bookingsFunnel.total > 0) bookingsFunnel.conversionRatePct = Math.round(((bookingsFunnel.confirmed + bookingsFunnel.completed) / bookingsFunnel.total) * 100);

      let unreadAlerts = 0, brokenAssetsCount = 0, creationFailuresCount = 0;
      unreadNotifsSnap.forEach((doc) => {
        const n = doc.data() || {}; unreadAlerts += 1;
        if (n.type === 'broken_asset_detected') brokenAssetsCount += 1;
        if (n.type === 'creation_failed') creationFailuresCount += 1;
      });

      const buildData = buildStatusSnap.exists ? (buildStatusSnap.data() || {}) : {};
      const buildStatus = { dirty: buildData.dirty === true, lastDeployedAt: buildData.lastDeployedAt || null, lastDirtyAt: buildData.lastDirtyAt || null, lastDirtyReason: buildData.lastDirtyReason || '' };

      const allTimeMetrics = emptyMetrics(), periodMetrics = emptyMetrics();
      const dailyMap = new Map(); dates.forEach((d) => dailyMap.set(d, { date: d, ...emptyMetrics() }));
      const entityAllTimeMap = new Map(), entityPeriodMap = new Map();

      totalsSnap.forEach((doc) => {
        const dataDoc = doc.data() || {};
        if (doc.id === 'site__global') { addMetrics(allTimeMetrics, dataDoc); return; }
        entityAllTimeMap.set(doc.id, normalizeMetrics(dataDoc));
      });
      periodDailySnap.forEach((doc) => {
        const dataDoc = doc.data() || {};
        if (dataDoc.entityKey === 'site__global') { addMetrics(periodMetrics, dataDoc); const daySlot = dailyMap.get(dataDoc.date); if (daySlot) addMetrics(daySlot, dataDoc); return; }
        if (dataDoc.entityKey) { if (!entityPeriodMap.has(dataDoc.entityKey)) entityPeriodMap.set(dataDoc.entityKey, emptyMetrics()); addMetrics(entityPeriodMap.get(dataDoc.entityKey), dataDoc); }
      });

      const topBusinesses = [], topDirectories = [], underperformingPages = [];
      let zeroViewPagesCount = 0;
      const claimedVsUnclaimed = { claimedPages: 0, claimedViewsPeriod: 0, claimedLeadsPeriod: 0, unclaimedPages: 0, unclaimedViewsPeriod: 0, unclaimedLeadsPeriod: 0 };

      entityMetaMap.forEach((meta, eKey) => {
        const pM = entityPeriodMap.get(eKey) || emptyMetrics();
        const aM = entityAllTimeMap.get(eKey) || emptyMetrics();
        if (meta.entityType === 'directory') {
          topDirectories.push({ entityKey: eKey, name: meta.name, url: meta.url, period: pM, allTime: aM });
        } else if (meta.entityType === 'listing' || meta.entityType === 'business') {
          const itemObj = { entityKey: eKey, entityType: meta.entityType, name: meta.name, nicheDisplay: meta.nicheDisplay, locationDisplay: meta.locationDisplay, url: meta.url, verified: meta.verified, standingStatus: meta.standingStatus, healthScore: meta.healthScore, bookingsCount: bookingsCountByEntity.get(eKey) || 0, period: pM, allTime: aM };
          topBusinesses.push(itemObj);
          if (meta.verified) { claimedVsUnclaimed.claimedPages += 1; claimedVsUnclaimed.claimedViewsPeriod += pM.views; claimedVsUnclaimed.claimedLeadsPeriod += pM.leads; }
          else { claimedVsUnclaimed.unclaimedPages += 1; claimedVsUnclaimed.unclaimedViewsPeriod += pM.views; claimedVsUnclaimed.unclaimedLeadsPeriod += pM.leads; }
          if (meta.published && aM.views === 0) { zeroViewPagesCount += 1; underperformingPages.push(itemObj); }
          const nKey = meta.nicheSlug || meta.nicheDisplay; if (nKey && nicheAgg.has(nKey)) { nicheAgg.get(nKey).views += pM.views; nicheAgg.get(nKey).leads += pM.leads; }
          const tKey = meta.locationSlug || meta.locationDisplay; if (tKey && townAgg.has(tKey)) { townAgg.get(tKey).views += pM.views; townAgg.get(tKey).leads += pM.leads; }
          if (meta.createdByWorkerUid && workerMap.has(meta.createdByWorkerUid)) { workerMap.get(meta.createdByWorkerUid).views += pM.views; workerMap.get(meta.createdByWorkerUid).leads += pM.leads; }
        }
      });

      topBusinesses.sort((a, b) => (b.period.leads - a.period.leads) || (b.period.views - a.period.views) || (b.allTime.views - a.allTime.views));
      topDirectories.sort((a, b) => (b.period.views - a.period.views) || (b.allTime.views - a.allTime.views));
      underperformingPages.sort((a, b) => (a.healthScore - b.healthScore));
      const topTowns = Array.from(townAgg.values()).sort((a, b) => (b.views - a.views) || (b.listings - a.listings)).slice(0, 10);
      const topNiches = Array.from(nicheAgg.values()).sort((a, b) => (b.views - a.views) || (b.listings - a.listings)).slice(0, 10);
      const workerLeaderboard = Array.from(workerMap.values()).map((w) => ({ ...w, claimRatePct: w.pagesCreated > 0 ? Math.round((w.claimedCount / w.pagesCreated) * 100) : 0, paidRatePct: w.pagesCreated > 0 ? Math.round((w.paidCount / w.pagesCreated) * 100) : 0 })).sort((a, b) => (b.paidCount - a.paidCount) || (b.claimedCount - a.claimedCount) || (b.leads - a.leads) || (b.pagesCreated - a.pagesCreated));

      const healthChecks = [];
      let healthScore = 0;
      if (!buildStatus.dirty) { healthScore += 15; healthChecks.push({ label: 'Site Build Synced', ok: true, detail: 'All published changes deployed', actionTab: 'build' }); } else healthChecks.push({ label: 'Unpublished Changes Waiting', ok: false, detail: buildStatus.lastDirtyReason || 'Pending Astro build', actionTab: 'build' });
      if (brokenAssetsCount === 0) { healthScore += 10; healthChecks.push({ label: 'Asset Integrity', ok: true, detail: '0 broken images/assets detected', actionTab: 'build' }); } else healthChecks.push({ label: `${brokenAssetsCount} Broken Asset Alert(s)`, ok: false, detail: 'Check live alerts drawer', actionTab: 'build' });
      if (creationFailuresCount === 0) { healthScore += 10; healthChecks.push({ label: 'AI Creation Pipeline', ok: true, detail: '0 creation failures', actionTab: 'claims' }); } else healthChecks.push({ label: `${creationFailuresCount} AI Creation Failure(s)`, ok: false, detail: 'Review failed submissions/pages', actionTab: 'claims' });
      const pendingClaims = claimsPendingSnap.size, pendingSubmissions = subsPendingSnap.size;
      if (pendingClaims === 0 && pendingSubmissions === 0) { healthScore += 15; healthChecks.push({ label: 'Claims & Submissions Queue', ok: true, detail: 'All caught up', actionTab: 'claims' }); } else { healthScore += (pendingClaims <= 3 && pendingSubmissions <= 3) ? 9 : 4; healthChecks.push({ label: 'Pending Reviews', ok: false, detail: `${pendingClaims} claim(s), ${pendingSubmissions} new business(es)`, actionTab: 'claims' }); }
      if (pendingPaymentsCount === 0 && pendingWalletTopUpsCount === 0) { healthScore += 15; healthChecks.push({ label: 'M-Pesa Payment Queue', ok: true, detail: 'No unverified payment requests', actionTab: pendingPaymentsCount > 0 ? 'payments' : 'wallets' }); } else { healthScore += 7; healthChecks.push({ label: 'Pending M-Pesa Approvals', ok: false, detail: `${pendingPaymentsCount} subscription(s), ${pendingWalletTopUpsCount} wallet top-up(s)`, actionTab: pendingPaymentsCount > 0 ? 'payments' : 'wallets' }); }
      const lockedPct = totalBusinessPages > 0 ? Math.round((lockedCount / totalBusinessPages) * 100) : 0;
      if (lockedPct <= 15) { healthScore += 15; healthChecks.push({ label: 'Standing & Retention', ok: true, detail: `${lockedPct}% locked (${renewalDueCount} renewal due soon)`, actionTab: 'claims' }); } else { healthScore += 6; healthChecks.push({ label: 'High Locked Ratio', ok: false, detail: `${lockedCount} locked listing(s) (${lockedPct}%) — follow up on renewals`, actionTab: 'claims' }); }
      if (periodMetrics.views > 0) { healthScore += 10; healthChecks.push({ label: 'Visitor Tracking Active', ok: true, detail: `${periodMetrics.views} views & ${periodMetrics.leads} leads in last ${days}d`, actionTab: 'analytics' }); } else healthChecks.push({ label: 'Awaiting Visitor Traffic Data', ok: false, detail: '0 tracked views yet', actionTab: 'analytics' });
      if (bookingsFunnel.pending <= 5) { healthScore += 10; healthChecks.push({ label: 'Order / Booking Responsiveness', ok: true, detail: `${bookingsFunnel.pending} pending`, actionTab: 'bookings' }); } else { healthScore += 4; healthChecks.push({ label: 'Pending Orders / Bookings', ok: false, detail: `${bookingsFunnel.pending} awaiting owner response`, actionTab: 'bookings' }); }
      healthScore = Math.max(0, Math.min(100, healthScore));

      return {
        success: true, days, generatedAt: now.toISOString(),
        systemHealth: { score: healthScore, status: healthScore >= 80 ? 'healthy' : healthScore >= 55 ? 'attention' : 'critical', checks: healthChecks, buildStatus, unreadAlerts, brokenAssetsCount, creationFailuresCount },
        inventory: { totalDirectories, publishedDirectories, draftDirectories, totalDirectoryListings, totalStandaloneBusinesses, totalBusinessPages, claimedCount, unclaimedCount, claimRatePct, activePaidCount, activeTrialCount, renewalDueCount, lockedCount, bookingsEnabledCount, avgPageHealthScore, zeroViewPagesCount },
        revenue: { totalCashCollectedKES, collectedThisMonthKES, collectedLastMonthKES, collectedAnnualKES, collectedAnnualThisMonthKES, collectedAnnualLastMonthKES, approvedPaymentsCount, pendingPaymentsCount, pendingPaymentsKES, potentialAnnualKES, activePayingAnnualKES, upcomingRenewal30dCount, upcomingRenewal30dKES, collectedWalletTopUpsKES, collectedTopUpsThisMonthKES, collectedTopUpsLastMonthKES, pendingWalletTopUpsCount, totalWalletBalanceKES, smsSentThisMonth },
        queues: { pendingClaims, pendingSubmissions, pendingPayments: pendingPaymentsCount, pendingTopUps: pendingWalletTopUpsCount, directoryOpportunitiesCount },
        bookingsFunnel,
        traffic: { periodDays: days, period: { ...periodMetrics, leadConversionPct: periodMetrics.views > 0 ? Math.round((periodMetrics.leads / periodMetrics.views) * 1000) / 10 : 0 }, allTime: allTimeMetrics, claimedVsUnclaimed, dailySeries: Array.from(dailyMap.values()) },
        breakdowns: { topBusinesses: topBusinesses.slice(0, 25), topDirectories: topDirectories.slice(0, 10), underperformingPages: underperformingPages.slice(0, 10), topTowns, topNiches, workerLeaderboard }
      };
    } catch (err) {
      console.error('[adminGetAnalytics] failed:', err);
      throw new functions.https.HttpsError('internal', 'Failed to load analytics: ' + err.message);
    }
  });

  // =========================================================================
  // 3. OWNER: PAGE HEALTH & TRAFFIC ANALYTICS
  // =========================================================================
  const ownerGetAnalytics = functions.runWith({ timeoutSeconds: 120, memory: '256MB' }).https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');
    const uid = context.auth.uid;
    const now = new Date();
    const { days, dates, startDate } = getDateWindowStrings(data?.days || 30);

    try {
      const [dirSnap, bizSnap, walletDoc, bookingsSnap] = await Promise.all([
        db.collection('directories').get(),
        db.collection('businesses').where('ownerUid', '==', uid).get(),
        db.collection('wallets').doc(uid).get(),
        db.collection('bookings').where('ownerUid', '==', uid).get()
      ]);

      const ownedEntities = [];
      dirSnap.forEach((doc) => {
        const d = doc.data() || {}; const dirId = doc.id;
        (Array.isArray(d.listings) ? d.listings : []).forEach((l) => {
          if (!l || (l.ownerUid !== uid && !(Array.isArray(l.coOwnerUids) && l.coOwnerUids.includes(uid)))) return;
          const lId = String(l.id || l.slug || '').trim();
          ownedEntities.push({ entityKey: `dir__${dirId}__${lId}`, targetType: 'listing', directoryId: dirId, targetId: lId, name: l.name || lId, nicheDisplay: d.nicheDisplay || d.nicheSlug || 'Business', locationDisplay: d.locationDisplay || d.location || 'Kenya', liveUrl: `https://kedirectory.co.ke/${dirId}/${l.slug || lId}/`, editUrl: `edit-listing.html?dir=${encodeURIComponent(dirId)}&id=${encodeURIComponent(lId)}`, bookingUrl: `booking-setup.html?dir=${encodeURIComponent(dirId)}&id=${encodeURIComponent(lId)}`, raw: l });
        });
      });
      bizSnap.forEach((doc) => {
        const b = doc.data() || {}; const bizId = doc.id;
        const liveUrl = b.routeType === 'niche_location' && b.routeDirectory ? `https://kedirectory.co.ke/${b.routeDirectory}/${b.slug || bizId}/` : `https://kedirectory.co.ke/business/${b.slug || bizId}/`;
        ownedEntities.push({ entityKey: `biz__${bizId}`, targetType: 'business', directoryId: '__business__', targetId: bizId, name: b.name || bizId, nicheDisplay: b.nicheDisplay || b.category || b.nicheSlug || 'Business', locationDisplay: b.locationDisplay || b.location || 'Kenya', liveUrl, editUrl: `edit-listing.html?dir=__business__&id=${encodeURIComponent(bizId)}`, bookingUrl: `booking-setup.html?dir=__business__&id=${encodeURIComponent(bizId)}`, raw: b });
      });

      const entityKeys = ownedEntities.map((e) => e.entityKey);
      const [totalSnaps, dailyDocs] = await Promise.all([
        getDocsByRefs(db, entityKeys.map((k) => db.collection('analyticsTotals').doc(k))),
        queryDailyDocsForEntities(db, entityKeys, startDate)
      ]);
      const allTimeByKey = new Map(); totalSnaps.forEach((s) => { if (s.exists) allTimeByKey.set(s.id, normalizeMetrics(s.data())); });
      const periodByKey = new Map(); const dailyMap = new Map(); dates.forEach((d) => dailyMap.set(d, { date: d, ...emptyMetrics() }));
      dailyDocs.forEach((d) => { if (!periodByKey.has(d.entityKey)) periodByKey.set(d.entityKey, emptyMetrics()); addMetrics(periodByKey.get(d.entityKey), d); const ds = dailyMap.get(d.date); if (ds) addMetrics(ds, d); });

      const bookingsSummary = { total: 0, pending: 0, confirmed: 0, completed: 0, declined: 0, expired: 0, estimatedKES: 0, confirmedKES: 0 };
      const bookingsByTarget = new Map();
      bookingsSnap.forEach((doc) => {
        const b = doc.data() || {}; const st = String(b.status || 'pending').toLowerCase(); const est = Number(b.estimatedTotalKES || 0);
        bookingsSummary.total += 1; bookingsSummary.estimatedKES += est;
        if (Object.prototype.hasOwnProperty.call(bookingsSummary, st)) bookingsSummary[st] += 1;
        if (st === 'confirmed' || st === 'completed') bookingsSummary.confirmedKES += est;
        const tKey = b.targetType === 'business' || b.directoryId === '__business__' ? `biz__${b.businessId || b.listingId}` : `dir__${b.directoryId}__${b.listingId || b.listingSlug}`;
        bookingsByTarget.set(tKey, (bookingsByTarget.get(tKey) || 0) + 1);
      });

      const walletData = walletDoc.exists ? (walletDoc.data() || {}) : {};
      const balanceKES = Number(walletData.balanceKES || 0);
      const smsPriceKES = Number(walletData.smsPriceKES || 1) > 0 ? Number(walletData.smsPriceKES || 1) : 1;
      const currentMonthKey = getNairobiDateStr(now).slice(0, 7);
      const smsSentThisMonth = (!walletData.monthKey || walletData.monthKey === currentMonthKey) ? Number(walletData.smsSentThisMonth || 0) : 0;

      const totalPeriod = emptyMetrics(), totalAllTime = emptyMetrics();
      let healthSum = 0, activeCount = 0, trialCount = 0, lockedCount = 0;

      const businesses = ownedEntities.map((ent) => {
        const standing = getStandingDetails(ent.raw, isListingLocked, now);
        if (standing.status === 'locked') lockedCount += 1; else if (standing.status === 'trial') trialCount += 1; else activeCount += 1;
        const health = computePageHealth(ent.raw, standing.locked, false);
        healthSum += health.score;
        const pM = periodByKey.get(ent.entityKey) || emptyMetrics();
        const aM = allTimeByKey.get(ent.entityKey) || emptyMetrics();
        addMetrics(totalPeriod, pM); addMetrics(totalAllTime, aM);
        return {
          entityKey: ent.entityKey, targetType: ent.targetType, directoryId: ent.directoryId, targetId: ent.targetId,
          name: ent.name, nicheDisplay: ent.nicheDisplay, locationDisplay: ent.locationDisplay,
          liveUrl: ent.liveUrl, editUrl: ent.editUrl, bookingUrl: ent.bookingUrl,
          verified: ent.raw.verified === true, standingStatus: standing.status, daysRemaining: standing.daysRemaining,
          annualPriceKES: Number(ent.raw.annualPriceKES) > 0 ? Number(ent.raw.annualPriceKES) : DEFAULT_ANNUAL_PRICE_KES,
          healthScore: health.score, healthGrade: health.grade,
          missingTips: health.tips.slice(0, 4).map((t) => ({ tip: t.tip, points: t.points, url: t.step === 'booking' ? ent.bookingUrl : t.step === 'renew' ? null : `${ent.editUrl}&step=${t.step}` })),
          period: pM, allTime: aM, bookingsCount: bookingsByTarget.get(ent.entityKey) || 0
        };
      });
      businesses.sort((a, b) => (b.period.leads - a.period.leads) || (b.period.views - a.period.views) || (b.healthScore - a.healthScore));

      return {
        success: true, days, generatedAt: now.toISOString(),
        overview: { totalBusinesses: businesses.length, avgHealthScore: businesses.length > 0 ? Math.round(healthSum / businesses.length) : 0, activeCount, trialCount, lockedCount, totalViewsPeriod: totalPeriod.views, totalLeadsPeriod: totalPeriod.leads, totalCallsPeriod: totalPeriod.callClicks, totalWhatsappPeriod: totalPeriod.whatsappClicks, totalMapsPeriod: totalPeriod.mapClicks, totalWebsitePeriod: totalPeriod.websiteClicks, totalBookClicksPeriod: totalPeriod.bookClicks, totalChatOpensPeriod: totalPeriod.chatOpens, totalViewsAllTime: totalAllTime.views, totalLeadsAllTime: totalAllTime.leads, leadConversionPct: totalPeriod.views > 0 ? Math.round((totalPeriod.leads / totalPeriod.views) * 1000) / 10 : 0 },
        bookings: bookingsSummary,
        wallet: { balanceKES, smsPriceKES, smsSentThisMonth, estSmsLeft: Math.floor(balanceKES / smsPriceKES), lowBalance: balanceKES <= 5 },
        dailySeries: Array.from(dailyMap.values()),
        businesses
      };
    } catch (err) {
      console.error('[ownerGetAnalytics] failed:', err);
      throw new functions.https.HttpsError('internal', 'Failed to load owner analytics: ' + err.message);
    }
  });

  // =========================================================================
  // 4. WORKER / EMPLOYEE: WORK HEALTH & PITCH ANALYTICS
  // =========================================================================
  const workerGetAnalytics = functions.runWith({ timeoutSeconds: 120, memory: '256MB' }).https.onCall(async (data, context) => {
    const worker = await requireActiveWorker(context);
    const uid = worker.uid;
    const now = new Date();
    const { days, dates, startDate } = getDateWindowStrings(data?.days || 30);

    try {
      const [dirSnap, bizSnap, buildStatusSnap] = await Promise.all([
        db.collection('directories').where('workerUids', 'array-contains', uid).get(),
        db.collection('businesses').where('createdByWorkerUid', '==', uid).get(),
        db.collection('system').doc('build_status').get()
      ]);
      const lastDeployedAt = toDateSafe(buildStatusSnap.exists ? buildStatusSnap.data()?.lastDeployedAt : null);

      const workerEntities = [];
      dirSnap.forEach((doc) => {
        const d = doc.data() || {}; const dirId = doc.id;
        (Array.isArray(d.listings) ? d.listings : []).forEach((l) => {
          if (!l || l.createdByWorkerUid !== uid) return;
          const lId = String(l.id || l.slug || '').trim(); const lSlug = String(l.slug || l.id || '').trim();
          const editedAt = toDateSafe(l.lastEditedAt || l.createdAt || d.lastEditedAt);
          workerEntities.push({ entityKey: `dir__${dirId}__${lId}`, targetType: 'listing', directoryId: dirId, targetId: lId, name: l.name || lId, nicheDisplay: d.nicheDisplay || d.nicheSlug || 'Business', locationDisplay: d.locationDisplay || d.location || 'Kenya', url: `https://kedirectory.co.ke/${dirId}/${lSlug}/`, claimUrl: `https://owners.kedirectory.co.ke/claim.html?dir=${encodeURIComponent(dirId)}&id=${encodeURIComponent(lId)}`, phoneDisplay: l.phoneDisplay || l.phone || '', whatsapp: l.whatsapp || l.phone || '', liveOnSite: Boolean(d.status === 'published' && lastDeployedAt && editedAt && editedAt <= lastDeployedAt), createdAt: l.createdAt || d.createdAt || null, raw: l });
        });
      });
      bizSnap.forEach((doc) => {
        const b = doc.data() || {}; const bizId = doc.id; const bSlug = String(b.slug || bizId).trim();
        const url = b.routeType === 'niche_location' && b.routeDirectory ? `https://kedirectory.co.ke/${b.routeDirectory}/${bSlug}/` : `https://kedirectory.co.ke/business/${bSlug}/`;
        const editedAt = toDateSafe(b.lastEditedAt || b.createdAt);
        workerEntities.push({ entityKey: `biz__${bizId}`, targetType: 'business', directoryId: '__business__', targetId: bizId, name: b.name || bizId, nicheDisplay: b.nicheDisplay || b.category || b.nicheSlug || 'Business', locationDisplay: b.locationDisplay || b.location || 'Kenya', url, claimUrl: `https://owners.kedirectory.co.ke/claim.html?dir=__business__&id=${encodeURIComponent(bizId)}`, phoneDisplay: b.phoneDisplay || b.phone || '', whatsapp: b.whatsapp || b.phone || '', liveOnSite: Boolean(b.status === 'published' && lastDeployedAt && editedAt && editedAt <= lastDeployedAt), createdAt: b.createdAt || null, raw: b });
      });

      const entityKeys = workerEntities.map((e) => e.entityKey);
      const [totalSnaps, dailyDocs] = await Promise.all([
        getDocsByRefs(db, entityKeys.map((k) => db.collection('analyticsTotals').doc(k))),
        queryDailyDocsForEntities(db, entityKeys, startDate)
      ]);
      const allTimeByKey = new Map(); totalSnaps.forEach((s) => { if (s.exists) allTimeByKey.set(s.id, normalizeMetrics(s.data())); });
      const periodByKey = new Map(); const dailyMap = new Map(); dates.forEach((d) => dailyMap.set(d, { date: d, ...emptyMetrics() }));
      dailyDocs.forEach((d) => { if (!periodByKey.has(d.entityKey)) periodByKey.set(d.entityKey, emptyMetrics()); addMetrics(periodByKey.get(d.entityKey), d); const ds = dailyMap.get(d.date); if (ds) addMetrics(ds, d); });

      const todayStr = getNairobiDateStr(now);
      const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
      const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
      let liveOnSite = 0, pendingBuild = 0, unclaimedCount = 0, claimedCount = 0, paidCount = 0, renewalDueCount = 0, qualitySum = 0, createdToday = 0, createdLast7d = 0, createdLast30d = 0;
      let claimedViewsAllTime = 0, claimedLeadsAllTime = 0, unclaimedViewsAllTime = 0, unclaimedLeadsAllTime = 0, bestPageName = '', bestPageViews = 0;
      const totalPeriod = emptyMetrics(), totalAllTime = emptyMetrics();

      const pages = workerEntities.map((ent) => {
        const raw = ent.raw;
        const claimed = Boolean(raw.ownerUid || raw.verified === true);
        const standing = getStandingDetails(raw, isListingLocked, now);
        const paid = standing.status === 'paid' || standing.status === 'renewal_due';
        const standingLabel = !claimed ? 'unclaimed' : standing.status === 'locked' ? 'renewal_due' : paid ? 'paid' : 'trial';
        if (ent.liveOnSite) liveOnSite += 1; else pendingBuild += 1;
        if (claimed) claimedCount += 1; else unclaimedCount += 1;
        if (paid) paidCount += 1;
        if (standingLabel === 'renewal_due') renewalDueCount += 1;
        const createdDate = toDateSafe(ent.createdAt);
        if (createdDate) { if (getNairobiDateStr(createdDate) === todayStr) createdToday += 1; if (createdDate.getTime() >= sevenDaysAgoMs) createdLast7d += 1; if (createdDate.getTime() >= thirtyDaysAgoMs) createdLast30d += 1; }
        const health = computePageHealth(raw, false, true, { liveOnSite: ent.liveOnSite });
        qualitySum += health.score;
        const pM = periodByKey.get(ent.entityKey) || emptyMetrics();
        const aM = allTimeByKey.get(ent.entityKey) || emptyMetrics();
        addMetrics(totalPeriod, pM); addMetrics(totalAllTime, aM);
        if (claimed) { claimedViewsAllTime += aM.views; claimedLeadsAllTime += aM.leads; } else { unclaimedViewsAllTime += aM.views; unclaimedLeadsAllTime += aM.leads; }
        if (aM.views > bestPageViews) { bestPageViews = aM.views; bestPageName = ent.name; }
        return { entityKey: ent.entityKey, targetType: ent.targetType, directoryId: ent.directoryId, targetId: ent.targetId, name: ent.name, nicheDisplay: ent.nicheDisplay, locationDisplay: ent.locationDisplay, url: ent.url, claimUrl: ent.claimUrl, phoneDisplay: ent.phoneDisplay, whatsapp: ent.whatsapp, claimed, paid, standingStatus: standingLabel, daysRemaining: claimed ? standing.daysRemaining : null, liveOnSite: ent.liveOnSite, qualityScore: health.score, qualityGrade: health.grade, qualityTips: health.tips.slice(0, 3).map((t) => t.tip), period: pM, allTime: aM, createdAt: ent.createdAt };
      });
      pages.sort((a, b) => (b.period.views - a.period.views) || (b.allTime.views - a.allTime.views));
      const totalCreated = pages.length;

      return {
        success: true, days, generatedAt: now.toISOString(),
        summary: { totalCreated, liveOnSite, pendingBuild, unclaimedCount, claimedCount, paidCount, renewalDueCount, claimRatePct: totalCreated > 0 ? Math.round((claimedCount / totalCreated) * 100) : 0, paidRatePct: totalCreated > 0 ? Math.round((paidCount / totalCreated) * 100) : 0, avgQualityScore: totalCreated > 0 ? Math.round(qualitySum / totalCreated) : 0, createdToday, createdLast7d, createdLast30d, dailyCap: 25, totalViewsPeriod: totalPeriod.views, totalLeadsPeriod: totalPeriod.leads, totalCallsPeriod: totalPeriod.callClicks, totalWhatsappPeriod: totalPeriod.whatsappClicks, totalMapsPeriod: totalPeriod.mapClicks, totalBookClicksPeriod: totalPeriod.bookClicks, totalChatOpensPeriod: totalPeriod.chatOpens, totalBookingsPeriod: totalPeriod.bookingsSubmitted, totalViewsAllTime: totalAllTime.views, totalLeadsAllTime: totalAllTime.leads, claimedViewsAllTime, claimedLeadsAllTime, unclaimedViewsAllTime, unclaimedLeadsAllTime, bestPageName, bestPageViews },
        dailySeries: Array.from(dailyMap.values()),
        pages
      };
    } catch (err) {
      console.error('[workerGetAnalytics] failed:', err);
      throw new functions.https.HttpsError('internal', 'Failed to load work analytics: ' + err.message);
    }
  });


  // =========================================================================
  // 5. OWNER: MONTHLY "YOUR SHOP VALUE REPORT" DIGEST (PHASE 4B)
  // =========================================================================
  const ownerGetMonthlyValueReport = functions.runWith({ timeoutSeconds: 60, memory: '256MB' }).https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');
    const uid = context.auth.uid;
    const now = new Date();
    const currentMonthKey = getNairobiDateStr(now).slice(0, 7);
    const requestedMonth = String(data?.monthKey || currentMonthKey).trim();
    const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : currentMonthKey;
    const prevMonthKey = getPreviousMonthKey(monthKey);
    const monthStart = monthKey + '-01';
    const monthEnd = monthKey + '-31';

    try {
      const [dirSnap, bizSnap, bookingsSnap, cashSnap] = await Promise.all([
        db.collection('directories').get(),
        db.collection('businesses').where('ownerUid', '==', uid).get(),
        db.collection('bookings').where('ownerUid', '==', uid).get(),
        db.collection('ownerCashbook')
          .where('ownerUid', '==', uid)
          .where('monthKey', '==', monthKey)
          .limit(500)
          .get()
      ]);

      const ownedEntities = [];
      dirSnap.forEach((doc) => {
        const d = doc.data() || {};
        const dirId = doc.id;
        (Array.isArray(d.listings) ? d.listings : []).forEach((l) => {
          if (!l || (l.ownerUid !== uid && !(Array.isArray(l.coOwnerUids) && l.coOwnerUids.includes(uid)))) return;
          const lId = String(l.id || l.slug || '').trim();
          ownedEntities.push({
            entityKey: 'dir__' + dirId + '__' + lId,
            targetType: 'listing',
            directoryId: dirId,
            targetId: lId,
            name: l.name || lId,
            nicheDisplay: d.nicheDisplay || d.nicheSlug || 'Business',
            locationDisplay: d.locationDisplay || d.location || 'Kenya',
            liveUrl: 'https://kedirectory.co.ke/' + dirId + '/' + (l.slug || lId) + '/',
            editUrl: 'edit-listing.html?dir=' + encodeURIComponent(dirId) + '&id=' + encodeURIComponent(lId),
            bookingUrl: 'booking-setup.html?dir=' + encodeURIComponent(dirId) + '&id=' + encodeURIComponent(lId),
            raw: l
          });
        });
      });

      bizSnap.forEach((doc) => {
        const b = doc.data() || {};
        const bizId = doc.id;
        const liveUrl = b.routeType === 'niche_location' && b.routeDirectory
          ? 'https://kedirectory.co.ke/' + b.routeDirectory + '/' + (b.slug || bizId) + '/'
          : 'https://kedirectory.co.ke/business/' + (b.slug || bizId) + '/';
        ownedEntities.push({
          entityKey: 'biz__' + bizId,
          targetType: 'business',
          directoryId: '__business__',
          targetId: bizId,
          name: b.name || bizId,
          nicheDisplay: b.nicheDisplay || b.category || b.nicheSlug || 'Business',
          locationDisplay: b.locationDisplay || b.location || 'Kenya',
          liveUrl,
          editUrl: 'edit-listing.html?dir=__business__&id=' + encodeURIComponent(bizId),
          bookingUrl: 'booking-setup.html?dir=__business__&id=' + encodeURIComponent(bizId),
          raw: b
        });
      });

      const entityKeys = ownedEntities.map((e) => e.entityKey);
      const dailyDocs = [];
      for (let i = 0; i < entityKeys.length; i += 30) {
        const snap = await db.collection('analyticsDaily')
          .where('entityKey', 'in', entityKeys.slice(i, i + 30))
          .where('date', '>=', monthStart)
          .where('date', '<=', monthEnd)
          .get();
        snap.forEach((doc) => dailyDocs.push(doc.data() || {}));
      }

      const monthByKey = new Map();
      dailyDocs.forEach((d) => {
        if (!d.entityKey) return;
        if (!monthByKey.has(d.entityKey)) monthByKey.set(d.entityKey, emptyMetrics());
        addMetrics(monthByKey.get(d.entityKey), d);
      });

      const bookingsByEntity = new Map();
      const totalOrders = { received: 0, confirmedOrDone: 0, estimatedKES: 0, confirmedKES: 0 };
      bookingsSnap.forEach((doc) => {
        const b = doc.data() || {};
        const dt = toDateSafe(b.createdAt);
        if (!dt || getNairobiDateStr(dt).slice(0, 7) !== monthKey) return;
        const st = String(b.status || 'pending').toLowerCase();
        const est = Number(b.estimatedTotalKES || 0);
        const tKey = (b.targetType === 'business' || b.directoryId === '__business__')
          ? ('biz__' + (b.businessId || b.listingId))
          : ('dir__' + b.directoryId + '__' + (b.listingId || b.listingSlug));

        if (!bookingsByEntity.has(tKey)) {
          bookingsByEntity.set(tKey, { received: 0, confirmedOrDone: 0, estimatedKES: 0, confirmedKES: 0 });
        }
        const slot = bookingsByEntity.get(tKey);
        slot.received += 1;
        slot.estimatedKES += est;
        totalOrders.received += 1;
        totalOrders.estimatedKES += est;
        if (st === 'confirmed' || st === 'completed') {
          slot.confirmedOrDone += 1;
          slot.confirmedKES += est;
          totalOrders.confirmedOrDone += 1;
          totalOrders.confirmedKES += est;
        }
      });

      let cashbookMoneyInKES = 0;
      let cashbookMoneyOutKES = 0;
      let cashbookOrdersSalesKES = 0;
      let cashbookWalkInSalesKES = 0;
      const cashbookInByEntity = new Map();

      cashSnap.forEach((doc) => {
        const c = doc.data() || {};
        if (c.status !== 'paid') return;
        const amt = Number(c.amountKES || 0);
        if (!Number.isFinite(amt) || amt <= 0) return;
        if (c.type === 'money_in') {
          cashbookMoneyInKES += amt;
          if (c.bookingId) cashbookOrdersSalesKES += amt;
          else cashbookWalkInSalesKES += amt;
          if (c.businessKey) {
            cashbookInByEntity.set(c.businessKey, (cashbookInByEntity.get(c.businessKey) || 0) + amt);
          }
        } else if (c.type === 'money_out') {
          cashbookMoneyOutKES += amt;
        }
      });

      const totalTraffic = emptyMetrics();
      const businesses = ownedEntities.map((ent) => {
        const standing = getStandingDetails(ent.raw, isListingLocked, now);
        const health = computePageHealth(ent.raw, standing.locked, false);
        const m = monthByKey.get(ent.entityKey) || emptyMetrics();
        addMetrics(totalTraffic, m);
        const ord = bookingsByEntity.get(ent.entityKey) || { received: 0, confirmedOrDone: 0, estimatedKES: 0, confirmedKES: 0 };
        const cbIn = Math.round(cashbookInByEntity.get(ent.entityKey) || 0);
        const totalClicks = m.callClicks + m.whatsappClicks + m.mapClicks + m.bookClicks + m.websiteClicks;
        const revSum = ent.raw.reviewSummary || {};
        const topTip = health.tips[0] || null;
        let topSuggestion = topTip ? topTip.tip : 'Share your #shop link on WhatsApp Status & ask happy buyers for a Verified Review!';
        let topSuggestionUrl = topTip
          ? (topTip.step === 'booking' ? ent.bookingUrl : topTip.step === 'renew' ? null : (ent.editUrl + '&step=' + topTip.step))
          : ent.bookingUrl;

        return {
          entityKey: ent.entityKey,
          name: ent.name,
          nicheDisplay: ent.nicheDisplay,
          locationDisplay: ent.locationDisplay,
          liveUrl: ent.liveUrl,
          shopUrl: ent.raw.bookingsEnabled === true ? (ent.liveUrl + '#shop') : ent.liveUrl,
          standingStatus: standing.status,
          annualPriceKES: Number(ent.raw.annualPriceKES) > 0 ? Number(ent.raw.annualPriceKES) : DEFAULT_ANNUAL_PRICE_KES,
          healthScore: health.score,
          views: m.views,
          callClicks: m.callClicks,
          whatsappClicks: m.whatsappClicks,
          mapClicks: m.mapClicks,
          bookClicks: m.bookClicks,
          websiteClicks: m.websiteClicks,
          chatOpens: m.chatOpens,
          totalClicks,
          ordersReceived: ord.received,
          ordersConfirmedOrDone: ord.confirmedOrDone,
          ordersConfirmedKES: Math.round(ord.confirmedKES),
          cashbookSalesKES: cbIn,
          reviewCount: Number(revSum.count || 0),
          avgRating: Number(revSum.avgRating || 0),
          topSuggestion,
          topSuggestionUrl
        };
      });

      const totalClicksAll = totalTraffic.callClicks + totalTraffic.whatsappClicks + totalTraffic.mapClicks + totalTraffic.bookClicks + totalTraffic.websiteClicks;
      const bestBiz = businesses.slice().sort((a, b) => (b.totalClicks - a.totalClicks) || (b.views - a.views))[0] || null;

      return {
        success: true,
        monthKey,
        prevMonthKey,
        currentMonthKey,
        generatedAt: now.toISOString(),
        totals: {
          businessCount: businesses.length,
          views: totalTraffic.views,
          totalClicks: totalClicksAll,
          callClicks: totalTraffic.callClicks,
          whatsappClicks: totalTraffic.whatsappClicks,
          mapClicks: totalTraffic.mapClicks,
          bookClicks: totalTraffic.bookClicks,
          websiteClicks: totalTraffic.websiteClicks,
          chatOpens: totalTraffic.chatOpens,
          ordersReceived: totalOrders.received,
          ordersConfirmedOrDone: totalOrders.confirmedOrDone,
          ordersEstimatedKES: Math.round(totalOrders.estimatedKES),
          ordersConfirmedKES: Math.round(totalOrders.confirmedKES),
          cashbookMoneyInKES: Math.round(cashbookMoneyInKES),
          cashbookMoneyOutKES: Math.round(cashbookMoneyOutKES),
          cashbookEstProfitKES: Math.round(cashbookMoneyInKES - cashbookMoneyOutKES),
          cashbookOrdersSalesKES: Math.round(cashbookOrdersSalesKES),
          cashbookWalkInSalesKES: Math.round(cashbookWalkInSalesKES),
          commissionSavedNote: 'KES 0 commission taken by Kedirectory (you keep 100%)'
        },
        topSuggestion: bestBiz ? bestBiz.topSuggestion : 'Add your business & products to start tracking monthly value.',
        topSuggestionUrl: bestBiz ? bestBiz.topSuggestionUrl : null,
        businesses
      };
    } catch (err) {
      console.error('[ownerGetMonthlyValueReport] failed:', err);
      throw new functions.https.HttpsError('internal', 'Failed to load monthly value report: ' + err.message);
    }
  });

  return { trackAnalyticsEvent, adminGetAnalytics, ownerGetAnalytics, workerGetAnalytics, ownerGetMonthlyValueReport };
};