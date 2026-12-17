import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isAllowedFile, MAX_FILE_SIZE_BYTES } from '@connectroom/validation';
import { api } from './api';

export interface UploadTaskOptions {
  roomId: string;
  token: string;
  file: File;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export async function uploadRoomFile({
  roomId,
  token,
  file,
  onProgress,
  signal,
}: UploadTaskOptions) {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the 100 MB limit.');
  }

  const mimeType = file.type || 'application/octet-stream';
  if (!isAllowedFile(file.name, mimeType)) {
    throw new Error('Unsupported file type.');
  }

  const { fileId, uploadUrl } = await api.requestUploadUrl(
    {
      roomId,
      fileName: file.name,
      mimeType,
      fileSize: file.size,
    },
    token
  );

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    const onAbort = () => {
      xhr.abort();
      reject(new Error('Upload cancelled'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Storage upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error during file upload'));
    };

    xhr.send(file);
  });

  return api.completeUpload({ fileId, roomId }, token);
}

export async function downloadRoomFile(
  fileId: string,
  token: string,
  onProgress?: (percent: number) => void
): Promise<void> {
  const { downloadUrl, originalName } = await api.getDownloadUrl(fileId, token);

  if (Capacitor.isNativePlatform()) {
    const res = await fetch(downloadUrl);
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        resolve(result.split(',')[1] ?? '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

    const saved = await Filesystem.writeFile({
      path: originalName,
      data: base64,
      directory: Directory.Cache,
    });

    await Share.share({
      title: originalName,
      url: saved.uri,
    });
    return;
  }

  onProgress?.(100);
  const a = document.createElement('a');
  a.href = downloadUrl;
  a.download = originalName;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
