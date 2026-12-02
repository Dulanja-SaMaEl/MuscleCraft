'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useAuth } from '@/lib/context/auth-context';
import { ActivityLevel, Gender, User as UserType } from '@/lib/types';
import {
  ACTIVITY_LEVEL_OPTIONS,
  suggestActivityLevelFromDays,
} from '@/lib/utils/fitness-metrics';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  HelpCircle,
  MessageCircle,
  ShieldCheck,
  CheckCircle2,
  User,
  Phone,
  Sparkles,
  Dumbbell,
} from 'lucide-react';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reason = searchParams.get('reason');
  const redirectParam = searchParams.get('redirect');
  const safeRedirect = redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//') ? redirectParam : null;
  const initialTab = searchParams.get('tab') === 'register' ? 'register' : 'login';
  const { login, register, updateBiometrics } = useAuth();

  // Mode: 'login' or 'register'
  const [mode, setMode] = useState<'login' | 'register'>(initialTab);

  // Common Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Registration-Specific Fields
  const [name, setName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [tier, setTier] = useState('sole_1m');
  const [regGender, setRegGender] = useState<Gender | ''>('');
  const [regAge, setRegAge] = useState('');
  const [regHeightFt, setRegHeightFt] = useState('');
  const [regHeightIn, setRegHeightIn] = useState('');

  // Post-login Biometrics Onboarding Step (when existing client has not yet entered gender or age)
  const [onboardingUser, setOnboardingUser] = useState<UserType | null>(null);
  const [obGender, setObGender] = useState<Gender | ''>('');
  const [obAge, setObAge] = useState('');
  const [obHeightFt, setObHeightFt] = useState('');
  const [obHeightIn, setObHeightIn] = useState('');
  const [obWorkoutDays, setObWorkoutDays] = useState('4');
  const [obActivity, setObActivity] = useState<ActivityLevel>('moderate');
  const [obSaving, setObSaving] = useState(false);

  const navigateAfterLogin = (user: UserType) => {
    const canUseRedirect =
      Boolean(safeRedirect) &&
      !(safeRedirect!.startsWith('/admin') && user.role !== 'admin') &&
      !(safeRedirect!.startsWith('/instructor') && user.role !== 'admin' && user.role !== 'instructor');

    if (canUseRedirect && safeRedirect) {
      router.push(safeRedirect);
    } else if (user.role === 'admin') {
      router.push('/admin');
    } else if (user.role === 'instructor') {
      router.push('/instructor');
    } else if (user.status === 'pending' || !user.tier || user.tier === 'none') {
      router.push('/pricing?welcome=1');
    } else {
      router.push('/client');
    }
  };

  useEffect(() => {
    if (searchParams.get('tab') === 'register') {
      setMode('register');
    }
  }, [searchParams]);

  // Handle Sign In Submission (Email or Mobile Number + Password)
  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setErrorMsg('Please enter your email address or mobile number to sign in.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await login(email.trim(), password);
      if (res.success && res.user) {
        if (rememberMe && typeof window !== 'undefined') {
          localStorage.setItem('musclecraft_remember_email', email.trim());
        }

        // Prompt client for Gender & Age on login if not yet recorded
        if (res.user.role === 'client' && (!res.user.gender || !res.user.age)) {
          setOnboardingUser(res.user);
          setObGender(res.user.gender || '');
          setObAge(res.user.age ? String(res.user.age) : '');
          setObHeightFt(res.user.heightFt ? String(res.user.heightFt) : '');
          setObHeightIn(res.user.heightIn !== undefined ? String(res.user.heightIn) : '');
          setObWorkoutDays(res.user.workoutDaysPerWeek !== undefined ? String(res.user.workoutDaysPerWeek) : '4');
          setObActivity(res.user.activityLevel || 'moderate');
          setLoading(false);
          return;
        }

        navigateAfterLogin(res.user);
      } else {
        setErrorMsg(
          res.error ||
            'Could not sign in with these credentials. Please check your email/mobile number and password.'
        );
        setLoading(false);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred during sign in.');
      setLoading(false);
    }
  };

  const handleSaveOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardingUser) return;
    setErrorMsg('');

    if (!obGender) {
      setErrorMsg('Please select your gender (Male or Female).');
      return;
    }
    const ageNum = parseInt(obAge, 10);
    if (!obAge || Number.isNaN(ageNum) || ageNum < 10 || ageNum > 120) {
      setErrorMsg('Please enter a valid age (number between 10 and 120).');
      return;
    }

    setObSaving(true);
    try {
      const res = await updateBiometrics({
        gender: obGender,
        age: ageNum,
        heightFt: obHeightFt !== '' ? Number(obHeightFt) : undefined,
        heightIn: obHeightIn !== '' ? Number(obHeightIn) : obHeightFt !== '' ? 0 : undefined,
        workoutDaysPerWeek: obWorkoutDays !== '' ? Number(obWorkoutDays) : undefined,
        activityLevel: obActivity,
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Could not save your details. Please try again.');
        setObSaving(false);
        return;
      }
      navigateAfterLogin(res.user || onboardingUser);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save your details.');
      setObSaving(false);
    }
  };

  // Handle Account Registration Submission (with custom password creation)
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!name.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (!regGender) {
      setErrorMsg('Please select your gender (Male or Female).');
      return;
    }

    const parsedAge = parseInt(regAge, 10);
    if (!regAge || Number.isNaN(parsedAge) || parsedAge < 10 || parsedAge > 120) {
      setErrorMsg('Please enter your age (a valid number between 10 and 120).');
      return;
    }

    if (!password || password.length < 6) {
      setErrorMsg('Please create a secure password that is at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('The passwords do not match. Please re-enter your password to confirm.');
      return;
    }

    setLoading(true);

    try {
      const res = await register({
        name: name.trim(),
        email: email.trim(),
        password: password,
        phone: phone.trim() || undefined,
        tier: tier,
        gender: regGender,
        age: parsedAge,
        heightFt: regHeightFt !== '' ? Number(regHeightFt) : undefined,
        heightIn: regHeightIn !== '' ? Number(regHeightIn) : regHeightFt !== '' ? 0 : undefined,
      });

      if (res.success && res.user) {
        setSuccessMsg('Account created! Redirecting to Pricing to select your package & upload your payment slip...');
        if (typeof window !== 'undefined') {
          localStorage.setItem('musclecraft_remember_email', email.trim());
        }

        setTimeout(() => {
          if (res.user?.role === 'admin') {
            router.push('/admin');
          } else if (safeRedirect) {
            router.push(safeRedirect);
          } else {
            router.push(`/pricing?welcome=1&tier=${encodeURIComponent(tier)}`);
          }
        }, 900);
      } else {
        setErrorMsg(res.error || 'Failed to create your account. Please try again.');
        setLoading(false);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error occurred while creating account.');
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md w-full space-y-6">
      {/* Brand Header */}
      <div className="text-center">
        <div className="w-16 h-16 border border-crimson-600/40 rounded-2xl flex items-center justify-center bg-black/70 mx-auto mb-4 p-2 shadow-crimson-glow backdrop-blur-md">
          <Image
            src="/images/musclecraft-emblem.png"
            alt="MuscleCraft Emblem"
            width={42}
            height={42}
            className="object-contain filter drop-shadow-[0_0_8px_rgba(220,38,38,0.7)]"
            priority
          />
        </div>
        <h1
          style={{
            fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
            fontWeight: 800,
            letterSpacing: '-0.02em',
          }}
          className="text-2xl sm:text-3xl text-white tracking-tight leading-tight uppercase"
        >
          Muscle<span className="text-crimson-500">Craft</span>{' '}
          {mode === 'login' ? 'Athlete Portal' : 'Athlete Registration'}
        </h1>
        <p className="text-xs text-gray-400 mt-2 font-normal leading-relaxed">
          {mode === 'login'
            ? 'Sign in to access your coaching desk, body analytics, workouts, and membership.'
            : 'Create your personal account with your own password to begin training.'}
        </p>
      </div>

      {/* Segmented Mode Switcher: Sign In vs Create Account */}
      <div className="p-1 bg-[#121217] border border-white/[0.08] rounded-2xl flex items-center gap-1 shadow-md">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setErrorMsg('');
            setSuccessMsg('');
          }}
          className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            mode === 'login'
              ? 'bg-crimson-600 text-white shadow-[0_0_15px_rgba(186,26,26,0.4)]'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Sign In</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setErrorMsg('');
            setSuccessMsg('');
          }}
          className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            mode === 'register'
              ? 'bg-crimson-600 text-white shadow-[0_0_15px_rgba(186,26,26,0.4)]'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <span>Create Account</span>
        </button>
      </div>

      {/* Notice Banner: 90-Day Coaching Auto-Logout */}
      {reason === 'expired_90day' && (
        <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-500/60 text-xs text-amber-200 space-y-2.5 shadow-lg animate-in fade-in duration-300">
          <div className="flex items-center gap-2 font-bold text-amber-300 text-sm">
            <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span>90-Day Coaching Access Concluded</span>
          </div>
          <p className="text-gray-300 text-[11.5px] leading-relaxed">
            Your 90-Day Better Me transformation coaching cycle has concluded and your session has ended in accordance with cohort access policy. To re-enroll or discuss renewal options, contact Coach Adeesha directly.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a
              href="https://wa.me/94771234567?text=Hi%20Coach%20Adeesha%2C%20my%2090-Day%20coaching%20period%20has%20concluded.%20I%20would%20like%20to%20discuss%20my%20renewal%20options."
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-lg text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp Coach Adeesha
            </a>
            <Link
              href="/checkout?tier=coaching_90"
              className="px-3.5 py-1.5 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-lg text-xs transition-colors cursor-pointer"
            >
              Re-enroll Online (Rs. 8,000)
            </Link>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────
          POST-LOGIN BIOMETRICS ONBOARDING (Gender & Age required on first login)
          ─────────────────────────────────────────────────────────── */}
      {onboardingUser ? (
        <form
          onSubmit={handleSaveOnboarding}
          className="bg-[#101014] border border-crimson-600/40 p-6 sm:p-7 rounded-2xl shadow-2xl space-y-5 backdrop-blur-xl animate-in fade-in duration-200"
        >
          <div className="border-b border-white/[0.08] pb-3">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
              Quick Profile Setup · {onboardingUser.name}
            </span>
            <h2 className="text-lg font-bold text-white mt-1">
              Complete Your Athlete Biometrics
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Used to calculate your accurate BMI and daily calorie target in your portal. You can update these anytime.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-950/70 border border-red-800/80 text-red-200 text-xs rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Gender */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Gender *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {(['male', 'female'] as Gender[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setObGender(g)}
                  className={`py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all cursor-pointer min-h-[44px] ${
                    obGender === g
                      ? 'bg-crimson-600 border-crimson-500 text-white shadow-crimson-glow'
                      : 'bg-[#16161b] border-white/[0.1] text-gray-300 hover:border-white/25'
                  }`}
                >
                  {g === 'male' ? 'Male' : 'Female'}
                </button>
              ))}
            </div>
          </div>

          {/* Age & Height */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Age *
              </label>
              <input
                type="number"
                required
                min={10}
                max={120}
                value={obAge}
                onChange={(e) => setObAge(e.target.value)}
                placeholder="e.g. 28"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3 py-2.5 rounded-xl text-sm text-white font-mono outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Height (Ft)
              </label>
              <input
                type="number"
                min={2}
                max={8}
                step={1}
                value={obHeightFt}
                onChange={(e) => setObHeightFt(e.target.value)}
                placeholder="5"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3 py-2.5 rounded-xl text-sm text-white font-mono outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Height (In)
              </label>
              <input
                type="number"
                min={0}
                max={11.9}
                step={0.5}
                value={obHeightIn}
                onChange={(e) => setObHeightIn(e.target.value)}
                placeholder="9"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3 py-2.5 rounded-xl text-sm text-white font-mono outline-none"
              />
            </div>
          </div>

          {/* Workout Days & Activity Level */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Workout Days / Week
              </label>
              <select
                value={obWorkoutDays}
                onChange={(e) => {
                  setObWorkoutDays(e.target.value);
                  setObActivity(suggestActivityLevelFromDays(Number(e.target.value)));
                }}
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3 py-2.5 rounded-xl text-xs text-white outline-none min-h-[42px]"
              >
                {[0, 1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={String(d)}>
                    {d} {d === 1 ? 'day' : 'days'} / week
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Activity Level
              </label>
              <select
                value={obActivity}
                onChange={(e) => setObActivity(e.target.value as ActivityLevel)}
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3 py-2.5 rounded-xl text-xs text-white outline-none min-h-[42px]"
              >
                {ACTIVITY_LEVEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.shortLabel} ({opt.suggestedDays})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={obSaving}
            className="w-full py-3.5 bg-crimson-600 hover:bg-crimson-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{obSaving ? 'Saving Profile...' : 'Save & Continue to Portal'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      ) : mode === 'login' ? (
        <form
          onSubmit={handleManualLogin}
          className="bg-[#101014] border border-white/[0.08] p-6 sm:p-7 rounded-2xl shadow-2xl space-y-5 backdrop-blur-xl"
        >
          {errorMsg && (
            <div className="p-3.5 bg-red-950/70 border border-red-800/80 text-red-200 text-xs rounded-xl flex items-start gap-2.5 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <div className="leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {/* Email or Mobile Number Field */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Email Address or Mobile Number
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="athlete@musclecraft.lk or 077 123 4567"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-4 py-2.5 rounded-xl text-sm text-white placeholder-gray-500 outline-none transition-colors"
              />
            </div>
          </div>

          {/* Password Field */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider">
                Password
              </label>
              <button
                type="button"
                onClick={() => setShowHelpModal(true)}
                className="text-[11px] text-gray-400 hover:text-crimson-300 font-medium transition-colors cursor-pointer"
              >
                Forgot / Need Help?
              </button>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your account password"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-11 py-2.5 rounded-xl text-sm text-white placeholder-gray-500 outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Remember Me Checkbox */}
          <div className="flex items-center justify-between pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-gray-700 bg-[#16161b] text-crimson-600 focus:ring-crimson-500 focus:ring-offset-0 cursor-pointer"
              />
              <span className="text-xs text-gray-300 font-medium">Keep me signed in</span>
            </label>
            <span className="text-[11px] text-gray-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Encrypted
            </span>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-crimson-600 hover:bg-crimson-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all duration-200 shadow-lg hover:shadow-crimson-glow flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Verifying Credentials...</span>
              </>
            ) : (
              <>
                <span>Sign In to Portal</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {/* Switch to Register link */}
          <div className="pt-2 border-t border-white/[0.06] text-center space-y-2">
            <div className="text-xs text-gray-400">
              New athlete or enrolling for the first time?
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
              className="inline-block text-xs font-semibold text-crimson-400 hover:text-crimson-300 transition-colors cursor-pointer"
            >
              Create Your Account & Set Password →
            </button>
          </div>
        </form>
      ) : (
        /* ───────────────────────────────────────────────────────────
           MODE 2: REGISTRATION FORM (CREATE OWN PASSWORD)
           ─────────────────────────────────────────────────────────── */
        <form
          onSubmit={handleRegister}
          className="bg-[#101014] border border-white/[0.08] p-6 sm:p-7 rounded-2xl shadow-2xl space-y-4 backdrop-blur-xl animate-in fade-in duration-200"
        >
          {errorMsg && (
            <div className="p-3.5 bg-red-950/70 border border-red-800/80 text-red-200 text-xs rounded-xl flex items-start gap-2.5 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <div className="leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 bg-emerald-950/70 border border-emerald-800/80 text-emerald-200 text-xs rounded-xl flex items-start gap-2.5 animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <div className="leading-relaxed">{successMsg}</div>
            </div>
          )}

          {/* Full Name */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Full Name *
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Kasun Bandara"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-4 py-2.5 rounded-xl text-sm text-white placeholder-gray-500 outline-none transition-colors"
              />
            </div>
          </div>

          {/* Email Address */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Email Address *
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="athlete@example.com"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-4 py-2.5 rounded-xl text-sm text-white placeholder-gray-500 outline-none transition-colors"
              />
            </div>
          </div>

          {/* Phone / WhatsApp Number */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Mobile / WhatsApp Number (Can also be used to Sign In)
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <Phone className="w-4 h-4" />
              </div>
              <input
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+94 77 123 4567"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-4 py-2.5 rounded-xl text-sm text-white placeholder-gray-500 outline-none transition-colors"
              />
            </div>
          </div>

          {/* Gender & Age */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Gender *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['male', 'female'] as Gender[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setRegGender(g)}
                    className={`py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all cursor-pointer min-h-[42px] ${
                      regGender === g
                        ? 'bg-crimson-600 border-crimson-500 text-white'
                        : 'bg-[#16161b] border-white/[0.1] text-gray-300 hover:border-white/25'
                    }`}
                  >
                    {g === 'male' ? 'Male' : 'Female'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
                Age *
              </label>
              <input
                type="number"
                required
                min={10}
                max={120}
                value={regAge}
                onChange={(e) => setRegAge(e.target.value)}
                placeholder="e.g. 28"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3.5 py-2.5 rounded-xl text-sm text-white font-mono placeholder-gray-500 outline-none transition-colors min-h-[42px]"
              />
            </div>
          </div>

          {/* Optional Height (Ft & In) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
                Height — Feet (Optional)
              </label>
              <input
                type="number"
                min={2}
                max={8}
                step={1}
                value={regHeightFt}
                onChange={(e) => setRegHeightFt(e.target.value)}
                placeholder="e.g. 5"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3.5 py-2 rounded-xl text-xs text-white font-mono placeholder-gray-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">
                Height — Inches (Optional)
              </label>
              <input
                type="number"
                min={0}
                max={11.9}
                step={0.5}
                value={regHeightIn}
                onChange={(e) => setRegHeightIn(e.target.value)}
                placeholder="e.g. 9"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 px-3.5 py-2 rounded-xl text-xs text-white font-mono placeholder-gray-500 outline-none"
              />
            </div>
          </div>

          {/* Membership Plan Selection */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Training Program / Package
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <Dumbbell className="w-4 h-4" />
              </div>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value)}
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-4 py-2.5 rounded-xl text-xs text-white outline-none transition-colors"
              >
                <option value="sole_1m">Sole - 1 Month (Rs. 4,500 LKR)</option>
                <option value="sole_3m">Sole - 3 Months (Rs. 12,000 LKR - Save Rs. 1,500)</option>
                <option value="sole_6m">Sole - 6 Months (Rs. 22,000 LKR)</option>
                <option value="sole_1y">Sole - 1 Year (Rs. 40,000 LKR - Best Value)</option>
                <option value="couple_1m">Couple - 1 Month (Rs. 8,000 LKR)</option>
                <option value="couple_3m">Couple - 3 Months (Rs. 22,500 LKR)</option>
                <option value="coaching_90">90-Day VIP Transformation Coaching (Rs. 8,000 LKR)</option>
                <option value="burnzone">MuscleCraft BurnZone CrossFit (Rs. 3,000 LKR)</option>
              </select>
            </div>
          </div>

          {/* Create Password */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Create Your Password * <span className="text-[10.5px] text-gray-400 font-normal lowercase">(min. 6 characters)</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-11 py-2.5 rounded-xl text-sm text-white placeholder-gray-500 outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-semibold text-gray-300 uppercase tracking-wider mb-1.5">
              Confirm Password *
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full bg-[#16161b] border border-white/[0.1] focus:border-crimson-500 pl-10 pr-11 py-2.5 rounded-xl text-sm text-white placeholder-gray-500 outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {password && confirmPassword && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                {password === confirmPassword ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Passwords match
                  </span>
                ) : (
                  <span className="text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Passwords do not match
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Submit Registration Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-crimson-600 hover:bg-crimson-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all duration-200 shadow-lg hover:shadow-crimson-glow flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Creating Your Account...</span>
              </>
            ) : (
              <>
                <span>Create Account & Enter Portal</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {/* Switch to Login link */}
          <div className="pt-2 border-t border-white/[0.06] text-center space-y-2">
            <div className="text-xs text-gray-400">
              Already have an account?
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
              className="inline-block text-xs font-semibold text-crimson-400 hover:text-crimson-300 transition-colors cursor-pointer"
            >
              Sign In with Your Email & Password →
            </button>
          </div>
        </form>
      )}

      {/* Forgot Password / Account Assistance Modal */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#121217] border border-white/10 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-crimson-950/60 border border-crimson-800/50 flex items-center justify-center text-crimson-400">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Password & Account Recovery</h3>
                <p className="text-[11px] text-gray-400">Direct Head Coach Verification</p>
              </div>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              For security and athlete privacy, password resets and account re-activations are verified directly by Head Coach Adeesha. Send a quick WhatsApp message with your registered email:
            </p>

            <div className="p-3 bg-black/40 rounded-xl border border-white/[0.06] space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-gray-400">
                <span>Head Coach:</span>
                <strong className="text-white">Adeesha Kumarasingha</strong>
              </div>
              <div className="flex items-center justify-between text-gray-400">
                <span>WhatsApp:</span>
                <strong className="text-white">+94 77 123 4567</strong>
              </div>
              <div className="flex items-center justify-between text-gray-400">
                <span>Response Time:</span>
                <span className="text-emerald-400 font-medium">Within 1 hour</span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <a
                href="https://wa.me/94771234567?text=Hi%20Coach%20Adeesha%2C%20I%20need%20assistance%20resetting%20my%20MuscleCraft%20account%20password."
                target="_blank"
                rel="noreferrer"
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                Message WhatsApp
              </a>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-gray-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex flex-col min-h-screen bg-[#080809]">
      <Navbar />

      <main className="flex-grow flex items-center justify-center pt-32 sm:pt-36 lg:pt-40 pb-16 sm:pb-24 px-4">
        <Suspense fallback={<div className="text-white text-xs">Loading login portal...</div>}>
          <LoginContent />
        </Suspense>
      </main>

      <Footer />
    </div>
  );
}
