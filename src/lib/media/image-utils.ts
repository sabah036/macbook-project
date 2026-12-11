'use client';

import imageCompression from 'browser-image-compression';

export interface SharpnessResult {
  score: number;
  isBlurry: boolean;
}

/**
 * Estimates image sharpness via 2D Laplacian variance on a downscaled grayscale canvas (FR-1).
 * Lower variance indicates motion blur or out-of-focus text.
 */
export async function checkImageSharpness(
  file: Blob,
  threshold = 45,
): Promise<SharpnessResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { score: 100, isBlurry: false };
  }

  const bitmap = await createImageBitmap(file);
  const targetWidth = Math.min(480, bitmap.width);
  const scale = targetWidth / bitmap.width;
  const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return { score: 100, isBlurry: false };
  }

  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  const { data } = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const gray = new Float32Array(targetWidth * targetHeight);
  for (let i = 0; i < gray.length; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 1; y < targetHeight - 1; y++) {
    for (let x = 1; x < targetWidth - 1; x++) {
      const idx = y * targetWidth + x;
      const lap =
        gray[idx - targetWidth] +
        gray[idx + targetWidth] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }

  if (count === 0) return { score: 100, isBlurry: false };
  const mean = sum / count;
  const variance = sumSq / count - mean * mean;
  const score = Math.round(variance * 10) / 10;

  return {
    score,
    isBlurry: score < threshold,
  };
}

/**
 * Compresses product photos on the phone before upload (FR-5).
 * Never used on spec_originals (FR-10).
 */
export async function compressProductPhoto(file: File): Promise<File> {
  return imageCompression(file, {
    maxSizeMB: 0.45,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/jpeg',
  });
}
