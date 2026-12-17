import { MessageDTO } from '@connectroom/shared-types';
import {
  Check,
  Download,
  Edit2,
  FileText,
  Paperclip,
  Reply,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { cn, formatBytes, formatTime, getInitials } from '@/lib/utils';
import { downloadRoomFile, uploadRoomFile } from '@/services/fileTransfer';
import { getSocket } from '@/services/socket';
import { useRoomStore } from '@/store/useRoomStore';
import { Button } from '../ui/Button';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '👀', '🙏'];

export function ChatPanel() {
  const room = useRoomStore((s) => s.room);
  const token = useRoomStore((s) => s.token);
  const participant = useRoomStore((s) => s.participant);
  const messages = useRoomStore((s) => s.messages);
  const typingParticipants = useRoomStore((s) => s.typingParticipants);
  const addToast = useRoomStore((s) => s.addToast);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<MessageDTO | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [emojiMenuId, setEmojiMenuId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  if (!room || !participant || !token) return null;

  const handleTyping = (value: string) => {
    setText(value);
    const socket = getSocket();
    if (!socket) return;

    socket.emit('typing:start', { roomId: room.id });
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      socket.emit('typing:stop', { roomId: room.id });
    }, 2000);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    const socket = getSocket();
    if (!socket) {
      addToast({ title: 'Disconnected', description: 'Reconnecting to chat...', variant: 'warning' });
      return;
    }

    socket.emit(
      'message:send',
      {
        roomId: room.id,
        content: trimmed,
        messageType: 'TEXT',
        replyToId: replyTo?.id ?? null,
      },
      (res) => {
        if (!res.ok) {
          addToast({
            title: 'Message failed',
            description: res.error ?? 'Could not send message',
            variant: 'danger',
          });
        }
      }
    );

    socket.emit('typing:stop', { roomId: room.id });
    setText('');
    setReplyTo(null);
  };

  const handleEditSave = (messageId: string) => {
    const trimmed = editText.trim();
    if (!trimmed) return;
    getSocket()?.emit('message:edit', {
      roomId: room.id,
      messageId,
      content: trimmed,
    });
    setEditingId(null);
    setEditText('');
  };

  const handleDelete = (messageId: string) => {
    getSocket()?.emit('message:delete', { roomId: room.id, messageId });
  };

  const handleReact = (messageId: string, emoji: string) => {
    getSocket()?.emit('message:react', { roomId: room.id, messageId, emoji });
    setEmojiMenuId(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      addToast({ title: 'File shared', description: file.name, variant: 'success' });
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

  const otherTypers = typingParticipants.filter(
    (t) => t.participantId !== participant.id
  );

  return (
    <div className="flex flex-col h-full bg-[#1B202B] min-h-0">
      <div className="h-12 px-4 border-b border-white/10 flex items-center justify-between shrink-0">
        <span className="text-sm font-semibold text-[#F5F6FA]">Room Chat</span>
        <span className="text-xs text-[#9AA3B2]">{messages.length} messages</span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-[#F5F6FA]">No messages yet</p>
            <p className="text-xs text-[#9AA3B2] mt-1">
              Say hello or share a file with everyone in the room.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderId === participant.id;
            const canDelete = isOwn || participant.role === 'HOST';

            // Group reactions by emoji
            const groupedReactions = msg.reactions.reduce<
              Record<string, { count: number; reactedByMe: boolean }>
            >((acc, r) => {
              const entry = acc[r.emoji] ?? { count: 0, reactedByMe: false };
              entry.count += 1;
              if (r.participantId === participant.id) entry.reactedByMe = true;
              acc[r.emoji] = entry;
              return acc;
            }, {});

            return (
              <div key={msg.id} className="group flex items-start gap-2.5">
                <div
                  className={cn(
                    'h-8 w-8 rounded-full shrink-0 flex items-center justify-center text-xs font-semibold',
                    msg.senderRole === 'HOST'
                      ? 'bg-[#6478F6]/20 text-[#6478F6] border border-[#6478F6]/30'
                      : 'bg-[#202633] text-[#F5F6FA] border border-white/10'
                  )}
                >
                  {getInitials(msg.senderName)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#F5F6FA] truncate">
                      {msg.senderName}
                    </span>
                    {msg.senderRole === 'HOST' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#6478F6]/15 text-[#6478F6] font-medium">
                        HOST
                      </span>
                    )}
                    <span className="text-[11px] text-[#9AA3B2]">
                      {formatTime(msg.createdAt)}
                    </span>
                    {msg.editedAt && (
                      <span className="text-[10px] text-[#9AA3B2]">(edited)</span>
                    )}
                  </div>

                  {msg.replyToPreview && (
                    <div className="mt-1 pl-2 border-l-2 border-[#6478F6]/60 text-xs text-[#9AA3B2] truncate">
                      <span className="font-medium text-[#F5F6FA]">
                        {msg.replyToPreview.senderName}:
                      </span>{' '}
                      {msg.replyToPreview.content}
                    </div>
                  )}

                  {editingId === msg.id ? (
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="flex-1 h-8 px-2.5 rounded bg-[#111318] border border-[#6478F6] text-xs text-[#F5F6FA] focus:outline-none"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleEditSave(msg.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                      />
                      <Button
                        size="icon"
                        variant="success"
                        className="h-8 w-8"
                        onClick={() => handleEditSave(msg.id)}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => setEditingId(null)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : msg.file ? (
                    <div className="mt-1.5 rounded-lg bg-[#202633] border border-white/10 p-2.5 flex items-center justify-between gap-2 max-w-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-5 w-5 text-[#6478F6] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#F5F6FA] truncate">
                            {msg.file.originalName}
                          </p>
                          <p className="text-[11px] text-[#9AA3B2]">
                            {formatBytes(msg.file.fileSize)}
                          </p>
                        </div>
                      </div>
                      <Button
                        size="icon"
                        variant="secondary"
                        className="h-8 w-8 shrink-0"
                        onClick={() =>
                          downloadRoomFile(msg.file!.id, token).catch((err) =>
                            addToast({
                              title: 'Download failed',
                              description:
                                err instanceof Error ? err.message : 'Unable to download',
                              variant: 'danger',
                            })
                          )
                        }
                        title="Download file"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-0.5 text-sm text-[#F5F6FA] whitespace-pre-wrap break-words">
                      {msg.content}
                    </p>
                  )}

                  {/* Reactions */}
                  {Object.keys(groupedReactions).length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {Object.entries(groupedReactions).map(([emoji, info]) => (
                        <button
                          key={emoji}
                          onClick={() => handleReact(msg.id, emoji)}
                          className={cn(
                            'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs border transition-colors',
                            info.reactedByMe
                              ? 'bg-[#6478F6]/20 border-[#6478F6]/40 text-[#F5F6FA]'
                              : 'bg-[#202633] border-white/10 text-[#9AA3B2] hover:text-[#F5F6FA]'
                          )}
                        >
                          <span>{emoji}</span>
                          <span>{info.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quick hover actions */}
                  <div className="mt-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => setReplyTo(msg)}
                      className="p-1 rounded hover:bg-white/5 text-[#9AA3B2] hover:text-[#F5F6FA]"
                      title="Reply"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    <div className="relative">
                      <button
                        onClick={() =>
                          setEmojiMenuId(emojiMenuId === msg.id ? null : msg.id)
                        }
                        className="p-1 rounded hover:bg-white/5 text-[#9AA3B2] hover:text-[#F5F6FA]"
                        title="React"
                      >
                        <Smile className="h-3.5 w-3.5" />
                      </button>
                      {emojiMenuId === msg.id && (
                        <div className="absolute left-0 bottom-7 z-20 flex items-center gap-1 rounded-lg bg-[#202633] border border-white/10 p-1 shadow-xl">
                          {QUICK_EMOJIS.map((em) => (
                            <button
                              key={em}
                              onClick={() => handleReact(msg.id, em)}
                              className="p-1 hover:bg-white/10 rounded text-sm"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {isOwn && !msg.file && (
                      <button
                        onClick={() => {
                          setEditingId(msg.id);
                          setEditText(msg.content);
                        }}
                        className="p-1 rounded hover:bg-white/5 text-[#9AA3B2] hover:text-[#F5F6FA]"
                        title="Edit"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => handleDelete(msg.id)}
                        className="p-1 rounded hover:bg-white/5 text-[#9AA3B2] hover:text-[#E65B68]"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Typing indicator */}
      {otherTypers.length > 0 && (
        <div className="px-4 py-1 text-xs text-[#9AA3B2] shrink-0">
          {otherTypers.map((t) => t.displayName).join(', ')}{' '}
          {otherTypers.length === 1 ? 'is' : 'are'} typing...
        </div>
      )}

      {/* Upload progress bar */}
      {uploadProgress !== null && (
        <div className="px-3 py-2 bg-[#202633] border-t border-white/10 flex items-center gap-2">
          <div className="flex-1 h-1.5 rounded-full bg-[#111318] overflow-hidden">
            <div
              className="h-full bg-[#6478F6] transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
          <span className="text-xs text-[#9AA3B2]">{uploadProgress}%</span>
          <button
            onClick={() => abortRef.current?.abort()}
            className="text-xs text-[#E65B68] hover:underline"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Reply banner */}
      {replyTo && (
        <div className="px-3 py-1.5 bg-[#202633] border-t border-white/10 flex items-center justify-between gap-2 text-xs">
          <div className="truncate text-[#9AA3B2]">
            Replying to{' '}
            <span className="text-[#F5F6FA] font-medium">{replyTo.senderName}</span>
          </div>
          <button onClick={() => setReplyTo(null)} className="text-[#9AA3B2] hover:text-[#F5F6FA]">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0"
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleFileChange}
        />
        {room.settings.allowFileSharing && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => fileInputRef.current?.click()}
            title="Attach file"
            disabled={uploadProgress !== null}
          >
            <Paperclip className="h-4 w-4" />
          </Button>
        )}
        <input
          value={text}
          onChange={(e) => handleTyping(e.target.value)}
          placeholder={
            room.settings.allowChat ? 'Type a message...' : 'Chat is disabled by host'
          }
          disabled={!room.settings.allowChat}
          className="flex-1 h-10 px-3 rounded-lg bg-[#111318] border border-white/10 text-sm text-[#F5F6FA] placeholder:text-[#9AA3B2]/50 focus:outline-none focus:border-[#6478F6]"
        />
        <Button type="submit" size="icon" disabled={!text.trim() || !room.settings.allowChat}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
