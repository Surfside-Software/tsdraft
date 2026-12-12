# tsdraft

Draw 2D plans in TypeScript, check the dimensions and lettering, inspect a sheet
and export editable DXF and plotted PDF files. The plugin adds the `draw` skill
and a local MCP server to Claude Code or Codex.

## First sheet

Install Node.js 22.18 or later with npm. From the root of the
[tsdraft repository](https://github.com/Surfside-Software/tsdraft), run the
commands for your client.

```sh
# Claude Code
claude plugin install tsdraft --marketplace ./

# Codex
codex plugin marketplace add ./
codex plugin add tsdraft@surfside-software
```

Start a new session in an empty folder and try this request.

> Use the tsdraft draw skill to draw a 20 by 12 foot workshop. Dimension the two
> sides, check the TypeScript, show me the sheet and save the DXF and PDF.

The skill explains how to set up a project with npm. In an existing project,
keep its dependencies and consult the guide in `node_modules/tsdraft/docs`.

## What runs

The client starts [the pinned server](mcp.json) with `npx`. npm can download
packages from your configured registry. `render` runs drawing code, writes files
and returns checks and previews. `execute` runs code supplied by the agent to
inspect drawings and work with files. Only open projects you trust. The tools
run locally and the client can share results with its model provider.

Review the client's prompts to approve tool calls. In a noninteractive session
such as `codex exec`, the client can cancel a call that needs approval. Use an
interactive session or the project's `npx tsdraft` commands in that case.
