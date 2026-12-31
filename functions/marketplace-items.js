// Scalable Marketplace Items Collection (Phase 1: Solves 1 MB Firestore Document Limit)
// Dual-reads & dual-syncs safely with legacy bookingItems without touching functions/booking-wallet.js.

const crypto = require('crypto');
const { normalizeKenyaLocation } = require('./utils-geo');

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makeSafeId(raw, maxLen = 120) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
}

function makeParentKey(entityType, directoryId, listingId, businessId) {
  if (entityType === 'business' || directoryId === '__business__' || (!directoryId && businessId)) {
    const biz = makeSafeId(businessId || listingId || 'biz', 90);
    return `biz__${biz}`;
  }
  const dir = makeSafeId(directoryId || 'dir', 48);
  const lst = makeSafeId(listingId || 'item', 48);
  return `dir__${dir}__${lst}`;
}

function makeItemDocId(parentKey, rawItemId, fallbackIdx = 0) {
  const safeItem = makeSafeId(rawItemId || `it_${fallbackIdx}`, 44) || `it_${fallbackIdx}`;
  const combined = `${parentKey}__${safeItem}`;
  if (combined.length <= 140) return combined;
  const hash = crypto.createHash('sha1').update(combined).digest('hex').slice(0, 8);
  return `${parentKey.slice(0, 85)}__${safeItem.slice(0, 40)}_${hash}`;
}

function makeShortId(itemDocId) {
  return crypto.createHash('sha1').update(String(itemDocId || '')).digest('hex').slice(0, 7);
}

function isGeneratedBannerUrl(url) {
  return /(\/|%2F)owners(\/|%2F)generated-banners(\/|%2F)/i.test(String(url || ''));
}

function extractParentMeta({ entityType, directoryId, listingId, businessId, dirData, entityData }) {
  const e = entityData || {};
  const d = dirData || {};
  const isBiz = entityType === 'business' || directoryId === '__business__' || (!directoryId && businessId);
  const parentKey = makeParentKey(isBiz ? 'business' : 'listing', directoryId, listingId || e.id || e.slug, businessId || e.id);

  const rawLoc = isBiz ? (e.locationDisplay || e.location || '') : (d.locationDisplay || d.location || '');
  const rawCounty = isBiz ? (e.county || '') : (d.county || '');
  const rawSub = isBiz ? (e.subCounty || '') : (d.subCounty || '');
  const loc = normalizeKenyaLocation(rawLoc, rawCounty, rawSub);

  const nicheDisplay = String(isBiz ? (e.nicheDisplay || e.category || 'Local Business') : (d.nicheDisplay || d.niche || 'Business')).trim();
  const nicheSlug = slugify(isBiz ? (e.nicheSlug || nicheDisplay) : (d.nicheSlug || nicheDisplay));

  const shopSlug = String(e.slug || listingId || businessId || '').trim();
  const dirSlug = String(d.directory || directoryId || '').trim();
  let shopUrl = '/';
  if (isBiz) {
    shopUrl = (e.routeType === 'niche_location' && e.routeDirectory)
      ? `/${e.routeDirectory}/${shopSlug}/`
      : `/business/${shopSlug}/`;
  } else {
    shopUrl = `/${dirSlug}/${shopSlug}/`;
  }

  return {
    parentKey,
    entityType: isBiz ? 'business' : 'listing',
    directoryId: isBiz ? '__business__' : dirSlug,
    listingId: String(isBiz ? (businessId || e.id || shopSlug) : (e.id || e.slug || listingId)).trim(),
    businessId: isBiz ? String(businessId || e.id || shopSlug).trim() : '',
    ownerUid: String(e.ownerUid || '').trim(),
    shopName: String(e.name || '').trim().slice(0, 140),
    shopSlug,
    shopUrl,
    nicheSlug,
    nicheDisplay,
    townSlug: loc.townSlug || slugify(rawLoc),
    townDisplay: loc.townDisplay || String(rawLoc || '').trim(),
    parentTownSlug: loc.parentTownSlug || loc.townSlug || slugify(rawLoc),
    county: loc.county || String(rawCounty || '').trim(),
    commerceMode: ['order', 'booking', 'both'].includes(e.commerceMode) ? e.commerceMode : 'order',
    bookingsEnabled: Boolean(e.bookingsEnabled === true)
  };
}

