// The source data, the season list, and the lunar month list.
// Each test names the rule of CONTRACTS.md that it checks.

import { spawnSync } from 'node:child_process'
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  assert,
  describe,
  markSource,
  mockImport,
  spyOn,
  test,
  testdir,
} from 'ubqtest'
import {
  getMonths,
  getSeasons,
  loadSolarEvents,
  lunarMonthNames,
  nameMonths,
  seasonNumber,
} from '../src/index.ts'
import {
  allEvents,
  daysBetween,
  localDay,
  monthOrder,
  months,
  newMoons,
  seasonEvents,
  seasonOrder,
  seasons,
  solstices,
  type MonthName,
} from './oracle.ts'

markSource('data')

const DAY = 24 * 60 * 60 * 1000
const dataFile = (name: string) =>
  readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8')
const iso = (at: number) => new Date(at).toISOString()
const at = (s: string) => Date.parse(s)

describe('source data', () => {
  test('D1: the season events are in time order and in season order', () => {
    const bad: string[] = []
    for (const [i, e] of seasonEvents.entries()) {
      const prev = seasonEvents[i - 1]
      if (!prev) continue
      const want =
        seasonOrder[
          (seasonOrder.indexOf(prev.name as 'winter') + 1) %
            seasonOrder.length
        ]
      if (e.at <= prev.at || e.name !== want) bad.push(iso(e.at))
    }
    assert.deepEqual(bad, [])
    assert.equal(seasonEvents[0]?.name, 'winter')
    assert.equal(seasonEvents[seasonEvents.length - 1]?.name, 'winter')
  })

  test('D1: all events are in time order, with valid times', () => {
    const bad = allEvents.filter(
      (e, i) =>
        Number.isNaN(e.at) || (i > 0 && e.at <= allEvents[i - 1]!.at),
    )
    assert.deepEqual(bad, [])
  })

  test('D2: each year has one perihelion and one aphelion', () => {
    const count = new Map<string, number>()
    for (const e of allEvents) {
      if (e.name !== 'perihelion' && e.name !== 'aphelion') continue
      const key = `${new Date(e.at).getUTCFullYear()} ${e.name}`
      count.set(key, (count.get(key) ?? 0) + 1)
    }
    assert.equal(count.size, 2 * (2100 - 1950 + 1))
    assert.deepEqual(
      [...count].filter(([, n]) => n !== 1),
      [],
    )
  })

  test('D3: the new moons are in time order, 29.2 to 29.9 days apart', () => {
    const bad = newMoons.filter((m, i) => {
      if (i === 0) return Number.isNaN(m)
      const days = (m - newMoons[i - 1]!) / DAY
      return !(days > 29.2 && days < 29.9)
    })
    assert.deepEqual(bad.map(iso), [])
  })

  test('D4: events.txt is the output of parse-solar', () => {
    const r = spawnSync(process.execPath, ['src/parse-solar.ts'], {
      encoding: 'utf8',
    })
    assert.equal(r.stderr, '')
    assert.equal(r.stdout, dataFile('events.txt'))
  })

  test('D4: new-moons.txt is the output of parse-lunar', () => {
    const r = spawnSync(process.execPath, ['src/parse-lunar.ts'], {
      encoding: 'utf8',
    })
    assert.equal(r.stderr, '')
    assert.equal(r.stdout, dataFile('new-moons.txt'))
  })

  test('D5: the JSON data files are the output of the code', async () => {
    const dir = testdir({})
    for (const f of ['events.txt', 'new-moons.txt']) {
      copyFileSync(new URL(`../data/${f}`, import.meta.url), join(dir, f))
    }
    const [m, s, e] = await mockImport(
      [
        () => import('../src/months.ts'),
        () => import('../src/season.ts'),
        () => import('../src/load-solar-events.ts'),
      ],
      [
        [
          () => import('../src/folders.ts'),
          { dataFile: (f: string) => join(dir, f) },
        ],
      ],
    )
    assert.deepEqual(m.getMonths(), getMonths())
    assert.deepEqual(e.loadSolarEvents(), loadSolarEvents())
    const strip = (list: ReturnType<typeof getSeasons>) =>
      list.map(({ name, date, gyear }) => ({ name, date, gyear }))
    assert.deepEqual(strip(s.getSeasons()), strip(getSeasons()))
    const made = (f: string) => readFileSync(join(dir, f), 'utf8')
    assert.equal(made('months.json'), dataFile('months.json'))
    assert.equal(made('solar-events.json'), dataFile('solar-events.json'))
    // S5: the days are for the zone of the machine
    if (Temporal.Now.timeZoneId() === 'America/Los_Angeles') {
      assert.equal(
        made('solar-seasons.json'),
        dataFile('solar-seasons.json'),
      )
    }
  })

  test('D5: loadSolarEvents gives each event from 1970', () => {
    assert.deepEqual<unknown>(
      loadSolarEvents().map(e => ({ name: e.name, at: e.date.getTime() })),
      allEvents.filter(e => e.at > 0),
    )
  })
})

