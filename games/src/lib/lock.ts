const queues = new Map<string, Promise<void>>();

export function withGameLock<T>(gameId: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(gameId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  queues.set(
    gameId,
    run.then(
      () => undefined,
      () => undefined
    )
  );
  return run;
}
