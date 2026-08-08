import { auth, db } from './firebase.js';
import { collection, doc, setDoc, getDoc, onSnapshot, updateDoc, arrayUnion, query, where, addDoc, serverTimestamp } from "firebase/firestore";
import { toast, error as toastError, success, info } from './utils/toast.js';

const iceConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

let pc = null;
let activeCallId = null;
let currentCallDoc = null;
let localStream = null;
let remoteStream = null;
let isCaller = false;
let incomingUnsub = null;
let callUnsub = null;
let candidateFlushTimer = null;
const pendingCandidates = [];

const incomingCallOverlay = document.getElementById('incomingCallOverlay');
const activeCallOverlay = document.getElementById('activeCallOverlay');
const incomingCallName = document.getElementById('incomingCallName');
const acceptCallBtn = document.getElementById('acceptCallBtn');
const declineCallBtn = document.getElementById('declineCallBtn');
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const toggleAudioBtn = document.getElementById('toggleAudioBtn');
const toggleVideoBtn = document.getElementById('toggleVideoBtn');
const endCallBtn = document.getElementById('endCallBtn');
const startVideoBtn = document.getElementById('startVideoBtn');
const startCallBtn = document.getElementById('startCallBtn');

auth.onAuthStateChanged(user => {
  if (incomingUnsub) { incomingUnsub(); incomingUnsub = null; }
  if (user) listenForIncomingCalls(user.uid);
});

function listenForIncomingCalls(userId) {
  if (incomingUnsub) incomingUnsub();
  const callsQuery = query(collection(db, 'calls'), where('target_id', '==', userId), where('status', '==', 'ringing'));
  incomingUnsub = onSnapshot(callsQuery, (snapshot) => {
    snapshot.docChanges().forEach((change) => {
      if (change.type === 'added' && !activeCallId) {
        const data = change.doc.data();
        showIncomingCall(change.doc.id, data);
      }
    });
  }, (err) => {
    console.error('Incoming calls listener error', err);
  });
}

function showIncomingCall(callId, callData) {
  currentCallDoc = { id: callId, ...callData };
  incomingCallName.textContent = callData.caller_name || 'Incoming Call';
  incomingCallOverlay.classList.add('active');
  // Auto-decline after 30s
  setTimeout(() => {
    if (currentCallDoc && currentCallDoc.id === callId && incomingCallOverlay.classList.contains('active')) {
      updateDoc(doc(db, 'calls', callId), { status: 'missed' }).catch(() => {});
      incomingCallOverlay.classList.remove('active');
      currentCallDoc = null;
      info('Missed call');
    }
  }, 30000);
}

acceptCallBtn.onclick = async () => {
  if (!currentCallDoc) return;
  incomingCallOverlay.classList.remove('active');
  await joinCall(currentCallDoc.id);
};

declineCallBtn.onclick = async () => {
  if (currentCallDoc) {
    try { await updateDoc(doc(db, 'calls', currentCallDoc.id), { status: 'declined' }); }
    catch (e) { console.error(e); }
  }
  incomingCallOverlay.classList.remove('active');
  currentCallDoc = null;
};

startVideoBtn.addEventListener('click', async () => {
  const targetId = document.getElementById('activeChat')?.dataset.peerId;
  if (!targetId) { toastError('Open a chat first'); return; }
  await initiateCall('video', targetId);
});

startCallBtn.addEventListener('click', async () => {
  const targetId = document.getElementById('activeChat')?.dataset.peerId;
  if (!targetId) { toastError('Open a chat first'); return; }
  await initiateCall('audio', targetId);
});

async function setupWebRTC(callType) {
  cleanupCall();
  pc = new RTCPeerConnection(iceConfig);
  // Set ICE handler BEFORE creating offer/answer
  pc.onicecandidate = handleIceCandidate;

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: callType === 'video',
      audio: true
    });
  } catch (e) {
    toastError('Camera/mic access denied: ' + (e.message || ''));
    pc = null;
    throw e;
  }

  localVideo.srcObject = localStream;
  localVideo.style.display = (callType === 'video') ? 'block' : 'none';

  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  remoteStream = new MediaStream();
  remoteVideo.srcObject = remoteStream;

  pc.ontrack = event => {
    if (event.streams[0]) {
      event.streams[0].getTracks().forEach(track => remoteStream.addTrack(track));
    }
  };

  pc.onconnectionstatechange = () => {
    if (['failed', 'disconnected', 'closed'].includes(pc?.connectionState)) {
      // Don't tear down immediately on transient disconnect
      if (pc?.connectionState === 'failed') endCallLocally();
    }
  };

  activeCallOverlay.classList.add('active');
}

function handleIceCandidate(event) {
  if (!event.candidate || !activeCallId) return;
  pendingCandidates.push(event.candidate.toJSON());
  if (candidateFlushTimer) return;
  candidateFlushTimer = setTimeout(flushCandidates, 200);
}

async function flushCandidates() {
  candidateFlushTimer = null;
  if (!activeCallId || !pc) return;
  const candidates = pendingCandidates.splice(0);
  if (!candidates.length) return;
  try {
    if (isCaller) {
      await updateDoc(doc(db, 'calls', activeCallId), { caller_candidates: arrayUnion(...candidates) });
    } else {
      await updateDoc(doc(db, 'calls', activeCallId), { target_candidates: arrayUnion(...candidates) });
    }
  } catch (e) {
    console.error('Flush candidates failed', e);
  }
}

