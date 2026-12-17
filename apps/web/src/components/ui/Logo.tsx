import { Shield } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn('inline-flex items-center gap-2.5', className)}>
      <div className="h-9 w-9 rounded-lg bg-[#6478F6]/15 border border-[#6478F6]/30 flex items-center justify-center text-[#6478F6]">
        <Shield className="h-5 w-5" />
      </div>
      {!compact && (
        <span className="text-lg font-semibold tracking-tight text-[#F5F6FA]">
          Connect<span className="text-[#6478F6]">Room</span>
        </span>
      )}
    </div>
  );
}
