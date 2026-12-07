import test from "node:test";
import assert from "node:assert/strict";
import {validateQueueSnapshot,mergeAccountQueue} from "./queue-sync.ts";
const id="11111111-1111-4111-8111-111111111111";
const item={id,url:"https://www.linkedin.com/posts/example",author:"Author",text:"A real post",status:"ready",source:"pasted",addedAt:"2026-12-05T12:00:00Z"};
test("queue snapshot validates ownership-independent payload and preserves comment draft",()=>{
 const draft={comments:[{id:"22222222-2222-4222-8222-222222222222",comment_text:"A meaningful response.",quality_score:90,why_it_works:"Specific",is_favorite:true}],position:"Agree",style:"Natural",length:"Standard"};
 const snapshot=validateQueueSnapshot({items:[{...item,draft,status:"drafted"}],interests:"AI",revision:1,user_id:"untrusted"});
 assert.equal(snapshot.items[0].draft.comments[0].comment_text,"A meaningful response.");
 assert.equal(snapshot.items[0].draft.comments[0].is_favorite,false);
 assert.equal("user_id" in snapshot,false);
});
test("invalid and duplicate queue snapshots rejected",()=>{
 assert.equal(validateQueueSnapshot({items:[item,item],interests:"",revision:0}),null);
 assert.equal(validateQueueSnapshot({items:[{...item,url:"https://evil.example/posts/example"}],interests:"",revision:0}),null);
 assert.equal(validateQueueSnapshot({items:[],interests:"",revision:-1}),null);
});
test("merge preserves unique local posts, account version wins duplicates",()=>{
 const other={...item,id:"33333333-3333-4333-8333-333333333333",url:""};
 const merged=mergeAccountQueue([item,other],[{...item,status:"drafted"}]);
 assert.equal(merged.length,2);assert.equal(merged[0].status,"drafted");assert.equal(merged[1].id,other.id);
});
