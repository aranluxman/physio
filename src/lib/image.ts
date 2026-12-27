/** Longest side sent to the AI. Enough to read handwriting, small enough to send on phone data. */
const MAX_SIDE = 1600;

async function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error(`"${file.name}" could not be opened. Use a JPG or PNG photo.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Shrink a photo to a JPEG data URL. Redrawing also drops its location data. */
export async function photoToDataUrl(file: File): Promise<string> {
  const img = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not read the photo.');
  // A see-through PNG would otherwise come out as black on black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}
