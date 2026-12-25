// Runs in the page's own JS world on x.com/i/bookmarks.
// It does not make any requests itself: it only reads the Bookmarks responses
// that the X web app already fetches with your logged-in session, and hands
// them to the extension's content script.
(() => {
  if (window.__harvesterHookInstalled) return;
  window.__harvesterHookInstalled = true;

  const isBookmarksUrl = (url) => /\/graphql\/[^/]+\/Bookmarks/.test(String(url || ''));
  const forward = (payload) => {
    try {
      window.postMessage({ source: 'harvester-hook', type: 'bookmarks-page', payload }, window.location.origin);
    } catch (_) { /* ignore */ }
  };

  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0] && args[0].url;
      if (isBookmarksUrl(url)) {
        response.clone().json().then(forward).catch(() => {});
      }
    } catch (_) { /* ignore */ }
    return response;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    if (isBookmarksUrl(url)) {
      this.addEventListener('load', () => {
        try {
          const body = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
          forward(body);
        } catch (_) { /* ignore */ }
      });
    }
    return originalOpen.call(this, method, url, ...rest);
  };
})();
