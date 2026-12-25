# Harvester Sync (Chrome extension)

Collects your X/Twitter bookmarks from your own logged-in browser session and hands
them to the Harvester app. It is free: no X API, no API keys, and nothing is sent
anywhere except into the Harvester tab you open.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this `extension/` folder.
3. Make sure you're logged in to x.com in this browser.

## How it works

- **Sync**: the extension opens `x.com/i/bookmarks` in a background tab and scrolls it.
  It reads the bookmark data the page already loads (it does not call X itself), so it
  gets full text, long posts, expanded links, images and counts.
- **No duplicates**: it remembers every bookmark ID it has seen. Bookmarks are listed
  newest first, so a sync stops as soon as it reaches bookmarks it already has.
  The first sync walks your whole list (a 2,000-bookmark list takes a few minutes).
- **Videos**: tweets with a video or GIF are skipped by default (toggle in the popup).
- **Daily**: with "Sync automatically every day" on, it runs once a day while Chrome is open.
- **Hand-off**: open the Harvester app (localhost or your Firebase Hosting site) and it
  imports waiting bookmarks automatically, or press **Sync from extension** in the sidebar.
  The app also tells the extension which bookmarks it already has, so if you imported
  your old JSON export first, the first sync can stop early too.
- Browsing your bookmarks page normally also captures any new ones it shows.

## Notes

- X changes its web app now and then. The parser looks for tweet objects anywhere in
  the response rather than relying on one fixed path, but if a sync suddenly finds
  nothing, `parse.js` is the place to look.
- "Forget seen bookmarks" clears the memory so the next sync walks the whole list again.
