function escapePubHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Helper function to rebuild the AI Semantic Index
async function autoRebuildIndex() {
  try {
    const indexFn = functions.httpsCallable('rebuildSemanticIndex');
    await indexFn();
    console.log('✅ Semantic index rebuilt successfully');
  } catch (error) {
    console.error('❌ Failed to rebuild semantic index:', error);
  }
}

// Trigger manual publish via Cloud Function
async function triggerPublish(btnElement) {
  const btn = btnElement || document.querySelector('.btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'Publishing...'; }

  try {
    // 1. Rebuild the AI Brain first
    await autoRebuildIndex();

    // 2. Trigger the GitHub Build
    const triggerFn = functions.httpsCallable('triggerPublish');
    await triggerFn();
    
    if (btn) {
      btn.textContent = '✓ Build & AI Index Triggered';
      setTimeout(() => { btn.textContent = '🚀 Publish All Changes'; btn.disabled = false; }, 3000);
    }
    setTimeout(() => {
      if (document.getElementById('buildStatusContent')) loadBuildStatus();
    }, 2500);
  } catch (error) {
    console.error('Publish failed:', error);
    if (btn) {
      btn.textContent = '✗ Failed. Try Again';
      setTimeout(() => { btn.textContent = '🚀 Publish All Changes'; btn.disabled = false; }, 3000);
    }
  }
}

// Load build status from Firestore system/build_status & GitHub Actions
async function loadBuildStatus() {
  const content = document.getElementById('content');
  if (!content) return;

  content.innerHTML = '<h2>Build Status</h2><div style="margin-bottom:1rem; display:flex; gap:0.5rem; flex-wrap:wrap;"><button class="btn-primary" id="btnPublishAll" onclick="triggerPublish(this)" style="width:auto;">🚀 Publish All Changes</button><button class="btn-secondary" onclick="loadBuildStatus()" style="width:auto;">↻ Refresh Status</button></div><div id="dirtyFlagStatusCard" style="margin-bottom:1rem;"></div><div id="buildStatusContent" class="card"><p>Loading build status...</p></div><div class="card" style="margin-top:1rem;"><h3 style="margin-top:0;">Phase 1 Data & Search Maintenance</h3><p style="font-size:0.86rem; color:#475569; margin-bottom:0.75rem;">Safely sync embedded catalogs into scalable <code>marketplaceItems</code> (legacy data preserved) or refresh the full-coverage AI overview map.</p><div style="display:flex; gap:0.5rem; flex-wrap:wrap;"><button type="button" class="btn-secondary" style="width:auto;" onclick="runMarketplaceMigrationAdmin(this)">📦 Migrate Catalogs → marketplaceItems</button><button type="button" class="btn-secondary" style="width:auto;" onclick="runIndexRebuildAdmin(this)">🧠 Rebuild Overview &amp; Search Index</button><button type="button" class="btn-secondary" style="width:auto;" onclick="runBackupNowAdmin(this)">💾 Backup Firestore Now</button></div><div id="maintStatusBox" style="margin-top:0.75rem; font-size:0.85rem; color:#334155;"></div></div>';

  // Load Firestore system/build_status
  try {
    const bSnap = await db.collection('system').doc('build_status').get();
    const bData = bSnap.exists ? bSnap.data() : {};
    const isDirty = bData.dirty === true;
    const parseAnyDate = (v) => {
      if (!v) return null;
      if (typeof v.toDate === 'function') return v.toDate();
      if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
      if (typeof v._seconds === 'number') return new Date(v._seconds * 1000);
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const depDate = parseAnyDate(bData.lastDeployedAt);
    const lastDeployed = depDate
      ? depDate.toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })
      : 'Not yet recorded';
    const lastDirtyAt = bData.lastDirtyAt
      ? new Date(bData.lastDirtyAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })
      : '';
    const dirtyReason = bData.lastDirtyReason || '';

    const dirtyCard = document.getElementById('dirtyFlagStatusCard');
    if (dirtyCard) {
      dirtyCard.innerHTML = `
        <div class="card" style="border-left:4px solid ${isDirty ? '#f59e0b' : '#16a34a'}; background:${isDirty ? '#fffbeb' : '#f0fdf4'};">
          <div style="font-weight:700; color:${isDirty ? '#92400e' : '#166534'}; margin-bottom:4px;">
            ${isDirty ? '🟡 Unpublished Changes Waiting to Build' : '🟢 Site Matches Latest Published Data'}
          </div>
          <div style="font-size:0.88rem; color:#334155;">
            <strong>Last Successful Deploy:</strong> ${escapePubHtml(lastDeployed)}<br>
            ${isDirty && dirtyReason ? `<strong>Pending Change:</strong> ${escapePubHtml(dirtyReason)}${lastDirtyAt ? ' (' + escapePubHtml(lastDirtyAt) + ')' : ''}` : ''}
          </div>
        </div>
      `;
    }
  } catch (err) {
    console.warn('Could not read system/build_status:', err.message);
  }

  try {
    const response = await fetch('https://api.github.com/repos/stevemacharia356-lgtm/directory-engine/actions/runs?per_page=1');
    const data = await response.json();
    
    if (data.workflow_runs && data.workflow_runs.length > 0) {
      const run = data.workflow_runs[0];
      const statusColor = run.status === 'completed' ? (run.conclusion === 'success' ? '#28a745' : '#dc3545') : '#ffc107';
      const statusText = run.status === 'completed' ? run.conclusion : run.status;
      const timestamp = new Date(run.created_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' });

      document.getElementById('buildStatusContent').innerHTML = '<div style="display:flex; align-items:center; gap:1rem;"><div style="width:20px; height:20px; border-radius:50%; background:' + statusColor + ';"></div><div><strong>GitHub Actions Status:</strong> ' + escapePubHtml(statusText) + '<br><strong>Last build:</strong> ' + escapePubHtml(timestamp) + '<br><a href="' + escapePubHtml(run.html_url) + '" target="_blank" rel="noopener noreferrer">View logs on GitHub →</a></div></div>';

      if (run.status === 'in_progress') {
        setTimeout(loadBuildStatus, 30000);
      }
    } else {
      document.getElementById('buildStatusContent').innerHTML = '<p>No build runs found yet.</p>';
    }
  } catch (error) {
    document.getElementById('buildStatusContent').innerHTML = '<p>Could not load build status. Check your internet connection.</p>';
  }
}

