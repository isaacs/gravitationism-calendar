// A second implementation of the rules in CONTRACTS.md, made from the
// source data files and not from the code in src. The tests compare
// the code in src with it.

import { readFileSync } from 'node:fs'

const lines = (file: string) =>
  readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8')
    .trim()
    .split('\n')

export const seasonOrder = [
  'winter',
  'imbolc',
  'spring',
  'beltane',
  'summer',
  'lughnasadh',
  'autumn',
  'samhain',
] as const

export const monthOrder = [
  'January',
  'Primember',
  'Duember',
  'Triember',
  'Fourember',
  'Pentember',
  'Sexember',
  'September',
  'October',
  'November',
  'December',
  'Elfember',
  'Fayember',
] as const

export type Event = { name: string; at: number }
export type MonthName = (typeof monthOrder)[number]

/** each line of events.txt, in file order. `at` is epoch ms */
export const allEvents: Event[] = lines('events.txt').map(line => {
  const [name, date] = line.split(' ') as [string, string]
  return { name, at: Date.parse(date) }
})

const isSeason = (name: string): name is (typeof seasonOrder)[number] =>
  (seasonOrder as readonly string[]).includes(name)

/** the solar events that start a season */
export const seasonEvents = allEvents.filter(e => isSeason(e.name))

/** the instants of the winter solstices */
export const solstices = seasonEvents
  .filter(e => e.name === 'winter')
  .map(e => e.at)

/** the instants of the new moons */
export const newMoons = lines('new-moons.txt').map(d => Date.parse(d))

// S3: G0 starts at the winter solstice of December 2023
const g0 = solstices.indexOf(Date.parse('2023-12-22T03:28:00.000Z'))
if (g0 === -1) throw new Error('the data does not have the G0 solstice')

export type Season = {
  name: (typeof seasonOrder)[number]
  number: number
  year: number
  at: number
  end: number
}

/** S1, S2, S3: each season with a known end */
export const seasons: Season[] = []
{
  let year: number | undefined
  for (const [i, e] of seasonEvents.entries()) {
    const next = seasonEvents[i + 1]
    if (e.name === 'winter') year = solstices.indexOf(e.at) - g0
    if (year === undefined || !next || !isSeason(e.name)) continue
    seasons.push({
      name: e.name,
      number: seasonOrder.indexOf(e.name) + 1,
      year,
      at: e.at,
      end: next.at,
    })
  }
}

export type Month = {
  name: (typeof monthOrder)[number]
  start: number
  end: number
}

/** M1 through M6: each lunar month with a known name */
export const months: Month[] = []
{
  let n: number | undefined
  for (const [i, start] of newMoons.entries()) {
    const end = newMoons[i + 1]
    if (end === undefined) break
    // the name is not known after the last solstice of the data
    if (start > solstices[solstices.length - 1]!) break
    if (solstices.some(s => start <= s && s < end)) n = 0
    else if (n !== undefined) n++
    if (n === undefined) continue
    const name = monthOrder[n]
    if (!name) throw new Error(`more than 13 months at ${start}`)
    months.push({ name, start, end })
  }
}

/** the local day that contains an instant, as YYYY-MM-DD */
const pad2 = (n: number) => String(n).padStart(2, '0')

export const localDay = (at: number, zone: string): string =>
  Temporal.Instant.fromEpochMilliseconds(at)
    .toZonedDateTimeISO(zone)
    .toPlainDate()
    .toString()

export const daysBetween = (from: string, to: string): number =>
  Temporal.PlainDate.from(from).until(to).days

export const addDays = (day: string, days: number): string =>
  Temporal.PlainDate.from(day).add({ days }).toString()

const EPOCH = 0

/** R1: the first local day that the data supports */
export const firstDay = (zone: string): string =>
  localDay(seasons.find(s => s.at >= EPOCH)!.at, zone)

