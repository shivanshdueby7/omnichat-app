import { auth, db, storage } from './firebase.js';
import {
  collection, query, where, orderBy, onSnapshot,
  addDoc, doc, setDoc, getDocs, serverTimestamp,
  getDoc, limit, deleteDoc, updateDoc
} from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { toast, success, error as toastError, info } from './utils/toast.js';
import { confirmDialog } from './utils/confirm.js';

let currentUser = null;
let currentChatId = null;
let currentPeerId = null;
let unsubscribeMessages = null;
let unsubscribeChats = null;
let presenceHeartbeat = null;
const profileCache = new Map();

const chatList = document.getElementById('chatList');
const noChatSelected = document.getElementById('noChatSelected');
const activeChat = document.getElementById('activeChat');
const activeChatName = document.getElementById('activeChatName');
const messagesContainer = document.getElementById('messagesContainer');
const messageForm = document.getElementById('messageForm');
const messageInput = document.getElementById('messageInput');
const newChatBtn = document.getElementById('newChatBtn');
const chatHeader = document.getElementById('chatHeader');
const rightPanel = document.getElementById('rightPanel');

if (chatHeader && rightPanel) {
  chatHeader.addEventListener('click', () => {
    rightPanel.style.display = (rightPanel.style.display === 'none' || rightPanel.style.display === '') ? 'flex' : 'none';
  });
}

onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUser = user;
    await ensureProfile(user);
    await loadUserProfile();
    loadChats();
    startPresence();
  } else {
    cleanupOnLogout();
    window.location.href = '/pages/login.html';
  }
});

window.addEventListener('beforeunload', cleanupOnLogout);

