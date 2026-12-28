// The calendar code of the web site and its Worker. It must give the
// same results as the rules of CONTRACTS.md.

import { assert, describe, fakeClock, markSource, test } from 'ubqtest'
import { getMonths, getSeasons, loadSolarEvents } from '../src/index.ts'
import {
  DAY,
  dayFromIso,
  Gcal,
  isoFromDay,
  localDayOf,
  monthNames,
  pack,
  seasonNames,
  zoneDayOf,
} from '../site/src/gcal.ts'
import { icons } from '../site/src/icons.ts'
import {
  iconAngle,
  lunarPart,
  lunarSvg,
  monthLook,
  moonPath,
  phaseName,
  point,
  R,
  sector,
  solarLongitude,
  sunSize,
  timeAt,
  turns,
  yearSvg,
} from '../site/src/wheel.ts'
import worker from '../site/worker.ts'
import {
  endDay,
  firstDay,
  firstYearDay,
  localDay,
  monthOrder,
  seasonOrder,
  walk,
} from './oracle.ts'

markSource('data')

const zone = Temporal.Now.timeZoneId()
const data = pack(getSeasons(), getMonths(), loadSolarEvents())
const cal = new Gcal(data)
const at = (iso: string) => Date.parse(iso)

describe('gcal', () => {
  test('the names are the names of the rules', () => {
    assert.deepEqual([...seasonNames], [...seasonOrder])
    assert.deepEqual([...monthNames], [...monthOrder])
  })

  test('pack keeps each season, month, perihelion, and aphelion', () => {
    assert.equal(data.seasons.length, getSeasons().length)
    assert.equal(data.months.length, getMonths().length)
    assert.equal(data.apsides.length, 2 * (2100 - 1970 + 1))
    assert.deepEqual(data.seasons[0], [
      1,
      at('1970-02-04T05:46Z') / 60_000,
    ])
    assert.deepEqual(data.months[0], [1, at('1970-01-07T20:35Z') / 60_000])
    assert.deepEqual(data.apsides[0], [
      0,
      at('1970-01-03T04:22Z') / 60_000,
    ])
    assert.equal(data.end, at('2100-12-21T19:53Z') / 60_000)
    assert.equal(data.monthsEnd, at('2100-12-30T23:58Z') / 60_000)
    // dates as text, as in a JSON file, give the same result
    const text = <T>(list: T[]) => JSON.parse(JSON.stringify(list)) as T[]
    assert.deepEqual(
      pack(text(getSeasons()), text(getMonths()), text(loadSolarEvents())),
      data,
    )
  })

  test('the lists have the instants of the data', () => {
    assert.deepEqual(
      cal.seasons.map(s => [s.name, s.number, s.year, s.at]),
      getSeasons().map(s => [
        s.name,
        seasonOrder.indexOf(s.name),
        s.gyear,
        s.date.getTime(),
      ]),
    )
    assert.deepEqual(
      cal.months.map(m => ({ name: m.name, start: m.at, end: m.end })),
      getMonths().map(m => ({
        name: m.name,
        start: m.start.getTime(),
        end: m.end.getTime(),
      })),
    )
    assert.equal(cal.seasons.at(-1)?.end, at('2100-12-21T19:53Z'))
    assert.equal(cal.seasons[0]?.end, cal.seasons[1]?.at)
    assert.equal(cal.years.length, 130)
    assert.deepEqual(cal.years[0], {
      year: -53,
      at: at('1970-12-22T06:36Z'),
      end: at('1971-12-22T12:24Z'),
    })
    assert.match(cal.years.at(-1), {
      year: 76,
      end: at('2100-12-21T19:53Z'),
    })
    assert.deepEqual(cal.apsides[1], {
      name: 'aphelion',
      at: at('1970-07-04T19:16Z'),
    })
  })

  test(`each day in range, in ${zone}`, { timeout: 60_000 }, () => {
    const bad: unknown[] = []
    let count = 0
    for (const d of walk(zone)) {
      count++
      const g = cal.describe(dayFromIso(d.day))
      const got = [
        g.iso,
        g.year,
        g.season.name,
        g.seasonDay,
        g.seasonLength,
        g.month.name,
        g.month.at,
        g.lunarDay,
        g.aligned,
        g.short,
        g.long,
      ]
      const want: typeof got = [
        d.day,
        d.year,
        d.season,
        d.seasonDay,
        d.seasonDays,
        d.lunarMonth,
        d.lunarMonthStart,
        d.lunarDay,
        d.aligned,
        d.short,
        d.long,
      ]
      if (JSON.stringify(got) !== JSON.stringify(want)) {
        bad.push({ got, want })
        if (bad.length >= 5) break
      }
    }
    assert.deepEqual(bad, [])
    assert.greaterThan(count, 47_000)
  })

  test(`each Aligned January and each Fayember, in ${zone}`, () => {
    const aligned: string[] = []
    const fayembers: string[] = []
    for (const d of walk(zone)) {
      if (d.aligned) aligned.push(d.day)
      if (d.lunarMonth === 'Fayember' && d.lunarDay === 0) {
        fayembers.push(d.day)
      }
    }
    // go from one to the next, from the day before the first day
    const each = (next: (day: number) => number | undefined) => {
      const found: string[] = []
      let day = cal.firstDay - 1
      for (let at = next(day); at !== undefined; at = next(day)) {
        const g = cal.at(at)
        found.push(g.iso)
        day = g.day
      }
      return found
    }
    assert.deepEqual(
      each(day => cal.nextAligned(day)),
      aligned,
    )
    assert.deepEqual(
      each(day => cal.nextFayember(day)),
      fayembers,
    )
    assert.greaterThan(aligned.length, 0)
    assert.greaterThan(fayembers.length, 40)
    // a jump from a day of the event goes to the one after it
    const first = dayFromIso(aligned[0]!)
    assert.equal(cal.at(cal.nextAligned(first - 1)!).day, first)
    const after = cal.nextAligned(first)
    assert.notEqual(after && cal.at(after).day, first)
  })

  test('lunar months of 29 or 30 days', () => {
    const lengths = new Set<number>()
    for (let day = cal.firstYearDay; day < cal.endDay; day += 7) {
      lengths.add(cal.describe(day).monthLength)
    }
    assert.deepEqual([...lengths].sort(), [29, 30])
  })

  test('the range of the data', () => {
    assert.equal(isoFromDay(cal.firstDay), firstDay(zone))
    assert.equal(isoFromDay(cal.firstYearDay), firstYearDay(zone))
    assert.equal(isoFromDay(cal.endDay), endDay(zone))
    assert.equal(cal.describe(cal.firstDay).short, 'G-54-01-00')
    assert.equal(cal.describe(cal.endDay - 1).year, 76)
    assert.throws(
      () => cal.describe(cal.firstDay - 1),
      /date out of range: 1970/,
    )
    assert.throws(() => cal.describe(cal.endDay), RangeError)
    assert.throws(
      () => cal.describe(20_000.5),
      /date out of range: 20000.5/,
    )
    assert.throws(() => cal.describe(NaN), RangeError)
  })

  test('at gives the day that contains an instant', () => {
    const noon = new Date(2026, 2, 13, 12).getTime()
    assert.equal(cal.at(noon).iso, '2026-03-13')
    assert.equal(cal.at(noon).weekday, 'Friday')
    assert.equal(localDayOf(noon), dayFromIso('2026-03-13'))
    assert.equal(
      localDayOf(new Date(2026, 2, 13, 23, 59, 59).getTime()) * DAY,
      at('2026-03-13T00:00Z'),
    )
  })

  test('ISO dates', () => {
    assert.equal(dayFromIso('1970-01-01'), 0)
    assert.equal(dayFromIso('2026-03-13'), 20_525)
    assert.equal(isoFromDay(20_525), '2026-03-13')
    for (const bad of [
      '',
      '2026-3-13',
      '2026-02-30',
      '2026-13-01',
      'today',
      '2026-03-13T12:00',
    ]) {
      assert.throws(() => dayFromIso(bad), /invalid date/, bad)
    }
  })

  for (const z of [
    'America/Los_Angeles',
    'UTC',
    'Asia/Kolkata',
    'Pacific/Tongatapu',
  ]) {
    test(`a named zone: ${z}`, () => {
      const dayOf = zoneDayOf(z)
      const bad = getSeasons()
        .map(s => s.date.getTime())
        .filter(ms => isoFromDay(dayOf(ms)) !== localDay(ms, z))
      assert.deepEqual(bad, [])
      const c = new Gcal(data, dayOf)
      const want = [...walk(z, '2033-12-01', '2034-01-10')]
      assert.deepEqual(
        want.map(d => c.describe(dayFromIso(d.day)).long),
        want.map(d => d.long),
      )
    })
  }

  test('a zone that is not known is an error', () => {
    assert.throws(() => zoneDayOf('Mars/Olympus_Mons'), RangeError)
  })
})

