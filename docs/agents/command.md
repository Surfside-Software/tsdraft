# The command

Rules for agents who change the `tsdraft` command. [README.md](README.md) has the rules that hold for
every change. Paths here are from `cli/`.

- `BuildState` in `src/state.ts` is what agents program against. Change a field's meaning or
  remove one only with a bump of `schema`, and keep `test/render.test.ts` in step. A field of
  something no release has shipped may change without a bump: the count of a block's inserts
  gained the inserts on layouts while layouts were unreleased.
- The command opens no file an xref names. The worker draws an xref from the drawing file's
  named export `xrefs` alone, and `drawing.xrefs` says with `shown` which ones the pictures
  have, so an agent knows what it is not seeing, and for one shown, the same of its own `xrefs`.
  A value given as `{ drawing, xrefs }` draws its attachments where the copy of tsdraft has
  `drawnXrefs`. The worker takes from it what the pictures draw, lints each of those drawings
  once, leaves out one with an error, which cuts nothing else, and passes the export to `lint`
  for why a drawing given is not drawn.
- `outputs.svg` and `outputs.png` are model space, with or without layouts, and
  `outputs.layouts` has each sheet. The worker draws a layout only with a copy of tsdraft that
  has `viewportView`, since an older one would draw model space for it. `without` leaves a
  layout out whole, or one viewport or one entity of it, by the `item` of a diagnostic.
  A sheet's SVG has its stroke widths in paper units, which `src/png.ts` keeps and the page
  does not touch.
- The renderer draws in a process of its own, `src/png-child.ts`, which `src/png.ts` starts,
  keeps while the command runs, and starts again when it dies. resvg stops its process on
  some pictures, and the command must outlive that: the picture it died on gets a `pngError`,
  its own in `outputs.layouts`, and every other output and the exit code are as they would
  have been. The same holds when the process cannot start, and when a picture passes its
  deadline, `renderLimits.deadlineMs`: the process is killed with SIGKILL, since a stuck one may
  not heed SIGTERM, and the next picture goes to a new one. Each request is settled once: an
  `error` listener stays on the process for its whole life, and a send that fails counts as
  the process gone. `render` starts the process before the build, so that it loads while the drawing
  is built. A test that makes the renderer abort runs the command under
  `prlimit --core=1:1 --`, which keeps the kernel from writing a core, and is skipped where
  there is no `prlimit`.
- A large render can draw two PNGs at once. `drawSheets` in `src/render.ts` asks for at most two
  sheets ahead of the writer. It requests only selected sheets and leaves every write and
  warning in order. A process that dies while drawing beside another may have run short of
  memory. Retry that picture alone, once, within the original deadline. A cancellation or
  a timeout never retries. Keep one idle process for later calls to `toPNG`.
- In `src/fonts.ts`, load only the font tables, metrics and PDF face rules through the
  package's private imports. Starting a session and looking up fonts in the parent must not
  load the whole library. The drawing runs in the worker.
- `src/fonts.ts` also takes regular TrueType files from the project's `fonts/` folder
  and `TSDRAFT_FONTS`. Resolve them from the project for the edit and every sheet check.
  A drawing can name a style, never a path to open. Attach measurements after a read
  leaves the cache. Keep font bytes and project choices out of shared reads.
- The renderer consults no system font by name. `src/fonts.ts` looks in the machine's font
  folders, once for the life of the command, for the file of each TrueType font of `FONTS`,
  or of a font made to its widths, and of its bold beside it, and takes a file only when the
  family name inside it is the one expected. A bold text's `font-weight` comes before the three
  attributes `src/png-child.ts` sizes a text by, so it sizes one by its bold face's cap height. `src/png.ts` sends the renderer's process the files a picture needs, and
  the process sets the SVG's font family to the file's own. Every other font is drawn in the
  shipped JetBrains Mono. `outputs.pngFonts` and each layout's `pngFonts` say which, from
  `pictureFaces`, the one function that picks the files `toPNG` sends. A PDF embeds the same
  files: `src/pdf.ts` sends the plot's process their paths from `pdfFiles`, and `pdfFonts` names
  the face each is set in, which reads each file once for the life of the command. Add a font to
  `SAME_WIDTHS` only when every advance width of the Latin-1 letters is the same share of the
  size as the font's own. Ship no font file that is not under a licence that allows it.
