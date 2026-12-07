import test from "node:test";
import assert from "node:assert/strict";
import {classifyCommentSource,rankReviewedComments,hasUnsupportedEvidenceClaim} from "./local-quality.mjs";
test("unprovided research and data claims are rejected",()=>{assert.equal(hasUnsupportedEvidenceClaim("Data shows remote teams perform better.","Our team is returning to the office."),true);assert.equal(hasUnsupportedEvidenceClaim("A hybrid schedule might preserve flexibility.","Our team is returning to the office."),false);assert.equal(hasUnsupportedEvidenceClaim("Research shows a relationship.","Research shows a relationship."),false);});

test("a URL alone is never treated as post text",()=>{
  assert.deepEqual(classifyCommentSource("https://www.linkedin.com/posts/example","https://www.linkedin.com/posts/example",""),{kind:"link"});
  assert.deepEqual(classifyCommentSource("Image source","","data:image/png;base64,abc"),{kind:"image"});
  assert.deepEqual(classifyCommentSource("","",""),{kind:"missing"});
});
test("pasted text takes precedence over a link and an image",()=>{
  assert.deepEqual(classifyCommentSource("Teams should reward outcomes. https://example.com","https://example.com","image"),{kind:"text",text:"Teams should reward outcomes."});
});
test("only validated, in-range, distinct comments survive reviewer gate",()=>{
  const c=[{comment_text:"First",why_it_works:"Original"},{comment_text:"Second",why_it_works:"Other"},{comment_text:"Third"}];
  const result=rankReviewedComments(c,[{id:1,keep:true,score:8},{id:"1",keep:true,score:9,reason:"Better"},{id:2,keep:false,score:10},{id:3,keep:true,score:6},{id:4,keep:true,score:10},{id:2,keep:true,score:11}]);
  assert.deepEqual(result,[{comment_text:"First",why_it_works:"Better",rank_score:9}]);
  assert.throws(()=>rankReviewedComments(c,null),/Quality reviewer/);
});
