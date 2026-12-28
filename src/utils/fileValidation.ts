export const ALLOWED_UPLOAD_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.md',
  '.csv',
] as const;

export const UPLOAD_ACCEPT_ATTR = ALLOWED_UPLOAD_EXTENSIONS.join(',');
export const MAX_UPLOAD_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_EXT_SET = new Set<string>(ALLOWED_UPLOAD_EXTENSIONS);
const BLOCKED_MIME_PREFIXES = ['text/html', 'image/svg', 'application/javascript', 'text/javascript', 'application/x-msdownload'];

export interface FileValidationResult {
  ok: boolean;
  error?: string;
}

export function validateUploadFile(file: Pick<File, 'name' | 'size' | 'type'> | null | undefined): FileValidationResult {
  if (!file || typeof file.name !== 'string' || !file.name.trim()) {
    return { ok: false, error: 'Chưa chọn tệp hợp lệ.' };
  }

  const trimmedName = file.name.trim().toLowerCase();
  const lastDot = trimmedName.lastIndexOf('.');
  const ext = lastDot >= 0 ? trimmedName.slice(lastDot) : '';
  if (!ext || !ALLOWED_EXT_SET.has(ext)) {
    return {
      ok: false,
      error: `Định dạng tệp không được hỗ trợ (${ext || 'không có đuôi'}). Chỉ chấp nhận: ${ALLOWED_UPLOAD_EXTENSIONS.join(', ')}.`,
    };
  }

  const mime = String(file.type || '').toLowerCase();
  if (mime && BLOCKED_MIME_PREFIXES.some(prefix => mime.startsWith(prefix))) {
    return { ok: false, error: 'Loại tệp MIME không an toàn và không được phép tải lên.' };
  }

  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: 'Tệp trống (0 byte). Vui lòng chọn tệp hợp lệ.' };
  }

  if (size > MAX_UPLOAD_FILE_SIZE_BYTES) {
    const mb = (size / (1024 * 1024)).toFixed(1);
    return { ok: false, error: `Dung lượng tệp (${mb} MB) vượt quá giới hạn cho phép 25 MB.` };
  }

  return { ok: true };
}
