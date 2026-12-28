// ubq: not measured: this file runs only in a browser, with a DOM
//
// The page: it draws the wheel, turns it to an instant, and shows the
// Gravitationism date of the local day that contains that instant.

import {
  capitalize,
  DAY,
  dayFromIso,
  Gcal,
  seasonNames,
  type GDay,
  type Packed,
} from './gcal.ts'
import { icons } from './icons.ts'
import { dayLength, skySvg } from './sky.ts'
import {
  daysSvg,
  lunarPart,
  lunarSvg,
  moonPath,
  phaseName,
  point,
  solarLongitude,
  sunSize,
  timeAt,
  turns,
  yearSvg,
} from './wheel.ts'

const $ = <T extends Element = HTMLElement>(id: string) =>
  document.getElementById(id) as unknown as T

const cal = new Gcal((await (await fetch('data.json')).json()) as Packed)
const first = cal.years[0]!.at
// The last instant of the last local day with data. The local day of
// the last winter solstice has no data.
const endDay = new Date(cal.endDay * DAY)
const last =
  new Date(
    endDay.getUTCFullYear(),
    endDay.getUTCMonth(),
    endDay.getUTCDate(),
  ).getTime() - 1

// ---- the parts of the drawing that do not change ----

const halo: string[] = ['<circle r="492"/><circle r="462"/>']
// one mark for each hour of the day, and a longer mark for each 6 hours
for (let i = 0; i < 24; i++) {
  const [x0, y0] = point(i / 24, i % 6 === 0 ? 462 : 478)
  const [x1, y1] = point(i / 24, 492)
  halo.push(`<path d="M${x0} ${y0}L${x1} ${y1}"/>`)
}
$('halo').innerHTML = halo.join('')

const rays: string[] = []
for (let i = 0; i < 24; i++) {
  const [x0, y0] = point(i / 24, 54)
  const [x1, y1] = point(i / 24, i % 2 ? 66 : 80)
  rays.push(`<path d="M${x0} ${y0}L${x1} ${y1}"/>`)
}
$('rays').innerHTML = rays.join('')

// stars at fixed places that look random
let seed = 20231222
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2 ** 31
  return seed / 2 ** 31
}
const stars: string[] = []
for (let i = 0; i < 420; i++) {
  const a = random() * 2 * Math.PI
  const r = Math.sqrt(random()) * 1300
  const light = 0.25 + random() * 0.75
  const size = random() < 0.08 ? 1.2 : 0
  stars.push(
    `${(r * Math.cos(a)).toFixed(0)}px ${(r * Math.sin(a)).toFixed(0)}px 0 ` +
      `${size}px rgba(255,255,255,${light.toFixed(2)})`,
  )
}
$('stars').style.boxShadow = stars.join(',')

$('seasons').innerHTML = seasonNames
  .map(
    name =>
      `<button type="button" class="s-${name}" data-season="${name}" ` +
      `title="${capitalize(name)}"><svg viewBox="0 0 100 100">` +
      `<path d="${icons[name]}"/></svg></button>`,
  )
  .join('')

const dateInput = $<HTMLInputElement>('date')
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone

// ---- the state ----

/** the instant that the wheel shows */
let t = Date.now()
/** true while the wheel follows the clock */
let live = true
/** true while time runs fast */
let playing = false

let shownYear = -1
let shownLunar = NaN
let shownSky = NaN
let shownHash = ''
let hashTimer: ReturnType<typeof setTimeout> | undefined
let upright: Element[] = []

const eventNames: Record<string, string> = {
  winter: 'Winter solstice',
  imbolc: 'Imbolc cross-quarter',
  spring: 'Spring equinox',
  beltane: 'Beltane cross-quarter',
  summer: 'Summer solstice',
  lughnasadh: 'Lughnasadh cross-quarter',
  autumn: 'Autumn equinox',
  samhain: 'Samhain cross-quarter',
}

