import test from "node:test";
import assert from "node:assert/strict";
import {normalizeHandoff} from "./composer.ts";
import {validateAccountDraft,sameAccountDraft,makeBrowserBackup,validRevision} from "./account-drafts.ts";
const id="11111111-1111-4111-8111-111111111111";
const source=normalizeHandoff({origin:"create",headline:"Local test",commentary:"A meaningful professional post."},id,"2026-12-05T12:00:00Z");
test("account draft validates known fields and excludes local revision metadata",()=>{
 const validated=validateAccountDraft({...source,accountRevision:2,unknown:"discarded"});
 assert.equal(validated.id,id);assert.equal(validated.commentary,source.commentary);assert.equal(validated.accountRevision,undefined);assert.equal(validated.unknown,undefined);
 assert.equal(validRevision(0),true);assert.equal(validRevision(-1),false);
});
test("account drafts retain validated carousel pages across storage round trips",()=>{
 const carousel={enabled:true,documentTitle:"A useful document",slides:[
  {id:"22222222-2222-4222-8222-222222222222",role:"cover",title:"Cover",body:"A clear opening."},
  {id:"33333333-3333-4333-8333-333333333333",role:"story",title:"Story",body:"One useful point."},
  {id:"44444444-4444-4444-8444-444444444444",role:"takeaway",title:"Takeaway",body:"A grounded ending."},
 ]};
 const validated=validateAccountDraft({...source,visual:{...source.visual,enabled:false},carousel});
 assert.deepEqual(validated.carousel,carousel);
 assert.equal(validateAccountDraft({...source,carousel:{...carousel,slides:carousel.slides.slice(0,2)}}),null);
});
test("account drafts preserve secure generated artwork and review state",()=>{
 const carousel={enabled:true,documentTitle:"Illustrated doc",slides:[
  {id:"22222222-2222-4222-8222-222222222222",role:"cover",title:"Cover",body:"A clear opening."},
  {id:"33333333-3333-4333-8333-333333333333",role:"story",title:"Story",body:"One useful point.",imageUrl:"https://storage.example/art.png",imageAltText:"Editorial illustration",illustrationReviewed:true},
  {id:"44444444-4444-4444-8444-444444444444",role:"takeaway",title:"Takeaway",body:"A grounded ending."},
 ]};
 const saved=validateAccountDraft({...source,visual:{...source.visual,enabled:false},carousel});
 assert.deepEqual(saved.carousel,carousel);
 assert.equal(validateAccountDraft({...source,carousel:{...carousel,slides:carousel.slides.map((s,i)=>i===1?{...s,imageUrl:"javascript:alert(1)"}:s)}}),null);
});
test("cloud draft rejects malformed identity, unsafe source or invalid evidence",()=>{
 assert.equal(validateAccountDraft({...source,id:"fake"}),null);
 assert.equal(validateAccountDraft({...source,evidence:"invented"}),null);
 assert.equal(validateAccountDraft({...source,sources:[{title:"X",publisher:"X",url:"javascript:alert(1)",summary:"X"}]}),null);
});
test("comparison ignores timestamps and account revisions, but detects content edits",()=>{
 assert.equal(sameAccountDraft(source,{...source,accountRevision:3,updatedAt:"2026-12-05T12:01:00Z"}),true);
 assert.equal(sameAccountDraft(source,{...source,commentary:"Changed"}),false);
 const backup=makeBrowserBackup({...source,accountRevision:3},"22222222-2222-4222-8222-222222222222");
 assert.notEqual(backup.id,id);assert.match(backup.title,/browser copy/);assert.equal(backup.accountRevision,undefined);assert.equal(backup.commentary,source.commentary);
});