async function ensureProfile(user) {
  if (!user || !db) return;
  const ref = doc(db, 'profiles', user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  const email = user.email || '';
  const baseName = user.displayName || (email ? email.split('@')[0] : 'user');
  const username = baseName.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30) || 'user' + Date.now().toString(36).slice(-4);
  await setDoc(ref, {
    id: user.uid,
    username,
    full_name: user.displayName || username,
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

async function loadUserProfile() {
  if (!currentUser) return;
  const ref = doc(db, "profiles", currentUser.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const data = snap.data();
  const el = (id) => document.getElementById(id);
  if (el('currentUserName')) el('currentUserName').textContent = data.full_name || data.username;
  if (el('currentUserIdDisp')) {
    el('currentUserIdDisp').textContent = 'ID: ' + data.id;
    el('currentUserIdDisp').onclick = () => copyToClipboard(data.id, el('currentUserIdDisp'));
  }
}

function copyToClipboard(text, el) {
  const finish = () => {
    if (!el) return;
    const original = el.textContent;
    el.textContent = 'Copied!';
    el.style.color = '#00ff88';
    setTimeout(() => { el.textContent = original; el.style.color = ''; }, 1500);
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(finish).catch(() => fallbackCopy(text, finish));
  } else {
    fallbackCopy(text, finish);
  }
}

function fallbackCopy(text, onDone) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    if (onDone) onDone();
  } catch (e) {
    toastError('Copy failed');
  }
}

function startPresence() {
  if (presenceHeartbeat) clearInterval(presenceHeartbeat);
  const ref = doc(db, 'profiles', currentUser.uid);
  setDoc(ref, { is_online: true, last_seen: new Date().toISOString() }, { merge: true }).catch(() => {});
  presenceHeartbeat = setInterval(() => {
    if (!currentUser) return;
    setDoc(ref, { is_online: true, last_seen: new Date().toISOString() }, { merge: true }).catch(() => {});
  }, 30000);
  window.addEventListener('beforeunload', () => {
    setDoc(ref, { is_online: false, last_seen: new Date().toISOString() }, { merge: true }).catch(() => {});
  });
}

if (newChatBtn) {
  const addFriendModal = document.getElementById('addFriendModal');
  const cancelAddFriendBtn = document.getElementById('cancelAddFriendBtn');
  const confirmAddFriendBtn = document.getElementById('confirmAddFriendBtn');
  const addFriendInput = document.getElementById('addFriendInput');
  const addFriendModalYourId = document.getElementById('addFriendModalYourId');

  newChatBtn.addEventListener('click', () => {
    if (addFriendModal && currentUser) {
      if (addFriendModalYourId) {
        addFriendModalYourId.textContent = currentUser.uid;
        addFriendModalYourId.onclick = () => copyToClipboard(currentUser.uid, addFriendModalYourId);
      }
      if (addFriendInput) addFriendInput.value = '';
      addFriendModal.style.display = 'flex';
    }
  });

  if (cancelAddFriendBtn) {
    cancelAddFriendBtn.addEventListener('click', () => {
      addFriendModal.style.display = 'none';
    });
  }

  if (confirmAddFriendBtn) {
    confirmAddFriendBtn.addEventListener('click', async () => {
      const targetId = (addFriendInput?.value || '').trim();
      if (!targetId) { warn('Please enter a user ID'); return; }
      if (targetId === currentUser.uid) { warn("You can't add yourself"); return; }

      const restore = buttonBusy(confirmAddFriendBtn, 'Sending request...');
      try {
        const targetRef = doc(db, "profiles", targetId);
        const targetSnap = await getDoc(targetRef);
        if (!targetSnap.exists()) {
          toastError('User not found. Check the ID and try again.');
          return;
        }
        // Add to our own contacts (status=pending) and to recipient's incoming requests
        await setDoc(doc(db, "profiles", currentUser.uid, "contacts", targetId), {
          contact_id: targetId,
          added_at: new Date().toISOString(),
          status: 'pending'
        });
        await setDoc(doc(db, "contact_requests", targetId, "incoming", currentUser.uid), {
          sender_id: currentUser.uid,
          created_at: new Date().toISOString()
        });
        success('Contact request sent');
        addFriendModal.style.display = 'none';
      } catch (err) {
        toastError('Failed: ' + (err.message || 'unknown error'));
      } finally {
        restore();
      }
    });
  }
}

function loadChats() {
  if (unsubscribeChats) unsubscribeChats();
  chatList.innerHTML = '<div style="padding:1rem;color:var(--color-text-muted);">Loading chats...</div>';

  const q = collection(db, "profiles", currentUser.uid, "contacts");
  unsubscribeChats = onSnapshot(q, async (snapshot) => {
    if (snapshot.empty) {
      chatList.innerHTML = '<div style="padding:1rem;color:var(--color-text-muted);text-align:center;font-size:0.9rem;">No contacts yet. Tap "Add Friend" to start.</div>';
      return;
    }

    const ids = snapshot.docs.map(d => d.id);
    const missing = ids.filter(id => !profileCache.has(id));
    if (missing.length) {
      try {
        const fetched = await Promise.all(missing.map(id => getDoc(doc(db, "profiles", id))));
        fetched.forEach((snap, i) => {
          if (snap.exists()) profileCache.set(missing[i], snap.data());
        });
      } catch (e) {
        console.error('Profile fetch error', e);
      }
    }

    const profiles = ids.map(id => profileCache.get(id)).filter(Boolean);
    profiles.sort((a, b) => (a.username || '').localeCompare(b.username || ''));

    chatList.innerHTML = '';
    const frag = document.createDocumentFragment();
    profiles.forEach(profile => frag.appendChild(buildChatItem(profile)));
    chatList.appendChild(frag);
  }, (err) => {
    console.error('Chat list snapshot error', err);
    chatList.innerHTML = '<div style="padding:1rem;color:var(--color-danger,#d32f2f);">Error loading chats</div>';
  });
}

function buildChatItem(profile) {
  const div = document.createElement('div');
  div.className = 'chat-item';
  div.dataset.id = profile.id;
  div.innerHTML = '';
  const info = document.createElement('div');
  info.className = 'chat-item-info';
  const name = document.createElement('div');
  name.className = 'chat-item-name';
  name.textContent = profile.username || 'Unknown';
  const msg = document.createElement('div');
  msg.className = 'chat-item-msg';
  msg.textContent = profile.status || 'Available';
  info.appendChild(name);
  info.appendChild(msg);
  const actions = document.createElement('div');
  actions.className = 'chat-item-actions';
  const callBtn = document.createElement('button');
  callBtn.className = 'icon-btn call-btn';
  callBtn.title = 'Call';
  callBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/></svg>';
  callBtn.onclick = (e) => {
    e.stopPropagation();
    openChat(profile);
    setTimeout(() => document.getElementById('startCallBtn')?.click(), 100);
  };
  const delBtn = document.createElement('button');
  delBtn.className = 'icon-btn del-btn';
  delBtn.title = 'Remove';
  delBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 6L6 19M6 6l13 13"/></svg>';
  delBtn.onclick = async (e) => {
    e.stopPropagation();
    const ok = await confirmDialog({ title: 'Remove contact', message: `Remove ${profile.username} from your contacts?`, confirmText: 'Remove', danger: true });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, "profiles", currentUser.uid, "contacts", profile.id));
      success('Contact removed');
    } catch (err) {
      toastError('Failed: ' + err.message);
    }
  };
  actions.appendChild(callBtn);
  actions.appendChild(delBtn);
  div.appendChild(info);
  div.appendChild(actions);
  div.addEventListener('click', () => {
    document.querySelectorAll('.chat-item').forEach(el => el.classList.remove('active'));
    div.classList.add('active');
    openChat(profile);
  });
  return div;
}

