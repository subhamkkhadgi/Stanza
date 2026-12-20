import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Plus,
  Search,
  Download,
  Upload,
  Trash2,
  Copy,
  Check,
  Moon,
  Sun,
  Feather,
  FileText,
  ArrowLeft,
  Tag,
  X,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';

const STORAGE_KEY = 'poetry_drafts_v1';

// Seed data for first-time visitors when localStorage is empty
const SEED_POEMS = [
  {
    id: 'poem-seed-1',
    title: '',
    content:
      'Streetlights hum through the quiet rain,\nHalf a thought caught on the windowpane.',
    status: 'draft',
    tags: ['night', 'rain'],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
  },
  {
    id: 'poem-seed-2',
    title: 'Morning Tea',
    content:
      'Steam rises slow from the ceramic rim,\nThe kitchen still holds a piece of night.\nThen sunlight spills across the wooden sill,\nAnd turns the quiet heavy room to bright.',
    status: 'finished',
    tags: ['morning', 'calm'],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
  },
];

// Utility: format relative timestamp (e.g., "Just now", "18m ago", "2d ago")
function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(isoString).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

// Utility: count non-empty lines and total words
function getPoemStats(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return { lines: 0, words: 0 };
  const lines = trimmed
    .split('\n')
    .filter((line) => line.trim().length > 0).length;
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  return { lines, words };
}

// Utility: derive display title from poem object
function getDisplayTitle(poem) {
  if (poem.title && poem.title.trim()) return poem.title.trim();
  const firstLine = (poem.content || '')
    .split('\n')
    .find((l) => l.trim().length > 0);
  if (firstLine) {
    return firstLine.trim().length > 36
      ? firstLine.trim().slice(0, 36) + '…'
      : firstLine.trim();
  }
  return 'Untitled Draft';
}

// Load poems safely from localStorage
function loadPoems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_POEMS));
      return SEED_POEMS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to load poems from localStorage:', err);
    return [];
  }
}

