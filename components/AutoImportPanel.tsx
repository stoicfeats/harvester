import React from 'react';
import { COLORS } from '../constants';

interface AutoImportPanelProps {
  darkMode: boolean;
  extensionFound: boolean;
  lastImport: { added: number; at: number } | null;
  onPull: () => void;
  onSyncNow: () => void;
}

export const AutoImportPanel: React.FC<AutoImportPanelProps> = ({ darkMode, extensionFound, lastImport, onPull, onSyncNow }) => {
  const theme = darkMode ? COLORS.DARK : COLORS.LIGHT;
  const button = 'w-full py-2 font-mono text-[10px] uppercase font-bold transition-colors border hover:bg-[#ff4d00] hover:text-white';

  return (
    <div className="p-6 rounded-[2px]" style={{ backgroundColor: theme.BG, boxShadow: theme.SHADOW_INSET }}>
      <div className="flex items-center justify-between mb-4">
        <label className="font-mono text-[10px] uppercase font-bold opacity-50" style={{ color: theme.TEXT }}>Auto Import</label>
        <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase" style={{ color: theme.TEXT }}>
          <span className={`w-1.5 h-1.5 rounded-full ${extensionFound ? 'bg-green-500' : 'bg-gray-400'}`} />
          {extensionFound ? 'Extension linked' : 'No extension'}
        </span>
      </div>

      {extensionFound ? (
        <div className="flex flex-col gap-2">
          <button onClick={onSyncNow} className={button} style={{ borderColor: theme.BORDER, color: theme.TEXT }}>
            Fetch new bookmarks from X
          </button>
          <button onClick={onPull} className={button} style={{ borderColor: theme.BORDER, color: theme.TEXT }}>
            Import waiting bookmarks
          </button>
          <p className="font-mono text-[9px] opacity-50 leading-relaxed mt-1" style={{ color: theme.TEXT }}>
            {lastImport
              ? `Last import: ${lastImport.added} new · ${new Date(lastImport.at).toLocaleTimeString()}`
              : 'New bookmarks are imported automatically while this page is open.'}
          </p>
        </div>
      ) : (
        <p className="text-[10px] opacity-70 leading-relaxed" style={{ color: theme.TEXT }}>
          Load the <span className="font-mono">extension/</span> folder from this repo in{' '}
          <span className="font-mono">chrome://extensions</span> (Developer mode → Load unpacked), then reload this page.
          It fetches new bookmarks from your logged-in X session every day, skips videos and never imports duplicates.
        </p>
      )}
    </div>
  );
};
