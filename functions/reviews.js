'use strict';

const crypto = require('crypto');

const COL_REVIEWS = 'reviews';
const COL_RATE = 'bookingRateLimits';
const IP_COOLDOWN_MS = 60 * 1000;
const IP_WINDOW_MS = 24 * 60 * 60 * 1000;
const IP_MAX_PER_DAY = 5;
const WALKIN_DUP_MS = 30 * 24 * 60 * 60 * 1000;

function cleanText(raw, maxLen = 200) {
  return String(raw || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanComment(raw, maxLen = 600) {
  return String(raw || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function normalizeKenyaPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('254') && digits.length >= 12) return digits.slice(0, 12);
  if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) return `254${digits}`;
  return '';
}

function isValidKenyaMobile(norm) {
  return /^254(7|1)\d{8}$/.test(norm);
}

function maskDisplayPhone(raw) {
  const d = normalizeKenyaPhone(raw);
  if (!d) return '';
  return `0${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`;
}

function sha256(val) {
  return crypto.createHash('sha256').update(String(val || '')).digest('hex');
}

function extractClientIp(context) {
  const req = context && context.rawRequest;
  if (!req) return 'unknown';
  const fwd = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.ip || req.connection?.remoteAddress || 'unknown').slice(0, 80);
}

function buildParentKey(targetType, directoryId, listingId, businessId) {
  if (targetType === 'business' || directoryId === '__business__') {
    const bid = cleanText(businessId || listingId || '', 160);
    return bid ? `biz__${bid}` : '';
  }
  const dir = cleanText(directoryId || '', 120);
  const lid = cleanText(listingId || '', 120);
  return dir && lid ? `dir__${dir}__${lid}` : '';
}

function toPublicReview(id, d) {
  return {
    id,
    reviewerName: d.reviewerName || 'Customer',
    rating: Math.max(1, Math.min(5, Math.round(Number(d.rating) || 5))),
    comment: d.comment || '',
    verifiedBuyer: Boolean(d.verifiedBuyer),
    reviewType: d.verifiedBuyer ? 'verified_order' : 'walk_in',
    createdAt: d.createdAt || '',
    approvedAt: d.approvedAt || d.createdAt || ''
  };
}

function toAdminReview(id, d) {
  return {
    id,
    parentKey: d.parentKey || '',
    targetType: d.targetType || 'listing',
    directoryId: d.directoryId || '',
    listingId: d.listingId || '',
    businessId: d.businessId || '',
    businessName: d.businessName || '',
    pageUrl: d.pageUrl || '',
    nicheDisplay: d.nicheDisplay || '',
    locationDisplay: d.locationDisplay || '',
    reviewerName: d.reviewerName || '',
    reviewerPhoneDisplay: d.reviewerPhoneDisplay || '',
    reviewerWhatsapp: d.reviewerPhone || '',
    rating: Math.max(1, Math.min(5, Math.round(Number(d.rating) || 5))),
    comment: d.comment || '',
    reviewType: d.reviewType || 'walk_in',
    verifiedBuyer: Boolean(d.verifiedBuyer),
    bookingRef: d.bookingRef || '',
    status: d.status || 'pending',
    adminNote: d.adminNote || '',
    createdAt: d.createdAt || '',
    moderatedAt: d.moderatedAt || '',
    moderatedBy: d.moderatedBy || ''
  };
}

