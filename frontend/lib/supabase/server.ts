import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { db } from '@/lib/db/mock-db';
import { ActivityLevel, Gender, User } from '@/lib/types';
import { normalizePhoneKey, phonesMatch } from '@/lib/utils/fitness-metrics';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/security/session-cookie';

// Robust normalization for environment variables in hosted environments (Vercel, Railway, Node, etc.)
function cleanEnv(val: string | undefined): string {
  if (!val) return '';
  return val.trim().replace(/^["']|["']$/g, '');
}

function extractSupabaseUrl(urlOrConnStr: string): string {
  if (!urlOrConnStr) return '';
  const clean = cleanEnv(urlOrConnStr);
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean.replace(/\/+$/, '');
  }
  // Try extracting project ref from postgres connection string:
  // e.g. postgresql://postgres:password@db.abcdefghijklmnop.supabase.co:5432/postgres
  const matchDb = clean.match(/db\.([a-z0-9_-]+)\.supabase\.co/i);
  if (matchDb && matchDb[1]) {
    return `https://${matchDb[1]}.supabase.co`;
  }
  // e.g. postgresql://postgres.abcdefghijklmnop:password@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
  const matchPooler = clean.match(/postgres\.([a-z0-9_-]+):/i);
  if (matchPooler && matchPooler[1]) {
    return `https://${matchPooler[1]}.supabase.co`;
  }
  return '';
}

export function discoverSupabaseCredentials() {
  let foundUrl = '';
  let foundSecretKey = '';
  let foundPubKey = '';

  // 1. Direct explicit URL checks
  const explicitUrls = [
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PROJECT_URL,
    process.env.SUPABASE_REST_URL,
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.SUPABASE_DATABASE_URL,
  ];
  for (const u of explicitUrls) {
    const ext = extractSupabaseUrl(u || '');
    if (ext) {
      foundUrl = ext;
      break;
    }
  }

  // 2. Scan all process.env keys dynamically for URL if still not found
  if (!foundUrl && typeof process !== 'undefined' && process.env) {
    for (const [key, val] of Object.entries(process.env)) {
      if (!val) continue;
      const clean = cleanEnv(val);
      if (clean.includes('.supabase.co') || clean.includes('supabase.com')) {
        const ext = extractSupabaseUrl(clean);
        if (ext) {
          foundUrl = ext;
          break;
        }
      }
    }
  }

  // 3. Scan all process.env keys for secret / service role key
  if (typeof process !== 'undefined' && process.env) {
    for (const [key, val] of Object.entries(process.env)) {
      if (!val) continue;
      const clean = cleanEnv(val);
      const lowerKey = key.toLowerCase();

      if (clean.startsWith('sb_secret_')) {
        foundSecretKey = clean;
        break;
      }
      if (
        (lowerKey.includes('secret') || lowerKey.includes('service_role') || lowerKey.includes('service')) &&
        (clean.startsWith('sb_') || clean.startsWith('eyJ'))
      ) {
        foundSecretKey = clean;
        break;
      }
    }
  }

  // 4. Scan all process.env keys for publishable / anon key
  if (typeof process !== 'undefined' && process.env) {
    for (const [key, val] of Object.entries(process.env)) {
      if (!val) continue;
      const clean = cleanEnv(val);
      const lowerKey = key.toLowerCase();

      if (clean.startsWith('sb_publishable_')) {
        foundPubKey = clean;
        break;
      }
      if (
        (lowerKey.includes('publishable') || lowerKey.includes('anon') || lowerKey.includes('public')) &&
        (clean.startsWith('sb_') || clean.startsWith('eyJ'))
      ) {
        foundPubKey = clean;
        break;
      }
    }
  }

  const chosenKey =
    foundSecretKey ||
    foundPubKey ||
    cleanEnv(process.env.SUPABASE_SECRET_KEY) ||
    cleanEnv(process.env.SECRET_KEY) ||
    cleanEnv(process.env['secret_key']) ||
    cleanEnv(process.env['publishable key']) ||
    cleanEnv(process.env['publishable_key']) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    '';

  return {
    url: foundUrl,
    key: chosenKey,
    secretKey: foundSecretKey,
    pubKey: foundPubKey,
  };
}

const discovered = discoverSupabaseCredentials();

export const supabaseUrl = discovered.url;
export const supabaseKey = discovered.key;

export const isServerSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseKey &&
  supabaseUrl.startsWith('http') &&
  !supabaseUrl.includes('placeholder')
);

