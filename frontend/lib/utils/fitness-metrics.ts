export type Gender = 'male' | 'female';

export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'very_active'
  | 'extra_active';

export interface ActivityOption {
  value: ActivityLevel;
  label: string;
  shortLabel: string;
  description: string;
  multiplier: number;
  suggestedDays: string;
}

export const ACTIVITY_LEVEL_OPTIONS: ActivityOption[] = [
  {
    value: 'sedentary',
    label: 'Sedentary (Little or No Exercise)',
    shortLabel: 'Sedentary',
    description: 'Desk job with minimal daily walking or structured training',
    multiplier: 1.2,
    suggestedDays: '0–1 days/wk',
  },
  {
    value: 'light',
    label: 'Lightly Active (1–3 Days/Week)',
    shortLabel: 'Lightly Active',
    description: 'Light gym workouts or active daily routine 1–3 days/week',
    multiplier: 1.375,
    suggestedDays: '1–3 days/wk',
  },
  {
    value: 'moderate',
    label: 'Moderately Active (3–5 Days/Week)',
    shortLabel: 'Moderately Active',
    description: 'Structured strength or cardio workouts 3–5 days/week',
    multiplier: 1.55,
    suggestedDays: '3–5 days/wk',
  },
  {
    value: 'very_active',
    label: 'Very Active (6–7 Days/Week)',
    shortLabel: 'Very Active',
    description: 'Intense training sessions 6–7 days/week',
    multiplier: 1.725,
    suggestedDays: '6–7 days/wk',
  },
  {
    value: 'extra_active',
    label: 'Extra Active (Athlete / Physical Job)',
    shortLabel: 'Extra Active',
    description: 'Physically demanding work plus intense daily training',
    multiplier: 1.9,
    suggestedDays: '7+ sessions/wk',
  },
];

export function getActivityOption(level?: string | null): ActivityOption | null {
  if (!level) return null;
  return ACTIVITY_LEVEL_OPTIONS.find((o) => o.value === level) || null;
}

export function suggestActivityLevelFromDays(days?: number | null): ActivityLevel {
  if (days === null || days === undefined || Number.isNaN(days) || days <= 0) return 'sedentary';
  if (days <= 2) return 'light';
  if (days <= 5) return 'moderate';
  return 'very_active';
}

export function heightToTotalInches(
  heightFt?: number | null,
  heightIn?: number | null
): number | null {
  if (heightFt === null || heightFt === undefined || Number.isNaN(Number(heightFt))) return null;
  const ft = Number(heightFt);
  const inches = heightIn !== null && heightIn !== undefined && !Number.isNaN(Number(heightIn))
    ? Number(heightIn)
    : 0;
  if (ft < 2 || ft > 8 || inches < 0 || inches >= 12) return null;
  return ft * 12 + inches;
}

export function heightToCm(
  heightFt?: number | null,
  heightIn?: number | null
): number | null {
  const totalIn = heightToTotalInches(heightFt, heightIn);
  if (!totalIn) return null;
  return Number((totalIn * 2.54).toFixed(1));
}

export function heightToMeters(
  heightFt?: number | null,
  heightIn?: number | null
): number | null {
  const totalIn = heightToTotalInches(heightFt, heightIn);
  if (!totalIn) return null;
  return totalIn * 0.0254;
}

export function formatHeight(
  heightFt?: number | null,
  heightIn?: number | null
): string {
  const totalIn = heightToTotalInches(heightFt, heightIn);
  if (!totalIn) return 'Not set';
  const ft = Math.floor(Number(heightFt));
  const inches = heightIn !== null && heightIn !== undefined && !Number.isNaN(Number(heightIn))
    ? Number(heightIn)
    : 0;
  const inStr = Number.isInteger(inches) ? String(inches) : inches.toFixed(1);
  return `${ft}' ${inStr}"`;
}

export interface BmiResult {
  bmi: number;
  category: 'Underweight' | 'Normal' | 'Overweight' | 'Obese';
  badgeClass: string;
  textClass: string;
}

