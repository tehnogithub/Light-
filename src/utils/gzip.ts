export const DEFAULT_MAX_DECOMPRESSED_BYTES = 128 * 1024;

export async function compressGzip(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    const writePromise = writer
      .write(new Uint8Array(bytes))
      .then(() => writer.close());
    const [buf] = await Promise.all([new Response(cs.readable).arrayBuffer(), writePromise]);
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function decompressGzip(
  bytes: Uint8Array,
  maxBytes = DEFAULT_MAX_DECOMPRESSED_BYTES,
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  let writeFailed = false;
  const writePromise = writer
    .write(new Uint8Array(bytes))
    .then(() => writer.close())
    .catch(() => {
      writeFailed = true;
    });

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await Promise.allSettled([reader.cancel(), writer.abort()]);
        await writePromise;
        return null;
      }
      chunks.push(value);
    }

    await writePromise;
    if (writeFailed) return null;

    const out = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } catch {
    await Promise.allSettled([reader.cancel(), writer.abort()]);
    await writePromise;
    return null;
  }
}
