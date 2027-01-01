// Membuat SQLite milik Durable Object terlihat seperti node:sqlite
export function openDb(ctx) {
  const sql = ctx.storage.sql;
  const args = (a) => a.map((v) => (v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v));
  return {
    exec: (q) => void sql.exec(q),
    prepare: (q) => ({
      get: (...a) => sql.exec(q, ...args(a)).toArray()[0],
      all: (...a) => sql.exec(q, ...args(a)).toArray(),
      run: (...a) => void sql.exec(q, ...args(a)).toArray(),
    }),
  };
}
