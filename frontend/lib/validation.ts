import { z } from 'zod';

export const SubmitBankTransferSchema = z.object({
  tier: z.string().min(2).max(50),
  referenceCode: z.string().min(5).max(30),
  bankName: z.string().min(2).max(100),
  transferDate: z.string().min(8).max(20),
  senderAccountName: z.string().min(2).max(100),
  receiptNotes: z.string().max(500).optional(),
  receiptUrl: z.string().optional(),
});

export const ApprovePaymentSchema = z.object({
  adminNotes: z.string().max(300).optional(),
});

export const RejectPaymentSchema = z.object({
  reason: z.string().min(3).max(300),
});

export const AddMeasurementSchema = z.object({
  weekNumber: z.number().int().min(1).max(52),
  date: z.string().min(8).max(20),
  weightKg: z.number().positive().max(300),
  bodyFatPercentage: z.number().min(3).max(60).optional(),
  chestCm: z.number().positive().max(200).optional(),
  waistCm: z.number().positive().max(200).optional(),
  hipsCm: z.number().positive().max(200).optional(),
  armsCm: z.number().positive().max(100).optional(),
  thighsCm: z.number().positive().max(120).optional(),
  neckIn: z.number().positive().max(40).optional(),
  bmi: z.number().positive().max(100).optional(),
  heightFt: z.number().int().min(2).max(8).optional(),
  heightIn: z.number().min(0).max(11.9).optional(),
  notes: z.string().max(500).optional(),
});

export const UpdateBiometricsSchema = z.object({
  gender: z.enum(['male', 'female']).optional().nullable(),
  age: z.number().int().min(10).max(120).optional().nullable(),
  heightFt: z.number().int().min(2).max(8).optional().nullable(),
  heightIn: z.number().min(0).max(11.9).optional().nullable(),
  activityLevel: z.enum(['sedentary', 'light', 'moderate', 'very_active', 'extra_active']).optional().nullable(),
  workoutDaysPerWeek: z.number().int().min(0).max(7).optional().nullable(),
});

export const SaveDietPlanSchema = z.object({
  userId: z.string().min(1),
  title: z.string().min(3).max(100),
  phase: z.string().min(3).max(100),
  dailyCalories: z.number().int().min(1000).max(8000),
  proteinG: z.number().int().min(50).max(500),
  carbsG: z.number().int().min(0).max(800),
  fatsG: z.number().int().min(10).max(300),
  waterLiters: z.number().positive().max(10),
  guidelines: z.array(z.string()),
  meals: z.array(
    z.object({
      meal: z.string(),
      items: z.string(),
      macros: z.string(),
    })
  ),
});

export const ScheduleAppointmentSchema = z.object({
  title: z.string().min(3).max(100),
  type: z.enum(['individual_consultation', 'group_coaching']),
  instructorId: z.string().min(1),
  clientId: z.string().optional(),
  scheduledAt: z.string().min(10),
  durationMinutes: z.number().int().min(15).max(180).optional(),
  meetingLink: z.string().url().optional(),
  notes: z.string().max(500).optional(),
});

export const AddVideoSchema = z.object({
  title: z.string().min(1, 'Video title is required').max(150),
  category: z.enum([
    'Warmup',
    'Hypertrophy',
    'Powerlifting',
    'Mobility',
    'Coaching Clinic',
    'Technique Review',
    'Personalized Session',
  ]),
  duration: z.string().min(1).max(20).default('08:30'),
  accessLevel: z.enum(['common', 'coaching_90', 'client_specific']).default('common'),
  targetScope: z.enum(['all_members', 'specific_client', 'coaching_90_vip']).default('all_members'),
  targetClientId: z.string().optional(),
  targetClientName: z.string().optional(),
  cfStreamId: z.string().default('cf_stream_local'),
  videoUrl: z.string().min(1).optional(),
  thumbnailUrl: z.preprocess(
    (val) =>
      typeof val === 'string' && val.trim()
        ? val.trim()
        : 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=600&auto=format&fit=crop&q=80',
    z.string().min(1)
  ),
  description: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() ? val.trim() : 'Personalized coaching session video.'),
    z.string().max(1000)
  ),
});

export const BroadcastMessageSchema = z.object({
  title: z.string().min(3).max(150),
  body: z.string().min(5).max(2000),
  audience: z.enum(['all_members', 'coaching_90_vip', 'sole_members', 'couple_members', 'specific_client']),
  targetClientId: z.string().optional(),
  targetClientName: z.string().optional(),
  targetClientPhone: z.string().optional(),
  targetClientEmail: z.string().optional(),
  channels: z.array(z.enum(['in_app', 'sms', 'email', 'push'])).min(1),
  priority: z.enum(['normal', 'high', 'urgent']).default('normal'),
});
