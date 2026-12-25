import { ExportConfig, ExportQueueJob, ExportValidationResult, ConcreteEncoderId } from '../types/export';

export type QueueListener = (jobs: ExportQueueJob[]) => void;

/**
 * Lightweight sequential local export queue.
 * Ensures at most ONE export job runs at a time to protect RAM/CPU/GPU on low-resource machines.
 */
export class RenderQueueManager {
  private jobs: ExportQueueJob[] = [];
  private listeners = new Set<QueueListener>();

  subscribe(fn: QueueListener): () => void {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  snapshot(): ExportQueueJob[] {
    return this.jobs.map((j) => ({ ...j }));
  }

  private emit() {
    const snap = this.snapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  hasRunningJob(): boolean {
    return this.jobs.some((j) => j.status === 'running' || j.status === 'validating');
  }

  getNextQueued(): ExportQueueJob | undefined {
    return this.jobs.find((j) => j.status === 'queued');
  }

  enqueue(input: {
    name: string;
    outPath: string;
    width: number;
    height: number;
    fps: number;
    config: ExportConfig;
  }): ExportQueueJob {
    const job: ExportQueueJob = {
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: input.name,
      outPath: input.outPath,
      width: input.width,
      height: input.height,
      fps: input.fps,
      encoder: input.config.encoder,
      qualityPreset: input.config.qualityPreset,
      status: 'queued',
      progress: 0,
      createdAt: new Date().toISOString(),
      config: structuredClone ? structuredClone(input.config) : JSON.parse(JSON.stringify(input.config))
    };
    this.jobs.push(job);
    this.emit();
    return { ...job };
  }

  update(id: string, patch: Partial<ExportQueueJob>) {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return;
    this.jobs[idx] = { ...this.jobs[idx], ...patch };
    this.emit();
  }

  markCompleted(id: string, encoderUsed: ConcreteEncoderId, validation: ExportValidationResult) {
    this.update(id, {
      status: 'completed',
      progress: 1,
      encoderUsed,
      validation,
      error: undefined,
      completedAt: new Date().toISOString()
    });
  }

  markFailed(id: string, error: string, validation?: ExportValidationResult) {
    this.update(id, {
      status: 'failed',
      error,
      validation,
      completedAt: new Date().toISOString()
    });
  }

  cancel(id: string) {
    const job = this.jobs.find((j) => j.id === id);
    if (!job) return;
    if (job.status === 'queued' || job.status === 'running' || job.status === 'validating') {
      this.update(id, { status: 'cancelled', completedAt: new Date().toISOString() });
    }
  }

  retry(id: string) {
    const job = this.jobs.find((j) => j.id === id);
    if (!job) return;
    if (job.status === 'failed' || job.status === 'cancelled') {
      this.update(id, { status: 'queued', progress: 0, error: undefined, validation: undefined, completedAt: undefined });
    }
  }

  remove(id: string) {
    this.jobs = this.jobs.filter((j) => !(j.id === id && j.status !== 'running' && j.status !== 'validating'));
    this.emit();
  }

  clearCompleted() {
    this.jobs = this.jobs.filter((j) => j.status !== 'completed' && j.status !== 'cancelled');
    this.emit();
  }
}

export const globalRenderQueue = new RenderQueueManager();
