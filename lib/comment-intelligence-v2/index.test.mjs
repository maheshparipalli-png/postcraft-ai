import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSourceAnalysis, normalizeOpportunities, normalizeQualityAssessment, rankQuality, shouldKeep, createEvaluationRecord } from './index.mjs';

test('normalizes source analysis conservatively', () => {
  const result = normalizeSourceAnalysis({
    postType: 'personal-story', postTypeConfidence: 1.4,
    coreMessage: '  A useful point  ',
    keyClaims: ['one', '', 'two', 'three', 'four', 'five', 'six', 'seven']
  });
  assert.equal(result.postTypeConfidence, 1);
  assert.equal(result.coreMessage, 'A useful point');
  assert.deepEqual(result.keyClaims, ['one','two','three','four','five','six']);
});

test('keeps only complete opportunities', () => {
  const result = normalizeOpportunities({
    opportunities: [
      { type:'extend', target:'claim', contribution:'add context', confidence:.8 },
      { type:'question', target:'', contribution:'missing target', confidence:.8 },
      { type:'respectful-challenge', target:'claim', contribution:'test it', confidence:.7 }
    ]
  });
  assert.equal(result.length, 2);
  assert.equal(result[0].type, 'extend');
});

test('quality ranking rewards specific human novel comments', () => {
  const strong = normalizeQualityAssessment({
    sourceRelevance:9, specificity:9, novelty:9, humanFeel:9,
    conversationValue:8, voiceFit:8, factualSafety:10, aiPatternRisk:1, verdict:'keep'
  });
  const weak = normalizeQualityAssessment({
    sourceRelevance:7, specificity:3, novelty:3, humanFeel:4,
    conversationValue:4, voiceFit:5, factualSafety:9, aiPatternRisk:8, verdict:'reject'
  });
  assert.ok(rankQuality(strong) > rankQuality(weak));
  assert.equal(shouldKeep(strong), true);
  assert.equal(shouldKeep(weak), false);
});

test('evaluation record is versioned and inspectable', () => {
  const record = createEvaluationRecord({
    source:'example post',
    analysis:normalizeSourceAnalysis({ coreMessage:'point' }),
    opportunities:[],
    candidates:[]
  });
  assert.equal(record.version, 'v2-foundation');
  assert.equal(record.sourceLength, 12);
});
