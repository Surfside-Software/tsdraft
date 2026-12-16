import { Builder } from "./build.ts";
import type { TextCheck } from "./worker/protocol.ts";
import type { RenderOptions } from "./render.ts";
import { openSession } from "./session.ts";
import type { BuildState } from "./state.ts";

/** What the command prints and the status it exits with. */
export interface Rendered {
  readonly state: BuildState;
  readonly code: 0 | 1 | 2;
}

interface CommandOptions extends Omit<
  RenderOptions,
  "builder" | "closeBuilder" | "cwd" | "warn" | "interrupt" | "skipRenderer"
> {
  readonly timeout: number;
  readonly drawNoPlot: boolean;
  readonly layout?: string;
  readonly textCheck?: TextCheck;
}

/** The settings that must match to reuse a waiting MCP builder. */
export function buildOptions(options: CommandOptions) {
  return {
    timeout: options.timeout,
    drawNoPlot: options.drawNoPlot,
    drawingJson: options.drawingJson === true,
    dxf: options.dxf !== undefined,
    ...(options.reader !== undefined && { reader: options.reader }),
    ...(options.textCheck && { textCheck: options.textCheck }),
  };
}

/** CLI and MCP share the same messages and exit status, including for partial pictures. */
export async function commandRender(
  file: string,
  options: CommandOptions,
  waiting?: Builder,
): Promise<Rendered> {
  const cwd = process.cwd();
  const { view, layout } = options;

  const builder =
    waiting ??
    new Builder({
      ...buildOptions(options),
      cwd,
      warm: false,
      ...(view && { view: { box: view, ...(layout !== undefined && { layout }) } }),
    });

  const session = openSession(cwd, {
    ...options,
    cwd,
    builder,
    closeBuilder: !waiting,
    warn: (message) => process.stderr.write(`tsdraft: ${message}.\n`),
  });

  try {
    const result = await session.render(file, options);

    if (!("state" in result)) throw new Error(result.message);
    const { state } = result;

    if (result.kind === "undrawable") return { state, code: 2 };

    if (!state.ok) return { state, code: 1 };
    const typescript = state.typescript;

    const typeErrors =
      typescript !== undefined &&
      "diagnostics" in typescript &&
      typescript.diagnostics.some((d) => d.severity === "error");

    if ((state.drawing?.counts.errors ?? 0) > 0 || typeErrors) return { state, code: 2 };

    return { state, code: options.dxf !== undefined && state.outputs.dxf === null ? 1 : 0 };
  } finally {
    await session.close();
  }
}
