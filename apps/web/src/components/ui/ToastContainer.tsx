import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useRoomStore } from '@/store/useRoomStore';
import { cn } from '@/lib/utils';

export function ToastContainer() {
  const toasts = useRoomStore((s) => s.toasts);
  const dismissToast = useRoomStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  const icons = {
    info: <Info className="h-4 w-4 text-[#6478F6]" />,
    success: <CheckCircle2 className="h-4 w-4 text-[#21B881]" />,
    warning: <AlertTriangle className="h-4 w-4 text-[#F0AD4E]" />,
    danger: <XCircle className="h-4 w-4 text-[#E65B68]" />,
  };

  const borders = {
    info: 'border-[#6478F6]/30',
    success: 'border-[#21B881]/30',
    warning: 'border-[#F0AD4E]/30',
    danger: 'border-[#E65B68]/30',
  };

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'pointer-events-auto flex items-start gap-3 rounded-lg bg-[#202633] border p-3.5 shadow-xl',
            borders[toast.variant]
          )}
        >
          <div className="mt-0.5 shrink-0">{icons[toast.variant]}</div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[#F5F6FA]">{toast.title}</p>
            {toast.description && (
              <p className="text-xs text-[#9AA3B2] mt-0.5">{toast.description}</p>
            )}
          </div>
          <button
            onClick={() => dismissToast(toast.id)}
            className="text-[#9AA3B2] hover:text-[#F5F6FA]"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
