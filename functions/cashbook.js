'use strict';

const crypto = require('crypto');

const EXPENSE_CATEGORIES = [
  { key: 'stock_supplies', label: 'Stock / Supplies' },
  { key: 'rent', label: 'Rent' },
  { key: 'salaries_wages', label: 'Salaries / Wages' },
  { key: 'transport_delivery', label: 'Transport / Delivery' },
  { key: 'utilities_bundles', label: 'Utilities / Bundles' },
  { key: 'marketing_fees', label: 'Marketing / Fees' },
  { key: 'other', label: 'Other' }
];

const EXPENSE_CATEGORY_MAP = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.key, c.label]));
const VALID_METHODS = ['cash', 'mpesa', 'bank', 'credit'];
const VALID_PAID_METHODS = ['cash', 'mpesa', 'bank'];
const MAX_AMOUNT_KES = 50000000;
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DISCLAIMER_TEXT = 'Private business record — not an eTIMS / KRA tax invoice.';

function getEatToday() {
  return new Date(Date.now() + EAT_OFFSET_MS).toISOString().slice(0, 10);
}

function isValidDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isValidMonthKey(s) {
  return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

function cleanText(raw, maxLen = 200) {
  return String(raw || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function roundMoney(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

function normalizeKenyaPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('254') && digits.length >= 12) return digits.slice(0, 12);
  if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) return `254${digits}`;
  return digits.slice(0, 15);
}

function csvCell(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  let s = String(val === null || val === undefined ? '' : val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function serializeEntry(id, data) {
  return {
    id,
    ownerUid: data.ownerUid || '',
    type: data.type || 'money_in',
    status: data.status || 'paid',
    amountKES: roundMoney(data.amountKES),
    paymentMethod: data.paymentMethod || 'cash',
    category: data.category || 'sales',
    categoryLabel: data.categoryLabel || EXPENSE_CATEGORY_MAP[data.category] || (data.type === 'money_in' ? 'Sale' : 'Other'),
    entryDate: data.entryDate || '',
    monthKey: data.monthKey || '',
    creditOriginatedDate: data.creditOriginatedDate || '',
    paidAt: data.paidAt || null,
    paidDate: data.paidDate || '',
    businessKey: data.businessKey || '',
    businessName: data.businessName || '',
    customerName: data.customerName || '',
    customerPhone: data.customerPhone || '',
    customerPhoneDisplay: data.customerPhoneDisplay || '',
    itemsSummary: data.itemsSummary || '',
    mpesaRef: data.mpesaRef || '',
    note: data.note || '',
    bookingId: data.bookingId || '',
    bookingRef: data.bookingRef || '',
    source: data.source || 'manual',
    voidedAt: data.voidedAt || null,
    voidReason: data.voidReason || '',
    createdAt: data.createdAt || '',
    updatedAt: data.updatedAt || ''
  };
}

function buildSummaryFromEntries(entries, unpaidAllTime) {
  let moneyInKES = 0;
  let moneyOutKES = 0;
  let cashInKES = 0;
  let mpesaInKES = 0;
  let bankInKES = 0;
  let cashOutKES = 0;
  let mpesaOutKES = 0;
  let bankOutKES = 0;
  let ordersSalesKES = 0;
  let walkInSalesKES = 0;
  let paidInCount = 0;
  let paidOutCount = 0;

  const expenseTotals = {};
  EXPENSE_CATEGORIES.forEach((c) => { expenseTotals[c.key] = 0; });

  for (const e of entries) {
    if (e.status !== 'paid') continue;
    const amt = roundMoney(e.amountKES);
    if (e.type === 'money_in') {
      moneyInKES += amt;
      paidInCount += 1;
      if (e.paymentMethod === 'mpesa') mpesaInKES += amt;
      else if (e.paymentMethod === 'bank') bankInKES += amt;
      else cashInKES += amt;
      if (e.bookingId) ordersSalesKES += amt;
      else walkInSalesKES += amt;
    } else if (e.type === 'money_out') {
      moneyOutKES += amt;
      paidOutCount += 1;
      if (e.paymentMethod === 'mpesa') mpesaOutKES += amt;
      else if (e.paymentMethod === 'bank') bankOutKES += amt;
      else cashOutKES += amt;
      const catKey = EXPENSE_CATEGORY_MAP[e.category] ? e.category : 'other';
      expenseTotals[catKey] = roundMoney((expenseTotals[catKey] || 0) + amt);
    }
  }

  let deniOwedToYouKES = 0;
  let deniOwedToYouCount = 0;
  let deniYouOweKES = 0;
  let deniYouOweCount = 0;
  for (const u of unpaidAllTime) {
    if (u.status !== 'unpaid') continue;
    const amt = roundMoney(u.amountKES);
    if (u.type === 'money_in') {
      deniOwedToYouKES += amt;
      deniOwedToYouCount += 1;
    } else if (u.type === 'money_out') {
      deniYouOweKES += amt;
      deniYouOweCount += 1;
    }
  }

  const expenseBreakdown = EXPENSE_CATEGORIES.map((c) => ({
    key: c.key,
    label: c.label,
    totalKES: roundMoney(expenseTotals[c.key] || 0)
  })).filter((c) => c.totalKES > 0);

  return {
    moneyInKES: roundMoney(moneyInKES),
    moneyOutKES: roundMoney(moneyOutKES),
    estProfitKES: roundMoney(moneyInKES - moneyOutKES),
    cashInKES: roundMoney(cashInKES),
    mpesaInKES: roundMoney(mpesaInKES),
    bankInKES: roundMoney(bankInKES),
    cashOutKES: roundMoney(cashOutKES),
    mpesaOutKES: roundMoney(mpesaOutKES),
    bankOutKES: roundMoney(bankOutKES),
    ordersSalesKES: roundMoney(ordersSalesKES),
    walkInSalesKES: roundMoney(walkInSalesKES),
    paidInCount,
    paidOutCount,
    expenseBreakdown,
    deniOwedToYouKES: roundMoney(deniOwedToYouKES),
    deniOwedToYouCount,
    deniYouOweKES: roundMoney(deniYouOweKES),
    deniYouOweCount
  };
}

module.exports = function createCashbookModule({ functions, admin }) {
  const db = admin.firestore();
  const COL = 'ownerCashbook';

  function requireAuthUid(context) {
    if (!context.auth || !context.auth.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Login required.');
    }
    return context.auth.uid;
  }

  async function fetchRangeEntries(uid, { monthKey, startDate, endDate, businessKey, includeVoided }) {
    let q = db.collection(COL).where('ownerUid', '==', uid);
    let mode = 'month';

    if (startDate && endDate && isValidDateStr(startDate) && isValidDateStr(endDate)) {
      mode = 'range';
      q = q.where('entryDate', '>=', startDate).where('entryDate', '<=', endDate).orderBy('entryDate', 'desc').limit(500);
    } else {
      const targetMonth = isValidMonthKey(monthKey) ? monthKey : getEatToday().slice(0, 7);
      q = q.where('monthKey', '==', targetMonth).orderBy('entryDate', 'desc').limit(500);
    }

    const snap = await q.get();
    let entries = [];
    snap.forEach((doc) => {
      const serialized = serializeEntry(doc.id, doc.data());
      if (!includeVoided && serialized.status === 'voided') return;
      if (businessKey && serialized.businessKey && serialized.businessKey !== businessKey) return;
      entries.push(serialized);
    });

    entries.sort((a, b) => {
      if (b.entryDate !== a.entryDate) return b.entryDate.localeCompare(a.entryDate);
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    return { entries, mode };
  }

  const ownerCashbookAddEntry = functions.https.onCall(async (data, context) => {
    const uid = requireAuthUid(context);
    const src = data && typeof data === 'object' ? data : {};

    const type = src.type === 'money_out' ? 'money_out' : 'money_in';
    const rawAmount = roundMoney(src.amountKES);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > MAX_AMOUNT_KES) {
      throw new functions.https.HttpsError('invalid-argument', 'Please enter a valid KES amount.');
    }

    const requestedStatus = src.status === 'unpaid' ? 'unpaid' : 'paid';
    let paymentMethod = String(src.paymentMethod || (requestedStatus === 'unpaid' ? 'credit' : 'cash')).toLowerCase().trim();
    if (!VALID_METHODS.includes(paymentMethod)) paymentMethod = requestedStatus === 'unpaid' ? 'credit' : 'cash';
    if (requestedStatus === 'paid' && paymentMethod === 'credit') paymentMethod = 'cash';

    const entryDate = isValidDateStr(src.entryDate) ? src.entryDate : getEatToday();
    const monthKey = entryDate.slice(0, 7);

    let category = 'sales';
    let categoryLabel = type === 'money_in' ? 'Sale' : 'Other';
    if (type === 'money_out') {
      const rawCat = String(src.category || 'other').toLowerCase().trim();
      category = EXPENSE_CATEGORY_MAP[rawCat] ? rawCat : 'other';
      categoryLabel = EXPENSE_CATEGORY_MAP[category];
    } else if (src.category) {
      const saleCat = cleanText(src.category, 40).toLowerCase();
      if (saleCat === 'order' || saleCat === 'booking' || saleCat === 'walk_in' || saleCat === 'deni_sale') {
        category = saleCat;
        categoryLabel = saleCat === 'order' ? 'Online Order' : (saleCat === 'booking' ? 'Booking' : (saleCat === 'deni_sale' ? 'Credit Sale (Deni)' : 'Walk-In Sale'));
      }
    }

    const bookingId = cleanText(src.bookingId || '', 120);
    let bookingRefStr = cleanText(src.bookingRef || '', 40);
    let customerName = cleanText(src.customerName || '', 100);
    let customerPhoneDisplay = cleanText(src.customerPhone || '', 30);
    let customerPhone = normalizeKenyaPhone(customerPhoneDisplay);
    let itemsSummary = cleanText(src.itemsSummary || '', 240);
    let businessKey = cleanText(src.businessKey || '', 160);
    let businessName = cleanText(src.businessName || '', 120);
    const mpesaRef = cleanText(src.mpesaRef || '', 40).toUpperCase();
    const note = cleanText(src.note || '', 300);

    if (bookingId) {
      const bkSnap = await db.collection('bookings').doc(bookingId).get();
      if (!bkSnap.exists) {
        throw new functions.https.HttpsError('not-found', 'Order/booking not found.');
      }
      const bk = bkSnap.data() || {};
      if (bk.ownerUid !== uid) {
        throw new functions.https.HttpsError('permission-denied', 'You do not own this order.');
      }
      bookingRefStr = bookingRefStr || cleanText(bk.bookingRef || '', 40);
      customerName = customerName || cleanText(bk.customerName || '', 100);
      customerPhoneDisplay = customerPhoneDisplay || cleanText(bk.customerPhoneDisplay || bk.customerPhone || '', 30);
      customerPhone = normalizeKenyaPhone(customerPhoneDisplay);
      businessName = businessName || cleanText(bk.businessName || '', 120);
      if (!businessKey) {
        businessKey = bk.targetType === 'business'
          ? `biz__${bk.businessId || ''}`
          : `dir__${bk.directoryId || ''}__${bk.listingId || ''}`;
      }
      if (!itemsSummary && Array.isArray(bk.selectedItems) && bk.selectedItems.length > 0) {
        itemsSummary = cleanText(bk.selectedItems.map((i) => `${i.name || 'Item'}${Number(i.qty) > 1 ? ' x' + Number(i.qty) : ''}`).join(', '), 240);
      }
      if (type === 'money_in' && category === 'sales') {
        category = 'order';
        categoryLabel = 'Online Order';
      }
    }

    const nowIso = new Date().toISOString();
    const docData = {
      ownerUid: uid,
      type,
      status: requestedStatus,
      amountKES: rawAmount,
      paymentMethod,
      category,
      categoryLabel,
      entryDate,
      monthKey,
      creditOriginatedDate: requestedStatus === 'unpaid' ? entryDate : '',
      paidAt: requestedStatus === 'paid' ? nowIso : null,
      paidDate: requestedStatus === 'paid' ? entryDate : '',
      businessKey,
      businessName,
      customerName,
      customerPhone,
      customerPhoneDisplay,
      itemsSummary,
      mpesaRef,
      note,
      bookingId,
      bookingRef: bookingRefStr,
      source: bookingId ? 'order' : 'manual',
      voidedAt: null,
      voidReason: '',
      createdAt: nowIso,
      updatedAt: nowIso
    };

    if (bookingId) {
      const idHash = crypto.createHash('sha256').update(`${uid}__${bookingId}`).digest('hex').slice(0, 20);
      const docRef = db.collection(COL).doc(`bk_${idHash}`);
      const outcome = await db.runTransaction(async (tx) => {
        const existing = await tx.get(docRef);
        if (existing.exists) {
          const prev = existing.data() || {};
          if (prev.status !== 'voided') {
            return { duplicate: true, entry: serializeEntry(existing.id, prev) };
          }
        }
        tx.set(docRef, docData);
        return { duplicate: false, entry: serializeEntry(docRef.id, docData) };
      });
      return { success: true, ...outcome, disclaimer: DISCLAIMER_TEXT };
    }

    const createdRef = await db.collection(COL).add(docData);
    return {
      success: true,
      duplicate: false,
      entry: serializeEntry(createdRef.id, docData),
      disclaimer: DISCLAIMER_TEXT
    };
  });

  const ownerCashbookMarkPaid = functions.https.onCall(async (data, context) => {
    const uid = requireAuthUid(context);
    const entryId = cleanText(data?.entryId || '', 120);
    if (!entryId) throw new functions.https.HttpsError('invalid-argument', 'entryId is required.');

    let method = String(data?.paymentMethod || 'cash').toLowerCase().trim();
    if (!VALID_PAID_METHODS.includes(method)) method = 'cash';
    const paidDate = isValidDateStr(data?.paidDate) ? data.paidDate : getEatToday();
    const mpesaRef = cleanText(data?.mpesaRef || '', 40).toUpperCase();
    const nowIso = new Date().toISOString();

    const docRef = db.collection(COL).doc(entryId);
    const updated = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Cashbook entry not found.');
      const cur = snap.data() || {};
      if (cur.ownerUid !== uid) throw new functions.https.HttpsError('permission-denied', 'Access denied.');
      if (cur.status === 'voided') throw new functions.https.HttpsError('failed-precondition', 'Entry was removed.');
      if (cur.status === 'paid') return serializeEntry(snap.id, cur);

      const patch = {
        status: 'paid',
        paymentMethod: method,
        creditOriginatedDate: cur.creditOriginatedDate || cur.entryDate || paidDate,
        entryDate: paidDate,
        monthKey: paidDate.slice(0, 7),
        paidDate,
        paidAt: nowIso,
        updatedAt: nowIso
      };
      if (mpesaRef) patch.mpesaRef = mpesaRef;
      tx.update(docRef, patch);
      return serializeEntry(snap.id, { ...cur, ...patch });
    });

    return { success: true, entry: updated };
  });

  const ownerCashbookVoidEntry = functions.https.onCall(async (data, context) => {
    const uid = requireAuthUid(context);
    const entryId = cleanText(data?.entryId || '', 120);
    const reason = cleanText(data?.reason || 'Removed by owner', 160);
    if (!entryId) throw new functions.https.HttpsError('invalid-argument', 'entryId is required.');

    const docRef = db.collection(COL).doc(entryId);
    const snap = await docRef.get();
    if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Cashbook entry not found.');
    if ((snap.data() || {}).ownerUid !== uid) {
      throw new functions.https.HttpsError('permission-denied', 'Access denied.');
    }

    const nowIso = new Date().toISOString();
    await docRef.update({ status: 'voided', voidedAt: nowIso, voidReason: reason, updatedAt: nowIso });
    return { success: true, entryId };
  });

  const ownerCashbookGetSummary = functions.https.onCall(async (data, context) => {
    const uid = requireAuthUid(context);
    const monthKey = isValidMonthKey(data?.monthKey) ? data.monthKey : getEatToday().slice(0, 7);
    const startDate = isValidDateStr(data?.startDate) ? data.startDate : '';
    const endDate = isValidDateStr(data?.endDate) ? data.endDate : '';
    const businessKey = cleanText(data?.businessKey || '', 160);
    const includeVoided = Boolean(data?.includeVoided);

    const [{ entries, mode }, unpaidSnap] = await Promise.all([
      fetchRangeEntries(uid, { monthKey, startDate, endDate, businessKey, includeVoided }),
      db.collection(COL)
        .where('ownerUid', '==', uid)
        .where('status', '==', 'unpaid')
        .orderBy('entryDate', 'desc')
        .limit(200)
        .get()
    ]);

    const unpaidEntries = [];
    unpaidSnap.forEach((doc) => {
      const s = serializeEntry(doc.id, doc.data());
      if (businessKey && s.businessKey && s.businessKey !== businessKey) return;
      unpaidEntries.push(s);
    });

    const summary = buildSummaryFromEntries(entries, unpaidEntries);
    return {
      success: true,
      mode,
      monthKey,
      startDate,
      endDate,
      todayEat: getEatToday(),
      categories: EXPENSE_CATEGORIES,
      summary,
      entries,
      unpaidEntries,
      disclaimer: DISCLAIMER_TEXT
    };
  });

  const ownerCashbookExportCsv = functions.https.onCall(async (data, context) => {
    const uid = requireAuthUid(context);
    const monthKey = isValidMonthKey(data?.monthKey) ? data.monthKey : getEatToday().slice(0, 7);
    const startDate = isValidDateStr(data?.startDate) ? data.startDate : '';
    const endDate = isValidDateStr(data?.endDate) ? data.endDate : '';
    const businessKey = cleanText(data?.businessKey || '', 160);

    const { entries } = await fetchRangeEntries(uid, { monthKey, startDate, endDate, businessKey, includeVoided: false });
    const summary = buildSummaryFromEntries(entries, entries.filter((e) => e.status === 'unpaid'));

    const header = ['Date', 'Type', 'Status', 'Category', 'Amount (KES)', 'Method', 'Customer', 'Phone', 'Business', 'Items / Details', 'M-Pesa Ref', 'Order Ref', 'Note'];
    const lines = [header.map(csvCell).join(',')];
    for (const e of entries) {
      lines.push([
        e.entryDate,
        e.type === 'money_in' ? 'Money In' : 'Money Out',
        e.status === 'unpaid' ? 'Deni (Unpaid)' : 'Paid',
        e.categoryLabel,
        e.amountKES,
        e.paymentMethod.toUpperCase(),
        e.customerName,
        e.customerPhoneDisplay,
        e.businessName,
        e.itemsSummary,
        e.mpesaRef,
        e.bookingRef,
        e.note
      ].map(csvCell).join(','));
    }

    const label = (startDate && endDate) ? `${startDate}_to_${endDate}` : monthKey;
    return {
      success: true,
      filename: `kedirectory-cashbook-${label}.csv`,
      csv: lines.join('\r\n'),
      summary,
      entryCount: entries.length,
      disclaimer: DISCLAIMER_TEXT
    };
  });

  const ownerGetRegulars = functions.https.onCall(async (data, context) => {
    const uid = requireAuthUid(context);
    const snap = await db.collection('bookings')
      .where('ownerUid', '==', uid)
      .limit(300)
      .get();

    const byPhone = new Map();
    const nowMs = Date.now();

    snap.forEach((doc) => {
      const b = doc.data() || {};
      const normPhone = normalizeKenyaPhone(b.customerPhone || b.customerPhoneDisplay || '');
      if (!normPhone || normPhone.length < 9) return;
      const status = String(b.status || '').toLowerCase();
      const total = roundMoney(b.estimatedTotalKES || 0);
      const createdAt = String(b.createdAt || '');
      const createdMs = createdAt ? new Date(createdAt).getTime() : 0;
      const itemsText = Array.isArray(b.selectedItems)
        ? b.selectedItems.map((i) => cleanText(i?.name || '', 50)).filter(Boolean).slice(0, 3).join(', ')
        : '';

      if (!byPhone.has(normPhone)) {
        byPhone.set(normPhone, {
          phone: normPhone,
          phoneDisplay: cleanText(b.customerPhoneDisplay || b.customerPhone || normPhone, 30),
          whatsapp: normPhone,
          name: cleanText(b.customerName || 'Customer', 80),
          orderCount: 0,
          completedCount: 0,
          totalSpentKES: 0,
          lastOrderAt: '',
          lastOrderMs: 0,
          lastItems: '',
          lastBusinessName: cleanText(b.businessName || '', 100)
        });
      }

      const rec = byPhone.get(normPhone);
      if (status !== 'cancelled' && status !== 'declined') {
        rec.orderCount += 1;
      }
      if (status === 'completed') {
        rec.completedCount += 1;
        rec.totalSpentKES = roundMoney(rec.totalSpentKES + total);
      } else if (status === 'confirmed' && total > 0 && rec.completedCount === 0) {
        rec.totalSpentKES = roundMoney(rec.totalSpentKES + 0);
      }
      if (createdMs >= rec.lastOrderMs) {
        rec.lastOrderMs = createdMs;
        rec.lastOrderAt = createdAt;
        if (b.customerName) rec.name = cleanText(b.customerName, 80);
        if (itemsText) rec.lastItems = itemsText;
        if (b.businessName) rec.lastBusinessName = cleanText(b.businessName, 100);
      }
    });

    const regulars = Array.from(byPhone.values())
      .filter((r) => r.orderCount > 0)
      .map((r) => ({
        phone: r.phone,
        phoneDisplay: r.phoneDisplay,
        whatsapp: r.whatsapp,
        name: r.name,
        orderCount: r.orderCount,
        completedCount: r.completedCount,
        totalSpentKES: r.totalSpentKES,
        lastOrderAt: r.lastOrderAt,
        lastItems: r.lastItems,
        lastBusinessName: r.lastBusinessName,
        daysSinceLastOrder: r.lastOrderMs > 0 ? Math.max(0, Math.floor((nowMs - r.lastOrderMs) / 86400000)) : null
      }))
      .sort((a, b) => (b.orderCount - a.orderCount) || (b.totalSpentKES - a.totalSpentKES) || ((a.daysSinceLastOrder || 9999) - (b.daysSinceLastOrder || 9999)))
      .slice(0, 100);

    return {
      success: true,
      regulars,
      totalCustomers: regulars.length
    };
  });

  return {
    exports: {
      ownerCashbookAddEntry,
      ownerCashbookMarkPaid,
      ownerCashbookVoidEntry,
      ownerCashbookGetSummary,
      ownerCashbookExportCsv,
      ownerGetRegulars
    },
    helpers: {
      EXPENSE_CATEGORIES,
      normalizeKenyaPhone
    }
  };
};