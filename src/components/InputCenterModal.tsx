import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  FileInput,
  FolderOpen,
  Globe,
  History,
  Info,
  ListOrdered,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  X,
  XCircle
} from 'lucide-react';
import { classifyTextInput } from '../input/adapters/TextAdapter';
import { parseSubtitle } from '../input/adapters/SubtitleAdapter';
import { validateInputUrl } from '../input/adapters/UrlAdapter';
import { globalInputQueue } from '../input/core/InputQueue';
import { routeInput } from '../input/core/InputRouter';
import type { DetectedFileInfo, ImportHistoryEntry, InputQueueTask } from '../input/core/InputTypes';
import { DuplicateDetector } from '../input/services/DuplicateDetector';
import { inspectFileInfo } from '../input/services/FileInspector';
import { ImportHistory } from '../input/services/ImportHistory';
import { SUPPORTED_FORMATS } from '../input/services/MimeDetector';
import { ProjectSchema, SceneJsonBundleSchema } from '../schema/project';
import { formatBytes } from '../services/exportEstimator';
import { probeInBrowser, toPlayableUrl } from '../services/media';
import { useEditorStore } from '../store/useEditorStore';

type CenterTab = 'import' | 'paste' | 'url' | 'queue' | 'history' | 'formats';

const dupDetector = new DuplicateDetector();

