window.onerror = function(msg, url, line, col, error) {
  if (window.location.pathname === '/' || window.location.pathname === '/index.html') {
    document.body.innerHTML += '<p style="color:red; text-align:center; font-family: monospace;">' + msg + ' at ' + line + ':' + col + '</p>';
  }
};
window.addEventListener('unhandledrejection', function(event) {
  if (window.location.pathname === '/' || window.location.pathname === '/index.html') {
    document.body.innerHTML += '<p style="color:red; text-align:center; font-family: monospace;">Promise Error: ' + event.reason + '</p>';
  }
});

import { auth, db } from './firebase.js';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  GoogleAuthProvider,
  signInWithRedirect,
  getRedirectResult,
  signInAnonymously
} from "firebase/auth";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";

const getCurrentPage = () => window.location.pathname;

const loginForm = document.getElementById('loginForm');
const signupForm = document.getElementById('signupForm');
const logoutBtn = document.getElementById('logoutBtn');

const AUTH_ERROR_MESSAGES = {
  'auth/email-already-in-use': 'An account with that email already exists. Try logging in.',
  'auth/invalid-email': 'That email address is not valid.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-not-found': 'No account found for that email.',
  'auth/wrong-password': 'Incorrect password.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/invalid-login-credentials': 'Incorrect email or password.',
  'auth/weak-password': 'Password is too weak. Use at least 6 characters.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled. Contact the app admin.',
  'auth/popup-blocked': 'Popup was blocked. Please allow popups or use email/password.',
  'auth/popup-closed-by-user': 'Sign-in window was closed before completing.',
  'auth/cancelled-popup-request': 'Sign-in was cancelled.',
  'auth/unauthorized-domain': 'This app domain is not authorized for sign-in. Use email/password, or add this domain in Firebase Console > Authentication > Settings > Authorized domains.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/redirect-cancelled-by-user': 'Sign-in was cancelled.',
  'auth/redirect-operation-pending': 'A sign-in is already in progress.'
};

function friendlyAuthError(err) {
  if (!err) return 'Unknown error.';
  const code = err.code || '';
  if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
  return (err.message || code || 'Unknown error').replace(/^Firebase:\s*/i, '');
}

function showError(msg) {
  let errorDiv = document.getElementById('errorMsg');
  if (!errorDiv) {
    const container = document.querySelector('.auth-container') || document.body;
    errorDiv = document.createElement('div');
    errorDiv.id = 'errorMsg';
    errorDiv.setAttribute('role', 'alert');
    errorDiv.style.color = '#ef4444';
    errorDiv.style.marginBottom = '1rem';
    errorDiv.style.padding = '1rem';
    errorDiv.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
    errorDiv.style.borderRadius = '8px';
    errorDiv.style.textAlign = 'center';
    errorDiv.style.fontWeight = '500';
    errorDiv.style.fontSize = '0.9rem';
    errorDiv.style.border = '1px solid rgba(239, 68, 68, 0.3)';
    if (loginForm) loginForm.parentElement.insertBefore(errorDiv, loginForm);
    else if (signupForm) signupForm.parentElement.insertBefore(errorDiv, signupForm);
    else container.prepend(errorDiv);
  }
  errorDiv.textContent = msg;
  errorDiv.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function clearError() {
  const errorDiv = document.getElementById('errorMsg');
  if (errorDiv) errorDiv.textContent = '';
}

function setBusy(button, busy) {
  if (!button) return () => {};
  const original = button.dataset.originalText || button.textContent;
  button.dataset.originalText = original;
  if (busy) {
    button.disabled = true;
    button.style.opacity = '0.6';
    button.style.cursor = 'wait';
    button.textContent = 'Please wait…';
  } else {
    button.disabled = false;
    button.style.opacity = '';
    button.style.cursor = '';
    button.textContent = original;
  }
  return () => setBusy(button, false);
}

async function ensureProfile(user, fallbackName) {
  if (!user || !db) return;
  const docRef = doc(db, 'profiles', user.uid);
  const snap = await getDoc(docRef);
  if (snap.exists()) return;
  const email = user.email || '';
  const displayName = user.displayName || user.email?.split('@')[0] || fallbackName || 'User';
  await setDoc(docRef, {
    id: user.uid,
    username: displayName,
    full_name: user.displayName || displayName,
    email,
    avatar_url: user.photoURL || '',
    bio: 'Available',
    status: 'online',
    last_seen: new Date().toISOString(),
    is_online: true,
    is_anonymous: !!user.isAnonymous,
    created_at: new Date().toISOString(),
    _ts: serverTimestamp()
  });
}

async function handleRedirectResult() {
  try {
    const result = await getRedirectResult(auth);
    if (!result) return;
    await ensureProfile(result.user);
    // onAuthStateChanged will handle the redirect; no need to assign here
  } catch (err) {
    showError('Google Sign-in: ' + friendlyAuthError(err));
  }
}

function bindGoogleButton(buttonId) {
  const btn = document.getElementById(buttonId);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    clearError();
    const restore = setBusy(btn, true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithRedirect(auth, provider);
    } catch (err) {
      restore();
      showError('Google Sign-in: ' + friendlyAuthError(err));
    }
  });
}

