// Node normally wraps the socket pair of a child-process pipe as a Socket. In a Linux
// sandbox it can give an empty Readable or a discard-only Writable for that same pipe.
// Only in that case use the inherited descriptor directly. With fd set, Node ignores
// the path. Leave the descriptor open for the life of the process.
import { createReadStream, createWriteStream, fstatSync } from "node:fs";
import { Socket } from "node:net";
import type { Readable, Writable } from "node:stream";

function unrecognizedPipe(fd: 0 | 1, stream: Readable | Writable): boolean {
  if (process.platform !== "linux" || stream instanceof Socket) return false;

  try {
    return fstatSync(fd).isSocket();
  } catch {
    return false;
  }
}

export function standardInput(): Readable {
  return unrecognizedPipe(0, process.stdin)
    ? createReadStream("", { fd: 0, autoClose: false })
    : process.stdin;
}

export function standardOutput(): Writable {
  return unrecognizedPipe(1, process.stdout)
    ? createWriteStream("", { fd: 1, autoClose: false })
    : process.stdout;
}