export default function App() {
  const [poems, setPoems] = useState(() => loadPoems());
  const [activeId, setActiveId] = useState(() => {
    const initial = loadPoems();
    const firstDraft = initial.find((p) => p.status === 'draft');
    return firstDraft ? firstDraft.id : initial[0]?.id || null;
  });

  // UI state
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('stanza_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'draft' | 'finished'
  const [mobileShowEditor, setMobileShowEditor] = useState(false);

  // Editor controlled state for smooth typing & debounced auto-save
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftTagsInput, setDraftTagsInput] = useState('');
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving'
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const saveTimerRef = useRef(null);
  const shouldFocusEndRef = useRef(false);

  const activePoem = useMemo(
    () => poems.find((p) => p.id === activeId) || null,
    [poems, activeId]
  );

  // Persist theme preference
  useEffect(() => {
    try {
      localStorage.setItem('stanza_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  // Inject Google Fonts (Playfair Display & Inter) for refined typography
  useEffect(() => {
    const id = 'stanza-google-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Lora:ital,wght@0,400;0,500;0,600;1,400&family=Playfair+Display:wght@500;600&display=swap';
      document.head.appendChild(link);
    }
  }, []);

  // Persist poems array to localStorage whenever it changes
  const persistPoems = (updatedList) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedList));
    } catch (err) {
      console.error('Failed to save to localStorage:', err);
      showToast('Storage full or blocked by browser.', 'error');
    }
  };

  // Show temporary notification banner
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 2800);
  };

  // Sync editor fields when switching active poem
  useEffect(() => {
    if (activePoem) {
      setDraftTitle(activePoem.title || '');
      setDraftContent(activePoem.content || '');
      setDraftTagsInput((activePoem.tags || []).join(', '));
      setSaveState('saved');
    } else {
      setDraftTitle('');
      setDraftContent('');
      setDraftTagsInput('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  // Focus textarea and move cursor to the very end when opening a poem
  useEffect(() => {
    if (shouldFocusEndRef.current && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
      el.scrollTop = el.scrollHeight;
      shouldFocusEndRef.current = false;
    }
  }, [activeId, draftContent, mobileShowEditor]);

  // Debounced auto-save to localStorage
  const scheduleSave = (id, updates) => {
    if (!id) return;
    setSaveState('saving');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    saveTimerRef.current = setTimeout(() => {
      setPoems((prev) => {
        const next = prev.map((p) =>
          p.id === id
            ? {
                ...p,
                ...updates,
                updatedAt: new Date().toISOString(),
              }
            : p
        );
        persistPoems(next);
        return next;
      });
      setSaveState('saved');
    }, 400);
  };

  const handleTitleChange = (e) => {
    const val = e.target.value;
    setDraftTitle(val);
    scheduleSave(activeId, { title: val });
  };

  const handleContentChange = (e) => {
    const val = e.target.value;
    setDraftContent(val);
    scheduleSave(activeId, { content: val });
  };

  const handleTagsChange = (e) => {
    const val = e.target.value;
    setDraftTagsInput(val);
    const parsedTags = val
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    scheduleSave(activeId, { tags: Array.from(new Set(parsedTags)) });
  };

  const handleSelectPoem = (id) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    shouldFocusEndRef.current = true;
    setActiveId(id);
    setMobileShowEditor(true);
  };

  const handleNewPoem = () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const now = new Date().toISOString();
    const newPoem = {
      id: `poem-${Date.now()}`,
      title: '',
      content: '',
      status: 'draft',
      tags: [],
      createdAt: now,
      updatedAt: now,
    };
    const next = [newPoem, ...poems];
    setPoems(next);
    persistPoems(next);
    shouldFocusEndRef.current = true;
    setActiveId(newPoem.id);
    setMobileShowEditor(true);
    setFilterTab((prev) => (prev === 'finished' ? 'all' : prev));
  };

  const handleToggleStatus = () => {
    if (!activePoem) return;
    const nextStatus = activePoem.status === 'draft' ? 'finished' : 'draft';
    const next = poems.map((p) =>
      p.id === activePoem.id
        ? { ...p, status: nextStatus, updatedAt: new Date().toISOString() }
        : p
    );
    setPoems(next);
    persistPoems(next);
    showToast(
      nextStatus === 'finished'
        ? 'Marked as Finished'
        : 'Moved back to Drafts'
    );
  };

  const confirmDeletePoem = () => {
    if (!deleteTarget) return;
    const next = poems.filter((p) => p.id !== deleteTarget.id);
    setPoems(next);
    persistPoems(next);
    if (activeId === deleteTarget.id) {
      setActiveId(next[0]?.id || null);
      setMobileShowEditor(false);
    }
    setDeleteTarget(null);
    showToast('Poem deleted');
  };

  // Export all poems as timestamped JSON backup
  const handleExportAllJson = () => {
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const blob = new Blob([JSON.stringify(poems, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stanza-poems-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Exported ${poems.length} poem(s) as JSON`);
    } catch {
      showToast('Failed to export backup', 'error');
    }
  };

  // Import poems from a JSON backup file (merges by id, keeping latest)
  const handleImportJson = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const imported = JSON.parse(ev.target.result);
        if (!Array.isArray(imported)) {
          throw new Error('Invalid format');
        }
        const validItems = imported.filter(
          (item) => item && typeof item.id === 'string' && typeof item.content === 'string'
        );
        if (validItems.length === 0) {
          showToast('No valid poems found in file', 'error');
          return;
        }
        const map = new Map();
        poems.forEach((p) => map.set(p.id, p));
        let added = 0;
        validItems.forEach((item) => {
          if (!map.has(item.id)) {
            added += 1;
            map.set(item.id, {
              id: item.id,
              title: item.title || '',
              content: item.content || '',
              status: item.status === 'finished' ? 'finished' : 'draft',
              tags: Array.isArray(item.tags) ? item.tags : [],
              createdAt: item.createdAt || new Date().toISOString(),
              updatedAt: item.updatedAt || new Date().toISOString(),
            });
          } else {
            const existing = map.get(item.id);
            if (new Date(item.updatedAt) > new Date(existing.updatedAt)) {
              map.set(item.id, item);
            }
          }
        });
        const merged = Array.from(map.values());
        setPoems(merged);
        persistPoems(merged);
        if (!activeId && merged[0]) setActiveId(merged[0].id);
        showToast(`Imported backup (${added} new poem${added === 1 ? '' : 's'})`);
      } catch {
        showToast('Invalid JSON backup file', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  // Export current poem as .txt or .md
  const handleExportSingle = (ext) => {
    if (!activePoem) return;
    const title = getDisplayTitle(activePoem);
    const safeFileName = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'poem';
    const body =
      ext === 'md'
        ? `# ${title}\n\n${draftContent}\n`
        : `${title}\n${'='.repeat(Math.min(title.length, 28))}\n\n${draftContent}\n`;
    const blob = new Blob([body], {
      type: ext === 'md' ? 'text/markdown' : 'text/plain',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFileName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Downloaded as .${ext}`);
  };

  // Copy current poem to clipboard
  const handleCopy = async () => {
    if (!activePoem) return;
    const text = draftTitle.trim()
      ? `${draftTitle.trim()}\n\n${draftContent}`
      : draftContent;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast('Copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Could not copy text', 'error');
    }
  };

  // Filter and sort poems (Drafts always float to the top, sorted by updatedAt desc)
  const filteredPoems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return poems
      .filter((p) => {
        if (filterTab === 'draft' && p.status !== 'draft') return false;
        if (filterTab === 'finished' && p.status !== 'finished') return false;
        if (!q) return true;
        const inTitle = (p.title || '').toLowerCase().includes(q);
        const inContent = (p.content || '').toLowerCase().includes(q);
        const inTags = (p.tags || []).some((t) => t.toLowerCase().includes(q));
        return inTitle || inContent || inTags;
      })
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'draft' ? -1 : 1;
        }
        return new Date(b.updatedAt) - new Date(a.updatedAt);
      });
  }, [poems, filterTab, searchQuery]);

  const draftCount = useMemo(
    () => poems.filter((p) => p.status === 'draft').length,
    [poems]
  );
  const finishedCount = useMemo(
    () => poems.filter((p) => p.status === 'finished').length,
    [poems]
  );
  const currentStats = useMemo(() => getPoemStats(draftContent), [draftContent]);

  // Theme color tokens (warm paper vs subtle evening slate)
  const theme = darkMode
    ? {
        bgApp: 'bg-[#141312] text-[#ece8e1]',
        sidebar: 'bg-[#1a1917] border-[#2c2925]',
        editor: 'bg-[#141312]',
        card: 'bg-[#211f1c] border-[#2f2c27] hover:border-[#49433b]',
        cardActive: 'bg-[#2a2620] border-[#c49a6c]/60 ring-1 ring-[#c49a6c]/20',
        input: 'bg-[#211f1c] border-[#2f2c27] text-[#ece8e1] placeholder-[#7f7970]',
        muted: 'text-[#9e968b]',
        subtleBorder: 'border-[#2c2925]',
        accentBtn: 'bg-[#c49a6c] hover:bg-[#d3ab7e] text-[#161412]',
        chip: 'bg-[#2b2722] text-[#c9c0b3] hover:bg-[#38332c]',
        draftBadge: 'bg-[#c49a6c]/15 text-[#dfba8f] border-[#c49a6c]/30',
        doneBadge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        modal: 'bg-[#201e1b] border-[#332f29] text-[#ece8e1]',
      }
    : {
        bgApp: 'bg-[#FAF7F2] text-[#292524]',
        sidebar: 'bg-[#F4EFE6] border-[#E5DDD0]',
        editor: 'bg-[#FAF7F2]',
        card: 'bg-[#FAF7F2]/80 border-[#E5DDD0] hover:border-[#CBBCA6]',
        cardActive: 'bg-white border-[#9A6F43]/50 shadow-sm ring-1 ring-[#9A6F43]/15',
        input: 'bg-white border-[#E5DDD0] text-[#292524] placeholder-[#9C9284]',
        muted: 'text-[#787066]',
        subtleBorder: 'border-[#E5DDD0]',
        accentBtn: 'bg-[#292524] hover:bg-[#44403C] text-[#FAF7F2]',
        chip: 'bg-[#EAE3D5] text-[#575048] hover:bg-[#DFD6C5]',
        draftBadge: 'bg-amber-100/80 text-amber-800 border-amber-200',
        doneBadge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        modal: 'bg-white border-[#E5DDD0] text-[#292524]',
      };

  return (
    <div
      className={`min-h-screen h-screen flex flex-col md:flex-row overflow-hidden transition-colors duration-200 ${theme.bgApp}`}
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Hidden file input for JSON import */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportJson}
        className="hidden"
      />

      {/* Sidebar / Poem List */}
      <aside
        className={`${
          mobileShowEditor ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 flex-col border-r shrink-0 h-full ${theme.sidebar}`}
      >
        {/* Brand Header */}
        <div className={`px-5 pt-5 pb-4 border-b ${theme.subtleBorder}`}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  darkMode ? 'bg-[#c49a6c]/20 text-[#dfba8f]' : 'bg-[#292524] text-[#FAF7F2]'
                }`}
              >
                <Feather className="w-4 h-4" />
              </div>
              <div>
                <h1
                  className="text-xl font-semibold leading-none tracking-tight"
                  style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                >
                  Stanza
                </h1>
                <p className={`text-[11px] mt-0.5 ${theme.muted}`}>
                  Local-only poetry pad
                </p>
              </div>
            </div>

            <button
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle theme"
              className={`p-2 rounded-lg transition-colors ${theme.chip}`}
              title={darkMode ? 'Switch to light paper' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            onClick={handleNewPoem}
            className={`w-full py-2.5 px-4 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-all active:scale-[0.99] shadow-sm ${theme.accentBtn}`}
          >
            <Plus className="w-4 h-4" />
            New Poem
          </button>

          {/* Search */}
          <div className="relative mt-3">
            <Search
              className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${theme.muted}`}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, lines, or tags..."
              className={`w-full pl-9 pr-8 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-amber-500/30 transition ${theme.input}`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 ${theme.muted} hover:opacity-80`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1 mt-3">
            {[
              { id: 'all', label: `All (${poems.length})` },
              { id: 'draft', label: `Drafts (${draftCount})` },
              { id: 'finished', label: `Finished (${finishedCount})` },
            ].map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setFilterTab(tab.id)}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors ${
                    active
                      ? darkMode
                        ? 'bg-[#c49a6c]/20 text-[#dfba8f]'
                        : 'bg-[#292524] text-[#FAF7F2]'
                      : `${theme.muted} hover:bg-black/5`
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Poem List */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
          {filteredPoems.length === 0 ? (
            <div className="text-center py-12 px-4">
              <Sparkles className={`w-6 h-6 mx-auto mb-2 opacity-40 ${theme.muted}`} />
              <p className={`text-xs ${theme.muted}`}>
                {searchQuery
                  ? 'No poems match your search.'
                  : 'No poems here yet. Tap "+ New Poem" to jot down 2 lines.'}
              </p>
            </div>
          ) : (
            filteredPoems.map((poem) => {
              const isSelected = poem.id === activeId;
              const stats = getPoemStats(poem.content);
              const previewLines = (poem.content || '')
                .split('\n')
                .filter((l) => l.trim().length > 0)
                .slice(0, 2)
                .join(' / ');

              return (
                <button
                  key={poem.id}
                  onClick={() => handleSelectPoem(poem.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                    isSelected ? theme.cardActive : theme.card
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h3
                      className="text-sm font-medium truncate"
                      style={{ fontFamily: "'Lora', Georgia, serif" }}
                    >
                      {getDisplayTitle(poem)}
                    </h3>
                    <span
                      className={`shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-full border ${
                        poem.status === 'draft' ? theme.draftBadge : theme.doneBadge
                      }`}
                    >
                      {poem.status === 'draft' ? 'Draft' : 'Finished'}
                    </span>
                  </div>

                  <p
                    className={`text-xs line-clamp-2 leading-relaxed mb-2 ${theme.muted}`}
                    style={{ fontFamily: "'Lora', Georgia, serif" }}
                  >
                    {previewLines || 'Empty page — waiting for your first line…'}
                  </p>

                  <div className={`flex items-center justify-between text-[10px] ${theme.muted}`}>
                    <div className="flex items-center gap-2">
                      <span>
                        {stats.lines} {stats.lines === 1 ? 'line' : 'lines'}
                      </span>
                      {poem.tags?.length > 0 && (
                        <span className="truncate max-w-[110px] opacity-80">
                          #{poem.tags[0]}
                        </span>
                      )}
                    </div>
                    <span className="flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5" />
                      {formatRelativeTime(poem.updatedAt)}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Backup & Portability Footer */}
        <div className={`px-4 py-3 border-t flex items-center gap-2 ${theme.subtleBorder}`}>
          <button
            onClick={handleExportAllJson}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${theme.chip}`}
            title="Download all poems as a JSON backup file"
          >
            <Download className="w-3.5 h-3.5" />
            Export .json
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${theme.chip}`}
            title="Restore or merge poems from a JSON backup"
          >
            <Upload className="w-3.5 h-3.5" />
            Import .json
          </button>
        </div>
      </aside>

      {/* Main Editor Workspace */}
      <main
        className={`${
          mobileShowEditor ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col h-full min-w-0 ${theme.editor}`}
      >
        {activePoem ? (
          <>
            {/* Editor Header */}
            <header
              className={`px-4 sm:px-8 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${theme.subtleBorder}`}
            >
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setMobileShowEditor(false)}
                  className={`md:hidden p-2 -ml-1 rounded-lg ${theme.chip}`}
                  aria-label="Back to poems"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <button
                  onClick={handleToggleStatus}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border flex items-center gap-1.5 transition-all hover:opacity-85 ${
                    activePoem.status === 'draft'
                      ? theme.draftBadge
                      : theme.doneBadge
                  }`}
                  title="Toggle between Draft and Finished"
                >
                  {activePoem.status === 'finished' && (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {activePoem.status === 'draft' ? 'Draft' : 'Finished'}
                </button>

                <span className={`text-[11px] hidden sm:inline ${theme.muted}`}>
                  {saveState === 'saving' ? 'Saving…' : 'Saved locally'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleCopy}
                  className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors ${theme.chip}`}
                  title="Copy poem to clipboard"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {copied ? 'Copied' : 'Copy'}
                  </span>
                </button>
                <button
                  onClick={() => handleExportSingle('txt')}
                  className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors ${theme.chip}`}
                  title="Download as .txt"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">.txt</span>
                </button>
                <button
                  onClick={() => handleExportSingle('md')}
                  className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors ${theme.chip}`}
                  title="Download as Markdown (.md)"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">.md</span>
                </button>
                <button
                  onClick={() => setDeleteTarget(activePoem)}
                  className={`p-2 rounded-lg text-xs transition-colors hover:bg-red-500/15 hover:text-red-500 ${theme.muted}`}
                  title="Delete poem"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Writing Area */}
            <div className="flex-1 overflow-y-auto px-6 sm:px-12 lg:px-20 py-8">
              <div className="max-w-2xl mx-auto flex flex-col h-full">
                {/* Editable Title */}
                <input
                  type="text"
                  value={draftTitle}
                  onChange={handleTitleChange}
                  placeholder="Untitled Draft"
                  className={`w-full bg-transparent text-2xl sm:text-3xl font-semibold focus:outline-none mb-3 placeholder:opacity-35`}
                  style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                />

                {/* Tags Input */}
                <div className="flex items-center gap-2 mb-6">
                  <Tag className={`w-3.5 h-3.5 shrink-0 ${theme.muted}`} />
                  <input
                    type="text"
                    value={draftTagsInput}
                    onChange={handleTagsChange}
                    placeholder="Add tags (comma separated, e.g. night, rain)"
                    className={`w-full bg-transparent text-xs focus:outline-none placeholder:opacity-50 ${theme.muted}`}
                  />
                </div>

                {/* Poem Textarea */}
                <textarea
                  ref={textareaRef}
                  value={draftContent}
                  onChange={handleContentChange}
                  placeholder={
                    'Write your first two lines…\n\nCome back anytime to continue right where you left off.'
                  }
                  className="flex-1 w-full bg-transparent resize-none focus:outline-none text-lg sm:text-[19px] leading-[1.9] tracking-[0.01em] placeholder:opacity-35 min-h-[320px]"
                  style={{ fontFamily: "'Lora', Georgia, serif" }}
                  spellCheck="true"
                />
              </div>
            </div>

            {/* Editor Footer Stats */}
            <footer
              className={`px-6 sm:px-12 lg:px-20 py-3 border-t flex items-center justify-between text-[11px] ${theme.subtleBorder} ${theme.muted}`}
            >
              <div className="flex items-center gap-4">
                <span>
                  <strong className="font-medium opacity-90">
                    {currentStats.lines}
                  </strong>{' '}
                  {currentStats.lines === 1 ? 'line' : 'lines'}
                </span>
                <span>
                  <strong className="font-medium opacity-90">
                    {currentStats.words}
                  </strong>{' '}
                  {currentStats.words === 1 ? 'word' : 'words'}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="sm:hidden">
                  {saveState === 'saving' ? 'Saving…' : 'Saved'}
                </span>
                <span className="hidden sm:inline opacity-80">
                  Stored locally in your browser
                </span>
              </div>
            </footer>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${
                darkMode ? 'bg-[#211f1c] text-[#dfba8f]' : 'bg-[#EAE3D5] text-[#292524]'
              }`}
            >
              <Feather className="w-5 h-5" />
            </div>
            <h2
              className="text-xl font-medium mb-1.5"
              style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
            >
              A quiet page awaits
            </h2>
            <p className={`text-sm max-w-xs mb-5 ${theme.muted}`}>
              Select a draft from the sidebar or start a fresh two-line idea.
            </p>
            <button
              onClick={handleNewPoem}
              className={`py-2.5 px-5 rounded-xl text-sm font-medium flex items-center gap-2 transition ${theme.accentBtn}`}
            >
              <Plus className="w-4 h-4" />
              New Poem
            </button>
          </div>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div
            className={`w-full max-w-sm rounded-2xl border p-6 shadow-xl ${theme.modal}`}
          >
            <h3
              className="text-lg font-semibold mb-1.5"
              style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
            >
              Delete this poem?
            </h3>
            <p className={`text-xs leading-relaxed mb-5 ${theme.muted}`}>
              “{getDisplayTitle(deleteTarget)}” will be permanently removed from
              this browser’s local storage.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className={`px-4 py-2 rounded-lg text-xs font-medium transition ${theme.chip}`}
              >
                Cancel
              </button>
              <button
                onClick={confirmDeletePoem}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-red-600 hover:bg-red-700 text-white transition"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg border flex items-center gap-2 transition-all ${
            toast.type === 'error'
              ? 'bg-red-600 text-white border-red-500'
              : darkMode
              ? 'bg-[#2b2722] text-[#ece8e1] border-[#3d3730]'
              : 'bg-[#292524] text-[#FAF7F2] border-[#44403C]'
          }`}
        >
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}