/** Only connection and incomplete transport failures are eligible for a single retry. */
export class EditorialTransportError extends Error {
  constructor() {
    super("The connection was interrupted while preparing your LinkedIn draft. Please retry the story.");
    this.name = "EditorialTransportError";
  }
}

export async function withEditorialTransportRetry<T>(
  attempt: () => Promise<T>,
  signal: AbortSignal,
  onRetry: () => void,
  delayMs = 800,
): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (signal.aborted || !(error instanceof EditorialTransportError)) throw error;
    onRetry();
    await new Promise<void>((resolve, reject) => {
      if (signal.aborted) { reject(signal.reason); return; }
      const cancel = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, delayMs);
      signal.addEventListener("abort", cancel, { once: true });
    });
    if (signal.aborted) throw signal.reason;
    return attempt();
  }
}
