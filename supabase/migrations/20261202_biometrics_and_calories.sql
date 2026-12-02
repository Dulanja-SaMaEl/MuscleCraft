-- ============================================================================
-- MuscleCraft Non-Destructive Migration: Biometrics, Neck/Height/BMI & Calorie Target
-- Safe to run on live production DB — preserves 100% of existing rows & columns.
-- ============================================================================

-- 1. Add Athlete Biometrics, Activity & Admin Monthly Weight Loss Target to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT CHECK (gender IN ('male', 'female')),
  ADD COLUMN IF NOT EXISTS age INTEGER CHECK (age >= 10 AND age <= 120),
  ADD COLUMN IF NOT EXISTS height_ft INTEGER CHECK (height_ft >= 2 AND height_ft <= 8),
  ADD COLUMN IF NOT EXISTS height_in NUMERIC(4,1) CHECK (height_in >= 0 AND height_in < 12),
  ADD COLUMN IF NOT EXISTS activity_level TEXT CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'very_active', 'extra_active')),
  ADD COLUMN IF NOT EXISTS workout_days_per_week INTEGER CHECK (workout_days_per_week >= 0 AND workout_days_per_week <= 7),
  ADD COLUMN IF NOT EXISTS monthly_weight_loss_kg NUMERIC(4,2) DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);

-- 2. Add Neck (inches) and BMI snapshot columns to public.body_measurements
ALTER TABLE public.body_measurements
  ADD COLUMN IF NOT EXISTS neck_in NUMERIC(5,1),
  ADD COLUMN IF NOT EXISTS bmi NUMERIC(4,1);
