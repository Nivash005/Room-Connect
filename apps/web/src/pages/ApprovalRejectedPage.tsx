import { ShieldX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';

export function ApprovalRejectedPage() {
  return (
    <div className="min-h-screen bg-[#111318] flex flex-col">
      <header className="h-16 px-6 border-b border-white/10 flex items-center justify-center">
        <Logo />
      </header>
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#1B202B] border border-white/10 p-8 text-center shadow-xl">
          <div className="mx-auto h-14 w-14 rounded-full bg-[#E65B68]/15 border border-[#E65B68]/30 flex items-center justify-center text-[#E65B68] mb-5">
            <ShieldX className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-semibold text-[#F5F6FA]">Request Declined</h1>
          <p className="text-sm text-[#9AA3B2] mt-2">
            The host did not approve your request to join this room.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Link to="/join" className="flex-1">
              <Button variant="secondary" className="w-full">
                Try Another Code
              </Button>
            </Link>
            <Link to="/" className="flex-1">
              <Button className="w-full">Go Home</Button>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
