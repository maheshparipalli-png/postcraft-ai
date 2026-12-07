import test from "node:test";
import assert from "node:assert/strict";
import { parseRecordedViews, socialActivity, rankSocialSignals, publicHttpUrl } from "./social-signals.ts";
const now=Date.parse("2026-12-05T12:00:00Z");
const base={platform:"youtube",title:"A source",summary:"",creator:"source",url:"https://example.org",publishedAt:"2026-12-05T10:00:00Z",observedAt:"2026-12-05T12:00:00Z",evidence:"metadata",metricSource:"test"};
test("recorded views are parsed without inventing unavailable metrics",()=>{assert.equal(parseRecordedViews("74,638 views"),74638);assert.equal(parseRecordedViews("2.4K views"),2400);assert.equal(parseRecordedViews("view count hidden"),undefined);});
test("activity is relative within each platform and missing data is unranked",()=>{const ranked=rankSocialSignals([{...base,id:"a",metrics:{views:1000}},{...base,id:"b",metrics:{views:100}},{...base,id:"c",platform:"hacker-news",metrics:{points:10,comments:5}},{...base,id:"d",metrics:{}}],now);assert.equal(ranked.find(x=>x.id==="a").relativeActivity,100);assert.equal(ranked.find(x=>x.id==="c").relativeActivity,100);assert.equal(ranked.find(x=>x.id==="d").relativeActivity,null);assert.equal(socialActivity({...base,metrics:{}},now),null);});
test("stored metrics use the observation date, not the current date",()=>{const signal={...base,metrics:{views:1000}};assert.equal(socialActivity(signal,now),socialActivity(signal,now+86400000));assert.equal(socialActivity({...signal,observedAt:""},now),null);assert.equal(socialActivity({...signal,observedAt:"2026-12-05T09:00:00Z"},now),null);});
test("source link rejects unsafe URL protocols and credentials",()=>{assert.equal(publicHttpUrl("javascript:alert(1)"),"");assert.equal(publicHttpUrl("https://x:y@example.org"),"");});
test("plain text decodes numeric HTML entities used in source URLs", async()=>{const {plainText}=await import("./social-signals.ts");assert.equal(plainText("https:&#x2F;&#x2F;example.org&#47;story&#63;x&#61;1"),"https://example.org/story?x=1");assert.equal(plainText("A&nbsp;B &#x1F680;"),"A B 🚀");});

test("plain text decodes nested numeric URL entities from social sources",async()=>{const {plainText}=await import("./social-signals.ts");assert.equal(plainText("https:&amp;amp;#x2F;&amp;amp;#x2F;example.org&#47;story"),"https://example.org/story");});
