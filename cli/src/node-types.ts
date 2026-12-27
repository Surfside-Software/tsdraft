import type { BuildState } from "./state.ts";

/** Limits for one operation. */
export interface RunOptions {
  /** Cancel the call, including with AbortSignal.timeout(ms). */
  readonly signal?: AbortSignal;
  /** Build or compiler limit in whole milliseconds. Defaults to 10,000 for builds and 60,000 for checks. */
  readonly timeout?: number;
}

/** Picture options for one render. */
export interface RenderOptions extends RunOptions {
  /** Output directory relative to the session folder or absolute. Defaults to out beside the drawing. */
  readonly out?: string;
  /** PNG width in whole pixels, 1600 by default. */
  readonly width?: number;
  /** Maximum PNG count in the command's brief order. Omit for all, use 0 for none. */
  readonly pngs?: number;
  /** Plot each layout and the set as PDFs. Defaults to false. */
  readonly pdf?: boolean;
}

/** A call that could not start or was cancelled before it finished. */
export type RunError = {
  readonly kind: "invalid-input" | "closed" | "aborted";
  readonly message: string;
};

/** The build report, including diagnostics and the drawing's log even on failure.
 * An undrawable file had lint errors and could not be drawn even with those items omitted. */
export type BuildResult =
  | RunError
  | { readonly kind: "ok"; readonly state: BuildState }
  | {
      readonly kind: "file-not-found" | "build-failed" | "undrawable" | "build-timeout";
      readonly message: string;
      readonly state: BuildState;
    };

/** The first picture failure and the full report. Other pictures may still have been written. */
export type RenderResult =
  | BuildResult
  | {
      readonly kind: "output-failed" | "png-unavailable" | "png-failed" | "pdf-failed";
      readonly message: string;
      readonly state: BuildState;
    };

/** One diagnostic from the project's compiler. File paths are as tsc printed them. */
export interface CheckDiagnostic {
  /** The file relative to the project. Absent for project-wide diagnostics. */
  readonly file?: string;
  /** One-based line in the file, absent for project-wide diagnostics. */
  readonly line?: number;
  /** One-based column in the line, absent for project-wide diagnostics. */
  readonly column?: number;
  /** How the compiler classified this diagnostic. */
  readonly severity: "error" | "warning" | "message";
  /** Such as `TS2345`. */
  readonly code: string;
  /** Its whole message, each line of a chain on a line of its own. */
  readonly message: string;
}

/** The report of a completed compiler run. */
export interface Checked {
  /** Whether the compiler reported no error. */
  readonly ok: boolean;
  /** The version of TypeScript that checked. */
  readonly typescript: string;
  /** Diagnostics in the order the compiler printed them. */
  readonly diagnostics: readonly CheckDiagnostic[];
}

/** Compiler errors are diagnostics on a completed check. A failed check gave no usable report. */
export type CheckResult =
  | RunError
  | { readonly kind: "ok"; readonly check: Checked }
  | {
      readonly kind: "check-timeout" | "check-failed" | "typescript-unavailable";
      readonly message: string;
    };

/**
 * Drawing files and output paths resolve from the session directory. Calls may overlap.
 * Builds and checks start independent processes. A render can draw two PNGs at once on
 * large sets. PDF plots run one at a time.
 * Use separate output directories for overlapping renders that write the same names.
 */
export interface Session {
  /** Run a trusted drawing file and lint it without writing pictures. */
  build(file: string, options?: RunOptions): Promise<BuildResult>;
  /** Build and write SVGs, PNGs and optionally PDFs. Cancellation leaves files already written. */
  render(file: string, options?: RenderOptions): Promise<RenderResult>;
  /** Run the project's own tsc --noEmit with the tsconfig.json in the session directory. */
  check(options?: RunOptions): Promise<CheckResult>;
  /**
   * Cancel and wait for outstanding calls. Safe to repeat. Later calls return closed.
   * Exiting without close() can leave a compiler running in its own process group.
   */
  close(): Promise<void>;
}
