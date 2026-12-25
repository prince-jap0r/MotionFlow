import { Clip, Project } from '../schema/project';
import { toPlayableUrl } from '../services/media';

export const isVideoClip = (c: Clip) => c.type === 'video';

/** Time inside the source file for a clip at timeline time `t`. */
export const sourceTime = (c: Clip, t: number) =>
  Math.max(0, c.trimStartSec + Math.min(t - c.startSec, c.durationSec - 0.001));

export class MediaCache {
  private images = new Map<string, HTMLImageElement>();
  private videos = new Map<string, HTMLVideoElement>();
  private audios = new Map<string, HTMLAudioElement>();
  onUpdate: () => void = () => {};

  private image(src: string) {
    let img = this.images.get(src);
    if (!img) {
      img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => this.onUpdate();
      img.src = toPlayableUrl(src);
      this.images.set(src, img);
    }
    return img;
  }

  video(clip: Clip) {
    const key = `${clip.id}|${clip.src}`;
    let v = this.videos.get(key);
    if (!v) {
      v = document.createElement('video');
      v.crossOrigin = 'anonymous';
      v.preload = 'auto';
      v.playsInline = true;
      v.onloadeddata = () => this.onUpdate();
      v.onseeked = () => this.onUpdate();
      v.src = toPlayableUrl(clip.src!);
      this.videos.set(key, v);
    }
    return v;
  }

  audio(clip: Clip) {
    const key = `${clip.id}|${clip.src}`;
    let a = this.audios.get(key);
    if (!a) {
      a = new Audio(toPlayableUrl(clip.src!));
      a.preload = 'auto';
      this.audios.set(key, a);
    }
    return a;
  }

  visual(clip: Clip): HTMLImageElement | HTMLVideoElement | null {
    if (!clip.src) return null;
    if (isVideoClip(clip)) {
      const v = this.video(clip);
      return v.readyState >= 2 ? v : null;
    }
    const img = this.image(clip.src);
    return img.complete && img.naturalWidth ? img : null;
  }

  pauseAll() {
    this.videos.forEach((v) => v.pause());
    this.audios.forEach((a) => a.pause());
  }

  /** Keeps video/audio elements in step with the playhead. */
  sync(project: Project, t: number, playing: boolean) {
    const active = new Set<HTMLMediaElement>();
    for (const c of project.clips) {
      if (!c.src || t < c.startSec || t >= c.startSec + c.durationSec) continue;
      const isAudio = c.type === 'audio';
      if (!isAudio && !isVideoClip(c)) continue;
      const el = isAudio ? this.audio(c) : this.video(c);
      active.add(el);
      const muted = !!project.tracks.find((tr) => tr.id === c.trackId)?.muted;
      el.muted = muted;
      el.volume = Math.min(1, c.volume);
      el.loop = c.role === 'bgm';
      let at = sourceTime(c, t);
      if (el.loop && el.duration) at %= el.duration;
      const drift = Math.abs(el.currentTime - at);
      if (playing) {
        if (drift > 0.3) el.currentTime = at;
        if (el.paused && !el.ended) el.play().catch(() => {});
      } else {
        el.pause();
        if (drift > 0.04 && el.readyState >= 1) el.currentTime = at;
      }
    }
    this.videos.forEach((v) => { if (!active.has(v)) v.pause(); });
    this.audios.forEach((a) => { if (!active.has(a)) a.pause(); });
  }

  /** Export: wait until every visual needed at time `t` is decoded and seeked. */
  async prepare(clips: { clip: Clip; t: number }[]) {
    await Promise.all(
      clips.map(async ({ clip, t }) => {
        if (!clip.src) return;
        if (!isVideoClip(clip)) {
          const img = this.image(clip.src);
          await img.decode().catch(() => { throw new Error(`ছবি পড়া যায়নি: ${clip.label}`); });
          return;
        }
        const v = this.video(clip);
        const wait = (event: string) =>
          new Promise<void>((resolve, reject) => {
            const done = (err?: string) => { clearTimeout(timer); v.removeEventListener(event, ok); v.removeEventListener('error', bad); err ? reject(new Error(err)) : resolve(); };
            const ok = () => done();
            const bad = () => done(`ভিডিও পড়া যায়নি: ${clip.label}`);
            const timer = setTimeout(() => done(`ভিডিও লোড হতে বেশি সময় লাগছে: ${clip.label}`), 15000);
            v.addEventListener(event, ok);
            v.addEventListener('error', bad);
          });
        if (v.error) throw new Error(`ভিডিও পড়া যায়নি: ${clip.label}`);
        if (v.readyState < 2) await wait('loadeddata');
        v.pause();
        const at = Math.min(sourceTime(clip, t), Math.max(0, (v.duration || 0) - 0.05));
        if (Math.abs(v.currentTime - at) > 0.001) {
          const seeked = wait('seeked');
          v.currentTime = at;
          await seeked;
        }
      })
    );
  }
}
