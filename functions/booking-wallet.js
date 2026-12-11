// v2.1 Visual Booking Catalog + Optional Direct Payments + Rules + 30-Day Tracking + SMS Wallet
const crypto = require('crypto');
const cors = require('cors')({ origin: true });

const DEFAULT_SMS_PRICE_KES = 1.00;
const LOW_WALLET_THRESHOLD_KES = 5.00;
const RATE_LIMIT_MS = 10 * 60 * 1000; // 10 minutes per IP per listing
const CHALLENGE_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
const CHALLENGE_MIN_FILL_MS = 2000; // 2 seconds anti-bot minimum
const MAX_BOOKING_ITEMS_PER_LISTING = 50;
const MAX_PHOTOS_PER_ITEM = 3;
const TRACKING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const GENERIC_FALLBACK_BOOKING_FIELDS = [
  { fieldName: 'date', label: 'Preferred Date', inputType: 'date', required: true, options: [], min: null, max: null },
  { fieldName: 'time', label: 'Preferred Time', inputType: 'time', required: false, options: [], min: null, max: null }
];

const GENERIC_FALLBACK_CATALOG_TEMPLATE = {
  sectionTitle: 'Services, Packages & Pricing',
  itemLabel: 'Service / Package',
  categories: ['Featured Offerings', 'Standard Packages', 'Add-ons & Extras'],
  unitOptions: ['per service', 'per session', 'per day', 'per person', 'flat rate'],
  sampleItems: [
    {
      category: 'Featured Offerings',
      name: 'Standard Service Package',
      suggestedPriceKES: 1000,
      priceUnit: 'per service',
      description: 'Core service package tailored to customer needs.'
    }
  ],
  suggestedRules: [
    'Please wait for our confirmation message before travelling.',
    'Notify us early if you need to reschedule or cancel.',
    'Payment can be made after confirmation or upon arrival.'
  ]
};

// ============================================
// MULTI-PROVIDER SMS CONFIG (TalkSasa / TextBee / Africa's Talking)
// ============================================
function getSmsConfig(functions) {
  const cfg = (functions.config && functions.config()) || {};
  const smsCfg = cfg.sms || {};
  const tbCfg = cfg.textbee || {};
  const tsCfg = cfg.talksasa || {};
  const atCfg = cfg.africastalking || {};

  const tbKey = (process.env.TEXTBEE_API_KEY || tbCfg.key || '').trim();
  const tbDevice = (process.env.TEXTBEE_DEVICE_ID || tbCfg.device_id || '').trim();
  const tbSimRaw = process.env.TEXTBEE_SIM_SLOT !== undefined ? process.env.TEXTBEE_SIM_SLOT : tbCfg.sim_slot;
  const tbSimSlotIndex = (tbSimRaw !== undefined && tbSimRaw !== null && String(tbSimRaw).trim() !== '' && !isNaN(Number(tbSimRaw)))
    ? Number(tbSimRaw)
    : null;

  const tsToken = (process.env.TALKSASA_API_TOKEN || tsCfg.token || '').trim();
  const tsSender = (process.env.TALKSASA_SENDER_ID || tsCfg.sender_id || 'TALK-SASA').trim();

  const atEnv = (process.env.AT_ENV || atCfg.env || 'sandbox').toLowerCase().trim();
  const atUser = (process.env.AT_USERNAME || atCfg.username || (atEnv === 'sandbox' ? 'sandbox' : '')).trim();
  const atKey = (process.env.AT_API_KEY || atCfg.key || '').trim();
  const atSender = (process.env.AT_SENDER_ID || atCfg.sender_id || '').trim();

  let provider = (process.env.SMS_PROVIDER || smsCfg.provider || '').toLowerCase().trim();
  if (!provider) {
    if (tsToken) provider = 'talksasa';
    else if (tbKey) provider = 'textbee';
    else if (atKey) provider = 'africastalking';
  }

  const configured =
    (provider === 'talksasa' && !!tsToken) ||
    (provider === 'textbee' && !!tbKey) ||
    (provider === 'africastalking' && !!atKey && !!atUser);

  return {
    provider,
    configured,
    talksasa: { token: tsToken, senderId: tsSender },
    textbee: { apiKey: tbKey, deviceId: tbDevice, simSlotIndex: tbSimSlotIndex },
    africastalking: { env: atEnv, username: atUser, apiKey: atKey, senderId: atSender }
  };
}

function getChallengeSecret(functions, adminUid) {
  const cfg = (functions.config && functions.config().booking) || {};
  return process.env.BOOKING_CAPTCHA_SECRET || cfg.secret || `${adminUid}_kedirectory_booking_2026`;
}

function signBookingTrackingToken(secret, bookingId, bookingRef) {
  return crypto
    .createHmac('sha256', secret)
    .update(`track|${bookingId}|${bookingRef}`)
    .digest('hex');
}

function toGsm7(str) {
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKenyaPhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  let local9 = '';

  if (/^\+254([17]\d{8})$/.test(cleaned)) {
    local9 = cleaned.slice(4);
  } else if (/^254([17]\d{8})$/.test(cleaned)) {
    local9 = cleaned.slice(3);
  } else if (/^0([17]\d{8})$/.test(cleaned)) {
    local9 = cleaned.slice(1);
  } else {
    return null;
  }

  return {
    e164: `+254${local9}`,
    display: `0${local9}`
  };
}

function getEatTodayDateString() {
  const eatNow = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return eatNow.toISOString().slice(0, 10);
}

function roundMoney(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

async function sendSmsViaProvider(functions, toPhoneE164, rawMessage) {
  const smsText = toGsm7(rawMessage).slice(0, 160);
  const cfg = getSmsConfig(functions);

  if (!cfg.configured) {
    console.log(`[SMS DRY-RUN - no SMS key configured] To: ${toPhoneE164} | Msg: ${smsText}`);
    return {
      sent: false,
      dryRun: true,
      status: 'dry_run_no_key',
      text: smsText
    };
  }

  // 1. TALKSASA (Cloud Provider — KES 0.35/SMS)
  if (cfg.provider === 'talksasa') {
    const cleanPhone = toPhoneE164.replace(/[^0-9]/g, '');
    const cleanToken = cfg.talksasa.token;

    const endpoint = `https://bulksms.talksasa.com/api/v3/sms/send?api_token=${encodeURIComponent(cleanToken)}`;
    const payload = {
      api_token: cleanToken,
      recipient: cleanPhone,
      sender_id: cfg.talksasa.senderId,
      type: 'plain',
      message: smsText
    };

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cleanToken}`
      },
      body: JSON.stringify(payload)
    });

    const respText = await resp.text();
    let json = {};
    try { json = JSON.parse(respText); } catch (e) {}

    if (!resp.ok || json.status === 'error') {
      throw new Error(`TalkSasa error (${resp.status}): ${json.message || respText}`);
    }

    return {
      sent: true,
      dryRun: false,
      status: 'sent',
      messageId: json?.data?.uid || json?.data?.id || '',
      text: smsText
    };
  }

  // 2. TEXTBEE (Android Phone SIM Gateway)
  if (cfg.provider === 'textbee') {
    const payload = {
      recipients: [toPhoneE164],
      message: smsText
    };
    if (cfg.textbee.deviceId) payload.deviceId = cfg.textbee.deviceId;
    if (cfg.textbee.simSlotIndex !== null && Number.isInteger(cfg.textbee.simSlotIndex)) {
      payload.simSlotIndex = cfg.textbee.simSlotIndex;
    }

    const resp = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.textbee.apiKey
      },
      body: JSON.stringify(payload)
    });

    const respText = await resp.text();
    if (!resp.ok) {
      throw new Error(`TextBee HTTP ${resp.status}: ${respText}`);
    }
    let json = {};
    try { json = JSON.parse(respText); } catch (e) {}
    return {
      sent: true,
      dryRun: false,
      status: 'sent',
      messageId: json?.data?.smsBatchId || json?.smsBatchId || '',
      text: smsText
    };
  }

  // 3. AFRICA'S TALKING (Sandbox or Live)
  const { env, username, apiKey, senderId } = cfg.africastalking;
  const endpoint = env === 'live'
    ? 'https://api.africastalking.com/version1/messaging'
    : 'https://api.sandbox.africastalking.com/version1/messaging';

  const params = new URLSearchParams();
  params.append('username', username);
  params.append('to', toPhoneE164);
  params.append('message', smsText);
  if (senderId) params.append('from', senderId);

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'apiKey': apiKey
    },
    body: params.toString()
  });

  const respText = await resp.text();
  if (!resp.ok) {
    throw new Error(`Africa's Talking HTTP ${resp.status}: ${respText}`);
  }

  let json = {};
  try {
    json = JSON.parse(respText);
  } catch (e) {
    throw new Error(`Africa's Talking invalid JSON: ${respText}`);
  }

  const recipient = json?.SMSMessageData?.Recipients?.[0];
  const code = Number(recipient?.statusCode);
  if (!recipient || ![100, 101, 102].includes(code)) {
    throw new Error(`SMS rejected (${recipient?.status || 'Unknown'} / code ${recipient?.statusCode || 'N/A'})`);
  }

  return {
    sent: true,
    dryRun: false,
    status: 'sent',
    messageId: recipient.messageId || '',
    cost: recipient.cost || '',
    text: smsText
  };
}

