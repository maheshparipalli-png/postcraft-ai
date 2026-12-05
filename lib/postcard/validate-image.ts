import sharp from "sharp";
import { cardFormats } from "./card-layout.ts";
import { IMAGE_LIMIT } from "./composer.ts";

export async function validatePostCardPng(dataUrl: string, altText: string): Promise<string | null> {
  if (!altText.trim() || altText.trim().length > 1000) return "A valid image alternative text is required.";
  if (dataUrl.length > Math.ceil(IMAGE_LIMIT / 3) * 4 + 64) return "PostCard exceeds the 5 MB image limit.";
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return "A PostCard PNG is required.";
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length > IMAGE_LIMIT) return "PostCard exceeds the 5 MB image limit.";
  try {
    const decoder = sharp(bytes, { limitInputPixels: 2000000, failOn: "error" });
    const metadata = await decoder.metadata();
    if (metadata.format !== "png" || !Object.values(cardFormats).some(format => metadata.width === format.width && metadata.height === format.height)) {
      return "PostCard dimensions or file format are invalid.";
    }
    // Decode the actual pixels before requesting an external upload.
    await decoder.raw().toBuffer();
    return null;
  } catch { return "PostCard PNG could not be decoded."; }
}
