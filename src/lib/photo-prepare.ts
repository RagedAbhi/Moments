// Runs in the browser only (spec 0006 upload flow, steps 1 and 2). Turns a picked file into an upright
// JPEG with a longest side of at most 2000 pixels, plus a small thumbnail. Re-encoding through a canvas
// also drops GPS and other camera data (spec 0001).

export const MAIN_SIDE = 2000;
export const THUMB_SIDE = 480;
export const MAIN_BYTES_MAX = 5 * 1024 * 1024;

export const PREPARE_MESSAGES = {
  unreadable: "This photo can't be read in this browser.",
  tooLarge: "This photo is too large even after shrinking.",
} as const;

export class PrepareError extends Error {}

export type PreparedPhoto = { main: Blob; thumb: Blob; width: number; height: number };

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/** Draws the bitmap with its longest side at most `side`, never scaling up. */
function draw(bitmap: ImageBitmap, side: number): HTMLCanvasElement {
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new PrepareError(PREPARE_MESSAGES.unreadable);
  // A transparent PNG would turn black as a JPEG, so paint white first.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (file.type && !file.type.startsWith("image/")) throw new PrepareError(PREPARE_MESSAGES.unreadable);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PrepareError(PREPARE_MESSAGES.unreadable);
  }

  try {
    const canvas = draw(bitmap, MAIN_SIDE);
    let main: Blob | null = null;
    for (const quality of [0.82, 0.7, 0.6]) {
      main = await toJpeg(canvas, quality);
      if (main && main.size <= MAIN_BYTES_MAX) break;
    }
    if (!main || main.size === 0) throw new PrepareError(PREPARE_MESSAGES.unreadable);
    if (main.size > MAIN_BYTES_MAX) throw new PrepareError(PREPARE_MESSAGES.tooLarge);

    const thumb = await toJpeg(draw(bitmap, THUMB_SIDE), 0.75);
    if (!thumb || thumb.size === 0) throw new PrepareError(PREPARE_MESSAGES.unreadable);

    return { main, thumb, width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}
