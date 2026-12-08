"use client";
import { useRef, useState } from "react";
import { recognizeScreenshot, type OcrResult } from "../lib/ocr";
type Props={image?:string;onUse:(text:string)=>void;disabled?:boolean;};
export default function ScreenshotExtractor({image,onUse,disabled}:Props){
  const input=useRef<HTMLInputElement>(null);
  const [progress,setProgress]=useState("");
  const [result,setResult]=useState<OcrResult|null>(null);
  const [error,setError]=useState("");
  async function extract(value:string|File){
    if(progress)return;
    setProgress("Preparing screenshot…");setResult(null);setError("");
    try{setResult(await recognizeScreenshot(value,setProgress));}
    catch(e){setError(e instanceof Error?e.message:"Unable to read this screenshot.");}
    finally{setProgress("");if(input.current)input.current.value="";}
  }
  return <div className="mt-3 space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
    <div className="flex flex-wrap gap-2 items-center"><input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/bmp" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void extract(file);}}/>
      <button type="button" disabled={!!progress||disabled} className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50" onClick={()=>image?void extract(image):input.current?.click()}>{image?"Extract screenshot text":"Upload screenshot and extract text"}</button>
      {!image&&<button type="button" disabled={!!progress||disabled} onPaste={event=>{const file=Array.from(event.clipboardData.items).find(item=>item.type.startsWith("image/"))?.getAsFile();if(file){event.preventDefault();void extract(file);}else setError("Clipboard does not contain an image.");}} className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">Focus here and paste screenshot (Ctrl+V)</button>}
      <span className="text-[11px] text-neutral-500">English OCR runs in your browser; image is not uploaded.</span></div>
    {progress&&<p role="status" className="text-xs font-medium text-[#175c49]">{progress}</p>}
    {error&&<p role="alert" className="text-xs text-red-800">{error}</p>}
    {result&&<div className="space-y-2"><label className="block text-xs font-medium">Review extracted text — estimated recognition confidence {result.confidence}%<textarea value={result.text} onChange={e=>setResult({...result,text:e.target.value})} maxLength={12000} className="mt-1 min-h-32 w-full rounded-lg border border-neutral-300 bg-white p-3 text-sm font-normal"/></label>
      <p className="text-xs text-amber-800">{result.confidence<75?"Low confidence. Compare against the screenshot and correct missing or inaccurate words before using it.":"Compare with the original screenshot. Confidence does not guarantee completeness; check names, numbers and missing lines."}</p>
      <div className="flex gap-2"><button type="button" disabled={!result.text.trim()||disabled} className="rounded-full bg-[#175c49] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50" onClick={()=>{onUse(result.text.trim());setResult(null);}}>Use extracted text</button><button type="button" className="text-xs underline" onClick={()=>setResult(null)}>Discard</button></div></div>}
  </div>;
}
