<div align="center">
  <h1 align="center">HARVESTER</h1>
  <h3>Data Archival & Visualization Protocol</h3>
  <p>System Protocol: 88-X // Version 1.0.0</p>
</div>

---

## // SYSTEM_OVERVIEW

**Harvester** is a specialized interface designed for the ingestion, visualization, and archival of social media streams (specifically Twitter/X). Built with a high-fidelity **brutalist/neumorphic aesthetic**, it prioritizes data density, readability, and user control.

The system operates as a local client for browsing archived JSON payloads, offering powerful filtering, visual processing, and export capabilities.

## // CORE_MODULES

- **VISUAL INGESTION**: Drag-and-drop or manual entry of JSON data streams.
- **DYNAMIC FILTERING**: Real-time segmentation (Media, High Engagement, Long-form).
- **ADAPTIVE UI**: Fully responsive light/dark modes with `framer-motion` transitions.
- **SCRAPER UTILITY**: Integrated generator for client-side scraping scripts.
- **MASONRY LAYOUT**: High-density grid with adjustable columns (1-6x).

## // TECH_STACK

- **Construct**: React 18 + TypeScript
- **Styling**: Tailwind CSS (Utility-first)
- **Motion**: Framer Motion (Animation logic)
- **Build**: Vite (High-performance tooling)

## // DEPLOYMENT_PROTOCOL

### 1. CLONE_SOURCE
```bash
git clone https://github.com/stoicfeats/harvester.git
cd harvester
```

### 2. INSTALL_DEPENDENCIES
```bash
npm install
```

### 3. INITIATE_SYSTEM
```bash
npm run dev
```

### 4. BUILD_DISTRIBUTION
```bash
npm run build
```

---

## // AUTO_IMPORT (Chrome extension)

The `extension/` folder is **Harvester Sync**, a small Chrome extension that keeps your
library up to date with no manual export:

- Uses your own logged-in X session. No X API, no API keys, free.
- Remembers every bookmark it has seen and stops as soon as it reaches old ones, so no duplicates.
- Skips tweets with videos or GIFs (toggle in the popup).
- Runs once a day on its own, or on demand from the popup or the app sidebar.
- The app imports waiting bookmarks automatically whenever it is open.

Install: `chrome://extensions` → Developer mode → **Load unpacked** → pick `extension/`.
Details in [`extension/README.md`](extension/README.md).

## // AUTO_SORT

**Suggested Folders** in the sidebar groups bookmarks by meaning and names each folder
after its most distinctive words. It runs entirely in your browser:

- A small sentence-embedding model (`all-MiniLM-L6-v2`, ~23 MB, downloaded once and cached)
  turns each tweet into a vector with [transformers.js](https://huggingface.co/docs/transformers.js).
  Vectors are cached in IndexedDB, so each tweet is only processed once.
- k-means picks the number of folders by silhouette score; names come from class-based TF-IDF.
- New bookmarks are filed into the closest folder automatically. Double-click a folder to rename it;
  your names survive a re-sort when the folder still exists.
- No LLM, no AI service, no API key. Folder data stays in this browser.

---

## // DATA_FORMAT

Harvester expects a standard JSON array of tweet objects. It includes a normalization layer to handle various archive formats (official Twitter archive, scraped data, etc.).

```json
[
  {
    "created_at": "Fri May 10 12:00:00 +0000 2024",
    "full_text": "Sample tweet content...",
    "user": { ... },
    "extended_entities": { ... }
  }
]
```

## // LICENSE

OPEN_SOURCE // MIT License
Made by [@stoicfeats](https://twitter.com/stoicfeats)
