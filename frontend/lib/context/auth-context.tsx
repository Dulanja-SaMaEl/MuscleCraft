'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { ActivityLevel, Gender, User } from '../types';

interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  switchPersona: (personaId: string) => Promise<void>;
  login: (identifier: string, password?: string) => Promise<{ success: boolean; user?: User; error?: string }>;
  register: (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    tier?: string;
    gender?: Gender;
    age?: number;
    heightFt?: number;
    heightIn?: number;
    activityLevel?: ActivityLevel;
    workoutDaysPerWeek?: number;
  }) => Promise<{ success: boolean; user?: User; error?: string }>;
  updateBiometrics: (data: {
    gender?: Gender | null;
    age?: number | null;
    heightFt?: number | null;
    heightIn?: number | null;
    activityLevel?: ActivityLevel | null;
    workoutDaysPerWeek?: number | null;
  }) => Promise<{ success: boolean; user?: User; error?: string }>;
  logout: () => void;
  availablePersonas: { id: string; name: string; role: string; email: string; tier: string }[];
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [availablePersonas, setAvailablePersonas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Initialize strictly from server-verified HttpOnly session cookie
  const loadSession = async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setCurrentUser(data.user || null);
        setAvailablePersonas(data.availablePersonas || []);
        if (typeof window !== 'undefined') {
          if (data.user?.id) {
            localStorage.setItem('musclecraft_user_id', data.user.id);
          } else {
            localStorage.removeItem('musclecraft_user_id');
            localStorage.removeItem('ironforge_user_id');
          }
        }
      }
    } catch (err) {
      console.error('Failed to load session:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSession();
  }, []);

  const switchPersona = async (_personaId: string) => {
    await loadSession();
  };

  const login = async (
    identifier: string,
    password?: string
  ): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: identifier, identifier, password }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setCurrentUser(data.user);
        if (typeof window !== 'undefined') {
          localStorage.setItem('musclecraft_user_id', data.user.id);
        }
        return { success: true, user: data.user };
      }
      return { success: false, error: data.error || 'Invalid credentials' };
    } catch (err: any) {
      console.error('Login error:', err);
      return { success: false, error: err.message || 'Connection error during sign in' };
    }
  };

  const register = async (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    tier?: string;
    gender?: Gender;
    age?: number;
    heightFt?: number;
    heightIn?: number;
    activityLevel?: ActivityLevel;
    workoutDaysPerWeek?: number;
  }): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (res.ok && resData.user) {
        setCurrentUser(resData.user);
        if (typeof window !== 'undefined') {
          localStorage.setItem('musclecraft_user_id', resData.user.id);
        }
        return { success: true, user: resData.user };
      }
      return { success: false, error: resData.error || 'Registration failed' };
    } catch (err: any) {
      console.error('Registration error:', err);
      return { success: false, error: err.message || 'Connection error during registration' };
    }
  };

  const updateBiometrics = async (data: {
    gender?: Gender | null;
    age?: number | null;
    heightFt?: number | null;
    heightIn?: number | null;
    activityLevel?: ActivityLevel | null;
    workoutDaysPerWeek?: number | null;
  }): Promise<{ success: boolean; user?: User; error?: string }> => {
    if (!currentUser) {
      return { success: false, error: 'Please sign in first.' };
    }
    try {
      const res = await fetch(`/api/profile?userId=${encodeURIComponent(currentUser.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (res.ok && resData.user) {
        setCurrentUser(resData.user);
        return { success: true, user: resData.user };
      }
      return { success: false, error: resData.error || 'Failed to update profile biometrics.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Connection error while saving profile.' };
    }
  };

  const logout = () => {
    setCurrentUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('musclecraft_user_id');
      localStorage.removeItem('ironforge_user_id');
    }
    fetch('/api/auth/session', { method: 'DELETE' }).catch(() => {});
  };

  const refreshUser = async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setCurrentUser(data.user || null);
      }
    } catch (err) {
      console.error('Failed to refresh session:', err);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        loading,
        switchPersona,
        login,
        register,
        updateBiometrics,
        logout,
        availablePersonas,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
