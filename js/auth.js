// Hardened Admin Auth Gate — strictly blocks non-admin accounts at login level
const ADMIN_UID = 'HeFAnMcMYmezlygWylwOSga7OEv1';

async function isAuthorizedAdminUser(user) {
  if (!user) return false;
  if (user.uid === ADMIN_UID) return true;
  try {
    const tokenResult = await user.getIdTokenResult(navigator.onLine);
    return Boolean(tokenResult && tokenResult.claims && tokenResult.claims.admin === true);
  } catch (err) {
    return false;
  }
}

function showUnauthorizedBannerIfNeeded() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('reason') === 'unauthorized') {
      const existing = document.getElementById('adminUnauthorizedBanner');
      if (existing) return;
      const box = document.createElement('div');
      box.id = 'adminUnauthorizedBanner';
      box.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);background:#fef2f2;color:#991b1b;border:1px solid #fecaca;padding:12px 18px;border-radius:10px;font-size:14px;font-weight:700;z-index:99999;box-shadow:0 10px 25px rgba(0,0,0,0.12);max-width:92vw;text-align:center;';
      box.textContent = 'Access denied: this portal is restricted to Kedirectory Admin.';
      document.body.appendChild(box);
      setTimeout(() => { if (box.parentNode) box.remove(); }, 7000);
    }
  } catch (e) {}
}

auth.onAuthStateChanged(async (user) => {
  const currentPath = window.location.pathname;
  const isLoginPage = currentPath.includes('index.html') || currentPath === '/' || currentPath.endsWith('/directory-dashboard/');

  if (user) {
    const allowed = await isAuthorizedAdminUser(user);
    if (!allowed) {
      await auth.signOut().catch(() => {});
      if (!isLoginPage) {
        window.location.replace('index.html?reason=unauthorized');
      } else {
        showUnauthorizedBannerIfNeeded();
      }
      return;
    }

    if (isLoginPage) {
      window.location.replace('dashboard.html');
    }
  } else {
    if (!isLoginPage) {
      window.location.replace('index.html');
    } else {
      showUnauthorizedBannerIfNeeded();
    }
  }
});

// Login function (rejects non-admin immediately before dashboard redirect)
async function login(email, password) {
  const cred = await auth.signInWithEmailAndPassword(email, password);
  const allowed = await isAuthorizedAdminUser(cred.user);
  if (!allowed) {
    await auth.signOut().catch(() => {});
    throw new Error('Access denied. This portal is restricted to Kedirectory Admin.');
  }
  return cred;
}

// Logout function
function logout() {
  return auth.signOut();
}

window.isAuthorizedAdminUser = isAuthorizedAdminUser;