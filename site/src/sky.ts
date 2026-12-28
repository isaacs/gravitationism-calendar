// The ring of day and night, as SVG text. This file has no DOM access.
//
// The ring is a clock of 24 hours of solar time. Solar noon is at the
// top and solar midnight is at the bottom. The part of the ring where
// the Sun is up has a color for the height of the Sun. The part where
// the Sun is down is empty.

import { DAY } from './gcal.ts'
import { point, sector } from './wheel.ts'

/** the latitude of Oakland, California, in degrees north */
export const LATITUDE = 37.80675373791954

/** the radii of the ring, in a drawing of 1000 by 1000 */
export const SKY = { in: 462, out: 492 }

// The center of the Sun is this many degrees below the horizon at
// sunrise and at sunset. It is the sum of the bend of light in the air
// and the radius of the Sun.
const HORIZON = -0.833

const RAD = Math.PI / 180
const sin = (degrees: number) => Math.sin(degrees * RAD)
const cos = (degrees: number) => Math.cos(degrees * RAD)

/**
 * The declination of the Sun at an instant, in degrees north of the
 * equator of the Earth. This is the low accuracy method from
 * "Astronomical Algorithms" by Jean Meeus. Its error is less than
 * 0.01 degrees in the years that the site shows.
 */
export const declination = (ms: number): number => {
  // centuries from the start of the year 2000
  const c = (ms / DAY - 10957.5) / 36525
  const mean = 280.46646 + 36000.76983 * c + 0.0003032 * c * c
  const anomaly = 357.52911 + 35999.05029 * c - 0.0001537 * c * c
  const center =
    (1.914602 - 0.004817 * c - 0.000014 * c * c) * sin(anomaly) +
    (0.019993 - 0.000101 * c) * sin(2 * anomaly) +
    0.000289 * sin(3 * anomaly)
  const node = 125.04 - 1934.136 * c
  const longitude = mean + center - 0.00569 - 0.00478 * sin(node)
  const tilt = 23.439291 - 0.0130042 * c + 0.00256 * cos(node)
  return Math.asin(sin(tilt) * sin(longitude)) / RAD
}

/**
 * The height of the Sun above the horizon, in degrees.
 *
 * @param hours the solar time, as hours after solar noon
 */
export const altitude = (
  latitude: number,
  declination: number,
  hours: number,
): number =>
  Math.asin(
    sin(latitude) * sin(declination) +
      cos(latitude) * cos(declination) * cos(hours * 15),
  ) / RAD

/**
 * The time from sunrise to solar noon, in hours. The time from solar
 * noon to sunset is the same. It is 0 when the Sun does not rise, and
 * 12 when the Sun does not set.
 */
export const halfDay = (latitude: number, declination: number): number => {
  const c =
    (sin(HORIZON) - sin(latitude) * sin(declination)) /
    (cos(latitude) * cos(declination))
  return Math.acos(Math.min(1, Math.max(-1, c))) / RAD / 15
}

/**
 * The time from sunrise to sunset at an instant of the year, as text,
 * such as "14 h 47 min".
 */
export const dayLength = (ms: number, latitude: number = LATITUDE) => {
  const minutes = Math.round(halfDay(latitude, declination(ms)) * 120)
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

// the colors of the sky, each with the lowest height of the Sun, in
// degrees, at which the sky has that color
const colors: [
  height: number,
  red: number,
  green: number,
  blue: number,
][] = [
  [0, 255, 79, 154],
  [4, 255, 138, 61],
  [10, 255, 209, 102],
  [17, 191, 240, 224],
  [25, 47, 230, 255],
]

/**
 * The color of the sky for a height of the Sun, in degrees: pink at
 * the horizon, then orange, then gold, then cyan at 25 degrees and up.
 */
export const skyColor = (height: number): string => {
  const h = Math.min(25, Math.max(0, height))
  const i = Math.max(
    1,
    colors.findIndex(c => c[0] >= h),
  )
  const [h0, ...low] = colors[i - 1]!
  const [h1, ...high] = colors[i]!
  const part = (h - h0) / (h1 - h0)
  const mix = low.map((v, k) => Math.round(v + (high[k]! - v) * part))
  return `rgb(${mix.join(' ')})`
}

/** the count of parts of one color in the day part of the ring */
const PARTS = 120

/** the length of the fade past each end of the day part, in turns */
const FADE = 15 / 360

const BOX = 'x="-500" y="-500" width="1000" height="1000"'

/**
 * The day part of the ring at an instant: an arc from sunrise, by way
 * of solar noon at the top, to sunset. Past each end, the color of
 * the horizon fades to nothing.
 */
export const skySvg = (
  ms: number,
  latitude: number = LATITUDE,
): string => {
  const d = declination(ms)
  const half = halfDay(latitude, d)
  // the ends of the day part and of the fade, in turns from the top
  const day = half / 24
  const end = Math.min(0.5, day + FADE)
  const mid = (SKY.in + SKY.out) / 2
  // A mask makes the fade. In a mask, white shows the color and black
  // hides it. The day part is white. Past each end of it is a gradient
  // from white to black. The gradient parts go a small distance into
  // the white part, so that no line shows where they touch.
  const out: string[] = []
  for (const [i, side] of [-1, 1].entries()) {
    const [x1, y1] = point(side * end, mid)
    const [x2, y2] = point(side * day, mid)
    out.push(
      `<linearGradient id="sky-fade-${i}" gradientUnits="userSpaceOnUse" ` +
        `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">` +
        `<stop offset="0" stop-color="#000"/>` +
        `<stop offset="1" stop-color="#fff"/></linearGradient>`,
    )
  }
  out.push(
    `<mask id="sky-fade" maskUnits="userSpaceOnUse" ${BOX}>`,
    `<path fill="#fff" d="${sector(-day, day, SKY.in, SKY.out)}"/>`,
    `<path fill="url(#sky-fade-0)" ` +
      `d="${sector(-end, -day + 0.002, SKY.in, SKY.out)}"/>`,
    `<path fill="url(#sky-fade-1)" ` +
      `d="${sector(day - 0.002, end, SKY.in, SKY.out)}"/>`,
    `</mask>`,
    `<g mask="url(#sky-fade)">`,
  )
  for (let i = 0; i < PARTS; i++) {
    const from = -end + (2 * end * i) / PARTS
    const to = -end + (2 * end * (i + 1)) / PARTS
    const color = skyColor(altitude(latitude, d, (from + to) * 12))
    out.push(
      `<path fill="${color}" stroke="${color}" ` +
        `d="${sector(from, to, SKY.in, SKY.out)}"/>`,
    )
  }
  out.push('</g>')
  return out.join('')
}
