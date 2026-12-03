export const COMMENT_INTELLIGENCE_VERSION = 'v2-foundation';

export const POST_TYPES = [
  'personal-story','career-transition','leadership-lesson','business-insight','product-launch',
  'research-or-technical','controversial-opinion','prediction','failure-or-lesson','customer-or-case-study',
  'industry-observation','announcement','achievement-or-milestone','educational-or-how-to','news-or-reaction',
  'motivational','other'
];

export const COMMENT_OPPORTUNITY_TYPES = [
  'extend','clarify','question','practical-implication','different-perspective',
  'respectful-challenge','counterexample','connection','empathy','none'
];

export const QUALITY_DIMENSIONS = [
  'sourceRelevance','specificity','novelty','humanFeel','conversationValue',
  'voiceFit','factualSafety','aiPatternRisk'
];

export function createEmptySourceAnalysis() {
  return {
    postType: 'other', postTypeConfidence: 0, coreMessage: '', authorIntent: '',
    keyClaims: [], supportingDetails: [], emotionalTone: '', tensions: [],
    openQuestions: [], responseBoundaries: [], notablePhrases: []
  };
}

export function createQualityAssessment() {
  return {
    sourceRelevance: 0, specificity: 0, novelty: 0, humanFeel: 0,
    conversationValue: 0, voiceFit: 0, factualSafety: 0, aiPatternRisk: 0,
    overall: 0, verdict: 'reject', reasons: []
  };
}
