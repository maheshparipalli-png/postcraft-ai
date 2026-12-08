import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCommentIntelligenceV2, runBatchedCommentIntelligenceV2 } from '../../_shared/comment-intelligence-v2/runtime.mjs';

function fakeLLM(responses) {
  let index = 0;
  return async () => responses[index++] ?? {};
}

describe('Comment Intelligence V2 runtime', () => {
  it('returns no-opportunity instead of manufacturing comments', async () => {
    const result = await runCommentIntelligenceV2({
      source: 'A short announcement.',
      llmJson: fakeLLM([
        { postType: 'announcement', postTypeConfidence: 0.9, coreMessage: 'Announcement' },
        { opportunities: [], noStrongOpportunity: true }
      ])
    });
    assert.equal(result.noStrongOpportunity, true);
    assert.equal(result.comments.length, 0);
    assert.match(result.message, /No strong response opportunity/);
  });

  it('surfaces total candidate-provider failure instead of claiming the post has no response opportunity', async () => {
    let call = 0;
    const llmJson = async () => {
      call++;
      if (call === 1) return { postType: 'business-insight', postTypeConfidence: 0.9, coreMessage: 'A practical team change.' };
      if (call === 2) return { opportunities: [{ type: 'extend', target: 'review overhead', contribution: 'Suggest a way to measure the added review work.', rationale: 'Offers a practical next step.', confidence: 0.9 }] };
      throw new Error('The model is temporarily unavailable.');
    };

    await assert.rejects(
      runCommentIntelligenceV2({ source: 'A team reduced release time by changing its review process.', llmJson }),
      /AI service is temporarily unavailable/,
    );
  });

  it('preserves Unicode punctuation and emoji in generated comment text', async () => {
    const comment = 'It’s useful—especially when teams use “clear guardrails.” 🚀';
    const result = await runCommentIntelligenceV2({
      source: 'A clear team process can improve collaboration.',
      llmJson: fakeLLM([
        { postType: 'leadership-lesson', postTypeConfidence: 0.9, coreMessage: 'Clear processes support teams.' },
        { opportunities: [{ type: 'extend', target: 'team process', contribution: 'Add a clear implication.', rationale: 'Specific contribution.', confidence: 0.9 }] },
        { commentText: comment, whyItWorks: 'Adds a practical implication.' },
        { sourceRelevance: 9, specificity: 9, novelty: 8, humanFeel: 9, conversationValue: 8, voiceFit: 8, factualSafety: 10, aiPatternRisk: 1, overall: 9, verdict: 'keep', reasons: ['Clear and useful.'] },
      ]),
    });
    assert.equal(result.comments[0].comment_text, comment);
  });

  it('writes, critiques, and ranks validated opportunities', async () => {
    const result = await runCommentIntelligenceV2({
      source: 'Leaders should give teams more autonomy, but clear guardrails still matter.',
      llmJson: fakeLLM([
        {
          postType: 'leadership-lesson', postTypeConfidence: 0.95,
          coreMessage: 'Autonomy works with guardrails.',
          authorIntent: 'Explain a leadership balance.',
          keyClaims: ['Autonomy needs guardrails.'],
          tensions: ['Freedom versus control.']
        },
        {
          opportunities: [{
            type: 'extend',
            target: 'autonomy with guardrails',
            contribution: 'The quality of the guardrails may matter more than their number.',
            rationale: 'Adds a specific implication.',
            confidence: 0.9
          }]
        },
        {
          commentText: 'The interesting part is the guardrails themselves. If they are vague, autonomy can feel like responsibility without authority.',
          whyItWorks: 'Extends the post with a concrete leadership implication.'
        },
        {
          sourceRelevance: 9, specificity: 9, novelty: 8, humanFeel: 9,
          conversationValue: 8, voiceFit: 7, factualSafety: 10, aiPatternRisk: 1,
          overall: 9, verdict: 'keep', reasons: ['Specific and useful.']
        }
      ])
    });
    assert.equal(result.comments.length, 1);
    assert.equal(result.comments[0].comment_text.startsWith('The interesting part'), true);
    assert.ok(result.comments[0].rank_score > 8);
  });
});

