// Groups tweet vectors into folders and names each folder from its most
// distinctive words (class-based TF-IDF, the idea behind BERTopic).
// Pure functions: no DOM, so they can run inside the worker.

export interface ClusterResult {
  centroids: Float32Array[];
  labels: number[]; // cluster index per input vector
  names: string[];
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

const normalize = (v: Float32Array) => {
  const n = Math.sqrt(dot(v, v)) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
};

// Seeded RNG so the same bookmarks give the same folders.
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

export const nearest = (v: Float32Array, centroids: Float32Array[]) => {
  let best = 0;
  let bestSim = -Infinity;
  for (let c = 0; c < centroids.length; c++) {
    const s = dot(v, centroids[c]);
    if (s > bestSim) { bestSim = s; best = c; }
  }
  return { index: best, similarity: bestSim };
};

/** Spherical k-means with k-means++ seeding (vectors are unit length). */
export const kmeans = (vectors: Float32Array[], k: number, iterations = 25, seed = 7) => {
  const rand = rng(seed);
  const dim = vectors[0].length;
  const centroids: Float32Array[] = [Float32Array.from(vectors[Math.floor(rand() * vectors.length)])];
  const dist = new Float64Array(vectors.length).fill(Infinity);
  while (centroids.length < k) {
    const last = centroids[centroids.length - 1];
    let total = 0;
    for (let i = 0; i < vectors.length; i++) {
      dist[i] = Math.min(dist[i], Math.max(0, 1 - dot(vectors[i], last)));
      total += dist[i] * dist[i];
    }
    let r = rand() * total;
    let pick = vectors.length - 1;
    for (let i = 0; i < vectors.length; i++) {
      r -= dist[i] * dist[i];
      if (r <= 0) { pick = i; break; }
    }
    centroids.push(Float32Array.from(vectors[pick]));
  }

  const labels = new Array<number>(vectors.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    let changed = 0;
    for (let i = 0; i < vectors.length; i++) {
      const { index } = nearest(vectors[i], centroids);
      if (labels[i] !== index) { labels[i] = index; changed++; }
    }
    const sums = Array.from({ length: k }, () => new Float32Array(dim));
    const counts = new Array<number>(k).fill(0);
    for (let i = 0; i < vectors.length; i++) {
      const s = sums[labels[i]];
      const v = vectors[i];
      for (let d = 0; d < dim; d++) s[d] += v[d];
      counts[labels[i]]++;
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) centroids[c] = normalize(sums[c]);
    }
    if (it > 0 && changed === 0) break;
  }
  return { centroids, labels };
};

/** Mean silhouette on a sample, using cosine distance. Higher is better. */
const silhouette = (vectors: Float32Array[], labels: number[], k: number, sampleSize = 500) => {
  const step = Math.max(1, Math.floor(vectors.length / sampleSize));
  const idx: number[] = [];
  for (let i = 0; i < vectors.length; i += step) idx.push(i);
  let total = 0;
  for (const i of idx) {
    const sum = new Float64Array(k);
    const cnt = new Float64Array(k);
    for (const j of idx) {
      if (i === j) continue;
      sum[labels[j]] += 1 - dot(vectors[i], vectors[j]);
      cnt[labels[j]]++;
    }
    const own = labels[i];
    const a = cnt[own] ? sum[own] / cnt[own] : 0;
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== own && cnt[c]) b = Math.min(b, sum[c] / cnt[c]);
    if (b === Infinity) continue;
    total += (b - a) / Math.max(a, b);
  }
  return total / idx.length;
};

const STOPWORDS = new Set(`a about above after again against all also am an and any are aren as at be because been
before being below between both but by can cannot could couldn did didn do does doesn doing don down during each
even every few for from further get gets getting got had has have having he her here hers herself him himself his how
i if in into is isn it its itself just know let like ll make made many may me more most much must my myself need new
no nor not now of off on once one only or other our ours ourselves out over own people really re same say says see she
should so some still such take than thank thanks that the their theirs them themselves then there these they thing
things think this those through time to too under until up us use used using very want was wasn way we well were what
when where which while who whom why will with without won would yes yet you your yours yourself yourselves ve
https http www com status amp rt via today day here's it's i'm don't that's you're can't they're what's let's`.split(/\s+/));

