import { NextRequest, NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import { UpdateBiometricsSchema } from '@/lib/validation';
import {
  getSessionUser,
  persistUserBiometrics,
  resolveServerUser,
} from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Self-service biometric update endpoint for signed-in athletes.
 * Clients can update ONLY their own gender, age, height (ft/in), activityLevel, and workoutDaysPerWeek.
 * Admin-controlled fields (monthlyWeightLossKg, tier, status, role) are never accepted here.
 */
export async function PATCH(req: NextRequest) {
  noStore();
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const caller = await resolveServerUser(userId);

    if (!caller || !caller.id || caller.id === 'anon_client' || !caller.email) {
      return NextResponse.json(
        { error: 'Unauthorized: Please sign in to update your profile.' },
        { status: 401 }
      );
    }

    if (caller.status === 'suspended') {
      return NextResponse.json(
        { error: 'Account suspended. Contact Coach Adeesha for assistance.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = UpdateBiometricsSchema.safeParse({
      gender: body.gender === '' ? null : body.gender,
      age:
        body.age === '' || body.age === null || body.age === undefined
          ? body.age === '' ? null : body.age
          : Number(body.age),
      heightFt:
        body.heightFt === '' || body.heightFt === null || body.heightFt === undefined
          ? body.heightFt === '' ? null : body.heightFt
          : Number(body.heightFt),
      heightIn:
        body.heightIn === '' || body.heightIn === null || body.heightIn === undefined
          ? body.heightIn === '' ? null : body.heightIn
          : Number(body.heightIn),
      activityLevel: body.activityLevel === '' ? null : body.activityLevel,
      workoutDaysPerWeek:
        body.workoutDaysPerWeek === '' ||
        body.workoutDaysPerWeek === null ||
        body.workoutDaysPerWeek === undefined
          ? body.workoutDaysPerWeek === '' ? null : body.workoutDaysPerWeek
          : Number(body.workoutDaysPerWeek),
    });

    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return NextResponse.json({ error: msg || 'Invalid biometric values.' }, { status: 400 });
    }

    await persistUserBiometrics(caller.id, caller.email, parsed.data);

    const updatedUser = (await getSessionUser(caller.id)) || {
      ...caller,
      ...(parsed.data.gender !== undefined ? { gender: parsed.data.gender || undefined } : {}),
      ...(parsed.data.age !== undefined ? { age: parsed.data.age ?? undefined } : {}),
      ...(parsed.data.heightFt !== undefined ? { heightFt: parsed.data.heightFt ?? undefined } : {}),
      ...(parsed.data.heightIn !== undefined ? { heightIn: parsed.data.heightIn ?? undefined } : {}),
      ...(parsed.data.activityLevel !== undefined
        ? { activityLevel: parsed.data.activityLevel || undefined }
        : {}),
      ...(parsed.data.workoutDaysPerWeek !== undefined
        ? { workoutDaysPerWeek: parsed.data.workoutDaysPerWeek ?? undefined }
        : {}),
    };

    return NextResponse.json({
      success: true,
      user: updatedUser,
      message: 'Biometrics & activity profile updated successfully.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update profile biometrics.' },
      { status: 500 }
    );
  }
}
