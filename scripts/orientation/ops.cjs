// scripts/orientation/ops.cjs — Orientation day operator commands, dispatched from scripts/entitlements/ops.cjs, which
// checks --project against the configured Supabase URL and uses the project's secret key (no site sign-in):
//   node scripts/entitlements/ops.cjs orientation-purge --project <test|production> --event <uuid> --actor <name> --reason <text>
//       Removes the event's players, answers, results, claim codes, draw, stored standings, staff and PIN attempts.
//       Refused, with nothing removed, while the event is in its lobby or live: switch it off on the host screen first.
//   node scripts/entitlements/ops.cjs signup-surge --project <test|production> --from <time> --until <time> --actor <name> --reason <text>
//       Raises the per-network sign-up, confirmation and sign-in allowances between the two times (at most 12 hours).
//       Times need an offset, for example 2026-12-07T07:00+01:00 for 7:00 in Lagos.
//   node scripts/entitlements/ops.cjs signup-surge-end --project <test|production> --actor <name> --reason <text>
//       Ends every current or planned window now.
//   node scripts/entitlements/ops.cjs signup-surge-status --project <test|production>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// An explicit offset is required: a bare local time would be read in this computer's zone, not Lagos.
const OFFSET_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/
const LAGOS_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric',
  month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function lagos(iso) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? String(iso) : `${LAGOS_TIME.format(date)} (Lagos)`
}

function offsetTime(value, flag) {
  if (typeof value !== 'string' || !OFFSET_TIME.test(value) || Number.isNaN(Date.parse(value))) {
    throw new Error(`${flag} must be a time with an offset, for example 2026-12-07T07:00+01:00`)
  }
  return new Date(value).toISOString()
}

/** The command, or null when it is not an orientation command. Validation happens before anything is sent. */
function orientationCommand(command, opts, { rpc, helpers }) {
  const { required, note } = helpers
  switch (command) {
    case 'orientation-purge': {
      const event = required(opts, 'event', UUID)
      const body = { p_event: event, ...note() }
      return async () => {
        const result = await rpc('admin_orientation_purge', body)
        if (result && result.state === 'running') {
          throw new Error(`event ${event} is still in its ${result.phase === 'live' ? 'game' : 'lobby'}: switch it off on ` +
            'the host screen first; nothing was removed')
        }
        if (result && result.state === 'missing') throw new Error(`no orientation event ${event} on this project; nothing was removed`)
        return result
      }
    }
    case 'signup-surge': {
      const from = offsetTime(opts.from, '--from'), until = offsetTime(opts.until, '--until')
      const body = { p_starts_at: from, p_ends_at: until, ...note() }
      return async () => {
        const result = await rpc('admin_set_auth_surge', body)
        return { starts: lagos(result.starts_at), ends: lagos(result.ends_at), ...result }
      }
    }
    case 'signup-surge-end': {
      const body = note()
      return async () => rpc('admin_end_auth_surge', body)
    }
    case 'signup-surge-status':
      return async () => {
        const result = await rpc('admin_auth_surge_status', {})
        const windows = Array.isArray(result?.windows) ? result.windows.map(window => ({
          starts: lagos(window.starts_at), ends: lagos(window.ended_at && window.ended_at < window.ends_at ? window.ended_at : window.ends_at),
          ...window })) : result?.windows
        return { ...result, windows }
      }
    default:
      return null
  }
}

module.exports = { orientationCommand }