// ============================================
// ATOMIC WALLET DEDUCTION + SMS + AUTO-REFUND
// ============================================
async function chargeWalletAndSendSms({
  db,
  functions,
  ownerUid,
  ownerEmail = '',
  toPhoneE164,
  message,
  txDescription,
  refId,
  bookingId = null,
  allowLowWalletAlert = false
}) {
  if (!ownerUid) {
    return { sent: false, status: 'no_owner' };
  }

  const normalizedTo = normalizeKenyaPhone(toPhoneE164);
  if (!normalizedTo) {
    return { sent: false, status: 'invalid_phone' };
  }

  const cfg = getSmsConfig(functions);
  if (!cfg.configured) {
    const dry = await sendSmsViaProvider(functions, normalizedTo.e164, message);
    return { sent: false, status: 'dry_run_no_key', text: dry.text };
  }

  const walletRef = db.collection('wallets').doc(ownerUid);
  const now = new Date();
  const nowIso = now.toISOString();
  const currentMonthKey = nowIso.slice(0, 7);

  let chargeResult;
  try {
    chargeResult = await db.runTransaction(async (t) => {
      const wDoc = await t.get(walletRef);
      const wData = wDoc.exists ? wDoc.data() : {
        ownerUid,
        ownerEmail,
        balanceKES: 0,
        smsPriceKES: DEFAULT_SMS_PRICE_KES,
        smsSentThisMonth: 0,
        monthKey: currentMonthKey,
        lowWalletAlertSent: false,
        createdAt: nowIso
      };

      const price = Number(wData.smsPriceKES) > 0 ? roundMoney(wData.smsPriceKES) : DEFAULT_SMS_PRICE_KES;
      const currentBal = roundMoney(wData.balanceKES);

      if (currentBal < price) {
        return { ok: false, reason: 'no_wallet', balanceKES: currentBal, priceKES: price };
      }

      const newBal = roundMoney(currentBal - price);
      const prevMonthCount = wData.monthKey === currentMonthKey ? (Number(wData.smsSentThisMonth) || 0) : 0;

      t.set(walletRef, {
        ownerUid,
        ownerEmail: wData.ownerEmail || ownerEmail || '',
        balanceKES: newBal,
        smsPriceKES: price,
        smsSentThisMonth: prevMonthCount + 1,
        monthKey: currentMonthKey,
        updatedAt: nowIso,
        createdAt: wData.createdAt || nowIso
      }, { merge: true });

      const txRef = db.collection('walletTransactions').doc();
      t.set(txRef, {
        ownerUid,
        type: 'debit',
        amountKES: price,
        balanceAfterKES: newBal,
        description: txDescription,
        refId: refId || '',
        bookingId: bookingId || null,
        createdAt: nowIso
      });

      return {
        ok: true,
        priceKES: price,
        balanceAfterKES: newBal,
        txId: txRef.id,
        shouldSendLowAlert: allowLowWalletAlert && newBal > 0 && newBal < LOW_WALLET_THRESHOLD_KES && !wData.lowWalletAlertSent && newBal >= price
      };
    });
  } catch (txErr) {
    console.error('Wallet transaction failed:', txErr);
    return { sent: false, status: 'wallet_tx_error', error: txErr.message };
  }

  if (!chargeResult.ok) {
    return {
      sent: false,
      status: 'no_wallet',
      balanceKES: chargeResult.balanceKES,
      priceKES: chargeResult.priceKES
    };
  }

  try {
    const smsRes = await sendSmsViaProvider(functions, normalizedTo.e164, message);

    if (chargeResult.shouldSendLowAlert) {
      await triggerLowWalletAlertIfEligible({
        db,
        functions,
        ownerUid,
        ownerPhoneE164: normalizedTo.e164
      }).catch(e => console.warn('Low wallet alert skipped:', e.message));
    }

    return {
      sent: true,
      status: 'sent',
      priceKES: chargeResult.priceKES,
      balanceAfterKES: chargeResult.balanceAfterKES,
      messageId: smsRes.messageId || ''
    };
  } catch (smsErr) {
    console.error('SMS sending failed after wallet debit, refunding:', smsErr.message);

    const refundIso = new Date().toISOString();
    await db.runTransaction(async (t) => {
      const wDoc = await t.get(walletRef);
      if (!wDoc.exists) return;
      const wData = wDoc.data();
      const restoredBal = roundMoney((Number(wData.balanceKES) || 0) + chargeResult.priceKES);
      const monthCount = wData.monthKey === currentMonthKey
        ? Math.max(0, (Number(wData.smsSentThisMonth) || 1) - 1)
        : (Number(wData.smsSentThisMonth) || 0);

      t.update(walletRef, {
        balanceKES: restoredBal,
        smsSentThisMonth: monthCount,
        updatedAt: refundIso
      });

      const refundTxRef = db.collection('walletTransactions').doc();
      t.set(refundTxRef, {
        ownerUid,
        type: 'credit',
        amountKES: chargeResult.priceKES,
        balanceAfterKES: restoredBal,
        description: `Refund: SMS delivery failed (${refId || 'booking'})`,
        refId: refId || '',
        bookingId: bookingId || null,
        createdAt: refundIso
      });
    }).catch(refErr => console.error('Refund transaction failed:', refErr));

    return {
      sent: false,
      status: 'failed',
      error: smsErr.message
    };
  }
}

async function triggerLowWalletAlertIfEligible({ db, functions, ownerUid, ownerPhoneE164 }) {
  const walletRef = db.collection('wallets').doc(ownerUid);
  const nowIso = new Date().toISOString();

  const res = await db.runTransaction(async (t) => {
    const doc = await t.get(walletRef);
    if (!doc.exists) return { ok: false };
    const w = doc.data();
    const bal = roundMoney(w.balanceKES);
    const price = Number(w.smsPriceKES) > 0 ? roundMoney(w.smsPriceKES) : DEFAULT_SMS_PRICE_KES;

    if (w.lowWalletAlertSent || bal <= 0 || bal >= LOW_WALLET_THRESHOLD_KES || bal < price) {
      return { ok: false };
    }

    const newBal = roundMoney(bal - price);
    t.update(walletRef, {
      balanceKES: newBal,
      lowWalletAlertSent: true,
      updatedAt: nowIso
    });

    const txRef = db.collection('walletTransactions').doc();
    t.set(txRef, {
      ownerUid,
      type: 'debit',
      amountKES: price,
      balanceAfterKES: newBal,
      description: 'Low SMS wallet warning alert sent',
      refId: 'LOW-WALLET',
      createdAt: nowIso
    });

    return { ok: true, newBal };
  });

  if (res.ok) {
    const msg = `KEDIRECT: SMS wallet low (KES ${res.newBal.toFixed(2)} left). Top up at owners.kedirectory.co.ke to keep getting booking alerts.`;
    await sendSmsViaProvider(functions, ownerPhoneE164, msg);
  }
}

// ============================================
// BOOKING FORM, CATALOG, PAYMENT & RULES SANITIZERS
// ============================================
function sanitizeBookingFormFields(rawFields) {
  if (!Array.isArray(rawFields)) return GENERIC_FALLBACK_BOOKING_FIELDS;

  const forbiddenNames = new Set([
    'name', 'fullname', 'customername', 'phone', 'phonenumber', 'mobile',
    'tel', 'whatsapp', 'email', 'emailaddress', 'price', 'cost', 'payment',
    'amount', 'notes', 'specialrequests', 'comments'
  ]);
  const allowedTypes = new Set(['text', 'number', 'date', 'time', 'dropdown', 'textarea']);
  const seenNames = new Set();
  const clean = [];

  for (const item of rawFields) {
    if (!item || typeof item !== 'object') continue;
    const rawName = String(item.fieldName || item.label || '')
      .replace(/[^a-zA-Z0-9 ]/g, ' ')
      .trim();
    if (!rawName) continue;

    const words = rawName.split(/\s+/);
    const camel = words[0].toLowerCase() + words.slice(1).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
    const lowerCheck = camel.toLowerCase();

    if (!camel || forbiddenNames.has(lowerCheck) || seenNames.has(lowerCheck)) continue;
    if (lowerCheck.includes('price') || lowerCheck.includes('cost') || lowerCheck.includes('payment')) continue;

    const label = String(item.label || rawName).trim().slice(0, 60);
    let inputType = String(item.inputType || 'text').toLowerCase().trim();
    if (!allowedTypes.has(inputType)) inputType = 'text';

    if (/\b(date|check-?in|check-?out)\b/i.test(label) && inputType === 'text') inputType = 'date';
    if (/\btime\b/i.test(label) && inputType === 'text') inputType = 'time';

    let options = [];
    if (inputType === 'dropdown') {
      options = Array.isArray(item.options)
        ? item.options.map(o => String(o).trim()).filter(Boolean).slice(0, 12)
        : [];
      if (options.length < 2 || (options.length === 1 && options[0].toLowerCase() === 'other')) {
        inputType = 'text';
        options = [];
      }
    }

    const min = inputType === 'number' && item.min !== null && item.min !== undefined && !isNaN(Number(item.min))
      ? Number(item.min)
      : null;
    const max = inputType === 'number' && item.max !== null && item.max !== undefined && !isNaN(Number(item.max))
      ? Number(item.max)
      : null;

    seenNames.add(lowerCheck);
    clean.push({
      fieldName: camel,
      label,
      inputType,
      required: Boolean(item.required),
      options,
      min,
      max
    });

    if (clean.length >= 6) break;
  }

  return clean.length >= 1 ? clean : GENERIC_FALLBACK_BOOKING_FIELDS;
}