- A text is as long in a PNG as it plots because `toSVG` writes its `textLength`, and as tall
  because `src/png-child.ts` sets its `font-size` to its `data-height` over the cap height of
  the face that draws it. `src/fonts.ts` reads that cap height from the face's file, the
  shipped font's too, and takes `FONTS`' own number for a font's own file, which is how
  the leading CAD app sizes the font. Never write a cap height as a constant. The pictures are what
  an agent judges fit by, so `test/png.test.ts` measures a PNG's ink against `measureText`.
- The worker runs the library's `inspectText` after `lint`, when the copy of tsdraft the
  drawing loaded has it, and puts its warnings after `lint`'s diagnostics. It must never fail
  a build or change the exit code, so a throw there gives no warnings. Each warning brings
  its own `bounds`, in its picture's coordinates: do not box it again with `aboutEntity`,
  which would give the box of a whole insert. `--over` and `--leader-layers` reach it through
  getters, and each one the copy never reads, as a copy from before them does not, gives one
  `text-check-capped` warning that says so, so a check asked for is never passed over without a
  word.
- When the drawing file exports `intent`, the worker runs the library's `checkIntent` after
  `inspectText`, and puts its warnings last, under the same terms: no failed build, no change
  to the exit code, and each warning's own `bounds`. When the copy of tsdraft the drawing
  loaded has no `checkIntent`, or its `checkIntent` throws, the build gets one
  `intent-unchecked` warning that says so, so an intent is never passed over without a word.
- When the drawing file exports `standard`, the worker passes it to the library's `lint`, and
  `drawing.standard` names it. A copy of tsdraft without `defineStandard` is from before
  standards and would take the export and check nothing, so the worker does not pass it there,
  and the build gets one `standard-unchecked` warning after `lint`'s: a standard is never passed
  over without a word. A title block of the export whose border is an xref gives the pictures its
  `preview` for that xref, unless the `xrefs` export gives a drawing for it: the file's own
  drawing comes first. A preview comes only from a standard `lint` checked and accepted, since
  its check refuses a getter at any depth. For `drawing.standard` the worker reads the
  export's own data alone, never runs a getter and never asks a proxy at its top: one that
  loops would end the build.
- When a render asks for PNGs and PDFs, `src/pdf.ts` can plot sheets while `src/png.ts` draws
  the PNGs. Only the writer in `src/render.ts` touches the output folder, in the usual order.
  Check `roomFor` in `src/render-resources.ts` before each early plot. On Linux, Node's counts
  can miss a limit a parent container sets.
  If an earlier write fails or the caller stops the render, end and await any unfinished plot.
- A PDF is made from the pictures of the layouts, with the command's copy of tsdraft's
  `svgToPDF`, in a separate process, `src/pdf-child.ts`. `src/pdf.ts` sends one plot at a time,
  keeps the process between sheets of a render or write, and ends it after the last job. A plot
  that loses a reused process gets one fresh process within the same deadline. A timeout ends
  the process and fails that plot alone. `render --pdf` writes the set and
  each sheet, and `dev` makes one when `/drawing.pdf` is asked for, from the pictures it holds.
  A picture `svgToPDF` refuses, as from a newer copy of tsdraft, gives `pdfError` and never
  fails the build or changes the exit code. Never make a PDF nobody asked for.
- `render --view` draws one rectangle with `toSVG`'s `view`, with no margin, as
  `outputs.view`, and writes no other picture. `tsdraft dev` has no view: its server keeps
  only SVG strings and a worker ends after one build. A `Builder` passes the view to the
  worker in each request.
