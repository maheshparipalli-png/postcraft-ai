import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
export const runtime="nodejs";
// Only these public, version-locked OCR engine and language files can be served.
const assets:Record<string,[string,string]>={
  "tesseract.min.js":["tesseract.js/dist/tesseract.min.js","application/javascript"],
  "worker.min.js":["tesseract.js/dist/worker.min.js","application/javascript"],
  "tesseract-core-lstm.wasm.js":["tesseract.js-core/tesseract-core-lstm.wasm.js","application/javascript"],
  "tesseract-core-simd-lstm.wasm.js":["tesseract.js-core/tesseract-core-simd-lstm.wasm.js","application/javascript"],
  "tesseract-core-relaxedsimd-lstm.wasm.js":["tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js","application/javascript"],
  "eng.traineddata.gz":["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz","application/octet-stream"],
};
export async function GET(_request:Request,{params}:{params:Promise<{file:string}>}){
  const {file}=await params;
  const asset=Object.hasOwn(assets,file)?assets[file]:undefined;
  if(!asset)return NextResponse.json({error:"Unknown OCR asset"},{status:404});
  try{
    const data=await readFile(path.join(process.cwd(),"node_modules",asset[0]));
    return new Response(Uint8Array.from(data),{headers:{"Content-Type":asset[1],"Cache-Control":"private, max-age=86400","X-Content-Type-Options":"nosniff"}});
  }catch{return NextResponse.json({error:"OCR engine asset unavailable"},{status:503});}
}
