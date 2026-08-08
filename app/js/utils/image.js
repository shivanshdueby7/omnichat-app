export function compressImage(file, opts = {}) {
  const {
    maxWidth = 800,
    quality = 0.8,
    mimeType = 'image/webp',
    maxBytes = 900 * 1024
  } = opts;
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('Not an image file'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to decode image'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl;
        try {
          dataUrl = canvas.toDataURL(mimeType, quality);
        } catch (e) {
          reject(new Error('Canvas export failed: ' + (e?.message || 'unknown')));
          return;
        }
        // Base64 -> byte length
        const b64 = dataUrl.split(',')[1] || '';
        const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
        if (bytes > maxBytes) {
          reject(new Error('Compressed image too large (' + Math.round(bytes / 1024) + ' KB)'));
          return;
        }
        resolve({ dataUrl, bytes, width, height });
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

export function getBase64Bytes(dataUrl) {
  const b64 = (dataUrl.split(',')[1]) || '';
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}
