/**
 * Runs asynchronous work one at a time.
 *
 * Store actions are synchronous but persisting them is not. Two overlapping actions could otherwise be
 * written to Postgres out of order. The API serialises "apply + persist" through this queue, which also
 * makes the in-process domain state safe to treat as the source of truth.
 */
let tail: Promise<unknown> = Promise.resolve();

export function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
