export type RequestTimings = Record<string, number>;

export async function measurePhase<T>(
  timings: RequestTimings | undefined,
  phase: string,
  run: () => Promise<T>,
): Promise<T> {
  if (!timings) return run();

  const start = performance.now();
  try {
    return await run();
  } finally {
    timings[phase] = performance.now() - start;
  }
}