// the local time of day on a 24 hour clock, such as "1:25" or "16:52"
const time = (ms: number) => {
  const d = new Date(ms)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

// The day and time that the month of a day started, as a Gravitationism
// date such as "G2 Samhain 31, at 16:52".
const monthStart = (d: GDay) => {
  const m = cal.at(d.month.at)
  return (
    `G${m.year} ${capitalize(m.season.name)}` +
    (m.seasonDay ? ` ${m.seasonDay}` : '') +
    `, at ${time(d.month.at)}`
  )
}

const showPanel = (d: GDay) => {
  document.body.dataset.season = d.season.name
  $('short').textContent = d.short
  // Keep each part of the long form on one line. The space after a
  // comma is not in the part, so that a line can end there.
  $('long').replaceChildren(
    ...d.long.split(', ').flatMap((part, i, all) => {
      const span = document.createElement('span')
      span.textContent = part + (i < all.length - 1 ? ',' : '')
      return [span, ' ']
    }),
  )
  $('iso').textContent = `ISO ${d.iso}`
  $('aligned').hidden = !d.aligned

  $('season-icon').setAttribute('d', icons[d.season.name])
  $('season-name').textContent = capitalize(d.season.name)
  $('season-day').textContent =
    `Day ${d.seasonDay}. This season has ${days(d.seasonLength)}`
  $('season-bar').style.width =
    `${(100 * (t - d.season.at)) / (d.season.end - d.season.at)}%`
  // a value that rounds to a full turn is 0
  const lambda =
    (Math.round(solarLongitude(d.season, t) * 1000) % 1000) / 1000
  $('season-sun').textContent =
    `${eventNames[d.season.name]} at ${time(d.season.at)}. ` +
    `Sun at λ ≈ ${lambda.toFixed(3)}τ. ` +
    `Day length ${dayLength(t)}`

  const part = lunarPart(cal, t)
  $('moon-lit').setAttribute('d', moonPath(part))
  $('month-name').textContent = d.aligned
    ? 'Aligned January'
    : d.month.name
  $('month-day').textContent =
    `Day ${d.lunarDay}. This month has ${days(d.monthLength)}`
  $('month-bar').style.width = `${100 * part}%`
  $('moon-phase').textContent =
    `${phaseName(part)}. This month started on ${monthStart(d)}`

  const next = cal.seasons[cal.seasons.indexOf(d.season) + 1]
  const until = cal.dayOf(d.season.end) - d.day
  $('next-name').textContent =
    `Next: ${capitalize(next?.name ?? 'winter')}`
  $('next-when').textContent =
    `${until === 1 ? 'Tomorrow' : `In ${days(until)}`}, ` +
    `at ${time(d.season.end)}`
  const year = cal.years.find(y => y.year === d.year)
  $('year-day').textContent = year
    ? `Day ${d.day - cal.dayOf(year.at)} of year G${d.year}, which has ` +
      `${days(cal.dayOf(year.end) - cal.dayOf(year.at))}`
    : ''

  for (const b of $('seasons').children) {
    b.setAttribute(
      'aria-current',
      String((b as HTMLElement).dataset.season === d.season.name),
    )
  }
  if (document.activeElement !== dateInput) dateInput.value = d.iso
  // the JSON link is for the shown date, in the zone of the browser
  const json = `api/date?date=${d.iso}&tz=${encodeURIComponent(zone)}`
  if ($('json').getAttribute('href') !== json) {
    $('json').setAttribute('href', json)
  }
  const hash = live ? '' : `#${d.iso}`
  if (hash !== shownHash) {
    shownHash = hash
    // Browsers limit how often a page can write the URL, and some throw
    // an error past the limit. Write it when the date stops changing.
    clearTimeout(hashTimer)
    hashTimer = setTimeout(() => {
      history.replaceState(null, '', shownHash || location.pathname)
    }, 250)
  }
}

const render = () => {
  t = Math.min(last, Math.max(first, t))
  const turn = turns(cal, t)
  const index = Math.floor(turn)
  if (index !== shownYear) {
    shownYear = index
    $('year').innerHTML = yearSvg(cal, index)
    upright = [...$('year').querySelectorAll('.upright')]
  }
  // the lunar ring and the day marks change a little with each hour
  // that goes by
  if (!(Math.abs(t - shownLunar) < DAY / 8)) {
    shownLunar = t
    $('lunar').innerHTML = lunarSvg(cal, t)
    $('days').innerHTML = daysSvg(cal, t)
  }
  // the length of the day changes a little with each day that goes by
  if (!(Math.abs(t - shownSky) < DAY / 4)) {
    shownSky = t
    $('sky').innerHTML = skySvg(t)
  }
  const degrees = (turn - index) * 360
  $('spin').setAttribute('transform', `rotate(${degrees})`)
  for (const el of upright)
    el.setAttribute('transform', `rotate(${-degrees})`)
  $('sun-body').setAttribute(
    'transform',
    `scale(${sunSize(cal, t).toFixed(3)})`,
  )
  const d = cal.at(t)
  for (const g of $('year').children) {
    g.classList.toggle(
      'current',
      g.classList.contains(`s-${d.season.name}`),
    )
  }
  showPanel(d)
}

/** go to an instant, and stop following the clock */
const go = (ms: number) => {
  live = false
  playing = false
  t = ms
  render()
}

const goToDay = (isoDate: string) => {
  const [y, m, d] = isoDate.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  // check the text of the date first
  dayFromIso(isoDate)
  go(new Date(y, m - 1, d, 12).getTime())
}

const goLive = () => {
  live = true
  playing = false
  t = Date.now()
  render()
}

const setPlaying = (on: boolean) => {
  playing = on
  if (on) live = false
  $('play').setAttribute('aria-pressed', String(on))
  $('play').textContent = on ? '⏸ Stop' : '⏵ Run'
}

// ---- motion ----

let before = performance.now()
const frame = (now: number) => {
  const seconds = Math.min(0.1, (now - before) / 1000)
  before = now
  if (playing) {
    // 3 days for each second
    t += seconds * 3 * DAY
    if (t >= last) setPlaying(false)
    render()
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

setInterval(() => {
  if (!live) return
  t = Date.now()
  render()
}, 1000)

// ---- controls ----

const wheel = $<SVGSVGElement>('wheel')
let drag: { angle: number; moved: number } | undefined

const angleOf = (e: PointerEvent) => {
  const box = wheel.getBoundingClientRect()
  return Math.atan2(
    e.clientY - (box.top + box.height / 2),
    e.clientX - (box.left + box.width / 2),
  )
}

wheel.addEventListener('pointerdown', e => {
  wheel.setPointerCapture(e.pointerId)
  wheel.classList.add('dragging')
  drag = { angle: angleOf(e), moved: 0 }
})

wheel.addEventListener('pointermove', e => {
  if (!drag) return
  const angle = angleOf(e)
  // the change, in turns, from -0.5 to 0.5
  let change = (angle - drag.angle) / (2 * Math.PI)
  change -= Math.round(change)
  drag.moved += Math.abs(change)
  if (drag.moved > 0.003) {
    live = false
    setPlaying(false)
    // a turn of the wheel in the direction of the clock is later
    t = timeAt(cal, turns(cal, t) + change)
  }
  drag.angle = angle
  if (drag.moved > 0.003) render()
})

const endDrag = (e: PointerEvent) => {
  if (!drag) return
  const { moved } = drag
  drag = undefined
  wheel.classList.remove('dragging')
  if (moved <= 0.003) {
    // a click on an icon goes to the start of that season
    const season = (e.target as Element).closest?.('.season')
    const at = Number((season as SVGElement | null)?.dataset.at)
    if (season && (e.target as Element).closest('.icon')) go(at)
  }
}
wheel.addEventListener('pointerup', endDrag)
wheel.addEventListener('pointercancel', endDrag)

wheel.addEventListener(
  'wheel',
  e => {
    e.preventDefault()
    go(t + (e.deltaY + e.deltaX) * (DAY / 40))
  },
  { passive: false },
)

$('seasons').addEventListener('click', e => {
  const name = (e.target as Element).closest('button')?.dataset.season
  const year = cal.at(t).year
  const season = cal.seasons.find(s => s.year === year && s.name === name)
  if (season) go(season.at)
})

$('prev').addEventListener('click', () => go(t - DAY))
$('next').addEventListener('click', () => go(t + DAY))
$('now').addEventListener('click', goLive)
$('play').addEventListener('click', () => setPlaying(!playing))
// these do nothing after the last one in the data
$('next-aligned').addEventListener('click', () => {
  const at = cal.nextAligned(cal.dayOf(t))
  if (at !== undefined) go(at)
})
$('next-fayember').addEventListener('click', () => {
  const at = cal.nextFayember(cal.dayOf(t))
  if (at !== undefined) go(at)
})
$('controls').addEventListener('submit', e => e.preventDefault())
// The field is text, so that the date is in ISO form in each locale.
dateInput.addEventListener('input', () => dateInput.setCustomValidity(''))
dateInput.addEventListener('change', () => {
  const text = dateInput.value.trim()
  let problem = ''
  try {
    const day = dayFromIso(text)
    if (day < cal.dayOf(first) || day > cal.dayOf(last)) {
      problem = `Use a date from ${cal.at(first).iso} to ${cal.at(last).iso}`
    }
  } catch {
    problem = 'Use the form YYYY-MM-DD'
  }
  dateInput.setCustomValidity(problem)
  if (problem) dateInput.reportValidity()
  else {
    // show the date again if the wheel is on this day now
    dateInput.blur()
    goToDay(text)
  }
})

addEventListener('keydown', e => {
  if (e.target === dateInput || e.metaKey || e.ctrlKey || e.altKey) return
  const season = cal.at(t).season
  const i = cal.seasons.indexOf(season)
  const act: Record<string, () => void> = {
    ArrowRight: () => go(t + DAY),
    ArrowLeft: () => go(t - DAY),
    // to the next solar event, or to the one before
    ArrowUp: () => go(season.end),
    ArrowDown: () =>
      go(
        t - season.at > DAY
          ? season.at
          : (cal.seasons[i - 1]?.at ?? first),
      ),
    Home: goLive,
    ' ': () => setPlaying(!playing),
  }
  const fn = act[e.key]
  if (!fn || (e.key === ' ' && e.target instanceof HTMLButtonElement))
    return
  e.preventDefault()
  fn()
})

const fromHash = () => {
  try {
    goToDay(location.hash.slice(1))
  } catch {
    goLive()
  }
}
addEventListener('hashchange', () => {
  if (location.hash !== shownHash) fromHash()
})
fromHash()
