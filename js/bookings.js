// js/bookings.js

function escapeBookingHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setBookingHtml(elementId, html) {
  const el = document.getElementById(elementId);
  if (!el) return false;
  el.innerHTML = html;
  return true;
}

let allAdminBookings = [];
let bookingStatusFilter = 'all';
let bookingBusinessFilter = 'all';
let bookingSearchQuery = '';

function renderSmsStatusBadge(label, status) {
  const s = String(status || 'not_sent');
  let bg = '#f1f5f9';
  let color = '#475569';
  let text = s;

  if (s === 'sent') { bg = '#dcfce7'; color = '#15803d'; text = 'Sent'; }
  else if (s === 'no_wallet') { bg = '#fee2e2'; color = '#b91c1c'; text = 'No Wallet'; }
  else if (s === 'failed') { bg = '#fee2e2'; color = '#b91c1c'; text = 'Failed'; }
  else if (s === 'dry_run_no_key') { bg = '#fef3c7'; color = '#92400e'; text = 'Sandbox/No Key'; }
  else if (s === 'not_sent' || s === 'skipped') { text = 'Not Sent'; }

  return `<span style="background:${bg}; color:${color}; padding:2px 8px; border-radius:10px; font-size:0.78rem; font-weight:600;">${escapeBookingHtml(label)}: ${escapeBookingHtml(text)}</span>`;
}

function renderBookingStatusBadge(status) {
  const s = String(status || 'pending').toLowerCase();
  const map = {
    pending: { bg: '#fef3c7', color: '#92400e', label: 'Pending' },
    confirmed: { bg: '#dcfce7', color: '#15803d', label: 'Confirmed' },
    completed: { bg: '#dbeafe', color: '#1e40af', label: 'Completed' },
    declined: { bg: '#fee2e2', color: '#b91c1c', label: 'Declined' },
    cancelled: { bg: '#e2e8f0', color: '#475569', label: 'Cancelled' }
  };
  const cfg = map[s] || map.pending;
  return `<span style="background:${cfg.bg}; color:${cfg.color}; padding:3px 10px; border-radius:12px; font-size:0.8rem; font-weight:700;">${cfg.label}</span>`;
}

function renderPaymentChoiceBadges(b) {
  const prefMap = {
    pay_on_arrival: { label: '💵 Pay on Arrival / Delivery', bg: '#f1f5f9', color: '#334155' },
    pay_after_confirm: { label: '⏳ Pay After Owner Confirms', bg: '#eff6ff', color: '#1d4ed8' },
    paid_now: { label: '📱 Customer Marked Paid Now', bg: '#dcfce7', color: '#15803d' }
  };
  const p = prefMap[b.paymentPreference] || prefMap.pay_on_arrival;

  let html = `<div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin:6px 0;">`;
  html += `<span style="background:${p.bg}; color:${p.color}; padding:3px 9px; border-radius:8px; font-size:0.8rem; font-weight:600;">${p.label}</span>`;
  if (b.customerMpesaCode) {
    html += `<span style="background:#dcfce7; color:#15803d; border:1px solid #bbf7d0; padding:3px 9px; border-radius:8px; font-size:0.8rem; font-weight:700;">M-Pesa Ref: ${escapeBookingHtml(b.customerMpesaCode)}</span>`;
  }
  if (b.acceptedRules) {
    html += `<span style="background:#f8fafc; color:#475569; border:1px solid #e2e8f0; padding:3px 9px; border-radius:8px; font-size:0.8rem; font-weight:600;">✅ Rules Accepted</span>`;
  }
  html += `</div>`;
  return html;
}

