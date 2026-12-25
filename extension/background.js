// Harvester Sync background worker: storage, schedule and the hand-off to the app.
const DAY_MINUTES = 24 * 60;
const ALARM = 'harvester-daily-sync';
const BOOKMARKS_URL = 'https://x.com/i/bookmarks';
const DEFAULT_SETTINGS = { autoSync: true, skipVideos: true, keepTabOpen: false };

const crawlTabs = new Set();

async function getState() {
  const s = await chrome.storage.local.get(['knownIds', 'pending', 'stats', 'settings']);
  return {
    knownIds: s.knownIds || [],
    pending: s.pending || [],
    stats: s.stats || { lastSync: null, lastAdded: 0, lastSkipped: 0, totalHarvested: 0, running: false },
    settings: Object.assign({}, DEFAULT_SETTINGS, s.settings || {}),
  };
}

async function setBadge() {
  const { pending } = await getState();
  await chrome.action.setBadgeBackgroundColor({ color: '#ff4d00' });
  await chrome.action.setBadgeText({ text: pending.length ? String(Math.min(pending.length, 999)) : '' });
}

async function scheduleAlarm() {
  const { settings } = await getState();
  await chrome.alarms.clear(ALARM);
  if (settings.autoSync) chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: DAY_MINUTES });
}

async function startSync() {
  const { stats } = await getState();
  stats.running = true;
  await chrome.storage.local.set({ stats });
  const tab = await chrome.tabs.create({ url: BOOKMARKS_URL, active: false });
  crawlTabs.add(tab.id);
  await chrome.storage.session.set({ crawlTabs: Array.from(crawlTabs) });
}

async function isCrawlTab(tabId) {
  if (crawlTabs.has(tabId)) return true;
  const s = await chrome.storage.session.get('crawlTabs');
  (s.crawlTabs || []).forEach((id) => crawlTabs.add(id));
  return crawlTabs.has(tabId);
}

async function addHarvest(tweets, skippedVideos) {
  const state = await getState();
  const known = new Set(state.knownIds);
  const pendingIds = new Set(state.pending.map((t) => t.id));
  let added = 0;
  const fresh = [];
  for (const t of tweets) {
    if (!known.has(t.id) && !pendingIds.has(t.id)) { fresh.push(t); added += 1; }
    known.add(t.id);
  }
  state.stats.lastAdded = (state.stats.running ? state.stats.lastAdded || 0 : 0) + added;
  state.stats.lastSkipped = (state.stats.running ? state.stats.lastSkipped || 0 : 0) + (skippedVideos || 0);
  state.stats.totalHarvested = (state.stats.totalHarvested || 0) + added;
  await chrome.storage.local.set({
    knownIds: Array.from(known),
    pending: fresh.concat(state.pending), // newest first
    stats: state.stats,
  });
  await setBadge();
}

async function finishSync(tabId) {
  const state = await getState();
  state.stats.running = false;
  state.stats.lastSync = new Date().toISOString();
  await chrome.storage.local.set({ stats: state.stats });
  if (crawlTabs.has(tabId)) {
    crawlTabs.delete(tabId);
    await chrome.storage.session.set({ crawlTabs: Array.from(crawlTabs) });
    if (!state.settings.keepTabOpen) chrome.tabs.remove(tabId).catch(() => {});
  }
}

chrome.runtime.onInstalled.addListener(async () => { await scheduleAlarm(); await setBadge(); });
chrome.runtime.onStartup.addListener(async () => { await scheduleAlarm(); await setBadge(); });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === ALARM) startSync(); });
chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (await isCrawlTab(tabId)) await finishSync(tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const tabId = sender.tab && sender.tab.id;
    switch (msg && msg.type) {
      case 'crawlerHello': {
        const state = await getState();
        const shouldCrawl = tabId != null && (await isCrawlTab(tabId));
        return { knownIds: state.knownIds, settings: state.settings, shouldCrawl };
      }
      case 'harvested':
        await addHarvest(msg.tweets || [], msg.skippedVideos || 0);
        if (msg.done && tabId != null) await finishSync(tabId);
        return { ok: true };
      case 'syncNow':
        await startSync();
        return { ok: true };
      case 'getStatus': {
        const s = await getState();
        return { pendingCount: s.pending.length, knownCount: s.knownIds.length, stats: s.stats, settings: s.settings };
      }
      case 'getPending':
        return { tweets: (await getState()).pending };
      case 'ack': {
        const ids = new Set(msg.ids || []);
        const s = await getState();
        await chrome.storage.local.set({ pending: s.pending.filter((t) => !ids.has(t.id)) });
        await setBadge();
        return { ok: true };
      }
      case 'seedKnown': {
        // The app tells us which ids it already has, so the next sync can stop early.
        const s = await getState();
        const known = new Set(s.knownIds);
        (msg.ids || []).forEach((id) => known.add(String(id)));
        await chrome.storage.local.set({ knownIds: Array.from(known) });
        return { ok: true, knownCount: known.size };
      }
      case 'updateSettings': {
        const s = await getState();
        await chrome.storage.local.set({ settings: Object.assign(s.settings, msg.settings || {}) });
        await scheduleAlarm();
        return { ok: true };
      }
      case 'resetMemory':
        await chrome.storage.local.set({ knownIds: [], pending: [] });
        await setBadge();
        return { ok: true };
      default:
        return { ok: false, error: 'unknown message' };
    }
  })().then(sendResponse);
  return true;
});