- `toSVG` may throw on a drawing `lint` reports an error for. The worker then draws the drawing
  `without` in `src/omit.ts` gives: the one without the `item` of each error, with a stand-in
  for an entity so the others keep their indexes. `drawing.omitted` lists what was left out,
  and the counts are the real drawing's. If that throws too, the build fails with `lint`'s
  diagnostics kept and exit code 2. A throw with no lint error is a failed build as before.
  `test/shape-sweep.ts` in the package proves `without` gives a drawing `toSVG` draws.
- `tsdraft dev` must never present a stale or mismatched answer as current. Every file a build
  loads whose real path has no `node_modules` folder is watched and version-checked, wherever it
  is; `inProject` only places errors. A build that read a file changed since, or one file at two
  versions, is thrown away and run again, `pending` is set from the save until the
  replacement is published, and `?build=` on a picture is refused once that build is gone.
- `src/worker.ts` runs in the child process, one per build. It must not write to stdout, which
  is the drawing file's own log. The drawing file's own import decides which copy of tsdraft
  checks and draws it, by the rule in `findLibrary`, whatever a waiting process holds.
- `src/worker.ts` imports every module under `src/worker/` statically, before `trackImports`
  installs the import hooks. A module of the worker first loaded later, as by `import()`, would
  be counted as a file the drawing read, and `test/warm.test.ts` catches that only on the paths
  it runs.
- A waiting process may load ahead, and run, only the library of the command's own package.
  That is the folder two above `src/worker.ts` or `dist/worker.js`, by its real path: its
  `dist/index.js`, or `src/index.ts` in a checkout, and files in that one folder. No name in
  a package.json decides it. `src/warmup.ts` runs that library on a sheet of its own and
  reads nothing. It also calls `defineStandard` once, on a standard that extends the built-in
  one, and draws, lints and pictures a sheet to it, so that a build's own `defineStandard` and
  its `lint` with a standard find their code compiled. A build waits for the step in progress,
  so keep each step short. Any other copy of tsdraft, such as a second one in a project's
  `node_modules`, is never loaded or run ahead: it may print, count its calls or loop, and a
  build must answer the same whether its process waited or not. Nor is the drawing, a module
  of the user's or a kit that passes the library on. For those the build runs in a process
  that has started, has stripped a sample file's types and formatted a number, and holds
  nothing else.
- Two processes wait. The first is warmed up, the second holds nothing, so that a build the
  first must not run has a process that has started. A warmed process builds only when every
  file it loaded ahead, every path an import named on the way to one, which covers a link
  pointed elsewhere, and every package.json above one is on disk as it was read. The parent
  compares them before it picks the process, and the process again before it builds and
  answers `stale` if not. While a process loads the library ahead, an import that leads
  outside the library's folder, by its real path, or to a part of Node, is refused in the
  resolve hook, before anything of it runs, and the library is not kept. A warm-up must end
  within `WARM_DEADLINE` of its request, or the parent ends the process. The process also
  ends itself, from a thread of its own that a step that never returns cannot hold, at twice
  the deadline. For the process's life it also watches the parent, so a command killed outright
  leaves neither the process nor its group, busy or idle. A library that cannot be kept is not
  loaded ahead again until its folder changes: a file or a folder in it, or the folder itself,
  so that one taken away and put back counts. One that missed the deadline once is tried once
  more after the next build, and after a second miss waits for a change too. A warm-up with no
  library that misses it leaves every spare cold until the next build. A closed `Builder`
  starts no process again, whatever answer or deadline of a spare comes after the close: two
  spares nobody closes would keep the command, or a test file, from ever ending. What a warm-up
  writes is dropped, since a build's `log` is what the drawing file wrote. A module loaded ahead
  that the build reaches is reported to the parent with the version it was read at, as if the
  build had read it, so it is watched as before.
- Never keep a process for a second build: what a drawing leaves in a global or in the
  library would reach the next one. A process ends itself only after its output has left
  it, through the streams' own `write`, kept when the worker loads, since a drawing may replace
  `process.stdout.write`. The parent never ends one that has answered, or the end of a long log
  is lost.
  `test/warm.test.ts` holds all of this by counting what a build reads and by comparing a
  warm answer with a cold one, never by timing.
