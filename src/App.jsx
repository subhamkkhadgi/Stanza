import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Feather,
  Plus,
  Search,
  Download,
  Upload,
  Trash2,
  ArrowLeft,
  Tag,
  X,
  Check,
  Moon,
  Sun,
  Copy,
  FileText,
  History,
  Focus,
  BookOpen,
  ListOrdered,
  Ruler,
  Camera,
  RotateCcw,
  MoreHorizontal,
} from "lucide-react";

const STORAGE_KEY = "poetry_drafts_v1";
const MAX_SNAPSHOTS = 12;

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const diff = Date.now() - ts;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatSnapshotTime(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function countLines(text) {
  if (!text || !text.trim()) return 0;
  return text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
}

function countWords(text) {
  if (!text || !text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}

function estimateWordSyllables(word) {
  const clean = word.toLowerCase().replace(/[^a-z']/g, "");
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  let s = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  const matches = s.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

function estimateLineSyllables(line) {
  if (!line || !line.trim()) return 0;
  return line
    .trim()
    .split(/\s+/)
    .reduce((acc, w) => acc + estimateWordSyllables(w), 0);
}

function getLineAtCaret(text, caretPos) {
  const safeText = text || "";
  const pos = Math.max(0, Math.min(caretPos ?? safeText.length, safeText.length));
  const before = safeText.slice(0, pos);
  const lines = before.split(/\r?\n/);
  const lineIndex = lines.length - 1;
  const fullLines = safeText.split(/\r?\n/);
  return {
    lineNumber: lineIndex + 1,
    text: fullLines[lineIndex] ?? "",
  };
}

function normalizePoem(item) {
  return {
    id: item.id || uid(),
    title: item.title || "",
    body: item.body || "",
    notes: item.notes || "",
    tags: Array.isArray(item.tags) ? item.tags : [],
    status: item.status === "finished" ? "finished" : "draft",
    snapshots: Array.isArray(item.snapshots)
      ? item.snapshots.slice(0, MAX_SNAPSHOTS)
      : [],
    createdAt: item.createdAt || Date.now(),
    updatedAt: item.updatedAt || Date.now(),
  };
}

function loadPoems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizePoem) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [poems, setPoems] = useState(loadPoems);
  const [activeId, setActiveId] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all"); // all | draft | finished
  const [dark, setDark] = useState(true);
  const [savedToast, setSavedToast] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mobileView, setMobileView] = useState("list"); // list | editor

  // Craft & workbench toggles
  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [showMeasureGuide, setShowMeasureGuide] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [centerActiveLine, setCenterActiveLine] = useState(true);
  const [isTyping, setIsTyping] = useState(false);
  const [drawer, setDrawer] = useState(null); // null | "notes" | "history"
  const [moreOpen, setMoreOpen] = useState(false);
  const [caretPos, setCaretPos] = useState(0);
  const [selectedSnapId, setSelectedSnapId] = useState(null);

  const bodyRef = useRef(null);
  const sheetScrollRef = useRef(null);
  const importRef = useRef(null);
  const toastTimer = useRef(null);
  const typingTimer = useRef(null);
  const lastSnapBodyRef = useRef("");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(poems));
      setSavedToast(true);
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setSavedToast(false), 1200);
    } catch {
      // Storage full or unavailable
    }
  }, [poems]);

  const activePoem = useMemo(
    () => poems.find((p) => p.id === activeId) || null,
    [poems, activeId]
  );

  useEffect(() => {
    if (!activePoem) {
      lastSnapBodyRef.current = "";
      setSelectedSnapId(null);
      return;
    }
    const latest = activePoem.snapshots?.[0];
    lastSnapBodyRef.current = latest ? latest.body : activePoem.body || "";
    setSelectedSnapId(latest ? latest.id : null);
  }, [activeId]);

  const filteredPoems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return poems
      .filter((p) => (filter === "all" ? true : p.status === filter))
      .filter((p) => {
        if (!q) return true;
        return (
          (p.title || "").toLowerCase().includes(q) ||
          (p.body || "").toLowerCase().includes(q) ||
          (p.notes || "").toLowerCase().includes(q) ||
          (p.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [poems, query, filter]);

  function softCenterCaret() {
    if (!focusMode || !centerActiveLine) return;
    const scroller = sheetScrollRef.current;
    const textarea = bodyRef.current;
    if (!scroller || !textarea) return;
    const { lineNumber } = getLineAtCaret(textarea.value, textarea.selectionStart);
    const lineHeightPx = 37;
    const targetTop = Math.max(
      0,
      textarea.offsetTop + lineNumber * lineHeightPx - scroller.clientHeight * 0.42
    );
    scroller.scrollTo({ top: targetTop, behavior: "smooth" });
  }

  function focusBodyAtEnd() {
    requestAnimationFrame(() => {
      const el = bodyRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
      setCaretPos(len);
    });
  }

  function createPoem(initialBody = "") {
    const now = Date.now();
    const poem = normalizePoem({
      id: uid(),
      title: "",
      body: initialBody,
      notes: "",
      tags: [],
      status: "draft",
      snapshots: [],
      createdAt: now,
      updatedAt: now,
    });
    setPoems((prev) => [poem, ...prev]);
    setActiveId(poem.id);
    setMobileView("editor");
    setDrawer(null);
    setMoreOpen(false);
    focusBodyAtEnd();
  }

  function openPoem(id) {
    setActiveId(id);
    setMobileView("editor");
    setDrawer(null);
    setMoreOpen(false);
    focusBodyAtEnd();
  }

  function updatePoem(patch, targetId = activeId) {
    if (!targetId) return;
    setPoems((prev) =>
      prev.map((p) =>
        p.id === targetId ? { ...p, ...patch, updatedAt: Date.now() } : p
      )
    );
  }

  function recordSnapshot(reason = "Manual") {
    if (!activePoem) return;
    const body = activePoem.body || "";
    if (!body.trim()) return;
    const latest = activePoem.snapshots?.[0];
    if (reason === "Auto" && latest && latest.body === body) return;

    const snap = {
      id: uid(),
      title: activePoem.title || "",
      body,
      reason,
      createdAt: Date.now(),
    };
    const nextSnapshots = [snap, ...(activePoem.snapshots || [])].slice(
      0,
      MAX_SNAPSHOTS
    );
    lastSnapBodyRef.current = body;
    setSelectedSnapId(snap.id);
    updatePoem({ snapshots: nextSnapshots }, activePoem.id);
  }

  function restoreSnapshot(snap) {
    if (!activePoem || !snap) return;
    const currentAsSnap =
      (activePoem.body || "").trim() && activePoem.body !== snap.body
        ? [
            {
              id: uid(),
              title: activePoem.title || "",
              body: activePoem.body || "",
              reason: "Before restore",
              createdAt: Date.now(),
            },
          ]
        : [];
    const nextSnapshots = [...currentAsSnap, ...(activePoem.snapshots || [])].slice(
      0,
      MAX_SNAPSHOTS
    );
    updatePoem(
      {
        title: snap.title ?? activePoem.title,
        body: snap.body,
        snapshots: nextSnapshots,
      },
      activePoem.id
    );
    lastSnapBodyRef.current = snap.body;
    setDrawer(null);
    setMoreOpen(false);
    focusBodyAtEnd();
  }

  function handleBodyChange(e) {
    const val = e.target.value;
    setCaretPos(e.target.selectionStart ?? val.length);
    setIsTyping(true);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setIsTyping(false), 900);
    updatePoem({ body: val });
    softCenterCaret();
  }

  function handleBodyBlur() {
    setIsTyping(false);
    if (!activePoem) return;
    const body = activePoem.body || "";
    if (body.trim() && body !== lastSnapBodyRef.current) {
      recordSnapshot("Auto");
    }
  }

  function deletePoem(id) {
    setPoems((prev) => prev.filter((p) => p.id !== id));
    if (activeId === id) {
      setActiveId(null);
      setDrawer(null);
      setMoreOpen(false);
      setMobileView("list");
    }
  }

  function downloadFile(filename, content, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function slugTitle(poem) {
    return (poem.title || "untitled")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function exportJson() {
    downloadFile(
      `stanza-folio-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(poems, null, 2),
      "application/json"
    );
  }

  function exportTxt(poem) {
    const header = poem.title ? `${poem.title}\n\n` : "";
    downloadFile(`${slugTitle(poem)}.txt`, `${header}${poem.body || ""}`);
  }

  function exportMd(poem) {
    const header = poem.title ? `# ${poem.title}\n\n` : "";
    const tags =
      poem.tags && poem.tags.length
        ? `\n\n---\n${poem.tags.map((t) => `#${t}`).join(" ")}`
        : "";
    downloadFile(
      `${slugTitle(poem)}.md`,
      `${header}${poem.body || ""}${tags}`,
      "text/markdown;charset=utf-8"
    );
  }

  async function copyPoem(poem) {
    const text = poem.title
      ? `${poem.title}\n\n${poem.body || ""}`
      : poem.body || "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked
    }
  }

  function handleImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result || "[]"));
        if (!Array.isArray(imported)) return;
        setPoems((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const item of imported) {
            if (item && item.id) {
              map.set(item.id, normalizePoem(item));
            }
          }
          return Array.from(map.values());
        });
      } catch {
        // Invalid JSON
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  const tagsText = activePoem ? (activePoem.tags || []).join(", ") : "";
  const counts = useMemo(
    () => ({
      all: poems.length,
      draft: poems.filter((p) => p.status !== "finished").length,
      finished: poems.filter((p) => p.status === "finished").length,
    }),
    [poems]
  );

  const lineInfo = useMemo(
    () => getLineAtCaret(activePoem?.body || "", caretPos),
    [activePoem?.body, caretPos]
  );
  const currentLineSyllables = useMemo(
    () => estimateLineSyllables(lineInfo.text),
    [lineInfo.text]
  );

  const bodyLines = useMemo(() => {
    const rawLines = (activePoem?.body || "").split(/\r?\n/);
    return rawLines.length ? rawLines : [""];
  }, [activePoem?.body]);

  const selectedSnapshot = useMemo(() => {
    const list = activePoem?.snapshots || [];
    return list.find((s) => s.id === selectedSnapId) || list[0] || null;
  }, [activePoem?.snapshots, selectedSnapId]);

  const dimChrome = focusMode && isTyping;

  const theme = dark
    ? {
        surface: "bg-[#11100F] text-[#E8E2D5]",
        rail: "bg-[#141311] border-[#25221E]",
        drawer: "bg-[#151412] border-[#25221E]",
        rule: "border-[#25221E]",
        muted: "text-[#8A8277]",
        active: "bg-[#1D1B18] border-l-[#C4A47C]",
        hover: "hover:bg-[#191715]",
        button: "border-[#2D2925] hover:border-[#4A433B] hover:bg-[#1B1917]",
        activeBtn: "border-[#C4A47C]/60 bg-[#201D19] text-[#E8E2D5]",
        guide: "border-[#C4A47C]/15",
      }
    : {
        surface: "bg-[#F7F4EC] text-[#1C1915]",
        rail: "bg-[#F2EDE3] border-[#E2DBD0]",
        drawer: "bg-[#F3EEE4] border-[#E2DBD0]",
        rule: "border-[#E2DBD0]",
        muted: "text-[#71695E]",
        active: "bg-[#E9E2D4] border-l-[#8C6A43]",
        hover: "hover:bg-[#EAE3D5]",
        button: "border-[#D7CFC2] hover:border-[#B6AB99] hover:bg-[#E8E1D3]",
        activeBtn: "border-[#8C6A43]/60 bg-[#E8E1D3] text-[#1C1915]",
        guide: "border-[#8C6A43]/15",
      };

  return (
    <div
      className={`min-h-dvh ${theme.surface} transition-colors duration-300 ease-out flex flex-col md:flex-row selection:bg-[#A67C52]/25`}
    >
      {/* Index Rail */}
      <aside
        className={`${
          mobileView === "editor" ? "hidden md:flex" : "flex"
        } flex-1 md:flex-none w-full md:w-80 lg:w-[22.5rem] shrink-0 flex-col md:border-r ${theme.rail} transition-all duration-500 ease-out ${
          dimChrome ? "md:opacity-25 hover:opacity-100" : "opacity-100"
        }`}
      >
        <div className={`px-5 sm:px-6 pt-7 pb-5 border-b ${theme.rule}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-serif text-[1.85rem] tracking-[-0.02em] leading-none">
                Stanza
              </h1>
              <p className={`font-serif italic text-xs mt-2 ${theme.muted}`}>
                notebook &amp; fragments
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setDark((d) => !d)}
                title={dark ? "Switch to light sheet" : "Switch to dark sheet"}
                className={`p-2 rounded-sm ${theme.muted} ${theme.hover} transition-colors duration-200`}
              >
                {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={() => createPoem("")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border rounded-sm ${theme.button} transition-all duration-200`}
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>
          </div>

          <div className="mt-5 relative">
            <Search
              className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${theme.muted}`}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles, lines, notes, tags"
              className={`w-full pl-8 pr-3 py-2 text-xs bg-transparent border ${theme.rule} rounded-sm focus:outline-none focus:border-current/40 transition-colors duration-200`}
            />
          </div>

          <div className="mt-4 flex items-center gap-5 text-xs">
            {[
              ["all", `All ${counts.all}`],
              ["draft", `Drafts ${counts.draft}`],
              ["finished", `Kept ${counts.finished}`],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`pb-1.5 border-b shrink-0 transition-all duration-200 ${
                  filter === key
                    ? "border-current opacity-100"
                    : `border-transparent ${theme.muted} hover:opacity-80`
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col">
          {filteredPoems.length === 0 ? (
            <div
              className={`flex-1 flex flex-col items-center justify-center px-6 py-16 text-center ${theme.muted}`}
            >
              <Feather className="w-4 h-4 mb-3 opacity-45" />
              <p className="font-serif italic text-base">An empty leaf.</p>
              <button
                onClick={() => createPoem("")}
                className={`mt-5 px-4 py-2 text-xs border rounded-sm ${theme.button} transition-all duration-200`}
              >
                Begin a draft
              </button>
            </div>
          ) : (
            filteredPoems.map((poem) => {
              const isActive = poem.id === activeId;
              const firstLine = (poem.body || "")
                .split(/\r?\n/)
                .find((l) => l.trim());
              return (
                <button
                  key={poem.id}
                  onClick={() => openPoem(poem.id)}
                  className={`w-full text-left px-5 sm:px-6 py-4 border-b border-l-2 ${theme.rule} transition-all duration-200 ${
                    isActive ? theme.active : `border-l-transparent ${theme.hover}`
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-serif italic text-[15px] truncate">
                      {poem.title || firstLine || "Untitled"}
                    </span>
                    <span
                      className={`text-[11px] shrink-0 tabular-nums ${theme.muted}`}
                    >
                      {formatTime(poem.updatedAt)}
                    </span>
                  </div>
                  {firstLine && (
                    <p className={`text-xs truncate mt-1 ${theme.muted}`}>
                      {firstLine}
                    </p>
                  )}
                  <div
                    className={`mt-2 flex items-center gap-2 text-[11px] ${theme.muted}`}
                  >
                    <span>{poem.status === "finished" ? "Kept" : "Draft"}</span>
                    <span>/</span>
                    <span className="tabular-nums">
                      {countLines(poem.body)} lines
                    </span>
                    {poem.snapshots?.length > 0 && (
                      <>
                        <span>/</span>
                        <span className="tabular-nums">
                          {poem.snapshots.length} snaps
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div
          className={`px-5 sm:px-6 py-4 pb-6 md:pb-4 border-t ${theme.rule} flex items-center justify-between text-xs ${theme.muted}`}
        >
          <button
            onClick={exportJson}
            className="inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity"
          >
            <Download className="w-3.5 h-3.5" />
            Export .json
          </button>
          <button
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
        </div>
      </aside>

      {/* Writing Sheet */}
      <main
        className={`${
          mobileView === "list" ? "hidden md:flex" : "flex"
        } flex-1 flex-col min-w-0`}
      >
        {activePoem ? (
          <>
            <header
              className={`relative px-4 sm:px-6 lg:px-8 py-3 border-b ${theme.rule} flex items-center justify-between gap-2 transition-all duration-500 ${
                dimChrome ? "opacity-25 hover:opacity-100" : "opacity-100"
              }`}
            >
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    setDrawer(null);
                    setMoreOpen(false);
                    setMobileView("list");
                  }}
                  className={`md:hidden p-1.5 ${theme.muted} hover:opacity-80 transition-opacity`}
                  aria-label="Back to index"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    updatePoem({
                      status:
                        activePoem.status === "finished" ? "draft" : "finished",
                    })
                  }
                  className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 border rounded-sm ${theme.button} transition-all duration-200`}
                >
                  {activePoem.status === "finished" && (
                    <Check className="w-3 h-3" />
                  )}
                  {activePoem.status === "finished" ? "Kept" : "Draft"}
                </button>
                <span
                  className={`hidden sm:inline text-xs transition-opacity duration-300 ${theme.muted} ${
                    savedToast ? "opacity-100" : "opacity-60"
                  }`}
                >
                  {savedToast ? "Saved" : "Local"}
                </span>
              </div>

              <div className={`flex items-center gap-1 text-xs shrink-0 ${theme.muted}`}>
                {/* Desktop-only craft helpers */}
                <div className="hidden md:flex items-center gap-1">
                  <button
                    onClick={() => setShowLineNumbers((v) => !v)}
                    className={`p-1.5 rounded-sm border transition-colors ${
                      showLineNumbers
                        ? theme.activeBtn
                        : `border-transparent ${theme.hover}`
                    }`}
                    title="Toggle line numbers"
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setShowMeasureGuide((v) => !v)}
                    className={`p-1.5 rounded-sm border transition-colors ${
                      showMeasureGuide
                        ? theme.activeBtn
                        : `border-transparent ${theme.hover}`
                    }`}
                    title="Toggle ~62-char line-length guide"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setFocusMode((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-sm border transition-colors ${
                      focusMode
                        ? theme.activeBtn
                        : `border-transparent ${theme.hover}`
                    }`}
                    title="Typewriter / focus mode"
                  >
                    <Focus className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Focus</span>
                  </button>
                  <span className="mx-0.5 h-4 w-px bg-current/15" />
                </div>

                {/* Core actions */}
                <button
                  onClick={() => {
                    setMoreOpen(false);
                    setDrawer((d) => (d === "notes" ? null : "notes"));
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-sm border transition-colors ${
                    drawer === "notes"
                      ? theme.activeBtn
                      : `border-transparent ${theme.hover}`
                  }`}
                  title="Marginalia / draft notes"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Notes</span>
                </button>
                <button
                  onClick={() => {
                    setMoreOpen(false);
                    setDrawer((d) => (d === "history" ? null : "history"));
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-sm border transition-colors ${
                    drawer === "history"
                      ? theme.activeBtn
                      : `border-transparent ${theme.hover}`
                  }`}
                  title="Revision snapshots"
                >
                  <History className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {activePoem.snapshots?.length || 0}
                  </span>
                </button>
                <button
                  onClick={() => copyPoem(activePoem)}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-sm ${theme.hover} transition-colors`}
                  title="Copy poem"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {copied ? "Copied" : "Copy"}
                  </span>
                </button>

                {/* Desktop-only snap, exports, delete */}
                <div className="hidden md:flex items-center gap-1">
                  <span className="mx-0.5 h-4 w-px bg-current/15" />
                  <button
                    onClick={() => recordSnapshot("Manual")}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-sm ${theme.hover} transition-colors`}
                    title="Save snapshot now"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Snap</span>
                  </button>
                  <button
                    onClick={() => exportTxt(activePoem)}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-sm ${theme.hover} transition-colors`}
                    title="Export plain text"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>.txt</span>
                  </button>
                  <button
                    onClick={() => exportMd(activePoem)}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-sm ${theme.hover} transition-colors`}
                    title="Export Markdown"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                  <button
                    onClick={() => deletePoem(activePoem.id)}
                    className={`p-1.5 rounded-sm ${theme.hover} transition-colors`}
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Mobile overflow menu */}
                <button
                  onClick={() => setMoreOpen((o) => !o)}
                  className={`md:hidden p-1.5 rounded-sm border transition-colors ${
                    moreOpen
                      ? theme.activeBtn
                      : `border-transparent ${theme.hover}`
                  }`}
                  aria-label="More actions"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {moreOpen && (
                <div
                  className={`md:hidden absolute right-4 top-full mt-2 z-40 w-52 rounded-sm border ${theme.drawer} p-1.5 text-xs flex flex-col gap-0.5 shadow-lg`}
                >
                  <button
                    onClick={() => {
                      setShowLineNumbers((v) => !v);
                      setMoreOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-sm ${theme.hover}`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <ListOrdered className="w-3.5 h-3.5" />
                      Line numbers
                    </span>
                    <span className={theme.muted}>
                      {showLineNumbers ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      setShowMeasureGuide((v) => !v);
                      setMoreOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-sm ${theme.hover}`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Ruler className="w-3.5 h-3.5" />
                      62ch guide
                    </span>
                    <span className={theme.muted}>
                      {showMeasureGuide ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      setFocusMode((v) => !v);
                      setMoreOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-sm ${theme.hover}`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Focus className="w-3.5 h-3.5" />
                      Focus mode
                    </span>
                    <span className={theme.muted}>
                      {focusMode ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      recordSnapshot("Manual");
                      setMoreOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-sm ${theme.hover}`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Save snapshot
                  </button>
                  <div className={`my-1 border-t ${theme.rule}`} />
                  <button
                    onClick={() => {
                      exportTxt(activePoem);
                      setMoreOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-sm ${theme.hover}`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Export .txt
                  </button>
                  <button
                    onClick={() => {
                      exportMd(activePoem);
                      setMoreOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-sm ${theme.hover}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export .md
                  </button>
                  <div className={`my-1 border-t ${theme.rule}`} />
                  <button
                    onClick={() => {
                      setMoreOpen(false);
                      deletePoem(activePoem.id);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-sm ${theme.hover}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete draft
                  </button>
                </div>
              )}
            </header>

            <div className="flex-1 flex min-h-0 overflow-hidden relative">
              {/* Editor Column */}
              <div
                ref={sheetScrollRef}
                className="flex-1 overflow-y-auto px-5 sm:px-10 lg:px-14 py-8 sm:py-12"
              >
                <div
                  key={activePoem.id}
                  className="max-w-[42rem] mx-auto transition-opacity duration-300"
                >
                  <input
                    value={activePoem.title}
                    onChange={(e) => updatePoem({ title: e.target.value })}
                    placeholder="Untitled"
                    className="w-full bg-transparent font-serif italic text-[1.85rem] sm:text-[2rem] tracking-[-0.015em] focus:outline-none placeholder:opacity-30"
                  />

                  <div
                    className={`mt-3.5 flex items-center gap-2 text-xs ${theme.muted}`}
                  >
                    <Tag className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <input
                      value={tagsText}
                      onChange={(e) =>
                        updatePoem({
                          tags: e.target.value
                            .split(",")
                            .map((t) => t.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="Add tags"
                      className="w-full bg-transparent focus:outline-none placeholder:opacity-50"
                    />
                    {activePoem.tags?.length > 0 && (
                      <button
                        onClick={() => updatePoem({ tags: [] })}
                        title="Clear tags"
                        className="hover:opacity-80 transition-opacity"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className={`mt-6 border-t ${theme.rule}`} />

                  <div className="relative mt-7 flex">
                    {showLineNumbers && (
                      <div
                        aria-hidden="true"
                        className={`select-none pr-3 sm:pr-4 pt-[2px] text-right font-mono text-[11px] leading-[37px] tabular-nums shrink-0 ${theme.muted} opacity-55`}
                      >
                        {bodyLines.map((_, idx) => (
                          <div
                            key={idx}
                            className={
                              idx + 1 === lineInfo.lineNumber
                                ? "opacity-100 font-medium"
                                : ""
                            }
                          >
                            {idx + 1}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="relative flex-1 min-w-0">
                      {showMeasureGuide && (
                        <div
                          aria-hidden="true"
                          style={{ left: "62ch" }}
                          className={`pointer-events-none hidden sm:block absolute top-0 bottom-0 border-l border-dashed ${theme.guide}`}
                        />
                      )}

                      <textarea
                        ref={bodyRef}
                        value={activePoem.body}
                        onChange={handleBodyChange}
                        onBlur={handleBodyBlur}
                        onClick={(e) => {
                          setCaretPos(e.currentTarget.selectionStart ?? 0);
                          softCenterCaret();
                        }}
                        onKeyUp={(e) => {
                          setCaretPos(e.currentTarget.selectionStart ?? 0);
                        }}
                        placeholder="Begin..."
                        rows={22}
                        className="w-full bg-transparent font-serif text-[1.125rem] leading-[2.05] tracking-[0.005em] resize-none focus:outline-none placeholder:opacity-25"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Marginalia / Revision History Drawer */}
              {drawer && (
                <aside
                  className={`fixed inset-0 z-30 sm:static sm:z-auto w-full sm:w-80 lg:w-96 shrink-0 sm:border-l ${theme.drawer} flex flex-col overflow-hidden`}
                >
                  <div
                    className={`px-5 py-4 pt-6 sm:pt-4 border-b ${theme.rule} flex items-center justify-between gap-3 shrink-0`}
                  >
                    <span className="text-xs tracking-[0.12em] uppercase opacity-80">
                      {drawer === "notes" ? "Marginalia" : "Snapshots"}
                    </span>
                    <button
                      onClick={() => setDrawer(null)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-sm border ${theme.button}`}
                      aria-label="Close drawer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span className="sm:hidden">Done</span>
                    </button>
                  </div>

                  {drawer === "notes" ? (
                    <div className="flex-1 p-5 pb-8 sm:pb-5 flex flex-col min-h-0">
                      <p className={`text-xs leading-relaxed mb-4 ${theme.muted}`}>
                        Rhymes, imagery, or revision notes. Excluded from .txt
                        and .md exports.
                      </p>
                      <textarea
                        value={activePoem.notes || ""}
                        onChange={(e) => updatePoem({ notes: e.target.value })}
                        placeholder="Jot notes in the margin..."
                        className="flex-1 w-full bg-transparent font-serif text-[15px] leading-relaxed resize-none focus:outline-none placeholder:opacity-35"
                      />
                    </div>
                  ) : (
                    <div className="flex-1 overflow-y-auto pb-8 sm:pb-4 flex flex-col">
                      <div className={`p-4 border-b ${theme.rule} shrink-0`}>
                        <button
                          onClick={() => recordSnapshot("Manual")}
                          className={`w-full py-2.5 px-3 text-xs border rounded-sm ${theme.button} inline-flex items-center justify-center gap-1.5`}
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Save current snapshot
                        </button>
                      </div>

                      {(activePoem.snapshots || []).length === 0 ? (
                        <div
                          className={`px-5 py-12 text-center text-xs ${theme.muted}`}
                        >
                          No checkpoints yet. Snapshots save automatically on blur
                          or on demand.
                        </div>
                      ) : (
                        <>
                          <div className="divide-y divide-current/10 max-h-[45dvh] sm:max-h-72 overflow-y-auto shrink-0">
                            {activePoem.snapshots.map((snap) => {
                              const isSelected = selectedSnapshot?.id === snap.id;
                              return (
                                <button
                                  key={snap.id}
                                  onClick={() => setSelectedSnapId(snap.id)}
                                  className={`w-full text-left px-5 py-3.5 text-xs transition-colors ${
                                    isSelected ? theme.active : theme.hover
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="tabular-nums font-medium shrink-0">
                                      {formatSnapshotTime(snap.createdAt)}
                                    </span>
                                    <span className={`truncate ${theme.muted}`}>
                                      {snap.reason}
                                    </span>
                                  </div>
                                  <p
                                    className={`mt-1 tabular-nums ${theme.muted}`}
                                  >
                                    {countLines(snap.body)} lines ·{" "}
                                    {countWords(snap.body)} words
                                  </p>
                                </button>
                              );
                            })}
                          </div>

                          {selectedSnapshot && (
                            <div
                              className={`p-5 border-t ${theme.rule} flex-1 flex flex-col min-h-0`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 shrink-0">
                                <span
                                  className={`text-[11px] uppercase tracking-wider ${theme.muted}`}
                                >
                                  Preview
                                </span>
                                <button
                                  onClick={() =>
                                    restoreSnapshot(selectedSnapshot)
                                  }
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border rounded-sm shrink-0 ${theme.button}`}
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  Restore
                                </button>
                              </div>
                              <pre className="whitespace-pre-wrap break-words font-serif text-sm leading-relaxed opacity-90 overflow-y-auto">
                                {selectedSnapshot.body}
                              </pre>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </aside>
              )}
            </div>

            <footer
              className={`px-4 sm:px-6 lg:px-8 py-3 border-t ${theme.rule} flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums ${theme.muted} transition-all duration-500 ${
                dimChrome ? "opacity-25 hover:opacity-100" : "opacity-100"
              }`}
            >
              <div className="flex flex-wrap items-center gap-4">
                <span>{countLines(activePoem.body)} lines</span>
                <span>{countWords(activePoem.body)} words</span>
                <span title="Heuristic syllable estimate for the current line">
                  L{lineInfo.lineNumber}: ~{currentLineSyllables} syl
                </span>
                {focusMode && centerActiveLine && (
                  <button
                    onClick={() => setCenterActiveLine((v) => !v)}
                    className="underline underline-offset-4 hover:opacity-80"
                  >
                    Centering on
                  </button>
                )}
              </div>
              <span>
                {showMeasureGuide ? "62ch guide · " : ""}Browser storage
              </span>
            </footer>
          </>
        ) : (
          <div
            className={`flex-1 flex flex-col items-center justify-center px-6 text-center ${theme.muted}`}
          >
            <Feather className="w-5 h-5 mb-3 opacity-45" />
            <p className="font-serif italic text-lg">
              Select a draft or open a new sheet.
            </p>
            <button
              onClick={() => createPoem("")}
              className={`mt-5 px-4 py-2 text-xs border rounded-sm ${theme.button} transition-all duration-200`}
            >
              New draft
            </button>
          </div>
        )}
      </main>
    </div>
  );
}