import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCommentIntelligenceV2 } from '../../_shared/comment-intelligence-v2/runtime.mjs';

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