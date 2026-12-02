import { redirect } from 'next/navigation';

export default function AdminDietPlansPage() {
  redirect('/admin?tab=diet_plans');
}
