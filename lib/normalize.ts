import { Tweet } from '../types';

/** Accepts the extension's output, old scraper dumps, or an official archive. */
export const normalizeData = (raw: any): Tweet[] => {
  let list: any[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (raw && typeof raw === 'object') {
    if (Array.isArray(raw.data)) list = raw.data;
    else if (Array.isArray(raw.tweets)) list = raw.tweets;
    else list = [raw];
  }

  return list
    .map((item) => {
      const t = item.tweet || item;
      return {
        id: String(t.id_str || t.id || `gen_${Math.random().toString(36).slice(2)}`),
        created_at: t.created_at || new Date().toISOString(),
        full_text: t.full_text || t.text || '',
        user: t.user || { name: 'Archive User', screen_name: 'me', profile_image_url_https: '' },
        extended_entities: t.extended_entities || null,
        favorite_count: t.favorite_count || 0,
        retweet_count: t.retweet_count || 0,
        ...(t.quoted_text ? { quoted_text: t.quoted_text } : {}),
        ...(t.harvested_at ? { harvested_at: t.harvested_at } : {}),
        ...(t.isStarred ? { isStarred: true } : {}),
      } as Tweet;
    })
    .filter((t) => t.full_text);
};

/** Adds incoming tweets that aren't already present. Existing ones (and their stars) win. */
export const mergeTweets = (existing: Tweet[], incoming: Tweet[]): { merged: Tweet[]; added: Tweet[] } => {
  const ids = new Set(existing.map((t) => t.id));
  const added: Tweet[] = [];
  for (const t of incoming) {
    if (!ids.has(t.id)) {
      ids.add(t.id);
      added.push(t);
    }
  }
  const merged = existing.concat(added);
  merged.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return { merged, added };
};