- Each build process is a process group of its own, outside Windows. Ending one ends its group,
  so whatever the drawing file started ends with it, and so does a group whose process has ended.
  A build never waits on a pipe that something the drawing started holds open: the parent closes
  its own end a moment after the process has gone. The command ends every group on its exit, and
  on SIGINT, SIGTERM and SIGHUP, which no longer reach the build processes from the terminal.
- An edit file builds in two steps. Its own process, as any drawing file's, loads it, builds its
  edit, with the source's read from the cache only when the edit asks for it, and answers with
  the edit as data, `plan`. The process that keeps the reads, one for the life of a `Builder`,
  then draws it: it keeps the source's read and its pictures before the edit as fragments, and
  joins them for each edit with `editedPicture`. It loads no drawing file and no module of the
  user's, only the command's own library and readers, so it may serve every build. What it
  keeps is made again when the read or any file its context read is not as it was. `dev` asks it
  for the pictures of changes only when one is fetched; `render` draws them with the build.
- The page in `assets/page.html` has no framework and no build step. It finds an entity's element
  by `data-entity="<index>"`, which `toSVG` writes on each element. Position is no guide, since
  `toSVG` leaves out entities on layers that are off or frozen. The fallback to position among
  the children of `toSVG`'s group serves only a copy of tsdraft older than `data-entity`, which
  drew every entity, one element each, in order.
- Every build records the call that draws each entity, but only `tsdraft dev` reads them all, into
  `calls`, which `/calls.json` serves beside the build and never in `BuildState`. Reading formats
  each call's stack, about 10 ms for 5,000 entities with the plain format the worker sets for the
  read and three times that with Node's own, so no other build pays for it. The plain format
  stands in only for Node's own, and never after a preload of `NODE_OPTIONS`, which may have replaced
  or wrapped it, so a call names the place a diagnostic's does. A call that cannot be read is `null` and keeps the indexes
  of sheets and viewports; a table that cannot be made leaves the build as it is. The page
  copies a reference to what is clicked from that table and the element's `data-` marks.
- `toSVG` draws dashes as geometry and writes a `stroke-width` in screen pixels on elements whose
  pen is not the default. resvg ignores `non-scaling-stroke`, so `src/png.ts` turns every
  `stroke-width` into drawing units in proportion to the group's. Change both together.
- Speed is the feature. Run `pnpm bench` after a change to the build path. On a machine that
  is not busy, which is a load average of at most half its cores, both of which the bench
  prints, keep the time from save to pushed SVG for the example sheet well under 100 ms with
  the saves some time apart, and under 150 ms back to back, when each save follows the last
  build at once. A busy machine is slower: give its load beside any number. Never rasterize a
  PNG nobody asked for.
- The command imports the library by its package name, `tsdraft`, apart from the private
  imports for fonts, file pictures and the PNG writer. Both routes use `../dist` in a
  checkout and in an install, so `check` and `test` build the library first. The worker
  never loads it for itself when the drawing loaded a copy: the drawing file's own import
  decides which copy checks and draws it, and [docs/command.md](../command.md) gives the
  order after that. For a DXF or DWG read by the command itself, the worker can also use
  `#tsdraft/read/picture`, a private import of the same built package. Give `filePictures`
  one fixed read and its attachments for one render. An edit, another read or a picture of
  another file gets its own conversion. Calling the returned function without a layout
  draws model space with zero margin. A named layout keeps the margin in the options.
- `../src` never imports from `cli/`. The command is compiled to `dist/` here, and
  `assets/` holds every file it reads at run time, found with a path from `import.meta.url`
  that is the same from `src/` and from `dist/`.
