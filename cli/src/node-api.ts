// Node-only entry. Keep the builder, command options and child protocols out of its declarations.
import { openSession } from "./session.ts";
import type { Session } from "./node-types.ts";

export type { BuildState } from "./state.ts";

export type {
  BuildResult,
  CheckDiagnostic,
  Checked,
  CheckResult,
  RenderOptions,
  RenderResult,
  RunError,
  RunOptions,
  Session,
} from "./node-types.ts";

/**
 * Open a session in an absolute working directory. An invalid directory gives invalid-input
 * on use. Drawing files run as code with the caller's permissions. Close in a finally block.
 * Exiting without close() can leave a compiler running in its own process group.
 */
export function createSession(cwd: string): Session {
  return openSession(cwd);
}
