// 端末内の保存(IndexedDB)。使えない環境ではメモリに置いて動き続ける。
const NAME = 'otograph', VER = 1, STORES = ['songs', 'specs', 'audio', 'scores', 'replays', 'kv', 'backups'];
let dbp = null; const mem = Object.fromEntries(STORES.map((s) => [s, new Map()]));
export let persistent = true;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((ok) => {
    try {
      const r = indexedDB.open(NAME, VER), tm = setTimeout(() => { persistent = false; ok(null); }, 4000);
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
      r.onsuccess = () => { clearTimeout(tm); r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = r.onblocked = () => { clearTimeout(tm); persistent = false; ok(null); };
    } catch { persistent = false; ok(null); }
  });
  return dbp;
}
async function tx(store, mode, f) {
  const db = await open(); if (!db) return undefined;
  return new Promise((ok, ng) => { let q; try { const t = db.transaction(store, mode); q = f(t.objectStore(store)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => ng(t.error || new Error('保存できませんでした')); } catch (e) { ng(e); } });
}
// Safari のプライベートブラウズなど、Blob を入れられない所では、中身のバイト列に変えて入れ直す
const bytes = async (v) => ({ ...v, blob: undefined, bytes: await v.blob.arrayBuffer(), mime: v.blob.type }), unpack = (v) => (v?.bytes ? { ...v, blob: new Blob([v.bytes], { type: v.mime || '' }) } : v);
export const db = {
  async get(s, k) { try { const v = await tx(s, 'readonly', (o) => o.get(k)); return v === undefined ? mem[s].get(k) : unpack(v); } catch { return mem[s].get(k); } },
  async put(s, k, v) { mem[s].set(k, v); try { try { await tx(s, 'readwrite', (o) => o.put(v, k)); } catch (e) { if (!(v?.blob instanceof Blob)) throw e; const b = await bytes(v); await tx(s, 'readwrite', (o) => o.put(b, k)); } if (s !== 'audio') return true; mem[s].delete(k); return persistent; } catch (e) { persistent = false; throw e; } },
  async del(s, k) { mem[s].delete(k); try { await tx(s, 'readwrite', (o) => o.delete(k)); } catch { /* 無視 */ } },
  async all(s) { try { const v = await tx(s, 'readonly', (o) => o.getAll()); if (v) return v; } catch { /* 下へ */ } return [...mem[s].values()]; },
  async keys(s) { try { const v = await tx(s, 'readonly', (o) => o.getAllKeys()); if (v) return v; } catch { /* 下へ */ } return [...mem[s].keys()]; },
};
/** 容量不足で消されにくくする依頼。 */
export async function keep() { try { return (await navigator.storage?.persist?.()) || false; } catch { return false; } }
export async function usage() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch { return null; } }