describe('Batched Comment Intelligence V2', () => {
  const source = 'Anand Mahindra offered Sheetal Devi a car. She wanted to drive it herself. If you could make one accessibility feature standard in Indian cars, what would you choose?';
  const draft = { opportunity: {type:'practical-implication',target:'accessible driving',contribution:'Offer adjustable controls',rationale:'Answers the question',confidence:.9},commentText:'I would start with adjustable controls. Drivers should be able to configure the car around their own movement and reach.',whyItWorks:'Answers the actual question' };
  const generation = {analysis:{postType:'news-or-reaction',coreMessage:'Accessible driving'},drafts:[draft,draft],noStrongOpportunity:false};
  const review = {assessments:[{id:1,sourceRelevance:9,specificity:9,novelty:8,humanFeel:9,conversationValue:9,voiceFit:8,factualSafety:10,aiPatternRisk:1,overall:9,verdict:'keep'}]};
  it('generates and independently reviews unique drafts in exactly two calls', async () => {
    let count=0;
    const result=await runBatchedCommentIntelligenceV2({source,llmJson:async()=>[generation,review][count++]});
    assert.equal(count,2); assert.equal(result.comments.length,1); assert.equal(result.comments[0].comment_text,draft.commentText);
  });
  it('does not claim no opportunity if the reviewer is missing assessments',async()=>{
    await assert.rejects(runBatchedCommentIntelligenceV2({source,llmJson:fakeLLM([generation,{assessments:[]}])}),/incomplete quality review/);
  });
  it('rejects candidates that fail the independent quality gate',async()=>{
    const result=await runBatchedCommentIntelligenceV2({source,llmJson:fakeLLM([generation,{assessments:[{...review.assessments[0],factualSafety:5}]}])});
    assert.equal(result.noStrongOpportunity,true); assert.equal(result.comments.length,0);
  });
  it('keeps different contributions and chooses the strongest reviewed paraphrase', async () => {
    const second = {...draft, commentText:'Let drivers choose how the main controls work for them, instead of expecting everyone to manage the same layout.'};
    const third = {...draft, opportunity:{...draft.opportunity,contribution:'Involve disabled drivers in testing'},commentText:'Bring disabled drivers into prototype testing before the design is locked. Their feedback can reveal problems that are difficult to spot on a drawing.'};
    const stronger = {...review.assessments[0], id:2, duplicateOf:1, novelty:10, humanFeel:10};
    const result = await runBatchedCommentIntelligenceV2({source,llmJson:fakeLLM([{...generation,drafts:[draft,second,third]},{assessments:[review.assessments[0],stronger,{...review.assessments[0],id:3}]}])});
    assert.deepEqual(result.comments.map(comment=>comment.comment_text),[second.commentText,third.commentText]);
  });
  it('suppresses an obvious lexical paraphrase even without a reviewer duplicate flag', async()=>{
    const first={...draft,commentText:'Let drivers choose adjustable seating, steering, pedals and controls before buying their vehicle.'};
    const second={...draft,commentText:'Before buying a vehicle, drivers should choose adjustable seating, steering, pedals and controls.'};
    const result=await runBatchedCommentIntelligenceV2({source,llmJson:fakeLLM([{...generation,drafts:[first,second]},{assessments:[review.assessments[0],{...review.assessments[0],id:2}]}])});
    assert.equal(result.comments.length,1);
  });
  it('enforces selected length and preserves an eligible alternative',async()=>{
    const lengthy={...draft,commentText:Array(40).fill('word').join(' ')};
    const result=await runBatchedCommentIntelligenceV2({source,length:'Quick',llmJson:fakeLLM([{...generation,drafts:[lengthy,draft]},review])});
    assert.equal(result.comments.length,1);assert.equal(result.comments[0].comment_text,draft.commentText);
  });
  it('rejects invented evidence claims even if the reviewer scores them highly',async()=>{
    const unsupported={...draft,commentText:'Research shows that standardized controls reduce accidents for disabled drivers.'};
    const result=await runBatchedCommentIntelligenceV2({source,llmJson:fakeLLM([{...generation,drafts:[unsupported,draft]},{assessments:[review.assessments[0],{...review.assessments[0],id:2}]}])});
    assert.deepEqual(result.comments.map(comment=>comment.comment_text),[draft.commentText]);
  });
});
