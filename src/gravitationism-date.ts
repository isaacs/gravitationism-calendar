// get the gravitationism calendar data for any iso date

import { type LunarMonth } from './months.ts'
import { seasonNumber, type SolarSeason } from './season.ts'
import { getSeasons } from './season.ts'
import { getMonths } from './months.ts'
import { loadSolarEvents } from './load-solar-events.ts'

// midnight at the start of the local day that contains d
const locday = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate())

const DAY = 24 * 60 * 60 * 1000

// count of local days from one local midnight to another
const daysBetween = (from: Date, to: Date) =>
  Math.round((to.getTime() - from.getTime()) / DAY)

// The last item whose local start day is on or before the local day
// d, or undefined if d is before the first item.
const findLast = <T>(d: Date, list: T[], start: (item: T) => Date) => {
  let lo = -1
  let hi = list.length - 1
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (locday(start(list[mid]!)).getTime() <= d.getTime()) lo = mid
    else hi = mid - 1
  }
  return list[lo]
}

// The last winter solstice of the data. It is the end of the last
// season.
let last: Date | undefined
const lastWinter = () =>
  (last ??= loadSolarEvents()
    .filter(e => e.name === 'winter')
    .at(-1)!.date)

// The local day of the last winter solstice of the data. The data
// has no season for this day or for the days after it.
let end: Date | undefined
const endDay = () => (end ??= locday(lastWinter()))

const TAU = 2 * Math.PI

const days = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const pad2 = (n: number) => String(n).padStart(2, '0')

const capitalize = (s: string) =>
  `${s.charAt(0).toUpperCase()}${s.slice(1)}`

export class GravitationismDate {
  /** the season this date falls in */
  season: SolarSeason
  /** the day within the season, zero-indexed */
  seasonDate: number
  /** gravitationism epoch year */
  year: number
  lunarMonth: LunarMonth
  lunarDate: number
  isoDate: Date
  /**
   * The ecliptic longitude of the Sun at `isoDate`, in radians, from
   * 0 up to 2π. It is 0 at the spring equinox, and each season adds
   * π/4. The value between two solar events is an estimate.
   */
  solarLongitude: number
  fullString: string
  shortString: string

  toString() {
    return this.fullString
  }

  constructor(
    d: Date | GravitationismDate | number | string = new Date(),
  ) {
    const dd =
      d instanceof GravitationismDate
        ? d.isoDate
        : d instanceof Date
          ? d
          : new Date(d)
    this.isoDate = dd
    if (isNaN(dd.getTime())) throw new RangeError('invalid date')
    const ld = locday(dd)
    const season = findLast(ld, getSeasons(), s => s.date)
    const month = findLast(ld, getMonths(), m => m.start)
    if (!season || !month || ld >= endDay()) {
      throw new RangeError(`date out of range: ${dd.toISOString()}`)
    }
    this.season = season
    this.year = season.gyear
    this.seasonDate = daysBetween(locday(season.date), ld)
    this.lunarMonth = month
    this.lunarDate = daysBetween(locday(month.start), ld)
    const seasons = getSeasons()
    const from = season.date.getTime()
    const to = (
      seasons[seasons.indexOf(season) + 1]?.date ?? lastWinter()
    ).getTime()
    const turns =
      0.75 +
      (seasonNumber[season.name] + (dd.getTime() - from) / (to - from)) / 8
    this.solarLongitude = (((turns % 1) + 1) % 1) * TAU
    this.shortString = `G${this.year}-${pad2(seasonNumber[this.season.name])}-${pad2(this.seasonDate)}`
    const monthStr =
      this.lunarMonth.name === 'January' &&
      this.lunarDate === 0 &&
      this.season.name === 'winter' &&
      this.seasonDate === 0
        ? 'Aligned January'
        : (this.lunarDate === 0 ? '' : 'Day ' + this.lunarDate + ' of ') +
          this.lunarMonth.name
    const seasonStr =
      capitalize(this.season.name) +
      (this.seasonDate ? ' ' + this.seasonDate : '')
    this.fullString = `${days[this.isoDate.getDay()]}, G${this.year} ${seasonStr}, ${monthStr}`
  }
}
