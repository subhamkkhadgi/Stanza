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
} from "lucide-react";

const STORAGE_KEY = "poetry_drafts_v1";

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

function countLines(text) {
  if (!text || !text.trim()) return 0;
  return text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
}

function countWords(text) {
  if (!text || !text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}

function loadPoems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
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

  const bodyRef = useRef(null);
  const importRef = useRef(null);
  const toastTimer = useRef(null);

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

  const filteredPoems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return poems
      .filter((p) => (filter === "all" ? true : p.status === filter))
      .filter((p) => {
        if (!q) return true;
        return (
          (p.title || "").toLowerCase().includes(q) ||
          (p.body || "").toLowerCase().includes(q) ||
          (p.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [poems, query, filter]);

  function focusBodyAtEnd() {
    requestAnimationFrame(() => {
      const el = bodyRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
  }

  function createPoem(initialBody = "") {
    const now = Date.now();
    const poem = {
      id: uid(),
      title: "",
      body: initialBody,
      tags: [],
      status: "draft",
      createdAt: now,
      updatedAt: now,
    };
    setPoems((prev) => [poem, ...prev]);
    setActiveId(poem.id);
    setMobileView("editor");
    focusBodyAtEnd();
  }

  function openPoem(id) {
    setActiveId(id);
    setMobileView("editor");
    focusBodyAtEnd();
  }

  function updatePoem(patch) {
    if (!activeId) return;
    setPoems((prev) =>
      prev.map((p) =>
        p.id === activeId ? { ...p, ...patch, updatedAt: Date.now() } : p
      )
    );
  }

  function deletePoem(id) {
    setPoems((prev) => prev.filter((p) => p.id !== id));
    if (activeId === id) {
      setActiveId(null);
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
    const text = poem.title ? `${poem.title}\n\n${poem.body || ""}` : poem.body || "";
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
              map.set(item.id, {
                id: item.id,
                title: item.title || "",
                body: item.body || "",
                tags: Array.isArray(item.tags) ? item.tags : [],
                status: item.status === "finished" ? "finished" : "draft",
                createdAt: item.createdAt || Date.now(),
                updatedAt: item.updatedAt || Date.now(),
              });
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

  const theme = dark
    ? {
        surface: "bg-[#11100F] text-[#E8E2D5]",
        rail: "bg-[#141311] border-[#25221E]",
        rule: "border-[#25221E]",
        muted: "text-[#8A8277]",
        active: "bg-[#1D1B18] border-l-[#C4A47C]",
        hover: "hover:bg-[#191715]",
        button: "border-[#2D2925] hover:border-[#4A433B] hover:bg-[#1B1917]",
      }
    : {
        surface: "bg-[#F7F4EC] text-[#1C1915]",
        rail: "bg-[#F2EDE3] border-[#E2DBD0]",
        rule: "border-[#E2DBD0]",
        muted: "text-[#71695E]",
        active: "bg-[#E9E2D4] border-l-[#8C6A43]",
        hover: "hover:bg-[#EAE3D5]",
        button: "border-[#D7CFC2] hover:border-[#B6AB99] hover:bg-[#E8E1D3]",
      };

  return (
    <div
      className={`min-h-dvh ${theme.surface} transition-colors duration-300 ease-out flex flex-col md:flex-row selection:bg-[#A67C52]/25`}
    >
      {/* Index Rail */}
      <aside
        className={`${
          mobileView === "editor" ? "hidden md:flex" : "flex"
        } flex-1 md:flex-none w-full md:w-80 lg:w-[23rem] shrink-0 flex-col md:border-r ${theme.rail} transition-colors duration-300 ease-out`}
      >
        <div className={`px-6 pt-8 pb-5 border-b ${theme.rule}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-serif text-[1.85rem] tracking-[-0.02em] leading-none">
                Stanza
              </h1>
              <p className={`font-serif italic text-xs mt-2 ${theme.muted}`}>
                notebook &amp; fragments
              </p>
            </div>
            <div className="flex items-center gap-1.5">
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
              placeholder="Search titles, lines, tags"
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
                className={`pb-1.5 border-b transition-all duration-200 ${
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
              const firstLine = (poem.body || "").split(/\r?\n/).find((l) => l.trim());
              return (
                <button
                  key={poem.id}
                  onClick={() => openPoem(poem.id)}
                  className={`w-full text-left px-6 py-4 border-b border-l-2 ${theme.rule} transition-all duration-200 ${
                    isActive
                      ? theme.active
                      : `border-l-transparent ${theme.hover}`
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-serif italic text-[15px] truncate">
                      {poem.title || firstLine || "Untitled"}
                    </span>
                    <span className={`text-[11px] shrink-0 tabular-nums ${theme.muted}`}>
                      {formatTime(poem.updatedAt)}
                    </span>
                  </div>
                  {firstLine && (
                    <p className={`text-xs truncate mt-1 ${theme.muted}`}>{firstLine}</p>
                  )}
                  <div className={`mt-2 flex items-center gap-2 text-[11px] ${theme.muted}`}>
                    <span>{poem.status === "finished" ? "Kept" : "Draft"}</span>
                    <span>/</span>
                    <span className="tabular-nums">{countLines(poem.body)} lines</span>
                    {poem.tags?.length > 0 && (
                      <>
                        <span>/</span>
                        <span className="truncate">{poem.tags.join(", ")}</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div
          className={`px-6 py-4 pb-6 md:pb-4 border-t ${theme.rule} flex items-center justify-between text-xs ${theme.muted}`}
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
              className={`px-6 md:px-12 py-3.5 border-b ${theme.rule} flex items-center justify-between gap-4 transition-colors duration-300`}
            >
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setMobileView("list")}
                  className={`md:hidden p-1.5 ${theme.muted} hover:opacity-80 transition-opacity`}
                  aria-label="Back to index"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    updatePoem({
                      status: activePoem.status === "finished" ? "draft" : "finished",
                    })
                  }
                  className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 border rounded-sm ${theme.button} transition-all duration-200`}
                >
                  {activePoem.status === "finished" && <Check className="w-3 h-3" />}
                  {activePoem.status === "finished" ? "Kept" : "Draft"}
                </button>
                <span
                  className={`text-xs transition-opacity duration-300 ${theme.muted} ${
                    savedToast ? "opacity-100" : "opacity-60"
                  }`}
                >
                  {savedToast ? "Saved" : "Local"}
                </span>
              </div>

              <div className={`flex items-center gap-1 text-xs ${theme.muted}`}>
                <button
                  onClick={() => copyPoem(activePoem)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm ${theme.hover} transition-colors duration-200`}
                  title="Copy"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  onClick={() => exportTxt(activePoem)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm ${theme.hover} transition-colors duration-200`}
                  title="Export plain text"
                >
                  <FileText className="w-3.5 h-3.5" />
                  .txt
                </button>
                <button
                  onClick={() => exportMd(activePoem)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm ${theme.hover} transition-colors duration-200`}
                  title="Export Markdown"
                >
                  <Download className="w-3.5 h-3.5" />
                  .md
                </button>
                <button
                  onClick={() => deletePoem(activePoem.id)}
                  className={`p-1.5 rounded-sm ${theme.hover} transition-colors duration-200`}
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-6 md:px-16 py-12">
              <div
                key={activePoem.id}
                className="max-w-[38rem] mx-auto transition-opacity duration-300"
              >
                <input
                  value={activePoem.title}
                  onChange={(e) => updatePoem({ title: e.target.value })}
                  placeholder="Untitled"
                  className="w-full bg-transparent font-serif italic text-[2rem] tracking-[-0.015em] focus:outline-none placeholder:opacity-30"
                />

                <div className={`mt-3.5 flex items-center gap-2 text-xs ${theme.muted}`}>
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

                <textarea
                  ref={bodyRef}
                  value={activePoem.body}
                  onChange={(e) => updatePoem({ body: e.target.value })}
                  placeholder="Begin..."
                  rows={20}
                  className="mt-7 w-full bg-transparent font-serif text-[1.125rem] leading-[2.05] tracking-[0.005em] resize-none focus:outline-none placeholder:opacity-25"
                />
              </div>
            </div>

            <footer
              className={`px-6 md:px-12 py-3 border-t ${theme.rule} flex items-center justify-between text-xs tabular-nums ${theme.muted}`}
            >
              <div className="flex gap-5">
                <span>{countLines(activePoem.body)} lines</span>
                <span>{countWords(activePoem.body)} words</span>
              </div>
              <span>Browser storage</span>
            </footer>
          </>
        ) : (
          <div
            className={`flex-1 flex flex-col items-center justify-center px-6 text-center ${theme.muted}`}
          >
            <Feather className="w-5 h-5 mb-3 opacity-45" />
            <p className="font-serif italic text-lg">Select a draft or open a new sheet.</p>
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