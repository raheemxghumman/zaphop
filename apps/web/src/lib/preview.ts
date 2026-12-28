import type { FileInfo } from '@zaphop/core';
import type { IconName } from '../ui/icons';

export type Preview = 'image' | 'photo' | 'pdf' | 'word' | 'video' | 'audio' | 'text' | null;

const TEXT = /^(txt|md|markdown|csv|tsv|json|xml|ya?ml|log|ini|toml|html?|css|scss|m?[jt]sx?|cjs|py|java|kt|swift|c|h|cpp|cs|go|rs|rb|php|sh|ps1|bat|sql|srt|vtt|ics|vcf|tex)$/;
export const extension = (name: string) => /\.([a-z0-9]{1,10})$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** How a file can be shown inside ZapHop. Null when only another program can. */
export function previewOf({ name, type }: FileInfo): Preview {
  const ext = extension(name);
  if (/^(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/.test(ext)) return 'image';
  if (/^(heic|heif|tiff?)$/.test(ext)) return 'photo'; // Windows draws these for us
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'word';
  if (/^(mp4|mov|m4v|webm|mkv)$/.test(ext)) return 'video';
  if (/^(mp3|m4a|aac|wav|ogg|opus|flac)$/.test(ext)) return 'audio';
  if (TEXT.test(ext) || (!ext && type.startsWith('text/'))) return 'text';
  return null;
}

export function iconOf(f: FileInfo): IconName {
  const ext = extension(f.name), how = previewOf(f);
  if (how === 'image' || how === 'photo') return 'image';
  if (how === 'video' || how === 'audio' || how === 'pdf') return how;
  if (/^(docx?|odt|rtf)$/.test(ext)) return 'word';
  if (/^(xlsx?|ods|csv|tsv)$/.test(ext)) return 'sheet';
  if (/^(pptx?|odp|key)$/.test(ext)) return 'slides';
  if (/^(zip|rar|7z|tar|gz)$/.test(ext)) return 'archive';
  return how === 'text' ? 'note' : 'file';
}
