import { redirect } from 'next/navigation'

/** Collection now opens as an event-scoped modal from the Dashboard or the host page. */
export default function StaffPage() { redirect('/dashboard') }