async function runMarketplaceMigrationAdmin(btn) {
  const box = document.getElementById('maintStatusBox');
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Migrating catalogs...'; }
  if (box) box.textContent = 'Scanning directories and businesses into marketplaceItems...';
  try {
    const fn = functions.httpsCallable('adminMigrateMarketplaceItems');
    const res = await fn({});
    const d = res.data || {};
    if (box) {
      box.innerHTML = '✅ <strong>Migration Complete:</strong> ' +
        (d.directoriesScanned || 0) + ' directories & ' +
        (d.businessesScanned || 0) + ' businesses scanned • <strong>' +
        (d.totalItemsSynced || 0) + '</strong> items synced (' +
        (d.seoEligibleCount || 0) + ' SEO-ready).';
    }
  } catch (err) {
    if (box) box.innerHTML = '❌ Migration error: ' + escapePubHtml(err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}

async function runIndexRebuildAdmin(btn) {
  const box = document.getElementById('maintStatusBox');
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Rebuilding index...'; }
  if (box) box.textContent = 'Rebuilding full-coverage overview and searchIndex...';
  try {
    const fn = functions.httpsCallable('rebuildSemanticIndex');
    const res = await fn({});
    const d = res.data || {};
    if (box) {
      box.innerHTML = '✅ <strong>Search &amp; Overview Rebuilt:</strong> ' +
        (d.count || 0) + ' directories • ' +
        (d.listingsIndexed || 0) + ' listings • ' +
        (d.businessesIndexed || 0) + ' businesses indexed.';
    }
  } catch (err) {
    if (box) box.innerHTML = '❌ Index rebuild error: ' + escapePubHtml(err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}

async function runBackupNowAdmin(btn) {
  const box = document.getElementById('maintStatusBox');
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Starting backup...'; }
  try {
    const fn = functions.httpsCallable('adminRunBackupNow');
    const res = await fn({});
    const d = res.data || {};
    if (box) box.innerHTML = '✅ <strong>Backup started:</strong> ' + escapePubHtml(d.backupPath || d.status || 'Queued');
  } catch (err) {
    if (box) box.innerHTML = '❌ Backup error: ' + escapePubHtml(err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}