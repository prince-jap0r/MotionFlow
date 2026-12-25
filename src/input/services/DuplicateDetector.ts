export class DuplicateDetector {
  private seen = new Set<string>();

  static fingerprint(item: { name: string; sizeBytes?: number; src?: string }): string {
    const cleanName = item.name.trim().toLowerCase();
    const size = item.sizeBytes ?? -1;
    const src = (item.src || '').trim().toLowerCase();
    return `${cleanName}|${size}|${src}`;
  }

  has(item: { name: string; sizeBytes?: number; src?: string }): boolean {
    return this.seen.has(DuplicateDetector.fingerprint(item));
  }

  add(item: { name: string; sizeBytes?: number; src?: string }): boolean {
    const fp = DuplicateDetector.fingerprint(item);
    if (this.seen.has(fp)) return false;
    this.seen.add(fp);
    return true;
  }

  clear() {
    this.seen.clear();
  }
}