export const InputCenterModal: React.FC<{
  onClose: () => void;
  initialTab?: CenterTab;
  initialFiles?: { name: string; path?: string; src?: string; sizeBytes?: number; magicBytes?: number[]; file?: File }[];
  onStatus?: (msg: string) => void;
}> = ({ onClose, initialTab = 'import', initialFiles, onStatus }) => {
  const [tab, setTab] = useState<CenterTab>(initialTab);
  const [previewItems, setPreviewItems] = useState<(DetectedFileInfo & { file?: File; selected: boolean })[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlProbe, setUrlProbe] = useState<{ ok: boolean; status?: number; contentType?: string; contentLength?: number; error?: string; finalUrl?: string } | null>(null);
  const [dlProgress, setDlProgress] = useState<{ received: number; totalBytes: number } | null>(null);
  const [queueTasks, setQueueTasks] = useState<InputQueueTask[]>([]);
  const [paused, setPaused] = useState(false);
  const [history, setHistory] = useState<ImportHistoryEntry[]>([]);
  const [msg, setMsg] = useState('');

  const { addAssets, importCaptions, importSceneJson, loadProject, buildSmartScriptPlan } = useEditorStore();

  useEffect(() => {
    const unsubQ = globalInputQueue.subscribe((tasks) => {
      setQueueTasks(tasks);
      setPaused(globalInputQueue.isPaused());
    });
    setHistory(ImportHistory.list());
    const unsubDl = window.motionflowAPI?.onDownloadProgress?.((p) => {
      setDlProgress({ received: p.received, totalBytes: p.totalBytes });
    });
    return () => {
      unsubQ();
      unsubDl?.();
    };
  }, []);

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      stageRawFiles(initialFiles);
    }
  }, [initialFiles]);

  const stageRawFiles = async (rawList: { name: string; path?: string; src?: string; sizeBytes?: number; magicBytes?: number[]; file?: File }[]) => {
    let inspected: (DetectedFileInfo & { file?: File; selected: boolean })[] = [];
    const paths = rawList.filter((r) => r.path).map((r) => r.path!);
    const magicMap = new Map<string, { sizeBytes: number; magicBytes: number[]; error?: string }>();
    if (paths.length > 0 && window.motionflowAPI?.inputInspectFiles) {
      try {
        const res = await window.motionflowAPI.inputInspectFiles(paths);
        for (const r of res) magicMap.set(r.path, { sizeBytes: r.sizeBytes, magicBytes: r.magicBytes, error: r.error });
      } catch {}
    }

    inspected = rawList.map((r) => {
      const m = r.path ? magicMap.get(r.path) : undefined;
      const info = inspectFileInfo({
        name: r.name,
        path: r.path,
        src: r.src || (r.path ? `file://${r.path}` : undefined),
        sizeBytes: m?.sizeBytes ?? r.sizeBytes,
        magicBytes: m?.magicBytes ?? r.magicBytes,
        mimeHint: r.file?.type
      });
      if (m?.error) {
        info.support = 'unsupported';
        info.error = m.error;
      }
      return { ...info, file: r.file, selected: info.support !== 'unsupported' && !info.suspicious };
    });

    setPreviewItems((prev) => [...inspected, ...prev]);
    setTab('import');
  };

  const handleOpenFiles = async () => {
    const api = window.motionflowAPI;
    if (api?.openMedia) {
      const items = await api.openMedia();
      if (items.length) await stageRawFiles(items.map((it) => ({ name: it.name, path: it.path, src: `file://${it.path}` })));
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = async () => {
      const list = Array.from(input.files || []);
      if (list.length) await stageRawFiles(list.map((f) => ({ name: f.name, sizeBytes: f.size, file: f })));
    };
    input.click();
  };

  const handleOpenFolder = async () => {
    const api = window.motionflowAPI;
    if (!api?.inputOpenFolder) {
      setMsg('Folder scanning is available in the desktop app.');
      return;
    }
    const res = await api.inputOpenFolder();
    if (!res.ok) {
      if (res.error) setMsg(res.error);
      return;
    }
    setMsg(`Found ${res.files.length} file(s) in folder.`);
    await stageRawFiles(res.files.map((f) => ({ name: f.name, path: f.path, src: `file://${f.path}`, sizeBytes: f.sizeBytes })));
  };

  const processSelected = () => {
    const selected = previewItems.filter((p) => p.selected);
    if (!selected.length) return;
    let queuedCount = 0;

    for (const item of selected) {
      const route = routeInput(item, 'auto');
      const src = item.src || (item.path ? `file://${item.path}` : '');

      if (route.destination === 'none') {
        ImportHistory.add({ name: item.name, source: 'file', location: src || item.name, category: item.category, destination: 'none', status: 'skipped', reason: route.reason });
        continue;
      }

      if (dupDetector.has({ name: item.name, sizeBytes: item.sizeBytes, src })) {
        ImportHistory.add({ name: item.name, source: 'file', location: src || item.name, category: item.category, destination: route.destination, status: 'skipped', reason: 'Duplicate item skipped.' });
        continue;
      }

      if (route.requiresConfirmation && item.category === 'project') {
        if (!window.confirm(`Replace current project with "${item.name}"?`)) continue;
      }

      dupDetector.add({ name: item.name, sizeBytes: item.sizeBytes, src });
      queuedCount++;

      globalInputQueue.enqueue({
        meta: {
          id: `in_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: item.name,
          source: 'file',
          category: item.category,
          destination: route.destination,
          sizeBytes: item.sizeBytes,
          status: 'queued',
          progress: 0,
          warning: item.warning,
          createdAt: new Date().toISOString()
        },
        run: async (onProgress, isCancelled) => {
          onProgress(0.2);
          if (isCancelled()) return;

          if (item.category === 'video' || item.category === 'audio' || item.category === 'image') {
            const mediaSrc = src || (item.file ? URL.createObjectURL(item.file) : '');
            const durationSec = item.category === 'image' ? 4 : await probeInBrowser(toPlayableUrl(mediaSrc), item.category);
            addAssets([{ id: `ast_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: item.name, kind: item.category, src: mediaSrc, durationSec }]);
          } else if (item.category === 'subtitle') {
            const text = item.file ? await item.file.text() : item.path && window.motionflowAPI ? await window.motionflowAPI.readText(item.path) : '';
            const parsed = parseSubtitle(text, item.ext);
            if (!parsed.cues.length) throw new Error(`No valid cues found in ${item.name}`);
            importCaptions(parsed.cues);
          } else if (item.category === 'project' || item.category === 'data') {
            const raw = item.file ? await item.file.text() : item.path && window.motionflowAPI ? await window.motionflowAPI.readText(item.path) : '';
            const json = JSON.parse(raw);
            if (json && typeof json === 'object' && 'tracks' in json && 'clips' in json) {
              loadProject(ProjectSchema.parse(json));
            } else if (json && typeof json === 'object' && Array.isArray(json.scenes)) {
              importSceneJson(SceneJsonBundleSchema.parse(json));
            } else {
              throw new Error('JSON is neither a MotionFlow Project nor a Scene Bundle.');
            }
          } else if (item.category === 'document') {
            const text = item.file ? await item.file.text() : item.path && window.motionflowAPI ? await window.motionflowAPI.readText(item.path) : '';
            buildSmartScriptPlan(text, 3.2, true, true);
          } else {
            throw new Error(`Open "${item.name}" in AI Studio (${route.destination}) for specialized import.`);
          }

          onProgress(1);
          ImportHistory.add({ name: item.name, source: 'file', location: src || item.name, category: item.category, destination: route.destination, status: 'completed' });
          setHistory(ImportHistory.list());
        }
      });
    }

    setPreviewItems((prev) => prev.filter((p) => !p.selected));
    const statusText = `Queued ${queuedCount} item(s) for ingestion.`;
    setMsg(statusText);
    onStatus?.(statusText);
    if (queuedCount > 0) setTab('queue');
  };

  const pasteClass = classifyTextInput(pasteText);

  const handleApplyPaste = () => {
    if (!pasteClass.valid) return setMsg(pasteClass.error || 'Invalid text.');
    try {
      if (pasteClass.kind === 'url') {
        setUrlInput(pasteText.trim());
        setTab('url');
        return;
      }
      if (pasteClass.kind === 'srt' || pasteClass.kind === 'vtt' || pasteClass.kind === 'ass') {
        const parsed = parseSubtitle(pasteText, `.${pasteClass.kind}`);
        if (!parsed.cues.length) return setMsg('No valid subtitle cues found.');
        importCaptions(parsed.cues);
        ImportHistory.add({ name: `Pasted ${pasteClass.kind.toUpperCase()}`, source: 'clipboard', location: 'clipboard', category: 'subtitle', destination: 'subtitle', status: 'completed' });
        setHistory(ImportHistory.list());
        setMsg(`Imported ${parsed.cues.length} caption cues.`);
        return;
      }
      if (pasteClass.kind === 'project_json') {
        if (!window.confirm('Replace current project with pasted Project JSON?')) return;
        loadProject(ProjectSchema.parse(JSON.parse(pasteText)));
        setMsg('Project loaded from clipboard.');
        return;
      }
      if (pasteClass.kind === 'scene_json') {
        importSceneJson(SceneJsonBundleSchema.parse(JSON.parse(pasteText)));
        setMsg('Scene JSON imported onto timeline.');
        return;
      }
      buildSmartScriptPlan(pasteText, 3.2, true, true);
      ImportHistory.add({ name: 'Pasted Script', source: 'clipboard', location: 'clipboard', category: 'text', destination: 'script', status: 'completed' });
      setHistory(ImportHistory.list());
      setMsg('Script converted into scenes on timeline.');
    } catch (e: any) {
      setMsg(`Paste import failed: ${String(e?.message || e)}`);
    }
  };

  const handleCheckUrl = async () => {
    const valid = validateInputUrl(urlInput);
    if (!valid.valid) {
      setUrlProbe({ ok: false, error: valid.error });
      return;
    }
    if (!window.motionflowAPI?.inputCheckUrl) {
      setUrlProbe({ ok: false, error: 'URL probing is available in the desktop app.' });
      return;
    }
    setUrlProbe(null);
    const res = await window.motionflowAPI.inputCheckUrl(valid.normalized!);
    setUrlProbe(res);
  };

  const handleDownloadUrl = async () => {
    if (!window.motionflowAPI?.inputDownloadUrl) return;
    setDlProgress({ received: 0, totalBytes: urlProbe?.contentLength || 0 });
    try {
      const res = await window.motionflowAPI.inputDownloadUrl(urlInput.trim());
      setDlProgress(null);
      await stageRawFiles([{ name: res.name, path: res.path, src: res.src, sizeBytes: res.sizeBytes }]);
      setMsg(`Downloaded ${res.name} (${formatBytes(res.sizeBytes)}). Review & import below.`);
    } catch (e: any) {
      setDlProgress(null);
      setMsg(`Download failed: ${String(e?.message || e)}`);
    }
  };

  const tabBtn = (id: CenterTab, label: string, Icon: any) => (
    <button
      onClick={() => setTab(id)}
      className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap ${
        tab === id ? 'bg-amber-400 text-zinc-950 font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
      }`}
    >
      <Icon className="w-3.5 h-3.5" /> {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-[820px] max-w-[96vw] max-h-[90vh] bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-950/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <FileInput className="w-4 h-4 text-amber-300" /> Universal Input & Ingestion Center
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"><X className="w-4 h-4" /></button>
        </div>

        <div className="px-5 py-2.5 border-b border-zinc-800 flex items-center gap-1.5 overflow-x-auto bg-zinc-950/40">
          {tabBtn('import', 'Add Files / Folder', Upload)}
          {tabBtn('paste', 'Smart Paste', ClipboardPaste)}
          {tabBtn('url', 'URL Resource', Globe)}
          {tabBtn('queue', `Queue (${queueTasks.length})`, ListOrdered)}
          {tabBtn('history', 'History', History)}
          {tabBtn('formats', 'Supported Formats', Info)}
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3">
          {tab === 'import' && (
            <>
              <div className="flex flex-wrap gap-2">
                <button onClick={handleOpenFiles} className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Add Files
                </button>
                <button onClick={handleOpenFolder} className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5" /> Add Folder (Recursive)
                </button>
                {previewItems.length > 0 && (
                  <button onClick={processSelected} className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold ml-auto">
                    Import Selected ({previewItems.filter((p) => p.selected).length})
                  </button>
                )}
              </div>

              {previewItems.length === 0 ? (
                <div className="text-center text-zinc-500 border border-dashed border-zinc-700 rounded-xl py-10">
                  Pick files or a folder, or drag & drop anywhere inside MotionFlow Studio.
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto pr-1">
                  {previewItems.map((p, idx) => (
                    <div key={`${p.name}-${idx}`} className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={p.support === 'unsupported' || p.suspicious}
                          checked={p.selected}
                          onChange={(e) => setPreviewItems((prev) => prev.map((x, i) => (i === idx ? { ...x, selected: e.target.checked } : x)))}
                        />
                        <div className="min-w-0">
                          <div className="text-zinc-100 font-medium truncate">{p.name}</div>
                          <div className="text-[10px] text-zinc-400">
                            {p.category.toUpperCase()} • {p.mime}{p.sizeBytes ? ` • ${formatBytes(p.sizeBytes)}` : ''}
                            {p.warning && <span className="text-amber-300 ml-1">⚠ {p.warning}</span>}
                            {p.error && <span className="text-rose-400 ml-1">✖ {p.error}</span>}
                          </div>
                        </div>
                      </label>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full shrink-0 ${
                        p.support === 'full' ? 'bg-emerald-500/20 text-emerald-300' :
                        p.support === 'limited' ? 'bg-amber-400/20 text-amber-300' :
                        'bg-rose-500/20 text-rose-300'
                      }`}>{p.support}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'paste' && (
            <div className="flex flex-col gap-2.5">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={8}
                placeholder="Paste Bengali/English script, SRT/VTT/ASS subtitles, Scene JSON, Project JSON, or URL..."
                className="w-full bg-zinc-950 border border-zinc-700 rounded-xl p-3 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
              />
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Detected: <strong className={pasteClass.valid ? 'text-amber-300' : 'text-rose-400'}>{pasteClass.kind.toUpperCase()}</strong>{pasteClass.hasBengali ? ' • বাংলা' : ''}</span>
                <span>{pasteClass.words} words • {pasteClass.chars} chars • {pasteClass.lines} lines</span>
              </div>
              {pasteClass.error && <div className="text-[11px] text-rose-400">{pasteClass.error}</div>}
              <button onClick={handleApplyPaste} disabled={!pasteClass.valid} className="self-end px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold disabled:opacity-40">
                Process Pasted Content
              </button>
            </div>
          )}

          {tab === 'url' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex gap-2">
                <input
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com/clip.mp4"
                  className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
                />
                <button onClick={handleCheckUrl} className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold">Check URL</button>
              </div>
              {urlProbe && (
                <div className={`rounded-xl border p-3 text-[11px] ${urlProbe.ok ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200' : 'bg-rose-950/40 border-rose-700/60 text-rose-200'}`}>
                  {urlProbe.ok ? (
                    <div className="flex items-center justify-between gap-2">
                      <span>HTTP {urlProbe.status} • {urlProbe.contentType || 'unknown type'}{urlProbe.contentLength ? ` • ${formatBytes(urlProbe.contentLength)}` : ''}</span>
                      <button onClick={handleDownloadUrl} className="px-3 py-1 rounded bg-emerald-500 text-zinc-950 font-bold">Download Safely</button>
                    </div>
                  ) : (
                    <span>✖ {urlProbe.error || `HTTP ${urlProbe.status}`}</span>
                  )}
                </div>
              )}
              {dlProgress && (
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-2">
                  <span>Downloading: {formatBytes(dlProgress.received)}{dlProgress.totalBytes ? ` / ${formatBytes(dlProgress.totalBytes)}` : ''}</span>
                  <button onClick={() => window.motionflowAPI?.inputCancelDownload?.()} className="px-2 py-1 rounded bg-rose-600 text-white text-[10px]">Cancel</button>
                </div>
              )}
              <div className="text-[10px] text-zinc-500">Only direct http/https URLs up to 250 MB are allowed. Downloads stream to disk without filling RAM.</div>
            </div>
          )}

          {tab === 'queue' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <button onClick={() => (paused ? globalInputQueue.resume() : globalInputQueue.pause())} className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 flex items-center gap-1">
                  {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />} {paused ? 'Resume' : 'Pause'}
                </button>
                <button onClick={() => globalInputQueue.cancelAll()} className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-rose-300">Cancel All</button>
                <button onClick={() => globalInputQueue.clearDone()} className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 ml-auto">Clear Done</button>
              </div>
              {queueTasks.length === 0 ? (
                <div className="text-center text-zinc-500 py-8">Queue is empty.</div>
              ) : (
                queueTasks.map((t) => (
                  <div key={t.id} className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-zinc-100 font-medium truncate">{t.name}</div>
                      <div className="text-[10px] text-zinc-400">{t.status.toUpperCase()} • {t.destination}{t.error ? ` • ${t.error}` : ''}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(t.status === 'failed' || t.status === 'cancelled') && (
                        <button onClick={() => globalInputQueue.retry(t.id)} className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-300"><RotateCcw className="w-3.5 h-3.5" /></button>
                      )}
                      {t.status === 'completed' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> :
                       t.status === 'failed' ? <XCircle className="w-4 h-4 text-rose-400" /> : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'history' && (
            <div className="flex flex-col gap-2">
              <div className="flex justify-end">
                <button onClick={() => { ImportHistory.clear(); setHistory([]); }} className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center gap-1">
                  <Trash2 className="w-3 h-3" /> Clear History
                </button>
              </div>
              {history.length === 0 ? (
                <div className="text-center text-zinc-500 py-8">No import history yet.</div>
              ) : (
                history.map((h) => (
                  <div key={h.id} className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-zinc-100 font-medium truncate">{h.name}</div>
                      <div className="text-[10px] text-zinc-400">{h.source} → {h.destination} • {new Date(h.timestamp).toLocaleString()}{h.reason ? ` • ${h.reason}` : ''}</div>
                    </div>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${h.status === 'completed' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>{h.status}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'formats' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-80 overflow-y-auto pr-1">
              {SUPPORTED_FORMATS.map((f) => (
                <div key={f.ext} className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-zinc-100">{f.ext} <span className="text-[10px] text-zinc-500">({f.category})</span></div>
                    <div className="text-[10px] text-zinc-400 truncate">{f.description}</div>
                  </div>
                  <span className={`text-[9px] px-1.5 py-0.5 rounded shrink-0 ${
                    f.support === 'full' ? 'bg-emerald-500/20 text-emerald-300' :
                    f.support === 'limited' ? 'bg-amber-400/20 text-amber-300' :
                    'bg-rose-500/20 text-rose-300'
                  }`}>{f.support}</span>
                </div>
              ))}
            </div>
          )}

          {msg && <div className="text-xs text-amber-200 bg-zinc-950 border border-amber-500/30 rounded-lg px-3 py-2">{msg}</div>}
        </div>
      </div>
    </div>
  );
};