describe('wheel', () => {
  const g2 = cal.years.findIndex(y => y.year === 2)
  const year = cal.years[g2]!

  test('a position is the year and the part of it that is done', () => {
    assert.equal(turns(cal, year.at), g2)
    assert.equal(turns(cal, (year.at + year.end) / 2), g2 + 0.5)
    assert.close(turns(cal, year.end - 1), g2 + 1, 6)
    assert.equal(turns(cal, year.end), g2 + 1)
    // out of the range of the data
    assert.lessThan(turns(cal, 0), 0)
    assert.greaterThan(turns(cal, at('2200-01-01')), cal.years.length)
  })

  test('timeAt is the inverse of turns, in the range of the data', () => {
    for (const ms of [
      year.at,
      year.at + 12_345_678,
      year.end - 1,
      at('2000-06-15T03:00Z'),
    ]) {
      assert.close(timeAt(cal, turns(cal, ms)), ms, 0)
    }
    assert.equal(timeAt(cal, -3), cal.years[0]!.at)
    assert.equal(timeAt(cal, 999), cal.years.at(-1)!.end - 1)
    assert.equal(timeAt(cal, cal.years.length), cal.years.at(-1)!.end - 1)
  })

  test('time goes counterclockwise from the top', () => {
    // + 0 makes -0 into 0
    const round = ([x, y]: [number, number]) => [
      Math.round(x) + 0,
      Math.round(y) + 0,
    ]
    assert.deepEqual(round(point(0, 100)), [0, -100])
    assert.deepEqual(round(point(0.25, 100)), [-100, 0])
    assert.deepEqual(round(point(0.5, 100)), [0, 100])
    assert.deepEqual(round(point(0.75, 100)), [100, 0])
    assert.deepEqual(round(point(1, 100)), [0, -100])
  })

  test('a sector is a part of a ring', () => {
    assert.equal(
      sector(0, 0.25, 100, 200),
      'M0 -200A200 200 0 0 0 -200 0L-100 0A100 100 0 0 1 0 -100Z',
    )
    // more than half of the ring uses the large arc
    assert.match(
      sector(0, 0.75, 100, 200),
      /^M0 -200A200 200 0 1 0 200 0L/,
    )
  })

  test('the Sun moves 1/8 of a turn in each season', () => {
    const seasons = cal.seasons.filter(s => s.year === 2)
    assert.deepEqual(
      seasons.map(s => solarLongitude(s)),
      [0.75, 0.875, 0, 0.125, 0.25, 0.375, 0.5, 0.625],
    )
    const spring = seasons[2]!
    assert.equal(
      solarLongitude(spring, (spring.at + spring.end) / 2),
      0.0625,
    )
  })

  test('the Sun is full size at perihelion, 0.8 at aphelion', () => {
    const i = cal.apsides.findIndex(a => a.name === 'perihelion')
    const peri = cal.apsides[i]!
    const ap = cal.apsides[i + 1]!
    assert.equal(ap.name, 'aphelion')
    assert.equal(sunSize(cal, peri.at), 1)
    assert.equal(sunSize(cal, ap.at), 0.8)
    const mid = sunSize(cal, (peri.at + ap.at) / 2)
    assert(Math.abs(mid - 0.9) < 1e-9, `size at the middle: ${mid}`)
    // nearer to the perihelion, the Sun is larger
    assert(sunSize(cal, peri.at + (ap.at - peri.at) / 4) > 0.9)
    // outside the data, the size is that of the nearest apsis
    const first = cal.apsides[0]!
    const last = cal.apsides.at(-1)!
    const size = { perihelion: 1, aphelion: 0.8 }
    assert.equal(sunSize(cal, first.at - DAY), size[first.name])
    assert.equal(sunSize(cal, last.at + DAY), size[last.name])
  })

  test('one point of each icon is in the direction of the center', () => {
    // On the seasonal calendar, summer is at the top and winter is at
    // the bottom. These icons are in icons.ts as they are there.
    assert.equal(iconAngle('summer', 0), 0)
    assert.equal(iconAngle('winter', 0.5), 0)
    // a star at the top has its point down
    assert.equal(iconAngle('winter', 0), 180)
    assert.equal(iconAngle('autumn', 0.25), 90)
    // the cross-quarter icons there are each 15 degrees from a 6 part
    // shape that has a point up
    for (const [name, turn] of [
      ['imbolc', 5 / 8],
      ['beltane', 7 / 8],
      ['lughnasadh', 1 / 8],
      ['samhain', 3 / 8],
    ] as const) {
      const fromUp = ((iconAngle(name, turn) % 60) + 60) % 60
      assert([15, 45].includes(fromUp), `${name}: ${fromUp}`)
    }
  })

  test('the year has 8 seasons, each with its icon and its days', () => {
    const svg = yearSvg(cal, g2)
    for (const name of seasonNames) {
      assert.contains(svg, `<g class="season s-${name}"`)
      assert.contains(svg, icons[name])
      assert.contains(
        svg,
        `>${name.charAt(0).toUpperCase()}${name.slice(1)}</textPath>`,
      )
    }
    assert.equal(svg.match(/class="wedge"/g)?.length, 8)
    // one mark at each local midnight of the year
    const year = cal.years[g2]!
    const firstDay = cal.dayOf(year.at)
    const days = cal.dayOf(year.end) - firstDay
    assert.equal(svg.match(/class="tick( week)?"/g)?.length, days)
    assert(days === 365 || days === 366, `days in the year: ${days}`)
    // a longer mark at the start of each Monday
    let mondays = 0
    for (let d = firstDay + 1; d <= firstDay + days; d++) {
      if (new Date(d * DAY).getUTCDay() === 1) mondays++
    }
    assert.equal(svg.match(/class="tick week"/g)?.length, mondays)
    assert(mondays === 52 || mondays === 53, `Mondays: ${mondays}`)
    // winter starts at the top, and its icon is there
    assert.contains(
      svg,
      `<g class="icon" transform="translate(0 -${R.icon})">`,
    )
    // the point of the winter star is down, in the direction of the hub
    assert.contains(svg, '<g class="star"><g transform="rotate(180)">')
    assert.contains(svg, `data-at="${year.at}"`)
    assert.equal(svg.match(/class="apsis"/g)?.length, 2)
    assert.contains(svg, '<title>Perihelion</title>')
    assert.contains(svg, '<title>Aphelion</title>')
    assert.notContains(svg, 'NaN')
  })

  test('the ring of lunar months is one year wide', () => {
    const ms = at('2026-06-21T12:00Z')
    const svg = lunarSvg(cal, ms)
    const names = [...svg.matchAll(/>(\w+)<\/textPath>/g)].map(m => m[1])
    assert.deepEqual(names, [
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
    ])
    // the months at the two ends are short, and have no name
    assert.equal(svg.match(/class="month-arc"/g)?.length, 13)
    assert.equal(svg.match(/class="full-moon"/g)?.length, 12)
    assert.equal(svg.match(/class="new-moon"/g)?.length, 12)
    // the month at the instant is clear, and the far months are faint
    assert.contains(svg, 'opacity="1"')
    assert.match(svg, /opacity="0\.[1-4]\d?"/)
    assert.notContains(svg, 'NaN')
  })

  test('each lunar month name has one look', () => {
    assert.deepEqual(
      monthNames.map(name => monthLook(name)),
      [
        'january',
        // Primember through Elfember
        'dark',
        'light',
        'dark',
        'light',
        'dark',
        'light',
        'dark',
        'light',
        'dark',
        'light',
        'dark',
        'fayember',
      ],
    )
    // the look does not change as the wheel turns
    for (const t of ['2026-12-27T00:00Z', '2027-02-10T00:00Z']) {
      const svg = lunarSvg(cal, at(t))
      assert.match(
        svg,
        /<g class="month dark" opacity="[\d.]+"><path class="month-arc" d="[^"]+"\/><path id="month-\d+" fill="none" d="[^"]+"\/><text class="month-name"><textPath href="#month-\d+" startOffset="50%">Primember</,
      )
      assert.match(
        svg,
        /<g class="month light" opacity="[\d.]+"><path class="month-arc" d="[^"]+"\/><path id="month-\d+" fill="none" d="[^"]+"\/><text class="month-name"><textPath href="#month-\d+" startOffset="50%">Duember</,
      )
    }
  })

  test('January and Fayember have their own look', () => {
    const svg = lunarSvg(cal, at('2034-12-01T00:00Z'))
    assert.contains(svg, '<g class="month january"')
    assert.contains(svg, '<g class="month fayember"')
    assert.contains(svg, '>Fayember</textPath>')
  })

  test('the ring stops at the two ends of the data', () => {
    const first = lunarSvg(cal, cal.years[0]!.at)
    const last = lunarSvg(cal, cal.years.at(-1)!.end - 1)
    for (const svg of [first, last]) {
      assert.notContains(svg, 'NaN')
      assert.greaterThan(svg.match(/class="month-arc"/g)?.length, 5)
      assert.lessThan(svg.match(/class="month-arc"/g)?.length, 9)
    }
    // the January that contains the first solstice starts before the
    // first year, so it has no new moon on the ring
    assert.equal(
      first.match(/class="new-moon"/g)?.length,
      first.match(/class="month-arc"/g)!.length - 1,
    )
  })

  test('the part of the lunar month that is done', () => {
    const m = cal.months[100]!
    assert.equal(lunarPart(cal, m.at), 0)
    assert.equal(lunarPart(cal, (m.at + m.end) / 2), 0.5)
    assert.close(lunarPart(cal, m.end - 1), 1, 6)
    // out of the range of the data
    assert.equal(lunarPart(cal, 0), 0)
    assert.equal(lunarPart(cal, at('2200-01-01')), 1)
  })

  test('the lit part of the Moon', () => {
    // nothing at new moon, all of the circle at full moon
    assert.equal(moonPath(0), 'M0 -1A1 1 0 0 1 0 1A1 1 0 0 0 0 -1Z')
    assert.equal(moonPath(0.5), 'M0 -1A1 1 0 0 0 0 1A1 1 0 0 0 0 -1Z')
    // the right half at first quarter, the left half at last quarter
    assert.equal(moonPath(0.25), 'M0 -1A1 1 0 0 1 0 1A0 1 0 0 0 0 -1Z')
    assert.equal(moonPath(0.75), 'M0 -1A1 1 0 0 0 0 1A0 1 0 0 1 0 -1Z')
    // a crescent and a gibbous moon, on each side
    assert.equal(moonPath(0.125), 'M0 -1A1 1 0 0 1 0 1A0.71 1 0 0 0 0 -1Z')
    assert.equal(moonPath(0.375), 'M0 -1A1 1 0 0 1 0 1A0.71 1 0 0 1 0 -1Z')
    assert.equal(moonPath(0.625), 'M0 -1A1 1 0 0 0 0 1A0.71 1 0 0 0 0 -1Z')
    assert.equal(moonPath(0.875), 'M0 -1A1 1 0 0 0 0 1A0.71 1 0 0 1 0 -1Z')
  })

  test('the names of the phases of the Moon', () => {
    const cases: [number, string][] = [
      [0, 'New moon'],
      [0.03, 'New moon'],
      [0.1, 'Waxing crescent'],
      [0.25, 'First quarter'],
      [0.4, 'Waxing gibbous'],
      [0.5, 'Full moon'],
      [0.6, 'Waning gibbous'],
      [0.75, 'Last quarter'],
      [0.9, 'Waning crescent'],
      [0.97, 'New moon'],
      [1, 'New moon'],
    ]
    for (const [part, name] of cases) {
      assert.equal(phaseName(part), name, String(part))
    }
  })
})

