import type Tesseract from "tesseract.js";
import { selectOcrResult, type OcrPass, type OcrResult } from "./ocr-quality";
export type { OcrResult } from "./ocr-quality";
declare global {interface Window {Tesseract?:typeof Tesseract}}
let enginePromise:Promise<typeof Tesseract>|null=null;
function loadEngine(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  if(!enginePromise)enginePromise=new Promise<typeof Tesseract>((resolve,reject)=>{
    const script=document.createElement("script");script.src="/api/commentcraft-ocr/assets/tesseract.min.js";
    script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(new Error("OCR engine did not load."));
    script.onerror=()=>reject(new Error("OCR engine unavailable. Check your connection and retry."));
    document.head.appendChild(script);
  }).catch(error=>{enginePromise=null;throw error;});
  return enginePromise;
}
export async function recognizeScreenshot(image:string|File,onProgress:(status:string)=>void):Promise<OcrResult>{
  if(typeof image!=="string"&&(!image.type.startsWith("image/")||image.size>12*1024*1024))throw new Error("Choose an image under 12 MB.");
  onProgress("Loading English OCR engine…");
  const engine=await loadEngine();
  const base=window.location.origin+"/api/commentcraft-ocr/assets";
  let worker:Tesseract.Worker|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let expired=false;
  let passNumber=1;
  const work=async()=>{
    worker=await engine.createWorker("eng",1,{workerPath:base+"/worker.min.js",corePath:base,langPath:base,workerBlobURL:false,logger:msg=>{
      if(msg.status==="recognizing text")onProgress(`Reading screenshot (${passNumber}/2) ${Math.round(msg.progress*100)}%`);
    }});
    if(expired){await worker.terminate();throw new Error("Recognition timed out.");}
    const passes:OcrPass[]=[];
    for (const mode of [engine.PSM.AUTO,engine.PSM.SINGLE_BLOCK]) {
      if(expired)throw new Error("Recognition timed out.");
      await worker.setParameters({tessedit_pageseg_mode:mode});
      const {data}=await worker.recognize(image,{}, {text:true,blocks:true});
      passes.push({text:data.text,confidence:data.confidence,lines:data.blocks?.flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines))??[]});
      passNumber++;
      if(passNumber===2)onProgress("Checking alternate text layout…");
    }
    const result=selectOcrResult(passes);
    if(result.text.length<12)throw new Error("No readable post text was found. Try a clearer screenshot or a closer crop.");
    return result;
  };
  try{
    return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(new Error("Screenshot recognition timed out. Try a smaller crop."));},90000);})]);
  }finally{
    if(timer)clearTimeout(timer);
    if(worker)await worker.terminate().catch(()=>{});
  }
}
