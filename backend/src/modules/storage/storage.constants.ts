export type StorageCategory =
  | 'customer-profile'
  | 'worker-profile'
  | 'worker-portfolio'
  | 'worker-payment-qr'
  | 'payment-proof'
  | 'job-image'
  | 'work-evidence'
  | 'chat-attachment'
  | 'chat-voice'
  | 'document';

export interface CategoryConfig {
  /** Object key prefix inside the bucket. */
  prefix: string;
  /** Whether objects are publicly deliverable or require an authorized signed URL. */
  visibility: 'PUBLIC' | 'PRIVATE';
  /** Maximum allowed upload size in bytes. */
  maxBytes: number;
  /** Allowed MIME types. */
  mimeTypes: string[];
}

const MB = 1024 * 1024;

/** Max upload size for images (profile photos, job photos, evidence, chat files). */
const IMAGE_MAX_BYTES = 5 * MB;
/** Max upload size for voice messages (~10 minutes compressed AAC/M4A). */
const VOICE_MAX_BYTES = 10 * MB;
/** Max upload size for documents (images + PDF). */
const DOCUMENT_MAX_BYTES = 5 * MB;

const IMAGE_MIMES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif'
];

const AUDIO_MIMES = [
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/mpeg',
  'audio/ogg',
  'audio/webm',
  'audio/wav'
];

const DOCUMENT_MIMES = [...IMAGE_MIMES, 'application/pdf'];

/**
 * Single bucket with organized prefixes:
 *   profiles/customers/ · profiles/workers/ · jobs/ · work-evidence/ · chat-attachments/ · documents/
 */
export const STORAGE_CATEGORIES: Record<StorageCategory, CategoryConfig> = {
  'customer-profile': {
    prefix: 'profiles/customers/',
    visibility: 'PUBLIC',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'worker-profile': {
    prefix: 'profiles/workers/',
    visibility: 'PUBLIC',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'worker-portfolio': {
    prefix: 'profiles/workers/portfolio/',
    visibility: 'PUBLIC',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'worker-payment-qr': {
    prefix: 'payment-qr/',
    visibility: 'PRIVATE',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'payment-proof': {
    prefix: 'payment-proofs/',
    visibility: 'PRIVATE',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'job-image': {
    prefix: 'jobs/',
    visibility: 'PUBLIC',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'work-evidence': {
    prefix: 'work-evidence/',
    visibility: 'PRIVATE',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'chat-attachment': {
    prefix: 'chat-attachments/',
    visibility: 'PRIVATE',
    maxBytes: IMAGE_MAX_BYTES,
    mimeTypes: IMAGE_MIMES
  },
  'chat-voice': {
    prefix: 'chat-voice/',
    visibility: 'PRIVATE',
    maxBytes: VOICE_MAX_BYTES,
    mimeTypes: AUDIO_MIMES
  },
  document: {
    prefix: 'documents/',
    visibility: 'PRIVATE',
    maxBytes: DOCUMENT_MAX_BYTES,
    mimeTypes: DOCUMENT_MIMES
  }
};

export const STORAGE_CATEGORY_KEYS = Object.keys(STORAGE_CATEGORIES) as StorageCategory[];

export const UPLOAD_URL_TTL_SECONDS = 300; // 5 minutes
export const DOWNLOAD_URL_TTL_SECONDS = 300; // 5 minutes
