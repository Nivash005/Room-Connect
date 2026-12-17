import {
  FileUp,
  Lock,
  MessageSquare,
  Plus,
  Trash2,
  UserCheck,
  Video,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';

const FEATURES = [
  {
    icon: UserCheck,
    title: 'Host-Approved Entry',
    desc: 'Every guest waits in a lobby until the host explicitly approves their request.',
  },
  {
    icon: Video,
    title: 'Adaptive HD Video & Audio',
    desc: 'Powered by LiveKit SFU with simulcast, active speaker focus, and screen sharing.',
  },
  {
    icon: MessageSquare,
    title: 'Real-Time Messaging',
    desc: 'Instant chat with replies, reactions, typing indicators, and live presence.',
  },
  {
    icon: FileUp,
    title: 'Encrypted File Sharing',
    desc: 'Upload and preview images, PDFs, and documents up to 100 MB with signed URLs.',
  },
  {
    icon: Lock,
    title: 'Zero Accounts Needed',
    desc: 'Spin up a private room in seconds with a cryptographically random room code.',
  },
  {
    icon: Trash2,
    title: 'Ephemeral Auto-Deletion',
    desc: 'When the host ends the room, all messages, files, and sessions are wiped.',
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[#111318] text-[#F5F6FA] flex flex-col">
      <header className="border-b border-white/10 bg-[#111318]/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Logo />
          <div className="flex items-center gap-2.5">
            <Link to="/join">
              <Button variant="secondary" size="sm">
                Join Room
              </Button>
            </Link>
            <Link to="/create">
              <Button size="sm">
                <Plus className="h-4 w-4" />
                Create Room
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center">
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1B202B] border border-white/10 text-xs font-medium text-[#9AA3B2] mb-6">
            <span className="h-2 w-2 rounded-full bg-[#21B881]" />
            Private • Ephemeral • End-to-End Room Control
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#F5F6FA] max-w-3xl mx-auto leading-tight">
            Private rooms for video, chat, and files —{' '}
            <span className="text-[#6478F6]">wiped clean when you leave.</span>
          </h1>

          <p className="mt-4 text-base sm:text-lg text-[#9AA3B2] max-w-2xl mx-auto">
            Create an invite-only room in one click, approve who enters in real time, and
            collaborate with HD video, messaging, and file sharing. No sign-ups required.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link to="/create" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto">
                <Plus className="h-5 w-5" />
                Create Private Room
              </Button>
            </Link>
            <Link to="/join" className="w-full sm:w-auto">
              <Button variant="secondary" size="lg" className="w-full sm:w-auto">
                Join with Room Code
              </Button>
            </Link>
          </div>

          <div className="mt-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-left">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-xl bg-[#1B202B] border border-white/10 p-5 hover:border-white/20 transition-colors"
                >
                  <div className="h-10 w-10 rounded-lg bg-[#6478F6]/15 border border-[#6478F6]/30 flex items-center justify-center text-[#6478F6] mb-3.5">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#F5F6FA]">{f.title}</h3>
                  <p className="text-xs text-[#9AA3B2] mt-1.5 leading-relaxed">
                    {f.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-[#9AA3B2]">
        ConnectRoom — Private Ephemeral Communication Platform
      </footer>
    </div>
  );
}
