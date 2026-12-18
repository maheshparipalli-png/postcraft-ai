/** Inspect the leading bytes independently of the client-supplied media type. */
export function matchesMediaSignature(bytes: Buffer, mimeType: string): boolean {
  if (bytes.length < 12) return false;
  const prefix = bytes.subarray(0, 4).toString("ascii");
  const box = bytes.subarray(4, 8).toString("ascii");
  const riffType = bytes.subarray(8, 12).toString("ascii");
  switch (mimeType) {
    case "image/png":
      return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case "image/jpeg":
      return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    case "image/webp":
      return prefix === "RIFF" && riffType === "WEBP";
    case "audio/wav":
      return prefix === "RIFF" && riffType === "WAVE";
    case "audio/mpeg":
      return bytes.subarray(0, 3).toString("ascii") === "ID3" ||
        (bytes[0] === 255 && (bytes[1] & 224) === 224);
    case "audio/ogg":
      return prefix === "OggS";
    case "video/webm":
      return bytes.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]));
    case "video/mp4":
    case "video/quicktime":
    case "audio/mp4":
      return box === "ftyp";
    default:
      return false;
  }
}
