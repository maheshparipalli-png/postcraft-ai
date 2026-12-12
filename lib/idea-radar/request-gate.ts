/** Prevent an older request from replacing a newer filter result. */
export function createRequestGate() {
  let sequence = 0;
  return {
    start: () => ++sequence,
    isCurrent: (request: number) => request === sequence,
    invalidate: () => { sequence += 1; },
  };
}
