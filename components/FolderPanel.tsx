import React, { useState } from 'react';
import { COLORS } from '../constants';
import type { Folder, SortStatus } from '../lib/sorting/useAutoSort';

interface FolderPanelProps {
  darkMode: boolean;
  folders: Folder[];
  counts: Record<string, number>;
  status: SortStatus;
  activeFolder: string | null;
  totalTweets: number;
  onSelect: (id: string | null) => void;
  onResort: () => void;
  onRename: (id: string, name: string) => void;
}

const statusText = (status: SortStatus) => {
  switch (status.phase) {
    case 'model': return `Downloading sorting model… ${Math.round(status.progress)}%`;
    case 'embedding': return `Reading bookmarks… ${status.done}/${status.total}`;
    case 'clustering': return 'Grouping into folders…';
    case 'error': return `Sorting failed: ${status.message}`;
    default: return null;
  }
};

export const FolderPanel: React.FC<FolderPanelProps> = ({
  darkMode, folders, counts, status, activeFolder, totalTweets, onSelect, onResort, onRename,
}) => {
  const theme = darkMode ? COLORS.DARK : COLORS.LIGHT;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const busy = status.phase !== 'idle' && status.phase !== 'error';
  const sorted = [...folders].sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
  const message = statusText(status);

  const commit = () => {
    if (editing && draft.trim()) onRename(editing, draft.trim());
    setEditing(null);
  };

  const row = (id: string | null, label: React.ReactNode, count: number) => (
    <button
      key={id ?? 'all'}
      onClick={() => onSelect(id)}
      onDoubleClick={() => { if (id) { setEditing(id); setDraft(folders.find((f) => f.id === id)?.name || ''); } }}
      className="w-full flex justify-between items-center gap-2 px-2 py-1.5 text-left rounded-[1px] transition-colors"
      style={{
        color: theme.TEXT,
        backgroundColor: activeFolder === id ? (darkMode ? 'rgba(255,77,0,0.15)' : 'rgba(255,77,0,0.1)') : 'transparent',
      }}
      title={id ? 'Double-click to rename' : undefined}
    >
      <span className="text-[11px] font-bold font-['Space_Grotesk'] tracking-tight truncate">{label}</span>
      <span className="font-mono text-[9px] opacity-50 flex-shrink-0">{count}</span>
    </button>
  );

  return (
    <div className="p-6 rounded-[2px]" style={{ backgroundColor: theme.BG, boxShadow: theme.SHADOW_INSET }}>
      <div className="flex items-center justify-between mb-3">
        <label className="font-mono text-[10px] uppercase font-bold opacity-50" style={{ color: theme.TEXT }}>Suggested Folders</label>
        <button
          onClick={onResort}
          disabled={busy || totalTweets === 0}
          className="font-mono text-[9px] uppercase font-bold text-[#ff4d00] disabled:opacity-40"
        >
          {folders.length ? 'Re-sort' : 'Auto-sort'}
        </button>
      </div>

      {message && (
        <p className="font-mono text-[9px] mb-3 opacity-70" style={{ color: status.phase === 'error' ? '#ef4444' : theme.TEXT }}>{message}</p>
      )}

      {folders.length === 0 ? (
        <p className="text-[10px] opacity-60 leading-relaxed" style={{ color: theme.TEXT }}>
          Groups your bookmarks by meaning and names each folder from its key words. Runs fully in this browser, no AI service or API key.
        </p>
      ) : (
        <div className="flex flex-col gap-0.5 max-h-72 overflow-y-auto scrollbar-hide">
          {row(null, 'All bookmarks', totalTweets)}
          {sorted.map((f) =>
            editing === f.id ? (
              <input
                key={f.id}
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null); }}
                className="w-full px-2 py-1.5 text-[11px] font-bold bg-transparent border-b border-[#ff4d00] focus:outline-none"
                style={{ color: theme.TEXT }}
              />
            ) : (
              row(f.id, f.name, counts[f.id] || 0)
            )
          )}
        </div>
      )}
    </div>
  );
};