function sanitizeCatalogTemplate(raw) {
  if (!raw || typeof raw !== 'object') return GENERIC_FALLBACK_CATALOG_TEMPLATE;

  const sectionTitle = String(raw.sectionTitle || 'Menu, Packages & Pricing').trim().slice(0, 60) || 'Menu, Packages & Pricing';
  const itemLabel = String(raw.itemLabel || 'Item / Package').trim().slice(0, 40) || 'Item / Package';

  const categories = Array.isArray(raw.categories)
    ? raw.categories.map(c => String(c || '').trim().slice(0, 50)).filter(Boolean).slice(0, 8)
    : [];

  const unitOptions = Array.isArray(raw.unitOptions)
    ? raw.unitOptions.map(u => String(u || '').trim().slice(0, 30)).filter(Boolean).slice(0, 8)
    : [];

  const sampleItems = [];
  if (Array.isArray(raw.sampleItems)) {
    for (const s of raw.sampleItems) {
      if (!s || typeof s !== 'object') continue;
      const name = String(s.name || '').trim().slice(0, 80);
      if (!name) continue;
      const category = String(s.category || categories[0] || 'General').trim().slice(0, 50);
      const priceNum = Number(s.suggestedPriceKES);
      const suggestedPriceKES = Number.isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum) : 500;
      const priceUnit = String(s.priceUnit || unitOptions[0] || 'per item').trim().slice(0, 30);
      const description = String(s.description || '').trim().slice(0, 160);
      sampleItems.push({ category, name, suggestedPriceKES, priceUnit, description });
      if (sampleItems.length >= 6) break;
    }
  }

  const suggestedRules = Array.isArray(raw.suggestedRules)
    ? raw.suggestedRules.map(r => String(r || '').trim().slice(0, 160)).filter(Boolean).slice(0, 6)
    : [];

  return {
    sectionTitle,
    itemLabel,
    categories: categories.length > 0 ? categories : GENERIC_FALLBACK_CATALOG_TEMPLATE.categories,
    unitOptions: unitOptions.length > 0 ? unitOptions : GENERIC_FALLBACK_CATALOG_TEMPLATE.unitOptions,
    sampleItems: sampleItems.length > 0 ? sampleItems : GENERIC_FALLBACK_CATALOG_TEMPLATE.sampleItems,
    suggestedRules: suggestedRules.length > 0 ? suggestedRules : GENERIC_FALLBACK_CATALOG_TEMPLATE.suggestedRules
  };
}

function sanitizeOwnerBookingItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const clean = [];
  const seenIds = new Set();

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== 'object') continue;

    const name = String(raw.name || '').trim().slice(0, 100);
    if (!name) continue;

    let id = String(raw.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!id || seenIds.has(id)) {
      id = `item-${Date.now().toString(36)}-${i}`;
    }
    seenIds.add(id);

    const category = String(raw.category || 'General').trim().slice(0, 60) || 'General';
    const rawPrice = Number(raw.priceKES);
    const priceKES = Number.isFinite(rawPrice) && rawPrice >= 0 ? roundMoney(rawPrice) : 0;
    const priceUnit = String(raw.priceUnit || 'per item').trim().slice(0, 40) || 'per item';
    const description = String(raw.description || '').trim().slice(0, 240);
    const available = raw.available !== false;

    const photos = [];
    if (Array.isArray(raw.photos)) {
      for (const p of raw.photos) {
        if (photos.length >= MAX_PHOTOS_PER_ITEM) break;
        const src = typeof p === 'string' ? p.trim() : String(p?.src || '').trim();
        if (!/^https?:\/\//i.test(src)) continue;
        const alt = typeof p === 'object' && p?.alt
          ? String(p.alt).trim().slice(0, 140)
          : `${name} photo`;
        photos.push({ src, alt });
      }
    }

    clean.push({
      id,
      category,
      name,
      priceKES,
      priceUnit,
      description,
      photos,
      available
    });

    if (clean.length >= MAX_BOOKING_ITEMS_PER_LISTING) break;
  }

  return clean;
}

function sanitizeOwnerPaymentConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    acceptsPayOnArrival: src.acceptsPayOnArrival !== false,
    acceptsPayAfterConfirm: src.acceptsPayAfterConfirm !== false,
    acceptsPayBefore: src.acceptsPayBefore !== false,
    paybillNumber: String(src.paybillNumber || '').trim().slice(0, 30),
    paybillAccount: String(src.paybillAccount || '').trim().slice(0, 60),
    tillNumber: String(src.tillNumber || '').trim().slice(0, 30),
    mpesaPhone: String(src.mpesaPhone || '').trim().slice(0, 30),
    accountName: String(src.accountName || '').trim().slice(0, 80),
    paymentNote: String(src.paymentNote || '').trim().slice(0, 240)
  };
}

function sanitizeOwnerBookingRules(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const customRules = Array.isArray(src.customRules)
    ? src.customRules.map(r => String(r || '').trim().slice(0, 180)).filter(Boolean).slice(0, 12)
    : [];

  return {
    advanceNotice: String(src.advanceNotice || '').trim().slice(0, 80),
    serviceMode: String(src.serviceMode || '').trim().slice(0, 80),
    cancellationPolicy: String(src.cancellationPolicy || '').trim().slice(0, 180),
    customRules
  };
}

function hasAnyRulesConfigured(rulesCfg) {
  if (!rulesCfg || typeof rulesCfg !== 'object') return false;
  return Boolean(
    rulesCfg.advanceNotice ||
    rulesCfg.serviceMode ||
    rulesCfg.cancellationPolicy ||
    (Array.isArray(rulesCfg.customRules) && rulesCfg.customRules.length > 0)
  );
}

function buildBookingSummary(formFields, nicheAnswers, selectedItems = [], estimatedTotalKES = 0) {
  const parts = [];

  if (Array.isArray(selectedItems) && selectedItems.length > 0) {
    const first = selectedItems[0];
    const qtyLabel = first.quantity > 1 ? `${first.quantity}x ` : '';
    const extraCount = selectedItems.length > 1 ? ` +${selectedItems.length - 1}` : '';
    const totalLabel = estimatedTotalKES > 0 ? ` KES ${Math.round(estimatedTotalKES)}` : '';
    parts.push(toGsm7(`${qtyLabel}${first.name}${extraCount}${totalLabel}`).slice(0, 42));
  }

  if (Array.isArray(formFields)) {
    for (const f of formFields) {
      const val = nicheAnswers ? nicheAnswers[f.fieldName] : null;
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        parts.push(toGsm7(String(val).trim()));
      }
      if (parts.length >= 2) break;
    }
  }
  if (parts.length === 0 && nicheAnswers && typeof nicheAnswers === 'object') {
    for (const v of Object.values(nicheAnswers)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        parts.push(toGsm7(String(v).trim()));
      }
      if (parts.length >= 2) break;
    }
  }
  return (parts.join(', ') || 'New request').slice(0, 60);
}