export const supabaseServer = isServerSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        // Prevent Next.js 14 / Vercel Data Cache from serving stale PostgREST responses
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          fetch(input, { ...init, cache: 'no-store' }),
      },
    })
  : null;

export async function findAuthUserByEmail(email: string) {
  if (!supabaseServer) return null;
  const cleanEmail = email.toLowerCase().trim();
  if (!cleanEmail) return null;
  try {
    let page = 1;
    const perPage = 200;
    while (page <= 10) {
      const { data, error } = await supabaseServer.auth.admin.listUsers({ page, perPage });
      if (error || !data?.users?.length) break;
      const match = data.users.find((u) => (u.email || '').toLowerCase().trim() === cleanEmail);
      if (match) return match;
      if (data.users.length < perPage) break;
      page += 1;
    }
  } catch {
    return null;
  }
  return null;
}

export async function verifySupabaseCredentials(
  email: string,
  password: string
): Promise<{ user: any | null; error?: string }> {
  if (!isServerSupabaseConfigured || !supabaseUrl) {
    return { user: null, error: 'Supabase Auth not configured' };
  }
  const authKey = discovered.pubKey || supabaseKey;
  if (!authKey) {
    return { user: null, error: 'Supabase Auth key missing' };
  }
  try {
    const isolatedClient = createClient(supabaseUrl, authKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    const { data, error } = await isolatedClient.auth.signInWithPassword({
      email: email.toLowerCase().trim(),
      password,
    });
    if (error || !data?.user) {
      return { user: null, error: error?.message || 'Invalid credentials' };
    }
    return { user: data.user };
  } catch (err: any) {
    return { user: null, error: err?.message || 'Authentication failed' };
  }
}

export async function pingSupabase(): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
  tableChecked?: string;
  tableCounts?: { profiles?: number; packages?: number; payments?: number; sales?: number };
}> {
  if (!supabaseServer) {
    return { ok: false, latencyMs: 0, error: 'Supabase credentials not configured in environment variables' };
  }
  const start = Date.now();
  try {
    // Probe primary packages table
    const { count: pkgCount, error: pkgError } = await supabaseServer
      .from('gym_packages')
      .select('id', { count: 'exact', head: true })
      .limit(1);

    const latencyMs = Date.now() - start;

    if (!pkgError) {
      // Fetch other counts for comprehensive telemetry
      let pCount = 0;
      let payCount = 0;
      let sCount = 0;
      try {
        const [profRes, payRes, sRes] = await Promise.all([
          supabaseServer.from('profiles').select('id', { count: 'exact', head: true }),
          supabaseServer.from('payments').select('id', { count: 'exact', head: true }),
          supabaseServer.from('daily_sales_reviews').select('id', { count: 'exact', head: true }),
        ]);
        pCount = profRes.count || 0;
        payCount = payRes.count || 0;
        sCount = sRes.count || 0;
      } catch (e) {
        // secondary count failures don't invalidate connection
      }

      return {
        ok: true,
        latencyMs,
        tableChecked: 'gym_packages',
        tableCounts: {
          packages: pkgCount || 0,
          profiles: pCount,
          payments: payCount,
          sales: sCount,
        },
      };
    }

    // Fallback try profiles if gym_packages not found
    const { count: profCount, error: profError } = await supabaseServer
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .limit(1);

    if (!profError) {
      return {
        ok: true,
        latencyMs: Date.now() - start,
        tableChecked: 'profiles',
        tableCounts: { profiles: profCount || 0 },
      };
    }

    // If both failed, return specific error
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: `Supabase reached, but table access failed: ${pkgError?.message || profError?.message}. Please execute supabase/schema.sql in the Supabase SQL Editor.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err.message || 'Network exception connecting to Supabase host',
    };
  }
}

export interface BiometricPatch {
  gender?: Gender | null;
  age?: number | null;
  heightFt?: number | null;
  heightIn?: number | null;
  activityLevel?: ActivityLevel | null;
  workoutDaysPerWeek?: number | null;
  monthlyWeightLossKg?: number | null;
}

const VALID_GENDERS = new Set<Gender>(['male', 'female']);
const VALID_ACTIVITIES = new Set<ActivityLevel>([
  'sedentary',
  'light',
  'moderate',
  'very_active',
  'extra_active',
]);

export function extractBiometrics(profileRow: any, authMeta?: any): {
  gender?: Gender;
  age?: number;
  heightFt?: number;
  heightIn?: number;
  activityLevel?: ActivityLevel;
  workoutDaysPerWeek?: number;
  monthlyWeightLossKg?: number;
} {
  const rawGender = profileRow?.gender ?? authMeta?.gender;
  const rawAge = profileRow?.age ?? authMeta?.age;
  const rawHeightFt = profileRow?.height_ft ?? authMeta?.heightFt ?? authMeta?.height_ft;
  const rawHeightIn = profileRow?.height_in ?? authMeta?.heightIn ?? authMeta?.height_in;
  const rawActivity = profileRow?.activity_level ?? authMeta?.activityLevel ?? authMeta?.activity_level;
  const rawWorkoutDays =
    profileRow?.workout_days_per_week ?? authMeta?.workoutDaysPerWeek ?? authMeta?.workout_days_per_week;
  const rawMonthlyLoss =
    profileRow?.monthly_weight_loss_kg ?? authMeta?.monthlyWeightLossKg ?? authMeta?.monthly_weight_loss_kg;

  return {
    gender: VALID_GENDERS.has(rawGender) ? rawGender : undefined,
    age:
      rawAge !== null && rawAge !== undefined && rawAge !== '' && !Number.isNaN(Number(rawAge))
        ? Number(rawAge)
        : undefined,
    heightFt:
      rawHeightFt !== null && rawHeightFt !== undefined && rawHeightFt !== '' && !Number.isNaN(Number(rawHeightFt))
        ? Number(rawHeightFt)
        : undefined,
    heightIn:
      rawHeightIn !== null && rawHeightIn !== undefined && rawHeightIn !== '' && !Number.isNaN(Number(rawHeightIn))
        ? Number(rawHeightIn)
        : undefined,
    activityLevel: VALID_ACTIVITIES.has(rawActivity) ? rawActivity : undefined,
    workoutDaysPerWeek:
      rawWorkoutDays !== null &&
      rawWorkoutDays !== undefined &&
      rawWorkoutDays !== '' &&
      !Number.isNaN(Number(rawWorkoutDays))
        ? Number(rawWorkoutDays)
        : undefined,
    monthlyWeightLossKg:
      rawMonthlyLoss !== null &&
      rawMonthlyLoss !== undefined &&
      rawMonthlyLoss !== '' &&
      !Number.isNaN(Number(rawMonthlyLoss))
        ? Number(rawMonthlyLoss)
        : undefined,
  };
}

export async function getAllAuthUsersMetadataMap(): Promise<Map<string, any>> {
  const map = new Map<string, any>();
  if (!supabaseServer) return map;
  try {
    let page = 1;
    const perPage = 200;
    while (page <= 10) {
      const { data, error } = await supabaseServer.auth.admin.listUsers({ page, perPage });
      if (error || !data?.users?.length) break;
      for (const u of data.users) {
        if (u.id) map.set(String(u.id), u.user_metadata || {});
        if (u.email) map.set(u.email.toLowerCase().trim(), u.user_metadata || {});
      }
      if (data.users.length < perPage) break;
      page += 1;
    }
  } catch {
    // Graceful fallback if auth admin API is unavailable
  }
  return map;
}

export async function getAuthUserMetadata(userId: string, email?: string | null): Promise<any> {
  if (!supabaseServer) return null;
  try {
    if (userId && userId.includes('-')) {
      const { data, error } = await supabaseServer.auth.admin.getUserById(userId);
      if (!error && data?.user) {
        return data.user.user_metadata || {};
      }
    }
    if (email) {
      const found = await findAuthUserByEmail(email);
      if (found) return found.user_metadata || {};
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Safely persists biometric & calorie-planning fields to BOTH:
 * 1) `public.profiles` native SQL columns (when present in DB schema), and
 * 2) Supabase Auth `user_metadata` (zero-breakage live cloud persistence even before SQL migration runs).
 */
export async function persistUserBiometrics(
  userId: string,
  email: string | undefined | null,
  patch: BiometricPatch
): Promise<void> {
  const definedEntries = Object.entries(patch).filter(([, v]) => v !== undefined);
  if (definedEntries.length === 0) return;

  // Update local mock cache if present
  const localMatch = db.users.find(
    (u) => u.id === userId || (email && u.email.toLowerCase() === email.toLowerCase())
  );
  if (localMatch) {
    if (patch.gender !== undefined) localMatch.gender = patch.gender || undefined;
    if (patch.age !== undefined) localMatch.age = patch.age ?? undefined;
    if (patch.heightFt !== undefined) localMatch.heightFt = patch.heightFt ?? undefined;
    if (patch.heightIn !== undefined) localMatch.heightIn = patch.heightIn ?? undefined;
    if (patch.activityLevel !== undefined) localMatch.activityLevel = patch.activityLevel || undefined;
    if (patch.workoutDaysPerWeek !== undefined) localMatch.workoutDaysPerWeek = patch.workoutDaysPerWeek ?? undefined;
    if (patch.monthlyWeightLossKg !== undefined) localMatch.monthlyWeightLossKg = patch.monthlyWeightLossKg ?? undefined;
  }

  if (!isServerSupabaseConfigured || !supabaseServer) return;

  // 1. Persist to Supabase Auth user_metadata so biometrics survive immediately even before SQL columns exist
  try {
    let authUserId: string | null = null;
    let existingMeta: Record<string, any> = {};

    if (userId && userId.includes('-')) {
      const { data } = await supabaseServer.auth.admin.getUserById(userId);
      if (data?.user) {
        authUserId = data.user.id;
        existingMeta = { ...(data.user.user_metadata || {}) };
      }
    }
    if (!authUserId && email) {
      const found = await findAuthUserByEmail(email);
      if (found) {
        authUserId = found.id;
        existingMeta = { ...(found.user_metadata || {}) };
      }
    }

    if (authUserId) {
      const nextMeta: Record<string, any> = { ...existingMeta };
      if (patch.gender !== undefined) nextMeta.gender = patch.gender;
      if (patch.age !== undefined) nextMeta.age = patch.age;
      if (patch.heightFt !== undefined) nextMeta.heightFt = patch.heightFt;
      if (patch.heightIn !== undefined) nextMeta.heightIn = patch.heightIn;
      if (patch.activityLevel !== undefined) nextMeta.activityLevel = patch.activityLevel;
      if (patch.workoutDaysPerWeek !== undefined) nextMeta.workoutDaysPerWeek = patch.workoutDaysPerWeek;
      if (patch.monthlyWeightLossKg !== undefined) nextMeta.monthlyWeightLossKg = patch.monthlyWeightLossKg;

      await supabaseServer.auth.admin.updateUserById(authUserId, {
        user_metadata: nextMeta,
      });
    }
  } catch (metaErr) {
    console.warn('Supabase auth metadata biometrics sync note:', metaErr);
  }

  // 2. Persist to native `public.profiles` SQL columns if migration has been applied
  try {
    const sqlUpdate: Record<string, any> = { updated_at: new Date().toISOString() };
    if (patch.gender !== undefined) sqlUpdate.gender = patch.gender;
    if (patch.age !== undefined) sqlUpdate.age = patch.age;
    if (patch.heightFt !== undefined) sqlUpdate.height_ft = patch.heightFt;
    if (patch.heightIn !== undefined) sqlUpdate.height_in = patch.heightIn;
    if (patch.activityLevel !== undefined) sqlUpdate.activity_level = patch.activityLevel;
    if (patch.workoutDaysPerWeek !== undefined) sqlUpdate.workout_days_per_week = patch.workoutDaysPerWeek;
    if (patch.monthlyWeightLossKg !== undefined) sqlUpdate.monthly_weight_loss_kg = patch.monthlyWeightLossKg;

    const { error } = await supabaseServer
      .from('profiles')
      .update(sqlUpdate)
      .eq('id', userId);

    if (error && !String(error.message || '').toLowerCase().includes('column') && error.code !== 'PGRST204') {
      console.warn('Supabase profiles biometrics update warning:', error.message);
    }
  } catch {
    // Graceful no-op when SQL columns have not been added yet
  }
}

/**
 * Look up a user profile by mobile phone number (normalizing Sri Lankan +94 / 07x formats).
 */
export async function findProfileByPhone(phoneInput: string): Promise<{
  profile: { id: string; email: string; name: string; phone?: string } | null;
  ambiguousCount: number;
}> {
  const key = normalizePhoneKey(phoneInput);
  if (!key) return { profile: null, ambiguousCount: 0 };

  if (isServerSupabaseConfigured && supabaseServer) {
    try {
      const { data, error } = await supabaseServer
        .from('profiles')
        .select('id, email, name, phone')
        .not('phone', 'is', null);

      if (!error && data) {
        const matches = data.filter((p: any) => phonesMatch(p.phone, phoneInput));
        if (matches.length === 1) {
          return { profile: matches[0], ambiguousCount: 1 };
        }
        if (matches.length > 1) {
          return { profile: null, ambiguousCount: matches.length };
        }
        return { profile: null, ambiguousCount: 0 };
      }
    } catch (err) {
      console.warn('Supabase phone lookup error:', err);
    }
  }

  const localMatches = db.users.filter((u) => phonesMatch(u.phone, phoneInput));
  if (localMatches.length === 1) {
    const u = localMatches[0];
    return { profile: { id: u.id, email: u.email, name: u.name, phone: u.phone }, ambiguousCount: 1 };
  }
  return { profile: null, ambiguousCount: localMatches.length };
}

/**
 * Fetch a user profile by ID or email from Supabase, falling back to mock DB.
 */
export async function getSessionUser(userIdOrEmail?: string | null): Promise<User | null> {
  if (!userIdOrEmail) {
    return null;
  }

  const clean = userIdOrEmail.trim();

  if (isServerSupabaseConfigured && supabaseServer) {
    try {
      let query = supabaseServer.from('profiles').select('*');
      if (clean.includes('@')) {
        query = query.ilike('email', clean);
      } else {
        query = query.or(`id.eq."${clean}",email.eq."${clean}"`);
      }

      const { data, error } = await query.limit(1).maybeSingle();
      if (!error && data) {
        // Merge native columns with Supabase Auth user_metadata (ensures seamless biometrics before & after SQL migration)
        const needsAuthMeta =
          !('gender' in data) ||
          (data.gender == null &&
            data.age == null &&
            data.height_ft == null &&
            data.activity_level == null &&
            data.monthly_weight_loss_kg == null);
        const authMeta = needsAuthMeta ? await getAuthUserMetadata(String(data.id), data.email) : null;
        const bio = extractBiometrics(data, authMeta);

        return {
          id: String(data.id),
          email: data.email,
          name: data.name,
          role: data.role,
          tier: data.tier || 'none',
          packageId: data.package_id,
          packageName: data.package_name,
          packageType: data.package_type,
          status: data.status || 'active',
          avatarUrl: data.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
          assignedInstructorId: data.assigned_instructor_id,
          assignedInstructorName: data.assigned_instructor_name,
          membershipExpiresAt: data.membership_expires_at,
          joinedAt: data.joined_at,
          phone: data.phone,
          ...bio,
        };
      }
    } catch (err) {
      console.warn('Supabase profile query failed, using cache:', err);
    }
  }

  // Fallback to in-memory mock db (exact id or email match only)
  const found = db.users.find(
    (u) => u.id === clean || u.email.toLowerCase().trim() === clean.toLowerCase()
  );

  return found || null;
}

/**
 * Checks if a client account has an active, paid, unexpired membership.
 * Returns true for staff roles (admin / instructor).
 */
export function isClientPortalActive(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'instructor') return true;
  if (user.status !== 'active') return false;
  if (!user.tier || user.tier === 'none') return false;
  if (user.membershipExpiresAt) {
    const expiry = new Date(user.membershipExpiresAt).getTime();
    if (!Number.isNaN(expiry) && expiry <= Date.now()) {
      return false;
    }
  }
  return true;
}

/**
 * Enforces automatic deactivation when a client's fixed-term / 90-day plan expires,
 * syncing `status = 'expired'` to both Supabase profiles and local cache.
 */
export async function enforceAndSyncUserStatus(user: User | null): Promise<User | null> {
  if (!user || user.role !== 'client') return user;

  if (user.membershipExpiresAt && user.status === 'active') {
    const expiryTime = new Date(user.membershipExpiresAt).getTime();
    if (!Number.isNaN(expiryTime) && expiryTime <= Date.now()) {
      user.status = 'expired';
      const localMatch = db.users.find((u) => u.id === user.id || u.email.toLowerCase() === user.email.toLowerCase());
      if (localMatch) {
        localMatch.status = 'expired';
      }

      if (isServerSupabaseConfigured && supabaseServer) {
        try {
          await supabaseServer
            .from('profiles')
            .update({ status: 'expired', updated_at: new Date().toISOString() })
            .eq('id', user.id);
        } catch (err) {
          console.warn('Could not persist automatic expiration status:', err);
        }
      }

      // Send deduplicated post-expiration SMS & Email immediately on automatic lockout
      try {
        const { notifySingleExpiredMemberIfNeeded } = await import('@/lib/services/membership-expiry-service');
        await notifySingleExpiredMemberIfNeeded(user);
      } catch (notifyErr) {
        console.warn('Expired lockout notification warning:', notifyErr);
      }
    }
  }

  return user;
}

/**
 * Resolves the authenticated caller strictly from the cryptographically signed HttpOnly
 * `mc_session` cookie (never trusting spoofable `?userId=` or `?adminId=` query params).
 * Always fails closed to least privilege (`anon_client`, `role: 'client'`, `status: 'pending'`).
 */
export async function resolveServerUser(_legacyUserId?: string | null): Promise<User> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionToken(token);
    if (session?.uid) {
      const resolved = await getSessionUser(session.uid);
      if (resolved) {
        return (await enforceAndSyncUserStatus(resolved)) || resolved;
      }
    }
  } catch {
    // Outside request scope or invalid cookie — fail closed
  }

  return {
    id: 'anon_client',
    email: '',
    name: '',
    role: 'client',
    tier: 'none',
    status: 'pending',
    joinedAt: new Date().toISOString(),
  };
}
