import test from "node:test";
import assert from "node:assert/strict";
import {commentaryTemplate} from "./commentary-template.mjs";
test("fallback uses only exact commentary excerpts",()=>{const text="Teams need clear priorities. Leaders should listen. Progress takes time.";const card=commentaryTemplate(text);assert.equal(card.points.length,3);assert.ok(card.points.every(p=>text.includes(p)));assert.equal(card.template,true);});
test("empty or overlong sentences do not create fabricated claims",()=>{assert.equal(commentaryTemplate(" "),null);assert.equal(commentaryTemplate("x".repeat(200)),null);});