- `src/read.ts` reads each drawing file in a process of its own, `src/read-child.ts`, which
  gets the file's name and never its path, and answers once on file descriptor 3, never on
  stdout, which a reader may print to. Where Node has its permission model, found by feature in
  `process.allowedNodeEnvironmentFlags`, the process runs under it with read access to
  tsdraft's folder and the reader's, by real path, and to the one link to tsdraft beside a
  reader pnpm installed. Never pass another `--allow-` flag, and never let `NODE_OPTIONS` reach
  the process: either would allow what the limits deny. The process gets only the variables
  `readerEnvironment` keeps, so no secret of the command's environment reaches a reader. Import
  a reader by its real path, since Node refuses a path through a link outside the allowed
  folders even when its target is inside.
  A busy reader never runs the process's own check on its parent, so `prlimit` also caps its CPU
  time at the time limit and 30 seconds where `prlimit` exists, and only there, and the
  parent ends live reads on SIGINT and SIGTERM,
  then raises the signal again unless another listener, such as `tsdraft dev`'s, handles it.
  An answer is joined and parsed in one step that never awaits, so two are never parsed at once.
  Use `readerOrRefuse` to resolve a read. A null result means a built-in reader. DXF always
  uses its own. DWG uses an installed reader first, then the built-in reader unless the user
  named a package explicitly. Route both built-in readers through `src/read-child.ts` with the
  same limits. A DWG that the built-in reader reads is edited by the core's `dwgEditor`;
  `builtInEditor` in `src/readers.ts` says when. An installed reader supplies its own editor.
  `src/readers.ts` reads no package.json but those on the walks to the project and to the
  running tsdraft's own, the packages they list and the one `--reader` names, and none inside an
  input path, on either walk. Beside the running tsdraft it looks
  only for a name one of those lists, never by listing a folder. It takes a package where Node's
  lookup from the running tsdraft's folder finds it, through links, or else from the folder of
  that unscoped name beside it, only when that folder's real path is a direct child of the running
  tsdraft's parent folder and outside every input path, checked before its package.json is read,
  its package.json has the name, and its tsdraft resolves to the running one: that decides where
  the command looks, not whether a reader it found is used. Nothing checks in advance which
  tsdraft a found reader would load; `src/read-child.ts` says in the command's words when Node
  denies it a file read as it loads, and keeps Node's message for anything else. Keep "Reading
  drawing files" in [docs/command.md](../command.md) true when a limit or a rule changes.
- `tsdraft/node` installs no process or signal handlers, including at import time. Only the
  command ends builds and checks on exit and on signals. Library callers close their sessions.
- `src/png-api.ts` is `tsdraft/png`, the library's PNG writer for Node: `toSVG`'s picture drawn
  by `toPNG` in `src/png.ts`, so its bytes are the command's. It imports `toSVG` directly
  through `#tsdraft/svg` to avoid loading the other writers. The static import lets `toPNG`
  read the drawing before it returns its promise, even on the first call.
  A consumer type-checks its declarations without Node's types, so it and
  `src/png-errors.ts` export none. The build ships
  only the `.d.ts` files of the public entries and what they import: these two, and
  `node-api.d.ts`, `node-types.d.ts` and `state.d.ts` for `tsdraft/node`.
- `@resvg/resvg-js` is an optional dependency. Only `src/png.ts` and `src/png-child.ts` load
  it, and only when a PNG is asked for or `tsdraft dev` starts. Without it the command still gives the SVG and the JSON,
  with the reason in `outputs.pngError`.
- [docs/guide.md](../guide.md) is what an agent that uses tsdraft reads, and
  [docs/command.md](../command.md) is the full page. Keep both true when the JSON, a flag
  or the setup changes, and run the guide's commands and snippets again. Both tell an agent
  to fit text with `measureText`, to act on the `text-` warnings, and to read small text with
  `--view`: the pictures show what the plot shows, and no page may say otherwise.
- A command, an option or an argument of an MCP tool that the skill or the guide stops using keeps
  working, hidden if need be, for 30 days after the release that stopped using it, since agents
  and their saved prompts keep using what an older skill taught. The pull request that removes it
  after the 30 days says so. [agent-text.md](agent-text.md) has the rules for the text itself.