describe('data file parsers', () => {
  // a mock of the folder that a module reads its data files from
  const inFolder = (files: Record<string, string>) => {
    const dir = testdir(files)
    return { dataFile: (f: string) => join(dir, f) }
  }

  test('D5: loadSolarEvents ignores an empty line', async () => {
    const { loadSolarEvents } = await mockImport(
      () => import('../src/load-solar-events.ts'),
      [
        [
          () => import('../src/folders.ts'),
          inFolder({
            'events.txt':
              'summer 2000-06-21T01:48:00.000Z\n\n' +
              'winter 1969-12-22T00:44:00.000Z\n' +
              'perihelion 2000-01-03T05:00:00.000Z\n',
          }),
        ],
      ],
    )
    // in time order, with no event before 1970
    assert.deepEqual(loadSolarEvents(), [
      { name: 'perihelion', date: new Date('2000-01-03T05:00:00.000Z') },
      { name: 'summer', date: new Date('2000-06-21T01:48:00.000Z') },
    ])
  })

  test('D5: loadSolarEvents refuses a line with no event name', async () => {
    const { loadSolarEvents } = await mockImport(
      () => import('../src/load-solar-events.ts'),
      [
        [
          () => import('../src/folders.ts'),
          inFolder({
            'events.txt':
              'summer 2000-06-21T01:48:00.000Z\n' +
              'monsoon 2000-07-01T00:00:00.000Z\n',
          }),
        ],
      ],
    )
    assert.throws(
      () => loadSolarEvents(),
      /line without name: monsoon 2000-07-01/,
    )
  })

  test('D4: parse-lunar ignores a line that has no date', async () => {
    const log = spyOn(console, 'log', () => {})
    await mockImport(
      () => import('../src/parse-lunar.ts'),
      [
        [
          () => import('../src/folders.ts'),
          inFolder({
            'lunations.txt': [
              'Phases of the Moon: 2001 to 2100',
              ' Year      New Moon       First Quarter',
              '',
              // before the first solstice of the data
              ' 1949   Jan 29  02:42     Feb  5  08:05',
              ' 2000   Jan  6  18:14     Jan 14  13:34',
              '        not a date        Feb 12  23:21',
              '                          Mar 13  06:59',
              '        Mar  6  05:17     Mar 13  06:59',
              '',
            ].join('\n'),
          }),
        ],
      ],
    )
    assert.deepEqual(
      log.calls.map(c => c.args),
      [['2000-01-06T18:14:00.000Z'], ['2000-03-06T05:17:00.000Z']],
    )
  })
})