// ============================================
// MODULE FACTORY
// ============================================
module.exports = function createBookingWalletFunctions({
  functions,
  admin,
  callAI,
  isAdmin,
  isListingLocked,
  verifyListingOwnership
}) {
  const db = admin.firestore();
  const ADMIN_UID = 'HeFAnMcMYmezlygWylwOSga7OEv1';

  async function loadTargetDocument({ targetType, directoryId, listingId, businessId }) {
    if (targetType === 'business' || (!directoryId && businessId)) {
      const bId = String(businessId || '').trim();
      if (!bId) throw new Error('businessId is required.');
      const bRef = db.collection('businesses').doc(bId);
      const bDoc = await bRef.get();
      if (!bDoc.exists) return null;
      const bData = bDoc.data();
      return {
        targetType: 'business',
        targetKey: `biz_${bId}`,
        docRef: bRef,
        data: bData,
        target: bData,
        nicheSlug: (bData.nicheSlug || bData.niche || '').toLowerCase().trim(),
        nicheDisplay: bData.nicheDisplay || bData.niche || 'Business',
        locationDisplay: bData.locationDisplay || bData.location || 'Kenya'
      };
    }

    const dId = String(directoryId || '').trim();
    const lId = String(listingId || '').trim();
    if (!dId || !lId) throw new Error('directoryId and listingId are required.');

    const dRef = db.collection('directories').doc(dId);
    const dDoc = await dRef.get();
    if (!dDoc.exists) return null;
    const dData = dDoc.data();
    const listings = dData.listings || [];
    const idx = listings.findIndex(l => l.id === lId || l.slug === lId);
    if (idx === -1) return null;

    return {
      targetType: 'listing',
      targetKey: `dir_${dId}_${listings[idx].id || listings[idx].slug}`,
      docRef: dRef,
      data: dData,
      listings,
      listingIndex: idx,
      target: listings[idx],
      nicheSlug: (dData.nicheSlug || dData.niche || dData.directory || dId).toLowerCase().trim(),
      nicheDisplay: dData.nicheDisplay || dData.nicheSlug || 'Business',
      locationDisplay: dData.locationDisplay || dData.location || 'Kenya'
    };
  }

  async function generateAndPersistBookingForm({ nicheSlug, nicheName, locationDisplay, existingFields, forceRegenerate }) {
    const cleanSlug = String(nicheSlug || '').toLowerCase().trim();
    if (!cleanSlug) {
      return {
        bookingFormFields: GENERIC_FALLBACK_BOOKING_FIELDS,
        bookingCatalogTemplate: GENERIC_FALLBACK_CATALOG_TEMPLATE,
        fromCache: false
      };
    }

    const nicheRef = db.collection('nicheFields').doc(cleanSlug);
    const nicheDoc = await nicheRef.get();
    const existingData = nicheDoc.exists ? nicheDoc.data() : {};

    const hasCachedFields = !forceRegenerate && Array.isArray(existingData.bookingFormFields) && existingData.bookingFormFields.length > 0;
    const hasCachedCatalog = !forceRegenerate
      && existingData.bookingCatalogTemplate
      && Array.isArray(existingData.bookingCatalogTemplate.categories)
      && existingData.bookingCatalogTemplate.categories.length > 0
      && Array.isArray(existingData.bookingCatalogTemplate.suggestedRules)
      && existingData.bookingCatalogTemplate.suggestedRules.length > 0;

    if (hasCachedFields && hasCachedCatalog) {
      return {
        bookingFormFields: existingData.bookingFormFields,
        bookingCatalogTemplate: existingData.bookingCatalogTemplate,
        fromCache: true
      };
    }

    const fieldsContext = existingFields || existingData.fields || [];
    const updates = { nicheSlug: cleanSlug };

    let fields = existingData.bookingFormFields || GENERIC_FALLBACK_BOOKING_FIELDS;
    if (!hasCachedFields) {
      const prompt = `You are a UX and conversion expert designing a customer booking / inquiry form for a "${nicheName || cleanSlug}" business in ${locationDisplay || 'Kenya'}.

ALREADY COLLECTED ON BUSINESS PROFILE (for context only):
${JSON.stringify(fieldsContext)}

Generate 2 to 5 essential booking form fields that a CUSTOMER needs to fill out when clicking "Book Now".

STRICT RULES:
1. NEVER include customer name, phone number, email, special requests/notes — the system appends those automatically.
2. NEVER include price, cost, budget, or payment fields (this is a booking request, not a checkout).
3. NEVER include "Other" as the ONLY dropdown option.
4. Date questions MUST use inputType "date". Time questions MUST use inputType "time".
5. Allowed inputType values ONLY: "text", "number", "date", "time", "dropdown", "textarea".
6. Minimum 1 field, maximum 6 fields. Keep it fast and mobile-friendly for Kenyan customers.
7. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.

Output ONLY valid JSON array:
[
  {
    "fieldName": "camelCaseName",
    "label": "Human Readable Label",
    "inputType": "date",
    "required": true,
    "options": [],
    "min": null,
    "max": null
  }
]`;

      fields = GENERIC_FALLBACK_BOOKING_FIELDS;
      try {
        const text = await callAI(prompt, true);
        const jsonMatch = text.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          fields = sanitizeBookingFormFields(parsed);
        }
      } catch (err) {
        console.warn('AI booking form generation failed, using fallback:', err.message);
      }

      updates.bookingFormFields = fields;
      updates.bookingFormGeneratedAt = new Date().toISOString();
    }

    let catalogTemplate = existingData.bookingCatalogTemplate || GENERIC_FALLBACK_CATALOG_TEMPLATE;
    if (!hasCachedCatalog) {
      const catalogPrompt = `You are a Kenyan hospitality & local business UX architect designing a visual "Prices, Menu & Bookable Items" catalog AND helpful booking rules for a "${nicheName || cleanSlug}" business in ${locationDisplay || 'Kenya'}.

Business owners will use these categories, examples, and rule templates to list their real items, meals, rooms, or services with prices in KES and up to 3 photos per item.

Examples:
- Hotel / Restaurant: categories ["Meals & Dishes", "Drinks & Snacks", "Rooms & Suites", "Conference & Events"], unitOptions ["per plate", "per person", "per night", "per day"], sample item "Plate of Mchele & Beans" (KES 250, per plate), suggestedRules ["Orders take 30-45 minutes to prepare fresh.", "Please wait for our confirmation before coming for pickup or delivery.", "Payment can be made on delivery/arrival or via M-Pesa after confirmation."].
- Guesthouse: categories ["Standard Rooms", "Deluxe & Family Rooms", "Meals & Breakfast"], unitOptions ["per night", "per plate"], sample item "Standard Single Room" (KES 2500, per night), suggestedRules ["Check-in is from 2:00 PM and check-out is 10:00 AM.", "Original National ID or Passport is required upon arrival.", "Booking is confirmed once we verify room availability."].

Generate the ideal template for "${nicheName || cleanSlug}" in Kenya:
1. sectionTitle: Clean customer-facing heading (max 5 words).
2. itemLabel: What a single entry is called (e.g. "Dish / Room", "Room Type", "Service / Package").
3. categories: 3 to 5 clear categories customers browse for this niche.
4. unitOptions: 3 to 6 Kenyan price units relevant to this niche.
5. sampleItems: 2 to 4 realistic Kenyan example items with realistic KES prices.
6. suggestedRules: 3 to 5 practical, polite Kenyan business booking rules/conditions for this niche.
7. LOCATION CLARITY: If the location name is "Hindi", it refers to the town of Hindi in Lamu County, Kenya. ALWAYS write in English, never in the Hindi language.

Output ONLY valid JSON object:
{
  "sectionTitle": "...",
  "itemLabel": "...",
  "categories": ["..."],
  "unitOptions": ["..."],
  "sampleItems": [
    {
      "category": "...",
      "name": "...",
      "suggestedPriceKES": 500,
      "priceUnit": "...",
      "description": "..."
    }
  ],
  "suggestedRules": ["...", "..."]
}`;

      catalogTemplate = GENERIC_FALLBACK_CATALOG_TEMPLATE;
      try {
        const catText = await callAI(catalogPrompt, true);
        const catMatch = catText.match(/\{[\s\S]*\}/);
        if (catMatch) {
          const parsedCat = JSON.parse(catMatch[0]);
          catalogTemplate = sanitizeCatalogTemplate(parsedCat);
        }
      } catch (err) {
        console.warn('AI booking catalog template generation failed, using fallback:', err.message);
      }

      updates.bookingCatalogTemplate = catalogTemplate;
      updates.bookingCatalogGeneratedAt = new Date().toISOString();
    }

    await nicheRef.set(updates, { merge: true });

    return {
      bookingFormFields: fields,
      bookingCatalogTemplate: catalogTemplate,
      fromCache: hasCachedFields && hasCachedCatalog
    };
  }

  const getOrGenerateBookingForm = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');

    const { nicheSlug, nicheName, locationDisplay, existingFields, forceRegenerate } = data || {};
    if (!nicheSlug) {
      throw new functions.https.HttpsError('invalid-argument', 'nicheSlug is required.');
    }

    if (forceRegenerate && !isAdmin(context)) {
      throw new functions.https.HttpsError('permission-denied', 'Only Admin can regenerate niche booking forms.');
    }

    try {
      return await generateAndPersistBookingForm({
        nicheSlug,
        nicheName,
        locationDisplay,
        existingFields,
        forceRegenerate: Boolean(forceRegenerate)
      });
    } catch (err) {
      throw new functions.https.HttpsError('internal', err.message);
    }
  });

  const saveListingBookingItems = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');

    const {
      targetType = 'listing',
      directoryId,
      listingId,
      businessId,
      bookingItems,
      bookingPageIntro,
      bookingPaymentConfig,
      bookingRulesConfig,
      bookingsEnabled
    } = data || {};

    const loaded = await loadTargetDocument({ targetType, directoryId, listingId, businessId });
    if (!loaded || !loaded.target) {
      throw new functions.https.HttpsError('not-found', 'Listing not found.');
    }

    if (
      !isAdmin(context) &&
      loaded.target.ownerUid !== context.auth.uid &&
      !(loaded.target.coOwnerUids || []).includes(context.auth.uid)
    ) {
      throw new functions.https.HttpsError('permission-denied', 'You do not own this listing.');
    }

    const cleanItems = bookingItems !== undefined
      ? sanitizeOwnerBookingItems(bookingItems)
      : sanitizeOwnerBookingItems(loaded.target.bookingItems || []);

    const cleanIntro = bookingPageIntro !== undefined
      ? String(bookingPageIntro || '').trim().slice(0, 240)
      : (loaded.target.bookingPageIntro || '');

    const cleanPaymentCfg = bookingPaymentConfig !== undefined
      ? sanitizeOwnerPaymentConfig(bookingPaymentConfig)
      : sanitizeOwnerPaymentConfig(loaded.target.bookingPaymentConfig);

    const cleanRulesCfg = bookingRulesConfig !== undefined
      ? sanitizeOwnerBookingRules(bookingRulesConfig)
      : sanitizeOwnerBookingRules(loaded.target.bookingRulesConfig);

    const nextEnabled = typeof bookingsEnabled === 'boolean'
      ? bookingsEnabled
      : Boolean(loaded.target.bookingsEnabled);

    const nowIso = new Date().toISOString();

    if (loaded.targetType === 'business') {
      await loaded.docRef.update({
        bookingItems: cleanItems,
        bookingPageIntro: cleanIntro,
        bookingPaymentConfig: cleanPaymentCfg,
        bookingRulesConfig: cleanRulesCfg,
        bookingsEnabled: nextEnabled,
        bookingCatalogUpdatedAt: nowIso,
        lastEditedAt: nowIso
      });
    } else {
      const updatedListings = [...loaded.listings];
      updatedListings[loaded.listingIndex] = {
        ...loaded.target,
        bookingItems: cleanItems,
        bookingPageIntro: cleanIntro,
        bookingPaymentConfig: cleanPaymentCfg,
        bookingRulesConfig: cleanRulesCfg,
        bookingsEnabled: nextEnabled,
        bookingCatalogUpdatedAt: nowIso,
        lastEditedAt: nowIso
      };
      await loaded.docRef.update({ listings: updatedListings, lastEditedAt: nowIso });
    }

    let formRes = {
      bookingFormFields: GENERIC_FALLBACK_BOOKING_FIELDS,
      bookingCatalogTemplate: GENERIC_FALLBACK_CATALOG_TEMPLATE
    };
    if (nextEnabled && loaded.nicheSlug) {
      formRes = await generateAndPersistBookingForm({
        nicheSlug: loaded.nicheSlug,
        nicheName: loaded.nicheDisplay,
        locationDisplay: loaded.locationDisplay,
        forceRegenerate: false
      });
    }

    return {
      success: true,
      itemCount: cleanItems.length,
      bookingItems: cleanItems,
      bookingPageIntro: cleanIntro,
      bookingPaymentConfig: cleanPaymentCfg,
      bookingRulesConfig: cleanRulesCfg,
      bookingsEnabled: nextEnabled,
      bookingFormFields: formRes.bookingFormFields,
      bookingCatalogTemplate: formRes.bookingCatalogTemplate
    };
  });

  const getBookingChallenge = functions.https.onRequest((req, res) => {
    cors(req, res, () => {
      const a = Math.floor(Math.random() * 8) + 2;
      const b = Math.floor(Math.random() * 9) + 1;
      const ts = Date.now();
      const nonce = crypto.randomBytes(6).toString('hex');
      const answer = String(a + b);

      const secret = getChallengeSecret(functions, ADMIN_UID);
      const token = crypto
        .createHmac('sha256', secret)
        .update(`${nonce}|${ts}|${answer}`)
        .digest('hex');

      res.status(200).json({
        success: true,
        challengeId: nonce,
        ts,
        token,
        question: `What is ${a} + ${b}?`
      });
    });
  });

  const submitBooking = functions.runWith({ timeoutSeconds: 120 }).https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed.' });
      }

      try {
        const body = req.body || {};
        const {
          targetType = 'listing',
          directoryId,
          listingId,
          businessId,
          customerName,
          customerPhone,
          customerEmail,
          notes,
          nicheAnswers,
          selectedItems,
          paymentPreference = 'pay_on_arrival',
          customerMpesaCode = '',
          acceptedRules = false,
          challengeId,
          challengeTs,
          challengeToken,
          challengeAnswer,
          honeypot
        } = body;

        if (honeypot && String(honeypot).trim() !== '') {
          return res.status(400).json({ success: false, error: 'Invalid submission.' });
        }

        const nowMs = Date.now();
        const tsNum = Number(challengeTs);
        if (!challengeId || !challengeToken || !Number.isFinite(tsNum)) {
          return res.status(400).json({ success: false, error: 'Security check missing. Please refresh and try again.' });
        }
        if (nowMs - tsNum > CHALLENGE_MAX_AGE_MS) {
          return res.status(400).json({ success: false, error: 'Security question expired. Please try again.' });
        }
        if (nowMs - tsNum < CHALLENGE_MIN_FILL_MS) {
          return res.status(400).json({ success: false, error: 'Please wait a moment before submitting.' });
        }

        const secret = getChallengeSecret(functions, ADMIN_UID);
        const expectedToken = crypto
          .createHmac('sha256', secret)
          .update(`${challengeId}|${tsNum}|${String(challengeAnswer || '').trim()}`)
          .digest('hex');

        if (expectedToken !== challengeToken) {
          return res.status(400).json({ success: false, error: 'Incorrect math answer. Please check and try again.' });
        }

        const cleanName = String(customerName || '').trim();
        if (cleanName.length < 2 || cleanName.length > 80) {
          return res.status(400).json({ success: false, error: 'Please enter your full name.' });
        }

        const phoneObj = normalizeKenyaPhone(customerPhone);
        if (!phoneObj) {
          return res.status(400).json({
            success: false,
            error: 'Please enter a valid Kenyan phone number (e.g. 0712 345 678 or 0110 345 678).'
          });
        }

        const cleanEmail = String(customerEmail || '').trim();
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
        }

        const cleanNotes = String(notes || '').trim().slice(0, 500);

        const loaded = await loadTargetDocument({ targetType, directoryId, listingId, businessId });
        if (!loaded || !loaded.target) {
          return res.status(404).json({ success: false, error: 'Business listing not found.' });
        }

        const target = loaded.target;
        if (!target.ownerUid || target.verified !== true) {
          return res.status(403).json({ success: false, error: 'Bookings are only available for claimed businesses.' });
        }
        if (target.bookingsEnabled !== true) {
          return res.status(403).json({ success: false, error: 'This business is not accepting online bookings right now.' });
        }
        if (isListingLocked(target, new Date())) {
          return res.status(403).json({ success: false, error: 'Bookings are temporarily unavailable for this listing.' });
        }

        // Check rules agreement if owner configured booking rules (payment is NEVER mandatory!)
        const rulesCfg = sanitizeOwnerBookingRules(target.bookingRulesConfig);
        if (hasAnyRulesConfigured(rulesCfg) && acceptedRules !== true) {
          return res.status(400).json({
            success: false,
            error: 'Please tick the checkbox confirming you have read the business booking rules.'
          });
        }

        const allowedPrefs = new Set(['pay_on_arrival', 'pay_after_confirm', 'paid_now']);
        const cleanPayPref = allowedPrefs.has(paymentPreference) ? paymentPreference : 'pay_on_arrival';
        const cleanMpesaCode = String(customerMpesaCode || '').trim().toUpperCase().slice(0, 40);

        const rawIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
        const ipHash = crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 20);
        const limitDocId = `${ipHash}_${loaded.targetKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const limitRef = db.collection('bookingRateLimits').doc(limitDocId);
        const limitDoc = await limitRef.get();

        if (limitDoc.exists) {
          const lastAt = Number(limitDoc.data().lastBookingAtMs || 0);
          if (nowMs - lastAt < RATE_LIMIT_MS) {
            const minsLeft = Math.ceil((RATE_LIMIT_MS - (nowMs - lastAt)) / 60000);
            return res.status(429).json({
              success: false,
              error: `You already sent a booking request here. Please wait ${minsLeft} minute(s) before booking again.`
            });
          }
        }

        let formFields = GENERIC_FALLBACK_BOOKING_FIELDS;
        if (loaded.nicheSlug) {
          const nfDoc = await db.collection('nicheFields').doc(loaded.nicheSlug).get();
          if (nfDoc.exists && Array.isArray(nfDoc.data().bookingFormFields) && nfDoc.data().bookingFormFields.length > 0) {
            formFields = nfDoc.data().bookingFormFields;
          }
        }

        const sanitizedAnswers = {};
        const todayStr = getEatTodayDateString();
        const dateValues = [];

        for (const field of formFields) {
          const rawVal = nicheAnswers && nicheAnswers[field.fieldName] !== undefined
            ? String(nicheAnswers[field.fieldName]).trim()
            : '';

          if (field.required && !rawVal) {
            return res.status(400).json({ success: false, error: `Please fill in "${field.label}".` });
          }

          if (rawVal) {
            if (field.inputType === 'date') {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(rawVal)) {
                return res.status(400).json({ success: false, error: `Invalid date for "${field.label}".` });
              }
              if (rawVal < todayStr) {
                return res.status(400).json({ success: false, error: `"${field.label}" cannot be in the past.` });
              }
              dateValues.push({ label: field.label, value: rawVal });
            } else if (field.inputType === 'number') {
              const nVal = Number(rawVal);
              if (!Number.isFinite(nVal)) {
                return res.status(400).json({ success: false, error: `"${field.label}" must be a number.` });
              }
              if (field.min !== null && field.min !== undefined && nVal < field.min) {
                return res.status(400).json({ success: false, error: `"${field.label}" must be at least ${field.min}.` });
              }
              if (field.max !== null && field.max !== undefined && nVal > field.max) {
                return res.status(400).json({ success: false, error: `"${field.label}" cannot exceed ${field.max}.` });
              }
            }
            sanitizedAnswers[field.fieldName] = rawVal.slice(0, 300);
          }
        }

        if (dateValues.length >= 2 && dateValues[1].value < dateValues[0].value) {
          return res.status(400).json({
            success: false,
            error: `"${dateValues[1].label}" cannot be earlier than "${dateValues[0].label}".`
          });
        }

        const catalogMap = new Map();
        if (Array.isArray(target.bookingItems)) {
          for (const catItem of target.bookingItems) {
            if (catItem && catItem.id && catItem.available !== false) {
              catalogMap.set(String(catItem.id), catItem);
            }
          }
        }

        const validatedItems = [];
        let estimatedTotalKES = 0;
        if (Array.isArray(selectedItems) && selectedItems.length > 0) {
          const seenSelected = new Set();
          for (const entry of selectedItems.slice(0, 20)) {
            if (!entry || typeof entry !== 'object') continue;
            const itemId = String(entry.id || '').trim();
            if (!itemId || seenSelected.has(itemId)) continue;
            const serverItem = catalogMap.get(itemId);
            if (!serverItem) {
              return res.status(400).json({
                success: false,
                error: 'One of the selected items is no longer available. Please refresh the page and try again.'
              });
            }
            seenSelected.add(itemId);
            const qty = Math.min(99, Math.max(1, Math.floor(Number(entry.quantity) || 1)));
            const unitPrice = roundMoney(serverItem.priceKES || 0);
            const lineTotal = roundMoney(unitPrice * qty);
            estimatedTotalKES = roundMoney(estimatedTotalKES + lineTotal);

            validatedItems.push({
              id: serverItem.id,
              name: serverItem.name,
              category: serverItem.category || 'General',
              priceKES: unitPrice,
              priceUnit: serverItem.priceUnit || 'per item',
              quantity: qty,
              lineTotalKES: lineTotal,
              photo: Array.isArray(serverItem.photos) && serverItem.photos[0] ? serverItem.photos[0].src : ''
            });
          }
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const expiresAtIso = new Date(nowMs + TRACKING_WINDOW_MS).toISOString();
        const randNum = Math.floor(1000 + Math.random() * 9000);
        const bookingRef = `BK-${now.getFullYear()}-${randNum}`;
        const summaryLine = buildBookingSummary(formFields, sanitizedAnswers, validatedItems, estimatedTotalKES);
        const ownerPhoneObj = normalizeKenyaPhone(target.phone || target.whatsapp || '');
        const ownerWhatsappObj = normalizeKenyaPhone(target.whatsapp || target.phone || '');
        const paymentCfg = sanitizeOwnerPaymentConfig(target.bookingPaymentConfig);

        const bookingDocData = {
          bookingRef,
          targetType: loaded.targetType,
          directoryId: loaded.targetType === 'listing' ? directoryId : null,
          listingId: loaded.targetType === 'listing' ? (target.id || target.slug) : null,
          listingSlug: target.slug || '',
          businessId: loaded.targetType === 'business' ? businessId : null,
          businessName: target.name || 'Business',
          nicheSlug: loaded.nicheSlug || '',
          nicheDisplay: loaded.nicheDisplay || '',
          ownerUid: target.ownerUid,
          ownerPhone: ownerPhoneObj ? ownerPhoneObj.e164 : '',
          ownerPhoneDisplay: ownerPhoneObj ? ownerPhoneObj.display : (target.phoneDisplay || target.phone || ''),
          ownerWhatsapp: ownerWhatsappObj ? ownerWhatsappObj.e164 : '',
          customerName: cleanName,
          customerPhone: phoneObj.e164,
          customerPhoneDisplay: phoneObj.display,
          customerEmail: cleanEmail,
          notes: cleanNotes,
          nicheAnswers: sanitizedAnswers,
          selectedItems: validatedItems,
          estimatedTotalKES,
          paymentPreference: cleanPayPref,
          customerMpesaCode: cleanMpesaCode,
          acceptedRules: Boolean(acceptedRules),
          ownerPaymentConfig: paymentCfg,
          formSchemaSnapshot: formFields,
          summaryLine,
          status: 'pending',
          smsOwnerStatus: 'pending',
          smsCustomerStatus: 'not_sent',
          createdAt: nowIso,
          updatedAt: nowIso
        };

        const createdBookingRef = await db.collection('bookings').add(bookingDocData);
        const trackingToken = signBookingTrackingToken(secret, createdBookingRef.id, bookingRef);
        await limitRef.set({ lastBookingAtMs: nowMs, updatedAt: nowIso });

        let smsResult = { sent: false, status: 'no_owner_phone' };
        if (ownerPhoneObj) {
          const shortOwnerName = toGsm7(cleanName).slice(0, 24);
          const shortSummary = toGsm7(summaryLine).slice(0, 52);
          const smsMsg = `KEDIRECT: New booking from ${shortOwnerName} (${phoneObj.display}) - ${shortSummary}. Confirm: owners.kedirectory.co.ke`;

          smsResult = await chargeWalletAndSendSms({
            db,
            functions,
            ownerUid: target.ownerUid,
            toPhoneE164: ownerPhoneObj.e164,
            message: smsMsg,
            txDescription: `New booking SMS to you (${bookingRef})`,
            refId: bookingRef,
            bookingId: createdBookingRef.id,
            allowLowWalletAlert: true
          });
        }

        await createdBookingRef.update({
          smsOwnerStatus: smsResult.status,
          smsOwnerMessageId: smsResult.messageId || null,
          updatedAt: new Date().toISOString()
        });

        return res.status(200).json({
          success: true,
          bookingId: createdBookingRef.id,
          bookingRef,
          trackingToken,
          expiresAt: expiresAtIso,
          selectedItems: validatedItems,
          estimatedTotalKES,
          paymentPreference: cleanPayPref,
          customerMpesaCode: cleanMpesaCode,
          ownerPhoneDisplay: bookingDocData.ownerPhoneDisplay,
          ownerWhatsapp: bookingDocData.ownerWhatsapp,
          ownerPaymentConfig: paymentCfg,
          smsSentToOwner: smsResult.sent,
          smsStatus: smsResult.status,
          businessName: target.name || 'this business',
          message: `Request sent to ${target.name}! Please wait for the business owner to confirm your booking (Booking Ref: ${bookingRef}). Your booking is saved here for 30 days so you can check updates or follow up anytime.`
        });
      } catch (err) {
        console.error('submitBooking error:', err);
        return res.status(500).json({ success: false, error: 'Failed to submit booking. Please try again.' });
      }
    });
  });

  // Public 30-day Booking Status & Follow-up Checker (HMAC-token verified, zero PII leak)
  const checkBookingStatus = functions.https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed.' });
      }

      try {
        const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 20) : [];
        if (items.length === 0) {
          return res.status(200).json({ success: true, bookings: [] });
        }

        const secret = getChallengeSecret(functions, ADMIN_UID);
        const cutoffMs = Date.now() - TRACKING_WINDOW_MS;
        const results = [];

        for (const entry of items) {
          const bookingId = String(entry?.bookingId || '').trim();
          const bookingRef = String(entry?.bookingRef || '').trim();
          const trackingToken = String(entry?.trackingToken || '').trim();
          if (!bookingId || !bookingRef || !trackingToken) continue;

          const expected = signBookingTrackingToken(secret, bookingId, bookingRef);
          if (trackingToken !== expected) continue;

          const doc = await db.collection('bookings').doc(bookingId).get();
          if (!doc.exists) continue;
          const b = doc.data();
          if (b.bookingRef !== bookingRef) continue;

          const createdMs = new Date(b.createdAt || 0).getTime();
          if (Number.isFinite(createdMs) && createdMs < cutoffMs) continue;

          results.push({
            bookingId: doc.id,
            bookingRef: b.bookingRef,
            status: b.status || 'pending',
            declineReason: b.declineReason || '',
            cancelReason: b.cancelReason || '',
            businessName: b.businessName || '',
            ownerPhoneDisplay: b.ownerPhoneDisplay || '',
            ownerWhatsapp: b.ownerWhatsapp || '',
            summaryLine: b.summaryLine || '',
            selectedItems: Array.isArray(b.selectedItems) ? b.selectedItems : [],
            estimatedTotalKES: Number(b.estimatedTotalKES) || 0,
            paymentPreference: b.paymentPreference || 'pay_on_arrival',
            customerMpesaCode: b.customerMpesaCode || '',
            ownerPaymentConfig: b.ownerPaymentConfig || null,
            respondedAt: b.respondedAt || null,
            createdAt: b.createdAt || null,
            updatedAt: b.updatedAt || null
          });
        }

        return res.status(200).json({ success: true, bookings: results });
      } catch (err) {
        console.error('checkBookingStatus error:', err);
        return res.status(500).json({ success: false, error: 'Could not check booking status.' });
      }
    });
  });

  const toggleListingBookings = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');

    const { targetType = 'listing', directoryId, listingId, businessId, enabled } = data || {};
    if (typeof enabled !== 'boolean') {
      throw new functions.https.HttpsError('invalid-argument', 'Boolean enabled is required.');
    }

    const loaded = await loadTargetDocument({ targetType, directoryId, listingId, businessId });
    if (!loaded || !loaded.target) {
      throw new functions.https.HttpsError('not-found', 'Listing not found.');
    }

    if (!isAdmin(context) && loaded.target.ownerUid !== context.auth.uid && !(loaded.target.coOwnerUids || []).includes(context.auth.uid)) {
      throw new functions.https.HttpsError('permission-denied', 'You do not own this listing.');
    }

    const nowIso = new Date().toISOString();

    if (loaded.targetType === 'business') {
      await loaded.docRef.update({
        bookingsEnabled: enabled,
        lastEditedAt: nowIso
      });
    } else {
      const updatedListings = [...loaded.listings];
      updatedListings[loaded.listingIndex] = {
        ...loaded.target,
        bookingsEnabled: enabled,
        lastEditedAt: nowIso
      };
      await loaded.docRef.update({ listings: updatedListings, lastEditedAt: nowIso });
    }

    let formRes = {
      bookingFormFields: GENERIC_FALLBACK_BOOKING_FIELDS,
      bookingCatalogTemplate: GENERIC_FALLBACK_CATALOG_TEMPLATE,
      fromCache: true
    };
    if (enabled && loaded.nicheSlug) {
      formRes = await generateAndPersistBookingForm({
        nicheSlug: loaded.nicheSlug,
        nicheName: loaded.nicheDisplay,
        locationDisplay: loaded.locationDisplay,
        forceRegenerate: false
      });
    }

    return {
      success: true,
      bookingsEnabled: enabled,
      bookingFormFields: formRes.bookingFormFields,
      bookingCatalogTemplate: formRes.bookingCatalogTemplate
    };
  });

  const ownerRespondBooking = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');

    const { bookingId, action, declineReason = '', skipSms = false } = data || {};
    if (!bookingId || !['confirm', 'decline', 'complete'].includes(action)) {
      throw new functions.https.HttpsError('invalid-argument', 'bookingId and valid action (confirm|decline|complete) are required.');
    }

    const bRef = db.collection('bookings').doc(bookingId);
    const bDoc = await bRef.get();
    if (!bDoc.exists) throw new functions.https.HttpsError('not-found', 'Booking not found.');

    const b = bDoc.data();
    if (!isAdmin(context) && b.ownerUid !== context.auth.uid) {
      throw new functions.https.HttpsError('permission-denied', 'You do not own this booking.');
    }

    const nowIso = new Date().toISOString();

    if (action === 'complete') {
      await bRef.update({
        status: 'completed',
        completedAt: nowIso,
        updatedAt: nowIso
      });
      return { success: true, status: 'completed', smsSent: false };
    }

    const newStatus = action === 'confirm' ? 'confirmed' : 'declined';
    let smsStatus = 'skipped';
    let smsSent = false;

    if (!skipSms) {
      const cfg = getSmsConfig(functions);
      if (cfg.configured) {
        const wDoc = await db.collection('wallets').doc(b.ownerUid).get();
        const wBal = wDoc.exists ? roundMoney(wDoc.data().balanceKES) : 0;
        const smsPrice = wDoc.exists && Number(wDoc.data().smsPriceKES) > 0
          ? roundMoney(wDoc.data().smsPriceKES)
          : DEFAULT_SMS_PRICE_KES;

        if (wBal < smsPrice) {
          return {
            success: false,
            needsTopUp: true,
            balanceKES: wBal,
            smsPriceKES: smsPrice,
            message: `Your SMS wallet balance (KES ${wBal.toFixed(2)}) is too low to send a customer SMS (KES ${smsPrice.toFixed(2)}).`
          };
        }

        const bizShort = toGsm7(b.businessName).slice(0, 35);
        const sumShort = toGsm7(b.summaryLine).slice(0, 48);
        const ownerTel = b.ownerPhoneDisplay || b.ownerPhone || 'the business';

        const msg = action === 'confirm'
          ? `Confirmed: ${bizShort} accepted your booking (${sumShort}). Contact: ${ownerTel} - Kedirectory`
          : `Update: ${bizShort} cannot accept your booking (${sumShort}). Call ${ownerTel} or try another date.`;

        const smsRes = await chargeWalletAndSendSms({
          db,
          functions,
          ownerUid: b.ownerUid,
          toPhoneE164: b.customerPhone,
          message: msg,
          txDescription: `Booking ${newStatus} SMS to ${b.customerPhoneDisplay || b.customerPhone} (${b.bookingRef})`,
          refId: b.bookingRef,
          bookingId,
          allowLowWalletAlert: false
        });

        smsStatus = smsRes.status;
        smsSent = smsRes.sent;
      } else {
        smsStatus = 'dry_run_no_key';
      }
    }

    await bRef.update({
      status: newStatus,
      declineReason: action === 'decline' ? String(declineReason || '').trim().slice(0, 200) : '',
      smsCustomerStatus: smsStatus,
      respondedAt: nowIso,
      updatedAt: nowIso
    });

    return {
      success: true,
      status: newStatus,
      smsSent,
      smsStatus
    };
  });

  const submitWalletTopUp = functions.https.onCall(async (data, context) => {
    if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required.');

    const amountKES = roundMoney(data?.amountKES);
    const mpesaReference = String(data?.mpesaReference || '').trim().toUpperCase().slice(0, 40);

    if (!Number.isFinite(amountKES) || amountKES < 10 || amountKES > 50000) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter a valid top-up amount (KES 10 - KES 50,000).');
    }
    if (!mpesaReference || mpesaReference.length < 4) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter your M-Pesa confirmation code.');
    }

    const nowIso = new Date().toISOString();
    const ownerUid = context.auth.uid;
    const ownerEmail = (context.auth.token && context.auth.token.email) || '';

    const walletRef = db.collection('wallets').doc(ownerUid);
    const walletDoc = await walletRef.get();
    if (!walletDoc.exists) {
      await walletRef.set({
        ownerUid,
        ownerEmail,
        balanceKES: 0,
        smsPriceKES: DEFAULT_SMS_PRICE_KES,
        smsSentThisMonth: 0,
        monthKey: nowIso.slice(0, 7),
        lowWalletAlertSent: false,
        createdAt: nowIso,
        updatedAt: nowIso
      });
    }

    const created = await db.collection('walletTopUpRequests').add({
      ownerUid,
      ownerEmail,
      amountKES,
      mpesaReference,
      status: 'pending',
      createdAt: nowIso,
      approvedAt: null,
      approvedBy: null,
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null
    });

    return {
      success: true,
      requestId: created.id,
      amountKES,
      message: 'Top-up notification submitted! Your SMS wallet will be credited once verified.'
    };
  });

  const adminGetWalletTopUps = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const [topUpSnap, walletsSnap] = await Promise.all([
      db.collection('walletTopUpRequests').orderBy('createdAt', 'desc').limit(100).get(),
      db.collection('wallets').limit(200).get()
    ]);

    const walletsMap = {};
    const wallets = [];
    walletsSnap.forEach(doc => {
      const w = { id: doc.id, ...doc.data() };
      walletsMap[doc.id] = w;
      wallets.push(w);
    });

    const requests = [];
    topUpSnap.forEach(doc => {
      const r = doc.data();
      const w = walletsMap[r.ownerUid] || {};
      requests.push({
        id: doc.id,
        ...r,
        currentBalanceKES: roundMoney(w.balanceKES || 0),
        smsPriceKES: Number(w.smsPriceKES) > 0 ? Number(w.smsPriceKES) : DEFAULT_SMS_PRICE_KES
      });
    });

    return { success: true, requests, wallets };
  });

  const adminHandleWalletTopUp = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const { requestId, action, rejectionReason = '' } = data || {};
    if (!requestId || !['approve', 'reject'].includes(action)) {
      throw new functions.https.HttpsError('invalid-argument', 'requestId and action (approve|reject) are required.');
    }

    const reqRef = db.collection('walletTopUpRequests').doc(requestId);
    const nowIso = new Date().toISOString();
    const adminActor = (context.auth.token && context.auth.token.email) || context.auth.uid;

    if (action === 'reject') {
      const reqDoc = await reqRef.get();
      if (!reqDoc.exists) throw new functions.https.HttpsError('not-found', 'Top-up request not found.');
      if (reqDoc.data().status !== 'pending') {
        throw new functions.https.HttpsError('failed-precondition', 'Top-up request already processed.');
      }
      await reqRef.update({
        status: 'rejected',
        rejectedAt: nowIso,
        rejectedBy: adminActor,
        rejectionReason: String(rejectionReason || '').trim()
      });
      return { success: true, status: 'rejected' };
    }

    const newBalance = await db.runTransaction(async (t) => {
      const reqDoc = await t.get(reqRef);
      if (!reqDoc.exists) throw new functions.https.HttpsError('not-found', 'Top-up request not found.');
      const reqData = reqDoc.data();
      if (reqData.status !== 'pending') {
        throw new functions.https.HttpsError('failed-precondition', 'Top-up request already processed.');
      }

      const walletRef = db.collection('wallets').doc(reqData.ownerUid);
      const wDoc = await t.get(walletRef);
      const wData = wDoc.exists ? wDoc.data() : {
        ownerUid: reqData.ownerUid,
        ownerEmail: reqData.ownerEmail || '',
        balanceKES: 0,
        smsPriceKES: DEFAULT_SMS_PRICE_KES,
        smsSentThisMonth: 0,
        monthKey: nowIso.slice(0, 7),
        createdAt: nowIso
      };

      const creditAmt = roundMoney(reqData.amountKES);
      const updatedBal = roundMoney((Number(wData.balanceKES) || 0) + creditAmt);

      t.set(walletRef, {
        ownerUid: reqData.ownerUid,
        ownerEmail: wData.ownerEmail || reqData.ownerEmail || '',
        balanceKES: updatedBal,
        smsPriceKES: Number(wData.smsPriceKES) > 0 ? Number(wData.smsPriceKES) : DEFAULT_SMS_PRICE_KES,
        lowWalletAlertSent: false,
        lastTopUpAt: nowIso,
        updatedAt: nowIso,
        createdAt: wData.createdAt || nowIso
      }, { merge: true });

      const txRef = db.collection('walletTransactions').doc();
      t.set(txRef, {
        ownerUid: reqData.ownerUid,
        type: 'credit',
        amountKES: creditAmt,
        balanceAfterKES: updatedBal,
        description: `Wallet top-up approved (M-Pesa: ${reqData.mpesaReference || 'N/A'})`,
        refId: reqData.mpesaReference || requestId,
        createdAt: nowIso
      });

      t.update(reqRef, {
        status: 'approved',
        approvedAt: nowIso,
        approvedBy: adminActor
      });

      return updatedBal;
    });

    return { success: true, status: 'approved', balanceKES: newBalance };
  });

  const adminAdjustWallet = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const { ownerUid, ownerEmail = '', amountKES = 0, mode = 'credit', reason = '', smsPriceKES } = data || {};
    if (!ownerUid) throw new functions.https.HttpsError('invalid-argument', 'ownerUid is required.');

    const amt = roundMoney(amountKES);
    if (amt < 0) throw new functions.https.HttpsError('invalid-argument', 'amountKES cannot be negative.');
    if (amt === 0 && smsPriceKES === undefined) {
      throw new functions.https.HttpsError('invalid-argument', 'Provide an adjustment amount or SMS price.');
    }

    const nowIso = new Date().toISOString();
    const walletRef = db.collection('wallets').doc(ownerUid);

    const finalBal = await db.runTransaction(async (t) => {
      const wDoc = await t.get(walletRef);
      const wData = wDoc.exists ? wDoc.data() : {
        ownerUid,
        ownerEmail,
        balanceKES: 0,
        smsPriceKES: DEFAULT_SMS_PRICE_KES,
        smsSentThisMonth: 0,
        monthKey: nowIso.slice(0, 7),
        createdAt: nowIso
      };

      let updatedBal = roundMoney(wData.balanceKES || 0);
      if (amt > 0) {
        updatedBal = mode === 'debit'
          ? Math.max(0, roundMoney(updatedBal - amt))
          : roundMoney(updatedBal + amt);
      }

      const nextPrice = smsPriceKES !== undefined && Number(smsPriceKES) > 0
        ? roundMoney(smsPriceKES)
        : (Number(wData.smsPriceKES) > 0 ? Number(wData.smsPriceKES) : DEFAULT_SMS_PRICE_KES);

      t.set(walletRef, {
        ownerUid,
        ownerEmail: wData.ownerEmail || ownerEmail || '',
        balanceKES: updatedBal,
        smsPriceKES: nextPrice,
        lowWalletAlertSent: mode === 'credit' && amt > 0 ? false : Boolean(wData.lowWalletAlertSent),
        updatedAt: nowIso,
        createdAt: wData.createdAt || nowIso
      }, { merge: true });

      if (amt > 0) {
        const txRef = db.collection('walletTransactions').doc();
        t.set(txRef, {
          ownerUid,
          type: mode === 'debit' ? 'debit' : 'credit',
          amountKES: amt,
          balanceAfterKES: updatedBal,
          description: String(reason || (mode === 'debit' ? 'Admin adjustment (debit)' : 'Bonus / Admin wallet credit')).trim(),
          refId: 'ADMIN-ADJ',
          createdAt: nowIso
        });
      }

      return updatedBal;
    });

    return { success: true, balanceKES: finalBal };
  });

  const adminGetBookings = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const snap = await db.collection('bookings').orderBy('createdAt', 'desc').limit(200).get();
    const bookings = [];
    snap.forEach(doc => bookings.push({ id: doc.id, ...doc.data() }));
    return { success: true, bookings };
  });

  const adminCancelBooking = functions.https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const { bookingId, reason = 'Cancelled by Kedirectory Admin' } = data || {};
    if (!bookingId) throw new functions.https.HttpsError('invalid-argument', 'bookingId is required.');

    const bRef = db.collection('bookings').doc(bookingId);
    const bDoc = await bRef.get();
    if (!bDoc.exists) throw new functions.https.HttpsError('not-found', 'Booking not found.');

    await bRef.update({
      status: 'cancelled',
      cancelReason: String(reason).trim(),
      cancelledAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    return { success: true };
  });

  const adminResendBookingSms = functions.runWith({ timeoutSeconds: 120 }).https.onCall(async (data, context) => {
    if (!isAdmin(context)) throw new functions.https.HttpsError('permission-denied', 'Admin access required.');

    const { bookingId, target = 'owner' } = data || {};
    if (!bookingId || !['owner', 'customer'].includes(target)) {
      throw new functions.https.HttpsError('invalid-argument', 'bookingId and target (owner|customer) required.');
    }

    const bRef = db.collection('bookings').doc(bookingId);
    const bDoc = await bRef.get();
    if (!bDoc.exists) throw new functions.https.HttpsError('not-found', 'Booking not found.');

    const b = bDoc.data();
    const bizShort = toGsm7(b.businessName).slice(0, 35);
    const sumShort = toGsm7(b.summaryLine).slice(0, 50);

    let toPhone = '';
    let msg = '';
    let desc = '';

    if (target === 'owner') {
      toPhone = b.ownerPhone;
      const custName = toGsm7(b.customerName).slice(0, 24);
      msg = `KEDIRECT: New booking from ${custName} (${b.customerPhoneDisplay || b.customerPhone}) - ${sumShort}. Confirm: owners.kedirectory.co.ke`;
      desc = `Resent owner alert SMS (${b.bookingRef})`;
    } else {
      toPhone = b.customerPhone;
      const ownerTel = b.ownerPhoneDisplay || b.ownerPhone || 'the business';
      msg = b.status === 'declined'
        ? `Update: ${bizShort} cannot accept your booking (${sumShort}). Call ${ownerTel} or try another date.`
        : `Confirmed: ${bizShort} accepted your booking (${sumShort}). Contact: ${ownerTel} - Kedirectory`;
      desc = `Resent customer SMS (${b.bookingRef})`;
    }

    const res = await chargeWalletAndSendSms({
      db,
      functions,
      ownerUid: b.ownerUid,
      toPhoneE164: toPhone,
      message: msg,
      txDescription: desc,
      refId: b.bookingRef,
      bookingId,
      allowLowWalletAlert: false
    });

    await bRef.update({
      [target === 'owner' ? 'smsOwnerStatus' : 'smsCustomerStatus']: res.status,
      updatedAt: new Date().toISOString()
    });

    return { success: res.sent, status: res.status, error: res.error || null };
  });

  return {
    getOrGenerateBookingForm,
    saveListingBookingItems,
    getBookingChallenge,
    submitBooking,
    checkBookingStatus,
    toggleListingBookings,
    ownerRespondBooking,
    submitWalletTopUp,
    adminGetWalletTopUps,
    adminHandleWalletTopUp,
    adminAdjustWallet,
    adminGetBookings,
    adminCancelBooking,
    adminResendBookingSms
  };
};