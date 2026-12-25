import { CustomFont } from '../schema/project';
import { toPlayableUrl } from './media';

const loadedFamilies = new Set<string>();

/** Register a user-uploaded custom font (.ttf/.otf/.woff/.woff2) into document.fonts for both preview and MP4 export. */
export async function registerCustomFont(font: CustomFont): Promise<boolean> {
  if (loadedFamilies.has(font.family)) return true;
  try {
    const url = font.src.startsWith('blob:') || font.src.startsWith('data:') ? font.src : toPlayableUrl(font.src);
    const face = new FontFace(font.family, `url("${url}")`);
    await face.load();
    document.fonts.add(face);
    loadedFamilies.add(font.family);
    return true;
  } catch (err) {
    console.warn('Custom font failed to load:', font.name, err);
    return false;
  }
}

export async function registerAllCustomFonts(fonts: CustomFont[]): Promise<void> {
  await Promise.all((fonts || []).map((f) => registerCustomFont(f)));
}
