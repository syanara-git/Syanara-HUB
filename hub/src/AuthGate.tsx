import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { FileCode2, LogOut, ShieldAlert } from 'lucide-react';
import { checkMembership } from './api';
import { supabase } from './supabase';

export function AuthGate({
  children,
}: {
  children: (ctx: { email: string; signOut: () => Promise<void> }) => ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [isMember, setIsMember] = useState<boolean | null>(null);

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setInitializing(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user.email) {
      setIsMember(null);
      return;
    }
    let cancelled = false;
    checkMembership(session.user.email).then((allowed) => {
      if (!cancelled) setIsMember(allowed);
    });
    return () => {
      cancelled = true;
    };
  }, [session?.user.email]);

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setIsMember(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setFeedback({
          text: 'Akun dibuat! Cek email konfirmasi (jika aktif), lalu masuk.',
          tone: 'ok',
        });
      }
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'Gagal autentikasi.',
        tone: 'err',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (initializing) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-muted)]">
        Memuat sesi...
      </div>
    );
  }

  if (!session) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4 text-[var(--text)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
              <FileCode2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold leading-tight">Agent Ops Hub</h1>
              <p className="text-xs text-[var(--text-muted)]">Repositori privat Skills, Agents &amp; MCP</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium">
              Email Tim
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@gmail.com"
                className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium">
              Password
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
              />
            </label>

            {feedback ? (
              <p
                className={`rounded-lg px-3 py-2 text-xs ${
                  feedback.tone === 'ok'
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'bg-[var(--danger-soft)] text-[var(--danger)]'
                }`}
              >
                {feedback.text}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 h-9 cursor-pointer rounded-lg bg-[var(--accent)] text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {submitting ? 'Memproses...' : mode === 'login' ? 'Masuk' : 'Daftar Akun'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'login' ? 'signup' : 'login'));
              setFeedback(null);
            }}
            className="mt-4 w-full cursor-pointer text-center text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            {mode === 'login'
              ? 'Belum punya password? Daftar dengan email tim'
              : 'Sudah punya akun? Kembali ke Masuk'}
          </button>
        </div>
      </main>
    );
  }

  if (isMember === null) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-muted)]">
        Memverifikasi akses tim...
      </div>
    );
  }

  if (!isMember) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4 text-[var(--text)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 text-center">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-[var(--danger)]" />
          <h1 className="text-base font-semibold">Akses Dibatasi</h1>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Email <strong>{session.user.email}</strong> belum terdaftar di allowlist tim (
            <code>public.ops_members</code>).
          </p>
          <button
            type="button"
            onClick={signOut}
            className="mt-5 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-4 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </main>
    );
  }

  return <>{children({ email: session.user.email || '', signOut })}</>;
}
