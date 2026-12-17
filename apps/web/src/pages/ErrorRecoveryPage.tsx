import { RefreshCw, WifiOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';

export function ErrorRecoveryPage({
  title = 'Connection Lost',
  message = 'We had trouble connecting to the ConnectRoom server. Check your internet connection and try again.',
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="min-h-screen bg-[#111318] flex flex-col">
      <header className="h-16 px-6 border-b border-white/10 flex items-center justify-center">
        <Logo />
      </header>
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#1B202B] border border-white/10 p-8 text-center shadow-xl">
          <div className="mx-auto h-14 w-14 rounded-full bg-[#F0AD4E]/15 border border-[#F0AD4E]/30 flex items-center justify-center text-[#F0AD4E] mb-5">
            <WifiOff className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-semibold text-[#F5F6FA]">{title}</h1>
          <p className="text-sm text-[#9AA3B2] mt-2">{message}</p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Button className="flex-1" onClick={() => window.location.reload()}>
              <RefreshCw className="h-4 w-4" />
              Retry
            </Button>
            <Link to="/" className="flex-1">
              <Button variant="secondary" className="w-full">
                Home
              </Button>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