const backToSidebar = document.getElementById('backToSidebar');
if (backToSidebar) {
  backToSidebar.onclick = (e) => {
    e.stopPropagation();
    document.querySelector('.sidebar').style.display = 'flex';
    document.querySelector('.chat-area').style.display = 'none';
    document.querySelector('.chat-area').classList.remove('active');
  };
}

window.addEventListener('resize', () => {
  if (window.innerWidth > 768) {
    document.querySelector('.sidebar').style.display = 'flex';
    document.querySelector('.chat-area').style.display = 'flex';
  } else if (activeChat && activeChat.style.display === 'flex') {
    document.querySelector('.sidebar').style.display = 'none';
  } else {
    document.querySelector('.chat-area').style.display = 'none';
  }
});

async function openChat(otherUser) {
  if (!otherUser || !otherUser.id || !currentUser) {
    toastError('Cannot open chat: invalid user');
    return;
  }
  const ids = [currentUser.uid, otherUser.id].sort();
  currentChatId = ids.join('_');
  currentPeerId = otherUser.id;
  window.currentChatId = currentChatId;
  window.currentPeerId = currentPeerId;

  noChatSelected.style.display = 'none';
  activeChat.style.display = 'flex';
  activeChat.dataset.peerId = otherUser.id;

  if (window.innerWidth <= 768) {
    document.querySelector('.sidebar').style.display = 'none';
    document.querySelector('.chat-area').style.display = 'flex';
    document.querySelector('.chat-area').classList.add('active');
    if (backToSidebar) backToSidebar.style.display = 'flex';
  }

  activeChatName.textContent = otherUser.username || 'Unknown';
  const panelName = document.getElementById('panelName');
  if (panelName) panelName.textContent = otherUser.username || 'Unknown';

  try {
    const convRef = doc(db, "conversations", currentChatId);
    const convSnap = await getDoc(convRef);
    if (!convSnap.exists()) {
      await setDoc(convRef, {
        id: currentChatId,
        type: 'direct',
        created_by: currentUser.uid,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, { merge: true });
      await setDoc(doc(db, `conversations/${currentChatId}/members`, currentUser.uid), {
        user_id: currentUser.uid, role: 'admin', joined_at: new Date().toISOString()
      });
      await setDoc(doc(db, `conversations/${currentChatId}/members`, otherUser.id), {
        user_id: otherUser.id, role: 'member', joined_at: new Date().toISOString()
      });
    } else {
      // Make sure I'm a member (could happen if the other side created it)
      const myMember = await getDoc(doc(db, `conversations/${currentChatId}/members`, currentUser.uid));
      if (!myMember.exists()) {
        await setDoc(doc(db, `conversations/${currentChatId}/members`, currentUser.uid), {
          user_id: currentUser.uid, role: 'member', joined_at: new Date().toISOString()
        });
      }
    }
  } catch (e) {
    console.error('Error ensuring conversation', e);
    toastError('Could not open chat');
    return;
  }

  loadMessages();
}

function isNearBottom() {
  if (!messagesContainer) return true;
  const threshold = 100;
  return (messagesContainer.scrollTop + messagesContainer.clientHeight) >= (messagesContainer.scrollHeight - threshold);
}

function loadMessages() {
  if (unsubscribeMessages) unsubscribeMessages();
  messagesContainer.innerHTML = '';
  const wasNearBottom = true;
  const q = query(
    collection(db, "messages"),
    where("conversation_id", "==", currentChatId),
    orderBy("created_at", "asc"),
    limit(200)
  );
  let initial = true;
  unsubscribeMessages = onSnapshot(q, (snapshot) => {
    snapshot.docChanges().forEach((change) => {
      if (change.type === "added") {
        const el = document.getElementById(change.doc.id);
        if (!el) renderMessage(change.doc.data(), change.doc.id);
      } else if (change.type === "removed") {
        const el = document.getElementById(change.doc.id);
        if (el) el.remove();
      } else if (change.type === "modified") {
        const el = document.getElementById(change.doc.id);
        if (el) el.remove();
        renderMessage(change.doc.data(), change.doc.id);
      }
    });
    if (initial || wasNearBottom) {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
    initial = false;
  }, (err) => {
    console.error('Messages snapshot error', err);
    toastError('Failed to load messages');
  });
}

function renderMessage(msg, id) {
  if (!currentUser) return;
  if (document.getElementById(id)) return;
  const isMine = msg.sender_id === currentUser.uid;
  const div = document.createElement('div');
  div.className = `message-bubble ${isMine ? 'message-out' : 'message-in'}`;
  div.id = id;
  div.dataset.senderId = msg.sender_id;

  const content = document.createElement('div');
  content.className = 'message-content';

  if (msg.message_type === 'image') {
    if (/^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/.test(msg.content || '')) {
      const img = document.createElement('img');
      img.src = msg.content;
      img.loading = 'lazy';
      img.alt = 'Image attachment';
      img.style.cssText = 'max-width:100%;border-radius:8px;cursor:pointer;display:block;';
      img.addEventListener('click', () => window.open(msg.content, '_blank'));
      content.appendChild(img);
    } else {
      content.textContent = '[invalid image]';
    }
  } else if (msg.message_type === 'text' || !msg.message_type) {
    content.textContent = msg.content || '';
  } else {
    content.textContent = `[${msg.message_type}] ${msg.content || ''}`;
  }

  const meta = document.createElement('div');
  meta.className = 'message-time';
  try {
    const t = new Date(msg.created_at);
    meta.textContent = isNaN(t.getTime()) ? '' : t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (e) { meta.textContent = ''; }

  div.appendChild(content);
  div.appendChild(meta);
  messagesContainer.appendChild(div);
}

if (messageForm) {
  messageForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = (messageInput.value || '').trim();
    if (!text || !currentChatId || !currentUser) return;
    messageInput.value = '';
    try {
      await setDoc(doc(collection(db, "messages")), {
        conversation_id: currentChatId,
        sender_id: currentUser.uid,
        content: text,
        message_type: 'text',
        created_at: new Date().toISOString(),
        _ts: serverTimestamp()
      });
    } catch (error) {
      toastError('Send failed: ' + (error.message || 'unknown'));
      messageInput.value = text;
    }
  });
}

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Log out', message: 'Are you sure you want to log out?', confirmText: 'Log out' });
    if (!ok) return;
    try { await signOut(auth); } catch (e) { toastError('Logout failed'); }
  });
}