export function calculateBMI(
  weightKg?: number | null,
  heightFt?: number | null,
  heightIn?: number | null
): BmiResult | null {
  if (!weightKg || Number.isNaN(Number(weightKg)) || Number(weightKg) <= 0) return null;
  const meters = heightToMeters(heightFt, heightIn);
  if (!meters || meters <= 0) return null;

  const bmi = Number((Number(weightKg) / (meters * meters)).toFixed(1));
  if (bmi < 18.5) {
    return {
      bmi,
      category: 'Underweight',
      badgeClass: 'bg-sky-950/70 text-sky-300 border-sky-600/40',
      textClass: 'text-sky-300',
    };
  }
  if (bmi < 25) {
    return {
      bmi,
      category: 'Normal',
      badgeClass: 'bg-emerald-950/70 text-emerald-300 border-emerald-600/40',
      textClass: 'text-emerald-400',
    };
  }
  if (bmi < 30) {
    return {
      bmi,
      category: 'Overweight',
      badgeClass: 'bg-amber-950/70 text-amber-300 border-amber-600/40',
      textClass: 'text-amber-300',
    };
  }
  return {
    bmi,
    category: 'Obese',
    badgeClass: 'bg-rose-950/70 text-rose-300 border-rose-600/40',
    textClass: 'text-rose-400',
  };
}

/**
 * Optional US Navy Body Fat % estimate (male: waist & neck & height; female: requires hips too).
 */
export function estimateNavyBodyFat(params: {
  gender?: Gender | null;
  waistIn?: number | null;
  neckIn?: number | null;
  hipsIn?: number | null;
  heightFt?: number | null;
  heightIn?: number | null;
}): number | null {
  const { gender, waistIn, neckIn, hipsIn, heightFt, heightIn } = params;
  const totalHeightIn = heightToTotalInches(heightFt, heightIn);
  if (!gender || !totalHeightIn || !waistIn || !neckIn) return null;
  const w = Number(waistIn);
  const n = Number(neckIn);
  if (Number.isNaN(w) || Number.isNaN(n) || w <= 0 || n <= 0) return null;

  if (gender === 'male') {
    if (w <= n) return null;
    const bf = 86.01 * Math.log10(w - n) - 70.041 * Math.log10(totalHeightIn) + 36.76;
    if (!Number.isFinite(bf) || bf < 2 || bf > 65) return null;
    return Number(bf.toFixed(1));
  }

  if (gender === 'female' && hipsIn && Number(hipsIn) > 0) {
    const h = Number(hipsIn);
    if (w + h <= n) return null;
    const bf = 163.205 * Math.log10(w + h - n) - 97.684 * Math.log10(totalHeightIn) - 78.387;
    if (!Number.isFinite(bf) || bf < 5 || bf > 65) return null;
    return Number(bf.toFixed(1));
  }

  return null;
}

export interface CaloriePlanResult {
  bmi: BmiResult | null;
  bmr: number | null;
  tdee: number | null;
  dailyDeficit: number;
  rawDailyCalories: number | null;
  recommendedDailyCalories: number | null;
  safetyFloor: number | null;
  belowSafetyFloor: boolean;
  monthlyWeightLossKg: number;
  activityOption: ActivityOption | null;
  missingFields: string[];
}

/**
 * Mifflin-St Jeor BMR -> TDEE -> Monthly Weight Loss Target (7,700 kcal/kg / 30 days).
 */