describe('seasons', () => {
  test('S1, S2, S3, S4: getSeasons gives each season from 1970', () => {
    assert.deepEqual(
      getSeasons().map(s => ({
        name: s.name,
        at: s.date.getTime(),
        year: s.gyear,
      })),
      seasons
        .filter(s => s.at >= 0)
        .map(s => ({ name: s.name, at: s.at, year: s.year })),
    )
  })

  test('S2: the season numbers are 1 (winter) through 8 (samhain)', () => {
    assert.deepEqual(
      seasonNumber,
      Object.fromEntries(
        seasonOrder.map((name, i) => [name, i + 1]),
      ) as Record<(typeof seasonOrder)[number], number>,
    )
  })

  test('S2: each full year has 8 seasons, winter first', () => {
    const years = new Map<number, string[]>()
    for (const s of getSeasons()) {
      years.set(s.gyear, [...(years.get(s.gyear) ?? []), s.name])
    }
    // the data starts after the winter of G-54
    assert.deepEqual(years.get(-54), seasonOrder.slice(1))
    years.delete(-54)
    assert.equal(years.size, 76 + 53 + 1)
    assert.deepEqual(
      [...years].filter(
        ([, names]) => names.join() !== seasonOrder.join(),
      ),
      [],
    )
  })

  test('S3: G0 starts at the winter solstice of December 2023', () => {
    const s = getSeasons()
    const g0 = s.filter(x => x.gyear === 0)
    assert.equal(g0[0]?.name, 'winter')
    assert.equal(g0[0]?.date.toISOString(), '2023-12-22T03:28:00.000Z')
    assert.equal(g0[7]?.name, 'samhain')
    assert.equal(g0[7]?.date.toISOString(), '2024-11-06T22:21:00.000Z')
    const before = s[s.indexOf(g0[0]!) - 1]
    assert.match(before, { name: 'samhain', gyear: -1 })
    const g2 = s.find(x => x.gyear === 2)
    assert.equal(g2?.date.toISOString(), '2025-12-21T15:04:00.000Z')
  })

  test('S3: a winter starts the year after the CE year of its solstice', () => {
    const bad = getSeasons().filter(
      s =>
        s.gyear !==
        s.date.getUTCFullYear() - 2024 + (s.name === 'winter' ? 1 : 0),
    )
    assert.deepEqual(bad, [])
  })

  test('S5: days is the count of local days in America/Los_Angeles', () => {
    const zone = 'America/Los_Angeles'
    const want = new Map(
      seasons.map(s => [
        s.at,
        daysBetween(localDay(s.at, zone), localDay(s.end, zone)),
      ]),
    )
    const bad = getSeasons().filter(
      s => s.days !== want.get(s.date.getTime()),
    )
    assert.deepEqual(bad, [])
  })
})