const chatOptionsBtn = document.getElementById('chatOptionsBtn');
const chatOptionsMenu = document.getElementById('chatOptionsMenu');
const clearChatBtn = document.getElementById('clearChatBtn');
const removeContactBtn = document.getElementById('removeContactBtn');

if (chatOptionsBtn && chatOptionsMenu) {
  chatOptionsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    chatOptionsMenu.style.display = chatOptionsMenu.style.display === 'block' ? 'none' : 'block';
  });
  document.addEventListener('click', (e) => {
    if (!chatOptionsMenu.contains(e.target) && e.target !== chatOptionsBtn && !chatOptionsBtn.contains(e.target)) {
      chatOptionsMenu.style.display = 'none';
    }
  });

  if (clearChatBtn) {
    clearChatBtn.addEventListener('click', async () => {
      if (!currentChatId || !currentUser) return;
      const ok = await confirmDialog({
        title: 'Clear chat',
        message: 'This will delete all messages for everyone in this chat. Continue?',
        confirmText: 'Clear all',
        danger: true
      });
      if (!ok) return;
      try {
        const q = query(collection(db, "messages"), where("conversation_id", "==", currentChatId));
        const qs = await getDocs(q);
        await Promise.all(qs.docs.map(d => deleteDoc(doc(db, "messages", d.id))));
        success('Chat cleared');
      } catch (e) {
        toastError('Failed: ' + e.message);
      }
    });
  }

  if (removeContactBtn) {
    removeContactBtn.addEventListener('click', async () => {
      const peerId = activeChat?.dataset.peerId;
      if (!peerId || !currentUser) return;
      const ok = await confirmDialog({
        title: 'Remove contact',
        message: 'Remove this contact from your list?',
        confirmText: 'Remove',
        danger: true
      });
      if (!ok) return;
      try {
        await deleteDoc(doc(db, "profiles", currentUser.uid, "contacts", peerId));
        success('Removed');
        activeChat.style.display = 'none';
        noChatSelected.style.display = 'flex';
      } catch (e) {
        toastError('Failed: ' + e.message);
      }
    });
  }
}