function renderSelectedItemsBlock(b) {
  const items = Array.isArray(b.selectedItems) ? b.selectedItems : [];
  if (items.length === 0) return '';

  const totalKes = Number(b.estimatedTotalKES) || 0;
  const rows = items.map(it => {
    const qty = Number(it.quantity) || 1;
    const lineTotal = Number(it.lineTotalKES) || 0;
    const unitPrice = Number(it.priceKES) || 0;
    const priceLabel = unitPrice > 0
      ? `KES ${lineTotal.toLocaleString('en-KE')} (${qty} × KES ${unitPrice.toLocaleString('en-KE')} ${escapeBookingHtml(it.priceUnit || '')})`
      : `${qty} × Price on request`;

    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.6rem; padding:5px 0; border-bottom:1px dashed #fed7aa;">
        <div style="display:flex; align-items:center; gap:0.5rem; min-width:0;">
          ${it.photo ? `<img src="${escapeBookingHtml(it.photo)}" alt="${escapeBookingHtml(it.name || '')}" style="width:34px; height:34px; object-fit:cover; border-radius:6px; flex-shrink:0;">` : ''}
          <span style="font-size:0.85rem; color:#0f172a; font-weight:600;">${qty}× ${escapeBookingHtml(it.name || 'Item')}</span>
        </div>
        <span style="font-size:0.82rem; color:#9a3412; font-weight:600; white-space:nowrap;">${priceLabel}</span>
      </div>
    `;
  }).join('');

  return `
    <div style="margin:8px 0; padding:8px 10px; background:#fff7ed; border:1px solid #fed7aa; border-radius:8px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <strong style="font-size:0.82rem; color:#c2410c; text-transform:uppercase; letter-spacing:0.03em;">Selected Items (${items.length})</strong>
        ${totalKes > 0 ? `<strong style="font-size:0.9rem; color:#9a3412;">Est. Total: KES ${totalKes.toLocaleString('en-KE')}</strong>` : ''}
      </div>
      ${rows}
    </div>
  `;
}

async function loadBookingsTab() {
  const content = document.getElementById('content');
  if (!content) return;

  content.innerHTML = '<h2>Bookings Overview</h2><div id="bookingsContainer"><p>Loading bookings...</p></div>';

  try {
    const fn = functions.httpsCallable('adminGetBookings');
    const res = await fn();
    allAdminBookings = (res.data && res.data.bookings) || [];
    renderAdminBookingsView();
  } catch (err) {
    console.error('Error loading bookings:', err);
    setBookingHtml('bookingsContainer', '<div class="card"><p style="color:red;">Error loading bookings: ' + escapeBookingHtml(err.message) + '</p></div>');
  }
}

function renderAdminBookingsView() {
  const businessesSet = new Set();
  allAdminBookings.forEach(b => {
    if (b.businessName) businessesSet.add(b.businessName);
  });
  const businesses = Array.from(businessesSet).sort();

  const counts = {
    all: allAdminBookings.length,
    pending: allAdminBookings.filter(b => b.status === 'pending').length,
    confirmed: allAdminBookings.filter(b => b.status === 'confirmed').length,
    completed: allAdminBookings.filter(b => b.status === 'completed').length,
    declined: allAdminBookings.filter(b => b.status === 'declined').length,
    cancelled: allAdminBookings.filter(b => b.status === 'cancelled').length
  };

  const q = bookingSearchQuery.toLowerCase().trim();
  const filtered = allAdminBookings.filter(b => {
    if (bookingStatusFilter !== 'all' && b.status !== bookingStatusFilter) return false;
    if (bookingBusinessFilter !== 'all' && b.businessName !== bookingBusinessFilter) return false;
    if (q) {
      const itemsText = Array.isArray(b.selectedItems) ? b.selectedItems.map(i => i.name || '').join(' ') : '';
      const hay = `${b.bookingRef || ''} ${b.customerName || ''} ${b.customerPhone || ''} ${b.customerPhoneDisplay || ''} ${b.businessName || ''} ${b.customerMpesaCode || ''} ${itemsText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  let html = `
    <div class="card" style="margin-bottom:1rem;">
      <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.85rem;">
        ${['all', 'pending', 'confirmed', 'completed', 'declined', 'cancelled'].map(st => {
          const active = bookingStatusFilter === st;
          const label = st.charAt(0).toUpperCase() + st.slice(1) + ` (${counts[st]})`;
          return `<button class="${active ? 'btn-primary' : 'btn-secondary'}" style="width:auto; padding:0.4rem 0.85rem; font-size:0.85rem;" onclick="setBookingStatusFilter('${st}')">${label}</button>`;
        }).join('')}
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.75rem;">
        <input type="text" id="bookingSearchInput" value="${escapeBookingHtml(bookingSearchQuery)}" placeholder="Search customer, phone, ref, M-Pesa, or item..." style="padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;" oninput="onBookingSearchInput(this.value)">
        <select id="bookingBizSelect" style="padding:0.55rem; border:1px solid #cbd5e1; border-radius:6px;" onchange="setBookingBizFilter(this.value)">
          <option value="all">All Businesses (${businesses.length})</option>
          ${businesses.map(bn => `<option value="${escapeBookingHtml(bn)}" ${bookingBusinessFilter === bn ? 'selected' : ''}>${escapeBookingHtml(bn)}</option>`).join('')}
        </select>
      </div>
    </div>
  `;

  if (filtered.length === 0) {
    html += '<div class="card"><p style="margin:0; color:#666;">No bookings match your current filters.</p></div>';
    setBookingHtml('bookingsContainer', html);
    return;
  }

  for (const b of filtered) {
    const safeId = escapeBookingHtml(b.id);
    const createdStr = b.createdAt ? new Date(b.createdAt).toLocaleString('en-KE') : '-';
    const schema = Array.isArray(b.formSchemaSnapshot) ? b.formSchemaSnapshot : [];
    const answers = b.nicheAnswers || {};

    let detailsHtml = '';
    if (schema.length > 0) {
      schema.forEach(f => {
        if (answers[f.fieldName] !== undefined && answers[f.fieldName] !== '') {
          detailsHtml += `<span style="background:#f8fafc; border:1px solid #e2e8f0; padding:3px 9px; border-radius:6px; font-size:0.83rem;"><strong>${escapeBookingHtml(f.label)}:</strong> ${escapeBookingHtml(answers[f.fieldName])}</span> `;
        }
      });
    } else {
      Object.entries(answers).forEach(([k, v]) => {
        if (v) detailsHtml += `<span style="background:#f8fafc; border:1px solid #e2e8f0; padding:3px 9px; border-radius:6px; font-size:0.83rem;"><strong>${escapeBookingHtml(k)}:</strong> ${escapeBookingHtml(v)}</span> `;
      });
    }

    const selectedItemsHtml = renderSelectedItemsBlock(b);
    const paymentChoiceHtml = renderPaymentChoiceBadges(b);

    const borderColors = {
      pending: '#f59e0b',
      confirmed: '#16a34a',
      completed: '#2563eb',
      declined: '#dc2626',
      cancelled: '#94a3b8'
    };

    html += `
      <div class="card" style="margin-bottom:0.9rem; border-left:4px solid ${borderColors[b.status] || '#64748b'};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:1rem;">
          <div style="flex:1; min-width:260px;">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.4rem;">
              <strong style="font-size:1rem;">${escapeBookingHtml(b.bookingRef || b.id)}</strong>
              ${renderBookingStatusBadge(b.status)}
              <span style="font-size:0.82rem; color:#64748b;">${escapeBookingHtml(createdStr)}</span>
            </div>
            <p style="margin:4px 0;"><strong>Business:</strong> ${escapeBookingHtml(b.businessName || '-')} <span style="color:#64748b; font-size:0.85rem;">(${escapeBookingHtml(b.nicheDisplay || b.nicheSlug || '')})</span></p>
            <p style="margin:4px 0;">
              <strong>Customer:</strong> ${escapeBookingHtml(b.customerName || '-')} ·
              <a href="tel:${escapeBookingHtml(b.customerPhone || '')}" style="color:#0066cc; font-weight:600;">${escapeBookingHtml(b.customerPhoneDisplay || b.customerPhone || '')}</a>
              ${b.customerEmail ? ` · ${escapeBookingHtml(b.customerEmail)}` : ''}
            </p>
            ${paymentChoiceHtml}
            ${selectedItemsHtml}
            ${detailsHtml ? `<div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin:8px 0;">${detailsHtml}</div>` : ''}
            ${b.notes ? `<p style="margin:4px 0; font-size:0.88rem; color:#475569;"><strong>Notes:</strong> ${escapeBookingHtml(b.notes)}</p>` : ''}
            ${b.declineReason ? `<p style="margin:4px 0; font-size:0.85rem; color:#b91c1c;"><strong>Decline reason:</strong> ${escapeBookingHtml(b.declineReason)}</p>` : ''}
            ${b.cancelReason ? `<p style="margin:4px 0; font-size:0.85rem; color:#475569;"><strong>Cancel reason:</strong> ${escapeBookingHtml(b.cancelReason)}</p>` : ''}
            <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-top:8px;">
              ${renderSmsStatusBadge('Owner SMS', b.smsOwnerStatus)}
              ${renderSmsStatusBadge('Customer SMS', b.smsCustomerStatus)}
            </div>
          </div>

          <div style="display:flex; flex-direction:column; gap:0.45rem; min-width:170px;">
            <button class="btn-secondary" style="font-size:0.84rem; padding:0.45rem 0.7rem;" onclick="adminResendSms('${safeId}', 'owner')">🔁 Resend Owner SMS</button>
            ${(b.status === 'confirmed' || b.status === 'declined')
              ? `<button class="btn-secondary" style="font-size:0.84rem; padding:0.45rem 0.7rem;" onclick="adminResendSms('${safeId}', 'customer')">🔁 Resend Customer SMS</button>`
              : ''
            }
            ${b.status !== 'cancelled'
              ? `<button class="btn-danger" style="font-size:0.84rem; padding:0.45rem 0.7rem;" onclick="adminCancelSingleBooking('${safeId}', '${escapeBookingHtml(b.bookingRef || '')}')">🚫 Cancel Booking</button>`
              : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  setBookingHtml('bookingsContainer', html);
}

function setBookingStatusFilter(status) {
  bookingStatusFilter = status;
  renderAdminBookingsView();
}

function setBookingBizFilter(bizName) {
  bookingBusinessFilter = bizName;
  renderAdminBookingsView();
}

function onBookingSearchInput(val) {
  bookingSearchQuery = val || '';
  renderAdminBookingsView();
  const inp = document.getElementById('bookingSearchInput');
  if (inp) {
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
  }
}

async function adminResendSms(bookingId, target) {
  if (!confirm(`Resend ${target} SMS for this booking?\n\nThis will deduct 1 SMS from the owner's wallet if their balance allows.`)) return;

  try {
    const fn = functions.httpsCallable('adminResendBookingSms');
    const res = await fn({ bookingId, target });
    if (res.data && res.data.success) {
      alert('SMS resent successfully!');
    } else {
      alert('SMS not sent. Status: ' + ((res.data && res.data.status) || 'unknown') + (res.data && res.data.error ? ' — ' + res.data.error : ''));
    }
    loadBookingsTab();
  } catch (err) {
    alert('Error resending SMS: ' + err.message);
  }
}

async function adminCancelSingleBooking(bookingId, bookingRef) {
  const reason = prompt(`Cancel booking ${bookingRef}?\n\nEnter cancellation reason:`, 'Cancelled by Kedirectory Admin');
  if (reason === null) return;

  try {
    const fn = functions.httpsCallable('adminCancelBooking');
    await fn({ bookingId, reason: reason.trim() });
    alert(`Booking ${bookingRef} cancelled.`);
    loadBookingsTab();
  } catch (err) {
    alert('Failed to cancel booking: ' + err.message);
  }
}