async function initiateCall(callType, targetId) {
  if (!auth.currentUser) { toastError('Not signed in'); return; }
  isCaller = true;
  try {
    await setupWebRTC(callType);
  } catch (e) { return; }

  const callDocRef = doc(collection(db, 'calls'));
  activeCallId = callDocRef.id;

  const offerDescription = await pc.createOffer();
  await pc.setLocalDescription(offerDescription);

  const callData = {
    offer: { type: offerDescription.type, sdp: offerDescription.sdp },
    caller_id: auth.currentUser.uid,
    caller_name: auth.currentUser.displayName || auth.currentUser.email || 'Caller',
    target_id: targetId,
    status: 'ringing',
    call_type: callType,
    created_at: new Date().toISOString(),
    caller_candidates: [],
    target_candidates: []
  };

  try {
    await setDoc(callDocRef, callData);
  } catch (e) {
    toastError('Could not start call: ' + e.message);
    endCallLocally();
    return;
  }

  // Listen for answer + remote candidates
  callUnsub = onSnapshot(callDocRef, (snap) => {
    const data = snap.data();
    if (!data) return;
    if (data.status === 'ended' || data.status === 'declined' || data.status === 'missed') {
      endCallLocally();
      if (data.status === 'declined') info('Call declined');
    }
    if (data.answer && isCaller && pc && !pc.currentRemoteDescription) {
      pc.setRemoteDescription(new RTCSessionDescription(data.answer)).catch(e => console.error(e));
    }
    if (pc && pc.remoteDescription) {
      const remote = isCaller ? data.target_candidates : data.caller_candidates;
      if (Array.isArray(remote)) {
        remote.forEach(c => {
          pc.addIceCandidate(new RTCIceCandidate(c)).catch(e => console.error('addIceCandidate', e));
        });
      }
    }
  }, (err) => {
    console.error('Call doc listener error', err);
  });
}

async function joinCall(callId) {
  if (!auth.currentUser) return;
  isCaller = false;
  activeCallId = callId;
  const callDocRef = doc(db, 'calls', callId);
  let callSnap;
  try {
    callSnap = await getDoc(callDocRef);
  } catch (e) {
    toastError('Could not join call');
    return;
  }
  if (!callSnap.exists()) { toastError('Call no longer exists'); return; }
  const callData = callSnap.data();
  if (callData.status !== 'ringing') { toastError('Call already ' + callData.status); return; }

  try { await setupWebRTC(callData.call_type); } catch (e) { return; }

  pc.onicecandidate = handleIceCandidate;

  try {
    await pc.setRemoteDescription(new RTCSessionDescription(callData.offer));
    const answerDescription = await pc.createAnswer();
    await pc.setLocalDescription(answerDescription);
    await updateDoc(callDocRef, {
      answer: { type: answerDescription.type, sdp: answerDescription.sdp },
      status: 'active'
    });
  } catch (e) {
    toastError('Could not connect: ' + e.message);
    endCallLocally();
    return;
  }

  // Listen for remote candidates + hangup
  callUnsub = onSnapshot(callDocRef, (snap) => {
    const data = snap.data();
    if (!data) return;
    if (data.status === 'ended' || data.status === 'declined' || data.status === 'missed') endCallLocally();
    if (pc && pc.remoteDescription) {
      const remote = data.caller_candidates;
      if (Array.isArray(remote)) {
        remote.forEach(c => pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {}));
      }
    }
  }, (err) => { console.error('Call doc error', err); });
}

function endCallLocally() {
  cleanupCall();
  activeCallOverlay.classList.remove('active');
  incomingCallOverlay.classList.remove('active');
  activeCallId = null;
  currentCallDoc = null;
}

function cleanupCall() {
  if (pc) {
    try { pc.close(); } catch (e) {}
    pc = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }
  if (callUnsub) { callUnsub(); callUnsub = null; }
  if (candidateFlushTimer) { clearTimeout(candidateFlushTimer); candidateFlushTimer = null; }
  pendingCandidates.length = 0;
}

endCallBtn.onclick = async () => {
  if (activeCallId) {
    try { await updateDoc(doc(db, 'calls', activeCallId), { status: 'ended' }); } catch (e) {}
  }
  endCallLocally();
};

toggleAudioBtn.onclick = () => {
  const audioTrack = localStream?.getAudioTracks()[0];
  if (audioTrack) {
    audioTrack.enabled = !audioTrack.enabled;
    toggleAudioBtn.style.background = audioTrack.enabled ? 'rgba(255,255,255,0.2)' : 'var(--color-danger)';
  }
};

toggleVideoBtn.onclick = () => {
  const videoTrack = localStream?.getVideoTracks()[0];
  if (videoTrack) {
    videoTrack.enabled = !videoTrack.enabled;
    toggleVideoBtn.style.background = videoTrack.enabled ? 'rgba(255,255,255,0.2)' : 'var(--color-danger)';
  }
};
