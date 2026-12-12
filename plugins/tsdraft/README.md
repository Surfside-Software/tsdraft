# tsdraft

Draw 2D plans in TypeScript, check the dimensions and lettering, inspect a sheet
and export editable DXF and plotted PDF files. The plugin adds the `draw` skill
and a local MCP server to Claude Code or Codex.

## First sheet

With Git, Node.js 22.18 or later and npm, run the commands for your client.

```sh
# Claude Code
claude plugin install tsdraft --marketplace Surfside-Software/tsdraft

# Codex
codex plugin marketplace add Surfside-Software/tsdraft
codex plugin add tsdraft@surfside-software
```

To install from a [local checkout](https://github.com/Surfside-Software/tsdraft)
instead, run the same commands from its root with `./` in place of `Surfside-Software/tsdraft`.

Start a new session in an empty folder and try this request.

> Use the tsdraft draw skill to draw a 20 by 12 foot workshop. Dimension the two
> sides, check the TypeScript, show me the sheet and save the DXF and PDF.

The skill explains how to set up a project with npm. For the TypeScript check,
save the `tsconfig.json` from `node_modules/tsdraft/docs/guide.md` in the new folder.
In an existing project, keep its dependencies and configuration.

## What runs

The client starts [the pinned server](mcp.json) with `npx`. npm can download
packages from your configured registry. `render` runs drawing code, writes files
and returns checks and previews. `execute` runs code supplied by the agent to
inspect drawings and work with files. Only open projects you trust. The tools
run locally and the client can share results with its model provider.

Review the client's prompts to approve tool calls. In a noninteractive session
such as `codex exec`, the client can cancel a call that needs approval. Use an
interactive session or the project's `npx tsdraft` commands in that case.