module.exports = function createReviewsModule({ functions, admin, isAdmin, markBuildDirty }) {
  const db = admin.firestore();

  async function resolveTargetEntity(payload) {
    const rawDir = cleanText(payload.directoryId || '', 120);
    const isBiz = payload.targetType === 'business' || rawDir === '__business__';
    if (isBiz) {
      const bizId = cleanText(payload.businessId || payload.listingId || '', 160);
      if (!bizId) throw new functions.https.HttpsError('invalid-argument', 'Missing business ID.');
      const snap = await db.collection('businesses').doc(bizId).get();
      if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Business not found.');
      const b = snap.data() || {};
      if (b.status && b.status !== 'published') {
        throw new functions.https.HttpsError('failed-precondition', 'This business is not published yet.');
      }
      const routeDir = b.routeDirectory || '';
      const slug = b.slug || bizId;
      const pageUrl = (b.routeType === 'niche_location' && routeDir)
        ? `https://kedirectory.co.ke/${routeDir}/${slug}/`
        : `https://kedirectory.co.ke/business/${slug}/`;
      return {
        parentKey: `biz__${bizId}`,
        targetType: 'business',
        directoryId: '__business__',
        listingId: '',
        businessId: bizId,
        businessName: cleanText(b.name || 'Business', 120),
        pageUrl,
        nicheDisplay: cleanText(b.nicheDisplay || b.category || '', 80),
        locationDisplay: cleanText(b.locationDisplay || b.location || '', 80)
      };
    }

    const dirId = rawDir;
    const lid = cleanText(payload.listingId || '', 120);
    if (!dirId || !lid) throw new functions.https.HttpsError('invalid-argument', 'Missing listing reference.');
    const dirSnap = await db.collection('directories').doc(dirId).get();
    if (!dirSnap.exists) throw new functions.https.HttpsError('not-found', 'Directory not found.');
    const dir = dirSnap.data() || {};
    const listings = Array.isArray(dir.listings) ? dir.listings : [];
    const found = listings.find((l) => l && (l.id === lid || l.slug === lid));
    if (!found) throw new functions.https.HttpsError('not-found', 'Business listing not found.');
    const actualId = found.id || lid;
    const dirSlug = dir.directory || dirId;
    const lSlug = found.slug || actualId;
    return {
      parentKey: `dir__${dirId}__${actualId}`,
      targetType: 'listing',
      directoryId: dirId,
      listingId: actualId,
      businessId: '',
      businessName: cleanText(found.name || 'Business', 120),
      pageUrl: `https://kedirectory.co.ke/${dirSlug}/${lSlug}/`,
      nicheDisplay: cleanText(dir.nicheDisplay || dir.nicheSlug || '', 80),
      locationDisplay: cleanText(dir.locationDisplay || dir.location || '', 80)
    };
  }

  async function recomputeReviewSummary(meta) {
    const snap = await db.collection(COL_REVIEWS)
      .where('parentKey', '==', meta.parentKey)
      .where('status', '==', 'approved')
      .orderBy('createdAt', 'desc')
      .limit(500)
      .get();

    let count = 0;
    let verifiedCount = 0;
    let sum = 0;
    let lastReviewAt = '';
    snap.forEach((doc) => {
      const d = doc.data() || {};
      const r = Math.max(1, Math.min(5, Math.round(Number(d.rating) || 0)));
      if (!r) return;
      count += 1;
      sum += r;
      if (d.verifiedBuyer) verifiedCount += 1;
      if (!lastReviewAt && d.createdAt) lastReviewAt = String(d.createdAt);
    });

    const summary = {
      count,
      avgRating: count > 0 ? Math.round((sum / count) * 10) / 10 : 0,
      verifiedCount,
      lastReviewAt,
      updatedAt: new Date().toISOString()
    };

    if (meta.targetType === 'business' && meta.businessId) {
      await db.collection('businesses').doc(meta.businessId).set({ reviewSummary: summary }, { merge: true });
    } else if (meta.directoryId && meta.directoryId !== '__business__' && meta.listingId) {
      const dirRef = db.collection('directories').doc(meta.directoryId);
      await db.runTransaction(async (tx) => {
        const dirSnap = await tx.get(dirRef);
        if (!dirSnap.exists) return;
        const listings = Array.isArray(dirSnap.data()?.listings) ? dirSnap.data().listings.slice() : [];
        const idx = listings.findIndex((l) => l && (l.id === meta.listingId || l.slug === meta.listingId));
        if (idx === -1) return;
        listings[idx] = { ...listings[idx], reviewSummary: summary };
        tx.update(dirRef, { listings });
      });
    }

    return summary;
  }

  async function notifyAdminPendingReview(reviewDocId, meta, rating, reviewerName, phoneDisplay) {
    try {
      await db.collection('adminNotifications').add({
        type: 'new_review',
        title: `New Walk-In Review (${rating}★) — ${meta.businessName}`,
        message: `${reviewerName} submitted a ${rating}-star review for ${meta.businessName}. Check phone & approve/reject in Reviews.`,
        targetType: meta.targetType,
        directoryId: meta.directoryId,
        targetId: meta.businessId || meta.listingId,
        targetName: meta.businessName,
        ownerPhone: phoneDisplay || '',
        url: meta.pageUrl || '',
        actionTab: 'reviews',
        meta: { reviewId: reviewDocId, rating },
        smsSent: false,
        smsStatus: 'skipped_in_app_only',
        read: false,
        createdAt: new Date().toISOString()
      });
    } catch (err) {
      console.warn('[reviews] admin notification warning:', err.message);
    }
  }

  const submitReview = functions.https.onCall(async (data, context) => {
    const src = data && typeof data === 'object' ? data : {};
    if (String(src.website || src.honeypot || '').trim() !== '') {
      throw new functions.https.HttpsError('invalid-argument', 'Submission rejected.');
    }

    const rating = Math.round(Number(src.rating));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new functions.https.HttpsError('invalid-argument', 'Please choose a rating between 1 and 5 stars.');
    }

    const reviewerName = cleanText(src.reviewerName || '', 60);
    if (reviewerName.length < 2) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter your name.');
    }

    const normPhone = normalizeKenyaPhone(src.reviewerPhone || '');
    if (!isValidKenyaMobile(normPhone)) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter a valid Kenyan mobile number (07XX or 01XX).');
    }

    const comment = cleanComment(src.comment || '', 600);
    if (comment.length < 10) {
      throw new functions.https.HttpsError('invalid-argument', 'Please write at least a short sentence (10+ characters) about your experience.');
    }

    const reviewType = src.reviewType === 'verified_order' ? 'verified_order' : 'walk_in';
    const bookingRefInput = cleanText(src.bookingRef || '', 40).toUpperCase();
    const meta = await resolveTargetEntity(src);
    const ipHash = sha256(extractClientIp(context)).slice(0, 24);
    const phoneHash = sha256(`ke_rev_${normPhone}`).slice(0, 24);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // IP anti-spam check (60s cooldown + 5/day cap)
    const ipRef = db.collection(COL_RATE).doc(`rev_ip_${ipHash}`);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ipRef);
      const prev = snap.exists ? (snap.data() || {}) : {};
      const lastAt = Number(prev.lastAtMs || 0);
      if (nowMs - lastAt < IP_COOLDOWN_MS) {
        throw new functions.https.HttpsError('resource-exhausted', 'Please wait a minute before posting another review.');
      }
      let winStart = Number(prev.windowStartMs || 0);
      let count = Number(prev.count || 0);
      if (nowMs - winStart > IP_WINDOW_MS) { winStart = nowMs; count = 0; }
      if (count >= IP_MAX_PER_DAY) {
        throw new functions.https.HttpsError('resource-exhausted', 'Daily review limit reached. Please try again tomorrow.');
      }
      tx.set(ipRef, { lastAtMs: nowMs, windowStartMs: winStart, count: count + 1, updatedAt: nowIso });
    });

    if (reviewType === 'verified_order') {
      if (!bookingRefInput || !/^BK-[A-Z0-9-]{4,24}$/.test(bookingRefInput)) {
        throw new functions.https.HttpsError('invalid-argument', 'Please enter a valid Order / Booking Ref (e.g. BK-2026-0012).');
      }
      const bkSnap = await db.collection('bookings').where('bookingRef', '==', bookingRefInput).limit(5).get();
      if (bkSnap.empty) {
        throw new functions.https.HttpsError('not-found', 'We could not find that Order / Booking Ref. Double-check your SMS or switch to Walk-In Review.');
      }

      let matchedBooking = null;
      bkSnap.forEach((doc) => {
        if (matchedBooking) return;
        const b = doc.data() || {};
        const bkPhone = normalizeKenyaPhone(b.customerPhone || b.customerPhoneDisplay || '');
        const sameTarget = meta.targetType === 'business'
          ? (b.targetType === 'business' && b.businessId === meta.businessId)
          : (b.directoryId === meta.directoryId && b.listingId === meta.listingId);
        if (sameTarget && bkPhone && bkPhone.slice(-9) === normPhone.slice(-9)) {
          matchedBooking = { id: doc.id, ...b };
        }
      });

      if (!matchedBooking) {
        throw new functions.https.HttpsError('permission-denied', 'That Order Ref does not match this business and phone number.');
      }

      const bkStatus = String(matchedBooking.status || '').toLowerCase();
      if (bkStatus === 'cancelled' || bkStatus === 'declined' || bkStatus === 'expired') {
        throw new functions.https.HttpsError('failed-precondition', 'Only active or completed orders/bookings can leave a Verified Buyer review.');
      }

      const revDocId = `rv_bk_${sha256(matchedBooking.id).slice(0, 20)}`;
      const revRef = db.collection(COL_REVIEWS).doc(revDocId);
      const revData = {
        ...meta,
        reviewerName,
        reviewerPhone: normPhone,
        reviewerPhoneDisplay: maskDisplayPhone(normPhone),
        reviewerPhoneHash: phoneHash,
        rating,
        comment,
        reviewType: 'verified_order',
        verifiedBuyer: true,
        bookingId: matchedBooking.id,
        bookingRef: bookingRefInput,
        status: 'approved',
        adminNote: '',
        ipHash,
        createdAt: nowIso,
        approvedAt: nowIso,
        moderatedAt: nowIso,
        moderatedBy: 'auto_verified_booking'
      };

      await db.runTransaction(async (tx) => {
        const ex = await tx.get(revRef);
        if (ex.exists) {
          throw new functions.https.HttpsError('already-exists', 'A review has already been submitted for this order/booking. Thank you!');
        }
        tx.set(revRef, revData);
      });

      const summary = await recomputeReviewSummary(meta);
      if (typeof markBuildDirty === 'function') await markBuildDirty('review_verified_approved');

      return {
        success: true,
        status: 'approved',
        verifiedBuyer: true,
        reviewId: revDocId,
        review: toPublicReview(revDocId, revData),
        summary,
        message: 'Thank you! Your Verified Buyer review is now live.'
      };
    }

    // Walk-in review path: 30-day duplicate guard + pending Admin moderation queue
    const dupHash = sha256(`${meta.parentKey}__${phoneHash}`).slice(0, 24);
    const dupRef = db.collection(COL_RATE).doc(`rev_dup_${dupHash}`);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(dupRef);
      const prevAt = snap.exists ? Number(snap.data()?.lastAtMs || 0) : 0;
      if (nowMs - prevAt < WALKIN_DUP_MS) {
        throw new functions.https.HttpsError('already-exists', 'You already submitted a review for this business recently. Thank you!');
      }
      tx.set(dupRef, { lastAtMs: nowMs, updatedAt: nowIso });
    });

    const revData = {
      ...meta,
      reviewerName,
      reviewerPhone: normPhone,
      reviewerPhoneDisplay: maskDisplayPhone(normPhone),
      reviewerPhoneHash: phoneHash,
      rating,
      comment,
      reviewType: 'walk_in',
      verifiedBuyer: false,
      bookingId: '',
      bookingRef: '',
      status: 'pending',
      adminNote: '',
      ipHash,
      createdAt: nowIso,
      approvedAt: '',
      moderatedAt: '',
      moderatedBy: ''
    };

    const created = await db.collection(COL_REVIEWS).add(revData);
    await notifyAdminPendingReview(created.id, meta, rating, reviewerName, revData.reviewerPhoneDisplay);

    return {
      success: true,
      status: 'pending',
      verifiedBuyer: false,
      reviewId: created.id,
      message: 'Asante! Your walk-in review has been received and will appear once verified by Kedirectory Admin.'
    };
  });

  const getEntityReviews = functions.https.onCall(async (data) => {
    const src = data && typeof data === 'object' ? data : {};
    const parentKey = buildParentKey(src.targetType, src.directoryId, src.listingId, src.businessId);
    if (!parentKey) {
      throw new functions.https.HttpsError('invalid-argument', 'Missing target business reference.');
    }
    const maxItems = Math.max(1, Math.min(50, Math.round(Number(src.limit) || 25)));
    const snap = await db.collection(COL_REVIEWS)
      .where('parentKey', '==', parentKey)
      .where('status', '==', 'approved')
      .orderBy('createdAt', 'desc')
      .limit(maxItems)
      .get();

    const reviews = [];
    let sum = 0;
    let verifiedCount = 0;
    snap.forEach((doc) => {
      const pub = toPublicReview(doc.id, doc.data() || {});
      reviews.push(pub);
      sum += pub.rating;
      if (pub.verifiedBuyer) verifiedCount += 1;
    });

    return {
      success: true,
      reviews,
      summary: {
        count: reviews.length,
        avgRating: reviews.length > 0 ? Math.round((sum / reviews.length) * 10) / 10 : 0,
        verifiedCount
      }
    };
  });

  const adminListReviews = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const status = cleanText(data?.status || 'pending', 20).toLowerCase();
    const limit = Math.max(10, Math.min(200, Math.round(Number(data?.limit) || 100)));

    let q = db.collection(COL_REVIEWS);
    if (status === 'pending' || status === 'approved' || status === 'rejected') {
      q = q.where('status', '==', status);
    }
    const snap = await q.orderBy('createdAt', 'desc').limit(limit).get();
    const reviews = [];
    snap.forEach((doc) => reviews.push(toAdminReview(doc.id, doc.data() || {})));

    let counts = { pending: 0, approved: 0, rejected: 0, total: 0 };
    try {
      const [pSnap, aSnap, rSnap] = await Promise.all([
        db.collection(COL_REVIEWS).where('status', '==', 'pending').count().get(),
        db.collection(COL_REVIEWS).where('status', '==', 'approved').count().get(),
        db.collection(COL_REVIEWS).where('status', '==', 'rejected').count().get()
      ]);
      counts = {
        pending: pSnap.data().count || 0,
        approved: aSnap.data().count || 0,
        rejected: rSnap.data().count || 0
      };
      counts.total = counts.pending + counts.approved + counts.rejected;
    } catch (_) {
      counts = { pending: reviews.filter((x) => x.status === 'pending').length, approved: reviews.filter((x) => x.status === 'approved').length, rejected: reviews.filter((x) => x.status === 'rejected').length, total: reviews.length };
    }

    return { success: true, reviews, counts };
  });

  const adminModerateReview = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const reviewId = cleanText(data?.reviewId || '', 120);
    const action = cleanText(data?.action || '', 20).toLowerCase();
    const adminNote = cleanText(data?.adminNote || '', 240);

    if (!reviewId) throw new functions.https.HttpsError('invalid-argument', 'reviewId is required.');
    if (!['approve', 'reject', 'delete'].includes(action)) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid action.');
    }

    const revRef = db.collection(COL_REVIEWS).doc(reviewId);
    const snap = await revRef.get();
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Review not found.');
    const cur = snap.data() || {};
    const meta = {
      parentKey: cur.parentKey || buildParentKey(cur.targetType, cur.directoryId, cur.listingId, cur.businessId),
      targetType: cur.targetType || 'listing',
      directoryId: cur.directoryId || '',
      listingId: cur.listingId || '',
      businessId: cur.businessId || ''
    };
    const nowIso = new Date().toISOString();

    if (action === 'delete') {
      await revRef.delete();
    } else {
      const nextStatus = action === 'approve' ? 'approved' : 'rejected';
      await revRef.update({
        status: nextStatus,
        adminNote,
        approvedAt: nextStatus === 'approved' ? (cur.approvedAt || nowIso) : '',
        moderatedAt: nowIso,
        moderatedBy: context.auth.uid || 'admin'
      });
    }

    const summary = await recomputeReviewSummary(meta);
    if (typeof markBuildDirty === 'function') await markBuildDirty(`review_${action}`);

    return {
      success: true,
      reviewId,
      action,
      summary
    };
  });

  return {
    exports: {
      submitReview,
      getEntityReviews,
      adminListReviews,
      adminModerateReview
    }
  };
};