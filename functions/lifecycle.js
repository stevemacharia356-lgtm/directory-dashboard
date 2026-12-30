// Admin Notifications (Dashboard + SMS), Owner Notifications, Welcome SMS Gift, Daily Lifecycle SMS, M-Pesa Auto-Matcher, Directory Opportunity Detector & Daily Firestore Backups
const crypto = require('crypto');

const DEFAULT_ADMIN_PHONE = '+254741986556';
const DEFAULT_SMS_PRICE_KES = 1.00;
const WELCOME_SMS_COUNT = 20;
const DEFAULT_ANNUAL_PRICE_KES = 2000;
const STALE_BOOKING_DAYS = 14;
const DEFAULT_BACKUP_BUCKET = process.env.FIRESTORE_BACKUP_BUCKET || 'gs://directory-engine-7a41f-firestore-backup';

const DEFAULT_ADMIN_SMS_EVENTS = [
  'new_claim',
  'new_submission',
  'payment_submitted',
  'wallet_topup_submitted',
  'worker_created_page',
  'worker_created_niche',
  'directory_opportunity',
  'creation_failed',
  'broken_asset_detected',
  'mpesa_auto_approved',
  'hot_lead_milestone'
];

const DEFAULT_ADMIN_ALERT_SETTINGS = {
  smsEnabled: true,
  adminPhone: DEFAULT_ADMIN_PHONE,
  smsEvents: DEFAULT_ADMIN_SMS_EVENTS
};

