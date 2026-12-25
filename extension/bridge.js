// Runs on the Harvester app's pages (localhost or Firebase Hosting).
// Only talks to pages that declare <meta name="harvester-app">, and only
// through window.postMessage on the same window.
(() => {
  if (!document.querySelector('meta[name="harvester-app"]')) return;

  const reply = (type, payload) =>
    window.postMessage(Object.assign({ source: 'harvester-ext', type }, payload), window.location.origin);
  const ask = (msg) => new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => { void chrome.runtime.lastError; resolve(res || {}); });
  });

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== 'harvester-app') return;
    switch (data.type) {
      case 'ping': reply('ready', { status: await ask({ type: 'getStatus' }) }); break;
      case 'pull': reply('pending', { tweets: (await ask({ type: 'getPending' })).tweets || [] }); break;
      case 'ack': await ask({ type: 'ack', ids: data.ids || [] }); reply('acked', { ids: data.ids || [] }); break;
      case 'seedKnown': reply('seeded', await ask({ type: 'seedKnown', ids: data.ids || [] })); break;
      case 'syncNow': await ask({ type: 'syncNow' }); reply('syncStarted', {}); break;
      default: break;
    }
  });

  // Let the open app know when a sync adds new bookmarks.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.pending) reply('updated', {});
  });

  reply('present', {});
})();
