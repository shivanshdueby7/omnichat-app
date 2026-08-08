import { auth, db } from './firebase.js';
import { collection, doc, setDoc } from "firebase/firestore";
import { compressImage } from './utils/image.js';
import { toast, error as toastError, success } from './utils/toast.js';

const attachBtn = document.getElementById('attachBtn');
const mediaUpload = document.getElementById('mediaUpload');

if (attachBtn && mediaUpload) {
  attachBtn.addEventListener('click', () => mediaUpload.click());
  mediaUpload.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    mediaUpload.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toastError('Only images are supported in this demo');
      return;
    }
    try {
      const { dataUrl, bytes } = await compressImage(file);
      const kb = Math.round(bytes / 1024);
      await sendMediaMessage(dataUrl, 'image');
      success(`Sent image (${kb} KB)`);
    } catch (err) {
      toastError(err.message || 'Failed to send image');
    }
  });
}

async function sendMediaMessage(mediaUrl, type) {
  const activeChatElem = document.getElementById('activeChat');
  if (!activeChatElem || activeChatElem.style.display === 'none') {
    toastError('Select a chat first');
    return;
  }
  const currentChatId = window.currentChatId;
  if (!currentChatId || !auth.currentUser) {
    toastError('Chat not ready');
    return;
  }
  try {
    await setDoc(doc(collection(db, "messages")), {
      conversation_id: currentChatId,
      sender_id: auth.currentUser.uid,
      content: mediaUrl,
      message_type: type,
      created_at: new Date().toISOString()
    });
  } catch (error) {
    toastError('Failed: ' + (error.message || 'unknown'));
    throw error;
  }
}
