import { Script } from "node:vm";

/**
 * A vm time limit of `ms`, times `TSDRAFT_TIME_LIMIT_SCALE` where a slow machine sets it. CI and
 * the Release workflow run on hosted runners, which run every test file at once on a few cores,
 * and set 4. Everywhere else the factor is 1, so a walk that grows past its bound still fails at
 * the limit it was tuned to.
 */
export function timeLimit(ms: number): number {
  const scale = Number(process.env.TSDRAFT_TIME_LIMIT_SCALE ?? 1);

  return Number.isFinite(scale) && scale >= 1 ? ms * scale : ms;
}

/**
 * Milliseconds of CPU time this thread has used. A limit is judged by it, not by the clock: on a
 * machine with more work than cores, a test waits for a core, and the clock counts the wait. Node
 * before 22.19 has no time of a thread's own, and there the process's counts its helpers too.
 */
export function cpuMs(): number {
  const { user, system } = Reflect.has(process, "threadCpuUsage")
    ? process.threadCpuUsage()
    : process.cpuUsage();

  return (user + system) / 1000;
}

const running = new Script("running()");

/**
 * Runs `fn`, and fails when it took more than `timeLimit(ms)` of this thread's CPU time. Time
 * spent blocked, or in a child process, does not count. vm's timeout counts only the clock, so it
 * stops a walk that never ends at ten times the limit, capped at 120 seconds.
 */
export function within<T>(ms: number, fn: () => T): T {
  const limit = timeLimit(ms);
  const given: { value: T }[] = [];
  Object.assign(globalThis, { running: () => given.push({ value: fn() }) });
  const started = cpuMs();
  running.runInThisContext({ timeout: Math.min(limit * 10, 120_000) });
  const took = cpuMs() - started;

  if (took > limit) throw new Error(`took ${Math.round(took)} ms of CPU time, past ${limit} ms`);

  return given[0]!.value;
}
