import { NextRequest, NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import { CoachingService } from '@/lib/services/coaching-service';
import { SaveDietPlanSchema } from '@/lib/validation';
import {
  supabaseServer,
  isServerSupabaseConfigured,
  resolveServerUser,
  isClientPortalActive,
} from '@/lib/supabase/server';
import { db } from '@/lib/db/mock-db';
import { SmsService } from '@/lib/services/sms-service';
import { EmailService } from '@/lib/services/email-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function mapDbDietPlan(data: any) {
  return {
    id: String(data.id),
    userId: String(data.user_id),
    assignedBy: data.assigned_by || '',
    coachName: 'Adeesha Kumarasingha (Head Coach)',
    title: data.title,
    phase: data.phase,
    dailyCalories: Number(data.daily_calories),
    proteinG: Number(data.protein_g),
    carbsG: Number(data.carbs_g),
    fatsG: Number(data.fats_g),
    waterLiters: Number(data.water_liters) || 3.5,
    guidelines: Array.isArray(data.guidelines) ? data.guidelines : [],
    meals: Array.isArray(data.meals) ? data.meals : [],
    updatedAt: data.updated_at || data.created_at || new Date().toISOString(),
  };
}

export async function GET(req: NextRequest) {
  noStore();
  try {
    const { searchParams } = new URL(req.url);
    const rawClientId = searchParams.get('clientId');
    const fetchAll = searchParams.get('all') === 'true';

    const caller = await resolveServerUser();
    if (!caller || caller.id === 'anon_client' || !caller.email) {
      return NextResponse.json({ error: 'Unauthorized: Please sign in first.' }, { status: 401 });
    }

    const isStaff = caller.role === 'admin' || caller.role === 'instructor';

    if (!isStaff && !isClientPortalActive(caller)) {
      return NextResponse.json(
        { error: 'Active membership required to view nutrition plans.', dietPlan: null },
        { status: 403 }
      );
    }

    // Staff list-all mode for Admin Diet Plans Manager
    if (fetchAll) {
      if (!isStaff) {
        return NextResponse.json(
          { error: 'Forbidden: Staff access required to list all diet plans.' },
          { status: 403 }
        );
      }

      let dietPlans: any[] = [];
      if (isServerSupabaseConfigured && supabaseServer) {
        const { data, error } = await supabaseServer
          .from('diet_plans')
          .select('*')
          .order('updated_at', { ascending: false });

        if (!error && data) {
          // Deduplicate by user_id (keep latest updated_at)
          const seen = new Set<string>();
          for (const row of data) {
            const uid = String(row.user_id);
            if (!seen.has(uid)) {
              seen.add(uid);
              dietPlans.push(mapDbDietPlan(row));
            }
          }
        }
      } else {
        dietPlans = db.dietPlans;
      }

      return NextResponse.json({
        dietPlans,
        source: isServerSupabaseConfigured ? 'supabase' : 'cache',
      });
    }

    const clientId = isStaff ? rawClientId || caller.id : caller.id;
    let dietPlan: any = null;

    if (isServerSupabaseConfigured && supabaseServer && clientId) {
      try {
        const { data, error } = await supabaseServer
          .from('diet_plans')
          .select('*')
          .eq('user_id', clientId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!error && data) {
          dietPlan = mapDbDietPlan(data);
        }
      } catch (err) {
        console.warn('Supabase diet plan fetch failed:', err);
      }
    }

    if (!isServerSupabaseConfigured && !dietPlan) {
      dietPlan = CoachingService.getDietPlan(caller, clientId);
    }

    return NextResponse.json({
      dietPlan,
      source: isServerSupabaseConfigured ? 'supabase' : 'cache',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load diet plan.' }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  noStore();
  try {
    const caller = await resolveServerUser();
    if (!caller || caller.id === 'anon_client' || (caller.role !== 'admin' && caller.role !== 'instructor')) {
      return NextResponse.json(
        { error: 'Forbidden: Only coaches and administrators can assign nutrition plans.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const validated = SaveDietPlanSchema.parse({
      ...body,
      dailyCalories: Number(body.dailyCalories),
      proteinG: Number(body.proteinG),
      carbsG: Number(body.carbsG),
      fatsG: Number(body.fatsG),
      waterLiters: Number(body.waterLiters || 3.5),
      guidelines: Array.isArray(body.guidelines)
        ? body.guidelines.map((g: any) => String(g || '').trim()).filter(Boolean)
        : [],
      meals: Array.isArray(body.meals)
        ? body.meals
            .map((m: any) => ({
              meal: String(m?.meal || '').trim(),
              items: String(m?.items || '').trim(),
              macros: String(m?.macros || '').trim(),
            }))
            .filter((m: any) => m.meal && m.items)
        : [],
    });

    const plan = CoachingService.saveDietPlan(caller, validated);
    const nowIso = new Date().toISOString();

    if (isServerSupabaseConfigured && supabaseServer) {
      const dbPayload = {
        user_id: validated.userId,
        assigned_by: caller.id.includes('-') ? caller.id : null,
        title: validated.title,
        phase: validated.phase,
        daily_calories: validated.dailyCalories,
        protein_g: validated.proteinG,
        carbs_g: validated.carbsG,
        fats_g: validated.fatsG,
        water_liters: validated.waterLiters || 3.5,
        guidelines: validated.guidelines,
        meals: validated.meals,
        updated_at: nowIso,
      };

      // Safe select -> update/insert (does NOT require a UNIQUE constraint on user_id)
      const { data: existingRows, error: findErr } = await supabaseServer
        .from('diet_plans')
        .select('id')
        .eq('user_id', validated.userId)
        .order('updated_at', { ascending: false })
        .limit(1);

      if (findErr) {
        return NextResponse.json(
          { error: `Database lookup failed: ${findErr.message}` },
          { status: 500 }
        );
      }

      if (existingRows && existingRows.length > 0) {
        const { data: updatedRow, error: updErr } = await supabaseServer
          .from('diet_plans')
          .update(dbPayload)
          .eq('id', existingRows[0].id)
          .select('*')
          .single();

        if (updErr) {
          return NextResponse.json(
            { error: `Failed to update diet plan: ${updErr.message}` },
            { status: 400 }
          );
        }
        if (updatedRow) {
          Object.assign(plan, mapDbDietPlan(updatedRow));
        }
      } else {
        const { data: insertedRow, error: insErr } = await supabaseServer
          .from('diet_plans')
          .insert({ ...dbPayload, created_at: nowIso })
          .select('*')
          .single();

        if (insErr) {
          return NextResponse.json(
            { error: `Failed to save diet plan: ${insErr.message}` },
            { status: 400 }
          );
        }
        if (insertedRow) {
          Object.assign(plan, mapDbDietPlan(insertedRow));
        }
      }

      // Record audit trail
      try {
        await supabaseServer.from('audit_logs').insert({
          actor_id: caller.id.includes('-') ? caller.id : null,
          actor_email: caller.email || 'musclecraftlk@gmail.com',
          action: 'DIET_PLAN_ASSIGNED',
          target_type: 'diet_plan',
          target_id: validated.userId,
          details: `Assigned diet plan "${validated.title}" (${validated.dailyCalories} kcal | ${validated.proteinG}g P / ${validated.carbsG}g C / ${validated.fatsG}g F) to member ${validated.userId}.`,
        });
      } catch (_) {}

      // Optional client notification via Email & SMS
      if (body.notifyClient !== false) {
        try {
          const { data: athlete } = await supabaseServer
            .from('profiles')
            .select('name, email, phone')
            .eq('id', validated.userId)
            .maybeSingle();

          if (athlete?.email) {
            await EmailService.sendBroadcastEmail({
              recipients: [athlete.email],
              title: `Your Personalized Diet Plan Is Live: ${validated.title}`,
              body: `Hi ${athlete.name || 'Athlete'},\n\nCoach Adeesha has assigned your updated Nutrition & Macro Protocol (${validated.phase}).\n\nDaily Target: ${validated.dailyCalories} kcal | Protein: ${validated.proteinG}g | Carbs: ${validated.carbsG}g | Fats: ${validated.fatsG}g | Hydration: ${validated.waterLiters}L.\n\nSign in to your MuscleCraft Client Portal -> Nutrition & Macro Protocol tab to view your full meal schedule and guidelines.`,
              priority: 'high',
            });
          }
          if (athlete?.phone) {
            await SmsService.sendSms({
              to: athlete.phone,
              message: `MuscleCraft: Hi ${athlete.name || 'Athlete'}, Coach Adeesha has updated your custom Diet Plan (${validated.dailyCalories} kcal/day). View your meal schedule now at https://www.musclecraftlk.com/client`,
            });
          }
        } catch (notifyErr) {
          console.warn('Diet plan client notification warning:', notifyErr);
        }
      }
    }

    return NextResponse.json({
      success: true,
      dietPlan: plan,
      message: `Diet plan "${validated.title}" saved and delivered to the client portal.`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to save diet plan.' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  noStore();
  try {
    const caller = await resolveServerUser();
    if (!caller || caller.id === 'anon_client' || (caller.role !== 'admin' && caller.role !== 'instructor')) {
      return NextResponse.json(
        { error: 'Forbidden: Only coaches and administrators can delete nutrition plans.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const clientId = searchParams.get('clientId');
    if (!clientId) {
      return NextResponse.json({ error: 'Missing clientId parameter.' }, { status: 400 });
    }

    if (isServerSupabaseConfigured && supabaseServer) {
      const { error } = await supabaseServer.from('diet_plans').delete().eq('user_id', clientId);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      try {
        await supabaseServer.from('audit_logs').insert({
          actor_id: caller.id.includes('-') ? caller.id : null,
          actor_email: caller.email || 'musclecraftlk@gmail.com',
          action: 'DIET_PLAN_REMOVED',
          target_type: 'diet_plan',
          target_id: clientId,
          details: `Removed assigned diet plan for member ${clientId}.`,
        });
      } catch (_) {}
    }

    const idx = db.dietPlans.findIndex((d) => d.userId === clientId);
    if (idx >= 0) db.dietPlans.splice(idx, 1);

    return NextResponse.json({ success: true, message: 'Diet plan removed.' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to remove diet plan.' }, { status: 400 });
  }
}
