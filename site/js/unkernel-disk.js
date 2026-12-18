// The lab disk as the unkernel engine reads it: a read-only image stored in pieces, of which
// only the ones that hold data exist. Pieces are fetched when the machine first reads them.
//   info: { size, chunk, present: [piece numbers], identity }    load(i): resolves to the piece's bytes
const KEEP = 48 * 1024 * 1024; // unpacked pieces kept in memory per machine; the rest is fetched again

export function chunkedBase(info, load) {
  const { size, chunk } = info;
  const present = new Set(info.present);
  const cache = new Map();   // piece -> Uint8Array, oldest first
  const loading = new Map(); // piece -> Promise
  const zeros = new Uint8Array(chunk);

  const cached = (i) => {
    if (!present.has(i)) return zeros;
    const data = cache.get(i);
    if (data) { cache.delete(i); cache.set(i, data); } // now the newest
    return data;
  };
  function fetchPiece(i) {
    if (!loading.has(i)) loading.set(i, load(i).then((data) => {
      loading.delete(i);
      cache.set(i, data);
      while (cache.size * chunk > KEEP) cache.delete(cache.keys().next().value);
      return data;
    }, (error) => { loading.delete(i); throw error; }));
    return loading.get(i);
  }
  function copy(out, off, pieces, first) {
    for (let n = 0; n < pieces.length; n++) {
      const start = (first + n) * chunk;
      const from = Math.max(off, start), to = Math.min(off + out.length, start + chunk);
      out.set(pieces[n].subarray(from - start, to - start), from - off);
    }
    return out;
  }
  return {
    size,
    identity: info.identity,
    read(off, len) {
      const first = Math.floor(off / chunk), last = Math.floor((off + len - 1) / chunk);
      const pieces = [];
      for (let i = first; i <= last; i++) pieces.push(cached(i));
      const out = new Uint8Array(len);
      if (pieces.every(Boolean)) return copy(out, off, pieces, first);
      return Promise.all(pieces.map((p, n) => p ?? fetchPiece(first + n))).then((all) => copy(out, off, all, first));
    },
  };
}
