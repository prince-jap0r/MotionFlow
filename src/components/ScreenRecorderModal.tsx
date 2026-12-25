import React, { useEffect, useRef, useState } from 'react';
import { Circle, Square, Video } from 'lucide-react';
import { ClickTelemetry } from '../schema/project';
import { useEditorStore } from '../store/useEditorStore';

export const ScreenRecorderModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { addAssets, project, loadProject } = useEditorStore();
  const [sources, setSources] = useState<{ id: string; name: string }[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [clickCount, setClickCount] = useState(0);
  const [hookMode, setHookMode] = useState<'global' | 'window'>('window');
  const [msg, setMsg] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const clicksRef = useRef<ClickTelemetry[]>([]);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    window.motionflowAPI?.recorderGetSources?.().then((list) => {
      setSources(list);
      if (list[0]) setSourceId(list[0].id);
    });
  }, []);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed((Date.now() - startTimeRef.current) / 1000), 100);
    let activeMode: 'global' | 'window' = 'window';
    let unsubGlobal: (() => void) | undefined;

    const pushClick = (click: ClickTelemetry) => {
      clicksRef.current.push(click);
      setClickCount(clicksRef.current.length);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (activeMode === 'global') return;
      pushClick({
        timestampMs: Math.round(Date.now() - startTimeRef.current),
        x: Number((e.clientX / window.innerWidth).toFixed(3)),
        y: Number((e.clientY / window.innerHeight).toFixed(3)),
        button: e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left',
        enabled: true,
        zoomScale: 1.45
      });
    };

    window.addEventListener('mousedown', onMouseDown);
    if (window.motionflowAPI?.onRecorderClick) {
      unsubGlobal = window.motionflowAPI.onRecorderClick((click) => {
        pushClick(click);
      });
    }
    if (window.motionflowAPI?.recorderStartClicks) {
      window.motionflowAPI.recorderStartClicks().then((res) => {
        activeMode = res?.mode === 'global' ? 'global' : 'window';
        setHookMode(activeMode);
      }).catch(() => setHookMode('window'));
    }

    return () => {
      clearInterval(t);
      window.removeEventListener('mousedown', onMouseDown);
      unsubGlobal?.();
      window.motionflowAPI?.recorderStopClicks?.().catch(() => {});
    };
  }, [recording]);

  const startRecording = async () => {
    try {
      const stream = await (navigator.mediaDevices as any).getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId
          }
        }
      });
      chunksRef.current = [];
      clicksRef.current = [];
      setClickCount(0);
      startTimeRef.current = Date.now();
      const mr = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((tr: MediaStreamTrack) => tr.stop());
        window.motionflowAPI?.recorderStopClicks?.().catch(() => {});
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const dur = Math.max(1, (Date.now() - startTimeRef.current) / 1000);
        if (window.motionflowAPI?.recorderSaveRecording) {
          const saved = await window.motionflowAPI.recorderSaveRecording({
            buffer: await blob.arrayBuffer(),
            clicksJson: JSON.stringify(clicksRef.current, null, 2)
          });
          addAssets([{ id: `rec_${Date.now()}`, name: 'Screen Recording', kind: 'video', src: saved.videoPath, durationSec: dur }]);
          loadProject({
            ...project,
            clips: [
              ...project.clips,
              {
                id: `recclip_${Date.now()}`,
                trackId: 't_video',
                type: 'video',
                layout: 'media_only',
                label: `Recording (${clicksRef.current.length} clicks)`,
                startSec: 0,
                durationSec: Number(dur.toFixed(2)),
                src: saved.videoPath,
                trimStartSec: 0,
                tone: 'none',
                transition: 'fade',
                fontFamily: 'sans',
                accentColor: '#f2c25b',
                captionStyle: 'box',
                highlightColor: '#f2c25b',
                fitMode: 'fit',
                speed: 1,
                keyframes: [],
                clicks: clicksRef.current,
                color: { brightness: 1, contrast: 1, saturation: 1, bw: false },
                greenScreen: { enabled: false, keyColor: '#00ff00', similarity: 0.35 },
                volume: 1,
                transform: { scale: 1, x: 0, y: 0, opacity: 1 }
              }
            ],
            updatedAt: new Date().toISOString()
          });
          setMsg(`✅ সেভ হয়েছে + ${clicksRef.current.length}টি ক্লিক Auto-Zoom সহ টাইমলাইনে যুক্ত!`);
        }
      };
      recorderRef.current = mr;
      mr.start(250);
      setRecording(true);
      setMsg('🔴 রেকর্ডিং চলছে... (গ্লোবাল ক্লিক টেলিমেট্রি লগ হচ্ছে)');
    } catch (e: any) {
      setMsg(`❌ রেকর্ডিং শুরু ব্যর্থ: ${e.message}`);
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-[460px] bg-zinc-900 border border-zinc-700 rounded-2xl p-5 flex flex-col gap-3 text-sm">
        <div className="flex items-center justify-between font-bold text-rose-400">
          <span className="flex items-center gap-2"><Video className="w-4 h-4" /> Screen Recorder & Auto-Zoom Telemetry</span>
          <button onClick={onClose} className="text-xs px-2 py-1 rounded bg-zinc-800 text-zinc-200">বন্ধ</button>
        </div>
        <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} disabled={recording} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-2 text-xs">
          {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {sources.length === 0 && <option value="">ডেস্কটপ অ্যাপে স্ক্রিন সোর্স দেখাবে</option>}
        </select>
        <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs">
          <span>সময়: <strong>{elapsed.toFixed(1)}s</strong></span>
          <span>Hook: <strong className={hookMode === 'global' ? 'text-emerald-400' : 'text-amber-300'}>{hookMode === 'global' ? 'Global OS' : 'Window'}</strong></span>
          <span>Clicks: <strong className="text-amber-300">{clickCount}</strong></span>
        </div>
        {!recording ? (
          <button onClick={startRecording} className="py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold flex items-center justify-center gap-2">
            <Circle className="w-4 h-4 fill-current" /> Start Recording
          </button>
        ) : (
          <button onClick={stopRecording} className="py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-bold flex items-center justify-center gap-2">
            <Square className="w-4 h-4 fill-current" /> Stop & Import with Auto-Zoom
          </button>
        )}
        {msg && <div className="text-xs text-amber-200">{msg}</div>}
      </div>
    </div>
  );
};
