// The wheel of the year, as SVG text. This file has no DOM access.
//
// A position on the wheel is a count of turns. One turn is one
// Gravitationism year, and a whole number is a winter solstice. Time
// goes counterclockwise, as the Earth goes around the Sun when seen
// from the north. Turn 0 is at the top.

import {
  type Apsis,
  capitalize,
  DAY,
  type Gcal,
  type MonthName,
  monthNames,
  type Season,
  type SeasonName,
} from './gcal.ts'
import { icons } from './icons.ts'

/** radii of the rings, in a drawing of 1000 by 1000 */
export const R = {
  hub: 92,
  wedge: 270,
  tick: 287,
  moonIn: 297,
  moonOut: 331,
  icon: 408,
}

// index of the year that contains an instant, kept in the data range
const yearIndex = (cal: Gcal, ms: number) => {
  let lo = 0
  let hi = cal.years.length - 1
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (cal.years[mid]!.at <= ms) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** the position of an instant: the index of its year, and the part done */
export const turns = (cal: Gcal, ms: number): number => {
  const i = yearIndex(cal, ms)
  const y = cal.years[i]!
  return i + (ms - y.at) / (y.end - y.at)
}

/** the instant of a position. The result is in the range of the data. */
export const timeAt = (cal: Gcal, turn: number): number => {
  const last = cal.years.length - 1
  const i = Math.min(last, Math.max(0, Math.floor(turn)))
  const y = cal.years[i]!
  const ms = y.at + (turn - i) * (y.end - y.at)
  return Math.min(cal.years[last]!.end - 1, Math.max(cal.years[0]!.at, ms))
}

const n = (x: number) => String(Math.round(x * 100) / 100)

/** the point at a position and a radius */
export const point = (turn: number, r: number): [x: number, y: number] => {
  const a = turn * 2 * Math.PI
  return [-r * Math.sin(a), -r * Math.cos(a)]
}

const xy = (turn: number, r: number) => point(turn, r).map(n).join(' ')

// the point as the text of two attributes, such as cx and cy
const at = (a: string, b: string, turn: number, r: number) => {
  const [x, y] = point(turn, r)
  return `${a}="${n(x)}" ${b}="${n(y)}"`
}

/** the part of a ring from one position to a later one */
export const sector = (
  from: number,
  to: number,
  r0: number,
  r1: number,
) => {
  const large = to - from > 0.5 ? 1 : 0
  return (
    `M${xy(from, r1)}A${r1} ${r1} 0 ${large} 0 ${xy(to, r1)}` +
    `L${xy(to, r0)}A${r0} ${r0} 0 ${large} 1 ${xy(from, r0)}Z`
  )
}

// A line for text along a ring. It goes clockwise, so that text at
// the top of the wheel reads from left to right. It is for a season
// or a month, which is less than half of the ring.
const textArc = (from: number, to: number, r: number) =>
  `M${xy(to, r)}A${r} ${r} 0 0 1 ${xy(from, r)}`

/**
 * The ecliptic longitude of the Sun at an instant of a season, in
 * turns. One turn is τ radians, and τ is 2π. Each season is 1/8 of a
 * turn. The value between two solar events is an estimate.
 */
export const solarLongitude = (season: Season, ms: number = season.at) =>
  (0.75 +
    (season.number + (ms - season.at) / (season.end - season.at)) / 8) %
  1

const apsisSize = (a: Apsis) => (a.name === 'perihelion' ? 1 : 0.8)

/**
 * The size of the Sun at an instant, as a part of its full size. It
 * is 1 at perihelion, when the Sun is nearest, and 0.8 at aphelion.
 * The value between the two is an estimate.
 */
export const sunSize = (cal: Gcal, ms: number): number => {
  const before = cal.apsides.filter(a => a.at <= ms).at(-1)
  const after = cal.apsides.find(a => a.at > ms)
  const from = before ?? after!
  const to = after ?? before!
  const part = from === to ? 0 : (ms - from.at) / (to.at - from.at)
  const eased = (1 - Math.cos(part * Math.PI)) / 2
  return apsisSize(from) + (apsisSize(to) - apsisSize(from)) * eased
}

// The direction of one point of each icon as it is in icons.ts, in
// degrees clockwise from up.
const iconPoint: Record<SeasonName, number> = {
  winter: 0,
  imbolc: 0,
  spring: 0,
  beltane: 30,
  summer: 180,
  lughnasadh: 30,
  autumn: 0,
  samhain: 0,
}

/**
 * The angle to turn an icon, in degrees clockwise, so that one of its
 * points is in the direction of the center of the wheel. The icon is
 * at a position in turns, counterclockwise from the top.
 */
export const iconAngle = (name: SeasonName, turn: number): number =>
  Math.round((180 - turn * 360 - iconPoint[name]) * 100) / 100

// the first instant of a local day, to the nearest second
const dayStart = (cal: Gcal, day: number) => {
  let before = (day - 1) * DAY
  let after = (day + 1) * DAY
  while (after - before > 1000) {
    const mid = Math.floor((before + after) / 2)
    if (cal.dayOf(mid) < day) before = mid
    else after = mid
  }
  return after
}

/**
 * The parts of the wheel that are the same for all of a year: the
 * seasons, the icons, the perihelion, and the aphelion.
 */
export const yearSvg = (cal: Gcal, index: number): string => {
  const y = cal.years[index]!
  const part = (ms: number) => (ms - y.at) / (y.end - y.at)
  const seasons = cal.seasons.filter(s => s.at >= y.at && s.at < y.end)
  const out: string[] = []
  for (const s of seasons) {
    const from = part(s.at)
    const to = part(s.end)
    const id = `season-${s.name}`
    out.push(
      `<g class="season s-${s.name}" data-at="${s.at}">`,
      `<path class="wedge" d="${sector(from, to, R.hub, R.wedge)}"/>`,
      `<path id="${id}" fill="none" d="${textArc(from, to, R.wedge - 34)}"/>`,
      `<text class="season-name"><textPath href="#${id}" startOffset="50%">` +
        `${capitalize(s.name)}</textPath></text>`,
    )
    out.push(
      `<line class="spoke" ${at('x1', 'y1', from, R.moonOut + 2)} ` +
        `${at('x2', 'y2', from, R.icon - 40)}/>`,
      `<g class="icon" transform="translate(${xy(from, R.icon)})">` +
        `<title>${capitalize(s.name)}</title><circle class="hit" r="46"/>` +
        `<g class="star"><g transform="rotate(${iconAngle(s.name, from)})">` +
        `<path transform="translate(-40 -40) scale(0.8)" d="${icons[s.name]}"/>` +
        `</g></g><g class="upright">` +
        `<text class="lambda" y="56">λ☉ ${solarLongitude(s)}τ</text>` +
        `</g></g>`,
      `</g>`,
    )
  }
  for (const a of cal.apsides.filter(a => a.at >= y.at && a.at < y.end)) {
    out.push(
      `<g class="apsis" transform="translate(${xy(part(a.at), R.hub + 22)})">` +
        `<g class="upright"><title>${capitalize(a.name)}</title>` +
        `<circle r="4"/><text y="-9">${a.name === 'perihelion' ? 'peri' : 'ap'}` +
        `</text></g></g>`,
    )
  }
  return out.join('')
}

/**
 * The look of a lunar month in the ring. It is the same for each
 * month of a name: January and Fayember have their own look, and the
 * months between them are dark, then light, from Primember.
 */
export const monthLook = (name: MonthName): string =>
  name === 'January' || name === 'Fayember'
    ? name.toLowerCase()
    : monthNames.indexOf(name) % 2
      ? 'dark'
      : 'light'

/** how much of a lunar month is done at an instant, 0 through 1 */
export const lunarPart = (cal: Gcal, ms: number): number => {
  const m = cal.months.filter(m => m.at <= ms).at(-1) ?? cal.months[0]!
  return Math.min(1, Math.max(0, (ms - m.at) / (m.end - m.at)))
}

/**
 * The marks of the days, for the half year before an instant and the
 * half year after it. There is one mark at the start of each local
 * day, and a longer mark at the start of each Monday. A mark is faint
 * near the side of the wheel opposite to the instant.
 */
export const daysSvg = (cal: Gcal, ms: number): string => {
  const now = turns(cal, ms)
  const first = cal.years[0]!.at
  const last = cal.years[cal.years.length - 1]!.end
  const today = cal.dayOf(ms)
  const out: string[] = []
  // a half year is less than 184 days
  for (let day = today - 184; day <= today + 184; day++) {
    const at = dayStart(cal, day)
    if (at < first || at >= last) continue
    const turn = turns(cal, at)
    const far = Math.abs(turn - now)
    if (far >= 0.5) continue
    const week = new Date(day * DAY).getUTCDay() === 1
    // 1 for most of the wheel, and less in the last 1/10 of a turn
    const fade = n(Math.min(1, (0.5 - far) * 10))
    out.push(
      `<path class="tick${week ? ' week' : ''}" stroke-opacity="${fade}" ` +
        `d="M${xy(turn, R.wedge + 3)}L${xy(turn, week ? R.tick : R.tick - 9)}"/>`,
    )
  }
  return out.join('')
}

/**
 * The ring of lunar months, for the half year before an instant and
 * the half year after it. A month is faint near the side of the wheel
 * opposite to the instant, where the ring starts and ends.
 */
export const lunarSvg = (cal: Gcal, ms: number): string => {
  const now = turns(cal, ms)
  const first = cal.years[0]!.at
  const last = cal.years[cal.years.length - 1]!.end
  const out: string[] = []
  for (const [i, m] of cal.months.entries()) {
    if (m.end <= first || m.at >= last) continue
    const from = Math.max(turns(cal, Math.max(m.at, first)), now - 0.5)
    const to = Math.min(turns(cal, Math.min(m.end, last - 1)), now + 0.5)
    if (to - from < 0.004) continue
    // 1 at the instant, 0 at the opposite side
    const near = 1 - Math.min(1, Math.abs((from + to) / 2 - now) * 2)
    const opacity = n(Math.min(1, 0.15 + near * 2.2))
    const whole = m.at >= first && to - from > 0.06
    const id = `month-${i}`
    const mid = turns(cal, (m.at + m.end) / 2)
    out.push(
      `<g class="month ${monthLook(m.name)}" opacity="${opacity}">`,
      `<path class="month-arc" d="${sector(from, to, R.moonIn, R.moonOut)}"/>`,
    )
    if (whole) {
      out.push(
        `<path id="${id}" fill="none" d="${textArc(from, to, (R.moonIn + R.moonOut) / 2 - 5)}"/>`,
        `<text class="month-name"><textPath href="#${id}" startOffset="50%">` +
          `${m.name}</textPath></text>`,
      )
    }
    if (m.at >= first && turns(cal, m.at) >= from) {
      out.push(
        `<circle class="new-moon" ${at('cx', 'cy', from, R.moonOut + 11)} r="6.5"/>`,
      )
    }
    if (mid > from && mid < to) {
      out.push(
        `<circle class="full-moon" ${at('cx', 'cy', mid, R.moonOut + 11)} r="6.5"/>`,
      )
    }
    out.push('</g>')
  }
  return out.join('')
}

/**
 * The lit part of the Moon in a circle of radius 1, for a part of the
 * lunar month: 0 is new, 0.5 is full. Seen from the north, the lit
 * part is on the right while the Moon grows.
 */
export const moonPath = (part: number): string => {
  // the edge of the shadow is half of an ellipse with this x radius
  const rx = n(Math.abs(Math.cos(part * 2 * Math.PI)))
  const grows = part < 0.5
  const gibbous = part > 0.25 && part < 0.75
  // from the top to the bottom along the lit limb, then back along
  // the edge of the shadow
  const limb = `A1 1 0 0 ${grows ? 1 : 0} 0 1`
  const edge = `A${rx} 1 0 0 ${grows === gibbous ? 1 : 0} 0 -1`
  return `M0 -1${limb}${edge}Z`
}

/** the name of the phase of the Moon, for a part of the lunar month */
export const phaseName = (part: number): string => {
  const names = [
    'New moon',
    'Waxing crescent',
    'First quarter',
    'Waxing gibbous',
    'Full moon',
    'Waning gibbous',
    'Last quarter',
    'Waning crescent',
  ]
  // the 4 main phases are the nearest 1/28 of the month on each side
  const eighth = part * 8
  const nearest = Math.round(eighth / 2) * 2
  const i =
    Math.abs(eighth - nearest) < 8 / 28
      ? nearest
      : Math.floor(eighth / 2) * 2 + 1
  return names[i % 8]!
}
