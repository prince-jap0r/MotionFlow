// Stored form of a local file is `file://<absolute path>`; bundled assets are `./sounds/...`.
export function toPlayableUrl(src: string): string {
  if (src.startsWith('file://') && window.motionflowAPI) {
    return `app://studio/__media__?p=${encodeURIComponent(src.slice(7))}`;
  }
  return src;
}

export function probeInBrowser(url: string, kind: 'video' | 'audio'): Promise<number | undefined> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    el.preload = 'metadata';
    el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? Number(el.duration.toFixed(2)) : undefined);
    el.onerror = () => resolve(undefined);
    el.src = url;
  });
}
