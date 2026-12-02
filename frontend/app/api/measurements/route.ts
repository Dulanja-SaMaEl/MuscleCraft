import { NextRequest, NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import { CoachingService } from '@/lib/services/coaching-service';
import { AddMeasurementSchema } from '@/lib/validation';
import {
  supabaseServer,
  isServerSupabaseConfigured,
  getSessionUser,
  resolveServerUser,
  isClientPortalActive,
  persistUserBiometrics,
} from '@/lib/supabase/server';
import { db } from '@/lib/db/mock-db';
import { SmsService } from '@/lib/services/sms-service';
import { EmailService } from '@/lib/services/email-service';
import {
  calculateBMI,
  decodeMeasurementNotes,
  encodeMeasurementNotesWithMeta,
} from '@/lib/utils/fitness-metrics';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function mapDbMeasurementRow(m: any, profileMap?: Map<string, any>) {
  const decoded = decodeMeasurementNotes(m.notes);
  const prof = profileMap?.get(String(m.user_id));
  const neckIn =
    m.neck_in !== null && m.neck_in !== undefined && m.neck_in !== ''
      ? Number(m.neck_in)
      : decoded.neckIn;
  const bmi =
    m.bmi !== null && m.bmi !== undefined && m.bmi !== ''
      ? Number(m.bmi)
      : decoded.bmi;

  return {
    id: String(m.id),
    userId: String(m.user_id),
    weekNumber: m.week_number,
    date: m.date,
    weightKg: Number(m.weight_kg),
    bodyFatPercentage: m.body_fat_percentage ? Number(m.body_fat_percentage) : undefined,
    chestCm: m.chest_cm ? Number(m.chest_cm) : undefined,
    waistCm: m.waist_cm ? Number(m.waist_cm) : undefined,
    hipsCm: m.hips_cm ? Number(m.hips_cm) : undefined,
    armsCm: m.arms_cm ? Number(m.arms_cm) : undefined,
    thighsCm: m.thighs_cm ? Number(m.thighs_cm) : undefined,
    neckIn,
    bmi,
    notes: decoded.notes,
    coachFeedback: m.coach_feedback || '',
    ...(prof
      ? {
          userName: prof.name || undefined,
          userTier: prof.package_name || prof.tier || undefined,
          userEmail: prof.email || undefined,
          avatarUrl: prof.avatar_url || undefined,
        }
      : {}),
  };
}

export async function GET(req: NextRequest) {
  noStore();
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const rawClientId = searchParams.get('clientId') || userId;

    const caller = await resolveServerUser(userId);
    if (caller.role === 'client' && !isClientPortalActive(caller)) {
      return NextResponse.json(
        { error: 'Active membership required to view body analytics.', measurements: [] },
        { status: 403 }
      );
    }

    let measurements: any[] = [];
    const clientId = caller.role === 'client' ? caller.id : rawClientId;

    if (isServerSupabaseConfigured && supabaseServer) {
      try {
        let query = supabaseServer
          .from('body_measurements')
          .select('*')
          .order('week_number', { ascending: true });

        if (clientId && clientId !== 'all' && searchParams.get('all') !== 'true') {
          query = query.eq('user_id', clientId);
        }
        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          // Enrich each submission with the member's real profile name, email, tier & avatar
          const userIds = Array.from(new Set(data.map((m: any) => String(m.user_id)).filter(Boolean)));
          const profileMap = new Map<string, any>();
          if (userIds.length > 0) {
            const { data: profRows } = await supabaseServer
              .from('profiles')
              .select('id, name, email, tier, package_name, avatar_url')
              .in('id', userIds);
            if (profRows) {
              for (const p of profRows) {
                profileMap.set(String(p.id), p);
              }
            }
          }

          measurements = data.map((m: any) => mapDbMeasurementRow(m, profileMap));
        }
      } catch (sbErr) {
        console.warn('Supabase measurements fetch failed, using local cache:', sbErr);
      }
    }

    // Fallback to local memory mock ONLY if Supabase is not configured
    if (!isServerSupabaseConfigured && measurements.length === 0) {
      const isMockClient = clientId === 'usr_client_90' || !clientId || clientId === 'all';
      if (isMockClient) {
        const safeCaller = caller;
        const mockMeasurements =
          clientId === 'all' || searchParams.get('all') === 'true'
            ? CoachingService.getAllClientMeasurements(safeCaller)
            : CoachingService.getMeasurements(safeCaller, clientId || 'all');
        if (mockMeasurements && mockMeasurements.length > 0) {
          measurements = mockMeasurements;
        }
      }
    }

    return NextResponse.json({
      measurements,
      source: isServerSupabaseConfigured ? 'supabase' : 'cache',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const caller = await resolveServerUser(userId);

    if (caller.role !== 'admin' && caller.role !== 'instructor') {
      return NextResponse.json({ error: 'Forbidden: Only coaches and administrators can modify check-ins.' }, { status: 403 });
    }

    const body = await req.json();
    const {
      measurementId,
      feedback,
      coachFeedback,
      weightKg,
      bodyFatPercentage,
      waistCm,
      chestCm,
      armsCm,
      neckIn,
      bmi,
      notes,
      date,
      weekNumber,
    } = body;

    const resolvedFeedback = feedback !== undefined ? feedback : coachFeedback;

    if (!measurementId) {
      return NextResponse.json({ error: 'Missing measurementId' }, { status: 400 });
    }

    let updated: any = null;
    if (resolvedFeedback !== undefined) {
      try {
        updated = CoachingService.addCoachFeedback(caller, measurementId, resolvedFeedback);
      } catch (e) {}
    }

    if (isServerSupabaseConfigured && supabaseServer) {
      try {
        // Fetch current row first so we preserve existing neck/bmi metadata if only feedback or weight changes
        const { data: existingRow } = await supabaseServer
          .from('body_measurements')
          .select('*')
          .eq('id', measurementId)
          .maybeSingle();

        const existingDecoded = decodeMeasurementNotes(existingRow?.notes);
        const nextCleanNotes = notes !== undefined ? String(notes) : existingDecoded.notes;
        const nextNeck =
          neckIn !== undefined
            ? neckIn === null || neckIn === ''
              ? null
              : Number(neckIn)
            : existingRow?.neck_in != null
            ? Number(existingRow.neck_in)
            : existingDecoded.neckIn ?? null;
        const nextBmi =
          bmi !== undefined
            ? bmi === null || bmi === ''
              ? null
              : Number(bmi)
            : existingRow?.bmi != null
            ? Number(existingRow.bmi)
            : existingDecoded.bmi ?? null;

        const baseUpdateData: Record<string, any> = {};
        if (resolvedFeedback !== undefined) {
          baseUpdateData.coach_feedback = resolvedFeedback;
          baseUpdateData.feedback_at = new Date().toISOString();
        }
        if (weightKg !== undefined && weightKg !== '') baseUpdateData.weight_kg = Number(weightKg);
        if (bodyFatPercentage !== undefined) {
          baseUpdateData.body_fat_percentage =
            bodyFatPercentage === null || bodyFatPercentage === '' ? null : Number(bodyFatPercentage);
        }
        if (waistCm !== undefined) {
          baseUpdateData.waist_cm = waistCm === null || waistCm === '' ? null : Number(waistCm);
        }
        if (chestCm !== undefined) {
          baseUpdateData.chest_cm = chestCm === null || chestCm === '' ? null : Number(chestCm);
        }
        if (armsCm !== undefined) {
          baseUpdateData.arms_cm = armsCm === null || armsCm === '' ? null : Number(armsCm);
        }
        if (date) baseUpdateData.date = date;
        if (weekNumber !== undefined && weekNumber !== '') baseUpdateData.week_number = Number(weekNumber);

        // Try native neck_in / bmi columns first; gracefully fall back to clean metadata footer in notes if SQL columns aren't created yet
        const fullUpdateData: Record<string, any> = {
          ...baseUpdateData,
          ...(notes !== undefined ? { notes: nextCleanNotes } : {}),
          ...(neckIn !== undefined ? { neck_in: nextNeck } : {}),
          ...(bmi !== undefined ? { bmi: nextBmi } : {}),
        };

        let { data: sbUpdated, error: sbErr } = await supabaseServer
          .from('body_measurements')
          .update(fullUpdateData)
          .eq('id', measurementId)
          .select()
          .maybeSingle();

        if (
          sbErr &&
          (sbErr.code === 'PGRST204' || String(sbErr.message || '').toLowerCase().includes('column'))
        ) {
          const fallbackUpdateData: Record<string, any> = {
            ...baseUpdateData,
            notes: encodeMeasurementNotesWithMeta(nextCleanNotes, { neckIn: nextNeck, bmi: nextBmi }),
          };
          const retry = await supabaseServer
            .from('body_measurements')
            .update(fallbackUpdateData)
            .eq('id', measurementId)
            .select()
            .maybeSingle();
          sbUpdated = retry.data;
          sbErr = retry.error;
        }

        if (sbErr) {
          console.warn('Supabase measurement update failed:', sbErr);
        } else if (sbUpdated) {
          updated = mapDbMeasurementRow(sbUpdated);
        }
      } catch (err) {
        console.warn('Supabase measurement update exception:', err);
      }
    }

    if (updated?.userId && resolvedFeedback && typeof resolvedFeedback === 'string' && resolvedFeedback.trim().length > 0) {
      try {
        let athletePhone: string | null = null;
        let athleteEmail: string | null = null;
        let athleteName = 'Athlete';

        if (isServerSupabaseConfigured && supabaseServer) {
          const { data: athleteProf } = await supabaseServer
            .from('profiles')
            .select('name, email, phone')
            .eq('id', updated.userId)
            .maybeSingle();

          if (athleteProf) {
            athletePhone = athleteProf.phone || null;
            athleteEmail = athleteProf.email || null;
            athleteName = athleteProf.name || athleteName;
          }
        }

        if (!athletePhone || !athleteEmail) {
          const localUser = db.users.find((u) => u.id === updated.userId);
          if (localUser) {
            athletePhone = athletePhone || localUser.phone || null;
            athleteEmail = athleteEmail || localUser.email || null;
            athleteName = localUser.name || athleteName;
          }
        }

        if (athletePhone) {
          await SmsService.notifyCoachFeedback({
            phone: athletePhone,
            name: athleteName,
            weekNumber: updated.weekNumber || 1,
          });
        }
        if (athleteEmail) {
          await EmailService.notifyCoachFeedback({
            email: athleteEmail,
            name: athleteName,
            weekNumber: updated.weekNumber || 1,
            feedback: resolvedFeedback.trim(),
          });
        }
      } catch (notifyErr) {
        console.warn('Coach feedback notification error:', notifyErr);
      }
    }

    return NextResponse.json({ success: true, measurement: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const urlUserId = searchParams.get('userId');
    const body = await req.json();
    const validated = AddMeasurementSchema.parse(body);

    const caller = await resolveServerUser(urlUserId || body.userId);
    const targetUserId = caller.role === 'client' ? caller.id : (body.userId || caller.id);
    if (!targetUserId || targetUserId === 'anon_client') {
      return NextResponse.json({ error: 'Unauthorized: Please sign in to log measurements.' }, { status: 401 });
    }
    if (caller.role === 'client' && !isClientPortalActive(caller)) {
      return NextResponse.json({ error: 'Active membership required to log body analytics.' }, { status: 403 });
    }

    const resolvedTarget = await getSessionUser(targetUserId);
    const safeUser: any =
      resolvedTarget ||
      caller ||
      ({
        id: targetUserId,
        name: 'Athlete',
        role: 'client',
        email: 'athlete@musclecraft.lk',
      } as any);

    // If height (ft/in) was supplied with this check-in, update the member's profile height too
    const effHeightFt = validated.heightFt ?? safeUser.heightFt;
    const effHeightIn = validated.heightIn ?? safeUser.heightIn ?? 0;
    if (validated.heightFt !== undefined) {
      await persistUserBiometrics(targetUserId, safeUser.email, {
        heightFt: validated.heightFt,
        heightIn: validated.heightIn ?? 0,
      });
    }

    const computedBmi =
      validated.bmi ??
      calculateBMI(validated.weightKg, effHeightFt, effHeightIn)?.bmi;

    const newMeasurement = CoachingService.addMeasurement(caller.role === 'client' ? caller : safeUser, {
      ...validated,
      bmi: computedBmi,
      userId: targetUserId,
    });

    if (isServerSupabaseConfigured && supabaseServer) {
      try {
        const baseInsert = {
          user_id: targetUserId,
          week_number: validated.weekNumber,
          date: validated.date,
          weight_kg: validated.weightKg,
          body_fat_percentage: validated.bodyFatPercentage || null,
          chest_cm: validated.chestCm || null,
          waist_cm: validated.waistCm || null,
          arms_cm: validated.armsCm || null,
          coach_feedback: body.coachFeedback || '',
          feedback_at: body.coachFeedback ? new Date().toISOString() : null,
          created_at: new Date().toISOString(),
        };

        let { data: inserted, error: sbErr } = await supabaseServer
          .from('body_measurements')
          .insert({
            ...baseInsert,
            neck_in: validated.neckIn || null,
            bmi: computedBmi || null,
            notes: validated.notes || '',
          })
          .select()
          .maybeSingle();

        if (
          sbErr &&
          (sbErr.code === 'PGRST204' || String(sbErr.message || '').toLowerCase().includes('column'))
        ) {
          const retry = await supabaseServer
            .from('body_measurements')
            .insert({
              ...baseInsert,
              notes: encodeMeasurementNotesWithMeta(validated.notes || '', {
                neckIn: validated.neckIn ?? null,
                bmi: computedBmi ?? null,
              }),
            })
            .select()
            .maybeSingle();
          inserted = retry.data;
          sbErr = retry.error;
        }

        if (sbErr) {
          console.error('Supabase measurement insert error:', sbErr);
        } else if (inserted) {
          newMeasurement.id = String(inserted.id);
        }
      } catch (err) {
        console.error('Supabase measurement insert exception:', err);
      }
    }

    return NextResponse.json({ success: true, measurement: newMeasurement }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Validation failed' },
      { status: 400 }
    );
  }
}
