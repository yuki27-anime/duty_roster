import { CalendarDays, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import { api, getSupabaseClient, setMemoryAuthToken, type HealthResponse } from '../lib/api';
import type { AuthUser } from '../lib/types';

interface AuthScreenProps {
  health: HealthResponse;
  onAuthenticated: (user: AuthUser) => void;
  onSetupComplete: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  health,
  onAuthenticated,
  onSetupComplete,
}) => {
  const [fullName, setFullName] = useState('Duty Manager');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [supabaseMode, setSupabaseMode] = useState<'signin' | 'signup'>('signin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isSetup = health.authProvider === 'local' && health.needsAdminSetup;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      if (health.authProvider === 'supabase') {
        const sb = getSupabaseClient(health.supabaseUrl, health.supabaseAnonKey);
        if (!sb) {
          throw new Error('Supabase client is not initialized. Check your environment keys.');
        }
        if (supabaseMode === 'signup') {
          const { data, error: signUpErr } = await sb.auth.signUp({
            email: email.trim(),
            password,
            options: { data: { full_name: fullName.trim() || 'Duty Manager' } },
          });
          if (signUpErr) throw signUpErr;
          if (!data.session) {
            setNotice('Account created. Verify your email address if confirmation is enabled, then sign in.');
            setSupabaseMode('signin');
            return;
          }
          const me = await api.me();
          onAuthenticated(me.user);
        } else {
          const { data, error: signInErr } = await sb.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (signInErr) throw signInErr;
          if (!data.session) throw new Error('Unable to establish Supabase session.');
          const me = await api.me();
          onAuthenticated(me.user);
        }
      } else if (isSetup) {
        const res = await api.setupLocalAdmin(email, fullName, password);
        setMemoryAuthToken(res.token);
        onSetupComplete();
        onAuthenticated(res.user);
      } else {
        const res = await api.loginLocalAdmin(email, password);
        setMemoryAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F7] flex flex-col justify-center px-4 py-12 text-black">
      <div className="mx-auto w-full max-w-md border border-neutral-200 bg-white p-8 rounded-lg">
        <div className="flex items-center gap-3 border-b border-neutral-200 pb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-black text-white">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-black">Duty Roster Management</h1>
            <p className="text-xs text-neutral-600">Duty Manager Administration Portal</p>
          </div>
        </div>

        {health.authProvider === 'local' && (
          <div className="mt-5 rounded-md border border-neutral-200 bg-[#F7F7F7] px-3.5 py-2.5 text-xs text-neutral-700">
            <div className="font-semibold text-black">Local Server Mode (SQLite)</div>
            <p className="mt-0.5 leading-relaxed">
              Supabase environment keys are not configured. Data is persisted locally on the server.
            </p>
          </div>
        )}

        <div className="mt-6">
          <h2 className="text-base font-semibold text-black">
            {isSetup
              ? 'Configure Duty Manager Account'
              : supabaseMode === 'signup'
              ? 'Register Duty Manager'
              : 'Sign in to Continue'}
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            {isSetup
              ? 'Create the initial Duty Manager administrator credentials to lock and protect this workspace.'
              : 'Access staff schedules, shift counts, monthly leave calculations, and PDF reports.'}
          </p>
        </div>

        {error && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 rounded-md border border-neutral-300 bg-neutral-100 px-3.5 py-2.5 text-xs text-neutral-900">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {(isSetup || supabaseMode === 'signup') && (
            <div>
              <label htmlFor="auth-fullname" className="block text-xs font-medium text-neutral-800">
                Full Name
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Chief Duty Manager"
                className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black placeholder:text-neutral-400 focus:border-black focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-neutral-800">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="manager@organization.org"
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black placeholder:text-neutral-400 focus:border-black focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-neutral-800">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={isSetup ? 8 : 1}
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSetup ? 'Minimum 8 characters' : 'Enter your password'}
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black placeholder:text-neutral-400 focus:border-black focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-black px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50"
          >
            {isSetup ? <ShieldCheck className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {loading
              ? 'Authenticating...'
              : isSetup
              ? 'Create Administrator & Enter'
              : supabaseMode === 'signup'
              ? 'Create Account'
              : 'Sign In'}
          </button>
        </form>

        {health.authProvider === 'supabase' && (
          <div className="mt-4 border-t border-neutral-200 pt-4 text-center">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setSupabaseMode(supabaseMode === 'signin' ? 'signup' : 'signin');
              }}
              className="text-xs font-medium text-neutral-700 underline underline-offset-4 hover:text-black"
            >
              {supabaseMode === 'signin'
                ? 'First time? Register Duty Manager account'
                : 'Already registered? Sign in'}
            </button>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-neutral-200 pt-4 text-[11px] text-neutral-500">
          <span className="inline-flex items-center gap-1">
            <KeyRound className="h-3 w-3" />
            Protected Administration Session
          </span>
          <span>{health.supabaseConfigured ? 'Supabase Auth' : 'Server Session'}</span>
        </div>
      </div>
    </div>
  );
};