const tokenize = (text: string): string[] => {
  const withDomains = text
    .toLowerCase()
    .replace(/https?:\/\/(?:www\.)?([a-z0-9-]+)\.[^\s]*/g, ' $1 ')
    .replace(/[@#]/g, ' ');
  const words = withDomains.match(/[a-z][a-z0-9+.'-]*[a-z0-9+]/g) || [];
  const clean = words.filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  const terms = [...clean];
  for (let i = 0; i < clean.length - 1; i++) terms.push(`${clean[i]} ${clean[i + 1]}`);
  return terms;
};

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Names each cluster after its most distinctive 2-3 terms. */
export const nameClusters = (texts: string[], labels: number[], k: number): string[] => {
  const perCluster = Array.from({ length: k }, () => new Map<string, number>());
  const docFreq = new Map<string, number>(); // tweets containing the term
  for (let i = 0; i < texts.length; i++) {
    const terms = new Set(tokenize(texts[i]));
    const bag = perCluster[labels[i]];
    terms.forEach((t) => {
      bag.set(t, (bag.get(t) || 0) + 1);
      docFreq.set(t, (docFreq.get(t) || 0) + 1);
    });
  }
  const clusterSizes = new Array<number>(k).fill(0);
  labels.forEach((l) => clusterSizes[l]++);
  const n = texts.length;

  return perCluster.map((bag, c) => {
    const size = clusterSizes[c] || 1;
    const scored: [string, number][] = [];
    bag.forEach((count, term) => {
      if (count < Math.max(2, size * 0.06)) return;
      const share = count / size;
      const idf = Math.log(1 + n / (docFreq.get(term) || 1));
      const bigramBoost = term.includes(' ') ? 1.3 : 1;
      scored.push([term, share * idf * bigramBoost]);
    });
    scored.sort((a, b) => b[1] - a[1]);
    const picked: string[] = [];
    for (const [term] of scored) {
      if (picked.some((p) => p.includes(term) || term.includes(p))) continue;
      picked.push(term);
      if (picked.length === 3) break;
    }
    return picked.length ? picked.map(titleCase).join(' · ') : `Folder ${c + 1}`;
  });
};

/**
 * Picks a folder count by silhouette score, folds tiny groups into their
 * nearest neighbour, and names the result.
 */
export const autoCluster = (vectors: Float32Array[], texts: string[]): ClusterResult => {
  const n = vectors.length;
  if (n < 4) {
    const centroid = normalize(vectors.reduce((acc, v) => { v.forEach((x, i) => (acc[i] += x)); return acc; },
      new Float32Array(vectors[0]?.length || 384)));
    return { centroids: [centroid], labels: vectors.map(() => 0), names: nameClusters(texts, vectors.map(() => 0), 1) };
  }
  const maxK = Math.min(30, Math.max(2, Math.floor(Math.sqrt(n / 2))));
  const minK = Math.min(maxK, Math.max(2, Math.floor(maxK / 3)));
  let best = { score: -Infinity, k: minK, centroids: [] as Float32Array[], labels: [] as number[] };
  const step = Math.max(1, Math.floor((maxK - minK) / 6));
  for (let k = minK; k <= maxK; k += step) {
    for (const seed of [7, 31]) {
      const { centroids, labels } = kmeans(vectors, k, 25, seed);
      // Small preference for more folders: short tweets give low silhouettes overall.
      const score = silhouette(vectors, labels, k) + 0.002 * k;
      if (score > best.score) best = { score, k, centroids, labels };
    }
  }

  // Fold clusters with fewer than 3 tweets into the nearest larger one.
  let { centroids, labels } = best;
  const minSize = 3;
  const sizes = new Array<number>(centroids.length).fill(0);
  labels.forEach((l) => sizes[l]++);
  const keep = centroids.map((_, c) => sizes[c] >= minSize);
  if (keep.some((k) => !k) && keep.some((k) => k)) {
    const kept = centroids.map((c, i) => (keep[i] ? c : null));
    const keptIdx = kept.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    const remap = new Map(keptIdx.map((old, i) => [old, i]));
    const newCentroids = keptIdx.map((i) => centroids[i]);
    labels = labels.map((l, i) => (keep[l] ? remap.get(l)! : nearest(vectors[i], newCentroids).index));
    centroids = newCentroids;
  }

  return { centroids, labels, names: nameClusters(texts, labels, centroids.length) };
};
