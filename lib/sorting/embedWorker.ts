/// <reference lib="webworker" />
// Turns tweet text into vectors with a small sentence-embedding model that runs
// entirely in the browser (WebAssembly). The model (~23 MB) is downloaded once
// from the Hugging Face CDN and cached by the browser. No API keys.
import { pipeline, env, FeatureExtractionPipeline } from '@huggingface/transformers';
import { autoCluster } from './cluster';

export const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

env.allowLocalModels = false;

let extractor: Promise<FeatureExtractionPipeline> | null = null;
const getExtractor = () => {
  if (!extractor) {
    extractor = pipeline('feature-extraction', MODEL_ID, {
      dtype: 'q8',
      progress_callback: (p: any) => {
        if (p.status === 'progress' && typeof p.progress === 'number') {
          self.postMessage({ type: 'model-progress', progress: p.progress });
        }
      },
    }) as Promise<FeatureExtractionPipeline>;
  }
  return extractor;
};

type WorkerRequest =
  | { type: 'embed'; requestId: number; texts: string[] }
  | { type: 'cluster'; requestId: number; vectors: Float32Array[]; texts: string[] };

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const { requestId } = req;
  if (req.type === 'cluster') {
    try {
      const result = autoCluster(req.vectors, req.texts);
      self.postMessage({ type: 'result', requestId, cluster: result });
    } catch (error: any) {
      self.postMessage({ type: 'error', requestId, message: String(error?.message || error) });
    }
    return;
  }
  const { texts } = req;
  try {
    const model = await getExtractor();
    const output = await model(texts, { pooling: 'mean', normalize: true });
    const dims = output.dims[output.dims.length - 1];
    const data = output.data as Float32Array;
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i++) vectors.push(Array.from(data.subarray(i * dims, (i + 1) * dims)));
    self.postMessage({ type: 'result', requestId, vectors });
  } catch (error: any) {
    self.postMessage({ type: 'error', requestId, message: String(error?.message || error) });
  }
};
