export class CommentProviderError extends Error {
  constructor(kind, message, attempts = []) {
    super(message); this.name = 'CommentProviderError'; this.kind = kind; this.attempts = attempts;
  }
}

export function classifyProviderFailure(error) {
  if (error instanceof CommentProviderError) return error.kind;
  const name = error?.name || '', detail = error?.message || String(error);
  if (name === 'TimeoutError' || name === 'AbortError' || /timed?\s*out|aborted/i.test(detail)) return 'timeout';
  if (/high demand|overload|HTTP 503/i.test(detail)) return 'overloaded';
  if (/HTTP 429|rate.limit|quota/i.test(detail)) return 'rate_limited';
  if (name === 'SyntaxError' || /incomplete|invalid (json|comment drafts)|did not contain JSON|unusable response/i.test(detail)) return 'invalid_response';
  if (/not configured|HTTP (401|403|404)|credential/i.test(detail)) return 'not_configured';
  return 'unavailable';
}

export function classifyHttpFailure(status, detail = '') {
  if (status === 429) return 'rate_limited';
  if (status === 503 || /high demand|overload/i.test(detail)) return 'overloaded';
  if (status === 408 || status === 504) return 'timeout';
  if ([401,403,404].includes(status)) return 'not_configured';
  if (status === 400 || status === 422) return 'invalid_response';
  return 'unavailable';
}

export function publicFailure(error) {
  const kind = classifyProviderFailure(error);
  const messages = {
    invalid_response: [502, 'The AI returned an incomplete response, even after recovery attempts. Your source is unchanged. Please try generating again.'],
    overloaded: [503, 'The AI models are currently overloaded. Please try again shortly. Your source is unchanged.'],
    timeout: [504, 'The AI did not finish within the time limit. Please try generating again. Your source is unchanged.'],
    rate_limited: [429, 'AI usage limits have been reached. Please try again later.'],
    not_configured: [503, 'CommentCraft’s AI service is not available with its current configuration. Please contact support.'],
    unavailable: [503, 'CommentCraft could not reach a working AI service. Please try again shortly.'],
  };
  const [status, message] = messages[kind] ?? messages.unavailable;
  return { kind, status, message };
}

// Choose the provider that last completed a valid stage, but allow alternatives
// when it fails. One formatting retry is permitted only after other routes fail.
export function createRecoveryLlm({ routes, budgetMs = 46_000, stageBudgetMs = 23_000, now = Date.now, onAttempt = (/** @type {Record<string, unknown>} */ attempt) => { void attempt; } }) {
  const deadline = now() + budgetMs;
  let preferred = null;
  const unavailable = new Map();
  return async (prompt, validate, contract = {}) => {
    const stageDeadline = Math.min(deadline, now() + stageBudgetMs);
    const failures = [], invalidRoutes = [];
    const ordered = [...routes].sort((a,b) => Number(b.id === preferred) - Number(a.id === preferred));
    const tryRoute = async (route, repair = false) => {
      const remaining = stageDeadline - now();
      if (remaining < 1200) return { skipped: true };
      const timeoutMs = Math.min(route.timeoutMs ?? 8500, remaining);
      const start = now();
      const signal = AbortSignal.timeout(Math.max(1, Math.floor(timeoutMs)));
      try {
        const result = await route.run(prompt, { signal, repair, contract });
        if (!result || (validate && !validate(result))) throw new CommentProviderError('invalid_response','Response did not match the required structure.');
        preferred = route.id;
        onAttempt({ provider: route.id, stage: contract.stage, outcome: 'success', repair, elapsedMs: now()-start });
        return { result };
      } catch (error) {
        const kind = classifyProviderFailure(error);
        const attempt = { provider: route.id, stage: contract.stage, outcome: kind, repair, elapsedMs: now()-start };
        failures.push(attempt); onAttempt(attempt);
        if (kind === 'invalid_response' && !repair) invalidRoutes.push(route);
        else if (kind !== 'invalid_response') unavailable.set(route.id,kind);
        return { failed: true };
      }
    };
    for (const route of ordered) {
      if (unavailable.has(route.id)) continue;
      const outcome = await tryRoute(route);
      if (outcome.result) return outcome.result;
    }
    if (invalidRoutes.length) {
      const outcome = await tryRoute(invalidRoutes[0],true);
      if (outcome.result) return outcome.result;
    }
    const kinds = [...failures.map(item=>item.outcome), ...unavailable.values()];
    const kind = kinds.includes('invalid_response') ? 'invalid_response' : kinds.includes('timeout') || now() >= stageDeadline ? 'timeout' : kinds.includes('overloaded') ? 'overloaded' : kinds.includes('rate_limited') ? 'rate_limited' : kinds.length && kinds.every(k=>k==='not_configured') ? 'not_configured' : 'unavailable';
    throw new CommentProviderError(kind,`CommentCraft ${contract.stage || 'generation'} failed: ${kind}`,failures);
  };
}
