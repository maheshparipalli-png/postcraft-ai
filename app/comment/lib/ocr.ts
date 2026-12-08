import type Tesseract from "tesseract.js";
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
export type OcrResult={text:string;confidence:number};
export async function recognizeScreenshot(image:string|File,onProgress:(status:string)=>void):Promise<OcrResult>{
  if(typeof image!=="string"&&(!image.type.startsWith("image/")||image.size>12*1024*1024))throw new Error("Choose an image under 12 MB.");
  onProgress("Loading English OCR engine…");
  const engine=await loadEngine();
  const base=window.location.origin+"/api/commentcraft-ocr/assets";
  let worker:Tesseract.Worker|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let expired=false;
  const work=async()=>{
    worker=await engine.createWorker("eng",1,{workerPath:base+"/worker.min.js",corePath:base,langPath:base,workerBlobURL:false,logger:msg=>{
      if(msg.status==="recognizing text")onProgress("Reading screenshot "+Math.round(msg.progress*100)+"%");
    }});
    if(expired){await worker.terminate();throw new Error("Recognition timed out.");}
    await worker.setParameters({tessedit_pageseg_mode:engine.PSM.AUTO});
    const {data}=await worker.recognize(image,{}, {text:true,blocks:true});
    const confidentLines=data.blocks?.flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines))
      .filter(line=>line.text.trim()&&line.confidence>=60)??[];
    const text=(confidentLines.length
      ?confidentLines.map(line=>line.text.trim()).join("\n")
      :data.text).replace(/\r\n/g,"\n").trim();
    if(text.length<12)throw new Error("No readable post text was found. Try a clearer screenshot or a closer crop.");
    const confidence=confidentLines.length
      ?Math.round(confidentLines.reduce((total,line)=>total+line.confidence,0)/confidentLines.length)
      :Math.round(data.confidence);
    return {text:text.slice(0,12000),confidence};
  };
  try{
    return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(new Error("Screenshot recognition timed out. Try a smaller crop."));},90000);})]);
  }finally{
    if(timer)clearTimeout(timer);
    if(worker)await worker.terminate().catch(()=>{});
  }
}
