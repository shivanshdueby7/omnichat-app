import { auth, db } from './firebase.js';
import { collection, onSnapshot, query, orderBy, limit, doc, setDoc, serverTimestamp } from "firebase/firestore";
import { compressImage } from './utils/image.js';
import { toast, error as toastError, success } from './utils/toast.js';

const statusBtn = document.getElementById('statusBtn');
const statusOverlay = document.getElementById('statusOverlay');
const closeStatusBtn = document.getElementById('closeStatusBtn');
const currentStoryImg = document.getElementById('currentStoryImg');
const noStoriesText = document.getElementById('noStoriesText');
const addStoryBtn = document.getElementById('addStoryBtn');
const storyUpload = document.getElementById('storyUpload');

let activeStories = [];
let currentIndex = 0;
let storyTimer = null;
let storiesUnsub = null;
const storyStartTimes = new Map();

if (addStoryBtn && storyUpload) {
  addStoryBtn.addEventListener('click', () => storyUpload.click());
  storyUpload.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    storyUpload.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toastError('Only image stories are supported right now');
      return;
    }
    clearTimeout(storyTimer);
    try {
      const { dataUrl } = await compressImage(file, { maxBytes: 750 * 1024 });
      await uploadStory(dataUrl);
      success('Story posted');
    } catch (err) {
      toastError(err.message || 'Failed to post story');
    }
  });
}

async function uploadStory(mediaUrl) {
  if (!auth.currentUser) {
    toastError('Sign in to post a story');
    throw new Error('not signed in');
  }
  try {
    await setDoc(doc(collection(db, "stories")), {
      author_id: auth.currentUser.uid,
      media_url: mediaUrl,
      created_at: new Date().toISOString(),
      _ts: serverTimestamp()
    });
  } catch (error) {
    console.error("Error saving story", error);
    throw error;
  }
}

if (statusBtn && statusOverlay) {
  statusBtn.addEventListener('click', () => {
    statusOverlay.classList.add('active');
    loadStories();
  });
  if (closeStatusBtn) {
    closeStatusBtn.addEventListener('click', () => closeStories());
  }
}

function closeStories() {
  statusOverlay.classList.remove('active');
  clearTimeout(storyTimer);
  currentStoryImg.style.display = 'none';
  noStoriesText.style.display = 'block';
  if (storiesUnsub) { storiesUnsub(); storiesUnsub = null; }
}

function loadStories() {
  if (storiesUnsub) storiesUnsub();
  const q = query(collection(db, 'stories'), orderBy('created_at', 'desc'), limit(10));
  storiesUnsub = onSnapshot(q, (snapshot) => {
    activeStories = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    if (activeStories.length > 0) {
      noStoriesText.style.display = 'none';
      currentIndex = 0;
      playStory();
    } else {
      currentStoryImg.style.display = 'none';
      noStoriesText.style.display = 'block';
    }
  }, (err) => {
    console.error('Stories error', err);
    toastError('Failed to load stories');
  });
}

function playStory() {
  if (currentIndex >= activeStories.length) {
    closeStories();
    return;
  }
  const story = activeStories[currentIndex];
  const src = story.media_url;
  if (!/^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/.test(src || '')) {
    currentIndex++;
    playStory();
    return;
  }
  currentStoryImg.src = src;
  currentStoryImg.style.display = 'block';
  currentStoryImg.onload = () => { currentStoryImg.style.opacity = '1'; };
  currentStoryImg.onerror = () => { currentIndex++; playStory(); };
  clearTimeout(storyTimer);
  storyTimer = setTimeout(() => {
    currentIndex++;
    playStory();
  }, 5000);
}

document.addEventListener('keydown', (e) => {
  if (!statusOverlay || !statusOverlay.classList.contains('active')) return;
  if (e.key === 'ArrowRight' || e.key === ' ') {
    clearTimeout(storyTimer);
    currentIndex++;
    playStory();
  } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
    clearTimeout(storyTimer);
    currentIndex--;
    playStory();
  } else if (e.key === 'Escape') {
    closeStories();
  }
});

if (currentStoryImg) {
  currentStoryImg.addEventListener('click', (e) => {
    const rect = currentStoryImg.getBoundingClientRect();
    if ((e.clientX - rect.left) < rect.width / 2 && currentIndex > 0) {
      clearTimeout(storyTimer);
      currentIndex--;
      playStory();
    } else {
      clearTimeout(storyTimer);
      currentIndex++;
      playStory();
    }
  });
}
