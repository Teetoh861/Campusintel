// lib/student-emails/copy.ts — The words of the student payment emails (owner-approved, 21 Dec 2026). Labels are the
// receipt's, Plan & Access's and My Courses', so an email and the screen it links to say the same thing.
import { CONTACT_EMAIL } from '@/lib/contact'
import { FREE_MONTH_COPY, RETURN_COPY } from '@/lib/entitlements/presentation'

export const STUDENT_EMAIL_COPY = {
  brand: 'CampusIntell',
  greeting: (name: string) => `Hi ${name},`,
  // Confirmation: the receipt's rows (no promo line: the amount is what the student paid).
  subscribedSubject: (plan: string) => `You’re subscribed: ${plan}`,
  subscribedHeading: RETURN_COPY.subscribedTitle,
  subscribedLine: `${RETURN_COPY.subscribedTitle}.`,
  plan: RETURN_COPY.plan,
  amount: RETURN_COPY.amount,
  paid: 'Paid',
  reference: RETURN_COPY.reference,
  courses: 'Courses',
  until: (day: string) => `Until ${day}`,
  datesToFollow: 'Dates to follow',
  opensWhenItResumes: 'Opens when it resumes',
  range: (start: string, end: string) => `${start} to ${end}`,
  viewReceipt: RETURN_COPY.viewReceipt,
  toDashboard: FREE_MONTH_COPY.toDashboard,
  // Reminders: the plan's last day, and what stays.
  weekSubject: (day: string) => `Your plan’s last day is ${day}`,
  weekLine: (plan: string, day: string) => `The last day of your ${plan} plan is ${day}.`,
  daySubject: 'Tomorrow is the last day of your plan',
  dayLine: (plan: string, day: string) => `Tomorrow (${day}) is the last day of your ${plan} plan.`,
  afterEnd: 'After that, only GST courses stay free. Your saved bookmarks and results are kept.',
  viewPlan: 'View your plan',
  helpBefore: 'Need help? Reply to this email or write to ',
  helpAddress: CONTACT_EMAIL,
} as const
