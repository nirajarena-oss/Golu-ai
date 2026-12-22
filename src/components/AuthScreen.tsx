import React, { useState } from 'react';
import { Loader2, Mail, Lock, User, ArrowRight } from 'lucide-react';
import { signInGoogle, signInEmail, registerEmail, resetPassword } from '../lib/firebase';
import { HERO_BACKDROP_URL, DEFAULT_ASSISTANT_NAME } from '../types/app';
import { OrbAvatar } from './OrbAvatar';

type AuthMode = 'login' | 'register' | 'reset';

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signInGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInEmail(email.trim(), password);
      } else if (mode === 'register') {
        await registerEmail(email.trim(), password, displayName);
      } else {
        await resetPassword(email.trim());
        setNotice('Password reset link sent to your email.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In or enable Email/Password in Firebase Auth settings.',
        );
      } else {
        setError(msg.replace(/^Firebase:\s*/i, ''));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#070711] text-slate-100 flex items-center justify-center p-5">
      <img
        src={HERO_BACKDROP_URL}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#070711] via-[#070711]/75 to-[#0b081b]/80 pointer-events-none"
      />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-violet-400/20 bg-[#110d24]/85 backdrop-blur-xl p-7 sm:p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-7">
          <OrbAvatar orbStyle="lava" assistantName={DEFAULT_ASSISTANT_NAME} size="lg" className="mb-5" />
          <h1 className="font-display text-3xl font-bold tracking-wider uppercase text-white">
            <span>{DEFAULT_ASSISTANT_NAME}</span>{' '}
            <span className="text-violet-400">AI</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Your customizable companion, voice studio, and coding workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="w-full min-h-[44px] flex items-center justify-center gap-2.5 rounded-xl bg-white text-slate-950 hover:bg-slate-100 font-medium text-sm px-4 py-2.5 transition-colors disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
          <span className="h-px flex-1 bg-white/10" />
          <span>or with email</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10 mb-5">
          {(['login', 'register', 'reset'] as AuthMode[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError('');
                setNotice('');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === tab
                  ? 'bg-violet-600/90 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab === 'login' ? 'Sign In' : tab === 'register' ? 'Sign Up' : 'Reset'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <label className="block">
              <span className="sr-only">Your name</span>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/30 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="sr-only">Email address</span>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/30 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
          </label>

          {mode !== 'reset' && (
            <label className="block">
              <span className="sr-only">Password</span>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/30 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </label>
          )}

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2 leading-relaxed">
              {error}
            </p>
          )}
          {notice && (
            <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-white font-medium text-sm py-2.5 px-4 transition-colors disabled:opacity-60"
            style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Link'}
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-[11px] text-slate-500 text-center leading-relaxed">
          Your assistant name, memories, chats, and settings sync securely to your private cloud account.
        </p>
      </div>
    </div>
  );
}
