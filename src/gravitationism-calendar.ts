/// <reference lib="esnext.temporal" preserve="true" />
// A calendar for use with Temporal objects.
//
// Temporal does not accept custom calendar objects, so this class
// converts between ISO 8601 Temporal.PlainDate objects and the
// fields of the Gravitationism calendar.

import { getMonths, type LunarMonthName } from './months.ts'
import { getSeasons, type SeasonName } from './season.ts'

const SEASONS = 8

export type GravitationismDateLike =
  | Temporal.PlainDate
  | Temporal.PlainDateTime
  | Temporal.ZonedDateTime
  | string

export type GravitationismDateFields = {
  /** Gravitationism epoch year */
  year: number
  /** season number, 1 (winter) through 8 (samhain) */
  month?: number
  /** `M01` (winter) through `M08` (samhain) */
  monthCode?: string
  /** day within the season, zero-indexed */
  day: number
}

export type GravitationismOverflow = { overflow?: 'constrain' | 'reject' }

export type GravitationismLargestUnit = {
  largestUnit?:
    | 'year'
    | 'years'
    | 'month'
    | 'months'
    | 'week'
    | 'weeks'
    | 'day'
    | 'days'
}

const localDate = (d: Date, timeZone: string) =>
  Temporal.Instant.fromEpochMilliseconds(d.getTime())
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()

// index of the last date in a sorted list that is not after d, or -1
const findLast = (dates: Temporal.PlainDate[], d: Temporal.PlainDate) => {
  let lo = -1
  let hi = dates.length - 1
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (Temporal.PlainDate.compare(dates[mid]!, d) <= 0) lo = mid
    else hi = mid - 1
  }
  return lo
}

const clamp = (
  name: string,
  n: number,
  min: number,
  max: number,
  { overflow }: GravitationismOverflow,
) => {
  if (!Number.isInteger(n)) {
    throw new RangeError(`${name} must be an integer: ${n}`)
  }
  if (n >= min && n <= max) return n
  if (overflow === 'reject') {
    throw new RangeError(`${name} out of range: ${n}`)
  }
  return Math.min(max, Math.max(min, n))
}

/**
 * The Gravitationism calendar, for use with Temporal objects.
 *
 * The year is the Gravitationism epoch year. The months are the 8
 * solar seasons, numbered from 1 (winter). The day is the day within
 * the season, counted from 0.
 *
 * A season starts on the local day that contains the moment of the
 * solar event, so the calendar is specific to a time zone.
 *
 * All methods that return a date return a `Temporal.PlainDate` in the
 * ISO 8601 calendar.
 */
export class GravitationismCalendar {
  readonly id = 'gravitationism'
  readonly timeZone: string

  // first day of each season, then the day after the last season
  #seasons: Temporal.PlainDate[]
  #seasonNames: SeasonName[]
  // first day of each lunar month
  #months: Temporal.PlainDate[]
  #monthNames: LunarMonthName[]
  // index of the first winter, and the year that it starts
  #winter: number
  #firstYear: number
  #lastYear: number

  constructor(timeZone: string = Temporal.Now.timeZoneId()) {
    this.timeZone = timeZone
    const seasons = getSeasons()
    const lastSeason = seasons[seasons.length - 1]!
    this.#seasons = seasons.map(s => localDate(s.date, timeZone))
    this.#seasons.push(
      this.#seasons[seasons.length - 1]!.add({ days: lastSeason.days }),
    )
    this.#seasonNames = seasons.map(s => s.name)
    this.#winter = this.#seasonNames.indexOf('winter')
    this.#firstYear = seasons[this.#winter]!.gyear
    this.#lastYear = lastSeason.gyear

