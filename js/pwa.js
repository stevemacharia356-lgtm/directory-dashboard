(function () {
  'use strict';

  const SNAPSHOT_KEY = 'ke_admin_last_snapshot_v1';
  let wasOffline = !navigator.onLine;
  let snapshotTimer = null;

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
        console.warn('SW registration failed:', err && err.message ? err.message : err);
      });
    });
  }

  function injectStyles() {
    if (document.getElementById('kePwaStyles')) return;
    const style = document.createElement('style');
    style.id = 'kePwaStyles';
    style.textContent = `
      .ke-offline-banner {
        display: none;
        position: sticky;
        top: 0;
        z-index: 10050;
        background: #fffbeb;
        color: #92400e;
        border-bottom: 1px solid #fcd34d;
        padding: 9px 14px;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.4;
        text-align: center;
        box-shadow: 0 2px 6px rgba(146, 64, 14, 0.08);
      }
      .ke-offline-banner.visible {
        display: block;
      }
      .ke-online-toast {
        display: none;
        position: fixed;
        bottom: 18px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 10060;
        background: #166534;
        color: #ffffff;
        padding: 9px 16px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 600;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
      }
      .ke-online-toast.visible {
        display: block;
      }
      [data-ke-offline-paused="1"] {
        opacity: 0.55 !important;
        cursor: not-allowed !important;
      }
      .ke-snapshot-note {
        background: #fffbeb;
        border: 1px solid #fde68a;
        color: #92400e;
        border-radius: 8px;
        padding: 8px 12px;
        font-size: 12px;
        font-weight: 600;
        margin-bottom: 12px;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureBannerElements() {
    let banner = document.getElementById('keOfflineBanner');
    if (!banner && document.body) {
      banner = document.createElement('div');
      banner.id = 'keOfflineBanner';
      banner.className = 'ke-offline-banner';
      banner.setAttribute('role', 'status');
      banner.setAttribute('aria-live', 'polite');
      banner.textContent = 'You are offline — showing saved info. Turn on mobile data or Wi-Fi to load latest updates or send orders.';
      document.body.insertBefore(banner, document.body.firstChild);
    }

    let toast = document.getElementById('keOnlineToast');
    if (!toast && document.body) {
      toast = document.createElement('div');
      toast.id = 'keOnlineToast';
      toast.className = 'ke-online-toast';
      toast.setAttribute('role', 'status');
      toast.textContent = 'Back online — refreshing latest updates...';
      document.body.appendChild(toast);
    }
    return { banner, toast };
  }

  function isLiveSubmitControl(el) {
    if (!el || el.tagName !== 'BUTTON') return false;
    if (el.closest('.dashboard-nav') || el.classList.contains('back-button') || el.classList.contains('back-button-header')) {
      return false;
    }
    if (el.type === 'submit' || el.hasAttribute('data-offline-pause')) return true;
    const onclickAttr = (el.getAttribute('onclick') || '').toLowerCase();
    return (
      onclickAttr.includes('save') ||
      onclickAttr.includes('approve') ||
      onclickAttr.includes('reject') ||
      onclickAttr.includes('delete') ||
      onclickAttr.includes('publish') ||
      onclickAttr.includes('trigger') ||
      onclickAttr.includes('adjust') ||
      onclickAttr.includes('cancel') ||
      onclickAttr.includes('resend') ||
      onclickAttr.includes('promote') ||
      onclickAttr.includes('reconcile') ||
      onclickAttr.includes('backup') ||
      onclickAttr.includes('mark') ||
      onclickAttr.includes('setlistingstanding') ||
      onclickAttr.includes('create')
    );
  }

  function setOfflineButtonState(offline) {
    const buttons = document.querySelectorAll('button');
    buttons.forEach((btn) => {
      if (offline) {
        if (!btn.disabled && isLiveSubmitControl(btn)) {
          btn.disabled = true;
          btn.setAttribute('data-ke-offline-paused', '1');
          btn.setAttribute('data-ke-orig-title', btn.title || '');
          btn.title = 'Paused while offline — reconnect mobile data or Wi-Fi to continue.';
        }
      } else if (btn.getAttribute('data-ke-offline-paused') === '1') {
        btn.disabled = false;
        btn.removeAttribute('data-ke-offline-paused');
        const origTitle = btn.getAttribute('data-ke-orig-title') || '';
        btn.title = origTitle;
        btn.removeAttribute('data-ke-orig-title');
      }
    });
  }

  function saveContentSnapshot() {
    if (!navigator.onLine) return;
    const contentEl = document.getElementById('content');
    if (!contentEl) return;
    const text = (contentEl.textContent || '').trim();
    if (text.length < 40 || /^loading/i.test(text)) return;
    try {
      const payload = {
        view: window.location.hash || '#directories',
        savedAt: new Date().toISOString(),
        html: contentEl.innerHTML
      };
      if (payload.html.length <= 220000) {
        localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(payload));
      }
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  function maybeRestoreOfflineSnapshot() {
    if (navigator.onLine) return;
    const contentEl = document.getElementById('content');
    if (!contentEl) return;
    const currentText = (contentEl.textContent || '').trim();
    if (currentText.length > 60 && !/^loading/i.test(currentText) && !/failed|error/i.test(currentText)) {
      return;
    }
    try {
      const raw = localStorage.getItem(SNAPSHOT_KEY);
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (!snap || !snap.html) return;
      const savedLabel = snap.savedAt
        ? new Date(snap.savedAt).toLocaleString('en-KE', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        : 'earlier';
      contentEl.innerHTML =
        '<div class="ke-snapshot-note">Saved offline view (' + savedLabel + ') — read-only until connection returns.</div>' +
        '<div style="pointer-events:none;opacity:0.96;">' + snap.html + '</div>';
    } catch (e) {
      // Ignore parse errors
    }
  }

  function syncConnectionUI() {
    injectStyles();
    const { banner, toast } = ensureBannerElements();
    const offline = !navigator.onLine;

    if (banner) {
      banner.classList.toggle('visible', offline);
    }
    document.body && document.body.classList.toggle('ke-is-offline', offline);
    setOfflineButtonState(offline);

    if (offline) {
      wasOffline = true;
      setTimeout(maybeRestoreOfflineSnapshot, 1400);
    } else if (wasOffline) {
      wasOffline = false;
      if (toast) {
        toast.classList.add('visible');
        setTimeout(() => toast.classList.remove('visible'), 2500);
      }
      setTimeout(() => {
        if (typeof window.renderView === 'function' && window.location.hash) {
          const tab = window.location.hash.replace('#', '') || 'directories';
          window.renderView(tab);
        }
        if (typeof window.loadAdminNotifications === 'function') {
          window.loadAdminNotifications(false);
        }
      }, 450);
    }
  }

  function initObservers() {
    const contentEl = document.getElementById('content');
    if (contentEl && typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(() => {
        if (!navigator.onLine) {
          setOfflineButtonState(true);
        } else {
          clearTimeout(snapshotTimer);
          snapshotTimer = setTimeout(saveContentSnapshot, 900);
        }
      });
      obs.observe(contentEl, { childList: true, subtree: true });
    }
  }

  registerServiceWorker();

  document.addEventListener('DOMContentLoaded', () => {
    syncConnectionUI();
    initObservers();
  });
  window.addEventListener('online', syncConnectionUI);
  window.addEventListener('offline', syncConnectionUI);
})();