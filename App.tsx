import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { onAuthStateChanged, signInWithPopup, User, signOut } from 'firebase/auth';
import { auth, googleProvider, db, isFirebaseInitialized } from './firebaseConfig';
import { collection, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { TextureOverlay } from './components/TextureOverlay';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MasonryGrid } from './components/MasonryGrid';
import { LoginModal } from './components/LoginModal';
import { Tweet } from './types';
import { COLORS, SEGMENTS, TEXT, LINKS } from './constants';
import { AutoImportPanel } from './components/AutoImportPanel';
import { FolderPanel } from './components/FolderPanel';
import { mergeTweets } from './lib/normalize';
import { uploadTweets } from './lib/cloudSync';
import { useAutoSort } from './lib/sorting/useAutoSort';
import {
  isExtensionAvailable, pullFromExtension, ackExtension, seedExtension, startExtensionSync, onExtensionUpdate,
} from './lib/extensionBridge';

const LOCAL_STORAGE_KEY = 'harvester_local_tweets_v1';

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [tweets, setTweets] = useState<Tweet[]>([]);
  const [darkMode, setDarkMode] = useState(false);
  const [columnCount, setColumnCount] = useState(3);
  const [activeSegment, setActiveSegment] = useState(SEGMENTS[0].id);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extensionFound, setExtensionFound] = useState(false);
  const [lastImport, setLastImport] = useState<{ added: number; at: number } | null>(null);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const tweetsRef = useRef<Tweet[]>([]);
  tweetsRef.current = tweets;

  const sorter = useAutoSort(tweets);

  useEffect(() => {
    const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (cached) {
      try {
        setTweets(JSON.parse(cached));
      } catch (e) {
        console.error("Failed to load local cache in memory", e);
      }
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseInitialized || !auth) {
      setLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || !db) { setCloudLoaded(false); return; }

    const unsubscribe = onSnapshot(collection(db, `users/${user.uid}/tweets`), (snapshot) => {
      const loadedTweets: Tweet[] = [];
      snapshot.forEach((doc) => {
        loadedTweets.push(doc.data() as Tweet);
      });
      loadedTweets.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setTweets(loadedTweets);
      setCloudLoaded(true);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user && tweets.length > 0) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(tweets));
    }
  }, [tweets, user]);

  useEffect(() => {
    document.body.style.backgroundColor = darkMode ? COLORS.DARK.BG : COLORS.LIGHT.BG;
  }, [darkMode]);

  const handleLogin = async () => {
    if (!auth || !googleProvider) return;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  /** Adds tweets that aren't already in the library, and saves them to the cloud when signed in. */
  const importTweets = useCallback(async (incoming: Tweet[]) => {
    const { merged, added } = mergeTweets(tweetsRef.current, incoming);
    if (added.length === 0) return 0;
    tweetsRef.current = merged;
    setTweets(merged);
    if (user) {
      setUploading(true);
      try {
        await uploadTweets(user, added);
      } catch (error: any) {
        console.error('Cloud save failed', error);
        alert(`UPLOAD_ERROR: ${error?.message || 'Data persistence failed.'}`);
      } finally {
        setUploading(false);
      }
    }
    return added.length;
  }, [user]);

  const handleDataLoaded = (newTweets: Tweet[]) => { importTweets(newTweets); };

  // Library is ready once sign-in is resolved and, if signed in, the cloud copy has loaded.
  const libraryReady = !loading && (!user || cloudLoaded);

  const pullExtension = useCallback(async () => {
    const pending = await pullFromExtension();
    if (!pending) return;
    const added = pending.length ? await importTweets(pending) : 0;
    if (pending.length) await ackExtension(pending.map((t) => t.id));
    await seedExtension(tweetsRef.current.map((t) => t.id));
    setLastImport({ added, at: Date.now() });
  }, [importTweets]);

  useEffect(() => {
    if (!libraryReady) return;
    let cancelled = false;
    isExtensionAvailable().then((found) => {
      if (cancelled) return;
      setExtensionFound(found);
      if (found) pullExtension();
    });
    const off = onExtensionUpdate(() => { if (!cancelled) pullExtension(); });
    return () => { cancelled = true; off(); };
  }, [libraryReady, pullExtension]);

  const toggleStar = async (tweetId: string) => {
    const updatedTweets = tweets.map(t =>
      t.id === tweetId ? { ...t, isStarred: !t.isStarred } : t
    );
    setTweets(updatedTweets);

    if (user && db) {
      const tweetRef = doc(db, `users/${user.uid}/tweets`, tweetId);
      const tweetToUpdate = tweets.find(t => t.id === tweetId);
      await updateDoc(tweetRef, { isStarred: !tweetToUpdate?.isStarred });
    }
  };

  const filteredTweets = tweets.filter(t => {
    if (activeFolder && sorter.assignments[t.id] !== activeFolder) return false;
    if (activeSegment === 'MEDIA') return t.extended_entities?.media && t.extended_entities.media.length > 0;
    if (activeSegment === 'FAVORITES') return t.isStarred || (t.favorite_count || 0) > 1000;
    if (activeSegment === 'THREADS') return t.full_text.length > 200;
    return true;
  });

  const theme = darkMode ? COLORS.DARK : COLORS.LIGHT;

  if (loading) {
    return (
      <div className="w-full h-screen flex flex-col items-center justify-center relative overflow-hidden"
        style={{ backgroundColor: COLORS.DARK.BG, color: COLORS.DARK.TEXT }}>
        <TextureOverlay />
        <div className="w-16 h-16 border-2 mb-4 animate-pulse rounded-full flex items-center justify-center border-white/20">
          <div className="w-2 h-2 bg-white/40"></div>
        </div>
        <p className="font-mono text-xs uppercase tracking-widest animate-pulse">Initializing Core...</p>
      </div>
    );
  }

  if (!isFirebaseInitialized) {
    return (
      <div className="w-full h-screen flex flex-col items-center justify-center relative overflow-hidden text-center p-8"
        style={{ backgroundColor: COLORS.DARK.BG, color: COLORS.DARK.TEXT }}>
        <TextureOverlay />
        <h1 className="text-4xl font-black tracking-tighter mb-4 text-red-500 font-['Space_Grotesk']">SYSTEM ERROR</h1>
        <div className="border border-red-500/30 p-8 bg-red-500/5 backdrop-blur-sm max-w-lg mb-8">
          <p className="font-mono text-xs font-bold mb-4 uppercase">Configuration Missing</p>
          <p className="font-mono text-[10px] opacity-70 leading-relaxed">
            The automated deployment protocol failed to locate valid security credentials.
            <br /><br />
            1. Create <span className="text-white bg-white/10 px-1">.env</span> file in root.
            <br />
            2. Add <span className="text-white bg-white/10 px-1">VITE_FIREBASE_API_KEY</span> and other keys.
            <br />
            3. Restart configuration terminal (<span className="text-white bg-white/10 px-1">npm run dev</span>).
          </p>
        </div>

        <p className="font-mono text-[9px] mt-8 opacity-30">ERR_CODE: ENV_VARS_UNDEFINED</p>
      </div>
    )
  }

  return (
    <>
      <TextureOverlay />
      <motion.div
        animate={{ backgroundColor: theme.BG, color: theme.TEXT }}
        transition={{ duration: 0.5 }}
        className="relative z-10 w-full h-screen flex flex-col overflow-hidden"
      >
        <motion.div
          animate={{ backgroundColor: theme.BG }}
          transition={{ duration: 0.5 }}
          className="px-8 pt-6 pb-2 flex-shrink-0"
        >
          <Header darkMode={darkMode} toggleDarkMode={() => setDarkMode(!darkMode)} />
        </motion.div>

        <div className="flex flex-1 overflow-hidden">
          <Sidebar
            user={user}
            onDataLoaded={handleDataLoaded}
            onLoginClick={() => setIsLoginModalOpen(true)}
            totalTweets={tweets.length}
            tweets={tweets}
            darkMode={darkMode}
            uploading={uploading}
          >
            <AutoImportPanel
              darkMode={darkMode}
              extensionFound={extensionFound}
              lastImport={lastImport}
              onPull={pullExtension}
              onSyncNow={() => startExtensionSync()}
            />
            <FolderPanel
              darkMode={darkMode}
              folders={sorter.folders}
              counts={sorter.counts}
              status={sorter.status}
              activeFolder={activeFolder}
              totalTweets={tweets.length}
              onSelect={setActiveFolder}
              onResort={sorter.resort}
              onRename={sorter.renameFolder}
            />
          </Sidebar>

          <motion.main
            animate={{ backgroundColor: theme.BG }}
            transition={{ duration: 0.5 }}
            className="flex-1 overflow-y-auto scrollbar-hide relative flex flex-col"
          >
            <div className="sticky top-0 z-30 w-full py-4">
              <div className="w-full flex items-center justify-between px-6 pointer-events-auto">
                {/* Left Spacer (Desktop only) */}
                <div className="hidden md:block flex-1" />

                {/* Segments (Center) - offset by half of sidebar width (320/2 = 160px = ml-40) to center on literal screen */}
                <div className="flex-shrink-0 md:-ml-40">
                  <div
                    className="flex items-center gap-2 px-2 py-2 rounded-full backdrop-blur-md shadow-lg transition-colors duration-500"
                    style={{
                      backgroundColor: darkMode ? 'rgba(42,42,42,0.8)' : 'rgba(255,255,255,0.6)',
                      borderColor: darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
                      borderWidth: 1
                    }}
                  >
                    {SEGMENTS.map(seg => (
                      <button
                        key={seg.id}
                        onClick={() => setActiveSegment(seg.id)}
                        className={`relative px-4 py-1.5 rounded-full text-xs font-bold font-['Space_Grotesk'] tracking-tight transition-all whitespace-nowrap cursor-pointer`}
                        style={{
                          color: activeSegment === seg.id
                            ? (darkMode ? COLORS.LIGHT.TEXT : COLORS.DARK.TEXT)
                            : (darkMode ? COLORS.DARK.TEXT : COLORS.LIGHT.TEXT)
                        }}
                      >
                        {activeSegment === seg.id && (
                          <motion.div
                            layoutId="segment-pill"
                            className="absolute inset-0 rounded-full"
                            style={{ backgroundColor: darkMode ? COLORS.DARK.TEXT : COLORS.LIGHT.TEXT }}
                            transition={{ type: "spring", stiffness: 300, damping: 30 }}
                          />
                        )}
                        <span className="relative z-10">{seg.label}</span>
                      </button>
                    ))}

                    <div className="mx-1 h-4 w-px bg-current opacity-20" />

                    {user ? (
                      <button
                        onClick={() => auth && signOut(auth)}
                        className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-red-500/20 text-red-500 transition-colors"
                        title="Sign Out"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                          <polyline points="16 17 21 12 16 7"></polyline>
                          <line x1="21" y1="12" x2="9" y2="12"></line>
                        </svg>
                      </button>
                    ) : (
                      <button
                        onClick={() => setIsLoginModalOpen(true)}
                        className="px-3 py-1 rounded-full flex items-center justify-center hover:bg-green-500/20 text-green-500 transition-colors border border-green-500/30 text-[10px] font-mono uppercase whitespace-nowrap"
                        title="Login to Sync"
                      >
                        Login / Sync
                      </button>
                    )}
                  </div>
                </div>

                {/* Grid Controls (Right) */}
                <div className="flex-1 flex justify-end">
                  <div
                    className="flex-shrink-0 flex items-center gap-1 px-2 py-2 rounded-full backdrop-blur-md shadow-lg transition-colors duration-500"
                    style={{
                      backgroundColor: darkMode ? 'rgba(42,42,42,0.8)' : 'rgba(255,255,255,0.6)',
                      borderColor: darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
                      borderWidth: 1
                    }}
                  >
                    {[
                      { label: 'LIST', cols: 1 },
                      { label: 'LARGE', cols: 2 },
                      { label: 'MEDIUM', cols: 3 },
                      { label: 'COMPACT', cols: 5 }
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        onClick={() => setColumnCount(opt.cols)}
                        className={`relative px-3 py-1.5 rounded-full text-[10px] font-bold font-['Space_Grotesk'] tracking-tight transition-all cursor-pointer`}
                        style={{
                          color: columnCount === opt.cols
                            ? (darkMode ? COLORS.LIGHT.TEXT : COLORS.DARK.TEXT)
                            : (darkMode ? COLORS.DARK.TEXT : COLORS.LIGHT.TEXT),
                          opacity: columnCount === opt.cols ? 1 : 0.5
                        }}
                      >
                        {columnCount === opt.cols && (
                          <motion.div
                            layoutId="grid-pill"
                            className="absolute inset-0 rounded-full"
                            style={{ backgroundColor: darkMode ? COLORS.DARK.TEXT : COLORS.LIGHT.TEXT }}
                            transition={{ type: "spring", stiffness: 300, damping: 30 }}
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div
              className={`absolute top-0 left-0 w-full h-12 z-10 pointer-events-none transition-colors duration-500`}
              style={{ background: `linear-gradient(to bottom, ${theme.BG}, transparent)` }}
            />

            <MasonryGrid tweets={filteredTweets} columnCount={columnCount} darkMode={darkMode} onToggleStar={toggleStar} />

            <div
              className={`absolute bottom-0 left-0 w-full h-8 z-10 pointer-events-none transition-colors duration-500`}
              style={{ background: `linear-gradient(to top, ${theme.BG}, transparent)` }}
            />
          </motion.main>
        </div>

        <footer
          className="flex-shrink-0 px-6 py-2 border-t flex justify-between items-center z-20 transition-colors duration-500"
          style={{
            backgroundColor: theme.BG,
            borderColor: theme.BORDER
          }}
        >
          <div className="flex items-center gap-2">
            <div className={`w-1.5 h-1.5 rounded-full ${tweets.length > 0 ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`}></div>
            <span className="font-mono text-[9px] uppercase tracking-widest opacity-60">
              {tweets.length > 0 ? `${TEXT.STREAM_ACTIVE} // ${activeSegment}_FILTER` : `${TEXT.STREAM_IDLE} // ${TEXT.AWAITING_INPUT}`}
            </span>
            {!user && tweets.length > 0 && (
              <span className="font-mono text-[9px] text-yellow-500 opacity-80 ml-2">
                [LOCAL_STORAGE_ACTIVE]
              </span>
            )}
          </div>
          <div className="font-mono text-[9px] opacity-40 flex gap-4">
            <span>USER: {user ? user.email : 'GUEST_ACCESS'}</span>
            <a href={LINKS.STOICFEATS} target="_blank" rel="noopener noreferrer" className="hover:opacity-100 transition-opacity">
              {TEXT.FOOTER_CREDIT}
            </a>
          </div>
        </footer>
      </motion.div>

      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        darkMode={darkMode}
      />
    </>
  );
};

export default App;
