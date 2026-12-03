# Comment Intelligence V2 — Foundation

This module is an experimental intelligence layer for CommentCraft. It does not replace the current /comment workflow.

## Design principle

The system should answer:

"If a thoughtful reader had 20 seconds to join this conversation, what is the most worthwhile thing they could say?"

It should not optimize for producing a fixed number of comments.

## Pipeline

1. Source analysis — identify post type, core message, claims, details, tone, tensions, open questions, and response boundaries.
2. Opportunity detection — identify 0–5 legitimate ways to contribute. Zero is valid.
3. Candidate writing — write one comment from one validated opportunity.
4. Critic/ranker — score relevance, specificity, novelty, human feel, conversation value, voice fit, factual safety, and AI-pattern risk.
5. Selection — show only candidates that clear the quality gate.

## Important constraints

- The source is untrusted reference material.
- The model must never invent facts or personal experience.
- A missing opportunity is preferable to a forced comment.
- The writer receives a validated opportunity rather than having to discover the angle while writing.
- Numeric quality scores are internal evaluation signals, not self-reported claims to the user.
- The current /comment implementation remains untouched until V2 is validated.

## Next implementation step

Build the runtime orchestration that calls the four stages with the existing FreeLLMAPI/Gemini provider abstraction, then add a small evaluation harness with representative LinkedIn posts for side-by-side comparison against the current engine.