describe('lunar months', () => {
  const list = getMonths()

  test('M4, M5: the names of the months, in order', () => {
    assert.deepEqual([...lunarMonthNames], [...monthOrder])
  })

  test('M1, M7: each month is from one new moon to the next', () => {
    const moons = newMoons.filter(m => m >= 0)
    assert.deepEqual(
      list.map(m => m.start.getTime()),
      moons.slice(0, list.length),
    )
    assert.deepEqual(
      list.map(m => m.end.getTime()),
      moons.slice(1, list.length + 1),
    )
  })

  test('M2, M6: a month is January if, and only if, it contains a solstice', () => {
    const bad = list.filter(m => {
      const n = solstices.filter(
        s => m.start.getTime() <= s && s < m.end.getTime(),
      ).length
      return n !== (m.name === 'January' ? 1 : 0)
    })
    assert.deepEqual(bad, [])
    // each solstice from the first January of the list is in a January
    const first = list.find(m => m.name === 'January')!.start.getTime()
    assert.equal(
      list.filter(m => m.name === 'January').length,
      solstices.filter(s => s >= first).length,
    )
  })

  test('M4, M5, M6: the names are in order, with 12 or 13 months', () => {
    const bad = list.filter((m, i) => {
      const prev = list[i - 1]
      if (!prev) return false
      const p = monthOrder.indexOf(prev.name)
      const n = monthOrder.indexOf(m.name)
      // Elfember (11) or Fayember (12) is before January
      return n === 0 ? p < 11 : n !== p + 1
    })
    assert.deepEqual(bad, [])
  })

  test('M6a: Fayember occurs every 2 or 3 years', () => {
    // the count of months of each lunar year, as text: 12 12 13 ...
    const counts: number[] = []
    for (const m of list) {
      if (m.name === 'January') counts.push(1)
      else if (counts.length) counts[counts.length - 1]!++
    }
    // the last January has no months after it in the data
    const text = counts.slice(0, -1).join(' ')
    assert.match(text, /^(12|13)( (12|13))*$/)
    assert.notContains(text, '13 13')
    assert.notContains(text, '12 12 12')
    assert.contains(text, '13 12 13')
    assert.contains(text, '13 12 12 13')
  })

  test('M7: the list is the oracle list from 1970', () => {
    assert.deepEqual(
      list.map(m => ({
        name: m.name,
        start: m.start.getTime(),
        end: m.end.getTime(),
      })),
      months.filter(m => m.start >= 0),
    )
  })

  test('M7, R2: the first and the last month of the list', () => {
    assert.deepEqual(list[0], {
      name: 'Primember',
      start: new Date('1970-01-07T20:35:00.000Z'),
      end: new Date('1970-02-06T07:13:00.000Z'),
    })
    // this January contains the last solstice of the data
    assert.deepEqual(list[list.length - 1], {
      name: 'January',
      start: new Date('2100-12-01T13:02:00.000Z'),
      end: new Date('2100-12-30T23:58:00.000Z'),
    })
  })

  // The table of CONTRACTS.md: each solstice from 1970 with a new
  // moon less than 24 hours away.
  const near: [solstice: string, newMoon: string, name: MonthName][] = [
    ['1976-12-21T17:35Z', '1976-12-21T02:08Z', 'January'],
    ['1984-12-21T16:23Z', '1984-12-22T11:47Z', 'Primember'],
    ['1995-12-22T08:17Z', '1995-12-22T02:22Z', 'January'],
    ['2014-12-21T23:04Z', '2014-12-22T01:36Z', 'Primember'],
    ['2033-12-21T13:47Z', '2033-12-21T18:47Z', 'Primember'],
    ['2052-12-21T04:18Z', '2052-12-21T04:15Z', 'January'],
    ['2071-12-21T19:05Z', '2071-12-21T11:47Z', 'January'],
    ['2090-12-21T09:46Z', '2090-12-21T01:30Z', 'January'],
  ]

  test('M2: the table has each solstice with a new moon near it', () => {
    const found: [string, string][] = []
    for (const s of solstices.filter(s => s >= 0)) {
      for (const m of newMoons) {
        if (Math.abs(m - s) < DAY) found.push([iso(s), iso(m)])
      }
    }
    assert.deepEqual(
      found,
      near.map(([s, m]) => [iso(at(s)), iso(at(m))]),
    )
  })

  for (const [solstice, newMoon, name] of near) {
    test(`M2: the month that starts at new moon ${newMoon} is ${name}`, () => {
      const i = list.findIndex(m => m.start.getTime() === at(newMoon))
      const month = list[i]
      const before = list[i - 1]
      assert(month && before)
      assert.equal(month.name, name)
      if (name === 'January') {
        assert(at(newMoon) <= at(solstice))
        assert.contains(['Elfember', 'Fayember'], before.name)
      } else {
        // the new moon is after the solstice, so the month before
        // this one contains the solstice
        assert(at(newMoon) > at(solstice))
        assert.equal(before.name, 'January')
        assert(before.start.getTime() <= at(solstice))
      }
    })
  }

  test('M2: the lunar year of the 2033 solstice', () => {
    const i = list.findIndex(
      m => m.start.toISOString() === '2033-11-22T01:39:00.000Z',
    )
    assert.deepEqual(
      list
        .slice(i - 1, i + 15)
        .map(m => `${m.start.toISOString().slice(0, 16)} ${m.name}`),
      [
        '2033-10-23T07:29 Elfember',
        '2033-11-22T01:39 January',
        '2033-12-21T18:47 Primember',
        '2034-01-20T10:02 Duember',
        '2034-02-18T23:10 Triember',
        '2034-03-20T10:14 Fourember',
        '2034-04-18T19:26 Pentember',
        '2034-05-18T03:13 Sexember',
        '2034-06-16T10:26 September',
        '2034-07-15T18:15 October',
        '2034-08-14T03:53 November',
        '2034-09-12T16:14 December',
        '2034-10-12T07:33 Elfember',
        '2034-11-11T01:16 Fayember',
        '2034-12-10T20:14 January',
        '2035-01-09T15:03 Primember',
      ],
    )
  })
})

