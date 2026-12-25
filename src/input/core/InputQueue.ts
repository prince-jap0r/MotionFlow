import type { InputQueueTask, InputTaskStatus } from './InputTypes';

export interface RunnableInputTask {
  meta: InputQueueTask;
  run: (onProgress: (p: number) => void, isCancelled: () => boolean) => Promise<void>;
}

export type InputQueueListener = (tasks: InputQueueTask[]) => void;

/**
 * Bounded-concurrency async ingestion queue.
 * Protects low-RAM systems by processing at most `concurrency` items simultaneously,
 * continuing on individual errors, and supporting pause/resume/cancel/retry.
 */
export class InputQueue {
  private tasks: InputQueueTask[] = [];
  private runners = new Map<string, RunnableInputTask['run']>();
  private cancelledIds = new Set<string>();
  private listeners = new Set<InputQueueListener>();
  private activeCount = 0;
  private paused = false;
  readonly concurrency: number;

  constructor(concurrency = 2) {
    this.concurrency = Math.max(1, Math.min(8, concurrency));
  }

  subscribe(fn: InputQueueListener): () => void {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  snapshot(): InputQueueTask[] {
    return this.tasks.map((t) => ({ ...t }));
  }

  private emit() {
    const snap = this.snapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  enqueue(task: RunnableInputTask): InputQueueTask {
    const entry: InputQueueTask = { ...task.meta, status: 'queued', progress: 0 };
    this.tasks.push(entry);
    this.runners.set(entry.id, task.run);
    this.emit();
    this.pump();
    return { ...entry };
  }

  pause() {
    this.paused = true;
    this.emit();
  }

  resume() {
    this.paused = false;
    this.pump();
  }

  isPaused(): boolean {
    return this.paused;
  }

  cancel(id: string) {
    this.cancelledIds.add(id);
    const t = this.tasks.find((x) => x.id === id);
    if (t && (t.status === 'queued' || t.status === 'paused')) {
      t.status = 'cancelled';
      t.completedAt = new Date().toISOString();
      this.emit();
    }
  }

  cancelAll() {
    for (const t of this.tasks) {
      if (t.status === 'queued' || t.status === 'running' || t.status === 'paused') {
        this.cancel(t.id);
      }
    }
  }

  retry(id: string) {
    const t = this.tasks.find((x) => x.id === id);
    if (!t || !this.runners.has(id)) return;
    if (t.status === 'failed' || t.status === 'cancelled') {
      this.cancelledIds.delete(id);
      t.status = 'queued';
      t.progress = 0;
      t.error = undefined;
      t.completedAt = undefined;
      this.emit();
      this.pump();
    }
  }

  skip(id: string) {
    const t = this.tasks.find((x) => x.id === id);
    if (t && t.status === 'queued') {
      t.status = 'skipped';
      t.completedAt = new Date().toISOString();
      this.emit();
    }
  }

  clearDone() {
    this.tasks = this.tasks.filter((t) => t.status === 'queued' || t.status === 'running' || t.status === 'paused');
    this.emit();
  }

  private setStatus(id: string, status: InputTaskStatus, extra?: Partial<InputQueueTask>) {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return;
    Object.assign(t, extra, { status });
    this.emit();
  }

  private pump() {
    if (this.paused) return;
    while (this.activeCount < this.concurrency) {
      const next = this.tasks.find((t) => t.status === 'queued');
      if (!next) break;
      const run = this.runners.get(next.id);
      if (!run) {
        this.setStatus(next.id, 'failed', { error: 'Missing task runner.' });
        continue;
      }
      this.activeCount++;
      this.setStatus(next.id, 'running', { progress: 0 });
      const id = next.id;
      Promise.resolve()
        .then(() =>
          run(
            (p) => {
              const t = this.tasks.find((x) => x.id === id);
              if (t && t.status === 'running') {
                t.progress = Math.max(0, Math.min(1, p));
                this.emit();
              }
            },
            () => this.cancelledIds.has(id)
          )
        )
        .then(() => {
          if (this.cancelledIds.has(id)) {
            this.setStatus(id, 'cancelled', { completedAt: new Date().toISOString() });
          } else {
            this.setStatus(id, 'completed', { progress: 1, completedAt: new Date().toISOString() });
          }
        })
        .catch((err: any) => {
          if (this.cancelledIds.has(id)) {
            this.setStatus(id, 'cancelled', { completedAt: new Date().toISOString() });
          } else {
            this.setStatus(id, 'failed', {
              error: String(err?.message || err || 'Import failed'),
              completedAt: new Date().toISOString()
            });
          }
        })
        .finally(() => {
          this.activeCount--;
          this.pump();
        });
    }
  }
}

export const globalInputQueue = new InputQueue(2);
