const $ = (id) => document.getElementById(id);
const ask = (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, (res) => resolve(res || {})));

async function refresh() {
  const s = await ask({ type: 'getStatus' });
  $('pending').textContent = s.pendingCount || 0;
  $('known').textContent = s.knownCount || 0;
  const stats = s.stats || {};
  if (stats.running) {
    $('last').textContent = 'Syncing now…';
  } else if (stats.lastSync) {
    $('last').textContent = `Last sync ${new Date(stats.lastSync).toLocaleString()}: ` +
      `${stats.lastAdded || 0} new, ${stats.lastSkipped || 0} video tweets skipped`;
  }
  $('sync').disabled = !!stats.running;
  $('download').disabled = !s.pendingCount;
  for (const key of ['autoSync', 'skipVideos', 'keepTabOpen']) $(key).checked = !!(s.settings || {})[key];
}

$('sync').addEventListener('click', async () => { await ask({ type: 'syncNow' }); refresh(); });
$('download').addEventListener('click', async () => {
  const { tweets } = await ask({ type: 'getPending' });
  const blob = new Blob([JSON.stringify(tweets || [], null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `harvester_bookmarks_${Date.now()}.json`;
  a.click();
});
for (const key of ['autoSync', 'skipVideos', 'keepTabOpen']) {
  $(key).addEventListener('change', (e) => ask({ type: 'updateSettings', settings: { [key]: e.target.checked } }));
}
$('reset').addEventListener('click', async () => {
  await ask({ type: 'resetMemory' });
  refresh();
});

chrome.storage.onChanged.addListener(refresh);
refresh();
