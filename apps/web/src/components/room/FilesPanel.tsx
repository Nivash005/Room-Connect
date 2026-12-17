import * as Dialog from '@radix-ui/react-dialog';
import { Download, Eye, FileText, Trash2, Upload, X } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { formatBytes, formatTime } from '@/lib/utils';
import { api } from '@/services/api';
import { downloadRoomFile, uploadRoomFile } from '@/services/fileTransfer';
import { useRoomStore } from '@/store/useRoomStore';
import { Button } from '../ui/Button';

export function FilesPanel() {
  const room = useRoomStore((s) => s.room);
  const token = useRoomStore((s) => s.token);
  const participant = useRoomStore((s) => s.participant);
  const files = useRoomStore((s) => s.files);
  const addToast = useRoomStore((s) => s.addToast);

  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [preview, setPreview] = useState<{
    url: string;
    name: string;
    mimeType: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!room || !token || !participant) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setUploadProgress(0);

    try {
      await uploadRoomFile({
        roomId: room.id,
        token,
        file,
        onProgress: (pct) => setUploadProgress(pct),
        signal: controller.signal,
      });
      addToast({ title: 'File uploaded', description: file.name, variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      if (msg !== 'Upload cancelled') {
        addToast({ title: 'Upload failed', description: msg, variant: 'danger' });
      }
    } finally {
      setUploadProgress(null);
      abortRef.current = null;
    }
  };

  const handlePreview = async (fileId: string, name: string, mimeType: string) => {
    try {
      const { downloadUrl } = await api.getDownloadUrl(fileId, token);
      setPreview({ url: downloadUrl, name, mimeType });
    } catch (err) {
      addToast({
        title: 'Preview failed',
        description: err instanceof Error ? err.message : 'Could not load preview',
        variant: 'danger',
      });
    }
  };

  const handleDelete = async (fileId: string) => {
    try {
      await api.deleteFile(fileId, token);
    } catch (err) {
      addToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Could not delete file',
        variant: 'danger',
      });
    }
  };

  return (
    <div className="flex flex-col h-full p-3 space-y-3 overflow-y-auto">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#9AA3B2]">
          Shared Files ({files.length})
        </span>
        {room.settings.allowFileSharing && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleUpload}
            />
            <Button
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadProgress !== null}
            >
              <Upload className="h-3.5 w-3.5" />
              Upload
            </Button>
          </>
        )}
      </div>

      {uploadProgress !== null && (
        <div className="rounded-lg bg-[#202633] border border-white/10 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#F5F6FA]">Uploading... {uploadProgress}%</span>
            <button
              onClick={() => abortRef.current?.abort()}
              className="text-[#E65B68] hover:underline"
            >
              Cancel
            </button>
          </div>
          <div className="h-1.5 rounded-full bg-[#111318] overflow-hidden">
            <div
              className="h-full bg-[#6478F6] transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {files.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
          <FileText className="h-8 w-8 text-[#9AA3B2]/50 mb-2" />
          <p className="text-sm font-medium text-[#F5F6FA]">No files shared</p>
          <p className="text-xs text-[#9AA3B2] mt-1">
            Upload images, PDFs, or documents up to 100 MB.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {files.map((f) => {
            const canPreview =
              f.mimeType.startsWith('image/') || f.mimeType === 'application/pdf';
            const canDelete =
              f.senderId === participant.id || participant.role === 'HOST';

            return (
              <div
                key={f.id}
                className="rounded-lg bg-[#202633] border border-white/5 p-2.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F5F6FA] truncate">
                      {f.originalName}
                    </p>
                    <p className="text-[11px] text-[#9AA3B2]">
                      {formatBytes(f.fileSize)} • {f.senderName} • {formatTime(f.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {canPreview && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handlePreview(f.id, f.originalName, f.mimeType)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      downloadRoomFile(f.id, token).catch((err) =>
                        addToast({
                          title: 'Download failed',
                          description:
                            err instanceof Error ? err.message : 'Unable to download',
                          variant: 'danger',
                        })
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                  {canDelete && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 ml-auto text-[#9AA3B2] hover:text-[#E65B68]"
                      onClick={() => handleDelete(f.id)}
                      title="Delete file"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Image / PDF Preview Modal */}
      <Dialog.Root open={Boolean(preview)} onOpenChange={(o) => !o && setPreview(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[94vw] max-w-4xl max-h-[90vh] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-[#202633] border border-white/10 p-4 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
              <Dialog.Title className="text-sm font-semibold text-[#F5F6FA] truncate">
                {preview?.name}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button className="text-[#9AA3B2] hover:text-[#F5F6FA]">
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="mt-3 flex-1 overflow-auto flex items-center justify-center min-h-[300px]">
              {preview?.mimeType.startsWith('image/') ? (
                <img
                  src={preview.url}
                  alt={preview.name}
                  className="max-h-[75vh] max-w-full rounded-lg object-contain"
                />
              ) : preview ? (
                <iframe
                  src={preview.url}
                  title={preview.name}
                  className="w-full h-[75vh] rounded-lg bg-white"
                />
              ) : null}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
