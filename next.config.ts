import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.POSTCRAFT_AUDIT_BUILD === "1" ? { distDir: ".next/audit-build" } : {}),
  serverExternalPackages: ["ffmpeg-static"],
  // OCR assets are loaded lazily from installed dependencies, including on traced deployments.
  outputFileTracingIncludes: { "/api/commentcraft-ocr/assets/*": ["./node_modules/tesseract.js/dist/tesseract.min.js","./node_modules/tesseract.js/dist/worker.min.js","./node_modules/tesseract.js-core/*-lstm.wasm.js","./node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"] },
};

export default nextConfig;
