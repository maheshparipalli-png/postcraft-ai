import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import sharp from "sharp";
import Tesseract from "tesseract.js";
import { selectOcrResult } from "../../app/comment/lib/ocr-quality.ts";

const pass = (lines, confidence=90) => ({text:lines.map(line=>line.text).join('\n'),confidence,lines});
const line = (text, confidence=95) => ({text,confidence});

test('selects complete text over high-confidence truncated photo headline',()=>{
  const automatic=pass([line('Our Tw',90),line('Anand Mahindra Gifts Customized',91),line('\\l to Para Archer Shee',93),line('Medal Win at the Asian Para',96),line('Games in China.',95),line('team Alvith bef ————',30)],84);
  const graphic=pass([line('photo noise',20),line('JANUARY 2025',96),line('"We Kept Our Two-Year-Old Promise":',84),line('Anand Mahindra Gifts Customized',96),line('Scorpio-N to Para Archer Sheetal',95),line('Devi After Her Historic 2 Gold and',96),line('1 Silver Medal Win at the Asian Para',96),line('Games in China.',95),line('team Alvith bef ————',30)],55);
  const result=selectOcrResult([automatic,graphic]);
  assert.match(result.text,/Scorpio-N to Para Archer Sheetal\nDevi After Her Historic 2 Gold and\n1 Silver Medal/);
  assert.match(result.text,/We Kept Our Two-Year-Old Promise/);
  assert.doesNotMatch(result.text,/photo noise|Alvith/);
  assert.ok(result.confidence>=90);
});

test('preserves automatic layout when alternate has no meaningful extra coverage',()=>{
  const automatic=pass([line('First column heading'),line('First column content'),line('Second column heading'),line('Second column content')]);
  const alternate=pass([line('First column heading Second column heading'),line('First column content Second column content')]);
  assert.equal(selectOcrResult([automatic,alternate]).text,automatic.text);
});

test('raw fallback never masquerades as high-confidence text',()=>{
  const result=selectOcrResult([pass([line('uncertain characters and incomplete text',40)],95)]);
  assert.ok(result.confidence<60);
});

test("bundled English OCR extracts readable text without an external service",async()=>{
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="240"><rect width="900" height="240" fill="white"/><g font-family="Arial" font-size="36" fill="black"><text x="35" y="80">Teams should reward outcomes.</text><text x="35" y="145">Measure customer impact, not activity.</text></g></svg>');
  const image=await sharp(svg).png().toBuffer();
  const worker=await Tesseract.createWorker("eng",1,{langPath:path.resolve("node_modules/@tesseract.js-data/eng/4.0.0_best_int"),cacheMethod:"none"});
  try{
    const passes=[];
    for(const mode of [Tesseract.PSM.AUTO,Tesseract.PSM.SINGLE_BLOCK]){
      await worker.setParameters({tessedit_pageseg_mode:mode});
      const {data}=await worker.recognize(image,{}, {text:true,blocks:true});
      passes.push({text:data.text,confidence:data.confidence,lines:data.blocks.flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines))});
    }
    const result=selectOcrResult(passes);
    assert.match(result.text,/Teams should reward outcomes/i);
    assert.match(result.text,/Measure customer impact/i);
    assert.ok(result.confidence>=75);
  }finally{await worker.terminate();}
});
