/**
 * Compresses uploaded product images into compact WebP/JPEG DataURLs
 * so IndexedDB stays fast and backup JSON exports stay lightweight.
 */
export async function compressImageToDataUrl(
  file: File,
  maxSide = 320,
  quality = 0.78
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Please choose a valid image file (PNG, JPG, WebP, or SVG).' };
  }
  if (file.size > 4_000_000) {
    return { ok: false, error: 'Image is too large (max 4 MB).' };
  }

  // Keep tiny SVG files as-is
  if (file.type === 'image/svg+xml') {
    if (file.size > 150_000) {
      return { ok: false, error: 'Keep SVG files under 150 KB.' };
    }
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve({ ok: true, dataUrl: reader.result })
          : resolve({ ok: false, error: 'Could not read SVG file.' });
      reader.onerror = () => resolve({ ok: false, error: 'Failed to read SVG file.' });
      reader.readAsDataURL(file);
    });
  }

  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, error: 'Failed to read image.' });
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        resolve({ ok: false, error: 'Empty image data.' });
        return;
      }
      const img = new Image();
      img.onerror = () => resolve({ ok: false, error: 'Unsupported or corrupted image.' });
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ ok: true, dataUrl: src });
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/webp', quality);
          if (!out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', quality);
          }
          resolve({ ok: true, dataUrl: out });
        } catch {
          resolve({ ok: false, error: 'Could not compress image.' });
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  );
}