function buttonBusy(btn, busyText) {
  if (!btn) return () => {};
  const original = btn.textContent;
  btn.disabled = true;
  btn.style.opacity = '0.6';
  btn.textContent = busyText;
  return () => { btn.disabled = false; btn.style.opacity = ''; btn.textContent = original; };
}

function cleanupOnLogout() {
  if (unsubscribeMessages) { unsubscribeMessages(); unsubscribeMessages = null; }
  if (unsubscribeChats) { unsubscribeChats(); unsubscribeChats = null; }
  if (presenceHeartbeat) { clearInterval(presenceHeartbeat); presenceHeartbeat = null; }
  if (currentUser) {
    setDoc(doc(db, 'profiles', currentUser.uid), { is_online: false, last_seen: new Date().toISOString() }, { merge: true }).catch(() => {});
  }
  profileCache.clear();
  currentUser = null;
  currentChatId = null;
  currentPeerId = null;
}

if ("Notification" in window && Notification.permission === 'default') {
  // Defer permission request until first user interaction
  const requestOnce = () => {
    Notification.requestPermission();
    document.removeEventListener('click', requestOnce);
    document.removeEventListener('touchstart', requestOnce);
  };
  document.addEventListener('click', requestOnce, { once: true });
  document.addEventListener('touchstart', requestOnce, { once: true });
}