function toGsm7(str) {
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKenyaPhoneE164(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  let local9 = '';
  if (/^\+254([17]\d{8})$/.test(cleaned)) local9 = cleaned.slice(4);
  else if (/^254([17]\d{8})$/.test(cleaned)) local9 = cleaned.slice(3);
  else if (/^0([17]\d{8})$/.test(cleaned)) local9 = cleaned.slice(1);
  else return null;
  return `+254${local9}`;
}

function roundMoney(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Self-contained SMS sender matching booking-wallet.js provider config (zero edits to booking-wallet.js)
async function sendPlatformSms(functions, toPhoneE164, rawMessage) {
  const e164 = normalizeKenyaPhoneE164(toPhoneE164);
  if (!e164) return { sent: false, status: 'invalid_phone' };

  const smsText = toGsm7(rawMessage).slice(0, 160);
  const cfg = (typeof functions.config === 'function' ? functions.config() : {}) || {};
  const smsCfg = cfg.sms || {};
  const tsCfg = cfg.talksasa || {};
  const tbCfg = cfg.textbee || {};

  const tsToken = (process.env.TALKSASA_API_TOKEN || tsCfg.token || '').trim();
  const tsSender = (process.env.TALKSASA_SENDER_ID || tsCfg.sender_id || 'TALK-SASA').trim();
  const tbKey = (process.env.TEXTBEE_API_KEY || tbCfg.key || '').trim();
  const tbDevice = (process.env.TEXTBEE_DEVICE_ID || tbCfg.device_id || '').trim();

  let provider = (process.env.SMS_PROVIDER || smsCfg.provider || '').toLowerCase().trim();
  if (!provider) {
    if (tsToken) provider = 'talksasa';
    else if (tbKey) provider = 'textbee';
  }

  if (provider === 'talksasa' && tsToken) {
    const cleanPhone = e164.replace(/[^0-9]/g, '');
    const resp = await fetch(`https://bulksms.talksasa.com/api/v3/sms/send?api_token=${encodeURIComponent(tsToken)}`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tsToken}`
      },
      body: JSON.stringify({
        api_token: tsToken,
        recipient: cleanPhone,
        sender_id: tsSender,
        type: 'plain',
        message: smsText
      })
    });
    const txt = await resp.text();
    let json = {};
    try { json = JSON.parse(txt); } catch (e) {}
    if (!resp.ok || json.status === 'error') {
      throw new Error(`TalkSasa error (${resp.status}): ${json.message || txt}`);
    }
    return { sent: true, status: 'sent', messageId: json?.data?.uid || '' };
  }

  if (provider === 'textbee' && tbKey) {
    const payload = { recipients: [e164], message: smsText };
    if (tbDevice) payload.deviceId = tbDevice;
    const resp = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': tbKey },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(`TextBee HTTP ${resp.status}: ${txt}`);
    }
    return { sent: true, status: 'sent' };
  }

  console.log(`[Lifecycle SMS dry-run] To: ${e164} | ${smsText}`);
  return { sent: false, status: 'dry_run_no_key' };
}

function parseKenyaMpesaSmsText(rawText) {
  const input = String(rawText || '').trim();
  if (!input) return [];

  const chunks = input.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const parsed = [];
  const seenCodes = new Set();

  for (const line of chunks) {
    const codeMatch = line.match(/\b([A-Z0-9]{8,14})\s+Confirmed\b/i);
    if (!codeMatch) continue;
    const amtMatch = line.match(/\b(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (!amtMatch) continue;
    const amountKES = roundMoney(amtMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(amountKES) || amountKES <= 0) continue;
    const mpesaCode = codeMatch[1].toUpperCase();
    if (seenCodes.has(mpesaCode)) continue;
    seenCodes.add(mpesaCode);

    const phoneMatch = line.match(/(?:\+?254|0)[17]\d{8}/);
    const senderPhone = phoneMatch ? phoneMatch[0] : '';
    const isReceived = /\breceived\b|\bfrom\b/i.test(line) && !/\bpaid to\b|\bsent to\b|\bbought\b/i.test(line);
    parsed.push({ mpesaCode, amountKES, senderPhone, isReceived, rawLine: line.slice(0, 300) });
  }

  return parsed;
}

module.exports = function createLifecycleModule({
  functions,
  admin,
  isAdmin,
  isListingLocked,
  applyOwnerUpdateAndAI,
  syncBusinessMirrorFields,
  generateDirectoryContentBundle,
  markBuildDirty
}) {
  const db = admin.firestore();

  // =========================================================================
  // 1. NOTIFICATION HELPERS + ONE-TIME 20 FREE WELCOME SMS CREDIT
  // =========================================================================
  async function creditWelcomeSmsIfEligible({ ownerUid, ownerEmail = '', sourceLabel = 'approved business' }) {
    const cleanUid = String(ownerUid || '').trim();
    if (!cleanUid) return { credited: false, reason: 'missing_uid' };

    const nowIso = new Date().toISOString();
    const walletRef = db.collection('wallets').doc(cleanUid);

    return db.runTransaction(async (t) => {
      const wDoc = await t.get(walletRef);
      const wData = wDoc.exists ? (wDoc.data() || {}) : {};
      if (wData.welcomeSmsCredited === true) {
        return { credited: false, alreadyCredited: true, balanceKES: roundMoney(wData.balanceKES) };
      }

      const smsPriceKES = Number(wData.smsPriceKES) > 0 ? Number(wData.smsPriceKES) : DEFAULT_SMS_PRICE_KES;
      const creditAmt = roundMoney(WELCOME_SMS_COUNT * smsPriceKES);
      const updatedBal = roundMoney((Number(wData.balanceKES) || 0) + creditAmt);

      t.set(walletRef, {
        ownerUid: cleanUid,
        ownerEmail: wData.ownerEmail || ownerEmail || '',
        balanceKES: updatedBal,
        smsPriceKES,
        smsSentThisMonth: Number(wData.smsSentThisMonth || 0),
        monthKey: wData.monthKey || nowIso.slice(0, 7),
        lowWalletAlertSent: false,
        welcomeSmsCredited: true,
        welcomeSmsCreditedAt: nowIso,
        welcomeSmsCount: WELCOME_SMS_COUNT,
        updatedAt: nowIso,
        createdAt: wData.createdAt || nowIso
      }, { merge: true });

      const txRef = db.collection('walletTransactions').doc();
      t.set(txRef, {
        ownerUid: cleanUid,
        type: 'credit',
        amountKES: creditAmt,
        balanceAfterKES: updatedBal,
        description: `Welcome gift: ${WELCOME_SMS_COUNT} free order/booking SMS alerts (${sourceLabel})`,
        refId: `WELCOME-SMS-${cleanUid.slice(0, 8)}`,
        createdAt: nowIso
      });

      return { credited: true, creditAmt, smsCount: WELCOME_SMS_COUNT, balanceKES: updatedBal };
    });
  }

  async function createAdminNotification({
    type,
    title,
    message,
    targetType = null,
    directoryId = null,
    targetId = null,
    targetName = '',
    ownerPhone = '',
    url = '',
    actionTab = 'overview',
    meta = null
  }) {
    const nowIso = new Date().toISOString();
    const docData = {
      type: String(type || 'system_event'),
      title: String(title || 'Platform Alert').slice(0, 120),
      message: String(message || '').slice(0, 500),
      targetType,
      directoryId,
      targetId,
      targetName: String(targetName || '').slice(0, 140),
      ownerPhone: String(ownerPhone || '').slice(0, 40),
      url: String(url || '').slice(0, 250),
      actionTab: String(actionTab || 'overview'),
      meta: meta && typeof meta === 'object' ? meta : null,
      smsSent: false,
      smsStatus: 'not_sent',
      read: false,
      createdAt: nowIso,
      readAt: null
    };

    const ref = await db.collection('adminNotifications').add(docData);

    try {
      const cfgSnap = await db.collection('adminConfig').doc('alerts').get();
      const cfg = cfgSnap.exists
        ? { ...DEFAULT_ADMIN_ALERT_SETTINGS, ...cfgSnap.data() }
        : DEFAULT_ADMIN_ALERT_SETTINGS;

      const smsEvents = Array.isArray(cfg.smsEvents) ? cfg.smsEvents : DEFAULT_ADMIN_SMS_EVENTS;
      if (cfg.smsEnabled !== false && smsEvents.includes(docData.type)) {
        const targetPhone = cfg.adminPhone || DEFAULT_ADMIN_PHONE;
        const smsMsg = `KEDIRECT: ${docData.title} - ${docData.message}`.slice(0, 160);
        const smsRes = await sendPlatformSms(functions, targetPhone, smsMsg);
        await ref.update({
          smsSent: Boolean(smsRes.sent),
          smsStatus: smsRes.status || 'unknown'
        }).catch(() => {});
      }
    } catch (smsErr) {
      console.warn('[adminNotifications] SMS failed:', smsErr.message);
      await ref.update({ smsStatus: 'failed' }).catch(() => {});
    }

    return ref.id;
  }

  async function createOwnerNotification({ ownerUid, type, targetType = null, targetId = null, message, errorDetail = null }) {
    if (!ownerUid) return null;
    const nowIso = new Date().toISOString();
    const ref = await db.collection('ownerNotifications').add({
      ownerUid: String(ownerUid),
      type: String(type || 'info'),
      targetType,
      targetId,
      message: String(message || '').slice(0, 400),
      errorDetail: errorDetail ? String(errorDetail).slice(0, 300) : null,
      read: false,
      createdAt: nowIso,
      readAt: null
    });
    return ref.id;
  }

  async function createWorkerNotification({ workerUid, type, targetType = null, directoryId = null, targetId = null, targetName = '', message, errorDetail = null }) {
    if (!workerUid) return null;
    const nowIso = new Date().toISOString();
    const ref = await db.collection('workerNotifications').add({
      workerUid: String(workerUid),
      type: String(type || 'info'),
      targetType,
      directoryId,
      targetId,
      targetName: String(targetName || '').slice(0, 140),
      message: String(message || '').slice(0, 400),
      errorDetail: errorDetail ? String(errorDetail).slice(0, 300) : null,
      read: false,
      createdAt: nowIso,
      readAt: null
    });
    return ref.id;
  }

  // =========================================================================
  // 2. FIRESTORE onCreate TRIGGERS FOR INSTANT ADMIN EVENT ALERTS + SMS
  // =========================================================================
  const onClaimCreatedNotifyAdmin = functions.firestore
    .document('claims/{claimId}')
    .onCreate(async (snap) => {
      const c = snap.data() || {};
      await createAdminNotification({
        type: 'new_claim',
        title: `New Claim: ${c.listingName || 'Listing'}`,
        message: `${c.ownerEmail || 'An owner'} claimed "${c.listingName || c.listingId}" (${c.directoryId}).`,
        targetType: c.directoryId === '__business__' ? 'business' : 'listing',
        directoryId: c.directoryId || null,
        targetId: c.listingId || null,
        targetName: c.listingName || '',
        actionTab: 'claims'
      }).catch(e => console.warn('onClaimCreatedNotifyAdmin error:', e.message));
    });

  const onSubmissionCreatedNotifyAdmin = functions.firestore
    .document('listingSubmissions/{subId}')
    .onCreate(async (snap) => {
      const s = snap.data() || {};
      await createAdminNotification({
        type: 'new_submission',
        title: `New Business: ${s.name || 'Business'}`,
        message: `${s.nicheDisplay || ''} in ${s.location || ''} by ${s.ownerEmail || 'owner'} (${s.phoneDisplay || ''}).`,
        targetType: 'listingSubmission',
        targetId: snap.id,
        targetName: s.name || '',
        ownerPhone: s.phoneDisplay || s.phone || '',
        actionTab: 'claims'
      }).catch(e => console.warn('onSubmissionCreatedNotifyAdmin error:', e.message));
    });

  const onPaymentRequestCreatedNotifyAdmin = functions.firestore
    .document('paymentRequests/{reqId}')
    .onCreate(async (snap) => {
      const p = snap.data() || {};
      await createAdminNotification({
        type: 'payment_submitted',
        title: `Payment KES ${p.amountKES || DEFAULT_ANNUAL_PRICE_KES}: ${p.listingName || 'Business'}`,
        message: `Ref ${p.mpesaReference || 'N/A'} from ${p.ownerEmail || 'owner'}.`,
        targetType: p.targetType || 'listing',
        directoryId: p.directoryId || null,
        targetId: p.businessId || p.listingId || null,
        targetName: p.listingName || '',
        actionTab: 'payments'
      }).catch(e => console.warn('onPaymentRequestCreatedNotifyAdmin error:', e.message));
    });

  const onWalletTopUpCreatedNotifyAdmin = functions.firestore
    .document('walletTopUpRequests/{reqId}')
    .onCreate(async (snap) => {
      const w = snap.data() || {};
      await createAdminNotification({
        type: 'wallet_topup_submitted',
        title: `Wallet Top-Up: KES ${w.amountKES || 0}`,
        message: `Ref ${w.mpesaReference || 'N/A'} from ${w.ownerEmail || w.ownerUid}.`,
        targetType: 'walletTopUp',
        targetId: snap.id,
        actionTab: 'wallet'
      }).catch(e => console.warn('onWalletTopUpCreatedNotifyAdmin error:', e.message));
    });
// =========================================================================
  // 3. ADMIN & OWNER NOTIFICATION CALLABLES
  // =========================================================================
  const adminListNotifications = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const limitCount = Math.min(100, Math.max(10, Number(data?.limit || 50)));
    const snap = await db.collection('adminNotifications').orderBy('createdAt', 'desc').limit(limitCount).get();
    const notifications = [];
    let unreadCount = 0;
    snap.forEach(doc => {
      const d = doc.data();
      if (d.read !== true) unreadCount += 1;
      notifications.push({ id: doc.id, ...d });
    });
    return { success: true, notifications, unreadCount };
  });

  const adminMarkNotificationRead = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const { notificationId, markAll = false } = data || {};
    const nowIso = new Date().toISOString();
    if (markAll) {
      const snap = await db.collection('adminNotifications').where('read', '==', false).limit(200).get();
      if (!snap.empty) {
        const batch = db.batch();
        snap.forEach(doc => batch.update(doc.ref, { read: true, readAt: nowIso }));
        await batch.commit();
      }
      return { success: true, updated: snap.size };
    }
    if (!notificationId) throw new functions.https.HttpsError('invalid-argument', 'notificationId or markAll is required.');
    await db.collection('adminNotifications').doc(String(notificationId)).update({ read: true, readAt: nowIso });
    return { success: true };
  });

  const adminGetAlertSettings = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const snap = await db.collection('adminConfig').doc('alerts').get();
    const d = snap.exists ? { ...DEFAULT_ADMIN_ALERT_SETTINGS, ...snap.data() } : DEFAULT_ADMIN_ALERT_SETTINGS;
    return { success: true, settings: d };
  });

  const adminSaveAlertSettings = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const allowedEvents = new Set(DEFAULT_ADMIN_SMS_EVENTS);
    const rawPhone = String(data?.adminPhone || DEFAULT_ADMIN_PHONE).trim();
    const normalizedPhone = normalizeKenyaPhoneE164(rawPhone) || DEFAULT_ADMIN_PHONE;
    const smsEvents = Array.isArray(data?.smsEvents)
      ? data.smsEvents.filter(e => allowedEvents.has(String(e)))
      : DEFAULT_ADMIN_SMS_EVENTS;
    const settings = { smsEnabled: data?.smsEnabled !== false, adminPhone: normalizedPhone, smsEvents, updatedAt: new Date().toISOString() };
    await db.collection('adminConfig').doc('alerts').set(settings, { merge: true });
    return { success: true, settings };
  });

  const ownerListNotifications = functions.https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');
    const snap = await db.collection('ownerNotifications').where('ownerUid', '==', context.auth.uid).orderBy('createdAt', 'desc').limit(30).get();
    const notifications = [];
    let unreadCount = 0;
    snap.forEach(doc => {
      const d = doc.data();
      if (d.read !== true) unreadCount += 1;
      notifications.push({ id: doc.id, ...d });
    });
    return { success: true, notifications, unreadCount };
  });

  const ownerMarkNotificationRead = functions.https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');
    const { notificationId, markAll = false } = data || {};
    const uid = context.auth.uid;
    const nowIso = new Date().toISOString();
    if (markAll) {
      const snap = await db.collection('ownerNotifications').where('ownerUid', '==', uid).where('read', '==', false).limit(100).get();
      if (!snap.empty) {
        const batch = db.batch();
        snap.forEach(doc => batch.update(doc.ref, { read: true, readAt: nowIso }));
        await batch.commit();
      }
      return { success: true, updated: snap.size };
    }
    if (!notificationId) throw new functions.https.HttpsError('invalid-argument', 'notificationId is required.');
    const ref = db.collection('ownerNotifications').doc(String(notificationId));
    const snap = await ref.get();
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Notification not found.');
    if (snap.data().ownerUid !== uid && !isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Access denied.');
    await ref.update({ read: true, readAt: nowIso });
    return { success: true };
  });

  // =========================================================================
  // 4. DIRECTORY HUB OPPORTUNITY DETECTOR & 1-CLICK PROMOTER
  // =========================================================================
  async function scanDirectoryOpportunities(minCount = 3) {
    const [dirsSnap, bizSnap] = await Promise.all([
      db.collection('directories').get(),
      db.collection('businesses').where('status', '==', 'published').get()
    ]);

    const existingDirs = new Set();
    dirsSnap.forEach(doc => {
      const d = doc.data();
      const nSlug = slugify(d.nicheSlug || d.nicheDisplay || '');
      const lSlug = slugify(d.locationDisplay || d.location || '');
      if (nSlug && lSlug) existingDirs.add(`${nSlug}__${lSlug}`);
      existingDirs.add(slugify(d.directory || doc.id));
    });

    const groups = new Map();
    bizSnap.forEach(doc => {
      const b = doc.data();
      if (b.routeType !== 'niche_location') return;
      const nSlug = slugify(b.nicheSlug || b.category || '');
      const lSlug = slugify(b.locationSlug || b.locationDisplay || b.location || '');
      if (!nSlug || !lSlug) return;
      const groupKey = `${nSlug}__${lSlug}`;
      const routeSlug = `${nSlug}-${lSlug}`;
      if (existingDirs.has(groupKey) || existingDirs.has(routeSlug)) return;
      if (!groups.has(groupKey)) {
        groups.set(groupKey, { key: groupKey, suggestedSlug: routeSlug, nicheSlug: nSlug, nicheDisplay: b.nicheDisplay || b.category || nSlug, locationSlug: lSlug, locationDisplay: b.locationDisplay || b.location || lSlug, county: b.county || '', businesses: [] });
      }
      groups.get(groupKey).businesses.push({ id: doc.id, name: b.name || '', slug: b.slug || doc.id, url: `/${b.routeDirectory || routeSlug}/${b.slug || doc.id}/`, verified: b.verified === true });
    });

    return Array.from(groups.values()).filter(g => g.businesses.length >= minCount).map(g => ({ ...g, count: g.businesses.length })).sort((a, b) => b.count - a.count);
  }

  const adminGetDirectoryOpportunities = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const minCount = Math.max(2, Number(data?.minCount || 3));
    const opportunities = await scanDirectoryOpportunities(minCount);
    return { success: true, opportunities };
  });

  const adminPromoteDirectoryOpportunity = functions.runWith({ timeoutSeconds: 300 }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const nicheSlug = slugify(data?.nicheSlug || '');
    const locationSlug = slugify(data?.locationSlug || '');
    if (!nicheSlug || !locationSlug) throw new functions.https.HttpsError('invalid-argument', 'nicheSlug and locationSlug are required.');
    const dirSlug = `${nicheSlug}-${locationSlug}`;
    const dirRef = db.collection('directories').doc(dirSlug);
    const existing = await dirRef.get();
    if (existing.exists) throw new functions.https.HttpsError('already-exists', `Directory "${dirSlug}" already exists.`);

    const nicheSnap = await db.collection('nicheFields').doc(nicheSlug).get();
    const nicheDisplay = (nicheSnap.exists && nicheSnap.data().nicheName) ? nicheSnap.data().nicheName : String(data?.nicheDisplay || nicheSlug.replace(/-/g, ' ')).replace(/\b\w/g, c => c.toUpperCase());
    const locationDisplay = String(data?.locationDisplay || locationSlug.replace(/-/g, ' ')).replace(/\b\w/g, c => c.toUpperCase());
    const county = String(data?.county || '').trim();
    const bundle = await generateDirectoryContentBundle({ nicheDisplay, locationDisplay, county, subCounty: '' });
    const nowIso = new Date().toISOString();
    await dirRef.create({
      directory: dirSlug, nicheSlug, nicheDisplay, location: locationSlug, locationDisplay, county, subCounty: '', categoryTag: '',
      locationDescription: bundle.locationDescription, heroImage: '', heroImageAlt: '', heroImageStatus: 'pending',
      status: 'published', globalFaqs: bundle.globalFaqs, listings: [], promotedFromStandalone: true,
      lastModified: nowIso, lastEditedAt: nowIso, createdAt: nowIso
    });
    if (typeof markBuildDirty === 'function') await markBuildDirty(`Promoted directory ${dirSlug}`);
    return { success: true, directory: dirSlug, message: `Created Directory Hub "${dirSlug}" with AI description & FAQs! Existing standalone businesses now link to it automatically.` };
  });

  // =========================================================================
  // 5. M-PESA SMS AUTO-RECONCILIATION (ADMIN PASTE OR SECURE WEBHOOK)
  // =========================================================================
  async function approveMatchedWalletTopUp(reqDoc, actorLabel) {
    const reqRef = reqDoc.ref;
    const nowIso = new Date().toISOString();
    return db.runTransaction(async (t) => {
      const freshReq = await t.get(reqRef);
      if (!freshReq.exists || freshReq.data().status !== 'pending') return null;
      const reqData = freshReq.data();
      const walletRef = db.collection('wallets').doc(reqData.ownerUid);
      const wDoc = await t.get(walletRef);
      const wData = wDoc.exists ? wDoc.data() : { ownerUid: reqData.ownerUid, ownerEmail: reqData.ownerEmail || '', balanceKES: 0, smsPriceKES: DEFAULT_SMS_PRICE_KES, smsSentThisMonth: 0, monthKey: nowIso.slice(0, 7), createdAt: nowIso };
      const creditAmt = roundMoney(reqData.amountKES);
      const updatedBal = roundMoney((Number(wData.balanceKES) || 0) + creditAmt);
      t.set(walletRef, { ownerUid: reqData.ownerUid, ownerEmail: wData.ownerEmail || reqData.ownerEmail || '', balanceKES: updatedBal, smsPriceKES: Number(wData.smsPriceKES) > 0 ? Number(wData.smsPriceKES) : DEFAULT_SMS_PRICE_KES, lowWalletAlertSent: false, lastTopUpAt: nowIso, updatedAt: nowIso, createdAt: wData.createdAt || nowIso }, { merge: true });
      const txRef = db.collection('walletTransactions').doc();
      t.set(txRef, { ownerUid: reqData.ownerUid, type: 'credit', amountKES: creditAmt, balanceAfterKES: updatedBal, description: `Wallet top-up auto-matched (M-Pesa: ${reqData.mpesaReference || 'N/A'})`, refId: reqData.mpesaReference || freshReq.id, createdAt: nowIso });
      t.update(reqRef, { status: 'approved', approvedAt: nowIso, approvedBy: actorLabel });
      return { requestId: freshReq.id, ownerUid: reqData.ownerUid, amountKES: creditAmt, balanceKES: updatedBal };
    });
  }

  async function approveMatchedAnnualPayment(reqDoc, actorLabel) {
    const reqRef = reqDoc.ref;
    const reqData = reqDoc.data();
    if (reqData.status !== 'pending') return null;
    const now = new Date();
    const oneYearLater = new Date(now);
    oneYearLater.setFullYear(oneYearLater.getFullYear() + 1);
    let workerToNotify = null;

    if (reqData.targetType === 'business' || reqData.directoryId === '__business__') {
      const targetBizId = String(reqData.businessId || reqData.listingId || '').trim();
      const bizRef = db.collection('businesses').doc(targetBizId);
      const bizDoc = await bizRef.get();
      if (!bizDoc.exists) return null;
      const oldBiz = bizDoc.data();
      let updatedBiz = { ...oldBiz };
      if (oldBiz.draft && typeof oldBiz.draft === 'object') {
        const { editedAt, editCount, ...draftFields } = oldBiz.draft;
        const res = await applyOwnerUpdateAndAI(oldBiz, draftFields, { nicheDisplay: oldBiz.nicheDisplay || oldBiz.category || 'Business', locationDisplay: oldBiz.locationDisplay || oldBiz.location || 'Kenya' }, now);
        updatedBiz = syncBusinessMirrorFields(res.updatedListing);
        delete updatedBiz.draft;
      }
      const amountPaid = reqData.amountKES || (Number(updatedBiz.annualPriceKES) > 0 ? Number(updatedBiz.annualPriceKES) : DEFAULT_ANNUAL_PRICE_KES);
      const history = Array.isArray(updatedBiz.paymentHistory) ? updatedBiz.paymentHistory : [];
      updatedBiz.actionsLocked = false;
      updatedBiz.actionsUnlockedUntil = oneYearLater.toISOString();
      updatedBiz.lastPaymentApprovedAt = now.toISOString();
      updatedBiz.lastEditedAt = now.toISOString();
      updatedBiz.renewal7dNoticeSent = false;
      updatedBiz.expiredNoticeSent = false;
      updatedBiz.paymentHistory = [...history, { requestId: reqDoc.id, amount: amountPaid, method: 'M-Pesa (Auto-Matched)', mpesaReference: reqData.mpesaReference || '', approvedAt: now.toISOString(), approvedBy: actorLabel, period: `${now.toISOString().slice(0, 10)} to ${oneYearLater.toISOString().slice(0, 10)}` }];
      await bizRef.set(updatedBiz);
      if (updatedBiz.createdByWorkerUid) workerToNotify = { workerUid: updatedBiz.createdByWorkerUid, targetType: 'business', directoryId: '__business__', targetId: targetBizId, targetName: updatedBiz.name || reqData.listingName || 'Business' };
    } else {
      const dirRef = db.collection('directories').doc(reqData.directoryId);
      const dirDoc = await dirRef.get();
      if (!dirDoc.exists) return null;
      const dirData = dirDoc.data();
      const listings = [...(dirData.listings || [])];
      const idx = listings.findIndex(l => l.id === reqData.listingId || l.slug === reqData.listingId || (reqData.listingSlug && l.slug === reqData.listingSlug));
      if (idx === -1) return null;
      const oldListing = listings[idx];
      let updatedListing = { ...oldListing };
      if (oldListing.draft && typeof oldListing.draft === 'object') {
        const { editedAt, editCount, ...draftFields } = oldListing.draft;
        const res = await applyOwnerUpdateAndAI(oldListing, draftFields, dirData, now);
        updatedListing = res.updatedListing;
        delete updatedListing.draft;
      }
      const amountPaid = reqData.amountKES || (Number(updatedListing.annualPriceKES) > 0 ? Number(updatedListing.annualPriceKES) : DEFAULT_ANNUAL_PRICE_KES);
      const history = Array.isArray(updatedListing.paymentHistory) ? updatedListing.paymentHistory : [];
      updatedListing.actionsLocked = false;
      updatedListing.actionsUnlockedUntil = oneYearLater.toISOString();
      updatedListing.lastPaymentApprovedAt = now.toISOString();
      updatedListing.lastEditedAt = now.toISOString();
      updatedListing.renewal7dNoticeSent = false;
      updatedListing.expiredNoticeSent = false;
      updatedListing.paymentHistory = [...history, { requestId: reqDoc.id, amount: amountPaid, method: 'M-Pesa (Auto-Matched)', mpesaReference: reqData.mpesaReference || '', approvedAt: now.toISOString(), approvedBy: actorLabel, period: `${now.toISOString().slice(0, 10)} to ${oneYearLater.toISOString().slice(0, 10)}` }];
      listings[idx] = updatedListing;
      await dirRef.update({ listings, lastEditedAt: now.toISOString() });
      if (updatedListing.createdByWorkerUid) workerToNotify = { workerUid: updatedListing.createdByWorkerUid, targetType: 'listing', directoryId: reqData.directoryId, targetId: updatedListing.id || updatedListing.slug, targetName: updatedListing.name || reqData.listingName || 'Listing' };
    }

    await reqRef.update({ status: 'approved', approvedAt: now.toISOString(), approvedBy: actorLabel });
    if (workerToNotify) await createWorkerNotification({ ...workerToNotify, type: 'page_paid', message: `"${workerToNotify.targetName}" just renewed their annual plan!` }).catch(() => {});
    return { requestId: reqDoc.id, listingName: reqData.listingName || '', amountKES: reqData.amountKES || 0, mpesaReference: reqData.mpesaReference || '' };
  }

  async function runMpesaReconciliation(rawSmsText, { autoApprove = true, actorLabel = 'mpesa_auto_matcher' } = {}) {
    const parsedMsgs = parseKenyaMpesaSmsText(rawSmsText).filter(m => m.isReceived);
    if (parsedMsgs.length === 0) return { parsedCount: 0, matchedPayments: [], matchedTopUps: [], approvedPayments: [], approvedTopUps: [], unmatched: [] };
    const [paySnap, topSnap] = await Promise.all([
      db.collection('paymentRequests').where('status', '==', 'pending').get(),
      db.collection('walletTopUpRequests').where('status', '==', 'pending').get()
    ]);
    const payByCode = new Map();
    paySnap.forEach(doc => { const code = String(doc.data().mpesaReference || '').trim().toUpperCase(); if (code) payByCode.set(code, doc); });
    const topByCode = new Map();
    topSnap.forEach(doc => { const code = String(doc.data().mpesaReference || '').trim().toUpperCase(); if (code) topByCode.set(code, doc); });

    const matchedPayments = [], matchedTopUps = [], approvedPayments = [], approvedTopUps = [], unmatched = [];
    for (const msg of parsedMsgs) {
      const pDoc = payByCode.get(msg.mpesaCode);
      const tDoc = topByCode.get(msg.mpesaCode);
      if (pDoc && Math.abs(roundMoney(pDoc.data().amountKES) - msg.amountKES) < 1) {
        matchedPayments.push({ requestId: pDoc.id, listingName: pDoc.data().listingName, mpesaCode: msg.mpesaCode, amountKES: msg.amountKES });
        if (autoApprove) { const res = await approveMatchedAnnualPayment(pDoc, actorLabel); if (res) approvedPayments.push(res); }
        continue;
      }
      if (tDoc && Math.abs(roundMoney(tDoc.data().amountKES) - msg.amountKES) < 1) {
        matchedTopUps.push({ requestId: tDoc.id, ownerEmail: tDoc.data().ownerEmail, mpesaCode: msg.mpesaCode, amountKES: msg.amountKES });
        if (autoApprove) { const res = await approveMatchedWalletTopUp(tDoc, actorLabel); if (res) approvedTopUps.push(res); }
        continue;
      }
      unmatched.push(msg);
    }
    if (approvedPayments.length > 0 && typeof markBuildDirty === 'function') await markBuildDirty('M-Pesa payment auto-matched');
    return { parsedCount: parsedMsgs.length, matchedPayments, matchedTopUps, approvedPayments, approvedTopUps, unmatched };
  }

  const reconcileMpesaMessages = functions.runWith({ timeoutSeconds: 300 }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    const smsText = String(data?.smsText || '').trim();
    if (!smsText) throw new functions.https.HttpsError('invalid-argument', 'Paste one or more M-Pesa confirmation SMS messages.');
    const autoApprove = data?.autoApprove !== false;
    const actor = (context.auth.token && context.auth.token.email) || context.auth.uid;
    return { success: true, ...(await runMpesaReconciliation(smsText, { autoApprove, actorLabel: actor })) };
  });

  const textbeeMpesaWebhook = functions.runWith({ timeoutSeconds: 120 }).https.onRequest(async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const cfg = (typeof functions.config === 'function' ? functions.config() : {}) || {};
    const expectedSecret = String(process.env.MPESA_WEBHOOK_SECRET || cfg.mpesa?.webhook_secret || '').trim();
    if (!expectedSecret) return res.status(503).json({ error: 'Webhook secret not configured.' });
    const provided = String(req.headers['x-webhook-secret'] || req.query.secret || '').trim();
    const aBuf = Buffer.from(provided); const bBuf = Buffer.from(expectedSecret);
    if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) return res.status(401).json({ error: 'Unauthorized' });
    const smsText = String(req.body?.message || req.body?.text || req.body?.smsText || '').trim();
    if (!smsText) return res.status(400).json({ error: 'message is required' });
    try {
      const result = await runMpesaReconciliation(smsText, { autoApprove: true, actorLabel: 'textbee_mpesa_webhook' });
      if (result.approvedPayments.length > 0 || result.approvedTopUps.length > 0) {
        await createAdminNotification({ type: 'mpesa_auto_approved', title: 'M-Pesa Auto-Approved', message: `Matched ${result.approvedPayments.length} listing renewal(s) and ${result.approvedTopUps.length} SMS wallet top-up(s).`, actionTab: result.approvedPayments.length > 0 ? 'payments' : 'wallet' }).catch(() => {});
      }
      return res.status(200).json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 6. DAILY LIFECYCLE SCHEDULER (45-DAY TRIAL DAY 42, RENEWAL -7D, STALE BOOKINGS)
  // =========================================================================
  const runDailyLifecycleChecks = functions
    .runWith({ timeoutSeconds: 300 })
    .pubsub.schedule('0 9 * * *')
    .timeZone('Africa/Nairobi')
    .onRun(async () => {
      try {
        const now = new Date();
        const nowMs = now.getTime();
        const nowIso = now.toISOString();
        const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
        const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
        const STALE_MS = STALE_BOOKING_DAYS * 24 * 60 * 60 * 1000;

        const [dirsSnap, bizSnap, pendingBookingsSnap] = await Promise.all([
          db.collection('directories').get(),
          db.collection('businesses').get(),
          db.collection('bookings').where('status', '==', 'pending').get()
        ]);

        let noticesSent = 0;

        async function evaluateEntity(item, meta) {
          if (!item || item.verified !== true || !item.ownerUid) return false;
          let mutated = false;
          const lockedNow = isListingLocked(item, now);
          const name = String(item.name || 'your business').slice(0, 40);
          const priceKES = Number(item.annualPriceKES) > 0 ? Number(item.annualPriceKES) : DEFAULT_ANNUAL_PRICE_KES;

          if (item.actionsLocked === null && item.trialEndsAt && !item.trial3dNoticeSent && !lockedNow) {
            const endMs = new Date(item.trialEndsAt).getTime();
            if (Number.isFinite(endMs) && (endMs - nowMs) > 0 && (endMs - nowMs) <= THREE_DAYS_MS) {
              await createOwnerNotification({
                ownerUid: item.ownerUid,
                type: 'trial_expiring',
                targetType: meta.targetType,
                targetId: meta.targetId,
                message: `Your 45-day free trial for "${name}" ends in under 3 days. Renew (KES ${priceKES}) via M-Pesa 0741 986 556 to keep Call, WhatsApp & Marketplace orders active.`
              });
              if (item.phone) {
                await sendPlatformSms(functions, item.phone, `KEDIRECT: Free trial for ${toGsm7(name)} ends in 3 days. Pay KES ${priceKES} via M-Pesa 0741986556 & submit at owners.kedirectory.co.ke`).catch(() => {});
              }
              item.trial3dNoticeSent = true;
              mutated = true;
              noticesSent += 1;
            }
          }

          if (item.actionsLocked === false && item.actionsUnlockedUntil && !item.renewal7dNoticeSent && !lockedNow) {
            const endMs = new Date(item.actionsUnlockedUntil).getTime();
            if (Number.isFinite(endMs) && (endMs - nowMs) > 0 && (endMs - nowMs) <= SEVEN_DAYS_MS) {
              await createOwnerNotification({
                ownerUid: item.ownerUid,
                type: 'renewal_upcoming',
                targetType: meta.targetType,
                targetId: meta.targetId,
                message: `Your annual plan for "${name}" renews within 7 days (KES ${priceKES}). Renew at owners.kedirectory.co.ke to avoid interruption.`
              });
              if (item.phone) {
                await sendPlatformSms(functions, item.phone, `KEDIRECT: Annual plan for ${toGsm7(name)} expires in 7 days. Renew KES ${priceKES} via M-Pesa 0741986556 at owners.kedirectory.co.ke`).catch(() => {});
              }
              item.renewal7dNoticeSent = true;
              mutated = true;
              noticesSent += 1;
            }
          }

          if (lockedNow && !item.expiredNoticeSent) {
            await createOwnerNotification({
              ownerUid: item.ownerUid,
              type: 'subscription_expired',
              targetType: meta.targetType,
              targetId: meta.targetId,
              message: `Action buttons on "${name}" are paused because the trial/annual plan ended. Renew anytime at owners.kedirectory.co.ke.`
            });
            if (item.createdByWorkerUid) {
              await createWorkerNotification({
                workerUid: item.createdByWorkerUid,
                type: 'renewal_due',
                targetType: meta.targetType,
                directoryId: meta.directoryId,
                targetId: meta.targetId,
                targetName: name,
                message: `"${name}" trial/plan just ended — great time to follow up with the owner for renewal.`
              });
            }
            item.expiredNoticeSent = true;
            mutated = true;
            noticesSent += 1;
          }

          return mutated;
        }

        for (const doc of dirsSnap.docs) {
          const d = doc.data();
          const listings = Array.isArray(d.listings) ? [...d.listings] : [];
          let dirChanged = false;
          for (let i = 0; i < listings.length; i++) {
            const l = { ...listings[i] };
            if (await evaluateEntity(l, { targetType: 'listing', directoryId: doc.id, targetId: l.id || l.slug })) {
              listings[i] = l;
              dirChanged = true;
            }
          }
          if (dirChanged) await doc.ref.update({ listings });
        }

        for (const doc of bizSnap.docs) {
          const b = { ...doc.data() };
          if (await evaluateEntity(b, { targetType: 'business', directoryId: '__business__', targetId: doc.id })) {
            await doc.ref.update({ trial3dNoticeSent: Boolean(b.trial3dNoticeSent), renewal7dNoticeSent: Boolean(b.renewal7dNoticeSent), expiredNoticeSent: Boolean(b.expiredNoticeSent) });
          }
        }

        const staleBatch = db.batch();
        let staleCount = 0;
        pendingBookingsSnap.forEach(doc => {
          const b = doc.data();
          const createdMs = new Date(b.createdAt || 0).getTime();
          if (Number.isFinite(createdMs) && (nowMs - createdMs) > STALE_MS) {
            staleBatch.update(doc.ref, { status: 'expired', expiredReason: 'Automatically closed after 14 days without confirmation', updatedAt: nowIso });
            staleCount += 1;
          }
        });
        if (staleCount > 0 && staleCount <= 450) await staleBatch.commit();

        const opps = await scanDirectoryOpportunities(3);
        for (const opp of opps.slice(0, 5)) {
          const markerRef = db.collection('adminConfig').doc(`opp_${opp.key}`);
          const markerSnap = await markerRef.get();
          if (!markerSnap.exists) {
            await markerRef.set({ detectedAt: nowIso, count: opp.count });
            await createAdminNotification({
              type: 'directory_opportunity',
              title: `Directory Opportunity: ${opp.nicheDisplay} in ${opp.locationDisplay}`,
              message: `${opp.count} standalone pages exist for ${opp.nicheDisplay} in ${opp.locationDisplay}. Promote to a Directory Hub in 1 click!`,
              actionTab: 'directories',
              meta: { nicheSlug: opp.nicheSlug, locationSlug: opp.locationSlug, count: opp.count }
            });
          }
        }

        console.log(`[DailyLifecycle] notices=${noticesSent}, staleBookingsClosed=${staleCount}, opportunities=${opps.length}`);
        return null;
      } catch (err) {
        console.error('[DailyLifecycle] failed:', err);
        await createAdminNotification({
          type: 'creation_failed',
          title: 'Daily Lifecycle Check Error',
          message: String(err.message || 'Scheduled lifecycle check encountered an error.').slice(0, 300),
          actionTab: 'directories'
        }).catch(() => {});
        throw err;
      }
    });

  // =========================================================================
  // 7. AUTOMATED DAILY FIRESTORE BACKUPS & ERROR ALERTS
  // =========================================================================
  async function executeFirestoreBackup(triggeredBy = 'scheduled_daily') {
    const now = new Date();
    const nowIso = now.toISOString();
    const dateKey = nowIso.slice(0, 10);
    const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || admin.app().options?.projectId || 'directory-engine-7a41f';
    const bucketBase = String(DEFAULT_BACKUP_BUCKET || '').replace(/\/+$/, '');
    const outputUriPrefix = `${bucketBase}/daily/${dateKey}`;

    try {
      const cred = (admin.app().options && admin.app().options.credential) || admin.credential.applicationDefault();
      const tokenObj = await cred.getAccessToken();
      if (!tokenObj || !tokenObj.access_token) {
        throw new Error('Could not obtain GCP access token for Firestore backup.');
      }

      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default):exportDocuments`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${tokenObj.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ outputUriPrefix })
      });

      const rawText = await resp.text();
      let parsed = {};
      try { parsed = JSON.parse(rawText); } catch (e) {}

      if (!resp.ok) {
        const msg = parsed?.error?.message || rawText.slice(0, 240) || `HTTP ${resp.status}`;
        throw new Error(`Firestore export HTTP ${resp.status}: ${msg}`);
      }

      await db.collection('system').doc('backup_status').set({
        lastBackupAt: nowIso,
        lastBackupPath: outputUriPrefix,
        operationName: parsed.name || '',
        lastStatus: 'started',
        triggeredBy,
        lastError: null
      }, { merge: true });

      return { success: true, outputUriPrefix, operationName: parsed.name || '' };
    } catch (err) {
      await db.collection('system').doc('backup_status').set({
        lastAttemptAt: nowIso,
        lastBackupPath: outputUriPrefix,
        lastStatus: 'failed',
        triggeredBy,
        lastError: String(err.message || err).slice(0, 300)
      }, { merge: true }).catch(() => {});

      await createAdminNotification({
        type: 'creation_failed',
        title: 'Firestore Backup Failed',
        message: String(err.message || 'Scheduled Firestore export failed.').slice(0, 300),
        actionTab: 'directories'
      }).catch(() => {});

      throw err;
    }
  }

  const runDailyFirestoreBackup = functions
    .runWith({ timeoutSeconds: 180 })
    .pubsub.schedule('0 2 * * *')
    .timeZone('Africa/Nairobi')
    .onRun(async () => {
      return await executeFirestoreBackup('scheduled_daily');
    });

  const adminRunBackupNow = functions.runWith({ timeoutSeconds: 180 }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    try {
      return await executeFirestoreBackup(`manual:${context.auth.uid}`);
    } catch (err) {
      throw new functions.https.HttpsError('internal', err.message || 'Firestore backup failed.');
    }
  });

  return {
    helpers: {
      creditWelcomeSmsIfEligible,
      createAdminNotification,
      createOwnerNotification,
      createWorkerNotification,
      scanDirectoryOpportunities
    },
    exports: {
      onClaimCreatedNotifyAdmin,
      onSubmissionCreatedNotifyAdmin,
      onPaymentRequestCreatedNotifyAdmin,
      onWalletTopUpCreatedNotifyAdmin,
      adminListNotifications,
      adminMarkNotificationRead,
      adminGetAlertSettings,
      adminSaveAlertSettings,
      ownerListNotifications,
      ownerMarkNotificationRead,
      adminGetDirectoryOpportunities,
      adminPromoteDirectoryOpportunity,
      reconcileMpesaMessages,
      textbeeMpesaWebhook,
      runDailyLifecycleChecks,
      runDailyFirestoreBackup,
      adminRunBackupNow
    }
  };
};