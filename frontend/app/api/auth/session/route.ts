import { NextRequest, NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import { AuthService } from '@/lib/services/auth-service';
import {
  supabaseServer,
  isServerSupabaseConfigured,
  getSessionUser,
  enforceAndSyncUserStatus,
  findAuthUserByEmail,
  findProfileByPhone,
  verifySupabaseCredentials,
} from '@/lib/supabase/server';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import {
  clearSessionCookie,
  getSessionFromRequest,
  setSessionCookie,
} from '@/lib/security/session-cookie';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ADMIN_ALIASES = new Set(['admin', 'owner', 'adeesha', 'coach', 'owner@musclecraft.lk']);

export async function GET(req: NextRequest) {
  noStore();
  // Strictly resolve current session from the signed HttpOnly cookie only
  const session = await getSessionFromRequest(req);
  let user = session?.uid ? await getSessionUser(session.uid) : null;

  if (user) {
    user = await enforceAndSyncUserStatus(user);
    // Immediately invalidate session if account was suspended/banned
    if (user && user.status === 'suspended') {
      const res = NextResponse.json({
        user: null,
        availablePersonas: [],
        source: isServerSupabaseConfigured ? 'supabase' : 'mock',
      });
      clearSessionCookie(res);
      return res;
    }
  }

  const res = NextResponse.json({
    user,
    availablePersonas: [],
    source: isServerSupabaseConfigured ? 'supabase' : 'mock',
  });

  // Refresh signed cookie if user's role changed in DB (e.g., promoted/demoted)
  if (user && session && user.role !== session.role) {
    await setSessionCookie(res, { id: user.id, role: user.role, email: user.email });
  } else if (!user && session) {
    clearSessionCookie(res);
  }

  return res;
}

export async function DELETE() {
  noStore();
  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('auth_login', ip, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many sign-in attempts. Please wait ${rate.retryAfterSeconds}s and try again.` },
        { status: 429 }
      );
    }
    const body = await req.json();
    const { email, identifier, password, personaId } = body;

    if (personaId) {
      return NextResponse.json(
        { error: 'Passwordless account switching is disabled in production.' },
        { status: 403 }
      );
    }

    const rawInput = typeof identifier === 'string' && identifier.trim() ? identifier : email;

    if (!rawInput || typeof rawInput !== 'string' || !password || typeof password !== 'string' || password.length === 0) {
      return NextResponse.json(
        { error: 'Email or mobile number and password are required.' },
        { status: 400 }
      );
    }

    const rawCleanInput = rawInput.trim();
    const lowerCleanInput = rawCleanInput.toLowerCase();
    let targetEmail = lowerCleanInput;

    if (ADMIN_ALIASES.has(lowerCleanInput) || lowerCleanInput.startsWith('admin@')) {
      targetEmail = 'musclecraftlk@gmail.com';
    } else if (!rawCleanInput.includes('@')) {
      // Mobile number login path: resolve phone number to the member's canonical email
      const { profile: phoneProfile, ambiguousCount } = await findProfileByPhone(rawCleanInput);
      if (ambiguousCount > 1) {
        return NextResponse.json(
          {
            error:
              'Multiple accounts are registered with this mobile number. Please sign in using your email address instead.',
          },
          { status: 409 }
        );
      }
      if (!phoneProfile?.email) {
        return NextResponse.json(
          { error: 'Invalid mobile number or password.' },
          { status: 401 }
        );
      }
      targetEmail = phoneProfile.email.toLowerCase().trim();
    }

    let user = null;

    if (isServerSupabaseConfigured && supabaseServer) {
      // 1. Check whether the email already owns a Supabase Auth credential record
      const existingAuthUser = await findAuthUserByEmail(targetEmail);

      if (existingAuthUser) {
        // Strict Supabase Auth verification with isolated client - ZERO fallback on mismatch
        const { user: verifiedAuth } = await verifySupabaseCredentials(targetEmail, password);
        if (!verifiedAuth) {
          return NextResponse.json(
            { error: 'Invalid email or password.' },
            { status: 401 }
          );
        }
        user = await getSessionUser(targetEmail);
      } else {
        // Legacy seeded profile not yet provisioned in auth.users: strictly verify known credentials
        const localValid = AuthService.verifyPassword(targetEmail, password);
        if (!localValid) {
          return NextResponse.json(
            { error: 'Invalid email or password.' },
            { status: 401 }
          );
        }

        user = await getSessionUser(targetEmail);
        if (user) {
          // Auto-provision into Supabase Auth now that the seeded credential was strictly verified
          try {
            await supabaseServer.auth.admin.createUser({
              email: targetEmail,
              password,
              email_confirm: true,
              user_metadata: {
                name: user.name,
                role: user.role,
              },
            });
          } catch {
            // Safe to ignore if already created concurrently
          }
        }
      }
    } else {
      // Pure local/mock fallback mode (strict password required)
      const authRes = AuthService.authenticate(targetEmail, password);
      if (authRes.error || !authRes.user) {
        return NextResponse.json(
          { error: authRes.error || 'Invalid email or password.' },
          { status: 401 }
        );
      }
      user = authRes.user;
    }

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    user = await enforceAndSyncUserStatus(user);

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid credentials.' },
        { status: 401 }
      );
    }

    // Block banned/suspended users immediately at authentication boundary
    if (user.status === 'suspended') {
      return NextResponse.json(
        {
          error: 'Your MuscleCraft account has been suspended/banned by the administrator. Please contact Coach Adeesha for assistance.',
          code: 'ACCOUNT_SUSPENDED',
        },
        { status: 403 }
      );
    }

    const res = NextResponse.json({
      success: true,
      user,
      source: isServerSupabaseConfigured ? 'supabase' : 'mock',
    });
    await setSessionCookie(res, { id: user.id, role: user.role, email: user.email });
    return res;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Authentication error' }, { status: 500 });
  }
}
