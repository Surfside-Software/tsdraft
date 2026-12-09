import assert from "node:assert/strict";
import { test } from "node:test";
import { cpuMs, timeLimit, within } from "./time-limit.ts";

test("within throws when a callback passes its CPU limit", () => {
  const limit = timeLimit(100);

  assert.throws(
    () =>
      within(100, () => {
        const started = cpuMs();

        while (cpuMs() - started < limit + 5) {}
      }),
    new RegExp(`took \\d+ ms of CPU time, past ${limit} ms`),
  );
});

test("within stops a never-ending loop at its backstop", () => {
  assert.throws(
    () =>
      within(1, () => {
        for (;;) {}
      }),
    /Script execution timed out after \d+ms/,
  );
});
