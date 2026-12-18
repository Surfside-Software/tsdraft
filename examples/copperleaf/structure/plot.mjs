import assert from "node:assert/strict";
import M from "./results.json" with { type: "json" };
export function validateStructure(read) {
  const near = (a, b) => Math.abs(a - b) < 0.00001;
  const block = (id) => read.blocks.find((b) => b.name === "STR " + id);
  const ins = (id) => read.model.census.inserts.find((s) => s.block === "STR " + id);
  const views = [
    [["ROOF", 48]],
    [
      ["FOUNDATION", 32],
      ["END-PAD", 24],
    ],
    [
      ["MASONRY", 32],
      ["JAMB-E1", 6],
      ["BAND", 32],
    ],
    [["FRAMING", 32]],
    [
      ["WALL", 12],
      ["TRUSS", 32],
      ["ENTRY", 16],
    ],
    [
      ["HEEL", 6],
      ["HEAD", 8],
      ["STEM", 8],
      ["PORCH", 24],
      ["CORE", 6],
      ["PIER", 16],
      ["STOOP", 12],
    ],
    [
      ["PAIR-TYP", 24],
      ["PAIR-HIP", 24],
      ["PAIR-END", 4],
      ["PAIR-PLAN", 4],
    ],
    [
      ["END-WALL", 24],
      ["WALL-LEDGER", 4],
      ["PAD-TIE", 12],
      ["STEM-PLAN", 4],
    ],
    [
      ["DIAPHRAGM", 32],
      ["WEST-FEED", 8],
      ["EAST-SCREEN", 24],
      ["CORNER-TIE", 8],
      ["GABLE-GUIDE", 8],
    ],
    [
      ["BASE-F1E", 12],
      ["BASE-F1W", 12],
      ["BASE-F2", 12],
      ["BASE-F2P", 8],
      ["MAT-CORNER", 8],
    ],
    [["SWING-PLAN",24],["SWING-SEAT",4],["GABLE-HATCH",12],["ENTRY-CAGE",24]],
  ];
  for (let [i, row] of views.entries()) {
    const props = read.layouts[14 + i];
    assert.equal(props.name, "S-" + (1 + i));
    assert.equal(props.viewports.length, row.length, props.name);
    row.forEach(([id, scale], k) => {
      const vp = props.viewports[k],
        source = ins(id);
      assert.ok(block(id).entities.length > 9, id);
      assert.deepEqual(source.scale, [1, 1]);
      assert.ok(
        near(vp.twist, 0) &&
          near(vp.ratio, 12 / scale) &&
          near(vp.height / vp.viewHeight, 12 / scale),
        id,
      );
      assert.ok(Math.abs(vp.viewCenter[0] - source.at[0]) < (id==="ENTRY-CAGE"?45:35), id);
    });
  }
  const rect = (id, x, y, X, Y) =>
    assert.ok(
      block(id).entities.some(
        (e) =>
          e.kind === "polyline" &&
          e.closed &&
          e.points.length === 4 &&
          e.points.every(([u, v], i) => near(u, [x, X, X, x][i]) && near(v, [y, y, Y, Y][i])),
      ),
      [id, x, y, X, Y].join(" "),
    );
  const a = M.assumptions;
  assert.equal(M.site.panels.length, 17);
  for (const [mark, x, y, u, v] of M.site.panels) {
    rect("FOUNDATION", x, y, u, v);
    assert.ok(near(Math.min(u - x, v - y) * 12, a.footings[mark][0]), mark + " width");
  }
  // End pad, drain taper and slab edge in the plotted views. The section
  // at T=67 crosses the narrow barrel, not the 18 in. inlet run.
  rect("END-PAD", -1.75, -1.75, 1.75, 1.75);
  assert.ok(
    block("END-PAD").entities.some(
      (e) =>
        e.kind === "polyline" &&
        e.closed &&
        e.points.length === 6 &&
        near(e.points[0][0], 2.675) &&
        near(e.points[0][1], -1.938) &&
        near(e.points[1][1], 1.2) &&
        near(e.points[2][0], 2.675 + (0.375 * (2.641 - 1.2)) / 7) &&
        near(e.points[5][0] - e.points[0][0], 1.5),
    ),
    "C8 channel, 11.1 in. clear",
  );
  rect("BASE-F2", -3.75, -2.268, -2.75, -2.2);
  rect("BASE-F2", -3.75, -3.205 - 1 / 6, -2.75, -3.205);
  const point = (key, x, y, r) =>
    assert.ok(
      block(key).entities.some(
        (e) =>
          e.kind === "circle" && near(e.center[0], x) && near(e.center[1], y) && near(e.radius, r),
      ),
      [key, x, y, r].join(" "),
    );
  assert.equal(block("ROOF").entities.filter(e => e.layer === "S-ROOF-OPEN" && e.kind==="circle").length, 13);
  for (const [x,y] of [[0,-12],[56,-12],[0,36],[56,36]])point("ROOF",x,y,.281);
  for (const [i, f] of ["EAST", "WEST", "SOUTH", "NORTH"].entries()) {
    const crosses = M.lateral.walls[f].piers.flatMap((p) => [p.a + 1 / 3, p.b - 1 / 3]);
    const at = (v, j = 0) =>
      i < 2 ? [v, (i ? 0.5 + 35 : 0.5) + j] : [(i === 2 ? 0.5 : 55.5) + j, v];
    for (const u of M.bars[f]) {
      if (!crosses.some((z) => near(z, u))) {
        const [x, y] = at(u);
        const corner = u === 0.5 || u === (i < 2 ? 55.5 : 35.5);
        point("MASONRY", x, y, corner ? 0.075 : 0.071);
        const jamb = M.openings.some(
          (o) => o.face === "EAST" && (near(x, o.a - 1 / 3) || near(x, o.b + 1 / 3)),
        );
        if (near(y, 0.5) && (corner || jamb)) point("MASONRY", x, y, 0.167);
      } else
        for (const j of [-1, 1])
          for (const k of [-1, 1])
            point("MASONRY", ...at(u + (j * 1.75) / 12, (k * 1.125) / 12), 0.044);
    }
  }
  for (const i of [-1, 1])
    for (const j of [-1, 1]) point("JAMB-E1", 1 / 3 + (i * 1.75) / 12, (j * 1.125) / 12, 0.75 / 24);
  for (const [j, y] of a.axes.slice(1).entries()) {
    for (const bay of M.collectors.sides[j].bays)
      rect("FRAMING", bay.left, y - 0.118, bay.right, y + 0.118);
  }
  for (const t of M.trusses) point("FRAMING", t.x, 0.5, 0.073);
  for (let y of a.axes)
    for (let t of M.trusses) {
      assert.ok(
        block("FRAMING").entities.some(
          (e) => e.kind === "circle" && near(e.center[0], t.x) && near(e.center[1], y),
        ),
        "Seat " + t.id + " at " + y,
      );
    }
  const h = a.wall.seat / 12;
  const twoPlies = (id, x, z) => {
    for (const dx of [-1 / 8, 0]) rect(id, x + dx, z, x + dx + 1 / 8, z + 3.5 / 12);
  };
  assert.equal(M.trusses.length, 29);
  for (const [i, t] of M.trusses.entries()) {
    twoPlies("BAND", t.x, h);
    if (i >= 11 && i <= 17) twoPlies("ENTRY", t.x - 21, h);
  }
  for (const x of [-0.75, 1.25]) twoPlies("HEAD", x, 5 / 3);
  twoPlies("PAIR-END", 0, 0);
  for (const x of [-0.125, 0]) rect("PAIR-PLAN", x, -0.5, x + 0.125, 0.767);
  for (const [id, base, marks] of [
    ["PAIR-TYP", M.frames[6], M.bracing.lines],
    ["PAIR-HIP", M.frames[0], M.bracing.endLines],
  ]) {
    for (const m of marks)
      assert.ok(
        block(id).entities.some(
          (e) =>
            e.kind === "circle" &&
            near(e.center[0], m.y) &&
            near(e.center[1], m.z) &&
            near(e.radius, 0.115),
        ),
        m.mark,
      );
    for (const [j, [family, a, b, area]] of base.members.entries()) {
      if (family !== "DG" && family !== "VT") continue;
      const [x, z] = base.nodes[a],
        [u, y] = base.nodes[b];
      const depth =
        ([12, 15, 18].includes(j + 1) || (id === "PAIR-HIP" && j === 20) ? 5.5 : 3.5) / 12;
      assert.ok(near(depth * 12 * 1.5, area), "web area");
      for (const name of id === "PAIR-TYP" ? [id, "TRUSS"] : [id])
        assert.ok(
          block(name).entities.some((e) => {
            if (e.kind !== "polyline" || !e.closed || e.points.length !== 4) return false;
            const [p, q, r, s] = e.points;
            return (
              near((p[0] + s[0]) / 2, x) &&
              near((p[1] + s[1]) / 2, z) &&
              near((q[0] + r[0]) / 2, u) &&
              near((q[1] + r[1]) / 2, y) &&
              near(Math.hypot(p[0] - s[0], p[1] - s[1]), depth)
            );
          }),
          name + " web " + (j + 1),
        );
    }
  }
  for (const o of M.openings) {
    const wall = M.lateral.walls[o.face];
    assert.ok(
      wall.runs.some(([, z]) => near(z, o.a)) && wall.runs.some(([a]) => near(a, o.b)),
      o.mark,
    );
    const p = M.bars[o.face];
    const onLine = (x) => p.some((t) => near(t, x));
    assert.ok(onLine(o.a - 1 / 3) && onLine(o.b + 1 / 3) && o.head <= 96, o.mark);
  }
  for (const [b, x, z] of [
    ["WALL", 0.5, h],
    ["HEEL", 0, 0],
  ]) {
    const t = M.frames.find((t) => t.id === "T05");
    assert.equal(t.x, 8);
    const n = t.nodes.length / 2;
    for (const [i, j] of [
      [2 * n - 2, n - 1],
      [n - 1, 2 * n - 1],
      [n - 2, 2 * n - 2],
    ]) {
      const [u, v] = t.nodes[i],
        [a, y] = t.nodes[j];
      assert.ok(
        block(b).entities.some((e) => {
          if (e.kind !== "polyline" || !e.closed || e.points.length !== 4) return false;
          const [p, q, r, s] = e.points;
          return (
            near((p[0] + s[0]) / 2, x + 35.5 - u) &&
            near((p[1] + s[1]) / 2, z + v - h) &&
            near((q[0] + r[0]) / 2, x + 35.5 - a) &&
            near((q[1] + r[1]) / 2, z + y - h) &&
            near(Math.hypot(p[0] - s[0], p[1] - s[1]), 3.5 / 12)
          );
        }),
        b + " T05 heel geometry",
      );
    }
  }
  rect("WALL", 1 / 6, 8, 5 / 6, a.wall.seat / 12);
  rect("WALL", -2, -4.5, 3, -3);
  rect("ENTRY", -0.2, 8, 14.2, a.wall.seat / 12);
  rect("BAND", 1 / 6, 8, 56 - 1 / 6, a.wall.seat / 12);
  rect("STEM", -1.5, -4.5, 1.5, -3);
  rect("STEM", -0.5, -3, 0.5, 0);
  rect("STEM-PLAN", -1.25, -0.5, 1.25, 0.5);
  rect("END-WALL", 0.5 + 1 / 3, 8, 35.5 - 1 / 3, h - 2 / 12);
  rect("END-WALL", 0, h, 35.5 + 1 / 3, h + 3.5 / 12);
  for (const x of [0.5, 35.5]) rect("END-WALL", x - 1 / 3, 8, x + 1 / 3, h);
  const endBlock = block("END-WALL").entities;
  const holes = endBlock.filter((e) => e.kind === "circle" && near(e.radius, 0.044));
  assert.equal(holes.length, 40);
  assert.ok(holes.every((e) => e.center[1] < h - 2 / 12));
  assert.ok(
    !endBlock.some(
      (e) =>
        e.kind === "circle" && e.center[0] > 0.83334 && e.center[0] < 35.16666 && e.center[1] >= h,
    ),
  );
  for (let j = 0; j < 20; j++) {
    const x = 5 / 6 + ((j + 0.5) * (36 - 10 / 6)) / 20;
    assert.ok(holes.filter((e) => near(e.center[0], x)).length === 2);
  }
  twoPlies("WALL-LEDGER", 0, 0);
  rect("WALL-LEDGER", -1 / 3, -20 / 12, 1 / 3, -2 / 12);
  const edge = 5 / 6;
  rect("DIAPHRAGM", edge, edge, 56 - edge, 36 - edge);
  const emb = block("DIAPHRAGM").entities.filter(
    (e) => e.kind === "circle" && near(e.radius, 0.107),
  );
  assert.equal(emb.length, 96);
  for (const [k, width, n] of [
    [0, 56, 28],
    [1, 36, 20],
  ]) {
    for (const fixed of [edge, 92 - width - edge]) {
      const pts = emb
        .filter((e) => near(e.center[1 - k], fixed))
        .map((e) => e.center[k])
        .sort((a, b) => a - b);
      assert.equal(pts.length, n);
      pts.forEach((v, j) =>
        assert.ok(
          near(
            v,
            k === 0
              ? (M.trusses[j].x + M.trusses[j + 1].x) / 2
              : edge + ((j + 0.5) * (width - 2 * edge)) / n,
          ) &&
            (!j || v - pts[j - 1] <= 2),
        ),
      );
    }
  }
  for (const y of M.collectors.rows) {
    const half = (near(y % 4, 0) ? 2.5 : 1.5) / 24;
    rect("DIAPHRAGM", edge, y - half, 56 - edge, y + half);
  }
  twoPlies("CORNER-TIE", 0, 0);
  twoPlies("CORNER-TIE", 1.5, 0);
  for (const x of [0.375, 1.125, 1.875]) rect("CORNER-TIE", x - 0.017, -0.792, x + 0.017, 0);
  for (const x of [0, 2, 4, 6])
    for (const a of [x + 0.375, x + 1.625]) {
      rect("EAST-SCREEN", a - 1 / 12, 0.265, a + 1 / 12, M.collectors.sides[0].rise - 0.638);
    }
  for (const [key, center] of [
    ["STEM", 0],
    ["WALL", 0.5],
    ["BASE-F1E", 0],
    ["BASE-F1W", 0],
    ["BASE-F2", 0],
  ]) {
    for (const x of [-1, 1])
      for (const z of [-4.5 + 6.51 / 12, -3.01 / 12]) {
        assert.ok(
          block(key).entities.some(
            (e) =>
              e.kind === "circle" &&
              near(e.center[0], center + (x * 2.99) / 12) &&
              near(e.center[1], z) &&
              near(e.radius, 1.27 / 24),
          ),
        );
      }
  }
  for (const x of [0, 2, 4, 6, 8]) twoPlies("EAST-SCREEN", x, 0);
  rect("WEST-FEED", -1 / 3, -5 / 3, 1 / 3, 0);
  rect("PAD-TIE", -1.75, -3.5, 1.75, -4.5 + 14 / 12);
  for (const [key, x, name] of [
    ["BASE-F1E", 0, "F1E"],
    ["BASE-F1W", 0, "F1W"],
    ["BASE-F2", 0, "F2"],
    ["BASE-F2P", 0, "F2P"],
    ["STEM", 0, "F2"],
    ["WALL", 0.5, "F1W"],
    ["STOOP", -0.5, "F1W"],
    ["TRUSS", 0.5, "F1E"],
    ["TRUSS", 35.5, "F1W"],
    ["TRUSS", -11.2, "F2P"],
  ]) {
    const [w, h] = a.footings[name],
      top = -4.5 + h / 12,
      half = M.trial.cross[name].stem / 24;
    rect(key, x - w / 24, -4.5, x + w / 24, top);
    rect(key, x - half, top, x + half, name === "F2P" ? -0.344 : 0);
    const halfNet = w / 24 - 3.3125 / 12;
    for (const [z, sign] of [
      [-4.5 + 3.3125 / 12, 1],
      [top - 2.3125 / 12, -1],
    ]) {
      const level = z + (name === "F2" ? 0 : (sign * 0.625) / 12);
      const dots = block(key)
        .entities.filter(
          (e) =>
            e.kind === "circle" &&
            near(e.radius, 5 / 192) &&
            near(e.center[1], level) &&
            Math.abs(e.center[0] - x) < halfNet + 0.00001,
        )
        .map((e) => e.center[0])
        .sort((a, b) => a - b);
      assert.ok(
        near(dots[0], x - halfNet) && near(dots.at(-1), x + halfNet),
        key + " mat cover at " + z,
      );
      assert.ok(
        dots.slice(1).every((d, k) => 12 * (d - dots[k]) <= M.trial.cross[name].pitch + 0.0001),
        key + " mat spacing",
      );
    }
  }
  const shoe = 2.75 / 12,
    post = 1.25 / 12;
  for (const [blockId, x] of [
    ["CORNER-TIE", 0],
    ["CORNER-TIE", 1.5],
    ["PAIR-END", 0],
  ])
    rect(blockId, x - shoe, -0.103, x + shoe, -0.071);
  for (const x of [0.375, 1.125, 1.875]) rect("CORNER-TIE", x - post, 0, x + post, 0.047);
  assert.ok(a.ceiling.postInset - 12 * (shoe + post) >= 0.5 - 1e-6);
  const rake = (5.5 / 12) * Math.hypot(1, a.roof.pitch);
  for (const x of [-0.125, 0]) rect("GABLE-GUIDE", x, -rake, x + 0.125, 0);
  rect("GABLE-GUIDE", -0.92, -rake + 0.02, -0.125, -0.02);
  rect("GABLE-GUIDE", 0.125, -rake + 0.02, 1.822, -0.02);
  rect("STOOP", 2.6, -4.5, 4.6, -3.5);
  console.log(
    "Verified structural zooms, footing and lintel outlines, 19 jamb pairs, 87 seats, 58 plies, 44 restraint markers, frame bases, F1 steel and 96 ledger groups.",
  );
}
