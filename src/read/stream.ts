/**
 * Keep a stream's bytes before the source can refill its view. The reader checks the length
 * against its limit first. Grow within that limit, so even a byte at a time takes linear work
 * and one buffer, whose first `used` bytes are the ones already kept.
 */
export function appendBytes(
  buffer: Uint8Array,
  used: number,
  chunk: Uint8Array,
  limit: number,
): Uint8Array {
  const end = used + chunk.length;

  if (end > buffer.length) {
    const grown = new Uint8Array(Math.min(limit, Math.max(end, buffer.length * 2)));
    grown.set(buffer.subarray(0, used));
    buffer = grown;
  }

  buffer.set(chunk, used);

  return buffer;
}
