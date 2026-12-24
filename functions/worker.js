// Worker App Backend: Hybrid Business & Directory Creation, Smart-Diff Updates, Indexed Pipeline, Notes, Notifications & Admin Provisioning
const crypto = require('crypto');
const sharp = require('sharp');
const { FieldValue } = require('firebase-admin/firestore');
const { lookupKenyaCounty, isHindiLocation, resolveKenyaTownCenterAsync } = require('./utils-geo');
const { generateAndUploadBrandedBanner } = require('./utils-banner');

const WORKER_CREATE_COOLDOWN_MS = 60 * 1000;
const WORKER_MAX_CREATES_PER_DAY = 25;
const WORKER_MAX_NEW_NICHES_PER_DAY = 12;
const WORKER_PUBLISH_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_WORKER_AI_REGENS_PER_PAGE = 3;
const DEFAULT_ANNUAL_PRICE_KES = 2000;

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toTitleCase(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function sanitizeUrlInput(raw, maxLen = 250, requireHttp = false) {
  const s = String(raw || '').trim().slice(0, maxLen);
  if (!s) return '';
  if (/^(javascript|data|vbscript):/i.test(s)) return '';
  if (requireHttp && !/^https?:\/\//i.test(s)) return '';
  return s;
}

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = 'Ke-';
  for (let i = 0; i < 9; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

module.exports = function createWorkerModule({
  functions,
  admin,
  ADMIN_UID,
  ADMIN_EMAIL,
  IMAGES_BUCKET,
  getImagesBucket,
  isAdmin,
  isListingLocked,
  callAI,
  nicheEngine,
  aiBundles,
  selfCreationInternal,
  lifecycleHelpers,
  syncBusinessMirrorFields,
  markBuildDirty
}) {
  const db = admin.firestore();
  const uploadRateMap = new Map();

  // =========================================================================
  // AUTH: REQUIRE ACTIVE WORKER (BOTH CLAIM === true AND workers/{uid}.active === true)
  // =========================================================================
  async function requireActiveWorker(context) {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Please sign in first.');
    }
    const uid = context.auth.uid;
    const hasClaim = Boolean(context.auth.token && context.auth.token.worker === true);
    if (!hasClaim) {
      throw new functions.https.HttpsError('permission-denied', 'Worker access required.');
    }

    const wRef = db.collection('workers').doc(uid);
    const wSnap = await wRef.get();
    if (!wSnap.exists || wSnap.data().active !== true) {
      throw new functions.https.HttpsError('permission-denied', 'Your worker account has been deactivated.');
    }

    // Throttled lastSeenAt update (at most once per hour)
    const lastSeenMs = wSnap.data().lastSeenAt ? new Date(wSnap.data().lastSeenAt).getTime() : 0;
    if (!Number.isFinite(lastSeenMs) || (Date.now() - lastSeenMs) > 60 * 60 * 1000) {
      wRef.update({ lastSeenAt: new Date().toISOString() }).catch(() => {});
    }

    return { uid, workerDoc: wSnap.data() };
  }

  // =========================================================================
  // SANITIZERS & COMPLETENESS GATE (ALLOWLIST ONLY — NO SENSITIVE FIELDS)
  // =========================================================================
  function sanitizeWorkerBusinessPayload(rawData, { requireAll = true } = {}) {
    const src = rawData && typeof rawData === 'object' ? rawData : {};

    const name = String(src.name || '').trim().slice(0, 120);
    const nicheName = String(src.nicheName || src.nicheDisplay || '').trim().slice(0, 80);
    const nicheSlug = slugify(src.nicheSlug || nicheName);
    const rawLocation = String(src.location || '').trim().slice(0, 80);
    const locationDisplay = toTitleCase(rawLocation);
    let county = String(src.county || '').trim().slice(0, 80);
    if (isHindiLocation(rawLocation)) {
      county = 'Lamu County';
    } else if (!county && locationDisplay) {
      county = lookupKenyaCounty(locationDisplay) || '';
    }

    const phoneRaw = String(src.phone || src.phoneDisplay || '').trim();
    const phoneObj = phoneRaw ? selfCreationInternal.normalizeKenyaPhone(phoneRaw) : null;
    const whatsappRaw = String(src.whatsapp || '').trim();
    const whatsappObj = whatsappRaw ? selfCreationInternal.normalizeKenyaPhone(whatsappRaw) : phoneObj;

    const email = String(src.email || '').trim().slice(0, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter a valid business email address (or leave it blank).');
    }

    const website = sanitizeUrlInput(src.website, 250, true);
    const summary = String(src.summary || '').trim().slice(0, 500);
    const directions = String(src.directions || '').trim().slice(0, 2000);
    const hours = String(src.hours || '').trim().slice(0, 600);

    const thumbnail = sanitizeUrlInput(src.thumbnail, 500, true);
    const thumbnailAlt = String(src.thumbnailAlt || '').trim().slice(0, 160);

    let coordinates = null;
    if (src.coordinates && typeof src.coordinates === 'object') {
      const lat = Number(src.coordinates.lat);
      const lng = Number(src.coordinates.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        coordinates = { lat: Math.round(lat * 1000000) / 1000000, lng: Math.round(lng * 1000000) / 1000000 };
      }
    }

    const socialLinks = {
      facebook: sanitizeUrlInput(src.socialLinks?.facebook, 250, true),
      instagram: sanitizeUrlInput(src.socialLinks?.instagram, 250, true),
      twitter: sanitizeUrlInput(src.socialLinks?.twitter, 250, true)
    };

    const cleanNicheSpecific = {};
    if (src.nicheSpecific && typeof src.nicheSpecific === 'object' && !Array.isArray(src.nicheSpecific)) {
      for (const k of Object.keys(src.nicheSpecific).slice(0, 40)) {
        const safeKey = String(k || '').trim().slice(0, 80);
        if (!safeKey) continue;
        const val = src.nicheSpecific[k];
        if (Array.isArray(val)) {
          const arr = val.slice(0, 40).map(v => String(v || '').trim().slice(0, 120)).filter(Boolean);
          if (arr.length > 0) cleanNicheSpecific[safeKey] = arr;
        } else if (typeof val === 'number' && Number.isFinite(val)) {
          cleanNicheSpecific[safeKey] = val;
        } else if (typeof val === 'boolean') {
          cleanNicheSpecific[safeKey] = val;
        } else if (val !== null && val !== undefined && String(val).trim()) {
          cleanNicheSpecific[safeKey] = String(val).trim().slice(0, 500);
        }
      }
    }

    if (requireAll) {
      if (name.length < 2) throw new functions.https.HttpsError('invalid-argument', 'Business Name must be at least 2 characters.');
      if (!nicheName && !nicheSlug) throw new functions.https.HttpsError('invalid-argument', 'Business Niche / Category is required.');
      if (locationDisplay.length < 2) throw new functions.https.HttpsError('invalid-argument', 'Town / Location is required.');
      if (!county) throw new functions.https.HttpsError('invalid-argument', 'County is required.');
      if (!phoneObj) throw new functions.https.HttpsError('invalid-argument', 'Valid Kenyan phone number (07xx, 01xx, or +254...) is required.');
      if (summary.length < 30) throw new functions.https.HttpsError('invalid-argument', 'Short Summary must be at least 30 characters.');
      if (directions.length < 15) throw new functions.https.HttpsError('invalid-argument', 'Written Directions must be at least 15 characters.');
      if (!hours) throw new functions.https.HttpsError('invalid-argument', 'Operating Hours are required.');
    }

    return {
      name,
      nicheName: nicheName || toTitleCase(nicheSlug.replace(/-/g, ' ')),
      nicheSlug,
      locationDisplay,
      locationSlug: slugify(locationDisplay),
      county,
      phone: phoneObj ? phoneObj.e164 : '',
      phoneDisplay: phoneObj ? phoneObj.display : '',
      whatsapp: whatsappObj ? whatsappObj.e164.replace('+', '') : '',
      email,
      website,
      summary,
      directions,
      hours,
      coordinates,
      socialLinks,
      nicheSpecific: cleanNicheSpecific,
      thumbnail,
      thumbnailAlt
    };
  }

  async function enforceWorkerCreateRateLimit(uid, { isNewNiche = false } = {}) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const limitRef = db.collection('workerRateLimits').doc(uid);

    const res = await db.runTransaction(async (t) => {
      const snap = await t.get(limitRef);
      const d = snap.exists ? snap.data() : null;

      if (d && Number.isFinite(d.lastCreatedAtMs) && (nowMs - d.lastCreatedAtMs) < WORKER_CREATE_COOLDOWN_MS) {
        return { ok: false, reason: 'Please wait 60 seconds before creating another page.' };
      }

      const sameWindow = d && Number.isFinite(d.windowStartMs) && (nowMs - d.windowStartMs) < 24 * 60 * 60 * 1000;
      const nextCount = sameWindow ? (Number(d.count || 0) + 1) : 1;
      const nextNicheCount = sameWindow ? (Number(d.newNichesCount || 0) + (isNewNiche ? 1 : 0)) : (isNewNiche ? 1 : 0);

      if (nextCount > WORKER_MAX_CREATES_PER_DAY) {
        return { ok: false, reason: `Daily page creation limit (${WORKER_MAX_CREATES_PER_DAY}/24h) reached.` };
      }
      if (isNewNiche && nextNicheCount > WORKER_MAX_NEW_NICHES_PER_DAY) {
        return { ok: false, reason: `Daily new niche limit (${WORKER_MAX_NEW_NICHES_PER_DAY}/24h) reached.` };
      }

      t.set(limitRef, {
        windowStartMs: sameWindow ? d.windowStartMs : nowMs,
        count: nextCount,
        newNichesCount: nextNicheCount,
        lastCreatedAtMs: nowMs,
        updatedAt: nowIso
      });
      return { ok: true };
    });

    if (!res.ok) {
      throw new functions.https.HttpsError('resource-exhausted', res.reason);
    }
  }

  // =========================================================================
  // 1. RESOLVE OR CREATE NICHE PREVIEW (LOADS DYNAMIC FORM FIELDS)
  // =========================================================================
  const workerResolveNiche = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const nicheName = String(data?.nicheName || data?.nicheSlug || '').trim().slice(0, 80);
    if (nicheName.length < 2) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter a business niche / category.');
    }

    const existing = await nicheEngine.findMatchingNiche(nicheName);
    if (existing) {
      const val = nicheEngine.validateNicheArtifacts(existing);
      if (val.valid) {
        return {
          success: true,
          isNew: false,
          matchType: existing.matchType,
          nicheSlug: val.repairedDoc.nicheSlug,
          nicheName: val.repairedDoc.nicheName,
          fields: val.repairedDoc.fields
        };
      }
    }

    const nowMs = Date.now();
    const limitSnap = await db.collection('workerRateLimits').doc(uid).get();
    const ld = limitSnap.exists ? limitSnap.data() : null;
    if (ld && Number.isFinite(ld.windowStartMs) && (nowMs - ld.windowStartMs) < 24 * 60 * 60 * 1000) {
      if (Number(ld.newNichesCount || 0) >= WORKER_MAX_NEW_NICHES_PER_DAY) {
        throw new functions.https.HttpsError('resource-exhausted', 'Daily new niche creation limit reached.');
      }
    }

    const ensured = await nicheEngine.ensureNicheSafe({
      nicheName,
      createdByWorkerUid: uid,
      workerSource: 'worker_app'
    });

    return {
      success: true,
      isNew: ensured.isNew,
      matchType: ensured.matchType,
      nicheSlug: ensured.nicheSlug,
      nicheName: ensured.nicheName,
      fields: ensured.fields,
      warnings: ensured.warnings
    };
  });

  // =========================================================================
  // 2. WORKER COVER/HERO PHOTO UPLOAD (SINGLE BUSINESS PHOTO ONLY)
  // =========================================================================
  const workerUploadPhoto = functions.runWith({ timeoutSeconds: 120, memory: '512MB' }).https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);

    const nowMs = Date.now();
    const uRec = uploadRateMap.get(uid) || { start: nowMs, count: 0 };
    if (nowMs - uRec.start > 60 * 60 * 1000) {
      uRec.start = nowMs;
      uRec.count = 0;
    }
    uRec.count += 1;
    uploadRateMap.set(uid, uRec);
    if (uRec.count > 25) {
      throw new functions.https.HttpsError('resource-exhausted', 'Hourly photo upload limit (25/hr) reached.');
    }

    const { imageBase64, businessName = 'Business', niche = '', photoRole = 'cover' } = data || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      throw new functions.https.HttpsError('invalid-argument', 'imageBase64 is required.');
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
    if (cleanBase64.length > 11 * 1024 * 1024) {
      throw new functions.https.HttpsError('invalid-argument', 'Image is too large (max 8 MB).');
    }
    const inputBuffer = Buffer.from(cleanBase64, 'base64');
    if (!inputBuffer.length || inputBuffer.length > 8 * 1024 * 1024) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid or oversized image payload.');
    }

    const roleSlug = photoRole === 'hero' ? 'dir-hero' : 'cover';
    const uniqueId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const objectPath = `owners/worker-uploads/${uid}/${roleSlug}-${uniqueId}.webp`;

    try {
      const webpBuffer = await sharp(inputBuffer)
        .rotate()
        .resize({ width: 1400, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();

      const bucket = getImagesBucket();
      const file = bucket.file(objectPath);
      await file.save(webpBuffer, {
        metadata: {
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000'
        },
        resumable: false
      });

      try {
        await file.makePublic();
      } catch (aclErr) {
        console.warn('[workerUploadPhoto] makePublic warning:', aclErr.message);
      }

      const publicUrl = `https://storage.googleapis.com/${IMAGES_BUCKET}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;

      let altText = `${String(businessName || 'Business').slice(0, 80)} ${photoRole === 'hero' ? 'location view' : 'business photo'}`.trim();
      try {
        const altPrompt = `Look at the provided image. Write a short, descriptive, SEO-friendly alt text (max 15 words) for "${String(businessName || 'this business').slice(0, 80)}" (${String(niche || 'Kenyan business').slice(0, 60)}). Describe only what is visible. Output ONLY the plain string.`;
        const aiAlt = await callAI(altPrompt, false, webpBuffer.toString('base64'), 'image/webp', 'content_gen');
        if (aiAlt && aiAlt.trim()) {
          altText = aiAlt.trim().replace(/^["']|["']$/g, '').slice(0, 140);
        }
      } catch (altErr) {
        console.warn('[workerUploadPhoto] Alt text AI fallback:', altErr.message);
      }

      return {
        success: true,
        url: publicUrl,
        altText
      };
    } catch (err) {
      console.error('[workerUploadPhoto] failed:', err);
      throw new functions.https.HttpsError('internal', 'Failed to upload photo: ' + err.message);
    }
  });
// =========================================================================
  // 3. WORKER: CREATE HYBRID BUSINESS PAGE (BRAIN MATCHER + AUTO GPS & COVER BANNER)
  // =========================================================================
  const workerCreateBusinessPage = functions.runWith({ timeoutSeconds: 300, memory: '512MB' }).https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const clean = sanitizeWorkerBusinessPayload(data, { requireAll: true });

    // Check rate limit first
    await enforceWorkerCreateRateLimit(uid);

    // Check duplicate business across directories, businesses, and pending submissions
    const dupes = await selfCreationInternal.findDuplicateMatches({
      name: clean.name,
      phone: clean.phoneDisplay || clean.phone,
      location: clean.locationDisplay
    });
    if (dupes.length > 0) {
      const top = dupes[0];
      throw new functions.https.HttpsError(
        'already-exists',
        `Duplicate detected (${top.matchReason}): "${top.name}" in ${top.location} already exists (${top.url || 'pending review'}).`
      );
    }

    // Ensure niche exists & passes validation
    const ensuredNiche = await nicheEngine.ensureNicheSafe({
      nicheName: clean.nicheName,
      nicheSlug: clean.nicheSlug,
      createdByWorkerUid: uid,
      workerSource: 'worker_app'
    });

    // Resolve GPS pin: exact pin if provided, else auto unlimited town-center fallback
    let finalCoords = clean.coordinates;
    let coordsSource = finalCoords ? 'exact_pin' : 'town_center';
    if (!finalCoords) {
      const townResolved = await resolveKenyaTownCenterAsync(clean.locationDisplay, clean.county, db);
      if (townResolved) {
        finalCoords = { lat: townResolved.lat, lng: townResolved.lng };
        coordsSource = 'town_center';
      }
    }

    // Run Brain Matcher to decide existing published directory vs standalone niche_location
    const brainMatch = await selfCreationInternal.runBrainMatcher({
      name: clean.name,
      nicheSlug: ensuredNiche.nicheSlug,
      nicheDisplay: ensuredNiche.nicheName,
      location: clean.locationDisplay,
      county: clean.county
    });

    const useExistingDir = Boolean(
      brainMatch.recommendedAction === 'existing_directory' &&
      brainMatch.bestDirectory &&
      brainMatch.bestDirectory.status === 'published'
    );

    // Run 3-in-1 AI Bundle IN MEMORY FIRST — zero dirty Firestore writes if AI fails!
    let aiBundle;
    try {
      aiBundle = await aiBundles.generateListingContentBundle({
        listingData: clean,
        nicheDisplay: ensuredNiche.nicheName,
        locationDisplay: clean.locationDisplay
      });
    } catch (aiErr) {
      await lifecycleHelpers.createWorkerNotification({
        workerUid: uid,
        type: 'page_creation_failed',
        targetType: useExistingDir ? 'listing' : 'business',
        targetName: clean.name,
        message: `Could not create "${clean.name}" because AI content generation failed.`,
        errorDetail: aiErr.message
      }).catch(() => {});

      await lifecycleHelpers.createAdminNotification({
        type: 'creation_failed',
        title: `Worker Page Creation Failed: ${clean.name}`,
        message: `Worker ${uid} creation failed during AI bundle: ${aiErr.message}`,
        targetName: clean.name,
        actionTab: 'workers'
      }).catch(() => {});

      throw new functions.https.HttpsError('internal', `AI generation failed for "${clean.name}": ${aiErr.message}`);
    }

    const nowIso = new Date().toISOString();

    if (useExistingDir) {
      const targetDirId = brainMatch.bestDirectory.directoryId;
      const dirRef = db.collection('directories').doc(targetDirId);

      const dirSnapPre = await dirRef.get();
      if (!dirSnapPre.exists) {
        throw new functions.https.HttpsError('not-found', 'Matched directory no longer exists.');
      }
      const dirSlug = dirSnapPre.data().directory || targetDirId;
      const urlCheck = await selfCreationInternal.inspectUrlAvailability({
        routeDirectory: dirSlug,
        businessSlug: slugify(clean.name)
      });

      // Auto Branded Cover Banner if no photo was uploaded
      let thumbnail = clean.thumbnail;
      let thumbnailAlt = clean.thumbnailAlt;
      let thumbnailSource = thumbnail ? 'uploaded' : '';
      if (!thumbnail && typeof getImagesBucket === 'function') {
        try {
          const banner = await generateAndUploadBrandedBanner({
            getImagesBucket,
            imagesBucket: IMAGES_BUCKET,
            directorySlug: dirSlug,
            businessSlug: urlCheck.uniqueSlug,
            businessName: clean.name,
            nicheDisplay: ensuredNiche.nicheName,
            locationDisplay: clean.locationDisplay,
            county: clean.county || ''
          });
          thumbnail = banner.url;
          thumbnailAlt = banner.altText;
          thumbnailSource = banner.thumbnailSource;
        } catch (bannerErr) {
          console.warn('[workerCreateBusinessPage] auto banner fallback skipped:', bannerErr.message);
        }
      }

      const createdResult = await db.runTransaction(async (t) => {
        const dSnap = await t.get(dirRef);
        if (!dSnap.exists) throw new Error('Directory missing.');
        const dData = dSnap.data();
        const listings = Array.isArray(dData.listings) ? [...dData.listings] : [];

        const usedSlugs = new Set(listings.map(l => slugify(l.slug || l.id)));
        let finalSlug = urlCheck.uniqueSlug;
        let idx = 2;
        while (usedSlugs.has(finalSlug)) {
          finalSlug = `${urlCheck.requestedSlug}-${idx++}`;
        }

        const maxPos = listings.reduce((max, l) => {
          const p = Number(l.directoryPosition);
          return Number.isFinite(p) && p < 900 && p > max ? p : max;
        }, 0);

        const newListing = {
          id: finalSlug,
          slug: finalSlug,
          name: clean.name,
          phone: clean.phone,
          phoneDisplay: clean.phoneDisplay,
          whatsapp: clean.whatsapp,
          whatsappMessage: `Hello, I saw ${clean.name} on Kedirectory. Is there availability?`,
          email: clean.email,
          website: clean.website,
          summary: aiBundle.summary,
          directions: clean.directions,
          hours: clean.hours,
          coordinates: finalCoords || { lat: 0, lng: 0 },
          coordinatesSource: coordsSource,
          socialLinks: clean.socialLinks,
          nicheSpecific: clean.nicheSpecific,
          gallery: [],
          thumbnail,
          thumbnailAlt: thumbnailAlt || `${clean.name} photo`,
          thumbnailStatus: thumbnail ? 'ready' : '',
          thumbnailSource,
          faqs: aiBundle.faqs,
          blog: aiBundle.blog,
          directoryPosition: maxPos + 1,
          annualPriceKES: DEFAULT_ANNUAL_PRICE_KES,
          bookingsEnabled: false,
          verified: false,
          ownerUid: null,
          coOwnerUids: [],
          actionsLocked: null,
          aiUpdateCount: 0,
          workerAiUpdateCount: 0,
          createdByWorkerUid: uid,
          workerSource: 'worker_app',
          source: 'worker_app',
          createdAt: nowIso,
          lastEditedAt: nowIso
        };

        listings.push(newListing);
        t.update(dirRef, {
          listings,
          workerUids: FieldValue.arrayUnion(uid),
          lastModified: nowIso,
          lastEditedAt: nowIso
        });

        return {
          listingId: newListing.id,
          slug: newListing.slug,
          directoryId: targetDirId,
          directorySlug: dirSlug,
          url: `/${dirSlug}/${newListing.slug}/`
        };
      });

      if (typeof markBuildDirty === 'function') {
        await markBuildDirty(`Worker added listing ${createdResult.url}`);
      }

      await lifecycleHelpers.createAdminNotification({
        type: 'worker_created_page',
        title: `Worker Added Listing: ${clean.name}`,
        message: `Added to "${createdResult.directorySlug}" in ${clean.locationDisplay}.`,
        targetType: 'listing',
        directoryId: createdResult.directoryId,
        targetId: createdResult.listingId,
        targetName: clean.name,
        ownerPhone: clean.phoneDisplay,
        url: `https://kedirectory.co.ke${createdResult.url}`,
        actionTab: 'directories'
      }).catch(() => {});

      return {
        success: true,
        placement: 'existing_directory',
        targetType: 'listing',
        directoryId: createdResult.directoryId,
        targetId: createdResult.listingId,
        slug: createdResult.slug,
        url: createdResult.url,
        fullUrl: `https://kedirectory.co.ke${createdResult.url}`,
        claimUrl: `https://owners.kedirectory.co.ke/claim.html?dir=${encodeURIComponent(createdResult.directoryId)}&id=${encodeURIComponent(createdResult.listingId)}`
      };
    }

    // Standalone niche_location business page
    const routeDirectory = `${ensuredNiche.nicheSlug}-${clean.locationSlug}`;
    const urlCheck = await selfCreationInternal.inspectUrlAvailability({
      routeDirectory,
      businessSlug: slugify(clean.name)
    });

    let thumbnail = clean.thumbnail;
    let thumbnailAlt = clean.thumbnailAlt;
    let thumbnailSource = thumbnail ? 'uploaded' : '';
    if (!thumbnail && typeof getImagesBucket === 'function') {
      try {
        const banner = await generateAndUploadBrandedBanner({
          getImagesBucket,
          imagesBucket: IMAGES_BUCKET,
          directorySlug: urlCheck.routeDirectory,
          businessSlug: urlCheck.uniqueSlug,
          businessName: clean.name,
          nicheDisplay: ensuredNiche.nicheName,
          locationDisplay: clean.locationDisplay,
          county: clean.county || ''
        });
        thumbnail = banner.url;
        thumbnailAlt = banner.altText;
        thumbnailSource = banner.thumbnailSource;
      } catch (bannerErr) {
        console.warn('[workerCreateBusinessPage] auto banner fallback skipped:', bannerErr.message);
      }
    }

    const bizDoc = syncBusinessMirrorFields({
      id: urlCheck.uniqueDocId,
      slug: urlCheck.uniqueSlug,
      routeType: 'niche_location',
      routeDirectory: urlCheck.routeDirectory,
      name: clean.name,
      category: ensuredNiche.nicheName,
      nicheSlug: ensuredNiche.nicheSlug,
      nicheDisplay: ensuredNiche.nicheName,
      location: clean.locationDisplay,
      locationDisplay: clean.locationDisplay,
      locationSlug: clean.locationSlug,
      county: clean.county,
      phone: clean.phone,
      phoneDisplay: clean.phoneDisplay,
      whatsapp: clean.whatsapp,
      email: clean.email,
      website: clean.website,
      summary: aiBundle.summary,
      directions: clean.directions,
      hours: clean.hours,
      coordinates: finalCoords || null,
      coordinatesSource: coordsSource,
      socialLinks: clean.socialLinks,
      nicheSpecific: clean.nicheSpecific,
      services: [],
      gallery: [],
      thumbnail,
      thumbnailAlt: thumbnailAlt || `${clean.name} photo`,
      thumbnailStatus: thumbnail ? 'ready' : '',
      thumbnailSource,
      heroImage: thumbnail,
      heroImageAlt: thumbnailAlt || `${clean.name} photo`,
      faqs: aiBundle.faqs,
      blog: aiBundle.blog,
      ownerStory: '',
      status: 'published',
      verified: false,
      bookingsEnabled: false,
      ownerUid: null,
      coOwnerUids: [],
      actionsLocked: null,
      aiUpdateCount: 0,
      workerAiUpdateCount: 0,
      annualPriceKES: DEFAULT_ANNUAL_PRICE_KES,
      directoryPosition: 100,
      createdByWorkerUid: uid,
      workerSource: 'worker_app',
      source: 'worker_app',
      createdAt: nowIso,
      lastEditedAt: nowIso
    });

    await db.collection('businesses').doc(urlCheck.uniqueDocId).create(bizDoc);

    if (typeof markBuildDirty === 'function') {
      await markBuildDirty(`Worker added business ${urlCheck.uniqueDocId}`);
    }

    const relativeUrl = `/${urlCheck.routeDirectory}/${urlCheck.uniqueSlug}/`;

    await lifecycleHelpers.createAdminNotification({
      type: 'worker_created_page',
      title: `Worker Added Business: ${clean.name}`,
      message: `Standalone ${ensuredNiche.nicheName} in ${clean.locationDisplay} (${relativeUrl}).`,
      targetType: 'business',
      directoryId: '__business__',
      targetId: urlCheck.uniqueDocId,
      targetName: clean.name,
      ownerPhone: clean.phoneDisplay,
      url: `https://kedirectory.co.ke${relativeUrl}`,
      actionTab: 'business'
    }).catch(() => {});

    try {
      const opps = await lifecycleHelpers.scanDirectoryOpportunities(3);
      const matchOpp = opps.find(o => o.nicheSlug === ensuredNiche.nicheSlug && o.locationSlug === clean.locationSlug);
      if (matchOpp) {
        const markerRef = db.collection('adminConfig').doc(`opp_${matchOpp.key}`);
        const markerSnap = await markerRef.get();
        if (!markerSnap.exists) {
          await markerRef.set({ detectedAt: nowIso, count: matchOpp.count });
          await lifecycleHelpers.createAdminNotification({
            type: 'directory_opportunity',
            title: `Directory Opportunity: ${matchOpp.nicheDisplay} in ${matchOpp.locationDisplay}`,
            message: `${matchOpp.count} standalone businesses now exist here. Promote to a Directory Hub in 1 click!`,
            actionTab: 'directories',
            meta: { nicheSlug: matchOpp.nicheSlug, locationSlug: matchOpp.locationSlug, count: matchOpp.count }
          });
        }
      }
    } catch (oppErr) {
      console.warn('[workerCreateBusinessPage] opportunity check skipped:', oppErr.message);
    }

    return {
      success: true,
      placement: 'standalone',
      targetType: 'business',
      directoryId: '__business__',
      targetId: urlCheck.uniqueDocId,
      slug: urlCheck.uniqueSlug,
      url: relativeUrl,
      fullUrl: `https://kedirectory.co.ke${relativeUrl}`,
      claimUrl: `https://owners.kedirectory.co.ke/claim.html?dir=__business__&id=${encodeURIComponent(urlCheck.uniqueDocId)}`
    };
  });

  // =========================================================================
  // 4. WORKER: CREATE DIRECTORY
  // =========================================================================
  const workerCreateDirectory = functions.runWith({ timeoutSeconds: 300, memory: '512MB' }).https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const src = data && typeof data === 'object' ? data : {};

    const rawNiche = String(src.nicheName || src.nicheType || '').trim().slice(0, 80);
    const rawLocation = String(src.location || src.locationName || '').trim().slice(0, 80);
    const locationDisplay = toTitleCase(rawLocation);
    let county = String(src.county || '').trim().slice(0, 80);
    if (isHindiLocation(rawLocation)) county = 'Lamu County';
    else if (!county && locationDisplay) county = lookupKenyaCounty(locationDisplay) || '';
    const subCounty = String(src.subCounty || '').trim().slice(0, 80);
    const categoryTag = String(src.categoryTag || '').trim().slice(0, 40);
    const heroImage = sanitizeUrlInput(src.heroImage || '', 500, true);
    const heroImageAlt = String(src.heroImageAlt || '').trim().slice(0, 160);
    const userProvidedLocDesc = String(src.locationDescription || '').trim().slice(0, 1200);

    if (rawNiche.length < 2) throw new functions.https.HttpsError('invalid-argument', 'Business Type / Niche is required.');
    if (locationDisplay.length < 2) throw new functions.https.HttpsError('invalid-argument', 'Location Name is required.');
    if (!county) throw new functions.https.HttpsError('invalid-argument', 'County is required.');

    await enforceWorkerCreateRateLimit(uid);

    const ensuredNiche = await nicheEngine.ensureNicheSafe({
      nicheName: rawNiche,
      createdByWorkerUid: uid,
      workerSource: 'worker_app'
    });

    const slugParts = [ensuredNiche.nicheSlug];
    if (categoryTag) slugParts.push(slugify(categoryTag));
    const locationSlug = slugify(locationDisplay);
    slugParts.push(locationSlug);
    const dirSlug = slugParts.filter(Boolean).join('-');

    const dirRef = db.collection('directories').doc(dirSlug);
    const existingDir = await dirRef.get();
    if (existingDir.exists) {
      throw new functions.https.HttpsError(
        'already-exists',
        `Directory "${dirSlug}" already exists at https://kedirectory.co.ke/${dirSlug}/ — use Create Business Page to add listings to it!`
      );
    }

    let firstListingClean = null;
    if (src.firstListing && typeof src.firstListing === 'object' && String(src.firstListing.name || '').trim()) {
      firstListingClean = sanitizeWorkerBusinessPayload({
        ...src.firstListing,
        nicheName: ensuredNiche.nicheName,
        nicheSlug: ensuredNiche.nicheSlug,
        location: locationDisplay,
        county
      }, { requireAll: true });

      const dupes = await selfCreationInternal.findDuplicateMatches({
        name: firstListingClean.name,
        phone: firstListingClean.phoneDisplay || firstListingClean.phone,
        location: locationDisplay
      });
      if (dupes.length > 0) {
        throw new functions.https.HttpsError(
          'already-exists',
          `First listing duplicate detected (${dupes[0].matchReason}): "${dupes[0].name}" already exists.`
        );
      }
    }

    let dirBundle;
    let firstListingBundle = null;
    try {
      const tasks = [
        aiBundles.generateDirectoryContentBundle({
          nicheDisplay: ensuredNiche.nicheName,
          locationDisplay,
          county,
          subCounty
        })
      ];
      if (firstListingClean) {
        tasks.push(
          aiBundles.generateListingContentBundle({
            listingData: firstListingClean,
            nicheDisplay: ensuredNiche.nicheName,
            locationDisplay
          })
        );
      }
      const results = await Promise.all(tasks);
      dirBundle = results[0];
      if (results[1]) firstListingBundle = results[1];
    } catch (aiErr) {
      await lifecycleHelpers.createWorkerNotification({
        workerUid: uid,
        type: 'page_creation_failed',
        targetType: 'directory',
        targetName: `${ensuredNiche.nicheName} in ${locationDisplay}`,
        message: `Could not create directory "${ensuredNiche.nicheName} in ${locationDisplay}": AI failed.`,
        errorDetail: aiErr.message
      }).catch(() => {});

      await lifecycleHelpers.createAdminNotification({
        type: 'creation_failed',
        title: `Worker Directory Creation Failed: ${dirSlug}`,
        message: `Worker ${uid} directory AI failed: ${aiErr.message}`,
        actionTab: 'workers'
      }).catch(() => {});

      throw new functions.https.HttpsError('internal', `AI generation failed for directory: ${aiErr.message}`);
    }

    const nowIso = new Date().toISOString();
    const listingsArr = [];

    if (firstListingClean && firstListingBundle) {
      const urlCheck = await selfCreationInternal.inspectUrlAvailability({
        routeDirectory: dirSlug,
        businessSlug: slugify(firstListingClean.name)
      });

      let firstCoords = firstListingClean.coordinates;
      let firstCoordsSource = firstCoords ? 'exact_pin' : 'town_center';
      if (!firstCoords) {
        const tr = await resolveKenyaTownCenterAsync(locationDisplay, county, db);
        if (tr) {
          firstCoords = { lat: tr.lat, lng: tr.lng };
          firstCoordsSource = 'town_center';
        }
      }

      let thumbnail = firstListingClean.thumbnail;
      let thumbnailAlt = firstListingClean.thumbnailAlt;
      let thumbnailSource = thumbnail ? 'uploaded' : '';
      if (!thumbnail && typeof getImagesBucket === 'function') {
        try {
          const banner = await generateAndUploadBrandedBanner({
            getImagesBucket,
            imagesBucket: IMAGES_BUCKET,
            directorySlug: dirSlug,
            businessSlug: urlCheck.uniqueSlug,
            businessName: firstListingClean.name,
            nicheDisplay: ensuredNiche.nicheName,
            locationDisplay,
            county
          });
          thumbnail = banner.url;
          thumbnailAlt = banner.altText;
          thumbnailSource = banner.thumbnailSource;
        } catch (bannerErr) {
          console.warn('[workerCreateDirectory] auto banner fallback skipped:', bannerErr.message);
        }
      }

      listingsArr.push({
        id: urlCheck.uniqueSlug,
        slug: urlCheck.uniqueSlug,
        name: firstListingClean.name,
        phone: firstListingClean.phone,
        phoneDisplay: firstListingClean.phoneDisplay,
        whatsapp: firstListingClean.whatsapp,
        whatsappMessage: `Hello, I saw ${firstListingClean.name} on ${ensuredNiche.nicheName} in ${locationDisplay}. Is there availability?`,
        email: firstListingClean.email,
        website: firstListingClean.website,
        summary: firstListingBundle.summary,
        directions: firstListingClean.directions,
        hours: firstListingClean.hours,
        coordinates: firstCoords || { lat: 0, lng: 0 },
        coordinatesSource: firstCoordsSource,
        socialLinks: firstListingClean.socialLinks,
        nicheSpecific: firstListingClean.nicheSpecific,
        gallery: [],
        thumbnail,
        thumbnailAlt: thumbnailAlt || `${firstListingClean.name} photo`,
        thumbnailStatus: thumbnail ? 'ready' : '',
        thumbnailSource,
        faqs: firstListingBundle.faqs,
        blog: firstListingBundle.blog,
        directoryPosition: 1,
        annualPriceKES: DEFAULT_ANNUAL_PRICE_KES,
        bookingsEnabled: false,
        verified: false,
        ownerUid: null,
        coOwnerUids: [],
        actionsLocked: null,
        aiUpdateCount: 0,
        workerAiUpdateCount: 0,
        createdByWorkerUid: uid,
        workerSource: 'worker_app',
        source: 'worker_app',
        createdAt: nowIso,
        lastEditedAt: nowIso
      });
    }

    const dirDoc = {
      directory: dirSlug,
      nicheSlug: ensuredNiche.nicheSlug,
      nicheDisplay: ensuredNiche.nicheName,
      location: locationSlug,
      locationDisplay,
      county,
      subCounty,
      categoryTag,
      locationDescription: userProvidedLocDesc || dirBundle.locationDescription,
      heroImage,
      heroImageAlt: heroImageAlt || `${ensuredNiche.nicheName} in ${locationDisplay}`,
      heroImageStatus: heroImage ? 'ready' : 'pending',
      status: 'published',
      globalFaqs: dirBundle.globalFaqs,
      listings: listingsArr,
      workerUids: [uid],
      createdByWorkerUid: uid,
      workerSource: 'worker_app',
      createdAt: nowIso,
      lastModified: nowIso,
      lastEditedAt: nowIso
    };

    await dirRef.create(dirDoc);

    if (typeof markBuildDirty === 'function') {
      await markBuildDirty(`Worker created directory ${dirSlug}`);
    }

    await lifecycleHelpers.createAdminNotification({
      type: 'worker_created_page',
      title: `Worker Created Directory: ${ensuredNiche.nicheName} in ${locationDisplay}`,
      message: `${listingsArr.length} listing(s) included at /${dirSlug}/`,
      targetType: 'directory',
      directoryId: dirSlug,
      targetId: dirSlug,
      targetName: `${ensuredNiche.nicheName} in ${locationDisplay}`,
      url: `https://kedirectory.co.ke/${dirSlug}/`,
      actionTab: 'directories'
    }).catch(() => {});

    return {
      success: true,
      directoryId: dirSlug,
      url: `/${dirSlug}/`,
      fullUrl: `https://kedirectory.co.ke/${dirSlug}/`,
      firstListing: listingsArr[0]
        ? {
            listingId: listingsArr[0].id,
            url: `/${dirSlug}/${listingsArr[0].slug}/`,
            claimUrl: `https://owners.kedirectory.co.ke/claim.html?dir=${encodeURIComponent(dirSlug)}&id=${encodeURIComponent(listingsArr[0].id)}`
          }
        : null
    };
  });

  // =========================================================================
  // 5. WORKER: UPDATE UNCLAIMED PAGE
  // =========================================================================
  const workerUpdatePage = functions.runWith({ timeoutSeconds: 300 }).https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const { directoryId, targetId, updates } = data || {};
    if (!directoryId || !targetId || !updates || typeof updates !== 'object') {
      throw new functions.https.HttpsError('invalid-argument', 'directoryId, targetId, and updates are required.');
    }

    const clean = sanitizeWorkerBusinessPayload(updates, { requireAll: false });
    const nowIso = new Date().toISOString();
    const isBiz = directoryId === '__business__';

    if (isBiz) {
      const bizRef = db.collection('businesses').doc(String(targetId));
      const bizSnap = await bizRef.get();
      if (!bizSnap.exists) throw new functions.https.HttpsError('not-found', 'Business page not found.');
      const old = bizSnap.data();

      if (old.ownerUid || old.verified === true) {
        throw new functions.https.HttpsError('permission-denied', 'This page has been claimed — you can no longer edit it.');
      }
      if (old.createdByWorkerUid !== uid) {
        throw new functions.https.HttpsError('permission-denied', 'You can only edit unclaimed pages that you created.');
      }

      const merged = {
        ...old,
        ...(clean.name ? { name: clean.name } : {}),
        ...(clean.phone ? { phone: clean.phone, phoneDisplay: clean.phoneDisplay } : {}),
        ...(clean.whatsapp ? { whatsapp: clean.whatsapp } : {}),
        ...(updates.email !== undefined ? { email: clean.email } : {}),
        ...(updates.website !== undefined ? { website: clean.website } : {}),
        ...(clean.summary ? { summary: clean.summary } : {}),
        ...(clean.directions ? { directions: clean.directions } : {}),
        ...(clean.hours ? { hours: clean.hours } : {}),
        ...(clean.coordinates ? { coordinates: clean.coordinates, coordinatesSource: 'exact_pin' } : {}),
        ...(updates.socialLinks !== undefined ? { socialLinks: clean.socialLinks } : {}),
        ...(updates.nicheSpecific !== undefined ? { nicheSpecific: clean.nicheSpecific } : {}),
        ...(clean.thumbnail ? { thumbnail: clean.thumbnail, thumbnailStatus: 'ready', thumbnailSource: 'uploaded' } : {}),
        ...(updates.thumbnailAlt !== undefined ? { thumbnailAlt: clean.thumbnailAlt } : {}),
        lastEditedAt: nowIso
      };

      const aiFieldsChanged = ['name', 'summary', 'directions', 'hours', 'nicheSpecific'].some(
        k => JSON.stringify(old[k] || null) !== JSON.stringify(merged[k] || null)
      );

      let aiRegenerated = false;
      const prevWorkerAi = Number(old.workerAiUpdateCount || 0);
      if (aiFieldsChanged && prevWorkerAi < MAX_WORKER_AI_REGENS_PER_PAGE) {
        const bundle = await aiBundles.generateListingContentBundle({
          listingData: merged,
          nicheDisplay: old.nicheDisplay || old.category || 'Business',
          locationDisplay: old.locationDisplay || old.location || 'Kenya'
        });
        merged.summary = bundle.summary;
        merged.faqs = bundle.faqs;
        merged.blog = bundle.blog;
        merged.workerAiUpdateCount = prevWorkerAi + 1;
        aiRegenerated = true;
      }

      const finalDoc = syncBusinessMirrorFields(merged);
      await bizRef.set(finalDoc);

      if (typeof markBuildDirty === 'function') {
        await markBuildDirty(`Worker updated business ${targetId}`);
      }

      return { success: true, aiRegenerated };
    }

    const dirRef = db.collection('directories').doc(String(directoryId));
    const preSnap = await dirRef.get();
    if (!preSnap.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');
    const preDir = preSnap.data();
    const preListing = (preDir.listings || []).find(l => l.id === targetId || l.slug === targetId);
    if (!preListing) throw new functions.https.HttpsError('not-found', 'Listing not found.');

    if (preListing.ownerUid || preListing.verified === true) {
      throw new functions.https.HttpsError('permission-denied', 'This page has been claimed — you can no longer edit it.');
    }
    if (preListing.createdByWorkerUid !== uid) {
      throw new functions.https.HttpsError('permission-denied', 'You can only edit unclaimed pages that you created.');
    }

    const mergedPreview = {
      ...preListing,
      ...(clean.name ? { name: clean.name } : {}),
      ...(clean.phone ? { phone: clean.phone, phoneDisplay: clean.phoneDisplay } : {}),
      ...(clean.whatsapp ? { whatsapp: clean.whatsapp } : {}),
      ...(updates.email !== undefined ? { email: clean.email } : {}),
      ...(updates.website !== undefined ? { website: clean.website } : {}),
      ...(clean.summary ? { summary: clean.summary } : {}),
      ...(clean.directions ? { directions: clean.directions } : {}),
      ...(clean.hours ? { hours: clean.hours } : {}),
      ...(clean.coordinates ? { coordinates: clean.coordinates, coordinatesSource: 'exact_pin' } : {}),
      ...(updates.socialLinks !== undefined ? { socialLinks: clean.socialLinks } : {}),
      ...(updates.nicheSpecific !== undefined ? { nicheSpecific: clean.nicheSpecific } : {}),
      ...(clean.thumbnail ? { thumbnail: clean.thumbnail, thumbnailStatus: 'ready', thumbnailSource: 'uploaded' } : {}),
      ...(updates.thumbnailAlt !== undefined ? { thumbnailAlt: clean.thumbnailAlt } : {}),
      lastEditedAt: nowIso
    };

    const aiFieldsChanged = ['name', 'summary', 'directions', 'hours', 'nicheSpecific'].some(
      k => JSON.stringify(preListing[k] || null) !== JSON.stringify(mergedPreview[k] || null)
    );

    let aiBundle = null;
    const prevWorkerAi = Number(preListing.workerAiUpdateCount || 0);
    if (aiFieldsChanged && prevWorkerAi < MAX_WORKER_AI_REGENS_PER_PAGE) {
      aiBundle = await aiBundles.generateListingContentBundle({
        listingData: mergedPreview,
        nicheDisplay: preDir.nicheDisplay || 'Business',
        locationDisplay: preDir.locationDisplay || 'Kenya'
      });
    }

    await db.runTransaction(async (t) => {
      const snap = await t.get(dirRef);
      if (!snap.exists) throw new Error('Directory missing.');
      const d = snap.data();
      const arr = [...(d.listings || [])];
      const idx = arr.findIndex(l => l.id === targetId || l.slug === targetId);
      if (idx === -1) throw new Error('Listing missing.');
      const current = arr[idx];
      if (current.ownerUid || current.verified === true) {
        throw new functions.https.HttpsError('permission-denied', 'This page was just claimed — you can no longer edit it.');
      }

      const updated = {
        ...current,
        ...(clean.name ? { name: clean.name } : {}),
        ...(clean.phone ? { phone: clean.phone, phoneDisplay: clean.phoneDisplay } : {}),
        ...(clean.whatsapp ? { whatsapp: clean.whatsapp } : {}),
        ...(updates.email !== undefined ? { email: clean.email } : {}),
        ...(updates.website !== undefined ? { website: clean.website } : {}),
        ...(clean.summary ? { summary: clean.summary } : {}),
        ...(clean.directions ? { directions: clean.directions } : {}),
        ...(clean.hours ? { hours: clean.hours } : {}),
        ...(clean.coordinates ? { coordinates: clean.coordinates, coordinatesSource: 'exact_pin' } : {}),
        ...(updates.socialLinks !== undefined ? { socialLinks: clean.socialLinks } : {}),
        ...(updates.nicheSpecific !== undefined ? { nicheSpecific: clean.nicheSpecific } : {}),
        ...(clean.thumbnail ? { thumbnail: clean.thumbnail, thumbnailStatus: 'ready', thumbnailSource: 'uploaded' } : {}),
        ...(updates.thumbnailAlt !== undefined ? { thumbnailAlt: clean.thumbnailAlt } : {}),
        lastEditedAt: nowIso
      };

      if (aiBundle) {
        updated.summary = aiBundle.summary;
        updated.faqs = aiBundle.faqs;
        updated.blog = aiBundle.blog;
        updated.workerAiUpdateCount = Number(current.workerAiUpdateCount || 0) + 1;
      }

      arr[idx] = updated;
      t.update(dirRef, { listings: arr, lastEditedAt: nowIso });
    });

    if (typeof markBuildDirty === 'function') {
      await markBuildDirty(`Worker updated listing ${directoryId}/${targetId}`);
    }

    return { success: true, aiRegenerated: Boolean(aiBundle) };
  });

  // =========================================================================
  // 6. WORKER: GET STRIPPED PIPELINE PROJECTION
  // =========================================================================
  const workerGetMyPipeline = functions.https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);

    const [dirsSnap, bizSnap, buildStatusSnap] = await Promise.all([
      db.collection('directories').where('workerUids', 'array-contains', uid).get(),
      db.collection('businesses').where('createdByWorkerUid', '==', uid).get(),
      db.collection('system').doc('build_status').get()
    ]);

    const lastDeployedMs = buildStatusSnap.exists && buildStatusSnap.data()?.lastDeployedAt
      ? new Date(buildStatusSnap.data().lastDeployedAt).getTime()
      : 0;

    const now = new Date();
    const items = [];

    const deriveStanding = (obj) => {
      if (!obj || obj.verified !== true || !obj.ownerUid) return 'unclaimed';
      if (isListingLocked(obj, now)) return 'renewal_due';
      if (obj.actionsLocked === false && obj.actionsUnlockedUntil) return 'paid';
      return 'trial';
    };

    const isLiveBuilt = (obj) => {
      if (!lastDeployedMs) return false;
      const editedMs = new Date(obj.lastEditedAt || obj.createdAt || 0).getTime();
      return Number.isFinite(editedMs) && editedMs <= lastDeployedMs;
    };

    dirsSnap.forEach(doc => {
      const d = doc.data();
      const dirSlug = d.directory || doc.id;
      for (const l of (Array.isArray(d.listings) ? d.listings : [])) {
        if (!l || l.createdByWorkerUid !== uid) continue;
        const standingStatus = deriveStanding(l);
        const liveOnSite = isLiveBuilt(l);
        items.push({
          targetType: 'listing',
          directoryId: doc.id,
          targetId: l.id || l.slug,
          slug: l.slug || '',
          name: l.name || '',
          nicheSlug: d.nicheSlug || '',
          nicheDisplay: d.nicheDisplay || '',
          locationDisplay: d.locationDisplay || '',
          phoneDisplay: l.phoneDisplay || '',
          whatsapp: l.whatsapp || '',
          thumbnail: l.thumbnail || '',
          url: `https://kedirectory.co.ke/${dirSlug}/${l.slug}/`,
          claimUrl: `https://owners.kedirectory.co.ke/claim.html?dir=${encodeURIComponent(doc.id)}&id=${encodeURIComponent(l.id || l.slug)}`,
          claimed: l.verified === true && Boolean(l.ownerUid),
          paid: standingStatus === 'paid',
          standingStatus,
          liveOnSite,
          canEdit: !l.ownerUid && l.verified !== true,
          createdAt: l.createdAt || d.createdAt || '',
          lastEditedAt: l.lastEditedAt || ''
        });
      }
    });

    bizSnap.forEach(doc => {
      const b = doc.data();
      const standingStatus = deriveStanding(b);
      const liveOnSite = isLiveBuilt(b);
      const relUrl = (b.routeType === 'niche_location' && b.routeDirectory)
        ? `/${b.routeDirectory}/${b.slug || doc.id}/`
        : `/business/${b.slug || doc.id}/`;
      items.push({
        targetType: 'business',
        directoryId: '__business__',
        targetId: doc.id,
        slug: b.slug || doc.id,
        name: b.name || '',
        nicheSlug: b.nicheSlug || '',
        nicheDisplay: b.nicheDisplay || b.category || '',
        locationDisplay: b.locationDisplay || b.location || '',
        phoneDisplay: b.phoneDisplay || '',
        whatsapp: b.whatsapp || '',
        thumbnail: b.thumbnail || '',
        url: `https://kedirectory.co.ke${relUrl}`,
        claimUrl: `https://owners.kedirectory.co.ke/claim.html?dir=__business__&id=${encodeURIComponent(doc.id)}`,
        claimed: b.verified === true && Boolean(b.ownerUid),
        paid: standingStatus === 'paid',
        standingStatus,
        liveOnSite,
        canEdit: !b.ownerUid && b.verified !== true,
        createdAt: b.createdAt || '',
        lastEditedAt: b.lastEditedAt || ''
      });
    });

    items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const counters = {
      created: items.length,
      unclaimed: items.filter(i => !i.claimed).length,
      claimed: items.filter(i => i.claimed).length,
      live: items.filter(i => i.liveOnSite).length,
      paid: items.filter(i => i.paid).length,
      renewalDue: items.filter(i => i.standingStatus === 'renewal_due').length
    };

    return {
      success: true,
      counters,
      items,
      lastDeployedAt: buildStatusSnap.exists ? (buildStatusSnap.data()?.lastDeployedAt || null) : null
    };
  });

  // =========================================================================
  // 7. WORKER: DEBOUNCED "PUBLISH NOW"
  // =========================================================================
  const workerTriggerPublish = functions.https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const githubToken = (process.env.GITHUB_TOKEN || (functions.config().github && functions.config().github.token) || '').trim();
    if (!githubToken) throw new functions.https.HttpsError('internal', 'GitHub dispatch token not configured.');

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const buildRef = db.collection('system').doc('build_status');
    const workerLimitRef = db.collection('workerRateLimits').doc(`pub_${uid}`);

    const gate = await db.runTransaction(async (t) => {
      const [bSnap, wSnap] = await Promise.all([t.get(buildRef), t.get(workerLimitRef)]);
      const lastGlobalMs = bSnap.exists && bSnap.data().lastManualDispatchAtMs ? Number(bSnap.data().lastManualDispatchAtMs) : 0;
      const lastWorkerMs = wSnap.exists && wSnap.data().lastDispatchAtMs ? Number(wSnap.data().lastDispatchAtMs) : 0;

      if ((nowMs - lastWorkerMs) < WORKER_PUBLISH_COOLDOWN_MS) {
        const mins = Math.ceil((WORKER_PUBLISH_COOLDOWN_MS - (nowMs - lastWorkerMs)) / 60000);
        return { ok: false, reason: `You triggered a build recently. Please wait ${mins} min(s) before publishing again.` };
      }
      if ((nowMs - lastGlobalMs) < WORKER_PUBLISH_COOLDOWN_MS) {
        const mins = Math.ceil((WORKER_PUBLISH_COOLDOWN_MS - (nowMs - lastGlobalMs)) / 60000);
        return { ok: false, reason: `A site build is already queued/running. Your pages will go live in ~${mins} min(s).` };
      }

      t.set(buildRef, { lastManualDispatchAtMs: nowMs, lastManualDispatchAt: nowIso, lastDispatchBy: uid }, { merge: true });
      t.set(workerLimitRef, { lastDispatchAtMs: nowMs, updatedAt: nowIso });
      return { ok: true };
    });

    if (!gate.ok) return { success: true, queuedAlready: true, message: gate.reason };

    const resp = await fetch('https://api.github.com/repos/stevemacharia356-lgtm/directory-engine/dispatches', {
      method: 'POST',
      headers: {
        'Authorization': `token ${githubToken}`,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ event_type: 'manual-deploy' })
    });

    if (!resp.ok) throw new functions.https.HttpsError('internal', `GitHub API responded with ${resp.status}`);

    return {
      success: true,
      queuedAlready: false,
      message: 'Build triggered! New pages go live on kedirectory.co.ke within ~3–5 minutes.'
    };
  });

  // =========================================================================
  // 8. WORKER NOTES & NOTIFICATIONS
  // =========================================================================
  const workerAddNote = functions.https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const targetType = String(data?.targetType || '').trim();
    const directoryId = String(data?.directoryId || '').trim();
    const targetId = String(data?.targetId || '').trim();
    const note = String(data?.note || '').trim().slice(0, 1000);

    if (!['directory', 'listing', 'business'].includes(targetType) || !targetId || !note) {
      throw new functions.https.HttpsError('invalid-argument', 'targetType, targetId, and note are required.');
    }

    const nowIso = new Date().toISOString();
    const created = await db.collection('workerNotes').add({
      workerUid: uid,
      targetType,
      directoryId: directoryId || (targetType === 'business' ? '__business__' : targetId),
      targetId,
      note,
      createdAt: nowIso,
      updatedAt: nowIso
    });

    return { success: true, noteId: created.id, createdAt: nowIso };
  });

  const workerListNotes = functions.https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const targetId = data?.targetId ? String(data.targetId).trim() : '';

    let q = db.collection('workerNotes').where('workerUid', '==', uid);
    if (targetId) q = q.where('targetId', '==', targetId);

    const snap = await q.orderBy('createdAt', 'desc').limit(100).get();
    const notes = [];
    snap.forEach(doc => notes.push({ id: doc.id, ...doc.data() }));
    return { success: true, notes };
  });

  const workerListNotifications = functions.https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const snap = await db.collection('workerNotifications')
      .where('workerUid', '==', uid)
      .orderBy('createdAt', 'desc')
      .limit(40)
      .get();

    const notifications = [];
    let unreadCount = 0;
    snap.forEach(doc => {
      const d = doc.data();
      if (d.read !== true) unreadCount += 1;
      notifications.push({ id: doc.id, ...d });
    });
    return { success: true, notifications, unreadCount };
  });

  const workerMarkNotificationRead = functions.https.onCall(async (data, context) => {
    const { uid } = await requireActiveWorker(context);
    const { notificationId, markAll = false } = data || {};
    const nowIso = new Date().toISOString();

    if (markAll) {
      const snap = await db.collection('workerNotifications')
        .where('workerUid', '==', uid)
        .where('read', '==', false)
        .limit(100)
        .get();
      if (!snap.empty) {
        const batch = db.batch();
        snap.forEach(doc => batch.update(doc.ref, { read: true, readAt: nowIso }));
        await batch.commit();
      }
      return { success: true, updated: snap.size };
    }

    if (!notificationId) throw new functions.https.HttpsError('invalid-argument', 'notificationId is required.');
    const ref = db.collection('workerNotifications').doc(String(notificationId));
    const snap = await ref.get();
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Notification not found.');
    if (snap.data().workerUid !== uid) throw new functions.https.HttpsError('permission-denied', 'Access denied.');
    await ref.update({ read: true, readAt: nowIso });
    return { success: true };
  });

  // =========================================================================
  // 9. ADMIN: WORKER ACCOUNT PROVISIONING & INSTANT REVOCATION
  // =========================================================================
  const adminCreateWorker = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const email = String(data?.email || '').trim().toLowerCase();
    const name = String(data?.name || '').trim().slice(0, 100);
    const phone = String(data?.phone || '').trim().slice(0, 40);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new functions.https.HttpsError('invalid-argument', 'Valid email is required.');
    if (email === ADMIN_EMAIL.toLowerCase()) throw new functions.https.HttpsError('invalid-argument', 'Cannot provision Master Admin email as a worker.');
    if (name.length < 2) throw new functions.https.HttpsError('invalid-argument', 'Worker name is required.');

    let userRecord, tempPassword = null, existingUser = false;
    try {
      userRecord = await admin.auth().getUserByEmail(email);
      existingUser = true;
      if (userRecord.uid === ADMIN_UID) throw new functions.https.HttpsError('invalid-argument', 'Cannot provision Master Admin as a worker.');
      if (data?.resetTempPassword) {
        tempPassword = generateTempPassword();
        await admin.auth().updateUser(userRecord.uid, { password: tempPassword, displayName: name });
      }
    } catch (err) {
      if (err.code === 'auth/user-not-found') {
        tempPassword = generateTempPassword();
        userRecord = await admin.auth().createUser({ email, password: tempPassword, displayName: name });
      } else {
        throw err;
      }
    }

    const currentClaims = userRecord.customClaims || {};
    await admin.auth().setCustomUserClaims(userRecord.uid, { ...currentClaims, worker: true });

    const nowIso = new Date().toISOString();
    const workerDoc = { uid: userRecord.uid, email, name, phone, active: true, createdAt: nowIso, createdBy: context.auth.uid, lastSeenAt: null };
    await db.collection('workers').doc(userRecord.uid).set(workerDoc, { merge: true });

    return {
      success: true,
      worker: workerDoc,
      existingUser,
      tempPassword,
      loginUrl: 'https://employee.kedirectory.co.ke'
    };
  });

  const adminListWorkers = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const [workersSnap, dirsSnap, bizSnap, nichesSnap] = await Promise.all([
      db.collection('workers').orderBy('createdAt', 'desc').get(),
      db.collection('directories').get(),
      db.collection('businesses').get(),
      db.collection('nicheFields').get()
    ]);

    const statsByUid = new Map();
    const bump = (uid, key) => {
      if (!uid) return;
      if (!statsByUid.has(uid)) statsByUid.set(uid, { pages: 0, claimed: 0 });
      statsByUid.get(uid)[key] += 1;
    };

    dirsSnap.forEach(doc => {
      const d = doc.data();
      for (const l of (d.listings || [])) {
        if (l && l.createdByWorkerUid) {
          bump(l.createdByWorkerUid, 'pages');
          if (l.verified === true && l.ownerUid) bump(l.createdByWorkerUid, 'claimed');
        }
      }
    });

    bizSnap.forEach(doc => {
      const b = doc.data();
      if (b && b.createdByWorkerUid) {
        bump(b.createdByWorkerUid, 'pages');
        if (b.verified === true && b.ownerUid) bump(b.createdByWorkerUid, 'claimed');
      }
    });

    const workers = [];
    workersSnap.forEach(doc => {
      const w = doc.data();
      const st = statsByUid.get(doc.id) || { pages: 0, claimed: 0 };
      workers.push({ id: doc.id, ...w, pagesCreated: st.pages, pagesClaimed: st.claimed });
    });

    const workerNiches = [];
    nichesSnap.forEach(doc => {
      const n = doc.data();
      if (n.createdByWorkerUid || n.workerSource === 'worker_app') {
        workerNiches.push({
          nicheSlug: n.nicheSlug || doc.id,
          nicheName: n.nicheName || doc.id,
          createdByWorkerUid: n.createdByWorkerUid || '',
          createdAt: n.createdAt || '',
          warnings: Array.isArray(n.validatorWarnings) ? n.validatorWarnings : []
        });
      }
    });
    workerNiches.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    return { success: true, workers, workerNiches };
  });

  const adminSetWorkerActive = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const uid = String(data?.uid || '').trim();
    const active = data?.active;
    if (!uid || typeof active !== 'boolean') throw new functions.https.HttpsError('invalid-argument', 'uid and boolean active are required.');
    if (uid === ADMIN_UID) throw new functions.https.HttpsError('invalid-argument', 'Cannot modify Master Admin.');

    const wRef = db.collection('workers').doc(uid);
    const wSnap = await wRef.get();
    if (!wSnap.exists) throw new functions.https.HttpsError('not-found', 'Worker not found.');

    const userRecord = await admin.auth().getUser(uid);
    const claims = { ...(userRecord.customClaims || {}) };
    if (active) claims.worker = true; else delete claims.worker;

    await admin.auth().setCustomUserClaims(uid, claims);
    if (!active) await admin.auth().revokeRefreshTokens(uid);
    await wRef.update({ active, updatedAt: new Date().toISOString() });

    return { success: true, uid, active };
  });

  return {
    requireActiveWorker,
    exports: {
      workerResolveNiche,
      workerUploadPhoto,
      workerCreateBusinessPage,
      workerCreateDirectory,
      workerUpdatePage,
      workerGetMyPipeline,
      workerTriggerPublish,
      workerAddNote,
      workerListNotes,
      workerListNotifications,
      workerMarkNotificationRead,
      adminCreateWorker,
      adminListWorkers,
      adminSetWorkerActive
    }
  };
};