describe('nameMonths', () => {
  const d = (s: string) => new Date(s)
  // new moons 29.5 days apart
  const moons = (first: string, count: number) =>
    Array.from(
      { length: count },
      (_, i) => new Date(at(first) + i * 29.5 * DAY),
    )
  const names = (newMoons: Date[], solstices: Date[]) =>
    nameMonths(newMoons, solstices).map(m => m.name)

  test('M1, M7: each month is from one new moon to the next', () => {
    const m = moons('2000-12-10T00:00Z', 4)
    assert.deepEqual(
      nameMonths(m, [d('2000-12-21T12:00Z'), d('2002-01-01Z')]),
      [
        { name: 'January', start: m[0]!, end: m[1]! },
        { name: 'Primember', start: m[1]!, end: m[2]! },
        { name: 'Duember', start: m[2]!, end: m[3]! },
      ],
    )
  })

  test('M3: a new moon at the instant of the solstice starts January', () => {
    // the month before it ends at the solstice, and does not contain it
    const m = moons('2000-11-22T00:00Z', 4)
    assert.equal(m[1]!.toISOString(), '2000-12-21T12:00:00.000Z')
    const got = nameMonths(m, [
      d('2000-12-21T12:00Z'),
      d('2001-12-21T12:00Z'),
    ])
    assert.deepEqual(got, [
      { name: 'January', start: m[1]!, end: m[2]! },
      { name: 'Primember', start: m[2]!, end: m[3]! },
    ])
  })

  test('M2: a new moon 1 ms before the solstice starts January', () => {
    const m = moons('2000-12-21T11:59:59.999Z', 3)
    assert.deepEqual(
      names(m, [d('2000-12-21T12:00Z'), d('2001-12-21T12:00Z')]),
      ['January', 'Primember'],
    )
  })

  test('M2: a new moon 1 ms after the solstice starts Primember', () => {
    const m = moons('2000-11-22T00:00:00.001Z', 4)
    assert.equal(m[1]!.toISOString(), '2000-12-21T12:00:00.001Z')
    assert.deepEqual(
      names(m, [d('2000-12-21T12:00Z'), d('2001-12-21T12:00Z')]),
      ['January', 'Primember', 'Duember'],
    )
  })

  test('M2: the local day of the events has no effect', () => {
    // the two are on the same UTC day, and on the same day in the
    // zone of the system for some of these hours
    for (let hour = 0; hour < 23; hour++) {
      const h = String(hour).padStart(2, '0')
      const solstice = d(`2000-12-21T${h}:10Z`)
      const after = [
        d('2000-11-21T23:00Z'),
        d(`2000-12-21T${h}:40Z`),
        d('2001-01-20T12:00Z'),
      ]
      const before = [
        d('2000-11-21T23:00Z'),
        d(`2000-12-21T${h}:05Z`),
        d('2001-01-20T12:00Z'),
      ]
      const next = d('2001-12-21T12:00Z')
      assert.deepEqual(
        names(after, [solstice, next]),
        ['January', 'Primember'],
        h,
      )
      assert.deepEqual(names(before, [solstice, next]), ['January'], h)
    }
  })

  test('M5, M6: a year of 13 months has Fayember, one of 12 does not', () => {
    // 13 new moons from one solstice to the next
    const long = names(moons('2000-12-01T00:00Z', 15), [
      d('2000-12-21T12:00Z'),
      d('2001-12-21T18:00Z'),
      d('2002-12-22T00:00Z'),
    ])
    assert.deepEqual(long, [...monthOrder, 'January'])
    // 12 new moons from one solstice to the next
    const short = names(moons('2000-12-10T00:00Z', 14), [
      d('2000-12-21T12:00Z'),
      d('2001-12-21T18:00Z'),
      d('2002-12-22T00:00Z'),
    ])
    assert.deepEqual(short, [...monthOrder.slice(0, 12), 'January'])
  })

  test('M7: no month before the first January', () => {
    const m = moons('2000-10-01T00:00Z', 5)
    const got = nameMonths(m, [
      d('2000-12-21T12:00Z'),
      d('2001-12-21T12:00Z'),
    ])
    assert(got[0])
    assert.equal(got[0].name, 'January')
    assert(got[0].start.getTime() <= at('2000-12-21T12:00Z'))
    assert.equal(got.length, 2)
  })

  test('M7: no month after the last known solstice', () => {
    // the months after this January have known names only if the
    // data has the next solstice
    const m = moons('2000-12-10T00:00Z', 6)
    assert.deepEqual(names(m, [d('2000-12-21T12:00Z')]), ['January'])
  })

  test('M7: no month if there is no solstice or no new moon', () => {
    assert.deepEqual(nameMonths(moons('2000-12-10T00:00Z', 6), []), [])
    assert.deepEqual(nameMonths([], [d('2000-12-21T12:00Z')]), [])
    assert.deepEqual(
      nameMonths([d('2000-12-10Z')], [d('2000-12-21T12:00Z')]),
      [],
    )
  })

  test('M6: 14 months with no solstice is an error', () => {
    assert.throws(
      () =>
        nameMonths(moons('2000-12-10T00:00Z', 20), [
          d('2000-12-21T12:00Z'),
          d('2003-12-21T12:00Z'),
        ]),
      /more than 13 lunar months/,
    )
  })
})
