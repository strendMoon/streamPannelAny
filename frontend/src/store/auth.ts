import { create } from "zustand";
import type { User } from "../types";

interface AuthState {
  user: User | null;
  accessToken: string | null;
  initialized: boolean;
  setAccessToken: (t: string | null) => void;
  setUser: (u: User | null) => void;
  setSession: (token: string, user: User) => void;
  logout: () => void;
  setInitialized: (v: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  initialized: false,
  setAccessToken: (accessToken) => set({ accessToken }),
  setUser: (user) => set({ user }),
  setSession: (accessToken, user) => set({ accessToken, user }),
  logout: () => set({ accessToken: null, user: null }),
  setInitialized: (initialized) => set({ initialized }),
}));
