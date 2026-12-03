import { COMMENT_INTELLIGENCE_VERSION, createEmptySourceAnalysis, createQualityAssessment } from './types.mjs';

export function normalizeSourceAnalysis(value) {
  const input = value && typeof value === 'object' ? value : {};
  const a = createEmptySourceAnalysis();
  a.postType = typeof input.postType === 'string' ? input.postType : a.postType;
  a.postTypeConfidence = clamp(Number(input.postTypeConfidence), 0, 1);
  a.coreMessage = clean(input.coreMessage);
  a.authorIntent = clean(input.authorIntent);
  a.keyClaims = strings(input.keyClaims, 6);
  a.supportingDetails = strings(input.supportingDetails, 8);
  a.emotionalTone = clean(input.emotionalTone);
  a.tensions = strings(input.tensions ?? input.interestingTensions, 5);
  a.openQuestions = strings(input.openQuestions ?? input.questionsLeftOpen, 5);
  a.responseBoundaries = strings(input.responseBoundaries, 8);
  a.notablePhrases = strings(input.notablePhrases, 6);
  return a;
}

export function normalizeOpportunities(value) {
  const items = value && typeof value === 'object' && Array.isArray(value.opportunities)
    ? value.opportunities : [];
  return items.slice(0, 5).map(item => ({
    type: clean(item?.type) || 'none',
    target: clean(item?.target),
    contribution: clean(item?.contribution),
    rationale: clean(item?.rationale),
    confidence: clamp(Number(item?.confidence), 0, 1)
  })).filter(item => item.type !== 'none' && item.target && item.contribution);
}

export function normalizeQualityAssessment(value) {
  const input = value && typeof value === 'object' ? value : {};
  const a = createQualityAssessment();
  for (const key of Object.keys(a)) {
    if (key === 'verdict' || key === 'reasons') continue;
    a[key] = clamp(Number(input[key]), 0, 10);
  }
  a.verdict = ['keep','revise','reject'].includes(input.verdict) ? input.verdict : 'reject';
  a.reasons = strings(input.reasons, 6);
  return a;
}

export function rankQuality(assessment) {
  const a = normalizeQualityAssessment(assessment);
  return Math.round((
    a.sourceRelevance * .20 +
    a.specificity * .16 +
    a.novelty * .16 +
    a.humanFeel * .18 +
    a.conversationValue * .14 +
    a.voiceFit * .06 +
    a.factualSafety * .08 +
    (10 - a.aiPatternRisk) * .02
  ) * 10) / 10;
}

export function shouldKeep(assessment) {
  const a = normalizeQualityAssessment(assessment);
  return a.verdict === 'keep' &&
    a.sourceRelevance >= 7 && a.specificity >= 6 && a.novelty >= 6 &&
    a.humanFeel >= 7 && a.factualSafety >= 9 && a.aiPatternRisk <= 4;
}

export function createEvaluationRecord({ source, analysis, opportunities, candidates = [] }) {
  return {
    version: COMMENT_INTELLIGENCE_VERSION,
    sourceLength: typeof source === 'string' ? source.length : 0,
    analysis, opportunities, candidates
  };
}

function clean(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function strings(value, limit) {
  return Array.isArray(value) ? value.map(clean).filter(Boolean).slice(0, limit) : [];
}

function clamp(value, min, max) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}