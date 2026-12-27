// The Gravitationism calendar for the web site and the Worker. It
// obeys the rules of CONTRACTS.md, with no file access: the data is
// an argument. A function gives the local day of an instant, so the
// same code works for the zone of a browser and for a named zone.

export const seasonNames = [
  'winter',
  'imbolc',
  'spring',
  'beltane',
  'summer',
  'lughnasadh',
  'autumn',
  'samhain',
] as const
export type SeasonName = (typeof seasonNames)[number]

export const monthNames = [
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
export type MonthName = (typeof monthNames)[number]

const weekdays = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const MINUTE = 60 * 1000
export const DAY = 24 * 60 * MINUTE

/**
 * The data in a small form. Each time is a count of minutes from the
 * Unix epoch, because the source data has a precision of 1 minute.
 */
export type Packed = {
  /** index of the season name, and the time of the solar event */
  seasons: [name: number, minute: number][]
  /** index of the month name, and the time of the new moon */
  months: [name: number, minute: number][]
  /** 0 (perihelion) or 1 (aphelion), and the time */
  apsides: [kind: number, minute: number][]
  /** the last winter solstice: the end of the last season */
  end: number
  /** the end of the last lunar month */
  monthsEnd: number
}

type When = Date | string
const minute = (d: When) => Math.round(new Date(d).getTime() / MINUTE)

/** make the small form from the data lists of the package */
export const pack = (
  seasons: { name: string; date: When }[],
  months: { name: string; start: When; end: When }[],
  events: { name: string; date: When }[],
): Packed => ({
  seasons: seasons.map(s => [
    seasonNames.indexOf(s.name as SeasonName),
    minute(s.date),
  ]),
  months: months.map(m => [
    monthNames.indexOf(m.name as MonthName),
    minute(m.start),
  ]),
  apsides: events
    .filter(e => e.name === 'perihelion' || e.name === 'aphelion')
    .map(e => [e.name === 'perihelion' ? 0 : 1, minute(e.date)]),
  end: minute(events.filter(e => e.name === 'winter').at(-1)!.date),
  monthsEnd: minute(months.at(-1)!.end),
})

/**
 * Gives the local day of an instant, as a count of days from
 * 1970-01-01.
 */
export type DayOf = (ms: number) => number

/** the local day in the zone of the system */
export const localDayOf: DayOf = ms => {
  const d = new Date(ms)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}

/** the local day in a named zone */
export const zoneDayOf = (timeZone: string): DayOf => {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  })
  return ms => {
    const part = Object.fromEntries(
      format.formatToParts(ms).map(p => [p.type, Number(p.value)]),
    ) as { year: number; month: number; day: number }
    return Date.UTC(part.year, part.month - 1, part.day) / DAY
  }
}

/** the day count of an ISO date, such as 2026-03-13 */
export const dayFromIso = (iso: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  const day = m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) / DAY : NaN
  if (isNaN(day) || isoFromDay(day) !== iso) {
    throw new RangeError(`invalid date: ${iso}`)
  }
  return day
}

export const isoFromDay = (day: number): string =>
  new Date(day * DAY).toISOString().slice(0, 10)

export type Season = {
  name: SeasonName
  /** 1 (winter) through 8 (samhain) */
  number: number
  year: number
  /** the instant of the solar event, in ms */
  at: number
  /** the instant of the next solar event */
  end: number
}

export type Month = {
  name: MonthName
  /** the instant of the new moon, in ms */
  at: number
  /** the instant of the next new moon */
  end: number
}

export type Year = { year: number; at: number; end: number }

export type Apsis = { name: 'perihelion' | 'aphelion'; at: number }

export type GDay = {
  /** count of days from 1970-01-01 */
  day: number
  iso: string
  weekday: string
  year: number
  season: Season
  seasonDay: number
  /** count of local days in the season */
  seasonLength: number
  month: Month
  lunarDay: number
  /** count of local days in the lunar month */
  monthLength: number
  aligned: boolean
  short: string
  long: string
}

// index of the last number in a sorted list that is not more than n
const findLast = (list: number[], n: number) => {
  let lo = -1
  let hi = list.length - 1
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (list[mid]! <= n) lo = mid
    else hi = mid - 1
  }
  return lo
}

const pad2 = (n: number) => String(n).padStart(2, '0')

export const capitalize = (s: string) =>
  s.charAt(0).toUpperCase() + s.slice(1)

