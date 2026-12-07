import test from "node:test";
import assert from "node:assert/strict";
import {readLegacyPostCardHandoff,consumeLegacyPostCardHandoff} from "./handoff.ts";
test("retired classic URL fields become an editable V2 draft without inventing commentary",()=>{
  globalThis.window={sessionStorage:{getItem:()=>null,removeItem(){}}};
  const result=readLegacyPostCardHandoff({headline:"Classic headline",body:"Point one\nPoint two",closing:"Takeaway"});
  assert.equal(result.fromSession,false);assert.equal(result.draft.title,"Classic headline");assert.deepEqual(result.draft.visual.points,["Point one","Point two"]);assert.equal(result.draft.commentary,"");assert.equal(result.draft.evidence,"unverified");
  delete globalThis.window;
});
test("old session handoff retains original editorial text until consumed",()=>{
  const old=JSON.stringify({origin:"discover",headline:"Original headline",linkedinPost:"Original LinkedIn text.",body:"One\nTwo",closing:"Takeaway"});let removed=false;
  globalThis.window={sessionStorage:{getItem:()=>old,removeItem:()=>{removed=true;}}};
  const result=readLegacyPostCardHandoff({});assert.equal(result.fromSession,true);assert.equal(result.draft.commentary,"Original LinkedIn text.");assert.equal(removed,false);
  consumeLegacyPostCardHandoff();assert.equal(removed,true);delete globalThis.window;
});