function bindGuestButton(buttonId) {
  const btn = document.getElementById(buttonId);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    clearError();
    const restore = setBusy(btn, true);
    try {
      const result = await signInAnonymously(auth);
      await ensureProfile(result.user, 'Guest');
      window.location.assign('/pages/chat.html');
    } catch (err) {
      restore();
      showError('Guest sign-in failed: ' + friendlyAuthError(err));
    }
  });
}

if (loginForm) {
  const submitBtn = document.getElementById('loginSubmitBtn');
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!email || !password) {
      showError('Please enter your email and password.');
      return;
    }
    const restore = setBusy(submitBtn, true);
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      await ensureProfile(result.user);
      window.location.assign('/pages/chat.html');
    } catch (err) {
      restore();
      showError(friendlyAuthError(err));
    }
  });
  bindGoogleButton('googleLoginBtn');
  bindGuestButton('guestLoginBtn');
  handleRedirectResult();
}

if (signupForm) {
  const submitBtn = document.getElementById('signupSubmitBtn');
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();
    const name = document.getElementById('signupName').value.trim();
    const email = document.getElementById('signupEmail').value.trim();
    const password = document.getElementById('signupPassword').value;
    if (!name) { showError('Please enter a display name.'); return; }
    if (!email) { showError('Please enter your email.'); return; }
    if (!password || password.length < 6) { showError('Password must be at least 6 characters.'); return; }
    const restore = setBusy(submitBtn, true);
    try {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      await ensureProfile(result.user, name);
      window.location.assign('/pages/chat.html');
    } catch (err) {
      restore();
      showError(friendlyAuthError(err));
    }
  });
  bindGoogleButton('googleSignupBtn');
  bindGuestButton('guestSignupBtn');
  handleRedirectResult();
}

if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    await signOut(auth);
    window.location.assign('/pages/login.html');
  });
}

window.addEventListener('error', (event) => {
  if (getCurrentPage() === '/' || getCurrentPage() === '/index.html') {
    document.body.innerHTML += `<p style="color:red; text-align:center;">Error loading: ${event.message}</p>`;
  }
});

onAuthStateChanged(auth, (user) => {
  const path = getCurrentPage();
  if (user) {
    if (path.includes('login') || path.includes('signup') || path === '/' || path === '/index.html') {
      window.location.assign('/pages/chat.html');
    }
  } else {
    if (path.includes('chat') || path.includes('profile') || path === '/' || path === '/index.html') {
      window.location.assign('/pages/login.html');
    }
  }
}, (error) => {
  if (getCurrentPage() === '/' || getCurrentPage() === '/index.html') {
    document.body.innerHTML += `<p style="color:red; text-align:center;">Auth init error: ${error.message}</p>`;
  }
});
