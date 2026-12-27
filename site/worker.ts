// The Cloudflare Worker of the web site. The files of site/public are
// static assets. This code answers the requests that are not a file.
//
// GET /api/date?date=2026-03-13&tz=America/Los_Angeles gives the
// Gravitationism date of a local day as JSON. With no `date`, it is
// the current day. With no `tz`, it is the zone of the request.

import events from '../data/solar-events.json' with { type: 'json' }
import months from '../data/months.json' with { type: 'json' }
import seasons from '../data/solar-seasons.json' with { type: 'json' }
import { dayFromIso, Gcal, pack, zoneDayOf } from './src/gcal.ts'

export type Env = {
  ASSETS: { fetch: (request: Request) => Promise<Response> }
}

const data = pack(seasons, months, events)

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2) + '\n', {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
    },
  })

const date = (request: Request, url: URL) => {
  const cf = (request as Request & { cf?: { timezone?: string } }).cf
  const zone = url.searchParams.get('tz') ?? cf?.timezone ?? 'UTC'
  const iso = url.searchParams.get('date')
  try {
    const dayOf = zoneDayOf(zone)
    const cal = new Gcal(data, dayOf)
    const d = cal.describe(
      iso === null ? dayOf(Date.now()) : dayFromIso(iso),
    )
    return json({
      date: d.iso,
      zone,
      short: d.short,
      long: d.long,
      year: d.year,
      season: d.season.name,
      seasonNumber: d.season.number,
      seasonDay: d.seasonDay,
      solarEvent: new Date(d.season.at).toISOString(),
      lunarMonth: d.month.name,
      lunarDay: d.lunarDay,
      newMoon: new Date(d.month.at).toISOString(),
      aligned: d.aligned,
    })
  } catch (error) {
    // each error here is from the date or the zone of the request
    return json({ error: (error as Error).message }, 400)
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/date') return date(request, url)
    return env.ASSETS.fetch(request)
  },
}
