# `inspectText` and `checkIntent`

Rules for agents who change the text warnings or the checks of intent. [AGENTS.md](../../AGENTS.md)
has the rules that hold for every change.

- `inspectText` in `src/inspect.ts` warns about text as it plots. It is not `lint`: its rules
  and its type are its own, `LintRule` stays closed, and `toDXF` never asks it. It shares
  `visibility` in `src/svg.ts` with `toSVG`, so the two leave out the same layers, and walks
  inserts with `eachDrawn`. It must stay bounded: boxes are worked out once and found through
  a grid, and every box the grid looks at, every point a check reads and each step of the walk
  of an insert, a text by its length, and each character a warning quotes, count against one
  limit, which ends the checks with `text-check-capped`, saying where, when it is reached. The walk reads blocks and xrefs cut to
  what the checks keep, `looked` in `src/inspect.ts`, so linework costs it nothing, and its
  steps are free for the first 64 of each insert and for as many more as one walk of every
  block and xref takes. Under a plot scale, `text-over-linework` checks lines and polylines
  in model space against dimension text, identified in a read by the dimension's handle.
  An edit checks more. After every space's other checks, it walks the whole blocks and xrefs of an
  insert whose box, from the boxer, meets a text the edit adds or moves, with free steps of its
  own reckoned the same way, and pays for each point of linework before it reads it. Under a plot
  scale, `scale`, an insert's box is grown by its own diagonal before it is held against the texts,
  since its symbol, turned with it, may reach past the box of what it draws; the symbol's points
  are paid for once to box them and once more when a large symbol is read by its lines.
- With `checkTextSize`, hold the original lines before `joinedLines` to every scale
  where they print. Clip each candidate to the paper view and respect frozen layers
  down to nested inserts. Keep the worst result for each entity until all layouts
  have been checked. The check shares the text walk's work limit.
- With `checkLeaderTips`, grid the tips of top-level leaders by the scale
  where they plot. A model arrow must reach something in each view. A paper
  arrow may reach through any view. Clip the target stroke, keep the leader
  and its own note out, and account for every insert and candidate against
  the same work limit. An edit's target is kept outside the plain read and
  makes no change to the mark or file.
- For `inspectReadText`, only `added` handles get size warnings. Use the
  file's own visible top-level notes as the comparison, one per entity,
  even for a long paragraph. The viewport walk needs only the new text.
- A paper multileader's note is clipped to each viewport and the sheet before the view is
  undone. The model walk pays for each visit, including each viewport's frozen layers and
  every insert step, and tests the clipped polygons in model units. The warning belongs to
  the paper leader. Its `other` is in model space and its bounds stay on paper. The optional
  screening check uses the leader picture's mask once for the whole note.
- `inspectText`'s `over` gives the file drawn over to the checks as an xref of the drawing under a
  name no xref can have, `OVER`. Model space reads its model space through `eachDrawn`'s `top`
  before its own entities, so the drawing's text is the later of a pair, with indexes after its own
  entities; `inspectOver` puts each warning on the drawing's entity and names the file's by
  `overHandle`, through `inspectOverWithin`. Its linework is read entity by entity, a top-level insert as its symbol, and every
  point of it is paid for, with the free steps of an insert's walk. The lines of `leaderLayers` are
  paid for by their points before `chained` joins them into leaders, and read through
  `isFinitePair`, which reads a point's two slots and none of its other keys: a polyline of more than `MOST_LEADER_POINTS` points is never read, and one with
  a bulge, whose arcs a leader of lines never draws, is no leader. Without a scale the file's
  linework is not read. The walk's insert of the file is on a layer of the drawing's own, shown as
  the file's layer 0 is, so what the file draws on layer 0 is hidden as that layer is, and a
  top-level insert on a layer 0 that is frozen or, in a plot, does not plot is left out, as
  `visibility` draws none of it.