export class Gcal {
  readonly seasons: Season[]
  readonly months: Month[]
  readonly apsides: Apsis[]
  /** each full year of the data */
  readonly years: Year[]
  readonly dayOf: DayOf
  /** the first local day with data */
  readonly firstDay: number
  /** the first local day of the first full year */
  readonly firstYearDay: number
  /** the local day after the last day with data */
  readonly endDay: number

  // the first local day of each season and each month, then of the
  // one after the last
  #seasonDays: number[]
  #monthDays: number[]

  constructor(data: Packed, dayOf: DayOf = localDayOf) {
    this.dayOf = dayOf
    const end = data.end * MINUTE
    this.seasons = data.seasons.map(([n, m], i) => {
      const at = m * MINUTE
      const next = data.seasons[i + 1]
      // S3: a winter starts the year after the CE year of its solstice
      const year = new Date(at).getUTCFullYear() - 2024 + (n === 0 ? 1 : 0)
      return {
        name: seasonNames[n]!,
        number: n + 1,
        year,
        at,
        end: next ? next[1] * MINUTE : end,
      }
    })
    this.months = data.months.map(([n, m], i) => {
      const next = data.months[i + 1]
      return {
        name: monthNames[n]!,
        at: m * MINUTE,
        end: (next ? next[1] : data.monthsEnd) * MINUTE,
      }
    })
    this.apsides = data.apsides.map(([kind, m]) => ({
      name: kind === 0 ? 'perihelion' : 'aphelion',
      at: m * MINUTE,
    }))
    const winters = this.seasons.filter(s => s.name === 'winter')
    this.years = winters.map((w, i) => ({
      year: w.year,
      at: w.at,
      end: winters[i + 1]?.at ?? end,
    }))
    this.#seasonDays = [...this.seasons.map(s => dayOf(s.at)), dayOf(end)]
    this.#monthDays = [
      ...this.months.map(m => dayOf(m.at)),
      dayOf(data.monthsEnd * MINUTE),
    ]
    this.firstDay = this.#seasonDays[0]!
    this.firstYearDay = dayOf(winters[0]!.at)
    this.endDay = dayOf(end)
  }

  /** the calendar date of a local day */
  describe(day: number): GDay {
    const s = findLast(this.#seasonDays, day)
    const m = findLast(this.#monthDays, day)
    const season = this.seasons[s]
    const month = this.months[m]
    if (
      !Number.isInteger(day) ||
      !season ||
      !month ||
      day >= this.endDay
    ) {
      throw new RangeError(
        `date out of range: ${Number.isInteger(day) ? isoFromDay(day) : day}`,
      )
    }
    const seasonDay = day - this.#seasonDays[s]!
    const lunarDay = day - this.#monthDays[m]!
    // Z8: January and winter start on the same local day
    const aligned =
      month.name === 'January' &&
      lunarDay === 0 &&
      season.name === 'winter' &&
      seasonDay === 0
    const weekday = weekdays[new Date(day * DAY).getUTCDay()]!
    const seasonText =
      capitalize(season.name) + (seasonDay ? ` ${seasonDay}` : '')
    const monthText = aligned
      ? 'Aligned January'
      : lunarDay
        ? `Day ${lunarDay} of ${month.name}`
        : month.name
    return {
      day,
      iso: isoFromDay(day),
      weekday,
      year: season.year,
      season,
      seasonDay,
      seasonLength: this.#seasonDays[s + 1]! - this.#seasonDays[s]!,
      month,
      lunarDay,
      monthLength: this.#monthDays[m + 1]! - this.#monthDays[m]!,
      aligned,
      short: `G${season.year}-${pad2(season.number)}-${pad2(seasonDay)}`,
      long: `${weekday}, G${season.year} ${seasonText}, ${monthText}`,
    }
  }

  /** the calendar date of the local day that contains an instant */
  at(ms: number): GDay {
    return this.describe(this.dayOf(ms))
  }

  /**
   * The start of the first Fayember that starts after a local day.
   * There is none after the last one in the data.
   */
  nextFayember(day: number): number | undefined {
    return this.months.find(
      (m, i) => m.name === 'Fayember' && this.#monthDays[i]! > day,
    )?.at
  }

  /**
   * An instant in the first Aligned January after a local day (Z8).
   * It is the later one of the new moon and the winter solstice.
   * There is none after the last one in the data.
   */
  nextAligned(day: number): number | undefined {
    for (const [i, m] of this.months.entries()) {
      const start = this.#monthDays[i]!
      if (m.name !== 'January' || start <= day) continue
      const winter = this.seasons.find(
        (s, j) => s.name === 'winter' && this.#seasonDays[j] === start,
      )
      if (winter) return Math.max(m.at, winter.at)
    }
    return undefined
  }
}
