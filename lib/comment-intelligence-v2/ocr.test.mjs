import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import sharp from "sharp";
import Tesseract from "tesseract.js";

test("bundled English OCR extracts readable text without an external service",async()=>{
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="240"><rect width="900" height="240" fill="white"/><g font-family="Arial" font-size="36" fill="black"><text x="35" y="80">Teams should reward outcomes.</text><text x="35" y="145">Measure customer impact, not activity.</text></g></svg>');
  const image=await sharp(svg).png().toBuffer();
  const worker=await Tesseract.createWorker("eng",1,{langPath:path.resolve("node_modules/@tesseract.js-data/eng/4.0.0_best_int"),cacheMethod:"none"});
  try{
    const {data}=await worker.recognize(image);
    assert.match(data.text,/Teams should reward outcomes/i);
    assert.match(data.text,/Measure customer impact/i);
    assert.ok(data.confidence>=75);
  }finally{await worker.terminate();}
});