- `placeCallouts` in `src/place-callouts.ts` reads model space through the same checks, by
  `inspectObstacles` and `readTextFrame`: the texts, leaders and linework they hold a text against,
  with the distances they measure, over the read `editedRead` gives with what the edit's builder
  drew added, as the render reads it. It measures each note, and checks what it places with
  `inspectReadText`, the same way: written as an edit writes the multileaders, under an edit name
  no edit of the file holds, and read again. It makes each callout's leader by the builder's own
  `#leader`, through `leaderAsDrawn`, so what `d.leader` refuses it refuses with the same message. It holds a note and a leader to nothing of its own, and runs the
  checks on what it places before it returns, so a change to a clearance rule changes what it
  places, and it needs no change of its own. Its search is bounded by a limit of its own. Each
  placement's `note` is the multileader's note as that last check read it back, and its `path` the
  path the search held clear, so `as: "lines"`, which draws the two as a paragraph and a polyline,
  keeps the same clearance; a test reads the paragraphs' boxes back to hold this. With `as: "lines"`
  the last check runs again on the paragraphs and polylines, the polylines read as leaders, and the
  search gives no tip a point where a leader laid in the call ends, or a leader the checks read
  from the lines the drawing drew on `leaderLayers`, taken from the shafts `inspectObstacles`
  collects, since `chained` joins two lines that meet end to end, nor a bend of such a leader,
  where a third end would part it in two. A note's own polyline is its own
  linework, by `LineworkChecks.own`, so the checks pass over it before they pick what the note lies
  over. Where the paragraphs and polylines cannot be written, no callout
  or label is placed. For a new drawing, which `drawCallouts` is given in place of an edit's builder, a
  text or leader style the file holds too is written in the previews under a name of its own, so
  it is measured as the drawing defines it, and a label's text style must be the drawing's. So is
  its `Standard`, and a dimension, leader or table style the file holds too, with the text style
  each names, the drawing's blocks' texts and attribute definitions among what is renamed. The
  names are worked out from the definitions given to each preview, once for each, so a style the
  builder made on first use, under a standard, is renamed too, and none is a name AUDIT takes for
  one the file or the drawing holds, the file's styles of shapes and others an edit leaves out
  among them. Its
  `leaderLayers`, with `leaderLayer` among them, reach the checks as `inspectText`'s, but only for
  the lines the builder drew, by `InternalChecks.lineLeader`: the file's own lines on those layers
  stay linework, as `over` reads them. A label, with no leader, is measured and checked the same
  way, as a paragraph text; one given `onPath` is let off only the `text-over-linework` warnings
  whose linework is an entity the search found lying along its own path, which it held to 1/128 in
  inside the box itself. Since the warning names one entity of linework, the search, not the
  checks, holds such a label clear of the rest. A leader routed on the lattice is checked as any
  other, and its search pays for each state and step it looks at.
- `inspectDimensions` in `src/inspect-dimensions.ts` warns of a point a dimension measures that
  lands on nothing drawn. It is not `lint` either, and shares `visibility` with `toSVG` and
  `inspectText`. What counts as on what is measured, and how far short along its extension line a
  point may stop, are its constants; they were chosen by a hill climb against real drawings and
  faults planted in them, and a change to one needs that evidence again. A false warning on a
  drawing a person would make, and a missed one, both count. It walks inserts with `eachDrawn` and
  pays for each step, for each piece of what is drawn, for each box the grid looks at and for a
  long list of points by its length before it reads it, against one limit; past it,
  `dimension-check-capped` says where it stopped, and no dimension of that space or a later one is
  judged. A capped check is never a pass. A space that shows an xref no drawing is given for is
  not judged.
- `inspectReadDimensions` judges a read file's dimensions by handle through `inspectDimensions`,
  each at the text height its picture's text plots at. The command never judges a read file's own
  dimensions: a firm's drawings keep the template's sample dimensions, which measure nothing, at
  the same points in drawing after drawing. An edit's render judges only what the edit adds or
  moves. Count false warnings on firm drawings with those samples left out, or the count measures
  the template.
- `checkIntent` in `src/intent.ts` checks a drawing against the intent given beside it: so
  far, setbacks. It is not `lint` either, and its rules and type are its own. It finds
  entities of model space by id, with `idKey`, and reads no layer's state. It takes any value
  as the intent and never throws: a field it does not know, an id that names nothing or a
  count that does not match is an `intent-unchecked` warning, never a pass with nothing said.
  Unlike `lint`, it measures the points as the drawing holds them, not as written: rounding
  the points and then the distance makes a footprint on its setback line warn, and hides a
  real shortfall. It measures from the property line's first corner, and compares with one
  tolerance, `toleranceOf`, for the arithmetic alone, never wider than the writers' rounding
  moves a coordinate. A test of two outlines must hold when no side meets another exactly,
  as on a turned lot: `contained` cuts a footprint's side at every corner of the lot within
  the tolerance of it, and a corner of the lot inside the footprint puts it off the lot. It
  takes only simple outlines, judged with `turn`, which is exact for the doubles held, and
  refuses one that crosses or touches itself, such as a lot
  with a hole. Each outline is read once and paid for before it is read, the search for its
  sides that meet uses `grid` from `src/inspect.ts`, every point looked at counts against one
  limit, what goes past it is one warning for each setback, and the warnings stop at a
  number of their own. A warning names the part of the intent it is about
  by `item`, a path such as `setbacks[0]`, so a later check of intent gets a field of
  `Intent` of its own and adds no field to the warning.
