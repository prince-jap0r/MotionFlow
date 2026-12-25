import React, { useRef, useState } from 'react';
import { Code2, FolderOpen, LayoutGrid, Mic, Music, Play, Sparkles, Wand2 } from 'lucide-react';
import { CaptionStyle, SceneJsonBundleSchema } from '../schema/project';
import { testCartesiaConnection } from '../services/cartesia';
import { probeInBrowser, toPlayableUrl } from '../services/media';
import { parseSrt } from '../services/srt';
import { MediaAsset } from '../schema/project';
import { BUNDLED_MUSIC, BUNDLED_SFX, LAYOUT_PRESETS, exportProjectToSrt } from '../services/autoDirector';
import { useEditorStore } from '../store/useEditorStore';

type Tab = 'smart' | 'layouts' | 'sfx' | 'media' | 'voice' | 'json';

function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const LeftSidebar: React.FC = () => {
  const [tab, setTab] = useState<Tab>('smart');
  const [scriptText, setScriptText] = useState(
    'এক সাধারণ তরুণের অসাধারণ যাত্রা\n১৯৯৫ সালে শুরু হয়েছিল নতুন ইতিহাস\nকীভাবে বদলে গেল পুরো জীবন?\nস্বপ্ন দেখলে তা পূরণ হবেই\nভিডিওটি ভালো লাগলে সাবস্ক্রাইব করুন'
  );
  const [baseDur, setBaseDur] = useState(3.2);
  const [autoSfx, setAutoSfx] = useState(true);
  const [includeBgm, setIncludeBgm] = useState(true);
  const [jsonInput, setJsonInput] = useState(
    JSON.stringify({ aspectRatio: '16:9', scenes: [{ text: 'নতুন অধ্যায়', durationSec: 3, layout: 'hook_card', kicker: 'পর্ব ১' }] }, null, 2)
  );
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceLang, setVoiceLang] = useState('bn');

  const {
    project,
    addAssets,
    addClipFromAsset,
    importCaptions,
    applyVoiceover,
    addLayoutPreset,
    addAudioClip,
    buildSmartScriptPlan,
    activeCaptionStyle,
    applyCaptionStyleToExisting,
    importSceneJson,
    cartesiaKey,
    cartesiaVoiceId,
    setCartesiaConfig
  } = useEditorStore();

  // browser-only fallback keeps the text of dropped .srt files
  const srtText = useRef(new Map<string, string>());

  const registerAssets = async (files: { name: string; src: string; file?: File }[]) => {
    const assets: MediaAsset[] = [];
    let skipped = 0;
    for (const f of files) {
      const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
      const kind: MediaAsset['kind'] | null = ['.mp4', '.mov', '.webm'].includes(ext) ? 'video'
        : ['.mp3', '.wav', '.m4a'].includes(ext) ? 'audio'
        : ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? 'image'
        : ext === '.srt' ? 'srt' : null;
      if (!kind) { skipped++; continue; }
      const id = `asset_${Math.random().toString(36).slice(2, 8)}`;
      if (kind === 'srt' && f.file) srtText.current.set(id, await f.file.text());
      const durationSec = kind === 'video' || kind === 'audio' ? await probeInBrowser(toPlayableUrl(f.src), kind) : undefined;
      assets.push({ id, name: f.name, kind, src: f.src, durationSec });
    }
    if (assets.length) addAssets(assets);
    setMsg(`✅ ${assets.length}টি ফাইল যুক্ত হয়েছে${skipped ? `, ${skipped}টি সাপোর্টেড নয়` : ''}`);
  };

  const fromFiles = (list: File[]) =>
    registerAssets(list.map((f) => {
      const path = window.motionflowAPI?.pathForFile(f);
      return { name: f.name, src: path ? `file://${path}` : URL.createObjectURL(f), file: f };
    }));

  const handleDropFiles = (e: React.DragEvent) => {
    e.preventDefault();
    fromFiles(Array.from(e.dataTransfer.files || []));
  };

  const handleImportMedia = async () => {
    if (window.motionflowAPI) {
      const files = await window.motionflowAPI.openMedia();
      if (files.length) await registerAssets(files.map((f) => ({ name: f.name, src: `file://${f.path}` })));
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*,video/*,audio/*,.srt';
    input.onchange = () => fromFiles(Array.from(input.files || []));
    input.click();
  };

  const pickAsset = async (asset: MediaAsset) => {
    if (asset.kind !== 'srt') return addClipFromAsset(asset);
    try {
      const raw = srtText.current.get(asset.id) ?? (await window.motionflowAPI!.readText(asset.src.slice(7)));
      const cues = parseSrt(raw);
      if (!cues.length) return setMsg('❌ SRT ফাইলে কোনো ক্যাপশন পাওয়া যায়নি');
      importCaptions(cues);
      setMsg(`✅ ${cues.length}টি ক্যাপশন বসানো হয়েছে`);
    } catch {
      setMsg('❌ SRT পড়া যায়নি — ফাইলটি আবার ইমপোর্ট করুন');
    }
  };

  const handleVoiceover = async () => {
    if (!window.motionflowAPI) return setMsg('❌ ডেস্কটপ অ্যাপে চালান');
    if (!cartesiaKey.trim() || !cartesiaVoiceId.trim()) return setMsg('❌ API Key ও Voice ID দিন');
    const captions = project.clips.filter((c) => c.trackId === 't_caption' && c.text?.trim()).sort((a, b) => a.startSec - b.startSec);
    if (!captions.length) return setMsg('❌ আগে ক্যাপশন যুক্ত করুন');
    setBusy(true);
    try {
      const items = [];
      for (let i = 0; i < captions.length; i++) {
        setMsg(`🎙️ ভয়েস তৈরি হচ্ছে ${i + 1}/${captions.length}...`);
        const res = await window.motionflowAPI.ttsGenerate({
          apiKey: cartesiaKey.trim(), voiceId: cartesiaVoiceId.trim(), text: captions[i].text!.trim(), language: voiceLang
        });
        items.push({ captionId: captions[i].id, ...res });
      }
      applyVoiceover(items);
      setMsg('✅ ভয়েসওভার টাইমলাইনে বসানো হয়েছে');
    } catch (e: any) {
      setMsg(`❌ ${String(e.message).replace(/^Error invoking remote method '[^']+': Error: /, '')}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportSrt = async () => {
    const srt = exportProjectToSrt(project);
    if (!srt.trim()) {
      setMsg('❌ টাইমলাইনে কোনো ক্যাপশন নেই');
      return;
    }
    if (window.motionflowAPI) {
      if (await window.motionflowAPI.saveText(srt, 'captions.srt')) setMsg('✅ SRT সেভ হয়েছে!');
      return;
    }
    downloadText('captions.srt', srt);
    setMsg('✅ captions.srt ডাউনলোড হয়েছে!');
  };

  const playing = useRef<HTMLAudioElement | null>(null);
  const previewSound = (url: string) => {
    if (playing.current && !playing.current.paused && playing.current.dataset.url === url) return playing.current.pause();
    playing.current?.pause();
    const audio = new Audio(url);
    audio.dataset.url = url;
    playing.current = audio;
    audio.volume = 0.6;
    audio.play().catch(() => setMsg('অডিও প্লে ব্যর্থ'));
  };

  return (
    <aside className="w-80 bg-zinc-900 border-r border-zinc-800 flex shrink-0">
      <div className="w-12 bg-zinc-950 border-r border-zinc-800 flex flex-col items-center py-2 gap-1.5">
        {[
          { id: 'smart', icon: Wand2, title: 'Smart Script-to-Video' },
          { id: 'layouts', icon: LayoutGrid, title: 'Scene Layouts' },
          { id: 'sfx', icon: Music, title: 'Music & SFX' },
          { id: 'media', icon: FolderOpen, title: 'Media Bin (Drag & Drop)' },
          { id: 'voice', icon: Mic, title: 'Voice & SRT' },
          { id: 'json', icon: Code2, title: 'Scene JSON' }
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => { setTab(item.id as Tab); setMsg(''); }}
              title={item.title}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition ${
                tab === item.id ? 'bg-amber-400/20 text-amber-300' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      <div className="flex-1 p-3 overflow-y-auto text-xs flex flex-col gap-2.5">
        {tab === 'smart' && (
          <>
            <div className="flex items-center gap-1.5 font-semibold text-sm text-amber-300">
              <Sparkles className="w-4 h-4" /> Smart Auto-Director
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              সাল, সংখ্যা, প্রশ্ন, উক্তি বা কষ্টের কথা চিনে নিজেই সেরা লেআউট, টোন ও ম্যাচিং SFX বসিয়ে দেবে।
            </p>
            <textarea value={scriptText} onChange={(e) => setScriptText(e.target.value)} rows={7} className="bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 leading-relaxed focus:outline-none focus:border-amber-400" />
            <label className="flex items-center justify-between text-zinc-300">
              <span>ন্যূনতম সিন (সেকেন্ড):</span>
              <input type="number" step={0.2} min={2} max={6.5} value={baseDur} onChange={(e) => setBaseDur(Number(e.target.value))} className="w-16 bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-right" />
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
              <input type="checkbox" checked={autoSfx} onChange={(e) => setAutoSfx(e.target.checked)} />
              অটো SFX পেয়ারিং
            </label>
            <label className="flex items-center gap-2 text-zinc-300">
              <input type="checkbox" checked={includeBgm} onChange={(e) => setIncludeBgm(e.target.checked)} />
              বিল্ট-ইন BGM যুক্ত করুন
            </label>
            <button onClick={() => { buildSmartScriptPlan(scriptText, baseDur, autoSfx, includeBgm); setMsg('✅ স্মার্ট টাইমলাইন সাজানো হয়েছে!'); }} className="w-full py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold transition">
              Build Smart Timeline
            </button>
          </>
        )}

        {tab === 'layouts' && (
          <>
            <div className="font-semibold text-sm text-white">Cinematic Scene Layouts</div>
            <div className="flex flex-col gap-1.5">
              {LAYOUT_PRESETS.map((p) => (
                <button key={p.layout} onClick={() => addLayoutPreset(p.layout, p.label, p.sample, p.kicker, p.sub)} className="text-left bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-400/50 rounded-lg px-2.5 py-2 transition">
                  <div className="font-semibold text-white">{p.label}</div>
                  <div className="text-[11px] text-zinc-400">{p.desc}</div>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === 'sfx' && (
          <>
            <div className="font-semibold text-sm text-white">Offline Music & 9 SFX</div>
            <div className="bg-zinc-950 border border-amber-400/30 rounded-lg p-2 flex flex-col gap-1.5">
              <div className="font-medium text-amber-200 truncate">{BUNDLED_MUSIC.name}</div>
              <div className="flex gap-1.5">
                <button onClick={() => previewSound(BUNDLED_MUSIC.file)} className="flex-1 py-1 rounded bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center gap-1"><Play className="w-3 h-3" /> Play</button>
                <button onClick={() => addAudioClip(BUNDLED_MUSIC.name, BUNDLED_MUSIC.file, 15, 0.25)} className="flex-1 py-1 rounded bg-amber-400 text-zinc-950 font-semibold">+ Add</button>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              {BUNDLED_SFX.map((sfx) => (
                <div key={sfx.id} className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                  <span className="truncate">{sfx.name}</span>
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => previewSound(sfx.file)} className="p-1 rounded bg-zinc-800 hover:bg-zinc-700"><Play className="w-3 h-3" /></button>
                    <button onClick={() => addAudioClip(sfx.name, sfx.file, 1.8, 0.5)} className="px-2 py-0.5 rounded bg-sky-500 text-zinc-950 font-semibold text-[10px]">+</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'media' && (
          <div onDragOver={(e) => e.preventDefault()} onDrop={handleDropFiles} className="flex flex-col gap-2.5 h-full">
            <div className="font-semibold text-sm text-white">Media Bin (Drag & Drop)</div>
            <button onClick={handleImportMedia} className="w-full py-5 rounded-lg border-2 border-dashed border-zinc-600 hover:border-amber-400 text-zinc-300 transition">
              ফাইল এখানে টেনে ছাড়ুন<br />অথবা ক্লিক করে সিলেক্ট করুন
            </button>
            <div className="flex flex-col gap-1.5">
              {project.assets.map((asset) => (
                <div key={asset.id} className="flex gap-1">
                  <button onClick={() => pickAsset(asset)} className="flex-1 min-w-0 text-left bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-lg px-2.5 py-2 flex items-center justify-between">
                    <span className="truncate">{asset.name}</span>
                    <span className="text-[10px] uppercase text-amber-400 ml-2">{asset.kind}</span>
                  </button>
                  {(asset.kind === 'image' || asset.kind === 'video') && (
                    <button onClick={() => addClipFromAsset(asset, true)} title="Overlay / Logo ট্র্যাকে যুক্ত করুন" className="px-2 rounded-lg bg-zinc-950 border border-zinc-800 hover:bg-zinc-800 text-[10px]">PiP</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'voice' && (
          <>
            <div className="font-semibold text-sm text-white">Voice (BYOK) & SRT</div>
            <input type="password" value={cartesiaKey} onChange={(e) => setCartesiaConfig(e.target.value, cartesiaVoiceId)} placeholder="Cartesia API Key" className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
            <input type="text" value={cartesiaVoiceId} onChange={(e) => setCartesiaConfig(cartesiaKey, e.target.value)} placeholder="Cartesia Voice ID" className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
            <button onClick={async () => setMsg((await testCartesiaConnection(cartesiaKey)).message)} className="w-full py-1.5 rounded bg-zinc-800 hover:bg-zinc-700">Test Connection</button>
            <select value={voiceLang} onChange={(e) => setVoiceLang(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5">
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </select>
            <button onClick={handleVoiceover} disabled={busy} className="w-full py-2 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-zinc-950 font-semibold">ক্যাপশন থেকে ভয়েস তৈরি করুন</button>
            <p className="text-[11px] text-zinc-500">ভয়েস তৈরিতে ইন্টারনেট ও আপনার Cartesia অ্যাকাউন্ট লাগবে।</p>
            <button onClick={handleExportSrt} className="w-full py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold">Export Captions → .SRT</button>
            <div className="border-t border-zinc-800 pt-2.5 flex flex-col gap-2">
              <div className="text-zinc-300 font-medium">Apply Style to Existing</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['box', 'glow', 'neon', 'minimal'] as CaptionStyle[]).map((style) => (
                  <button key={style} onClick={() => applyCaptionStyleToExisting(style)} className={`py-1.5 rounded-lg capitalize border ${activeCaptionStyle === style ? 'bg-amber-400/20 border-amber-400 text-amber-300' : 'bg-zinc-950 border-zinc-700 text-zinc-300'}`}>
                    {style}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'json' && (
          <>
            <div className="font-semibold text-sm text-white">Scene JSON Paste (Zod)</div>
            <textarea value={jsonInput} onChange={(e) => setJsonInput(e.target.value)} rows={10} className="bg-zinc-950 border border-zinc-700 rounded-lg p-2 font-mono text-[11px]" />
            <button onClick={() => {
              try {
                const valid = SceneJsonBundleSchema.parse(JSON.parse(jsonInput));
                importSceneJson(valid);
                setMsg(`✅ ${valid.scenes.length}টি সিন যুক্ত হয়েছে!`);
              } catch (e: any) {
                setMsg(`❌ ${e.message?.slice(0, 100)}`);
              }
            }} className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold">
              Validate & Import
            </button>
          </>
        )}

        {msg && <div className="text-[11px] text-amber-200 bg-zinc-950 border border-zinc-800 rounded p-2">{msg}</div>}
      </div>
    </aside>
  );
};
