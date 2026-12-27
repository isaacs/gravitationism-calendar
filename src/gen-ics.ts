import type { EventAttributes, HeaderAttributes } from 'ics'
import { createEvents } from 'ics'
import { getSeasons } from './season.ts'
import { getMonths } from './months.ts'
import { loadSolarEvents } from './load-solar-events.ts'
import { isSeasonEvent } from './solar-event.ts'
import { GravitationismDate } from './gravitationism-date.ts'

const MONTHS = process.argv[2] === 'months'

const headers: HeaderAttributes = {
  productId: MONTHS
    ? 'gravitationism-lunar-months'
    : 'gravitationism-seasons',
  method: 'PUBLISH',
  calName: `Gravitationism ${MONTHS ? 'Lunar' : 'Solar'} Calendar`,
}

const eventList: EventAttributes[] = []

if (!MONTHS) {
  // get the perihelion/aphelion
  for (const event of loadSolarEvents()) {
    if (isSeasonEvent(event)) {
      continue
    }
    const { name, date } = event
    const gyear = date.getFullYear() - 2024
    const cap = name.charAt(0).toUpperCase() + name.substring(1)
    eventList.push({
      ...headers,
      start: event.date.getTime(),
      startInputType: 'utc',
      startOutputType: 'utc',
      title: event.name,
      description: `G${gyear} ${cap}`,
      uid: `${date.getFullYear()}-${name}-${date.getTime()}-actual`,
      duration: { hours: 1 },
    })
  }

  // each season event, with the event that ends the last season
  const seasonEvents = loadSolarEvents().filter(e => isSeasonEvent(e))
  for (const [i, event] of getSeasons().entries()) {
    const { date, name, gyear } = event
    const cap = name.charAt(0).toUpperCase() + name.substring(1)
    eventList.push({
      ...headers,
      start: date.getTime(),
      startInputType: 'utc',
      startOutputType: 'utc',
      title: name,
      description: `G${gyear} ${cap}`,
      uid: `${date.getFullYear()}-${name}-${date.getTime()}-actual`,
      duration: { hours: 1 },
    })

    // One event for each local day of the season. The season ends
    // on the local day of the next solar event.
    const next = seasonEvents[i + 1]!.date
    const end = new Date(
      next.getFullYear(),
      next.getMonth(),
      next.getDate(),
    )
    for (let day = 0; ; day++) {
      const s = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + day,
      )
      if (s >= end) break
      const g = new GravitationismDate(s)
      const id = date.getTime() + day * 24 * 60 * 60 * 1000
      eventList.push({
        start: [s.getFullYear(), s.getMonth() + 1, s.getDate()],
        startInputType: 'local',
        startOutputType: 'local',
        title: `${name}` + (day ? ' ' + day : ''),
        description: `${g.shortString}
${g.fullString}
${date.toISOString()}`,
        uid: `${date.getFullYear()}-${name}-${day ? day + '-' : ''}${id}`,
        end: [s.getFullYear(), s.getMonth() + 1, s.getDate()],
      })
    }
  }
} else {
  for (const month of getMonths()) {
    const { name, start, end } = month
    const days = Math.round(
      (end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000),
    )
    eventList.push({
      ...headers,
      start: [start.getFullYear(), start.getMonth() + 1, start.getDate()],
      end: [end.getFullYear(), end.getMonth() + 1, end.getDate()],
      startInputType: 'local',
      startOutputType: 'local',
      title: name,
      description: `${name}\n${start.toISOString()}\n${days} days`,
      uid: `${start.getFullYear()}-${name}-${start.getTime()}`,
    })
  }
}

const { error, value } = createEvents(eventList, headers)
if (error) throw error
console.log(value)
