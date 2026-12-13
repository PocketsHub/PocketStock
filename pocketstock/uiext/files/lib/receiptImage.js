// Shrinks a large receipt photo in the browser before upload (the server keeps its 5 MB cap).
import { needsDownscale, scaledSize, jpegName, DOWNSCALE_QUALITY } from "./salelogic.js";

// File -> drawable source with width/height, or throws when the browser cannot decode it
async function decode(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (_) { /* fall back to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Returns a JPEG re-encoded at most DOWNSCALE_MAX_EDGE px on the long edge when the file is over
// DOWNSCALE_OVER_BYTES and the browser can decode it; otherwise (small file, HEIC on Chrome, any
// failure, or a result that is not smaller) the original file unchanged.
export async function prepareReceipt(file) {
  if (!needsDownscale(file)) return file;
  try {
    const src = await decode(file);
    const size = scaledSize(src.naturalWidth || src.width, src.naturalHeight || src.height);
    if (!size) return file;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext("2d").drawImage(src, 0, 0, size.width, size.height);
    src.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", DOWNSCALE_QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: Date.now() });
  } catch (_) {
    return file;
  }
}
