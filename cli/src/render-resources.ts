// The plotter and the PNG renderer share the machine and, in a container, its allowance.
import { readFileSync } from "node:fs";
import { availableParallelism, freemem, platform } from "node:os";
import { posix } from "node:path";

function control(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    // A controller may be absent or outside the command's read permissions.
    return undefined;
  }
}

/** Check the host and process limits before doing work ahead of the writer. */
export function roomFor(processors: number, bytes: number): boolean {
  if (availableParallelism() < processors || Math.min(freemem(), process.availableMemory()) < bytes)
    return false;

  if (platform() !== "linux") return true;

  // Node can miss a parent cgroup's memory limit, or on Node 22 a quota below one CPU.
  const group = /^0::(\/.*)$/m.exec(control("/proc/self/cgroup") ?? "")?.[1];

  if (!group) return true;

  for (let dir = posix.resolve(group); ; dir = posix.dirname(dir)) {
    const folder = posix.join("/sys/fs/cgroup", dir);
    const cpu = control(`${folder}/cpu.max`)?.split(" ");

    if (cpu && Number(cpu[0]) < processors * Number(cpu[1])) return false;

    // The kernel writes "max" when a controller sets no limit.
    const max = Number(control(`${folder}/memory.max`));
    const high = Number(control(`${folder}/memory.high`));

    if (Number.isFinite(max) || Number.isFinite(high)) {
      const used = Number(control(`${folder}/memory.current`) ?? 0);

      if (max - used < bytes || high - used < bytes) return false;
    }

    if (dir === "/") return true;
  }
}
