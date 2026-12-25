// Embedding cache in IndexedDB plus a small client for the embedding worker.
import type { ClusterResult } from './cluster';

const DB_NAME = 'harvester_vectors';
const STORE = 'embeddings';
// Bump when the model or the text that gets embedded changes.
const VECTOR_VERSION = 'minilm-l6-v1';

const openDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export const loadVectors = async (ids: string[]): Promise<Map<string, Float32Array>> => {
  const db = await openDb();
  const out = new Map<string, Float32Array>();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    for (const id of ids) {
      const req = store.get(`${VECTOR_VERSION}:${id}`);
      req.onsuccess = () => { if (req.result) out.set(id, new Float32Array(req.result)); };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return out;
};

export const saveVectors = async (vectors: Map<string, Float32Array>) => {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    vectors.forEach((v, id) => store.put(v.buffer.slice(0), `${VECTOR_VERSION}:${id}`));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export class Embedder {
  private worker: Worker;
  private nextId = 1;
  private waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  onModelProgress: (pct: number) => void = () => {};

  constructor() {
    this.worker = new Worker(new URL('./embedWorker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === 'model-progress') { this.onModelProgress(msg.progress); return; }
      const entry = this.waiting.get(msg.requestId);
      if (!entry) return;
      this.waiting.delete(msg.requestId);
      if (msg.type === 'result') entry.resolve(msg.cluster ?? msg.vectors);
      else entry.reject(new Error(msg.message));
    };
  }

  embed(texts: string[]): Promise<number[][]> {
    const requestId = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(requestId, { resolve, reject });
      this.worker.postMessage({ type: 'embed', requestId, texts });
    });
  }

  cluster(vectors: Float32Array[], texts: string[]): Promise<ClusterResult> {
    const requestId = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(requestId, { resolve, reject });
      this.worker.postMessage({ type: 'cluster', requestId, vectors, texts });
    });
  }

  terminate() { this.worker.terminate(); }
}
