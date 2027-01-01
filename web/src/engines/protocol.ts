import type { EndpointOptions } from '../lib/endpoint';

export type EarsIn =
  | { type: 'load'; files: Record<string, Blob>; threads: number }
  | { type: 'open'; rate: number }
  | { type: 'audio'; samples: Float32Array }
  | { type: 'flush' }
  | { type: 'reset' }
  | { type: 'options'; endpoint?: Partial<EndpointOptions>; language?: string; captions?: boolean }
  | { type: 'file'; id: number; samples: Float32Array; language: string };

export type EarsOut =
  | { type: 'ready' }
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'caption'; text: string }
  | { type: 'heard'; text: string; lang: string; seconds: number; ms: number }
  | { type: 'segment'; id: number; from: number; to: number; text: string; lang: string }
  | { type: 'progress'; id: number; done: number }
  | { type: 'filedone'; id: number }
  | { type: 'error'; message: string };

export type VoiceIn =
  | { type: 'load'; files: Record<string, Blob>; threads: number }
  | { type: 'say'; id: number; text: string; lang: string; voice: number; steps: number; speed: number }
  | { type: 'cancel'; before: number };

export type VoiceOut =
  | { type: 'ready' }
  | { type: 'audio'; id: number; samples: Float32Array; rate: number; ms: number }
  | { type: 'skipped'; id: number }
  | { type: 'error'; id?: number; message: string };
