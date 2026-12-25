// Turns an X GraphQL Bookmarks response into Harvester tweet objects.
// The response layout changes from time to time, so instead of a fixed path
// this walks the JSON and picks up every tweet result in timeline order.
// Exposed as a global for crawler.js (and as a CommonJS export for tests).
(function (root) {
  const SKIP_KEYS = new Set(['quoted_status_result', 'retweeted_status_result']);

  function unwrap(result) {
    if (!result) return null;
    if (result.__typename === 'TweetWithVisibilityResults' && result.tweet) return result.tweet;
    return result;
  }

  function isTweetResult(obj) {
    return obj && typeof obj === 'object' && obj.legacy && typeof obj.legacy.id_str === 'string' &&
      (typeof obj.legacy.full_text === 'string' || obj.note_tweet);
  }

  function readUser(result) {
    const u = unwrap(result && result.core && result.core.user_results && result.core.user_results.result) || {};
    const legacy = u.legacy || {};
    const core = u.core || {};
    return {
      name: core.name || legacy.name || '',
      screen_name: core.screen_name || legacy.screen_name || '',
      profile_image_url_https: (u.avatar && u.avatar.image_url) || legacy.profile_image_url_https || '',
    };
  }

  function expandText(text, legacy) {
    let out = text || '';
    const urls = (legacy.entities && legacy.entities.urls) || [];
    for (const u of urls) {
      if (u.url && u.expanded_url) out = out.split(u.url).join(u.expanded_url);
    }
    const media = (legacy.extended_entities && legacy.extended_entities.media) ||
      (legacy.entities && legacy.entities.media) || [];
    for (const m of media) {
      if (m.url) out = out.split(m.url).join('');
    }
    return out.trim();
  }

  function decodeEntities(text) {
    return text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  }

  function toTweet(raw) {
    const result = unwrap(raw);
    const legacy = result.legacy;
    const noteText = result.note_tweet && result.note_tweet.note_tweet_results &&
      result.note_tweet.note_tweet_results.result && result.note_tweet.note_tweet_results.result.text;
    const mediaRaw = (legacy.extended_entities && legacy.extended_entities.media) || [];
    const media = mediaRaw.map((m) => ({
      type: m.type === 'video' || m.type === 'animated_gif' ? m.type : 'photo',
      media_url_https: m.media_url_https || '',
      url: m.expanded_url || m.url || '',
    }));
    const quoted = unwrap(result.quoted_status_result && result.quoted_status_result.result);
    const quotedText = quoted && quoted.legacy ? decodeEntities(expandText(quoted.legacy.full_text, quoted.legacy)) : '';

    return {
      id: legacy.id_str,
      created_at: legacy.created_at ? new Date(legacy.created_at).toISOString() : new Date().toISOString(),
      full_text: decodeEntities(expandText(noteText || legacy.full_text, legacy)),
      user: readUser(result),
      extended_entities: media.length ? { media } : undefined,
      favorite_count: legacy.favorite_count || 0,
      retweet_count: legacy.retweet_count || 0,
      quoted_text: quotedText || undefined,
      harvested_at: new Date().toISOString(),
    };
  }

  function extractTweets(json) {
    const found = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      const candidate = unwrap(node);
      if (isTweetResult(candidate)) {
        const id = candidate.legacy.id_str;
        if (!seen.has(id)) {
          seen.add(id);
          try { found.push(toTweet(candidate)); } catch (_) { /* skip malformed */ }
        }
        return;
      }
      for (const key of Object.keys(node)) {
        if (!SKIP_KEYS.has(key)) walk(node[key]);
      }
    };
    walk(json);
    return found;
  }

  function hasVideo(tweet) {
    const media = (tweet.extended_entities && tweet.extended_entities.media) || [];
    return media.some((m) => m.type === 'video' || m.type === 'animated_gif');
  }

  const api = { extractTweets, hasVideo };
  root.HarvesterParse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
