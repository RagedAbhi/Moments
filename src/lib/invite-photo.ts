import "server-only";
import sharp from "sharp";

// The picture in an invite email built around a Moment (spec 0020 AC-6). A person who has not joined must not
// be able to make out the photo, so the picture is shrunk until no detail is left, then enlarged and blurred.
// Mail apps ignore CSS blur, so the blur is in the pixels. The result is a small JPEG attached to the mail.

const TINY_WIDTH = 24;
export const INVITE_PHOTO_WIDTH = 424;
const BLUR_SIGMA = 8;

/** Takes any photo `sharp` can read and returns a heavily blurred JPEG, about 424 pixels wide. */
export async function blurPhoto(input: Buffer): Promise<Buffer> {
  // Stage one throws the detail away. `rotate()` applies the camera's orientation first.
  const tiny = await sharp(input).rotate().resize({ width: TINY_WIDTH, fit: "inside" }).toBuffer();
  // Stage two makes it big enough for the mail and smooths the blocks.
  return sharp(tiny)
    .resize({ width: INVITE_PHOTO_WIDTH, kernel: "cubic" })
    .blur(BLUR_SIGMA)
    .jpeg({ quality: 60 })
    .toBuffer();
}
