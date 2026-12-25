// Content script on x.com/i/bookmarks.
// - Always: quietly records any new bookmarks the page loads while you browse.
// - When the extension opened this tab for a sync: scrolls the list until it
//   reaches bookmarks it has already seen (or the end), then reports back.
(() => {
  const { extractTweets, hasVideo } = window.HarvesterParse;

  const STOP_AFTER_KNOWN = 3;        // known bookmarks in a row before we stop
  const IDLE_LIMIT_MS = 15000;       // no new page for this long = end of list
  const MAX_RUN_MS = 20 * 60 * 1000; // hard stop for very large first imports
  const SCROLL_EVERY_MS = 1500;

  let known = null;          // Set of ids already harvested (from background)
  let settings = { skipVideos: true };
  const backlog = [];        // pages that arrived before state loaded
  const collected = new Map();
  let skippedVideos = 0;
  let knownStreak = 0;
  let reachedKnown = false;
  let lastPageAt = Date.now();
  let active = false;

  const send = (msg) => new Promise((resolve) => {
    try { chrome.runtime.sendMessage(msg, (res) => { void chrome.runtime.lastError; resolve(res); }); }
    catch (_) { resolve(null); }
  });

  function handlePage(json) {
    if (!known) { backlog.push(json); return; }
    lastPageAt = Date.now();
    for (const tweet of extractTweets(json)) {
      if (known.has(tweet.id) || collected.has(tweet.id)) {
        if (known.has(tweet.id)) {
          knownStreak += 1;
          if (knownStreak >= STOP_AFTER_KNOWN) reachedKnown = true;
        }
        continue;
      }
      knownStreak = 0;
      if (settings.skipVideos && hasVideo(tweet)) {
        skippedVideos += 1;
        known.add(tweet.id);
        continue;
      }
      collected.set(tweet.id, tweet);
    }
    if (!active) flush(false);
  }

  let flushing = Promise.resolve();
  function flush(done) {
    const tweets = Array.from(collected.values());
    const skipped = skippedVideos;
    collected.clear();
    skippedVideos = 0;
    flushing = flushing.then(() => send({ type: 'harvested', tweets, skippedVideos: skipped, done }));
    return flushing;
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (data && data.source === 'harvester-hook' && data.type === 'bookmarks-page') handlePage(data.payload);
  });

  async function crawl() {
    active = true;
    const startedAt = Date.now();
    lastPageAt = Date.now();
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        const now = Date.now();
        if (reachedKnown || now - lastPageAt > IDLE_LIMIT_MS || now - startedAt > MAX_RUN_MS) {
          clearInterval(timer);
          resolve();
          return;
        }
        window.scrollBy(0, window.innerHeight * 2);
      }, SCROLL_EVERY_MS);
    });
    active = false;
    await flush(true);
  }

  (async () => {
    const state = await send({ type: 'crawlerHello' });
    known = new Set((state && state.knownIds) || []);
    settings = Object.assign(settings, (state && state.settings) || {});
    backlog.splice(0).forEach(handlePage);
    if (state && state.shouldCrawl) {
      if (document.readyState === 'loading') {
        await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
      }
      crawl();
    }
  })();
})();
