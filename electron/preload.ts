import { contextBridge, ipcRenderer, webUtils } from 'electron';

const call = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('motionflowAPI', {
  openMedia: call('dialog:openMedia'),
  openFonts: call('dialog:openFonts'),
  geminiTest: call('gemini:test'),
  geminiPlanScenes: call('gemini:planScenes'),
  geminiTranscribe: call('gemini:transcribe'),
  geminiRewrite: call('gemini:rewrite'),
  geminiSeo: call('gemini:seo'),
  agentDetect: call('agent:detect'),
  extractZipBundle: call('zip:extractBundle'),
  inputOpenFolder: call('input:openFolder'),
  inputInspectFiles: call('input:inspectFiles'),
  inputCheckUrl: call('input:checkUrl'),
  inputDownloadUrl: call('input:downloadUrl'),
  inputCancelDownload: call('input:cancelDownload'),
  onDownloadProgress: (cb: (p: { url: string; received: number; totalBytes: number }) => void) => {
    const listener = (_e: unknown, p: { url: string; received: number; totalBytes: number }) => cb(p);
    ipcRenderer.on('input:downloadProgress', listener);
    return () => ipcRenderer.removeListener('input:downloadProgress', listener);
  },
  keysSave: call('keys:save'),
  keysLoad: call('keys:load'),
  mediaCheckMissing: call('media:checkMissing'),
  mediaRelink: call('media:relink'),
  recorderGetSources: call('recorder:getSources'),
  recorderSaveRecording: call('recorder:save'),
  recorderStartClicks: call('recorder:startClicks'),
  recorderStopClicks: call('recorder:stopClicks'),
  onRecorderClick: (cb: (click: { timestampMs: number; x: number; y: number; button: 'left' | 'right' | 'middle'; enabled: boolean; zoomScale: number }) => void) => {
    const listener = (_e: unknown, click: { timestampMs: number; x: number; y: number; button: 'left' | 'right' | 'middle'; enabled: boolean; zoomScale: number }) => cb(click);
    ipcRenderer.on('recorder:click', listener);
    return () => ipcRenderer.removeListener('recorder:click', listener);
  },
  agentRun: call('agent:run'),
  onAgentCommand: (cb: (cmd: { type: string; payload: any }) => void) => {
    const listener = (_e: unknown, cmd: { type: string; payload: any }) => cb(cmd);
    ipcRenderer.on('agent:command', listener);
    return () => ipcRenderer.removeListener('agent:command', listener);
  },
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  readText: call('file:readText'),
  saveProject: call('project:save'),
  loadProject: call('project:load'),
  saveText: call('text:save'),
  selectExportPath: call('export:selectPath'),
  exportStart: call('export:start'),
  exportFrame: call('export:frame'),
  exportFinish: call('export:finish'),
  exportCancel: call('export:cancel'),
  detectEncoders: call('export:detectEncoders'),
  exportValidate: call('export:validate'),
  onExportProgress: (cb: (prog: { outTimeSec: number; encodeProgress: number; encodeFps: number; speed?: string }) => void) => {
    const listener = (_e: unknown, prog: { outTimeSec: number; encodeProgress: number; encodeFps: number; speed?: string }) => cb(prog);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },
  showItem: call('shell:showItem'),
  ttsTest: call('tts:test'),
  ttsListVoices: call('tts:listVoices'),
  ttsGenerate: call('tts:generate'),
  detectSilence: call('audio:detectSilence'),
  transcribeAudio: call('captions:transcribe'),
  aiPlanScenes: call('ai:planScenes')
});