function sanitizeSpecs(rawSpecs) {
  if (!rawSpecs || typeof rawSpecs !== 'object' || Array.isArray(rawSpecs)) return {};
  const clean = {};
  const keys = Object.keys(rawSpecs).slice(0, 25);
  for (const k of keys) {
    const safeKey = String(k || '').trim().slice(0, 60);
    if (!safeKey) continue;
    const v = rawSpecs[k];
    if (v === null || v === undefined || v === '') continue;
    if (typeof v === 'number' && Number.isFinite(v)) clean[safeKey] = v;
    else if (typeof v === 'boolean') clean[safeKey] = v;
    else if (Array.isArray(v)) clean[safeKey] = v.slice(0, 10).map(x => String(x || '').trim().slice(0, 60)).filter(Boolean);
    else clean[safeKey] = String(v).trim().slice(0, 140);
  }
  return clean;
}

function sanitizeBulkTiers(rawTiers) {
  if (!Array.isArray(rawTiers)) return [];
  const tiers = [];
  for (const t of rawTiers.slice(0, 6)) {
    if (!t || typeof t !== 'object') continue;
    const minQty = Math.max(2, Math.round(Number(t.minQty) || 0));
    const priceKES = Math.round(Number(t.priceKES) || 0);
    if (!Number.isFinite(minQty) || !Number.isFinite(priceKES) || priceKES <= 0) continue;
    tiers.push({
      minQty,
      priceKES,
      label: String(t.label || `${minQty}+ units`).trim().slice(0, 50)
    });
  }
  return tiers.sort((a, b) => a.minQty - b.minQty);
}

