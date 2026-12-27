"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { isSupabaseConfigured, Profile, supabase } from "@/lib/supabase";

type AuthValue = {
  /** false while we're still restoring the session on first load */
  ready: boolean;
  /** whether Supabase env vars are present at all */
  configured: boolean;
  user: User | null;
  profile: Profile | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | undefined>(undefined);

export function AuthProvider({ children, signInNow = false }: { children: React.ReactNode; signInNow?: boolean }) {
  // If Supabase isn't configured, there's nothing to restore; we're "ready" immediately.
  const [ready, setReady] = useState(!isSupabaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfile = async (userId: string) => {
    if (!supabase) return;
    const { data } = await supabase.from("profiles").select("*").eq("id", userId).single();
    setProfile((data as Profile) ?? null);
  };

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }
    loadProfile(user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const signInWithGoogle = async () => {
    if (!supabase) return;
    // Strip a trailing dot some browsers keep on the hostname (a technically valid
    // "FQDN root" form) — Supabase echoes redirectTo verbatim after OAuth, and a
    // trailing-dot host trips up TLS/cert matching in several browsers.
    const url = new URL(window.location.origin);
    url.hostname = url.hostname.replace(/\.+$/, "");
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: url.origin },
    });
  };

  // "Sign in" on the front page: go straight to Google, unless already signed in
  const askedRef = useRef(false);
  useEffect(() => {
    if (!signInNow || !ready || askedRef.current) return;
    askedRef.current = true;
    if (!user) void signInWithGoogle();
  });

  const signOut = async () => {
    await supabase?.auth.signOut();
  };

  const refreshProfile = async () => {
    if (user) await loadProfile(user.id);
  };

  return (
    <AuthContext.Provider
      value={{
        ready,
        configured: isSupabaseConfigured,
        user,
        profile,
        signInWithGoogle,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