/** GC1: the first local day of the first full year */
export const firstYearDay = (zone: string): string =>
  localDay(
    solstices.find(s => s >= EPOCH)!,
    zone,
  )

/** R1: the day after the last local day that the data supports */
export const endDay = (zone: string): string =>
  localDay(solstices[solstices.length - 1]!, zone)

export type Described = {
  day: string
  year: number
  season: (typeof seasonOrder)[number]
  seasonNumber: number
  seasonDay: number
  seasonDays: number
  /** the instant of the solar event, as an ISO string */
  seasonAt: string
  dayOfYear: number
  lunarMonth: (typeof monthOrder)[number]
  lunarMonthStart: number
  lunarDay: number
  aligned: boolean
  short: string
  long: string
}

const weekdays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// the seasons and the months of a zone, by their first local day
const cache = new Map<string, ReturnType<typeof makeTables>>()
const makeTables = (zone: string) => {
  const seasonStart = new Map(
    seasons.map(s => [localDay(s.at, zone), s] as const),
  )
  const monthStart = new Map(
    months.map(m => [localDay(m.start, zone), m] as const),
  )
  return {
    seasonStart,
    monthStart,
    seasonDays: [...seasonStart.keys()],
    monthDays: [...monthStart.keys()],
  }
}
const tables = (zone: string) => {
  const t = cache.get(zone) ?? makeTables(zone)
  cache.set(zone, t)
  return t
}

/**
 * Z1 through Z5, Z8, T1 through T5: each local day of a zone from
 * `from` up to, but not including, `to`.
 */
export function* walk(
  zone: string,
  from: string = firstDay(zone),
  to: string = endDay(zone),
): Generator<Described> {
  const { seasonStart, monthStart, seasonDays, monthDays } = tables(zone)
  let season = seasonStart.get(
    seasonDays.filter(d => d <= from).at(-1) ?? '',
  )
  let month = monthStart.get(monthDays.filter(d => d <= from).at(-1) ?? '')
  if (!season || !month) throw new Error(`no data for ${from} in ${zone}`)
  const first = season
  let yearStart = seasons
    .filter(s => s.name === 'winter' && s.at <= first.at)
    .at(-1)
  for (let day = from; day < to; day = addDays(day, 1)) {
    season = seasonStart.get(day) ?? season
    month = monthStart.get(day) ?? month
    if (season.name === 'winter') yearStart = season
    const seasonFirst = localDay(season.at, zone)
    const seasonDay = daysBetween(seasonFirst, day)
    const lunarDay = daysBetween(localDay(month.start, zone), day)
    const aligned =
      month.name === 'January' &&
      lunarDay === 0 &&
      season.name === 'winter' &&
      seasonDay === 0
    const weekday = weekdays[Temporal.PlainDate.from(day).dayOfWeek - 1]
    const seasonText =
      cap(season.name) + (seasonDay ? ` ${seasonDay}` : '')
    const monthText = aligned
      ? 'Aligned January'
      : lunarDay
        ? `Day ${lunarDay} of ${month.name}`
        : month.name
    yield {
      day,
      year: season.year,
      season: season.name,
      seasonNumber: season.number,
      seasonDay,
      seasonDays: daysBetween(seasonFirst, localDay(season.end, zone)),
      seasonAt: new Date(season.at).toISOString(),
      dayOfYear: yearStart
        ? daysBetween(localDay(yearStart.at, zone), day)
        : -1,
      lunarMonth: month.name,
      lunarMonthStart: month.start,
      lunarDay,
      aligned,
      short: `G${season.year}-${pad2(season.number)}-${pad2(seasonDay)}`,
      long: `${weekday}, G${season.year} ${seasonText}, ${monthText}`,
    }
  }
}

/** one local day of a zone */
export const describeDay = (day: string, zone: string): Described => {
  const [d] = walk(zone, day, addDays(day, 1))
  if (!d) throw new Error(`no data for ${day} in ${zone}`)
  return d
}