function normalizeMarketplaceItemRecord(rawItem, idx, parentMeta, isGated = false, nowIso = new Date().toISOString()) {
  const it = rawItem && typeof rawItem === 'object' ? rawItem : {};
  const name = String(it.name || '').trim().slice(0, 120);
  if (!name) return null;

  const rawLocalId = String(it.id || `item-${idx}`).trim().slice(0, 60) || `item-${idx}`;
  const itemId = makeItemDocId(parentMeta.parentKey, rawLocalId, idx);
  const shortId = makeShortId(itemId);
  const itemSlug = slugify(name) || `item-${shortId}`;

  const rawPrice = Number(it.priceKES);
  const priceKES = Number.isFinite(rawPrice) && rawPrice >= 0 ? Math.round(rawPrice) : 0;
  const rawOrig = Number(it.originalPriceKES);
  const originalPriceKES = Number.isFinite(rawOrig) && rawOrig > priceKES ? Math.round(rawOrig) : 0;
  const priceUnit = String(it.priceUnit || '').trim().slice(0, 40);
  const category = String(it.category || 'General').trim().slice(0, 60) || 'General';
  const description = String(it.description || '').trim().slice(0, 800);
  const shortSummary = String(it.shortSummary || description.slice(0, 160)).trim().slice(0, 160);

  const rawPhotos = Array.isArray(it.photos) ? it.photos : [];
  const photos = rawPhotos
    .map(p => (typeof p === 'string' ? p : (p && p.src ? p.src : '')))
    .map(u => String(u || '').trim().slice(0, 500))
    .filter(u => /^https?:\/\//i.test(u) && !isGeneratedBannerUrl(u))
    .slice(0, 5);

  const primaryPhoto = photos[0] || '';
  const hasRealPhoto = photos.length > 0;
  const specs = sanitizeSpecs(it.specs);
  const bulkTiers = sanitizeBulkTiers(it.bulkTiers);

  let status = String(it.status || '').toLowerCase().trim();
  if (!['active', 'out_of_stock', 'sold', 'archived'].includes(status)) {
    status = it.available === false ? 'out_of_stock' : 'active';
  }
  const available = status === 'active';
  const soldAt = status === 'sold' ? (it.soldAt || nowIso) : (it.soldAt || null);
  const soldAtMs = status === 'sold'
    ? (Number.isFinite(Number(it.soldAtMs)) ? Number(it.soldAtMs) : Date.parse(soldAt) || Date.now())
    : 0;

  const level1Ready = Boolean(name.length >= 2 && priceKES > 0 && priceUnit.length > 0);
  const hasSpecsOrNotes = Object.keys(specs).length >= 1 || description.length >= 30;
  const seoEligible = Boolean(level1Ready && hasRealPhoto && hasSpecsOrNotes);

  const allowOffers = Boolean(it.allowOffers === true);
  const rawMinOffer = Number(it.minOfferKES);
  const minOfferKES = allowOffers && priceKES > 0
    ? Math.max(Math.round(priceKES * 0.5), Number.isFinite(rawMinOffer) ? Math.round(rawMinOffer) : Math.round(priceKES * 0.7))
    : 0;

  return {
    itemId,
    localId: rawLocalId,
    shortId,
    slug: itemSlug,
    ...parentMeta,
    name,
    category,
    description,
    shortSummary,
    priceKES,
    originalPriceKES,
    priceDropAt: originalPriceKES > priceKES ? (it.priceDropAt || nowIso) : (it.priceDropAt || null),
    priceConfirmedAt: it.priceConfirmedAt || nowIso,
    priceUnit,
    bulkTiers,
    allowOffers,
    minOfferKES,
    photos,
    primaryPhoto,
    hasRealPhoto,
    specs,
    status,
    available,
    restockable: it.restockable !== false,
    soldAt,
    soldAtMs,
    isGated: Boolean(isGated),
    level1Ready,
    seoEligible,
    sortOrder: Number.isFinite(Number(it.sortOrder)) ? Number(it.sortOrder) : idx,
    createdAt: it.createdAt || nowIso,
    updatedAt: it.updatedAt || nowIso
  };
}

function buildCatalogSummary(items, nowIso = new Date().toISOString()) {
  const list = Array.isArray(items) ? items : [];
  let activeCount = 0;
  let outOfStockCount = 0;
  let soldCount = 0;
  let seoReadyCount = 0;
  const prices = [];
  const catCounts = new Map();

  for (const it of list) {
    if (!it) continue;
    if (it.status === 'active') {
      activeCount += 1;
      if (it.priceKES > 0) prices.push(it.priceKES);
      if (it.seoEligible) seoReadyCount += 1;
      if (it.category) catCounts.set(it.category, (catCounts.get(it.category) || 0) + 1);
    } else if (it.status === 'out_of_stock') {
      outOfStockCount += 1;
    } else if (it.status === 'sold') {
      soldCount += 1;
    }
  }

  const topCategories = Array.from(catCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([c]) => c);

  const core = {
    itemCount: list.length,
    activeCount,
    outOfStockCount,
    soldCount,
    seoReadyCount,
    minPriceKES: prices.length ? Math.min(...prices) : 0,
    maxPriceKES: prices.length ? Math.max(...prices) : 0,
    topCategories
  };
  const summaryHash = crypto.createHash('sha1').update(JSON.stringify(core)).digest('hex').slice(0, 12);

  return {
    ...core,
    summaryHash,
    updatedAt: nowIso
  };
}

function toLegacyBookingItemMirror(item) {
  return {
    id: item.localId || item.itemId,
    category: item.category || 'General',
    name: item.name,
    priceKES: item.priceKES || 0,
    priceUnit: item.priceUnit || '',
    description: item.shortSummary || item.description || '',
    photos: Array.isArray(item.photos) ? item.photos.slice(0, 3) : [],
    available: item.status === 'active',
    status: item.status,
    originalPriceKES: item.originalPriceKES || 0,
    updatedAt: item.updatedAt
  };
}

module.exports = function createMarketplaceItemsModule({
  functions,
  admin,
  isAdmin,
  isListingLocked,
  verifyListingOwnership,
  markBuildDirty
}) {
  const db = admin.firestore();
  const AUTO_ITEM_REBUILD_COOLDOWN_MS = 20 * 60 * 1000;

  async function maybeScheduleDebouncedAutoRebuild(reason) {
    try {
      const cfg = typeof functions.config === "function" ? functions.config() : {};
      const githubToken = (process.env.GITHUB_TOKEN || (cfg.github && cfg.github.token) || "").trim();
      if (!githubToken) return false;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const buildRef = db.collection("system").doc("build_status");
      const shouldDispatch = await db.runTransaction(async (t) => {
        const snap = await t.get(buildRef);
        const d = snap.exists ? snap.data() : {};
        const lastManual = Number(d && d.lastManualDispatchAtMs) || 0;
        const lastAuto = Number(d && d.lastAutoItemRebuildAtMs) || 0;
        const lastAny = Math.max(lastManual, lastAuto);
        if (nowMs - lastAny < AUTO_ITEM_REBUILD_COOLDOWN_MS) return false;
        t.set(buildRef, {
          lastManualDispatchAtMs: nowMs,
          lastAutoItemRebuildAtMs: nowMs,
          lastManualDispatchAt: nowIso,
          lastDispatchBy: "auto_item_freshness:" + String(reason || "status").slice(0, 60)
        }, { merge: true });
        return true;
      });
      if (!shouldDispatch) return false;
      const resp = await fetch("https://api.github.com/repos/stevemacharia356-lgtm/directory-engine/dispatches", {
        method: "POST",
        headers: {
          Authorization: "token " + githubToken,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ event_type: "manual-deploy" })
      });
      if (!resp.ok) console.warn("[marketplace-items] Auto rebuild dispatch HTTP", resp.status);
      return resp.ok;
    } catch (err) {
      console.warn("[marketplace-items] Auto rebuild skipped:", err.message);
      return false;
    }
  }

  async function syncEntityMarketplaceItems({
    entityType,
    directoryId,
    listingId,
    businessId,
    dirData = null,
    entityData
  }) {
    if (!entityData || typeof entityData !== 'object') return { syncedCount: 0, summary: null };

    const nowIso = new Date().toISOString();
    const isGated = isListingLocked ? isListingLocked(entityData) : false;
    const parentMeta = extractParentMeta({
      entityType,
      directoryId,
      listingId,
      businessId,
      dirData,
      entityData
    });

    const rawItems = Array.isArray(entityData.bookingItems) ? entityData.bookingItems : [];
    const normalized = rawItems
      .map((it, idx) => normalizeMarketplaceItemRecord(it, idx, parentMeta, isGated, nowIso))
      .filter(Boolean);

    const existingSnap = await db.collection('marketplaceItems')
      .where('parentKey', '==', parentMeta.parentKey)
      .get();

    const existingMap = new Map();
    existingSnap.forEach(doc => existingMap.set(doc.id, doc.data()));

    const ops = [];
    const keepIds = new Set();

    for (const rec of normalized) {
      keepIds.add(rec.itemId);
      const prev = existingMap.get(rec.itemId);
      const merged = prev
        ? {
            ...prev,
            ...rec,
            createdAt: prev.createdAt || rec.createdAt,
            specs: Object.keys(rec.specs).length > 0 ? rec.specs : (prev.specs || {}),
            bulkTiers: rec.bulkTiers.length > 0 ? rec.bulkTiers : (prev.bulkTiers || []),
            description: rec.description || prev.description || '',
            priceConfirmedAt: prev.priceConfirmedAt || rec.priceConfirmedAt
          }
        : rec;

      const prevFingerprint = prev ? JSON.stringify({ ...prev, updatedAt: '' }) : '';
      const nextFingerprint = JSON.stringify({ ...merged, updatedAt: '' });
      if (prevFingerprint !== nextFingerprint) {
        ops.push({ type: 'set', ref: db.collection('marketplaceItems').doc(rec.itemId), data: merged });
      }
    }

    // Only delete removed items if parent is NOT in collection_v1 mode (where collection holds >40 items)
    if (entityData.marketplaceStorageMode !== 'collection_v1') {
      existingSnap.forEach(doc => {
        if (!keepIds.has(doc.id)) {
          ops.push({ type: 'delete', ref: doc.ref });
        }
      });
    } else if (existingSnap.size > 0 && ops.length === 0) {
      // Propagate shop-level metadata (isGated, bookingsEnabled, shopName) if changed
      existingSnap.forEach(doc => {
        const d = doc.data();
        if (d.isGated !== Boolean(isGated) || d.bookingsEnabled !== parentMeta.bookingsEnabled || d.shopName !== parentMeta.shopName) {
          ops.push({
            type: 'update',
            ref: doc.ref,
            data: {
              isGated: Boolean(isGated),
              bookingsEnabled: parentMeta.bookingsEnabled,
              shopName: parentMeta.shopName,
              updatedAt: nowIso
            }
          });
        }
      });
    }

    for (let i = 0; i < ops.length; i += 400) {
      const batch = db.batch();
      for (const op of ops.slice(i, i + 400)) {
        if (op.type === 'set') batch.set(op.ref, op.data);
        else if (op.type === 'update') batch.update(op.ref, op.data);
        else if (op.type === 'delete') batch.delete(op.ref);
      }
      await batch.commit();
    }

    const allFinalItems = entityData.marketplaceStorageMode === 'collection_v1'
      ? Array.from(new Map([...existingMap, ...normalized.map(n => [n.itemId, n])]).values())
      : normalized;

    const summary = buildCatalogSummary(allFinalItems, nowIso);
    return { syncedCount: normalized.length, summary };
  }

  async function dualReadEntityItems({ directoryId, listingId, businessId, dirData = null, parentEntity = null }) {
    const isBiz = directoryId === '__business__' || Boolean(businessId && !directoryId);
    const parentKey = makeParentKey(isBiz ? 'business' : 'listing', directoryId, listingId, businessId);

    const snap = await db.collection('marketplaceItems')
      .where('parentKey', '==', parentKey)
      .get();

    if (!snap.empty) {
      const rows = [];
      snap.forEach(doc => rows.push(doc.data()));
      rows.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      return { items: rows, source: 'marketplaceItems' };
    }

    const fallbackItems = Array.isArray(parentEntity?.bookingItems) ? parentEntity.bookingItems : [];
    const parentMeta = extractParentMeta({
      entityType: isBiz ? 'business' : 'listing',
      directoryId,
      listingId,
      businessId,
      dirData,
      entityData: parentEntity || {}
    });
    const isGated = isListingLocked ? isListingLocked(parentEntity) : false;
    const normalized = fallbackItems
      .map((it, idx) => normalizeMarketplaceItemRecord(it, idx, parentMeta, isGated))
      .filter(Boolean);

    return { items: normalized, source: 'legacy_bookingItems' };
  }

  // Admin Backfill Migration (Safe: keeps legacy bookingItems intact)
  const adminMigrateMarketplaceItems = functions.runWith({ timeoutSeconds: 300, memory: '512MB' }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const [dirsSnap, bizSnap] = await Promise.all([
      db.collection('directories').get(),
      db.collection('businesses').get()
    ]);

    let directoriesScanned = 0;
    let businessesScanned = 0;
    let totalItemsSynced = 0;
    let seoEligibleCount = 0;
    const errors = [];

    for (const dirDoc of dirsSnap.docs) {
      directoriesScanned += 1;
      const dirData = dirDoc.data();
      const listings = Array.isArray(dirData.listings) ? dirData.listings : [];
      let dirMutated = false;

      for (let i = 0; i < listings.length; i++) {
        const l = listings[i];
        if (!l || !Array.isArray(l.bookingItems) || l.bookingItems.length === 0) continue;
        try {
          const res = await syncEntityMarketplaceItems({
            entityType: 'listing',
            directoryId: dirDoc.id,
            listingId: l.id || l.slug,
            dirData,
            entityData: l
          });
          totalItemsSynced += res.syncedCount;
          if (res.summary) {
            seoEligibleCount += res.summary.seoReadyCount || 0;
            if (!l.bookingCatalogSummary || l.bookingCatalogSummary.summaryHash !== res.summary.summaryHash) {
              listings[i] = { ...l, bookingCatalogSummary: res.summary };
              dirMutated = true;
            }
          }
        } catch (err) {
          errors.push(`dir:${dirDoc.id}/${l.id || l.slug}: ${err.message}`);
        }
      }

      if (dirMutated) {
        await dirDoc.ref.update({ listings });
      }
    }

    for (const bizDoc of bizSnap.docs) {
      businessesScanned += 1;
      const b = bizDoc.data();
      if (!b || !Array.isArray(b.bookingItems) || b.bookingItems.length === 0) continue;
      try {
        const res = await syncEntityMarketplaceItems({
          entityType: 'business',
          directoryId: '__business__',
          businessId: bizDoc.id,
          entityData: b
        });
        totalItemsSynced += res.syncedCount;
        if (res.summary) {
          seoEligibleCount += res.summary.seoReadyCount || 0;
          if (!b.bookingCatalogSummary || b.bookingCatalogSummary.summaryHash !== res.summary.summaryHash) {
            await bizDoc.ref.update({ bookingCatalogSummary: res.summary });
          }
        }
      } catch (err) {
        errors.push(`biz:${bizDoc.id}: ${err.message}`);
      }
    }

    return {
      success: true,
      directoriesScanned,
      businessesScanned,
      totalItemsSynced,
      seoEligibleCount,
      errors: errors.slice(0, 20)
    };
  });

  // Scalable Dual-Read Endpoint (Owner Dashboard + Live Quick-Order Stock Check)
  const getEntityMarketplaceItems = functions.https.onCall(async (data, context) => {
    const { directoryId = '', listingId = '', businessId = '' } = data || {};
    if (!listingId && !businessId) {
      throw new functions.https.HttpsError('invalid-argument', 'listingId or businessId is required.');
    }

    const isBiz = directoryId === '__business__' || Boolean(businessId && !directoryId);
    let dirData = null;
    let entityData = null;

    if (isBiz) {
      const bizSnap = await db.collection('businesses').doc(String(businessId || listingId)).get();
      if (!bizSnap.exists) throw new functions.https.HttpsError('not-found', 'Business not found.');
      entityData = bizSnap.data();
    } else {
      const dirSnap = await db.collection('directories').doc(String(directoryId)).get();
      if (!dirSnap.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');
      dirData = dirSnap.data();
      entityData = (dirData.listings || []).find(l => l.id === listingId || l.slug === listingId);
      if (!entityData) throw new functions.https.HttpsError('not-found', 'Listing not found.');
    }

    const isPrivileged = Boolean(
      context.auth && (isAdmin(context) || entityData.ownerUid === context.auth.uid || (entityData.coOwnerUids || []).includes(context.auth.uid))
    );
    const gated = isListingLocked ? isListingLocked(entityData) : false;
    if (gated && !isPrivileged) {
      return { success: true, items: [], gated: true, source: 'gated' };
    }

    const res = await dualReadEntityItems({
      directoryId,
      listingId: isBiz ? '' : (entityData.id || entityData.slug || listingId),
      businessId: isBiz ? String(businessId || listingId) : '',
      dirData,
      parentEntity: entityData
    });

    const visibleItems = isPrivileged
      ? res.items
      : res.items.filter(it => it.status !== 'archived');

    return {
      success: true,
      items: visibleItems,
      source: res.source,
      summary: entityData.bookingCatalogSummary || buildCatalogSummary(res.items),
      gated: false
    };
  });

  // Scalable Save (Supports Unlimited Items in marketplaceItems + <=40 item mirror for legacy compatibility)
  const saveScalableMarketplaceItems = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    const { directoryId = '', listingId = '', businessId = '', items = [], bookingsEnabled } = data || {};
    await verifyListingOwnership(context, listingId, directoryId, businessId);

    if (!Array.isArray(items)) {
      throw new functions.https.HttpsError('invalid-argument', 'items array is required.');
    }

    const isBiz = directoryId === '__business__' || Boolean(businessId && !directoryId);
    const nowIso = new Date().toISOString();
    let dirSnap = null;
    let dirData = null;
    let entityData = null;
    let targetIdx = -1;

    if (isBiz) {
      const bizRef = db.collection('businesses').doc(String(businessId || listingId));
      const snap = await bizRef.get();
      if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Business not found.');
      entityData = snap.data();
    } else {
      const dirRef = db.collection('directories').doc(String(directoryId));
      dirSnap = await dirRef.get();
      if (!dirSnap.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');
      dirData = dirSnap.data();
      const list = dirData.listings || [];
      targetIdx = list.findIndex(l => l.id === listingId || l.slug === listingId);
      if (targetIdx === -1) throw new functions.https.HttpsError('not-found', 'Listing not found.');
      entityData = list[targetIdx];
    }

    const isGated = isListingLocked ? isListingLocked(entityData) : false;
    const nextEnabled = typeof bookingsEnabled === 'boolean' ? bookingsEnabled : Boolean(entityData.bookingsEnabled);
    const parentMeta = extractParentMeta({
      entityType: isBiz ? 'business' : 'listing',
      directoryId,
      listingId: isBiz ? '' : (entityData.id || entityData.slug || listingId),
      businessId: isBiz ? String(businessId || listingId) : '',
      dirData,
      entityData: { ...entityData, bookingsEnabled: nextEnabled }
    });

    const normalized = items
      .slice(0, 500)
      .map((it, idx) => normalizeMarketplaceItemRecord(it, idx, parentMeta, isGated, nowIso))
      .filter(Boolean);

    const existingSnap = await db.collection('marketplaceItems')
      .where('parentKey', '==', parentMeta.parentKey)
      .get();

    const keepIds = new Set(normalized.map(n => n.itemId));
    const ops = normalized.map(rec => ({
      type: 'set',
      ref: db.collection('marketplaceItems').doc(rec.itemId),
      data: rec
    }));
    existingSnap.forEach(doc => {
      if (!keepIds.has(doc.id)) ops.push({ type: 'delete', ref: doc.ref });
    });

    for (let i = 0; i < ops.length; i += 400) {
      const batch = db.batch();
      for (const op of ops.slice(i, i + 400)) {
        if (op.type === 'set') batch.set(op.ref, op.data);
        else batch.delete(op.ref);
      }
      await batch.commit();
    }

    const summary = buildCatalogSummary(normalized, nowIso);
    const legacyMirror = normalized
      .filter(it => it.status !== 'archived')
      .slice(0, 40)
      .map(toLegacyBookingItemMirror);

    const parentPatch = {
      bookingsEnabled: nextEnabled,
      marketplaceStorageMode: 'collection_v1',
      bookingCatalogSummary: summary,
      bookingItems: legacyMirror,
      bookingCatalogUpdatedAt: nowIso,
      lastEditedAt: nowIso
    };

    if (isBiz) {
      await db.collection('businesses').doc(String(businessId || listingId)).update(parentPatch);
    } else {
      const updatedListings = [...(dirData.listings || [])];
      updatedListings[targetIdx] = { ...entityData, ...parentPatch };
      await db.collection('directories').doc(String(directoryId)).update({
        listings: updatedListings,
        lastEditedAt: nowIso
      });
    }

    if (typeof markBuildDirty === 'function') {
      await markBuildDirty(`Catalog updated (${parentMeta.parentKey})`);
    }

    return {
      success: true,
      summary,
      items: normalized
    };
  });

  // 1-Tap Quick Item Status & Price Actions (Mark Sold / Out of Stock / Back in Stock / Drop Price / Confirm Current)
  const updateMarketplaceItemQuickStatus = functions.https.onCall(async (data, context) => {
    const {
      directoryId = '',
      listingId = '',
      businessId = '',
      itemId = '',
      action = '',
      newPriceKES = null,
      restockable = false
    } = data || {};

    await verifyListingOwnership(context, listingId, directoryId, businessId);

    const validActions = new Set(['mark_sold', 'mark_out_of_stock', 'mark_in_stock', 'drop_price', 'confirm_prices_current']);
    if (!validActions.has(action)) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid quick item action.');
    }

    const isBiz = directoryId === '__business__' || Boolean(businessId && !directoryId);
    const parentKey = makeParentKey(isBiz ? 'business' : 'listing', directoryId, listingId, businessId);
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    if (action === 'confirm_prices_current') {
      const snap = await db.collection('marketplaceItems').where('parentKey', '==', parentKey).get();
      if (!snap.empty) {
        const batch = db.batch();
        snap.forEach(doc => {
          batch.update(doc.ref, { priceConfirmedAt: nowIso, updatedAt: nowIso });
        });
        await batch.commit();
      }
      if (isBiz) {
        await db.collection('businesses').doc(String(businessId || listingId)).update({ bookingCatalogUpdatedAt: nowIso });
      } else {
        const dirRef = db.collection('directories').doc(String(directoryId));
        const dSnap = await dirRef.get();
        if (dSnap.exists) {
          const list = dSnap.data().listings || [];
          const idx = list.findIndex(l => l.id === listingId || l.slug === listingId);
          if (idx !== -1) {
            list[idx] = { ...list[idx], bookingCatalogUpdatedAt: nowIso };
            await dirRef.update({ listings: list });
          }
        }
      }
      return { success: true, action, confirmedCount: snap.size, confirmedAt: nowIso };
    }

    if (!itemId) throw new functions.https.HttpsError('invalid-argument', 'itemId is required.');

    const resolvedDocId = itemId.startsWith(parentKey + '__') ? itemId : makeItemDocId(parentKey, itemId);
    const itemRef = db.collection('marketplaceItems').doc(resolvedDocId);
    const itemSnap = await itemRef.get();
    if (!itemSnap.exists) throw new functions.https.HttpsError('not-found', 'Item not found.');

    const cur = itemSnap.data();
    const patch = { updatedAt: nowIso };

    if (action === 'mark_sold') {
      patch.status = 'sold';
      patch.available = false;
      patch.restockable = Boolean(restockable);
      patch.soldAt = nowIso;
      patch.soldAtMs = nowMs;
    } else if (action === 'mark_out_of_stock') {
      patch.status = 'out_of_stock';
      patch.available = false;
    } else if (action === 'mark_in_stock') {
      patch.status = 'active';
      patch.available = true;
      patch.soldAt = null;
      patch.soldAtMs = 0;
    } else if (action === 'drop_price') {
      const nextP = Math.round(Number(newPriceKES) || 0);
      if (!Number.isFinite(nextP) || nextP <= 0 || (cur.priceKES > 0 && nextP >= cur.priceKES)) {
        throw new functions.https.HttpsError('invalid-argument', 'New price must be greater than 0 and lower than the current price.');
      }
      patch.originalPriceKES = cur.originalPriceKES > cur.priceKES ? cur.originalPriceKES : cur.priceKES;
      patch.priceKES = nextP;
      patch.priceDropAt = nowIso;
      patch.priceConfirmedAt = nowIso;
    }

    await itemRef.update(patch);

    // Refresh parent summary & mirror cleanly
    const allSnap = await db.collection('marketplaceItems').where('parentKey', '==', parentKey).get();
    const allItems = [];
    allSnap.forEach(d => allItems.push(d.data()));
    allItems.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const summary = buildCatalogSummary(allItems, nowIso);
    const legacyMirror = allItems.filter(it => it.status !== 'archived').slice(0, 40).map(toLegacyBookingItemMirror);

    const parentPatch = {
      bookingCatalogSummary: summary,
      bookingItems: legacyMirror,
      bookingCatalogUpdatedAt: nowIso
    };
    if (isBiz) {
      await db.collection('businesses').doc(String(businessId || listingId)).update(parentPatch);
    } else {
      const dirRef = db.collection('directories').doc(String(directoryId));
      const dSnap = await dirRef.get();
      if (dSnap.exists) {
        const list = dSnap.data().listings || [];
        const idx = list.findIndex(l => l.id === listingId || l.slug === listingId);
        if (idx !== -1) {
          list[idx] = { ...list[idx], ...parentPatch };
          await dirRef.update({ listings: list });
        }
      }
    }

    if (typeof markBuildDirty === 'function') {
      await markBuildDirty(`Item ${action} (${resolvedDocId})`);
    }
    let autoRebuildDispatched = false;
    if (['mark_sold', 'mark_out_of_stock', 'mark_in_stock', 'drop_price'].includes(action)) {
      autoRebuildDispatched = await maybeScheduleDebouncedAutoRebuild(action);
    }

    return { success: true, action, autoRebuildDispatched, item: { ...cur, ...patch }, summary };
  });

  return {
    syncEntityMarketplaceItems,
    dualReadEntityItems,
    buildCatalogSummary,
    exports: {
      adminMigrateMarketplaceItems,
      getEntityMarketplaceItems,
      saveScalableMarketplaceItems,
      updateMarketplaceItemQuickStatus
    }
  };
};