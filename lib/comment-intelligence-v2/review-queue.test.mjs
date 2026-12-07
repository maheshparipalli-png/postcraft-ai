import test from "node:test";
import assert from "node:assert/strict";
import {normalizeLinkedInUrl,parseReviewLinks,appendReviewLinks,updateReviewSource,normalizeAssessment,sortReviewItems,MAX_QUEUE} from "./review-queue.ts";
const url="https://www.linkedin.com/posts/test-example";
const now="2026-12-05T12:00:00Z";
const item={id:"1",url,author:"",text:"",status:"new",addedAt:now,source:"link"};
test("accepts only HTTPS LinkedIn post links and removes tracking",()=>{
  assert.equal(normalizeLinkedInUrl(url+"?utm_source=feed"),url);
  assert.equal(normalizeLinkedInUrl("https://linkedin.com/feed/update/urn:li:activity:123?x=1"),"https://www.linkedin.com/feed/update/urn:li:activity:123");
  assert.equal(normalizeLinkedInUrl("https://linkedin.com.evil.example/posts/test"),"");
  assert.equal(normalizeLinkedInUrl("https://www.linkedin.com/in/profile"),"");
  assert.equal(normalizeLinkedInUrl("https://user:pass@linkedin.com/posts/test"),"");
});
test("duplicate links do not duplicate queue records and cap is enforced",()=>{
  assert.deepEqual(parseReviewLinks(url+"\n"+url+"?tracking=1\nhttps://example.com"),[url]);
  assert.equal(appendReviewLinks([item],[url],()=>"2",now).length,1);
  const many=Array.from({length:MAX_QUEUE+5},(_,i)=>"https://www.linkedin.com/posts/example-"+i);
  assert.equal(appendReviewLinks([],many,()=>Math.random().toString(),now).length,MAX_QUEUE);
});
test("editing source clears stale assessments and draft reference",()=>{
  const changed=updateReviewSource({...item,assessment:{score:80},historyId:"old",status:"drafted"}," New post ","Author");
  assert.equal(changed.status,"ready");assert.equal(changed.text,"New post");assert.equal(changed.author,"Author");assert.equal(changed.assessment,undefined);assert.equal(changed.historyId,undefined);
});
test("AI assessments are strictly validated and queue ranks active items first",()=>{
  const valid=normalizeAssessment({summary:"Summary",reason:"Reason",angle:"Angle",score:"85",author:""});
  assert.equal(valid.score,85);
  assert.equal(normalizeAssessment({summary:"Summary",reason:"Reason",angle:"Angle",score:101}),null);
  const ranked=sortReviewItems([{...item,id:"high",assessment:{...valid,score:100},status:"skipped"},{...item,id:"low"},{...item,id:"best",assessment:valid}]);
  assert.deepEqual(ranked.map(x=>x.id),["best","low","high"]);
});