describe('worker', () => {
  const assets = {
    fetch: async (r: Request) =>
      new Response(`file ${new URL(r.url).pathname}`),
  }
  const get = async (path: string, cf?: { timezone?: string }) => {
    const request = Object.assign(
      new Request(`https://example.com${path}`),
      cf ? { cf } : {},
    )
    const response = await worker.fetch(request, { ASSETS: assets })
    return {
      status: response.status,
      type: response.headers.get('content-type'),
      text: await response.text(),
    }
  }
  const body = (r: { text: string }) =>
    JSON.parse(r.text) as Record<string, unknown>

  test('the date of a local day in a zone', async () => {
    const r = await get('/api/date?date=2026-03-13&tz=America/Los_Angeles')
    assert.equal(r.status, 200)
    assert.equal(r.type, 'application/json; charset=utf-8')
    assert.deepEqual(body(r), {
      date: '2026-03-13',
      zone: 'America/Los_Angeles',
      short: 'G2-01-38',
      long: 'Friday, G2 Imbolc 38, Day 24 of Duember',
      year: 2,
      season: 'imbolc',
      seasonNumber: 1,
      seasonDay: 38,
      solarEvent: '2026-02-03T20:03:00.000Z',
      lunarMonth: 'Duember',
      lunarDay: 24,
      newMoon: '2026-02-17T12:01:00.000Z',
      aligned: false,
    })
  })

  test('the zone changes the date', async () => {
    const pacific = await get(
      '/api/date?date=2052-12-20&tz=America/Los_Angeles',
    )
    assert.match(body(pacific), {
      long: 'Friday, G29 Winter, Aligned January',
      aligned: true,
    })
    const utc = await get('/api/date?date=2052-12-20&tz=UTC')
    assert.match(body(utc), {
      long: 'Friday, G28 Samhain 44, Day 29 of Fayember',
      aligned: false,
    })
  })

  test('with no date, the current day of the zone', async () => {
    fakeClock({ now: at('2026-06-21T03:00Z') })
    const tonga = await get('/api/date?tz=Pacific/Tongatapu')
    assert.match(body(tonga), {
      date: '2026-06-21',
      zone: 'Pacific/Tongatapu',
    })
    const pacific = await get('/api/date?tz=America/Los_Angeles')
    assert.match(body(pacific), { date: '2026-06-20', short: 'G2-03-46' })
  })

  test('with no zone, the zone of the request, or UTC', async () => {
    const cf = await get('/api/date?date=2052-12-20', {
      timezone: 'America/Los_Angeles',
    })
    assert.match(body(cf), { zone: 'America/Los_Angeles', aligned: true })
    const none = await get('/api/date?date=2052-12-20', {})
    assert.match(body(none), { zone: 'UTC', aligned: false })
    const plain = await get('/api/date?date=2052-12-21')
    assert.match(body(plain), { zone: 'UTC', aligned: true })
  })

  test('a bad date or zone is an error', async () => {
    for (const [path, error] of [
      ['/api/date?date=tomorrow', /invalid date: tomorrow/],
      ['/api/date?date=1969-07-20', /date out of range: 1969-07-20/],
      ['/api/date?date=2100-12-25&tz=UTC', /date out of range/],
      ['/api/date?tz=Mars/Olympus_Mons', /time zone/i],
    ] as const) {
      const r = await get(path)
      assert.equal(r.status, 400, path)
      assert.match<unknown>(body(r), { error }, path)
    }
  })

  test('each other request is for a file of the site', async () => {
    assert.match(await get('/'), { status: 200, text: 'file /' })
    assert.match(await get('/app.js'), { text: 'file /app.js' })
    assert.match(await get('/api/other'), { text: 'file /api/other' })
  })
})
