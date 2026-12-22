// scripts/entitlements/student-emails.cjs — Student payment email commands for ops.cjs (20261221120000). Same
// conventions: --actor and --reason on every change, audited by the database function it calls. The status never shows
// a student's address, name, subject or email text: only kinds, orders, dates, attempts and short error codes.
//   node scripts/entitlements/ops.cjs student-emails --project <test|production> [--order <uuid>] [--days <1-90>]
//   node scripts/entitlements/ops.cjs student-emails-switch --project <test|production>
//       --kind confirmations|reminders|all --state on|off [--daily-cap <1-1000>] --actor <name> --reason <text>
//   node scripts/entitlements/ops.cjs student-emails-switch --project <test|production> --daily-cap <1-1000>
//       --actor <name> --reason <text>
// See docs/student-emails-operations.md.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function studentEmailCommand(command, opts, ctx) {
  const { required, integer, note } = ctx.helpers
  switch (command) {
    case 'student-emails': {
      const order = opts.order !== undefined ? required(opts, 'order', UUID).toLowerCase() : null
      const days = opts.days !== undefined ? integer(opts, 'days') : 7
      if (days < 1 || days > 90) throw new Error('--days must be from 1 to 90')
      return async () => ctx.rpc('admin_student_emails', { p_order_id: order, p_days: days })
    }
    case 'student-emails-switch': {
      const kind = opts.kind !== undefined || opts.state !== undefined
        ? required(opts, 'kind', /^(confirmations|reminders|all)$/) : null
      const on = kind === null ? null : required(opts, 'state', /^(on|off)$/) === 'on'
      const cap = opts['daily-cap'] !== undefined ? integer(opts, 'daily-cap') : null
      if (cap !== null && (cap < 1 || cap > 1000)) throw new Error('--daily-cap must be from 1 to 1000')
      if (kind === null && cap === null) throw new Error('student-emails-switch needs --kind and --state, or --daily-cap')
      const body = { p_kind: kind, p_on: on, p_daily_cap: cap, ...note() }
      return async () => ctx.rpc('admin_set_student_emails', body)
    }
    default: return null
  }
}

module.exports = { studentEmailCommand }