export function calculateCaloriePlan(params: {
  gender?: Gender | null;
  age?: number | null;
  weightKg?: number | null;
  heightFt?: number | null;
  heightIn?: number | null;
  activityLevel?: ActivityLevel | null;
  workoutDaysPerWeek?: number | null;
  monthlyWeightLossKg?: number | null;
}): CaloriePlanResult {
  const {
    gender,
    age,
    weightKg,
    heightFt,
    heightIn,
    activityLevel,
    workoutDaysPerWeek,
    monthlyWeightLossKg,
  } = params;

  const missingFields: string[] = [];
  if (!gender) missingFields.push('Gender');
  if (!age || Number(age) < 10) missingFields.push('Age');
  if (!weightKg || Number(weightKg) <= 0) missingFields.push('Current Weight');
  const heightCm = heightToCm(heightFt, heightIn);
  if (!heightCm) missingFields.push('Height');

  const effectiveActivity: ActivityLevel | null =
    activityLevel ||
    (workoutDaysPerWeek !== null && workoutDaysPerWeek !== undefined
      ? suggestActivityLevelFromDays(workoutDaysPerWeek)
      : null);
  const activityOption = getActivityOption(effectiveActivity);
  if (!activityOption) missingFields.push('Activity Level');

  const bmi = calculateBMI(weightKg, heightFt, heightIn);
  const monthlyLoss =
    monthlyWeightLossKg !== null &&
    monthlyWeightLossKg !== undefined &&
    !Number.isNaN(Number(monthlyWeightLossKg))
      ? Number(monthlyWeightLossKg)
      : 0;
  const dailyDeficit = Math.round((monthlyLoss * 7700) / 30);

  if (missingFields.length > 0 || !gender || !age || !weightKg || !heightCm || !activityOption) {
    return {
      bmi,
      bmr: null,
      tdee: null,
      dailyDeficit,
      rawDailyCalories: null,
      recommendedDailyCalories: null,
      safetyFloor: gender === 'female' ? 1200 : gender === 'male' ? 1500 : null,
      belowSafetyFloor: false,
      monthlyWeightLossKg: monthlyLoss,
      activityOption,
      missingFields,
    };
  }

  const base = 10 * Number(weightKg) + 6.25 * heightCm - 5 * Number(age);
  const bmr = Math.round(gender === 'male' ? base + 5 : base - 161);
  const tdee = Math.round(bmr * activityOption.multiplier);
  const rawDailyCalories = Math.round(tdee - dailyDeficit);
  const safetyFloor = gender === 'female' ? 1200 : 1500;
  const belowSafetyFloor = rawDailyCalories < safetyFloor;
  const recommendedDailyCalories = Math.max(safetyFloor, rawDailyCalories);

  return {
    bmi,
    bmr,
    tdee,
    dailyDeficit,
    rawDailyCalories,
    recommendedDailyCalories,
    safetyFloor,
    belowSafetyFloor,
    monthlyWeightLossKg: monthlyLoss,
    activityOption,
    missingFields: [],
  };
}

/**
 * Normalize phone numbers so Sri Lankan formats (+94 77 123 4567, 94771234567, 0771234567, 771234567)
 * match reliably during mobile-number login.
 */
export function normalizePhoneKey(raw?: string | null): string {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 7) return '';
  // Sri Lanka formats: 94 + 9 digits OR 0 + 9 digits OR 9 digits starting with 7/1/2/3/4/5/6/8/9
  if (digits.length === 11 && digits.startsWith('94')) {
    return digits.slice(2); // 9-digit local core
  }
  if (digits.length === 10 && digits.startsWith('0')) {
    return digits.slice(1); // 9-digit local core
  }
  if (digits.length === 9) {
    return digits;
  }
  return digits;
}

export function phonesMatch(a?: string | null, b?: string | null): boolean {
  const ka = normalizePhoneKey(a);
  const kb = normalizePhoneKey(b);
  if (!ka || !kb) return false;
  return ka === kb;
}

/**
 * Clean hidden metadata encoder/decoder for `body_measurements.notes` fallback
 * when `neck_in` / `bmi` SQL columns haven't been added to Supabase yet.
 */
const META_REGEX = /\s*<!--mc_meas:(\{[^}]*\})-->\s*$/;

export function decodeMeasurementNotes(rawNotes?: string | null): {
  notes: string;
  neckIn?: number;
  bmi?: number;
} {
  if (!rawNotes) return { notes: '' };
  const match = rawNotes.match(META_REGEX);
  if (!match) return { notes: rawNotes };
  const cleanNotes = rawNotes.replace(META_REGEX, '').trim();
  try {
    const parsed = JSON.parse(match[1]);
    return {
      notes: cleanNotes,
      neckIn: typeof parsed.neckIn === 'number' ? parsed.neckIn : undefined,
      bmi: typeof parsed.bmi === 'number' ? parsed.bmi : undefined,
    };
  } catch {
    return { notes: cleanNotes };
  }
}

export function encodeMeasurementNotesWithMeta(
  cleanNotes: string,
  meta: { neckIn?: number | null; bmi?: number | null }
): string {
  const stripped = (cleanNotes || '').replace(META_REGEX, '').trim();
  const payload: Record<string, number> = {};
  if (typeof meta.neckIn === 'number' && !Number.isNaN(meta.neckIn) && meta.neckIn > 0) {
    payload.neckIn = meta.neckIn;
  }
  if (typeof meta.bmi === 'number' && !Number.isNaN(meta.bmi) && meta.bmi > 0) {
    payload.bmi = meta.bmi;
  }
  if (Object.keys(payload).length === 0) return stripped;
  const tag = `<!--mc_meas:${JSON.stringify(payload)}-->`;
  return stripped ? `${stripped} ${tag}` : tag;
}
