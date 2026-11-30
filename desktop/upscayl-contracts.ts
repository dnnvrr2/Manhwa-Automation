import type { ProjectOpenResult } from './contracts';
export interface UpscaylConfig {
  kind: 'upscayl-config'; executable: string; modelsPath: string; models: string[]; model: string; scale: number; available: boolean;
}
export interface UpscaylJob {
  kind: 'upscayl-job'; projectId: string; revision: number; jobId: string; state: 'running' | 'ready' | 'error' | 'cancelled'; completed: number; total: number; message: string;
}
export interface PanelQualityJob {
  kind: 'panel-quality-job'; projectId: string; revision: number; jobId: string;
  state: 'running' | 'ready' | 'error' | 'cancelled'; completed: number; total: number;
  indices: number[]; flagged: number; lowResolution: number; blurry: number; skipped: number; message: string;
}
export type UpscaylRequest = { action: 'read' | 'choose-engine' | 'choose-models' | 'scan-quality' }
  | { action: 'start'; selection: number[] | 'all'; model: string; scale: number }
  | { action: 'status' | 'cancel' | 'apply' | 'quality-status' | 'cancel-quality'; jobId: string };
export type UpscaylResult = UpscaylConfig | UpscaylJob | PanelQualityJob | ProjectOpenResult;
const record = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
export function isUpscaylConfig(v: unknown): v is UpscaylConfig {
  return record(v) && v.kind === 'upscayl-config' && typeof v.executable === 'string' && typeof v.modelsPath === 'string'
    && Array.isArray(v.models) && v.models.length <= 200 && v.models.every((s: unknown) => typeof s === 'string' && /^[A-Za-z0-9_.-]{1,120}$/.test(s))
    && typeof v.model === 'string' && [2,3,4].includes(v.scale) && typeof v.available === 'boolean';
}
export function isUpscaylJob(v: unknown): v is UpscaylJob {
  return record(v) && v.kind === 'upscayl-job' && typeof v.projectId === 'string' && Number.isSafeInteger(v.revision) && v.revision >= 0
    && typeof v.jobId === 'string' && /^[a-f0-9-]{36}$/.test(v.jobId) && ['running','ready','error','cancelled'].includes(v.state)
    && Number.isSafeInteger(v.completed) && Number.isSafeInteger(v.total) && v.completed >= 0 && v.total > 0 && v.completed <= v.total && v.total <= 50000
    && typeof v.message === 'string' && v.message.length <= 1200;
}
export function isPanelQualityJob(v: unknown): v is PanelQualityJob {
  return record(v) && v.kind === 'panel-quality-job' && isUpscaylJob({ ...v, kind: 'upscayl-job' })
    && Array.isArray(v.indices) && v.indices.length <= 1000 && new Set(v.indices).size === v.indices.length
    && v.indices.every((i: unknown) => typeof i === 'number' && Number.isSafeInteger(i) && i >= 0 && i < v.total)
    && ['flagged','lowResolution','blurry','skipped'].every(key => Number.isSafeInteger(v[key]) && v[key] >= 0 && v[key] <= v.completed)
    && (v.state !== 'ready' || (v.completed === v.total && v.indices.length === Math.min(v.flagged, 1000)))
    && (v.state === 'ready' || v.indices.length === 0);
}
export function isUpscaylRequest(v: unknown): v is UpscaylRequest {
  if (!record(v)) return false;
  const keys = Object.keys(v).sort().join();
  if (['read','choose-engine','choose-models','scan-quality'].includes(v.action)) return keys === 'action';
  if (['status','cancel','apply','quality-status','cancel-quality'].includes(v.action)) return keys === 'action,jobId' && typeof v.jobId === 'string' && /^[a-f0-9-]{36}$/.test(v.jobId);
  return v.action === 'start' && keys === 'action,model,scale,selection' && [2,3,4].includes(v.scale)
    && typeof v.model === 'string' && /^[A-Za-z0-9_.-]{1,120}$/.test(v.model)
    && (v.selection === 'all' || (Array.isArray(v.selection) && v.selection.length > 0 && v.selection.length <= 1000
      && v.selection.every((i: unknown) => typeof i === 'number' && Number.isSafeInteger(i) && i >= 0 && i < 50000) && new Set(v.selection).size === v.selection.length));
}
