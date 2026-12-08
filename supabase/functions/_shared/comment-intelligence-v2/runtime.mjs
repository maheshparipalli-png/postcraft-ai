import {
  normalizeSourceAnalysis,
  normalizeOpportunities,
  normalizeQualityAssessment,
  rankQuality,
  shouldKeep,
  createEvaluationRecord
} from './index.mjs';
import {
  buildSourceAnalysisPrompt,
  buildOpportunityPrompt,
  buildCandidatePrompt,
  buildCriticPrompt
} from './prompts.mjs';

export async function runCommentIntelligenceV2({
  source,
  llmJson,
  voice = null,
  position = 'best',
  style = 'Natural',
  length = 'Standard',
  maxCandidates = 8
}) {
  if (!source?.trim()) throw new Error('A source post is required.');

  const analysisRaw = await llmJson(buildSourceAnalysisPrompt({ source }));
  const analysis = normalizeSourceAnalysis(analysisRaw);

  const opportunitiesRaw = await llmJson(
    buildOpportunityPrompt({ source, analysis, requestedResponse: position })
  );
  const opportunities = normalizeOpportunities(opportunitiesRaw);

  if (!opportunities.length) {
    return {
      version: 'v2-foundation',
      analysis,
      opportunities: [],
      comments: [],
      noStrongOpportunity: true,
      message: 'No strong response opportunity found for this post.',
      evaluation: createEvaluationRecord({ source, analysis, opportunities, candidates: [] })
    };
  }

  const candidates = [];
  let candidateFailures = 0;
  const limit = Math.min(Math.max(maxCandidates, 1), 8);

  for (const opportunity of opportunities.slice(0, limit)) {
    try {
      const draftRaw = await llmJson(
        buildCandidatePrompt({ source, analysis, opportunity, voice, position, style, length })
      );
      const candidateText = typeof draftRaw?.commentText === 'string' ? draftRaw.commentText.trim() : '';
      if (!candidateText) throw new Error('AI returned an empty comment candidate.');

      const criticRaw = await llmJson(
        buildCriticPrompt({ source, analysis, opportunity, candidate: candidateText, voice })
      );
      const quality = normalizeQualityAssessment(criticRaw);

      candidates.push({
        comment_text: candidateText,
        why_it_works: typeof draftRaw?.whyItWorks === 'string' ? draftRaw.whyItWorks.trim() : '',
        opportunity,
        quality,
        rank_score: rankQuality(quality)
      });
    } catch (error) {
      candidateFailures++;
      console.error('Comment Intelligence V2 candidate failed:', error instanceof Error ? error.message : error);
    }
  }

  if (!candidates.length && candidateFailures > 0) {
    throw new Error('The AI service is temporarily unavailable and could not draft or review any comment candidates. Please retry shortly.');
  }

  const ranked = candidates
    .filter(candidate => shouldKeep(candidate.quality))
    .sort((a, b) => b.rank_score - a.rank_score);

  return {
    version: 'v2-foundation',
    analysis,
    opportunities,
    comments: ranked.slice(0, 5),
    noStrongOpportunity: ranked.length === 0,
    message: ranked.length === 0 ? 'No strong response opportunity survived the quality check.' : undefined,
    evaluation: createEvaluationRecord({ source, analysis, opportunities, candidates })
  };
}
