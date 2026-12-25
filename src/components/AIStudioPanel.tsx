import React, { useState } from 'react';
import { Bot, Clapperboard, FileJson, Film, Mic, Play, Scissors, Sparkles, Subtitles } from 'lucide-react';
import { CaptionStyle, Clip } from '../schema/project';
import {
  StoryboardScene,
  analyzeTimelineDirector,
  buildStoryboardFromScript,
  buildWordTimestamps,
  buildVideoFromSrt,
  exportCaptionsToJson,
  storyboardToClips
} from '../services/aiStudio';
import { exportProjectToSrt } from '../services/autoDirector';
import { parseSrt } from '../services/srt';
import { registerCustomFont, registerAllCustomFonts } from '../services/fonts';
import { BundleFile, buildProjectFromZipAndPlan } from '../services/skillPlan';
import { useEditorStore } from '../store/useEditorStore';
import { SilenceSegment, TTSProvider, TTSVoiceItem } from '../types/global';

type StudioTab = 'storyboard' | 'captions' | 'voice' | 'broll' | 'director' | 'subtitle' | 'gemini' | 'srt_video' | 'coding_agents' | 'zip_skill';

function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AIStudioPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { project, activeCaptionStyle, applyCaptionStyleToExisting, updateClip, addAudioClip, splitClipAtPlayhead, setPlayheadSec, setSelectedClipId, loadProject } = useEditorStore();
  const [tab, setTab] = useState<StudioTab>('storyboard');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // 1. Script to Video / Storyboard
  const [scriptText, setScriptText] = useState(
    'এক সাধারণ তরুণের অসাধারণ যাত্রা\n১৯৯৫ সালে শুরু হয়েছিল নতুন ইতিহাস\nমাত্র ৫০০ ডলার দিয়ে শুরু করে গড়ে তুলেছেন বড় ব্যবসা\nকীভাবে বদলে গেল পুরো জীবন?\nস্বপ্ন দেখলে তা পূরণ হবেই\nভিডিওটি ভালো লাগলে সাবস্ক্রাইব করুন'
  );
  const [baseDur, setBaseDur] = useState(3.2);
  const [autoSfx, setAutoSfx] = useState(true);
  const [storyboard, setStoryboard] = useState<StoryboardScene[]>([]);
  const [orKey, setOrKey] = useState('');
  const [orModel, setOrModel] = useState('openai/gpt-4o-mini');

  // 2. Auto Captions (Whisper/Word-level)
  const [sttKey, setSttKey] = useState('');
  const [sttEndpoint, setSttEndpoint] = useState('https://api.openai.com/v1/audio/transcriptions');
  const [sttLang, setSttLang] = useState('bn');

  // 3. Voice Studio (Multi-provider)
  const [ttsProvider, setTtsProvider] = useState<TTSProvider>('cartesia');
  const [ttsKey, setTtsKey] = useState('');
  const [ttsModel, setTtsModel] = useState('sonic-multilingual');
  const [ttsVoiceId, setTtsVoiceId] = useState('');
  const [voices, setVoices] = useState<TTSVoiceItem[]>([]);
  const [voiceText, setVoiceText] = useState('স্বাগতম! MotionFlow AI Studio দিয়ে বাংলা ভয়েস তৈরি হচ্ছে।');

  // 5. Auto Director
  const [silences, setSilences] = useState<SilenceSegment[]>([]);
  const directorSuggestions = analyzeTimelineDirector(project);

  // 6. Subtitle Designer
  const [hiColor, setHiColor] = useState('#f2c25b');

  // 7. Gemini AI (BYOK)
  const [gemKey, setGemKey] = useState('');
  const [gemModel, setGemModel] = useState('gemini-2.5-flash');
  const [gemOut, setGemOut] = useState('');

  // 8. SRT to Video Edit
  const [srtRaw, setSrtRaw] = useState(
`1
00:00:00,000 --> 00:00:03,200
এক সাধারণ তরুণের অসাধারণ যাত্রা

2
00:00:03,200 --> 00:00:06,500
১৯৯৫ সালে শুরু হয়েছিল নতুন ইতিহাস

3
00:00:06,500 --> 00:00:09,800
কীভাবে বদলে গেল পুরো জীবন?`
  );
  const [srtAutoSfx, setSrtAutoSfx] = useState(true);
  const [srtBgm, setSrtBgm] = useState(true);
  const [srtKeepAudio, setSrtKeepAudio] = useState(true);
  const [srtMergeShort, setSrtMergeShort] = useState(true);

  // 9. Coding Agents (Claude Code / Codex / OpenCode)
  const [agents, setAgents] = useState<{ id: 'claude' | 'codex' | 'opencode'; name: string; available: boolean }[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<'claude' | 'codex' | 'opencode'>('claude');
  const [agentPrompt, setAgentPrompt] = useState('একটি ৩০ সেকেন্ডের মোটিভেশনাল বাংলা রিলস স্ক্রিপ্ট ও স্টোরিবোর্ড বানাও।');

  // 10. Claude Free ZIP + MotionFlow Skill One-Click Import
  const [bundleFiles, setBundleFiles] = useState<BundleFile[]>([]);
  const [bundleName, setBundleName] = useState('');
  const [skillJson, setSkillJson] = useState('');

  const handleGenerateStoryboard = () => {
    const sb = buildStoryboardFromScript(scriptText, baseDur, project.assets);
    setStoryboard(sb);
    setMsg(`✅ ${sb.length}টি সিনের ভিজ্যুয়াল স্টোরিবোর্ড তৈরি হয়েছে!`);
  };

  const handleOpenRouterPlan = async () => {
    if (!window.motionflowAPI?.aiPlanScenes) return setMsg('ডেস্কটপ অ্যাপে OpenRouter চালান');
    if (!orKey.trim()) return setMsg('OpenRouter API Key দিন');
    setBusy(true);
    try {
      const raw = await window.motionflowAPI.aiPlanScenes({ apiKey: orKey.trim(), model: orModel, script: scriptText });
      const parsed = JSON.parse(raw);
      const local = buildStoryboardFromScript(scriptText, baseDur, project.assets);
      const merged: StoryboardScene[] = (parsed.scenes || []).map((s: any, i: number) => ({
        ...(local[i] || local[0]),
        id: `ai_${i}`,
        index: i + 1,
        text: String(s.text || ''),
        durationSec: Math.max(2, Math.min(6.5, Number(s.durationSec || 3.2))),
        layout: s.layout || 'reveal',
        tone: s.tone || 'grad',
        transition: s.transition || 'fade',
        kicker: s.kicker,
        sub: s.sub,
        brollKeywords: Array.isArray(s.brollKeywords) && s.brollKeywords.length ? s.brollKeywords : (local[i]?.brollKeywords || ['cinematic'])
      }));
      setStoryboard(merged);
      setMsg(`✨ AI (${orModel}) ${merged.length}টি সিন সাজিয়েছে!`);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const applyStoryboard = () => {
    if (storyboard.length === 0) return;
    const newClips = storyboardToClips(storyboard, project.assets, activeCaptionStyle, autoSfx);
    loadProject({ ...project, clips: newClips, updatedAt: new Date().toISOString() });
    setMsg('✅ স্টোরিবোর্ড টাইমলাইনে যুক্ত হয়েছে!');
    onClose();
  };

  const handleSyncWordsOffline = () => {
    const updated = project.clips.map((c) =>
      c.trackId === 't_caption' && c.text
        ? { ...c, words: buildWordTimestamps(c.text, c.startSec, c.durationSec) }
        : c
    );
    loadProject({ ...project, clips: updated, updatedAt: new Date().toISOString() });
    setMsg('✅ সব ক্যাপশনে Word-level Timestamp যুক্ত হয়েছে!');
  };

  const handleTranscribeSelectedAudio = async () => {
    const audioClip = project.clips.find((c) => c.trackId === 't_audio' && c.src);
    if (!audioClip?.src) return setMsg('টাইমলাইনে একটি অডিও ক্লিপ রাখুন');
    if (!window.motionflowAPI?.transcribeAudio) return setMsg('ডেস্কটপ অ্যাপে চালান');
    if (!sttKey.trim()) return setMsg('Whisper/OpenAI/Groq API Key দিন');
    setBusy(true);
    try {
      const res = await window.motionflowAPI.transcribeAudio({
        src: audioClip.src,
        apiKey: sttKey.trim(),
        endpoint: sttEndpoint,
        language: sttLang
      });
      const newCap: Clip = {
        id: `cap_ai_${Date.now()}`,
        trackId: 't_caption',
        type: 'caption',
        layout: 'reveal',
        label: 'AI Caption',
        startSec: audioClip.startSec,
        durationSec: audioClip.durationSec,
        trimStartSec: 0,
        text: res.text,
        words: res.words.length ? res.words : buildWordTimestamps(res.text, audioClip.startSec, audioClip.durationSec),
        tone: 'none',
        transition: 'fade',
        fontFamily: 'sans',
        accentColor: '#f2c25b',
        captionStyle: 'word_highlight',
        highlightColor: hiColor,
        fitMode: 'center',
        color: { brightness: 1, contrast: 1, saturation: 1, bw: false },
        greenScreen: { enabled: false, keyColor: '#00ff00', similarity: 0.35 },
        volume: 1,
        transform: { scale: 1, x: 0, y: 0, opacity: 1 }
      };
      loadProject({ ...project, clips: [...project.clips, newCap], updatedAt: new Date().toISOString() });
      setMsg(`✅ ${newCap.words?.length || 0}টি শব্দের টাইমস্ট্যাম্প তৈরি হয়েছে!`);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadVoices = async () => {
    if (!window.motionflowAPI?.ttsListVoices) return setMsg('ডেস্কটপ অ্যাপে চালান');
    if (!ttsKey.trim()) return setMsg('API Key দিন');
    setBusy(true);
    const list = await window.motionflowAPI.ttsListVoices({ provider: ttsProvider, apiKey: ttsKey.trim() });
    setVoices(list);
    if (list[0]) setTtsVoiceId(list[0].id);
    setMsg(list.length ? `✅ ${list.length}টি ভয়েস পাওয়া গেছে!` : 'কোনো ভয়েস পাওয়া যায়নি — Key চেক করুন');
    setBusy(false);
  };

  const handleGenerateVoice = async () => {
    if (!window.motionflowAPI?.ttsGenerate) return setMsg('ডেস্কটপ অ্যাপে চালান');
    if (!ttsKey.trim() || !ttsVoiceId.trim()) return setMsg('API Key ও Voice নির্বাচন করুন');
    setBusy(true);
    try {
      const res = await window.motionflowAPI.ttsGenerate({
        provider: ttsProvider,
        apiKey: ttsKey.trim(),
        voiceId: ttsVoiceId.trim(),
        text: voiceText,
        language: 'bn',
        modelId: ttsModel
      });
      addAudioClip(`VO (${ttsProvider})`, res.src, res.durationSec, 1);
      setMsg(`✅ ভয়েস তৈরি হয়েছে (${res.durationSec.toFixed(1)}s) ও টাইমলাইনে যুক্ত হয়েছে!`);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDetectSilence = async () => {
    const target = project.clips.find((c) => (c.trackId === 't_audio' || c.type === 'video') && c.src);
    if (!target?.src) return setMsg('অডিও/ভিডিও ক্লিপ যুক্ত করুন');
    if (!window.motionflowAPI?.detectSilence) return setMsg('ডেস্কটপ অ্যাপে FFmpeg Silence Detection চলবে');
    setBusy(true);
    try {
      const found = await window.motionflowAPI.detectSilence({ src: target.src });
      setSilences(found);
      setMsg(found.length ? `🔍 ${found.length}টি সাইলেন্ট অংশ পাওয়া গেছে!` : '✅ কোনো বড় নীরবতা পাওয়া যায়নি');
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyDirectorSuggestions = () => {
    directorSuggestions.forEach((s) => {
      updateClip(s.clipId, { transition: s.recommendedTransition });
    });
    setMsg(`✅ ${directorSuggestions.length}টি সিনের ট্রানজিশন অপটিমাইজ করা হয়েছে!`);
  };

  const applyHighlightColorAll = (hex: string) => {
    setHiColor(hex);
    const updated = project.clips.map((c) =>
      c.trackId === 't_caption' ? { ...c, highlightColor: hex } : c
    );
    loadProject({ ...project, clips: updated, updatedAt: new Date().toISOString() });
  };

  const handleAddCustomFont = async () => {
    let added: { id: string; name: string; family: string; src: string }[] = [];
    if (window.motionflowAPI?.openFonts) {
      const picked = await window.motionflowAPI.openFonts();
      added = picked.map((f) => ({ id: `fnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ...f }));
    } else {
      await new Promise<void>((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.ttf,.otf,.woff,.woff2';
        input.multiple = true;
        input.onchange = () => {
          const files = Array.from(input.files || []);
          added = files.map((file) => {
            const raw = file.name.replace(/\.[^.]+$/, '');
            return {
              id: `fnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: raw,
              family: `MF_${raw.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
              src: URL.createObjectURL(file)
            };
          });
          resolve();
        };
        input.click();
      });
    }
    if (added.length === 0) return;
    for (const f of added) await registerCustomFont(f);
    const nextFonts = [...(project.customFonts || []), ...added];
    loadProject({ ...project, customFonts: nextFonts, updatedAt: new Date().toISOString() });
    setMsg(`✅ ${added.length}টি কাস্টম ফন্ট যুক্ত হয়েছে!`);
  };

  const applyCustomFontToAllCaptions = (family?: string) => {
    const updated = project.clips.map((c) =>
      c.trackId === 't_caption' ? { ...c, customFontFamily: family } : c
    );
    loadProject({ ...project, clips: updated, updatedAt: new Date().toISOString() });
    setMsg(family ? `✅ কাস্টম ফন্ট সব ক্যাপশনে বসেছে!` : '✅ ডিফল্ট বাংলা ফন্টে ফিরে গেছে');
  };

  const handleGeminiTest = async () => {
    if (!window.motionflowAPI?.geminiTest) return setMsg('ডেস্কটপ অ্যাপে চালান');
    setBusy(true);
    const res = await window.motionflowAPI.geminiTest({ apiKey: gemKey, model: gemModel });
    setMsg(res.ok ? `✅ ${res.message}` : `❌ ${res.message}`);
    setBusy(false);
  };

  const handleGeminiStoryboard = async () => {
    if (!window.motionflowAPI?.geminiPlanScenes) return setMsg('ডেস্কটপ অ্যাপে চালান');
    if (!gemKey.trim()) return setMsg('আপনার Gemini API Key দিন');
    setBusy(true);
    try {
      const raw = await window.motionflowAPI.geminiPlanScenes({ apiKey: gemKey.trim(), model: gemModel, script: scriptText });
      const parsed = JSON.parse(raw);
      const local = buildStoryboardFromScript(scriptText, baseDur, project.assets);
      const merged: StoryboardScene[] = (parsed.scenes || []).map((s: any, i: number) => ({
        ...(local[i] || local[0]),
        id: `gem_${i}`,
        index: i + 1,
        text: String(s.text || ''),
        durationSec: Math.max(2, Math.min(6.5, Number(s.durationSec || 3.2))),
        layout: s.layout || 'reveal',
        tone: s.tone || 'grad',
        transition: s.transition || 'fade',
        kicker: s.kicker,
        sub: s.sub,
        brollKeywords: Array.isArray(s.brollKeywords) && s.brollKeywords.length ? s.brollKeywords : ['cinematic']
      }));
      setStoryboard(merged);
      setTab('storyboard');
      setMsg(`✨ Gemini ${merged.length}টি সিন স্টোরিবোর্ডে সাজিয়েছে!`);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleGeminiTranscribe = async () => {
    const audioClip = project.clips.find((c) => (c.trackId === 't_audio' || c.type === 'video') && c.src);
    if (!audioClip?.src) return setMsg('টাইমলাইনে একটি অডিও/ভিডিও ক্লিপ রাখুন');
    if (!window.motionflowAPI?.geminiTranscribe) return setMsg('ডেস্কটপ অ্যাপে চালান');
    if (!gemKey.trim()) return setMsg('আপনার Gemini API Key দিন');
    setBusy(true);
    try {
      const res = await window.motionflowAPI.geminiTranscribe({ apiKey: gemKey.trim(), model: gemModel, src: audioClip.src, language: sttLang });
      const newClips: Clip[] = res.segments.length
        ? res.segments.map((seg, idx) => ({
            id: `gemcap_${Date.now()}_${idx}`,
            trackId: 't_caption',
            type: 'caption',
            layout: 'reveal',
            label: `Gemini Cap ${idx + 1}`,
            startSec: Number(seg.startSec || 0),
            durationSec: Math.max(0.5, Number(seg.endSec || 2) - Number(seg.startSec || 0)),
            trimStartSec: 0,
            text: String(seg.text || '').trim(),
            words: buildWordTimestamps(String(seg.text || '').trim(), Number(seg.startSec || 0), Math.max(0.5, Number(seg.endSec || 2) - Number(seg.startSec || 0))),
            tone: 'none',
            transition: 'fade',
            fontFamily: 'sans',
            accentColor: '#f2c25b',
            captionStyle: activeCaptionStyle,
            highlightColor: hiColor,
            fitMode: 'center',
            color: { brightness: 1, contrast: 1, saturation: 1, bw: false },
            greenScreen: { enabled: false, keyColor: '#00ff00', similarity: 0.35 },
            volume: 1,
            transform: { scale: 1, x: 0, y: 0, opacity: 1 }
          }))
        : [];
      if (newClips.length) {
        loadProject({ ...project, clips: [...project.clips, ...newClips], updatedAt: new Date().toISOString() });
        setMsg(`✅ Gemini ${newClips.length}টি বাংলা/ইংরেজি ক্যাপশন তৈরি করেছে!`);
      } else {
        setGemOut(res.text);
        setMsg('✅ ট্রান্সক্রিপশন সম্পন্ন হয়েছে!');
      }
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleGeminiRewrite = async (mode: string) => {
    if (!window.motionflowAPI?.geminiRewrite) return setMsg('ডেস্কটপ অ্যাপে চালান');
    if (!gemKey.trim()) return setMsg('আপনার Gemini API Key দিন');
    setBusy(true);
    try {
      const out = await window.motionflowAPI.geminiRewrite({ apiKey: gemKey.trim(), model: gemModel, text: scriptText, mode });
      setGemOut(out);
      setMsg('✅ Gemini আউটপুট তৈরি হয়েছে — চাইলে Apply to Script চাপুন');
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleGeminiSeo = async () => {
    if (!window.motionflowAPI?.geminiSeo) return setMsg('ডেস্কটপ অ্যাপে চালান');
    if (!gemKey.trim()) return setMsg('আপনার Gemini API Key দিন');
    setBusy(true);
    try {
      const out = await window.motionflowAPI.geminiSeo({ apiKey: gemKey.trim(), model: gemModel, script: scriptText });
      setGemOut(out);
      setMsg('✅ Title, Hook, Description ও Hashtag তৈরি হয়েছে!');
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSrtFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.srt,.txt';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const text = await f.text();
      setSrtRaw(text);
      const count = parseSrt(text).length;
      setMsg(`✅ ${f.name} লোড হয়েছে (${count}টি ক্যাপশন কিউ)`);
    };
    input.click();
  };

  const handleBuildSrtVideo = () => {
    const cues = parseSrt(srtRaw);
    if (cues.length === 0) return setMsg('❌ বৈধ .SRT টাইমস্ট্যাম্প পাওয়া যায়নি');
    const customFont = project.customFonts?.[0]?.family;
    const generated = buildVideoFromSrt(
      cues,
      project.assets,
      activeCaptionStyle,
      hiColor,
      customFont,
      srtAutoSfx,
      srtBgm,
      srtMergeShort
    );
    const preserved = srtKeepAudio
      ? project.clips.filter((c) => c.trackId === 't_audio' && c.role === 'voice')
      : [];
    loadProject({
      ...project,
      clips: [...generated, ...preserved],
      updatedAt: new Date().toISOString()
    });
    setMsg(`✅ ${cues.length}টি SRT কিউ থেকে সম্পূর্ণ টাইমলাইন তৈরি হয়েছে!`);
    onClose();
  };

  const handleDetectAgents = async () => {
    if (!window.motionflowAPI?.agentDetect) return setMsg('ডেস্কটপ অ্যাপে চালান');
    setBusy(true);
    const list = await window.motionflowAPI.agentDetect();
    setAgents(list);
    const first = list.find((a) => a.available);
    if (first) setSelectedAgent(first.id);
    setMsg(`শনাক্ত হয়েছে: ${list.filter((a) => a.available).map((a) => a.name).join(', ') || 'কোনো CLI পাওয়া যায়নি'}`);
    setBusy(false);
  };

  const handleRunAgent = async () => {
    if (!window.motionflowAPI?.agentRun) return setMsg('ডেস্কটপ অ্যাপে চালান');
    setBusy(true);
    setMsg(`${selectedAgent} চলছে...`);
    try {
      const res = await window.motionflowAPI.agentRun({ agent: selectedAgent, prompt: agentPrompt });
      if (!res.ok) return setMsg(`❌ ${res.output}`);
      const jsonMatch = res.output.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : res.output);
      const local = buildStoryboardFromScript(agentPrompt, baseDur, project.assets);
      const merged: StoryboardScene[] = (parsed.scenes || []).map((s: any, i: number) => ({
        ...(local[0] || {}),
        id: `cli_${i}`,
        index: i + 1,
        text: String(s.text || ''),
        durationSec: Math.max(2, Math.min(6.5, Number(s.durationSec || 3.2))),
        layout: s.layout || 'reveal',
        tone: s.tone || 'grad',
        bw: false,
        transition: s.transition || 'fade',
        kicker: s.kicker,
        sub: s.sub,
        brollKeywords: ['cinematic']
      }));
      if (merged.length === 0) return setMsg('❌ এজেন্ট কোনো সিন JSON রিটার্ন করেনি');
      const clips = storyboardToClips(merged, project.assets, activeCaptionStyle, autoSfx);
      loadProject({ ...project, clips, updatedAt: new Date().toISOString() });
      setMsg(`✅ ${selectedAgent} সরাসরি ${merged.length}টি সিন টাইমলাইনে সাজিয়ে দিয়েছে!`);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePickAssetZip = async () => {
    if (!window.motionflowAPI?.extractZipBundle) return setMsg('ডেস্কটপ অ্যাপে ZIP এক্সট্র্যাক্ট চলবে');
    setBusy(true);
    try {
      const res = await window.motionflowAPI.extractZipBundle();
      if (res.ok) {
        setBundleFiles(res.files);
        setBundleName(res.zipName || 'assets.zip');
        setMsg(`✅ ${res.zipName} আনজিপ হয়েছে (${res.files.length}টি অ্যাসেট পাওয়া গেছে)!`);
      }
    } catch (e: any) {
      setMsg(`❌ ZIP এরর: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleOneClickBuildFromSkill = async () => {
    if (!skillJson.trim()) return setMsg('❌ Claude-এর তৈরি motionflow-plan.json কোড পেস্ট করুন');
    setBusy(true);
    try {
      const res = buildProjectFromZipAndPlan(project, bundleFiles, skillJson);
      await registerAllCustomFonts(res.fontsToRegister);
      loadProject(res.project);
      const missNote = res.missing.length ? ` (মিসিং: ${res.missing.slice(0, 3).join(', ')})` : '';
      setMsg(`🎉 One-Click সম্পন্ন! ${res.project.clips.length}টি ক্লিপ ও ${res.matched}টি অ্যাসেট সংযুক্ত হয়েছে${missNote}`);
      onClose();
    } catch (e: any) {
      setMsg(`❌ JSON এরর: ${e.message?.slice(0, 140)}`);
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: StudioTab; label: string; icon: any }[] = [
    { id: 'storyboard', label: '1. Script to Video', icon: Clapperboard },
    { id: 'captions', label: '2. Auto Captions', icon: FileJson },
    { id: 'voice', label: '3. Voice Studio', icon: Mic },
    { id: 'broll', label: '4. Smart B-Roll', icon: Film },
    { id: 'director', label: '5. Auto Director', icon: Scissors },
    { id: 'subtitle', label: '6. Subtitle Designer', icon: Subtitles },
    { id: 'gemini', label: '7. Gemini AI (BYOK)', icon: Bot },
    { id: 'srt_video', label: '8. SRT to Video Edit', icon: Clapperboard },
    { id: 'coding_agents', label: '9. Claude / Codex / OpenCode', icon: Bot },
    { id: 'zip_skill', label: '10. ZIP + Skill Import', icon: Sparkles }
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-[960px] max-w-full h-[640px] max-h-[92vh] bg-zinc-900 border border-zinc-700 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="h-12 px-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-950">
          <div className="flex items-center gap-2 font-bold text-amber-300 text-sm">
            <Sparkles className="w-4 h-4" /> AI Video Production Studio (6-in-1)
          </div>
          <button onClick={onClose} className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs">বন্ধ করুন</button>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* Left Tab Nav */}
          <div className="w-52 bg-zinc-950/70 border-r border-zinc-800 p-2 flex flex-col gap-1 shrink-0">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => { setTab(t.id); setMsg(''); }}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium text-left transition ${
                    tab === t.id ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40' : 'text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" /> {t.label}
                </button>
              );
            })}
          </div>

          {/* Content Area */}
          <div className="flex-1 p-4 overflow-y-auto text-xs flex flex-col gap-3">
            {tab === 'storyboard' && (
              <>
                <div className="font-semibold text-sm text-white">Script → Scene, Timeline & Visual Storyboard</div>
                <textarea value={scriptText} onChange={(e) => setScriptText(e.target.value)} rows={5} className="bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 leading-relaxed" />
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={handleGenerateStoryboard} className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold">Generate Storyboard (Offline)</button>
                  <label className="flex items-center gap-1.5 text-zinc-300"><input type="checkbox" checked={autoSfx} onChange={(e) => setAutoSfx(e.target.checked)} /> Auto SFX</label>
                  <input type="number" step={0.2} min={2} max={6.5} value={baseDur} onChange={(e) => setBaseDur(Number(e.target.value))} className="w-16 bg-zinc-950 border border-zinc-700 rounded px-2 py-1" />
                  <span className="text-zinc-500">s/scene</span>
                </div>
                <div className="flex items-center gap-2 bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                  <Bot className="w-4 h-4 text-sky-400 shrink-0" />
                  <input type="password" value={orKey} onChange={(e) => setOrKey(e.target.value)} placeholder="Optional OpenRouter API Key" className="flex-1 bg-transparent border border-zinc-700 rounded px-2 py-1" />
                  <input value={orModel} onChange={(e) => setOrModel(e.target.value)} className="w-40 bg-transparent border border-zinc-700 rounded px-2 py-1" />
                  <button disabled={busy} onClick={handleOpenRouterPlan} className="px-3 py-1 rounded bg-sky-500 text-zinc-950 font-semibold">AI Plan</button>
                </div>
                {storyboard.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-300">Visual Storyboard ({storyboard.length} scenes)</span>
                      <button onClick={applyStoryboard} className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold">Apply Storyboard to Timeline</button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {storyboard.map((sc) => (
                        <div key={sc.id} className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 flex flex-col gap-1">
                          <div className="flex justify-between text-[10px] text-amber-300 font-bold">
                            <span>#{sc.index} • {sc.layout}</span>
                            <span>{sc.durationSec}s • {sc.transition}</span>
                          </div>
                          <div className="text-white font-medium">{sc.text}</div>
                          <div className="text-[10px] text-zinc-400">B-Roll: {sc.brollKeywords.join(', ')} • SFX: {sc.sfxName}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'captions' && (
              <>
                <div className="font-semibold text-sm text-white">Auto Captions — Word-level Timestamp, SRT & JSON</div>
                <div className="grid grid-cols-3 gap-2">
                  <button onClick={handleSyncWordsOffline} className="py-2 rounded-lg bg-amber-400 text-zinc-950 font-semibold">Sync Word Timestamps (Offline)</button>
                  <button onClick={() => downloadText('captions.srt', exportProjectToSrt(project))} className="py-2 rounded-lg bg-emerald-500 text-zinc-950 font-semibold">Export .SRT</button>
                  <button onClick={() => downloadText('captions-words.json', exportCaptionsToJson(project), 'application/json')} className="py-2 rounded-lg bg-sky-500 text-zinc-950 font-semibold">Export Word JSON</button>
                </div>
                <div className="border-t border-zinc-800 pt-3 flex flex-col gap-2">
                  <div className="font-medium text-zinc-300">AI Transcription (Whisper / OpenAI / Groq BYOK)</div>
                  <input type="password" value={sttKey} onChange={(e) => setSttKey(e.target.value)} placeholder="API Key" className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
                  <input value={sttEndpoint} onChange={(e) => setSttEndpoint(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
                  <div className="flex gap-2">
                    <select value={sttLang} onChange={(e) => setSttLang(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5">
                      <option value="bn">বাংলা (bn)</option>
                      <option value="en">English (en)</option>
                    </select>
                    <button disabled={busy} onClick={handleTranscribeSelectedAudio} className="px-4 py-1.5 rounded bg-sky-500 text-zinc-950 font-semibold">Transcribe Timeline Audio</button>
                  </div>
                </div>
              </>
            )}

            {tab === 'voice' && (
              <>
                <div className="font-semibold text-sm text-white">Voice Studio (Cartesia, ElevenLabs & OpenAI TTS)</div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={ttsProvider}
                    onChange={(e) => {
                      const p = e.target.value as TTSProvider;
                      setTtsProvider(p);
                      setTtsModel(p === 'elevenlabs' ? 'eleven_multilingual_v2' : p === 'openai' ? 'tts-1' : 'sonic-multilingual');
                    }}
                    className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5"
                  >
                    <option value="cartesia">Cartesia (48kHz)</option>
                    <option value="elevenlabs">ElevenLabs</option>
                    <option value="openai">OpenAI / Compatible</option>
                  </select>
                  <input value={ttsModel} onChange={(e) => setTtsModel(e.target.value)} placeholder="Model ID" className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
                </div>
                <div className="flex gap-2">
                  <input type="password" value={ttsKey} onChange={(e) => setTtsKey(e.target.value)} placeholder="Provider API Key (BYOK)" className="flex-1 bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
                  <button disabled={busy} onClick={handleLoadVoices} className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700">Load Voices</button>
                </div>
                {voices.length > 0 ? (
                  <select value={ttsVoiceId} onChange={(e) => setTtsVoiceId(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5">
                    {voices.map((v) => <option key={v.id} value={v.id}>{v.name} {v.language ? `(${v.language})` : ''}</option>)}
                  </select>
                ) : (
                  <input value={ttsVoiceId} onChange={(e) => setTtsVoiceId(e.target.value)} placeholder="Voice ID / Name" className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
                )}
                <textarea value={voiceText} onChange={(e) => setVoiceText(e.target.value)} rows={3} className="bg-zinc-950 border border-zinc-700 rounded p-2" />
                <button disabled={busy} onClick={handleGenerateVoice} className="py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold">Generate Voice & Add to Timeline</button>
              </>
            )}

            {tab === 'broll' && (
              <>
                <div className="font-semibold text-sm text-white">Smart B-Roll & SFX Suggestions</div>
                {storyboard.length === 0 ? (
                  <button onClick={handleGenerateStoryboard} className="px-3 py-2 rounded-lg bg-amber-400 text-zinc-950 font-semibold self-start">স্ক্রিপ্ট বিশ্লেষণ করে B-Roll সাজান</button>
                ) : (
                  <div className="flex flex-col gap-2">
                    {storyboard.map((sc) => (
                      <div key={sc.id} className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">#{sc.index}: {sc.text}</div>
                          <div className="text-[11px] text-sky-300">Search: {sc.brollKeywords.join(' · ')}</div>
                          <div className="text-[10px] text-zinc-400">Matched: {sc.matchedAssetName || 'Fallback Graphic Card'} | SFX: {sc.sfxName}</div>
                        </div>
                        {sc.sfxFile && (
                          <button onClick={() => { new Audio(sc.sfxFile).play().catch(() => {}); }} className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 shrink-0" title="Preview SFX">
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === 'director' && (
              <>
                <div className="font-semibold text-sm text-white">Auto Director — Cuts, Transitions & Silence Removal</div>
                <div className="flex gap-2">
                  <button disabled={busy} onClick={handleDetectSilence} className="px-3 py-1.5 rounded-lg bg-sky-500 text-zinc-950 font-semibold">Detect Silence (FFmpeg)</button>
                  <button onClick={handleApplyDirectorSuggestions} disabled={directorSuggestions.length === 0} className="px-3 py-1.5 rounded-lg bg-amber-400 text-zinc-950 font-semibold disabled:opacity-40">Apply All Transition Suggestions</button>
                </div>
                {silences.length > 0 && (
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="font-semibold text-rose-300 mb-1">পাওয়া সাইলেন্ট অংশ ({silences.length}):</div>
                    <div className="flex flex-wrap gap-1.5">
                      {silences.map((s, i) => (
                        <button
                          key={i}
                          onClick={() => { setPlayheadSec(s.startSec); splitClipAtPlayhead(); }}
                          className="px-2 py-1 rounded bg-zinc-800 hover:bg-rose-600/80 text-[11px]"
                        >
                          {s.startSec}s–{s.endSec}s ({s.durationSec}s)
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  {directorSuggestions.length === 0 && <div className="text-zinc-500">✅ টাইমলাইনের পেসিং ও ট্রানজিশন ইতিমধ্যে ভালো আছে।</div>}
                  {directorSuggestions.map((s, i) => (
                    <div key={i} className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-white">{s.label}</div>
                        <div className="text-[11px] text-zinc-400">{s.issue}</div>
                      </div>
                      {s.suggestedSplitAtSec && (
                        <button onClick={() => { setSelectedClipId(s.clipId); setPlayheadSec(s.suggestedSplitAtSec!); splitClipAtPlayhead(); }} className="px-2.5 py-1 rounded bg-rose-500 text-white font-semibold shrink-0">Cut</button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === 'subtitle' && (
              <>
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-white">Smart Subtitle Designer (১৫+ টেমপ্লেট ও কাস্টম ফন্ট)</div>
                  <button onClick={handleAddCustomFont} className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold">
                    + Add Custom Font (.ttf/.otf/.woff2)
                  </button>
                </div>

                {/* Custom Fonts Strip */}
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-zinc-400 mr-1">ফন্ট:</span>
                  <button onClick={() => applyCustomFontToAllCaptions(undefined)} className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px]">Default (Hind / Noto)</button>
                  {(project.customFonts || []).map((f) => (
                    <button key={f.id} onClick={() => applyCustomFontToAllCaptions(f.family)} className="px-2 py-1 rounded bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[11px]">
                      {f.name}
                    </button>
                  ))}
                  {(!project.customFonts || project.customFonts.length === 0) && (
                    <span className="text-zinc-500 text-[11px]">কোনো কাস্টম ফন্ট যোগ করা হয়নি — যেকোনো বাংলা .ttf/.otf আপলোড করুন</span>
                  )}
                </div>

                {/* 15+ Subtitle Templates */}
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'gradient_hero', label: 'Gradient Hero Stack', desc: 'হলুদ-সায়ান-সবুজ গ্রেডিয়েন্ট (হিরো স্টাইল)' },
                    { id: 'word_highlight', label: 'Word Highlight Pill', desc: 'প্রতিটি শব্দ পিল ব্যাকগ্রাউন্ডসহ' },
                    { id: 'karaoke', label: 'Karaoke Fill', desc: 'কথা বলার সাথে সাথে রঙিন' },
                    { id: 'bounce', label: 'Bounce Animated', desc: 'পপ-ইন বাউন্স + হাইলাইট' },
                    { id: 'hormozi_pop', label: 'Hormozi Punch', desc: 'মোটা স্ট্রোক ও পাঞ্চ হাইলাইট' },
                    { id: 'netflix_cinema', label: 'Cinema Yellow', desc: 'সিনেমাটিক হলুদ সাবটাইটেল' },
                    { id: 'typewriter', label: 'Typewriter Reveal', desc: 'একে একে শব্দ প্রকাশ' },
                    { id: 'fire_grad', label: 'Fire Sunset', desc: 'হলুদ→লাল গ্র্যাডিয়েন্ট' },
                    { id: 'royal_serif', label: 'Royal Gold Serif', desc: 'সেরিফ + সোনালী আন্ডারলাইন' },
                    { id: 'news_ticker', label: 'Breaking News Bar', desc: 'লাল বার + নিউজ হেডলাইন' },
                    { id: 'cyber_glitch', label: 'Cyber Glitch', desc: 'সায়ান-ম্যাজেন্টা গ্লিচ' },
                    { id: 'comic_stroke', label: 'Bold Comic Stroke', desc: 'ভারী বর্ডার ও উজ্জ্বল ফিল' },
                    { id: 'pastel_pill', label: 'Soft Glass Pill', desc: 'স্বচ্ছ গ্লাস পিল ক্যাপশন' },
                    { id: 'neon', label: 'Neon Cyber', desc: 'সায়ান নিয়ন বর্ডার' },
                    { id: 'glow', label: 'Gold Glow', desc: 'সোনালী গ্লো ইফেক্ট' },
                    { id: 'box', label: 'Classic Box', desc: 'ডার্ক ক্যাপশন বক্স' },
                    { id: 'minimal', label: 'Minimal Shadow', desc: 'ক্লিন শ্যাডো সাবটাইটেল' }
                  ] as { id: CaptionStyle; label: string; desc: string }[]).map((st) => (
                    <button
                      key={st.id}
                      onClick={() => { handleSyncWordsOffline(); applyCaptionStyleToExisting(st.id); setMsg(`✅ "${st.label}" সব ক্যাপশনে বসে গেছে!`); }}
                      className={`text-left p-2 rounded-lg border transition ${
                        activeCaptionStyle === st.id ? 'bg-amber-400/20 border-amber-400 text-amber-200' : 'bg-zinc-950 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      <div className="font-semibold text-white text-[11px]">{st.label}</div>
                      <div className="text-[10px] text-zinc-400">{st.desc}</div>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                  <span className="text-zinc-300">Highlight Color:</span>
                  {['#f2c25b', '#22d3ee', '#4ade80', '#fb7185', '#c084fc', '#f97316'].map((hex) => (
                    <button key={hex} onClick={() => applyHighlightColorAll(hex)} className="w-6 h-6 rounded-full border-2" style={{ backgroundColor: hex, borderColor: hiColor === hex ? '#fff' : 'transparent' }} />
                  ))}
                </div>
              </>
            )}

            {tab === 'gemini' && (
              <>
                <div className="font-semibold text-sm text-sky-300 flex items-center gap-1.5">
                  <Bot className="w-4 h-4" /> Gemini AI Engine (নিজের API Key দিন — BYOK)
                </div>
                <p className="text-[11px] text-zinc-400">
                  আপনার API Key শুধু আপনার কম্পিউটারে থাকবে—কোনো সার্ভারে সেভ হয় না।
                </p>
                <div className="flex gap-2">
                  <input type="password" value={gemKey} onChange={(e) => setGemKey(e.target.value)} placeholder="AIzaSy... (Gemini API Key)" className="flex-1 bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5" />
                  <select value={gemModel} onChange={(e) => setGemModel(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5">
                    <option value="gemini-2.5-flash">gemini-2.5-flash</option>
                    <option value="gemini-2.5-pro">gemini-2.5-pro</option>
                  </select>
                  <button disabled={busy} onClick={handleGeminiTest} className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700">Test</button>
                </div>

                <textarea value={scriptText} onChange={(e) => setScriptText(e.target.value)} rows={4} className="bg-zinc-950 border border-zinc-700 rounded-lg p-2 leading-relaxed" placeholder="স্ক্রিপ্ট বা ভিডিওর আইডিয়া লিখুন..." />

                <div className="grid grid-cols-3 gap-2">
                  <button disabled={busy} onClick={handleGeminiStoryboard} className="py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold">Script → Storyboard</button>
                  <button disabled={busy} onClick={handleGeminiTranscribe} className="py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold">Audio → Bangla Captions</button>
                  <button disabled={busy} onClick={handleGeminiSeo} className="py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold">Title / Hook / SEO</button>
                  <button disabled={busy} onClick={() => handleGeminiRewrite('punchy')} className="py-1.5 rounded bg-zinc-800 hover:bg-zinc-700">Punchy Rewrite</button>
                  <button disabled={busy} onClick={() => handleGeminiRewrite('expand')} className="py-1.5 rounded bg-zinc-800 hover:bg-zinc-700">Idea → 6-Line Script</button>
                  <button disabled={busy} onClick={() => handleGeminiRewrite('translate_en')} className="py-1.5 rounded bg-zinc-800 hover:bg-zinc-700">BN → English</button>
                </div>

                {gemOut && (
                  <div className="flex flex-col gap-1.5">
                    <textarea value={gemOut} onChange={(e) => setGemOut(e.target.value)} rows={5} className="bg-zinc-950 border border-zinc-700 rounded-lg p-2 leading-relaxed" />
                    <button onClick={() => { setScriptText(gemOut); setMsg('✅ স্ক্রিপ্টে বসানো হয়েছে!'); }} className="self-start px-3 py-1 rounded bg-sky-500 text-zinc-950 font-semibold">Apply Output to Script</button>
                  </div>
                )}
              </>
            )}

            {tab === 'srt_video' && (
              <>
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-emerald-300">SRT → Full Video Edit (Exact Timing Sync)</div>
                  <button onClick={handleLoadSrtFile} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700">
                    Load .SRT File
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400">
                  আপনার `.srt` পেস্ট বা আপলোড করুন—প্রতিটি টাইমস্ট্যাম্প অনুযায়ী অটো সিন, ক্যাপশন (`{activeCaptionStyle}` + Word Highlight), মিডিয়া ম্যাচ ও SFX এক ক্লিকেই টাইমলাইনে বসে যাবে।
                </p>
                <textarea
                  value={srtRaw}
                  onChange={(e) => setSrtRaw(e.target.value)}
                  rows={9}
                  className="bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 font-mono text-[11px] leading-relaxed"
                  placeholder="1&#10;00:00:00,000 --> 00:00:03,000&#10;আপনার বাংলা বা ইংরেজি লাইন..."
                />
                <div className="flex flex-wrap items-center gap-4 text-zinc-300">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={srtAutoSfx} onChange={(e) => setSrtAutoSfx(e.target.checked)} /> Auto SFX</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={srtBgm} onChange={(e) => setSrtBgm(e.target.checked)} /> Include BGM</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={srtKeepAudio} onChange={(e) => setSrtKeepAudio(e.target.checked)} /> Keep Existing Voiceover</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={srtMergeShort} onChange={(e) => setSrtMergeShort(e.target.checked)} /> Merge Ultra-Short (&lt;1.2s)</label>
                </div>
                <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2">
                  <span className="text-zinc-300">শনাক্তকৃত SRT কিউ: <strong className="text-amber-300">{parseSrt(srtRaw).length}</strong> টি | মিডিয়া বিন: <strong className="text-sky-300">{project.assets.filter((a) => a.kind === 'image' || a.kind === 'video').length}</strong> ফাইল</span>
                  <button onClick={handleBuildSrtVideo} className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold">
                    Build Video from SRT
                  </button>
                </div>
              </>
            )}

            {tab === 'coding_agents' && (
              <>
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-sky-300">Coding Agents Bridge (Claude Code · Codex · OpenCode)</div>
                  <button disabled={busy} onClick={handleDetectAgents} className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700">Scan Installed CLIs</button>
                </div>
                <p className="text-[11px] text-zinc-400">
                  আপনার পিসিতে ইনস্টল থাকা <strong>claude</strong>, <strong>codex</strong> বা <strong>opencode</strong> দিয়ে সরাসরি অটো টাইমলাইন বানান—কোনো কপি-পেস্ট ছাড়াই।
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(['claude', 'codex', 'opencode'] as const).map((id) => {
                    const info = agents.find((a) => a.id === id);
                    return (
                      <button
                        key={id}
                        onClick={() => setSelectedAgent(id)}
                        className={`p-2 rounded-lg border text-left ${selectedAgent === id ? 'bg-sky-500/20 border-sky-400' : 'bg-zinc-950 border-zinc-800'}`}
                      >
                        <div className="font-bold text-white capitalize">{id}</div>
                        <div className="text-[10px] text-zinc-400">{info ? (info.available ? '✅ Installed' : '❌ Not found') : 'Click Scan'}</div>
                      </button>
                    );
                  })}
                </div>
                <textarea value={agentPrompt} onChange={(e) => setAgentPrompt(e.target.value)} rows={4} className="bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 leading-relaxed" />
                <button disabled={busy} onClick={handleRunAgent} className="py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-bold">
                  Run {selectedAgent.toUpperCase()} & Build Timeline Automatically
                </button>
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-[10px] font-mono text-zinc-300 space-y-1">
                  <div className="text-amber-300 font-sans font-semibold">Local Automation Bridge (127.0.0.1:4789):</div>
                  <div>POST http://127.0.0.1:4789/scenes  (SceneJsonBundle)</div>
                  <div>POST http://127.0.0.1:4789/srt     {`{"srt":"..."}`}</div>
                  <div>POST http://127.0.0.1:4789/caption-style {`{"style":"gradient_hero"}`}</div>
                </div>
              </>
            )}

            {tab === 'zip_skill' && (
              <>
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-amber-300">Claude Free + motionflow Skill (One-Click ZIP Build)</div>
                  <button disabled={busy} onClick={handlePickAssetZip} className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold">
                    1. Upload Assets ZIP
                  </button>
                </div>
                <div className="text-[11px] text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2">
                  {bundleName ? (
                    <span>✅ লোড হয়েছে: <strong className="text-emerald-300">{bundleName}</strong> ({bundleFiles.length}টি ফাইল — ছবি/ভিডিও/ফন্ট/BGM/SFX)</span>
                  ) : (
                    <span className="text-zinc-400">Claude Free-তে যে ZIP ফাইল আপলোড করেছিলেন, একই ZIP এখানে দিন।</span>
                  )}
                </div>
                <textarea
                  value={skillJson}
                  onChange={(e) => setSkillJson(e.target.value)}
                  rows={10}
                  className="bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 font-mono text-[11px]"
                  placeholder='2. Claude Free ("motionflow" Skill) থেকে পাওয়া JSON কোড এখানে পেস্ট করুন...'
                />
                <button disabled={busy} onClick={handleOneClickBuildFromSkill} className="py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-sm">
                  ⚡ One-Click Automatic Video Edit
                </button>
              </>
            )}

            {msg && <div className="mt-auto bg-zinc-950 border border-amber-400/40 text-amber-200 rounded-lg p-2">{msg}</div>}
          </div>
        </div>
      </div>
    </div>
  );
};
