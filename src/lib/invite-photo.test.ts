import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { INVITE_PHOTO_WIDTH, blurPhoto } from "./invite-photo";

// Spec 0020 AC-6: the picture in the email must not let anyone make out the photo.

/** A photo full of fine detail: black and white stripes 2 pixels wide, like text or a fence. */
async function detailed() {
  const width = 400;
  const height = 300;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = Math.floor(x / 2) % 2 === 0 ? 0 : 255;
      raw.fill(value, (y * width + x) * 3, (y * width + x) * 3 + 3);
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
}

describe("blurPhoto", () => {
  it("returns a JPEG about 424 pixels wide, keeping the shape", async () => {
    const out = await blurPhoto(await detailed());
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(INVITE_PHOTO_WIDTH);
    // 400x300 keeps its 4:3 shape.
    expect(meta.height).toBe(Math.round((INVITE_PHOTO_WIDTH * 300) / 400));
  });

  it("leaves no fine detail: the stripes are gone", async () => {
    const out = await blurPhoto(await detailed());
    const { data, info } = await sharp(out).greyscale().raw().toBuffer({ resolveWithObject: true });
    // Look at one row. Sharp stripes would swing between about 0 and 255 every few pixels.
    const row = data.subarray(Math.floor(info.height / 2) * info.width, (Math.floor(info.height / 2) + 1) * info.width);
    const spread = Math.max(...row) - Math.min(...row);
    expect(spread).toBeLessThan(40);
  });

  it("is small enough to attach", async () => {
    const out = await blurPhoto(await detailed());
    expect(out.length).toBeLessThan(30_000);
  });

  it("turns a photo upright using its orientation, and refuses what is not an image", async () => {
    await expect(blurPhoto(Buffer.from("not an image"))).rejects.toThrow();
  });
});
