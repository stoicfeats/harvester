import { Tweet } from '../types';

// Talks to the Harvester Sync extension through window.postMessage.
// The extension's bridge script only answers pages that carry
// <meta name="harvester-app"> (see index.html).

type ExtMessage = { source: 'harvester-ext'; type: string; [key: string]: any };

const post = (type: string, payload: Record<string, unknown> = {}) =>
  window.postMessage({ source: 'harvester-app', type, ...payload }, window.location.origin);

const waitFor = (type: string, timeoutMs = 1500): Promise<ExtMessage | null> =>
  new Promise((resolve) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as ExtMessage;
      if (data && data.source === 'harvester-ext' && data.type === type) {
        cleanup();
        resolve(data);
      }
    };
    const timer = window.setTimeout(() => { cleanup(); resolve(null); }, timeoutMs);
    const cleanup = () => { window.clearTimeout(timer); window.removeEventListener('message', onMessage); };
    window.addEventListener('message', onMessage);
  });

export const isExtensionAvailable = async (): Promise<boolean> => {
  const reply = waitFor('ready');
  post('ping');
  return (await reply) !== null;
};

export const pullFromExtension = async (): Promise<Tweet[] | null> => {
  const reply = waitFor('pending', 5000);
  post('pull');
  const res = await reply;
  return res ? (res.tweets as Tweet[]) : null;
};

export const ackExtension = async (ids: string[]) => {
  const reply = waitFor('acked', 5000);
  post('ack', { ids });
  await reply;
};

export const seedExtension = async (ids: string[]) => {
  const reply = waitFor('seeded', 5000);
  post('seedKnown', { ids });
  await reply;
};

export const startExtensionSync = async (): Promise<boolean> => {
  const reply = waitFor('syncStarted', 3000);
  post('syncNow');
  return (await reply) !== null;
};

/** Calls back whenever the extension finishes harvesting while the app is open. */
export const onExtensionUpdate = (cb: () => void) => {
  const onMessage = (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as ExtMessage;
    if (data && data.source === 'harvester-ext' && data.type === 'updated') cb();
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
};
