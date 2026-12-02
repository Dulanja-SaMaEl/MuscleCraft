import { NextRequest, NextResponse } from 'next/server';
import { AuthService } from '@/lib/services/auth-service';
import {
  supabaseServer,
  isServerSupabaseConfigured,
  persistUserBiometrics,
} from '@/lib/supabase/server';
import { SmsService } from '@/lib/services/sms-service';
import { EmailService } from '@/lib/services/email-service';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { setSessionCookie } from '@/lib/security/session-cookie';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('auth_register', ip, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many registration attempts. Please try again in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }
    const body = await req.json();
    const {
      name,
      email,
      password,
      phone,
      tier,
      packageName,
      packageType,
      gender,
      age,
      heightFt,
      heightIn,
      activityLevel,
      workoutDaysPerWeek,
    } = body;

    const cleanGender = gender === 'male' || gender === 'female' ? gender : undefined;
    const cleanAge =
      age !== undefined && age !== null && age !== '' && !Number.isNaN(Number(age))
        ? Math.min(120, Math.max(10, Math.round(Number(age))))
        : undefined;
    const cleanHeightFt =
      heightFt !== undefined && heightFt !== null && heightFt !== '' && !Number.isNaN(Number(heightFt))
        ? Math.min(8, Math.max(2, Math.floor(Number(heightFt))))
        : undefined;
    const cleanHeightIn =
      heightIn !== undefined && heightIn !== null && heightIn !== '' && !Number.isNaN(Number(heightIn))
        ? Math.min(11.9, Math.max(0, Number(heightIn)))
        : undefined;
    const cleanActivity =
      ['sedentary', 'light', 'moderate', 'very_active', 'extra_active'].includes(activityLevel)
        ? activityLevel
        : undefined;
    const cleanWorkoutDays =
      workoutDaysPerWeek !== undefined &&
      workoutDaysPerWeek !== null &&
      workoutDaysPerWeek !== '' &&
      !Number.isNaN(Number(workoutDaysPerWeek))
        ? Math.min(7, Math.max(0, Math.round(Number(workoutDaysPerWeek))))
        : undefined;

    // 1. Input Validation
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return NextResponse.json(
        { error: 'Please enter your full name (at least 2 characters).' },
        { status: 400 }
      );
    }

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanName = name.trim();
    // Newly registered clients start in 'pending' status with no active package until payment is approved
    const selectedTier = 'none';

    let registeredUser = null;
    let authUserId = `usr_${Date.now()}`;

    // 2. Register in Supabase Cloud (if configured)
    if (isServerSupabaseConfigured && supabaseServer) {
      try {
        // A. Create Supabase Auth User with their chosen password
        const { data: authData, error: authError } = await supabaseServer.auth.admin.createUser({
          email: cleanEmail,
          password: password,
          email_confirm: true,
          user_metadata: {
            name: cleanName,
            role: 'client',
            phone: phone || null,
            tier: selectedTier,
            ...(cleanGender ? { gender: cleanGender } : {}),
            ...(cleanAge !== undefined ? { age: cleanAge } : {}),
            ...(cleanHeightFt !== undefined ? { heightFt: cleanHeightFt } : {}),
            ...(cleanHeightIn !== undefined ? { heightIn: cleanHeightIn } : {}),
            ...(cleanActivity ? { activityLevel: cleanActivity } : {}),
            ...(cleanWorkoutDays !== undefined ? { workoutDaysPerWeek: cleanWorkoutDays } : {}),
          },
        });

        if (authError) {
          if (authError.message?.toLowerCase().includes('already registered') || authError.message?.toLowerCase().includes('unique')) {
            return NextResponse.json(
              { error: 'An account with this email address already exists. Please sign in instead.' },
              { status: 409 }
            );
          }
          return NextResponse.json(
            { error: authError.message || 'Unable to create secure authentication record.' },
            { status: 400 }
          );
        }

        if (!authData?.user?.id) {
          return NextResponse.json(
            { error: 'Authentication provisioning failed. Please try again.' },
            { status: 500 }
          );
        }

        authUserId = authData.user.id;

        // B. Upsert into public.profiles table (portal locked until package is purchased & verified)
        const profilePayload = {
          id: authUserId,
          email: cleanEmail,
          name: cleanName,
          phone: phone ? phone.trim() : null,
          role: 'client',
          tier: selectedTier,
          package_id: null,
          package_name: 'No Active Package (Purchase Required)',
          package_type: packageType || 'sole',
          status: 'pending',
          avatar_url: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
          membership_expires_at: null,
          joined_at: new Date().toISOString(),
        };

        const { data: profileData, error: profileError } = await supabaseServer
          .from('profiles')
          .upsert(profilePayload, { onConflict: 'email' })
          .select()
          .maybeSingle();

        if (!profileError && profileData) {
          // Persist biometrics to native columns (when present) + auth metadata
          await persistUserBiometrics(String(profileData.id), cleanEmail, {
            gender: cleanGender,
            age: cleanAge,
            heightFt: cleanHeightFt,
            heightIn: cleanHeightIn,
            activityLevel: cleanActivity,
            workoutDaysPerWeek: cleanWorkoutDays,
          });

          registeredUser = {
            id: String(profileData.id),
            email: profileData.email,
            name: profileData.name,
            role: profileData.role,
            tier: profileData.tier || 'none',
            packageId: profileData.package_id || undefined,
            packageName: profileData.package_name || 'No Active Package',
            packageType: profileData.package_type || 'sole',
            status: profileData.status || 'pending',
            avatarUrl: profileData.avatar_url,
            membershipExpiresAt: profileData.membership_expires_at || undefined,
            joinedAt: profileData.joined_at,
            phone: profileData.phone,
            gender: cleanGender,
            age: cleanAge,
            heightFt: cleanHeightFt,
            heightIn: cleanHeightIn,
            activityLevel: cleanActivity,
            workoutDaysPerWeek: cleanWorkoutDays,
          };
        }
      } catch (err: any) {
        console.warn('Supabase profile creation error:', err);
      }
    }

    // 3. Fallback / Synchronize with AuthService & Mock DB
    try {
      const localUser = AuthService.registerUser({
        id: authUserId,
        name: cleanName,
        email: cleanEmail,
        password: password,
        phone: phone ? phone.trim() : undefined,
        tier: 'none',
        packageName: 'No Active Package (Purchase Required)',
        packageType: packageType || 'sole',
        status: 'pending',
        gender: cleanGender,
        age: cleanAge,
        heightFt: cleanHeightFt,
        heightIn: cleanHeightIn,
        activityLevel: cleanActivity,
        workoutDaysPerWeek: cleanWorkoutDays,
      });
      if (!registeredUser) {
        registeredUser = localUser;
      }
    } catch (err: any) {
      if (!registeredUser) {
        const isDuplicate = err.message?.toLowerCase().includes('already exists');
        return NextResponse.json({ error: err.message || 'Registration failed' }, { status: isDuplicate ? 409 : 400 });
      }
    }

    // Set password in credentials map for memory caching
    AuthService.setPassword(cleanEmail, password);

    // Automatic Welcome SMS Notification via Text.lk
    if (phone) {
      try {
        await SmsService.notifyWelcomeRegistered({
          phone,
          name: cleanName,
        });
      } catch (smsErr) {
        console.warn('Welcome SMS dispatch warning:', smsErr);
      }
    }

    // Automatic Welcome Email Notification via Resend
    try {
      await EmailService.notifyWelcomeRegistered({
        email: cleanEmail,
        name: cleanName,
      });
    } catch (emailErr) {
      console.warn('Welcome Email dispatch warning:', emailErr);
    }

    const res = NextResponse.json(
      {
        success: true,
        requiresPurchase: true,
        intendedTier: tier || 'sole_3m',
        user: registeredUser,
        message: 'Account created! Please select a membership package and complete your transfer to unlock your portal.',
      },
      { status: 201 }
    );
    if (registeredUser?.id) {
      await setSessionCookie(res, {
        id: registeredUser.id,
        role: registeredUser.role || 'client',
        email: registeredUser.email || cleanEmail,
      });
    }
    return res;
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Server error while processing registration.' },
      { status: 500 }
    );
  }
}
