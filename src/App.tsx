import React, { useEffect, useState } from 'react';
import { Download, FolderInput, Save } from 'lucide-react';
import { LeftSidebar } from './components/LeftSidebar';
import { PreviewPlayer } from './components/PreviewPlayer';
import { Inspector } from './components/Inspector';
import { Timeline } from './components/Timeline';
import { ExportDialog } from './components/ExportDialog';
import { AIStudioPanel } from './components/AIStudioPanel';
import { registerAllCustomFonts } from './services/fonts';
import { parseSrt } from './services/srt';
import { buildVideoFromSrt } from './services/aiStudio';
import { SceneJsonBundleSchema } from './schema/project';
import { Sparkles, Video } from 'lucide-react';
import { ScreenRecorderModal } from './components/ScreenRecorderModal';
import { InputCenterModal } from './components/InputCenterModal';
import { DockWorkspace } from './components/workspace/DockWorkspace';
import { WorkspaceToolbar } from './components/workspace/WorkspaceToolbar';
import { useWorkspaceStore } from './workspace/workspaceStore';
import type { PanelId } from './workspace/workspaceSchema';
import { Upload } from 'lucide-react';
import { ASPECT_DIMENSIONS, AspectRatio, ProjectSchema } from './schema/project';
import { useEditorStore } from './store/useEditorStore';

