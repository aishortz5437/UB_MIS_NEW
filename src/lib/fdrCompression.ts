export interface CompressedFdrResult {
  file: File;
  originalSizeKb: number;
  compressedSizeKb: number;
}

const MAX_DIMENSION = 800;
const TARGET_MAX_KB = 10;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image for compression'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Compresses an FDR scan/photo to ~80-120 KB WebP (grayscale by default)
 * while keeping small account numbers and letters crisp and readable.
 */
export async function compressFdrAttachment(
  file: File,
  options: { grayscale?: boolean } = { grayscale: true }
): Promise<CompressedFdrResult> {
  const originalSizeKb = Math.max(1, Math.round(file.size / 1024));

  // Pass through PDFs or already tiny files
  if (file.type === 'application/pdf' || !file.type.startsWith('image/')) {
    return { file, originalSizeKb, compressedSizeKb: originalSizeKb };
  }

  const img = await loadImage(file);
  let { width, height } = img;

  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    if (width >= height) {
      height = Math.round((height * MAX_DIMENSION) / width);
      width = MAX_DIMENSION;
    } else {
      width = Math.round((width * MAX_DIMENSION) / height);
      height = MAX_DIMENSION;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { file, originalSizeKb, compressedSizeKb: originalSizeKb };
  }

  if (options.grayscale !== false) {
    ctx.filter = 'grayscale(100%) contrast(110%)';
  }
  ctx.drawImage(img, 0, 0, width, height);

  const mimeType = 'image/webp';
  let bestBlob: Blob | null = null;

  for (const quality of [0.75, 0.65, 0.55, 0.45]) {
    const blob = await canvasToBlob(canvas, mimeType, quality);
    if (!blob) break;
    bestBlob = blob;
    if (blob.size / 1024 <= TARGET_MAX_KB) {
      break;
    }
  }

  if (!bestBlob) {
    return { file, originalSizeKb, compressedSizeKb: originalSizeKb };
  }

  const baseName = file.name.replace(/\.[^.]+$/, '');
  const compressedFile = new File([bestBlob], `${baseName}.webp`, {
    type: bestBlob.type || mimeType,
  });

  return {
    file: compressedFile,
    originalSizeKb,
    compressedSizeKb: Math.max(1, Math.round(compressedFile.size / 1024)),
  };
}
