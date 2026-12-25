import { useCallback, useEffect, useRef, useState } from 'react';
import { Tweet } from '../../types';
import { Embedder, loadVectors, saveVectors } from './embeddings';
import { nearest } from './cluster';

// Suggested folders, kept in this browser only.
// Shape: { folders: [{ id, name, centroid, renamed }], assignments: { tweetId: folderId } }

const STORAGE_KEY = 'harvester_folders_v1';
const BATCH = 32;

export interface Folder {
  id: string;
  name: string;
  centroid: number[];
  renamed?: boolean;
}

interface SortState {
  folders: Folder[];
  assignments: Record<string, string>;
}

export type SortStatus =
  | { phase: 'idle' }
  | { phase: 'model'; progress: number }
  | { phase: 'embedding'; done: number; total: number }
  | { phase: 'clustering' }
  | { phase: 'error'; message: string };

const loadState = (): SortState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return { folders: [], assignments: {} };
};

export const tweetText = (t: Tweet) =>
  [t.full_text, t.quoted_text].filter(Boolean).join('\n').slice(0, 1000);

export const useAutoSort = (tweets: Tweet[]) => {
  const [state, setState] = useState<SortState>(loadState);
  const [status, setStatus] = useState<SortStatus>({ phase: 'idle' });
  const embedder = useRef<Embedder | null>(null);
  const running = useRef(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => () => embedder.current?.terminate(), []);

  const getEmbedder = () => {
    if (!embedder.current) {
      embedder.current = new Embedder();
      embedder.current.onModelProgress = (progress) => setStatus({ phase: 'model', progress });
    }
    return embedder.current;
  };

  /** Loads cached vectors and embeds whatever is missing. */
  const ensureVectors = async (list: Tweet[]) => {
    const vectors = await loadVectors(list.map((t) => t.id));
    const missing = list.filter((t) => !vectors.has(t.id));
    for (let i = 0; i < missing.length; i += BATCH) {
      setStatus({ phase: 'embedding', done: i, total: missing.length });
      const chunk = missing.slice(i, i + BATCH);
      const out = await getEmbedder().embed(chunk.map(tweetText));
      const fresh = new Map<string, Float32Array>();
      chunk.forEach((t, j) => fresh.set(t.id, new Float32Array(out[j])));
      await saveVectors(fresh);
      fresh.forEach((v, id) => vectors.set(id, v));
    }
    return vectors;
  };

  /** Re-clusters everything and replaces the suggested folders. */
  const resort = useCallback(async () => {
    if (running.current || tweets.length === 0) return;
    running.current = true;
    try {
      const vectors = await ensureVectors(tweets);
      setStatus({ phase: 'clustering' });
      const list = tweets.filter((t) => vectors.has(t.id));
      const result = await getEmbedder().cluster(list.map((t) => vectors.get(t.id)!), list.map(tweetText));
      const stamp = Date.now().toString(36);
      // Keep names you gave to folders that still exist in roughly the same shape.
      const renamed = state.folders.filter((f) => f.renamed).map((f) => ({ ...f, v: Float32Array.from(f.centroid) }));
      const folders: Folder[] = result.centroids.map((c, i) => {
        const match = renamed.length ? nearest(c, renamed.map((r) => r.v)) : null;
        const keep = match && match.similarity > 0.85 ? renamed[match.index] : null;
        return {
          id: `f_${stamp}_${i}`,
          name: keep ? keep.name : result.names[i],
          centroid: Array.from(c),
          ...(keep ? { renamed: true } : {}),
        };
      });
      const assignments: Record<string, string> = {};
      list.forEach((t, i) => { assignments[t.id] = folders[result.labels[i]].id; });
      setState({ folders, assignments });
      setStatus({ phase: 'idle' });
    } catch (error: any) {
      setStatus({ phase: 'error', message: String(error?.message || error) });
    } finally {
      running.current = false;
    }
  }, [tweets, state.folders]);

  /** Files new tweets into the closest existing folder. */
  const fileNew = useCallback(async () => {
    if (running.current || state.folders.length === 0) return;
    const unsorted = tweets.filter((t) => !state.assignments[t.id]);
    if (unsorted.length === 0) return;
    running.current = true;
    try {
      const vectors = await ensureVectors(unsorted);
      const centroids = state.folders.map((f) => Float32Array.from(f.centroid));
      const added: Record<string, string> = {};
      unsorted.forEach((t) => {
        const v = vectors.get(t.id);
        if (v) added[t.id] = state.folders[nearest(v, centroids).index].id;
      });
      setState((s) => ({ ...s, assignments: { ...s.assignments, ...added } }));
      setStatus({ phase: 'idle' });
    } catch (error: any) {
      setStatus({ phase: 'error', message: String(error?.message || error) });
    } finally {
      running.current = false;
    }
  }, [tweets, state.folders, state.assignments]);

  // New bookmarks land in a folder automatically once folders exist.
  useEffect(() => {
    if (state.folders.length > 0) fileNew();
  }, [tweets, state.folders.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const renameFolder = (id: string, name: string) =>
    setState((s) => ({ ...s, folders: s.folders.map((f) => (f.id === id ? { ...f, name, renamed: true } : f)) }));

  const counts: Record<string, number> = {};
  tweets.forEach((t) => {
    const f = state.assignments[t.id];
    if (f) counts[f] = (counts[f] || 0) + 1;
  });

  return {
    folders: state.folders,
    assignments: state.assignments,
    counts,
    status,
    resort,
    renameFolder,
  };
};
