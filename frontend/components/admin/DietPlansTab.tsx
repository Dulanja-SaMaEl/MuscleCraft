'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Utensils,
  Search,
  Plus,
  Trash2,
  Save,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Flame,
  Droplets,
  User,
  Wand2,
  Send,
} from 'lucide-react';
import { BodyMeasurement, DietPlan, MealItem, User as UserType } from '@/lib/types';
import { calculateCaloriePlan, formatHeight } from '@/lib/utils/fitness-metrics';

interface DietPlansTabProps {
  members: UserType[];
  measurements: BodyMeasurement[];
  isLoading?: boolean;
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

const STARTER_GUIDELINES = [
  'Hit your daily protein target across 4 evenly spaced meals to preserve lean muscle.',
  'Drink 500ml water upon waking and sip consistently before and during training.',
  'Weigh yourself weekly on the same morning (fasted) and log check-ins in the portal.',
  'Prioritize 7–8 hours of quality sleep for optimal recovery and fat loss.',
];

const STARTER_MEALS: MealItem[] = [
  {
    meal: 'Meal 1 — Breakfast (07:30 AM)',
    items: '3 Whole Eggs + 3 Egg Whites, 60g Oats or 2 Slices Wholemeal Toast, 1 Small Banana',
    macros: '480 kcal | 36g P | 48g C | 15g F',
  },
  {
    meal: 'Meal 2 — Lunch (01:00 PM)',
    items: '180g Grilled Chicken Breast or Fish, 180g Steamed Red/White Rice, Mixed Greens & Dhal',
    macros: '620 kcal | 48g P | 68g C | 14g F',
  },
  {
    meal: 'Meal 3 — Pre / Post-Workout (05:30 PM)',
    items: '1 Scoop Whey Protein (or 150g Curd + Honey) & 1 Apple / 40g Roasted Chickpeas',
    macros: '280 kcal | 28g P | 32g C | 4g F',
  },
  {
    meal: 'Meal 4 — Dinner (08:30 PM)',
    items: '180g Grilled Fish / Lean Chicken / Tofu, Stir-Fried Vegetables & 120g Sweet Potato',
    macros: '460 kcal | 42g P | 38g C | 12g F',
  },
];

export default function DietPlansTab({
  members,
  measurements,
  isLoading,
  onNotify,
}: DietPlansTabProps) {
  const clientMembers = useMemo(
    () => members.filter((m) => m.role === 'client'),
    [members]
  );

  const [dietPlans, setDietPlans] = useState<DietPlan[]>([]);
  const [fetchingPlans, setFetchingPlans] = useState(true);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const builderRef = React.useRef<HTMLDivElement | null>(null);

  // Builder form state
  const [title, setTitle] = useState('');
  const [phase, setPhase] = useState('');
  const [dailyCalories, setDailyCalories] = useState('2000');
  const [proteinG, setProteinG] = useState('150');
  const [carbsG, setCarbsG] = useState('210');
  const [fatsG, setFatsG] = useState('60');
  const [waterLiters, setWaterLiters] = useState('3.5');
  const [guidelines, setGuidelines] = useState<string[]>(['']);
  const [meals, setMeals] = useState<MealItem[]>([{ meal: '', items: '', macros: '' }]);
  const [notifyClient, setNotifyClient] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [localStatus, setLocalStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const dietPlanByUserId = useMemo(() => {
    const map = new Map<string, DietPlan>();
    for (const p of dietPlans) {
      map.set(p.userId, p);
    }
    return map;
  }, [dietPlans]);

  const latestWeightByUserId = useMemo(() => {
    const map = new Map<string, number>();
    const sorted = [...measurements].sort((a, b) => b.weekNumber - a.weekNumber);
    for (const m of sorted) {
      if (!map.has(m.userId) && m.weightKg) {
        map.set(m.userId, m.weightKg);
      }
    }
    return map;
  }, [measurements]);

  const loadAllDietPlans = async () => {
    setFetchingPlans(true);
    try {
      const res = await fetch('/api/diet-plans?all=true', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setDietPlans(data.dietPlans || []);
      }
    } catch (err) {
      console.error('Failed to load diet plans:', err);
    } finally {
      setFetchingPlans(false);
    }
  };

  useEffect(() => {
    loadAllDietPlans();
  }, []);

  useEffect(() => {
    if (!selectedClientId && clientMembers.length > 0) {
      setSelectedClientId(clientMembers[0].id);
    }
  }, [selectedClientId, clientMembers]);

  const selectedClient = useMemo(
    () => clientMembers.find((m) => m.id === selectedClientId) || null,
    [clientMembers, selectedClientId]
  );

  const selectedClientExistingPlan = selectedClient
    ? dietPlanByUserId.get(selectedClient.id) || null
    : null;

  const selectedClientCalc = useMemo(() => {
    if (!selectedClient) return null;
    return calculateCaloriePlan({
      gender: selectedClient.gender,
      age: selectedClient.age,
      weightKg: latestWeightByUserId.get(selectedClient.id) ?? null,
      heightFt: selectedClient.heightFt,
      heightIn: selectedClient.heightIn,
      activityLevel: selectedClient.activityLevel,
      workoutDaysPerWeek: selectedClient.workoutDaysPerWeek,
      monthlyWeightLossKg: selectedClient.monthlyWeightLossKg,
    });
  }, [selectedClient, latestWeightByUserId]);

  // Populate editor whenever selected client or their saved plan changes
  useEffect(() => {
    setLocalStatus(null);
    if (!selectedClient) return;

    const existing = dietPlanByUserId.get(selectedClient.id);
    if (existing) {
      setTitle(existing.title);
      setPhase(existing.phase);
      setDailyCalories(String(existing.dailyCalories));
      setProteinG(String(existing.proteinG));
      setCarbsG(String(existing.carbsG));
      setFatsG(String(existing.fatsG));
      setWaterLiters(String(existing.waterLiters || 3.5));
      setGuidelines(existing.guidelines.length > 0 ? existing.guidelines : ['']);
      setMeals(existing.meals.length > 0 ? existing.meals : [{ meal: '', items: '', macros: '' }]);
    } else {
      const calcKcal = selectedClientCalc?.recommendedDailyCalories || 2000;
      const pG = Math.round((calcKcal * 0.3) / 4);
      const fG = Math.round((calcKcal * 0.25) / 9);
      const cG = Math.max(50, Math.round((calcKcal - pG * 4 - fG * 9) / 4));
      setTitle(`${selectedClient.name.split(' ')[0]}'s Personalized Nutrition Protocol`);
      setPhase(
        selectedClient.monthlyWeightLossKg && selectedClient.monthlyWeightLossKg > 0
          ? `Phase 1: Fat Loss (-${selectedClient.monthlyWeightLossKg} kg/month Target)`
          : 'Phase 1: Lean Recomposition & Performance'
      );
      setDailyCalories(String(calcKcal));
      setProteinG(String(pG));
      setCarbsG(String(cG));
      setFatsG(String(fG));
      setWaterLiters('3.5');
      setGuidelines(STARTER_GUIDELINES);
      setMeals(STARTER_MEALS);
    }
  }, [selectedClient?.id, selectedClientExistingPlan?.updatedAt]);

  const handleAutoFillMacros = () => {
    const kcal = selectedClientCalc?.recommendedDailyCalories || Number(dailyCalories) || 2000;
    const pG = Math.round((kcal * 0.3) / 4);
    const fG = Math.round((kcal * 0.25) / 9);
    const cG = Math.max(40, Math.round((kcal - pG * 4 - fG * 9) / 4));
    setDailyCalories(String(kcal));
    setProteinG(String(pG));
    setCarbsG(String(cG));
    setFatsG(String(fG));
    setLocalStatus({
      type: 'success',
      text: `Auto-filled ${kcal.toLocaleString()} kcal/day (30% Protein / 45% Carbs / 25% Fats).`,
    });
  };

  const handleLoadStarterTemplate = () => {
    setGuidelines([...STARTER_GUIDELINES]);
    setMeals(STARTER_MEALS.map((m) => ({ ...m })));
    setLocalStatus({
      type: 'success',
      text: 'Loaded balanced Sri Lankan high-protein meal schedule & guidelines. Customize items and click Save.',
    });
  };

  const handleSaveDietPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    setLocalStatus(null);

    const cleanGuidelines = guidelines.map((g) => g.trim()).filter(Boolean);
    const cleanMeals = meals
      .map((m) => ({
        meal: m.meal.trim(),
        items: m.items.trim(),
        macros: m.macros.trim() || 'Balanced portion',
      }))
      .filter((m) => m.meal && m.items);

    if (title.trim().length < 3 || phase.trim().length < 3) {
      setLocalStatus({ type: 'error', text: 'Plan Title and Phase must be at least 3 characters.' });
      return;
    }
    if (cleanMeals.length === 0) {
      setLocalStatus({ type: 'error', text: 'Please include at least one meal with a meal title and food items.' });
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/diet-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: selectedClient.id,
          title: title.trim(),
          phase: phase.trim(),
          dailyCalories: Number(dailyCalories),
          proteinG: Number(proteinG),
          carbsG: Number(carbsG),
          fatsG: Number(fatsG),
          waterLiters: Number(waterLiters) || 3.5,
          guidelines: cleanGuidelines,
          meals: cleanMeals,
          notifyClient,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save diet plan.');
      }

      await loadAllDietPlans();
      const msg = `Diet plan saved & published to ${selectedClient.name}'s Client Portal!`;
      setLocalStatus({ type: 'success', text: msg });
      onNotify?.('success', msg);
    } catch (err: any) {
      const msg = err.message || 'Error saving diet plan.';
      setLocalStatus({ type: 'error', text: msg });
      onNotify?.('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDietPlan = async () => {
    if (!selectedClient || !selectedClientExistingPlan) return;
    if (!confirm(`Remove the assigned diet plan for ${selectedClient.name}?`)) return;
    setIsDeleting(true);
    setLocalStatus(null);
    try {
      const res = await fetch(`/api/diet-plans?clientId=${encodeURIComponent(selectedClient.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove diet plan.');
      await loadAllDietPlans();
      const msg = `Removed diet plan for ${selectedClient.name}.`;
      setLocalStatus({ type: 'success', text: msg });
      onNotify?.('success', msg);
    } catch (err: any) {
      setLocalStatus({ type: 'error', text: err.message || 'Delete failed.' });
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredClients = clientMembers.filter((c) => {
    const hasPlan = dietPlanByUserId.has(c.id);
    if (planFilter === 'assigned' && !hasPlan) return false;
    if (planFilter === 'unassigned' && hasPlan) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q)
    );
  });

  const macroKcalSum =
    (Number(proteinG) || 0) * 4 + (Number(carbsG) || 0) * 4 + (Number(fatsG) || 0) * 9;

  if (isLoading && clientMembers.length === 0) {
    return (
      <div className="bg-[#111116] border border-white/[0.08] p-8 rounded-3xl animate-pulse space-y-4">
        <div className="h-6 w-64 bg-white/15 rounded" />
        <div className="h-40 w-full bg-white/5 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-3">
            <span className="p-2 rounded-xl bg-crimson-950/80 border border-crimson-600/40 text-crimson-400">
              <Utensils className="w-5 h-5" />
            </span>
            Diet &amp; Nutrition Plans Manager
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            Build and assign personalized calorie targets, macros, meal schedules, and guidelines directly to each member&apos;s Client Portal.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="px-3 py-1.5 rounded-xl bg-emerald-950/50 border border-emerald-700/40 text-emerald-300">
            {dietPlans.length} Assigned
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-gray-300">
            {clientMembers.length} Clients
          </span>
        </div>
      </div>

      {/* Compact Quick Client Switcher for Mobile & Tablet (< xl) so Diet Builder is visible immediately */}
      <div className="xl:hidden bg-[#111116] border border-white/[0.08] rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label htmlFor="diet-mobile-client-select" className="text-xs font-bold text-gray-300 uppercase tracking-wider">
            Select Athlete ({filteredClients.length})
          </label>
          <div className="grid grid-cols-3 gap-1 bg-[#161620] p-1 rounded-xl border border-white/[0.06] text-[11px] font-bold sm:w-64">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'assigned', label: 'Has Plan' },
                { id: 'unassigned', label: 'Needs Plan' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPlanFilter(f.id)}
                className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                  planFilter === f.id
                    ? 'bg-crimson-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <select
          id="diet-mobile-client-select"
          value={selectedClientId}
          onChange={(e) => setSelectedClientId(e.target.value)}
          className="w-full px-3.5 py-2.5 bg-[#161620] border border-white/15 rounded-xl text-xs font-semibold text-white focus:border-crimson-500 focus:outline-none min-h-[44px]"
        >
          {filteredClients.map((c) => {
            const p = dietPlanByUserId.get(c.id);
            return (
              <option key={c.id} value={c.id} className="bg-[#14141d]">
                {c.name} — {p ? `${p.dailyCalories} kcal (Assigned)` : 'No Plan Yet'} ({c.email})
              </option>
            );
          })}
          {filteredClients.length === 0 && (
            <option value="" className="bg-[#14141d]">
              No matching clients
            </option>
          )}
        </select>
      </div>

      {/* Main Split Workspace (Stacked cleanly on tablets, side-by-side on xl+ desktops) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Desktop Client Selector Roster (xl+ only; mobile/tablet uses compact selector above) */}
        <div className="hidden xl:block xl:col-span-4 bg-[#111116] border border-white/[0.08] rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client name, email, phone..."
              className="w-full pl-10 pr-3.5 py-2.5 bg-[#161620] border border-white/10 rounded-xl text-xs text-white placeholder:text-gray-500 focus:border-crimson-500 focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 bg-[#161620] p-1 rounded-xl border border-white/[0.06] text-[11px] font-bold">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'assigned', label: 'Has Plan' },
                { id: 'unassigned', label: 'Needs Plan' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPlanFilter(f.id)}
                className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                  planFilter === f.id
                    ? 'bg-crimson-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
            {filteredClients.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-500">
                No clients match your filter.
              </div>
            ) : (
              filteredClients.map((client) => {
                const assignedPlan = dietPlanByUserId.get(client.id);
                const isSelected = client.id === selectedClientId;
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => {
                      setSelectedClientId(client.id);
                      builderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-crimson-950/35 border-crimson-500/70 shadow-md'
                        : 'bg-[#15151e] border-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">{client.name}</span>
                      {assignedPlan ? (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-700/50 shrink-0">
                          {assignedPlan.dailyCalories} kcal
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.05] text-gray-400 border border-white/10 shrink-0">
                          No Plan
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-gray-400 block truncate mt-0.5">
                      {client.email}
                    </span>
                    <div className="flex items-center justify-between text-[10px] text-gray-500 mt-1.5 font-mono">
                      <span className="truncate">{client.packageName || client.tier || 'Member'}</span>
                      {client.monthlyWeightLossKg ? (
                        <span className="text-amber-300 shrink-0 ml-2">Goal: -{client.monthlyWeightLossKg}kg/mo</span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Custom Diet Plan Builder */}
        <div ref={builderRef} className="xl:col-span-8 bg-[#111116] border border-white/[0.08] rounded-3xl p-4 sm:p-6 lg:p-7 space-y-6">
          {!selectedClient ? (
            <div className="py-16 text-center text-gray-400 space-y-2">
              <User className="w-10 h-10 text-gray-600 mx-auto" />
              <p className="text-sm font-semibold text-white">Select a client on the left</p>
              <p className="text-xs text-gray-500">
                Choose an enrolled athlete to view or publish their custom Diet &amp; Macro Protocol.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSaveDietPlan} className="space-y-6">
              {/* Selected Athlete Header & Biometrics Strip */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-extrabold text-white">{selectedClient.name}</h3>
                    {selectedClientExistingPlan ? (
                      <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-950/70 text-emerald-300 border border-emerald-600/40">
                        Active Plan Assigned
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-600/40">
                        Drafting New Plan
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {selectedClient.email}
                    {selectedClient.phone ? ` · ${selectedClient.phone}` : ''}
                    {selectedClientExistingPlan
                      ? ` · Last updated ${new Date(selectedClientExistingPlan.updatedAt).toLocaleDateString()}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAutoFillMacros}
                    className="px-3 py-2 rounded-xl bg-amber-950/60 hover:bg-amber-900/70 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>Auto-Fill Target</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadStarterTemplate}
                    className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-gray-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-crimson-400" />
                    <span>Load Meal Template</span>
                  </button>
                </div>
              </div>

              {/* Client Biometrics & Calculated Calorie Reference Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-5 gap-3 p-3.5 rounded-2xl bg-[#161620] border border-white/[0.06] text-xs">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase text-gray-500 font-bold block truncate">Weight / Height</span>
                  <span className="font-mono font-bold text-white block mt-0.5 truncate">
                    {latestWeightByUserId.get(selectedClient.id)
                      ? `${latestWeightByUserId.get(selectedClient.id)} kg`
                      : 'No log'}{' '}
                    · {formatHeight(selectedClient.heightFt, selectedClient.heightIn)}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] uppercase text-gray-500 font-bold block truncate">BMI</span>
                  <span className={`font-mono font-bold block mt-0.5 truncate ${selectedClientCalc?.bmi?.textClass || 'text-gray-400'}`}>
                    {selectedClientCalc?.bmi
                      ? `${selectedClientCalc.bmi.bmi} (${selectedClientCalc.bmi.category})`
                      : '—'}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] uppercase text-gray-500 font-bold block truncate">Maintenance (TDEE)</span>
                  <span className="font-mono font-bold text-white block mt-0.5 truncate">
                    {selectedClientCalc?.tdee ? `${selectedClientCalc.tdee.toLocaleString()} kcal` : '—'}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] uppercase text-amber-400/80 font-bold block truncate">Monthly Goal</span>
                  <span className="font-mono font-bold text-amber-300 block mt-0.5 truncate">
                    {selectedClient.monthlyWeightLossKg
                      ? `-${selectedClient.monthlyWeightLossKg} kg/mo`
                      : 'Maintenance'}
                  </span>
                </div>
                <div className="min-w-0 col-span-2 sm:col-span-1">
                  <span className="text-[10px] uppercase text-emerald-400/80 font-bold block truncate">Calc Daily Target</span>
                  <span className="font-mono font-extrabold text-emerald-300 block mt-0.5 truncate">
                    {selectedClientCalc?.recommendedDailyCalories
                      ? `${selectedClientCalc.recommendedDailyCalories.toLocaleString()} kcal`
                      : 'Incomplete'}
                  </span>
                </div>
              </div>

              {localStatus && (
                <div
                  className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 ${
                    localStatus.type === 'success'
                      ? 'bg-emerald-950/60 border border-emerald-600/40 text-emerald-200'
                      : 'bg-rose-950/60 border border-rose-600/40 text-rose-200'
                  }`}
                >
                  {localStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span>{localStatus.text}</span>
                </div>
              )}

              {/* Plan Title & Phase */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-1.5">Plan Title *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={100}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. 90-Day Lean Cut Protocol"
                    className="w-full px-3.5 py-2.5 bg-[#161620] border border-white/10 rounded-xl text-xs text-white focus:border-crimson-500 focus:outline-none min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-1.5">Coaching Phase *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={100}
                    value={phase}
                    onChange={(e) => setPhase(e.target.value)}
                    placeholder="e.g. Phase 1: Caloric Deficit & Strength Retention"
                    className="w-full px-3.5 py-2.5 bg-[#161620] border border-white/10 rounded-xl text-xs text-white focus:border-crimson-500 focus:outline-none min-h-[42px]"
                  />
                </div>
              </div>

              {/* Daily Calories, Macros & Hydration */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-300 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-amber-400" />
                    Daily Calorie &amp; Macro Targets
                  </span>
                  <span className="text-[11px] font-mono text-gray-400">
                    Macros sum:{' '}
                    <strong
                      className={
                        Math.abs(macroKcalSum - (Number(dailyCalories) || 0)) <= 120
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }
                    >
                      {macroKcalSum.toLocaleString()} kcal
                    </strong>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-5 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-white block mb-1 whitespace-nowrap">Calories (kcal) *</label>
                    <input
                      type="number"
                      required
                      min={1000}
                      max={8000}
                      value={dailyCalories}
                      onChange={(e) => setDailyCalories(e.target.value)}
                      className="w-full px-3 py-2 bg-[#161620] border border-white/15 rounded-xl text-xs text-white font-mono focus:border-crimson-500 focus:outline-none min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-amber-300 block mb-1 whitespace-nowrap">Protein (g) *</label>
                    <input
                      type="number"
                      required
                      min={50}
                      max={500}
                      value={proteinG}
                      onChange={(e) => setProteinG(e.target.value)}
                      className="w-full px-3 py-2 bg-[#161620] border border-white/10 rounded-xl text-xs text-white font-mono focus:border-amber-400 focus:outline-none min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-blue-400 block mb-1 whitespace-nowrap">Carbs (g) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={800}
                      value={carbsG}
                      onChange={(e) => setCarbsG(e.target.value)}
                      className="w-full px-3 py-2 bg-[#161620] border border-white/10 rounded-xl text-xs text-white font-mono focus:border-blue-400 focus:outline-none min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-orange-300 block mb-1 whitespace-nowrap">Fats (g) *</label>
                    <input
                      type="number"
                      required
                      min={10}
                      max={300}
                      value={fatsG}
                      onChange={(e) => setFatsG(e.target.value)}
                      className="w-full px-3 py-2 bg-[#161620] border border-white/10 rounded-xl text-xs text-white font-mono focus:border-orange-400 focus:outline-none min-h-[40px]"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="text-[11px] font-bold text-cyan-400 flex items-center gap-1 mb-1 whitespace-nowrap">
                      <Droplets className="w-3 h-3 shrink-0" /> <span>Water (L) *</span>
                    </label>
                    <input
                      type="number"
                      required
                      step={0.1}
                      min={1}
                      max={10}
                      value={waterLiters}
                      onChange={(e) => setWaterLiters(e.target.value)}
                      className="w-full px-3 py-2 bg-[#161620] border border-white/10 rounded-xl text-xs text-white font-mono focus:border-cyan-400 focus:outline-none min-h-[40px]"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Meal Schedule */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-200 uppercase tracking-wider">
                    Prescribed Meal Schedule ({meals.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => setMeals([...meals, { meal: `Meal ${meals.length + 1}`, items: '', macros: '' }])}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-crimson-400" /> Add Meal
                  </button>
                </div>

                <div className="space-y-3">
                  {meals.map((m, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-2xl bg-[#161620] border border-white/[0.07] space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          value={m.meal}
                          onChange={(e) => {
                            const next = [...meals];
                            next[idx] = { ...next[idx], meal: e.target.value };
                            setMeals(next);
                          }}
                          placeholder="e.g. Meal 1 — Breakfast (07:30 AM)"
                          className="flex-1 min-w-0 px-3 py-2 bg-[#111116] border border-white/10 rounded-xl text-xs font-bold text-amber-300 focus:border-crimson-500 focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={m.macros}
                            onChange={(e) => {
                              const next = [...meals];
                              next[idx] = { ...next[idx], macros: e.target.value };
                              setMeals(next);
                            }}
                            placeholder="520 kcal | 42g P | 50g C | 14g F"
                            className="flex-1 sm:w-52 px-3 py-2 bg-[#111116] border border-white/10 rounded-xl text-[11px] font-mono text-gray-200 focus:border-crimson-500 focus:outline-none"
                          />
                          {meals.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setMeals(meals.filter((_, i) => i !== idx))}
                              aria-label="Remove meal"
                              className="p-2 rounded-lg bg-rose-950/40 hover:bg-rose-900/70 text-rose-300 border border-rose-700/40 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={m.items}
                        onChange={(e) => {
                          const next = [...meals];
                          next[idx] = { ...next[idx], items: e.target.value };
                          setMeals(next);
                        }}
                        placeholder="Food items & portions (e.g. 180g Grilled Chicken Breast, 180g Steamed Rice, Mixed Greens)"
                        className="w-full px-3 py-2 bg-[#111116] border border-white/10 rounded-xl text-xs text-white focus:border-crimson-500 focus:outline-none resize-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Dynamic Core Nutritional Guidelines */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-200 uppercase tracking-wider">
                    Core Nutritional Guidelines ({guidelines.filter((g) => g.trim()).length})
                  </label>
                  <button
                    type="button"
                    onClick={() => setGuidelines([...guidelines, ''])}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-crimson-400" /> Add Guideline
                  </button>
                </div>

                <div className="space-y-2">
                  {guidelines.map((g, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={g}
                        onChange={(e) => {
                          const next = [...guidelines];
                          next[idx] = e.target.value;
                          setGuidelines(next);
                        }}
                        placeholder="e.g. Avoid sugary drinks and hydrate before every workout."
                        className="flex-1 px-3.5 py-2 bg-[#161620] border border-white/10 rounded-xl text-xs text-white focus:border-crimson-500 focus:outline-none"
                      />
                      {guidelines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setGuidelines(guidelines.filter((_, i) => i !== idx))}
                          aria-label="Remove guideline"
                          className="p-2 rounded-lg bg-white/[0.04] hover:bg-rose-950/60 text-gray-400 hover:text-rose-300 border border-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Notify Toggle & Submit Footer */}
              <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <label className="flex items-center gap-2.5 text-xs text-gray-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={notifyClient}
                    onChange={(e) => setNotifyClient(e.target.checked)}
                    className="rounded border-white/20 bg-[#161620] text-crimson-600 focus:ring-crimson-500"
                  />
                  <span className="flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-crimson-400" />
                    Notify {selectedClient.name.split(' ')[0]} via Email &amp; SMS
                  </span>
                </label>

                <div className="flex items-center gap-2.5">
                  {selectedClientExistingPlan && (
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={handleDeleteDietPlan}
                      className="px-4 py-2.5 rounded-xl bg-rose-950/40 hover:bg-rose-900/70 border border-rose-700/40 text-rose-300 text-xs font-bold cursor-pointer min-h-[44px]"
                    >
                      {isDeleting ? 'Removing...' : 'Remove Plan'}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSaving || fetchingPlans}
                    className="px-6 py-2.5 rounded-xl bg-crimson-600 hover:bg-crimson-500 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider shadow-crimson-glow flex items-center gap-2 cursor-pointer min-h-[44px]"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSaving ? 'Publishing...' : 'Save & Assign Diet Plan'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