    const months = getMonths()
    this.#months = months.map(m => localDate(m.start, timeZone))
    this.#monthNames = months.map(m => m.name)
    // The data stops before the last year ends. The month after the
    // last month in the data is January.
    this.#months.push(localDate(months[months.length - 1]!.end, timeZone))
    this.#monthNames.push('January')
  }

  // the ISO date, and the index of the season that contains it
  #find(date: GravitationismDateLike) {
    const iso = Temporal.PlainDate.from(date).withCalendar('iso8601')
    const i = findLast(this.#seasons, iso)
    if (i < this.#winter || i >= this.#seasons.length - 1) {
      throw new RangeError(`date out of range: ${iso}`)
    }
    return { iso, i }
  }

  // index of the winter that starts the year of season i
  #yearStart(i: number) {
    return i - ((i - this.#winter) % SEASONS)
  }

  #days(from: number, to: number) {
    return this.#seasons[from]!.until(this.#seasons[to]!).days
  }

  /** Gravitationism epoch year */
  year(date: GravitationismDateLike): number {
    const { i } = this.#find(date)
    return this.#firstYear + Math.floor((i - this.#winter) / SEASONS)
  }

  /** season number, 1 (winter) through 8 (samhain) */
  month(date: GravitationismDateLike): number {
    const { i } = this.#find(date)
    return ((i - this.#winter) % SEASONS) + 1
  }

  /** `M01` (winter) through `M08` (samhain) */
  monthCode(date: GravitationismDateLike): string {
    return `M0${this.month(date)}`
  }

  /** name of the season */
  season(date: GravitationismDateLike): SeasonName {
    return this.#seasonNames[this.#find(date).i]!
  }

  /** day within the season, zero-indexed */
  day(date: GravitationismDateLike): number {
    const { iso, i } = this.#find(date)
    return this.#seasons[i]!.until(iso).days
  }

  /** day of the week, 1 (Monday) through 7 (Sunday) */
  dayOfWeek(date: GravitationismDateLike): number {
    return this.#find(date).iso.dayOfWeek
  }

  /** day within the year, zero-indexed */
  dayOfYear(date: GravitationismDateLike): number {
    const { iso, i } = this.#find(date)
    return this.#seasons[this.#yearStart(i)]!.until(iso).days
  }

  daysInWeek(): number {
    return 7
  }

  /** number of days in the season */
  daysInMonth(date: GravitationismDateLike): number {
    const { i } = this.#find(date)
    return this.#days(i, i + 1)
  }

  daysInYear(date: GravitationismDateLike): number {
    const w = this.#yearStart(this.#find(date).i)
    return this.#days(w, w + SEASONS)
  }

  monthsInYear(): number {
    return SEASONS
  }

  /** true if the year has 366 days */
  inLeapYear(date: GravitationismDateLike): boolean {
    return this.daysInYear(date) > 365
  }

  /** name of the lunar month */
  lunarMonth(date: GravitationismDateLike): LunarMonthName {
    return this.#monthNames[findLast(this.#months, this.#find(date).iso)]!
  }

  /** day within the lunar month, zero-indexed */
  lunarDay(date: GravitationismDateLike): number {
    const { iso } = this.#find(date)
    return this.#months[findLast(this.#months, iso)]!.until(iso).days
  }

  /** the ISO 8601 date for a set of Gravitationism calendar fields */
  dateFromFields(
    fields: GravitationismDateFields,
    options: GravitationismOverflow = {},
  ): Temporal.PlainDate {
    let { year, month, monthCode, day } = fields
    if (monthCode !== undefined) {
      const m = /^M0([1-8])$/.exec(monthCode)
      if (!m) throw new RangeError(`invalid monthCode: ${monthCode}`)
      const n = Number(m[1])
      if (month !== undefined && month !== n) {
        throw new RangeError('month and monthCode do not match')
      }
      month = n
    }
    if (month === undefined) {
      throw new TypeError('month or monthCode is required')
    }
    // a year outside of the data is an error for all overflow values
    clamp('year', year, this.#firstYear, this.#lastYear, {
      overflow: 'reject',
    })
    month = clamp('month', month, 1, SEASONS, options)
    const i = this.#winter + (year - this.#firstYear) * SEASONS + month - 1
    day = clamp('day', day, 0, this.#days(i, i + 1) - 1, options)
    return this.#seasons[i]!.add({ days: day })
  }

  /**
   * Add a duration to a date. Years and months are Gravitationism
   * years and seasons.
   */
  dateAdd(
    date: GravitationismDateLike,
    duration: Temporal.Duration | Temporal.DurationLike | string,
    options: GravitationismOverflow = {},
  ): Temporal.PlainDate {
    const dur = Temporal.Duration.from(duration)
    const { iso, i } = this.#find(date)
    // seasons since the first winter
    const n = i - this.#winter + dur.years * SEASONS + dur.months
    const moved = this.dateFromFields(
      {
        year: this.#firstYear + Math.floor(n / SEASONS),
        month: (((n % SEASONS) + SEASONS) % SEASONS) + 1,
        day: this.#seasons[i]!.until(iso).days,
      },
      options,
    )
    return this.#find(moved.add(dur.with({ years: 0, months: 0 }))).iso
  }

  /**
   * The duration from one date to another. Years and months are
   * Gravitationism years and seasons.
   */
  dateUntil(
    one: GravitationismDateLike,
    two: GravitationismDateLike,
    { largestUnit = 'day' }: GravitationismLargestUnit = {},
  ): Temporal.Duration {
    const a = this.#find(one)
    const b = this.#find(two)
    const unit = largestUnit.replace(/s$/, '')
    if (unit !== 'year' && unit !== 'month') {
      return a.iso.until(b.iso, { largestUnit })
    }
    const sign = Temporal.PlainDate.compare(b.iso, a.iso)
    let months = b.i - a.i
    let mid = this.dateAdd(a.iso, { months })
    if (sign * Temporal.PlainDate.compare(mid, b.iso) > 0) {
      months -= sign
      mid = this.dateAdd(a.iso, { months })
    }
    const days = mid.until(b.iso).days
    return unit === 'year' ?
        new Temporal.Duration(
          Math.trunc(months / SEASONS),
          months % SEASONS,
          0,
          days,
        )
      : new Temporal.Duration(0, months, 0, days)
  }
}