export default function App() {
  const { project, setProjectName, setAspectRatio, setCaptionMode, setIsPlaying, splitClipAtPlayhead, undo, redo, loadProject, uiLang, setUILang } = useEditorStore();
  const appearance = useWorkspaceStore((s) => s.file.appearance);
  const [status, setStatus] = useState('Offline Ready • Portable Build');
  const [showExport, setShowExport] = useState(false);
  const [showAIStudio, setShowAIStudio] = useState(false);
  const [showRecorder, setShowRecorder] = useState(false);
  const [showInputCenter, setShowInputCenter] = useState(false);
  const [inputTab, setInputTab] = useState<'import' | 'paste' | 'url' | 'queue' | 'history' | 'formats'>('import');
  const [droppedFiles, setDroppedFiles] = useState<{ name: string; path?: string; src?: string; sizeBytes?: number; file?: File }[] | undefined>(undefined);
  const [dragActive, setDragActive] = useState(false);
  const [missingMedia, setMissingMedia] = useState<string[]>([]);
  useEffect(() => { registerAllCustomFonts(project.customFonts || []); }, [project.customFonts]);
  // Keyboard shortcut K: Add Keyframe at current playhead
  useEffect(() => {
    const onK = (e: KeyboardEvent) => {
      if (document.querySelector('[data-export]') || showExport || showInputCenter || showAIStudio || showRecorder) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'k' && !e.ctrlKey && !e.metaKey) {
        const st = useEditorStore.getState();
        const clip = st.project.clips.find((c) => c.id === st.selectedClipId);
        if (!clip) return;
        const rel = Math.max(0, Math.min(clip.durationSec, st.playheadSec - clip.startSec));
        const kf = {
          id: `kf_${Date.now()}`,
          timeSec: Number(rel.toFixed(2)),
          scale: clip.transform.scale,
          x: clip.transform.x,
          y: clip.transform.y,
          opacity: clip.transform.opacity,
          easing: 'ease_in_out' as const
        };
        st.updateClip(clip.id, { keyframes: [...(clip.keyframes || []), kf] });
        setStatus(`Keyframe added @ ${kf.timeSec}s`);
      }
    };
    window.addEventListener('keydown', onK);
    return () => window.removeEventListener('keydown', onK);
  }, [showExport, showInputCenter, showAIStudio, showRecorder]);

  // Check for missing local media files when project changes
  const recheckMissingMedia = () => {
    if (!window.motionflowAPI?.mediaCheckMissing) return;
    const paths = [
      ...project.clips.map((c) => c.src),
      ...project.assets.map((a) => a.src)
    ].filter((s): s is string => Boolean(s && s.startsWith('file://')));
    if (paths.length === 0) { setMissingMedia([]); return; }
    window.motionflowAPI.mediaCheckMissing(Array.from(new Set(paths))).then(setMissingMedia).catch(() => {});
  };

  useEffect(() => {
    recheckMissingMedia();
  }, [project.name, project.clips.length, project.updatedAt]);

  const handleRelinkMedia = async (oldSrc: string) => {
    if (!window.motionflowAPI?.mediaRelink) return;
    const res = await window.motionflowAPI.mediaRelink(oldSrc);
    if (res.ok && res.newSrc) {
      useEditorStore.getState().relinkMedia(oldSrc, res.newSrc, res.name);
      setMissingMedia((prev) => prev.filter((p) => p !== oldSrc));
      setStatus(`Relinked: ${res.name || res.newSrc}`);
    }
  };


  // Global Ctrl+V smart paste detection (outside text fields)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length > 0) {
        e.preventDefault();
        setDroppedFiles(files.map((f) => ({ name: f.name || `pasted_${Date.now()}.png`, sizeBytes: f.size, file: f, path: window.motionflowAPI?.pathForFile?.(f) || undefined })));
        setInputTab('import');
        setShowInputCenter(true);
        return;
      }
      const txt = e.clipboardData?.getData('text/plain');
      if (txt && txt.trim()) {
        setInputTab('paste');
        setShowInputCenter(true);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // Listen to Local Agent Bridge (127.0.0.1:4789) from Claude Code / Codex / OpenCode
  useEffect(() => {
    if (!window.motionflowAPI?.onAgentCommand) return;
    return window.motionflowAPI.onAgentCommand((cmd) => {
      try {
        const st = useEditorStore.getState();
        if (cmd.type === 'scenes') {
          const valid = SceneJsonBundleSchema.parse(cmd.payload);
          st.importSceneJson(valid);
          setStatus(`Agent: ${valid.scenes.length}টি সিন টাইমলাইনে যুক্ত হয়েছে`);
        } else if (cmd.type === 'srt' && typeof cmd.payload?.srt === 'string') {
          const cues = parseSrt(cmd.payload.srt);
          if (cues.length > 0) {
            const clips = buildVideoFromSrt(cues, st.project.assets, st.activeCaptionStyle, '#f2c25b', st.project.customFonts?.[0]?.family, true, true, true);
            st.loadProject({ ...st.project, clips, updatedAt: new Date().toISOString() });
            setStatus(`Agent: SRT থেকে ${cues.length}টি সিন তৈরি হয়েছে`);
          }
        } else if (cmd.type === 'caption-style' && typeof cmd.payload?.style === 'string') {
          st.applyCaptionStyleToExisting(cmd.payload.style as any);
          setStatus(`Agent: ক্যাপশন স্টাইল আপডেট → ${cmd.payload.style}`);
        }
      } catch (e: any) {
        setStatus(`Agent Error: ${e?.message?.slice(0, 60)}`);
      }
    });
  }, []);


  const t = (bn: string, en: string) => (uiLang === 'bn' ? bn : en);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (document.querySelector('[data-export]')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) && (el as HTMLInputElement).type !== 'range') return;
      const store = useEditorStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === 'Space') { e.preventDefault(); setIsPlaying(!store.isPlaying); }
      else if (e.code === 'KeyS' && !mod) splitClipAtPlayhead();
      else if (e.code === 'KeyZ' && mod && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (e.code === 'KeyY' || (e.shiftKey && e.code === 'KeyZ'))) { e.preventDefault(); redo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && (store.selectedClipIds.length > 0 || store.selectedClipId)) store.deleteSelectedClips();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setIsPlaying, splitClipAtPlayhead, undo, redo]);

  // restore the last session, then autosave
  useEffect(() => {
    try {
      const raw = localStorage.getItem('motionflow_autosave');
      if (raw) {
        const saved = ProjectSchema.parse(JSON.parse(raw));
        useEditorStore.setState({ project: saved, past: [], future: [], selectedClipId: saved.clips[0]?.id ?? null, playheadSec: 0 });
      }
    } catch {}
    const save = () => {
      try { localStorage.setItem('motionflow_autosave', JSON.stringify(useEditorStore.getState().project)); } catch {}
    };
    const id = setInterval(save, 5000);
    window.addEventListener('beforeunload', save);
    return () => { clearInterval(id); window.removeEventListener('beforeunload', save); };
  }, []);

  const openJson = (raw: string) => {
    try {
      loadProject(ProjectSchema.parse(JSON.parse(raw)));
      setStatus(t('প্রজেক্ট লোড হয়েছে', 'Project loaded'));
    } catch {
      setStatus(t('ফাইলটি সঠিক MotionFlow প্রজেক্ট নয়', 'Not a valid MotionFlow project'));
    }
  };

  const handleSave = async () => {
    const json = JSON.stringify(project, null, 2);
    if (window.motionflowAPI) {
      const res = await window.motionflowAPI.saveProject(json, `${project.name}.mfs.json`);
      if (res.saved) setStatus(t('প্রজেক্ট সেভ হয়েছে', 'Project saved'));
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name}.mfs.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus('JSON ডাউনলোড হয়েছে');
  };

  const handleLoad = async () => {
    if (window.motionflowAPI) {
      const res = await window.motionflowAPI.loadProject();
      if (res.loaded && res.content) openJson(res.content);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (file) openJson(await file.text());
    };
    input.click();
  };

  return (
    <div
      data-mf-theme={appearance.theme}
      data-mf-density={appearance.density}
      style={{ '--mf-accent': appearance.accentColor, '--mf-accent-soft': `${appearance.accentColor}29` } as React.CSSProperties}
      className="mf-shell h-screen w-screen flex flex-col relative overflow-hidden"
      onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragActive(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const list = Array.from(e.dataTransfer.files || []);
        if (list.length > 0) {
          setDroppedFiles(list.map((f) => ({
            name: f.name,
            sizeBytes: f.size,
            file: f,
            path: window.motionflowAPI?.pathForFile?.(f) || undefined
          })));
          setInputTab('import');
          setShowInputCenter(true);
        }
      }}
    >
      <header className="h-12 px-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between shrink-0 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-rose-600 flex items-center justify-center font-bold text-zinc-950 text-sm">M</div>
          <input value={project.name} onChange={(e) => setProjectName(e.target.value)} className="bg-transparent font-semibold text-sm text-white focus:outline-none focus:bg-zinc-950 px-1.5 py-0.5 rounded w-48 truncate" />
          <select value={project.aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)} className="bg-zinc-950 border border-zinc-700 rounded-md text-xs px-2 py-1">
            {(Object.keys(ASPECT_DIMENSIONS) as AspectRatio[]).map((r) => (
              <option key={r} value={r}>{ASPECT_DIMENSIONS[r].label}</option>
            ))}
          </select>
          <WorkspaceToolbar />
          <button
            onClick={() => setCaptionMode(project.captionMode === 'burned' ? 'clean' : 'burned')}
            className={`text-[11px] px-2 py-1 rounded border ${project.captionMode === 'clean' ? 'bg-zinc-800 border-zinc-600 text-zinc-200' : 'bg-amber-400/20 border-amber-400/60 text-amber-300'}`}
            title="YouTube Clean (.srt only) vs Burned-in Captions"
          >
            {project.captionMode === 'clean' ? 'Clean (.srt)' : 'Captions ON'}
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="hidden xl:inline text-zinc-400 mr-1 truncate max-w-[220px]">{status}</span>
          <button onClick={() => setUILang(uiLang === 'bn' ? 'en' : 'bn')} className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700">{uiLang === 'bn' ? 'বাংলা' : 'EN'}</button>
          <button onClick={() => { if (confirm(t('নতুন ফাঁকা প্রজেক্ট শুরু করবেন? (Undo দিয়ে ফেরত পাওয়া যাবে)', 'Start a new empty project? (Undo brings it back)'))) useEditorStore.getState().newProject(); }} className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700">{t('নতুন', 'New')}</button>
          <button onClick={() => { setDroppedFiles(undefined); setInputTab('import'); setShowInputCenter(true); }} className="flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-emerald-300 font-semibold"><Upload className="w-3.5 h-3.5" /> Import</button>
          <button onClick={handleLoad} className="flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700"><FolderInput className="w-3.5 h-3.5" /> {t('খুলুন', 'Open')}</button>
          <button onClick={handleSave} className="flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700"><Save className="w-3.5 h-3.5" /> {t('সেভ', 'Save')}</button>
          <button onClick={() => setShowRecorder(true)} className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600/90 hover:bg-rose-500 text-white font-semibold"><Video className="w-3.5 h-3.5" /> Record</button>
          <button onClick={() => setShowAIStudio(true)} className="flex items-center gap-1 px-3 py-1 rounded bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold"><Sparkles className="w-3.5 h-3.5" /> AI Studio</button>
          <button onClick={() => setShowExport(true)} className="flex items-center gap-1 px-3 py-1 rounded bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold"><Download className="w-3.5 h-3.5" /> Export MP4</button>
        </div>
      </header>

      <DockWorkspace
        renderPanel={(panelId: PanelId) => {
          if (panelId === 'media') return <div className="w-full h-full flex overflow-hidden [&>*]:w-full [&>*]:h-full"><LeftSidebar /></div>;
          if (panelId === 'preview') return <div className="w-full h-full flex overflow-hidden [&>*]:flex-1 [&>*]:min-w-0 [&>*]:h-full"><PreviewPlayer /></div>;
          if (panelId === 'inspector') return <div className="w-full h-full flex overflow-hidden [&>*]:w-full [&>*]:h-full"><Inspector /></div>;
          return <div className="w-full h-full flex flex-col overflow-hidden [&>*]:flex-1 [&>*]:h-full [&>*]:w-full"><Timeline /></div>;
        }}
      />
      {showExport && <div data-export><ExportDialog onClose={() => setShowExport(false)} /></div>}
      {showAIStudio && <AIStudioPanel onClose={() => setShowAIStudio(false)} />}
      {showRecorder && <ScreenRecorderModal onClose={() => setShowRecorder(false)} />}
      {showInputCenter && (
        <InputCenterModal
          initialTab={inputTab}
          initialFiles={droppedFiles}
          onStatus={setStatus}
          onClose={() => { setShowInputCenter(false); setDroppedFiles(undefined); }}
        />
      )}
      {dragActive && (
        <div className="fixed inset-0 z-50 pointer-events-none bg-amber-400/10 border-4 border-dashed border-amber-400 flex items-center justify-center">
          <div className="bg-zinc-950/90 border border-amber-400 rounded-2xl px-8 py-5 text-center shadow-2xl">
            <div className="text-lg font-bold text-amber-300">Drop files to inspect & import</div>
            <div className="text-xs text-zinc-300 mt-1">Video • Audio • Image • SRT/VTT/ASS • Font • JSON • ZIP • Project</div>
          </div>
        </div>
      )}
      {missingMedia.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 bg-zinc-900 border border-rose-500/80 rounded-xl p-3.5 text-xs w-[380px] max-w-[92vw] shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-rose-300">মিসিং মিডিয়া শনাক্ত ({missingMedia.length}টি)</div>
            <div className="flex items-center gap-1.5">
              <button onClick={recheckMissingMedia} className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200">Re-check</button>
              <button onClick={() => setMissingMedia([])} className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400">বন্ধ</button>
            </div>
          </div>
          <div className="mt-2 flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
            {missingMedia.map((src) => {
              const clean = src.replace(/^file:\/\//, '');
              const base = clean.split(/[\\/]/).pop() || clean;
              return (
                <div key={src} className="flex items-center justify-between gap-2 bg-rose-950/50 border border-rose-800/50 rounded-lg px-2 py-1.5">
                  <div className="min-w-0">
                    <div className="text-rose-100 font-medium truncate" title={clean}>{base}</div>
                    <div className="text-[10px] text-rose-300/70 truncate" title={clean}>{clean}</div>
                  </div>
                  <button
                    onClick={() => handleRelinkMedia(src)}
                    className="shrink-0 px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold"
                  >
                    Relink
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
