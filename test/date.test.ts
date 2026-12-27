// GravitationismDate, in the zone of the system. The `runs` key of
// package.json runs this file in more than one zone.
// Each test names the rule of CONTRACTS.md that it checks.

import { assert, describe, fakeClock, markSource, test } from 'ubqtest'
import { getMonths, getSeasons, GravitationismDate } from '../src/index.ts'
import {
  addDays,
  describeDay,
  endDay,
  firstDay,
  seasons,
  walk,
} from './oracle.ts'

markSource('data')

const zone = Temporal.Now.timeZoneId()
// The examples with fixed text are for America/Los_Angeles. The
// other runs do not have them.
const pacific = zone === 'America/Los_Angeles'

// an instant in a local day of the system zone
const local = (day: string, hour = 12, minute = 0, second = 0, ms = 0) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d, hour, minute, second, ms)
}

describe(`in ${zone}`, () => {
  test('the TZ variable sets the zone of Date', () => {
    // the oracle uses Temporal, and the class uses Date
    const d = new Date(2026, 5, 21, 12)
    assert.equal(
      Temporal.Instant.fromEpochMilliseconds(d.getTime())
        .toZonedDateTimeISO(zone)
        .toPlainDateTime()
        .toString(),
      '2026-06-21T12:00:00',
    )
  })

  test('GD2, GD3: each day in range', { timeout: 60_000 }, () => {
    const bad: unknown[] = []
    let count = 0
    for (const d of walk(zone)) {
      count++
      const g = new GravitationismDate(local(d.day))
      const got = {
        year: g.year,
        season: g.season.name,
        seasonYear: g.season.gyear,
        seasonDate: g.seasonDate,
        lunarMonth: g.lunarMonth.name,
        lunarMonthStart: g.lunarMonth.start.getTime(),
        lunarDate: g.lunarDate,
        short: g.shortString,
        long: g.fullString,
        string: String(g),
      }
      const want: typeof got = {
        year: d.year,
        season: d.season,
        seasonYear: d.year,
        seasonDate: d.seasonDay,
        lunarMonth: d.lunarMonth,
        lunarMonthStart: d.lunarMonthStart,
        lunarDate: d.lunarDay,
        short: d.short,
        long: d.long,
        string: d.long,
      }
      if (JSON.stringify(got) !== JSON.stringify(want)) {
        bad.push({ day: d.day, got, want })
        if (bad.length >= 5) break
      }
    }
    assert.deepEqual(bad, [])
    assert.greaterThan(count, 47_000)
  })

  test('Z6: the time of day has no effect', { timeout: 60_000 }, () => {
    const bad: string[] = []
    for (const d of walk(zone)) {
      const times = [
        local(d.day, 0, 0, 0, 0),
        local(d.day, 0, 0, 0, 1),
        local(d.day, 21, 36, 0, 1),
        local(d.day, 23, 59, 59, 999),
      ]
      for (const t of times) {
        const g = new GravitationismDate(t)
        if (g.shortString !== d.short || g.fullString !== d.long) {
          bad.push(`${t.toISOString()} ${g.fullString}, not ${d.long}`)
        }
      }
      if (bad.length >= 5) break
    }
    assert.deepEqual(bad, [])
  })

  test('Z6: an instant just before and at each solar event and new moon', () => {
    const bad: string[] = []
    const check = (at: number) => {
      const day = Temporal.Instant.fromEpochMilliseconds(at)
        .toZonedDateTimeISO(zone)
        .toPlainDate()
        .toString()
      if (day < firstDay(zone) || day >= endDay(zone)) return
      const want = describeDay(day, zone).long
      const got = new GravitationismDate(at).fullString
      if (got !== want)
        bad.push(`${new Date(at).toISOString()} ${got}, not ${want}`)
    }
    for (const s of getSeasons()) {
      check(s.date.getTime() - 1)
      check(s.date.getTime())
    }
    for (const m of getMonths()) {
      check(m.start.getTime() - 1)
      check(m.start.getTime())
    }
    assert.deepEqual(bad.slice(0, 5), [])
  })

  test('GD2: season and lunarMonth are entries of the data lists', () => {
    const g = new GravitationismDate(local('2026-03-13'))
    assert.contains(getSeasons(), g.season)
    assert.contains(getMonths(), g.lunarMonth)
    assert.equal(g.year, g.season.gyear)
    assert.lessThanOrEqual(
      g.lunarMonth.start.getTime(),
      g.isoDate.getTime(),
    )
    assert.greaterThan(g.lunarMonth.end.getTime(), g.isoDate.getTime())
  })

  test('GD1: a Date, a number, a string, or a GravitationismDate', () => {
    const date = local('2026-03-13', 15, 30)
    const want = new GravitationismDate(date)
    assert.equal(want.isoDate, date)
    for (const input of [
      date.getTime(),
      date.toISOString(),
      '2026-03-13T15:30',
      want,
    ]) {
      const g = new GravitationismDate(input)
      assert.equal(g.isoDate.getTime(), date.getTime())
      assert.equal(g.fullString, want.fullString)
      assert.equal(g.shortString, want.shortString)
    }
  })

  test('GD1: no argument is the current time', () => {
    const now = local('2026-06-21', 9)
    fakeClock({ now: now.getTime() })
    const g = new GravitationismDate()
    assert.equal(g.isoDate.getTime(), now.getTime())
    assert.equal(g.shortString, describeDay('2026-06-21', zone).short)
  })

  test('GD4: a date out of range throws a RangeError', () => {
    const first = firstDay(zone)
    const end = endDay(zone)
    assert.equal(
      new GravitationismDate(local(first, 0)).shortString,
      'G-54-01-00',
    )
    assert.equal(
      new GravitationismDate(local(addDays(end, -1), 23, 59, 59, 999))
        .season.name,
      'samhain',
    )
    assert.equal(new GravitationismDate(local(addDays(end, -1))).year, 76)
    const bad = [
      local(addDays(first, -1), 23, 59, 59, 999),
      local(end, 0),
      local('1969-07-20'),
      local('1970-01-01'),
      local('2100-12-25'),
      local('2150-01-01'),
      new Date(-1e15),
    ]
    for (const d of bad) {
      assert.throws(
        () => new GravitationismDate(d),
        RangeError,
        d.toISOString(),
      )
    }
  })

  test('GD4: a date that is not valid throws a RangeError', () => {
    assert.throws(() => new GravitationismDate('nonsense'), RangeError)
    assert.throws(() => new GravitationismDate(NaN), RangeError)
    assert.throws(() => new GravitationismDate(new Date(NaN)), RangeError)
  })

  test(
    'T5: only the first day of an aligned January has the text',
    { timeout: 60_000 },
    () => {
      const want: string[] = []
      const got: string[] = []
      for (const d of walk(zone)) {
        if (d.aligned) want.push(d.day)
        // the faster check first: most days are not day 0 of a month
        if (d.lunarDay === 0 || d.seasonDay === 0) {
          const g = new GravitationismDate(local(d.day))
          if (g.fullString.includes('Aligned')) got.push(d.day)
        }
      }
      assert.deepEqual(got, want)
      assert.greaterThan(want.length, 0)
    },
  )
})

describe('GD5: the longitude of the Sun', () => {
  const TAU = 2 * Math.PI
  const close = (got: number, want: number) =>
    assert.lessThan(Math.abs(got - want), 1e-9, `${got} is not ${want}`)

  test('at each solar event, it is a multiple of π/4', () => {
    // the oracle also has seasons from before the range of the class
    const first = getSeasons()[0]!.date.getTime()
    for (const s of seasons.filter(s => s.at >= first)) {
      const g = new GravitationismDate(s.at)
      close(g.solarLongitude, (((6 + s.number) % 8) * TAU) / 8)
    }
  })

  test('it is from 0 up to 2π, and it grows in a season', () => {
    const spring = seasons.find(s => s.year === 2 && s.name === 'spring')!
    const winter = seasons.find(s => s.year === 3 && s.name === 'winter')!
    close(new GravitationismDate(spring.at).solarLongitude, 0)
    close(new GravitationismDate(winter.at).solarLongitude, 0.75 * TAU)
    close(
      new GravitationismDate((spring.at + spring.end) / 2).solarLongitude,
      TAU / 16,
    )
    // one minute before the spring equinox: almost a full turn
    const before = new GravitationismDate(spring.at - 60_000)
      .solarLongitude
    assert.lessThan(before, TAU)
    assert.greaterThan(before, TAU - 0.001)
    // the last season of the data ends at the last winter solstice
    const final = seasons.at(-1)!
    close(
      new GravitationismDate((final.at + final.end) / 2).solarLongitude,
      (5.5 * TAU) / 8,
    )
  })

  test('before the solar event on season day 0, it is less', () => {
    // Z2: the local day of the event is day 0 from its first instant
    const winter = seasons.find(s => s.year === 3 && s.name === 'winter')!
    const day = describeDay(
      new GravitationismDate(winter.at).isoDate.toLocaleDateString('sv'),
      zone,
    )
    assert.equal(day.seasonDay, 0)
    const g = new GravitationismDate(local(day.day, 0))
    assert.equal(g.season.name, 'winter')
    assert.lessThanOrEqual(g.solarLongitude, 0.75 * TAU + 1e-9)
    assert.greaterThan(g.solarLongitude, 0.74 * TAU)
  })
})

const pacificExamples = () => {
  describe('README examples', () => {
    test('T1, T2: 2026-03-13', () => {
      const g = new GravitationismDate(local('2026-03-13'))
      assert.equal(g.shortString, 'G2-01-38')
      assert.equal(g.fullString, 'Friday, G2 Imbolc 38, Day 24 of Duember')
    })

    test('T3: 2026-06-21', () => {
      const g = new GravitationismDate(local('2026-06-21'))
      assert.equal(g.shortString, 'G2-04-00')
      assert.equal(g.fullString, 'Sunday, G2 Summer, Day 7 of Sexember')
    })

    test('GD2: 2024-06-27T12:00-0700', () => {
      const g = new GravitationismDate('2024-06-27T12:00-0700')
      assert.deepEqual(
        { ...g },
        {
          season: {
            name: 'summer',
            date: new Date('2024-06-20T20:52:00.000Z'),
            days: 47,
            gyear: 0,
          },
          seasonDate: 7,
          year: 0,
          lunarMonth: {
            name: 'Sexember',
            start: new Date('2024-06-06T12:38:00.000Z'),
            end: new Date('2024-07-05T22:57:00.000Z'),
          },
          lunarDate: 21,
          isoDate: new Date('2024-06-27T19:00:00.000Z'),
          solarLongitude: 1.6861333858235334,
          fullString: 'Thursday, G0 Summer 7, Day 21 of Sexember',
          shortString: 'G0-04-07',
        },
      )
    })
  })

  describe('text forms', () => {
    const cases: [day: string, short: string, long: string][] = [
      // T4: lunar day 0
      ['2026-01-18', 'G2-00-28', 'Sunday, G2 Winter 28, Primember'],
      [
        '2026-01-19',
        'G2-00-29',
        'Monday, G2 Winter 29, Day 1 of Primember',
      ],
      // T3: season day 0
      ['2025-12-21', 'G2-00-00', 'Sunday, G2 Winter, Day 2 of January'],
      ['2025-12-19', 'G1-07-43', 'Friday, G1 Samhain 43, January'],
      // T1: a negative year
      ['1995-12-21', 'G-29-07-44', 'Thursday, G-29 Samhain 44, January'],
      [
        '1995-12-22',
        'G-28-00-00',
        'Friday, G-28 Winter, Day 1 of January',
      ],
      // Z9: the new moon is after the solstice, in the same day
      [
        '2014-12-20',
        'G-10-07-43',
        'Saturday, G-10 Samhain 43, Day 28 of January',
      ],
      ['2014-12-21', 'G-9-00-00', 'Sunday, G-9 Winter, Primember'],
      [
        '2033-12-20',
        'G9-07-44',
        'Tuesday, G9 Samhain 44, Day 29 of January',
      ],
      ['2033-12-21', 'G10-00-00', 'Wednesday, G10 Winter, Primember'],
      [
        '2033-12-22',
        'G10-00-01',
        'Thursday, G10 Winter 1, Day 1 of Primember',
      ],
      ['2034-11-10', 'G10-07-03', 'Friday, G10 Samhain 3, Fayember'],
      ['2034-12-10', 'G10-07-33', 'Sunday, G10 Samhain 33, January'],
      // Z8, T5: aligned
      [
        '2052-12-19',
        'G28-07-43',
        'Thursday, G28 Samhain 43, Day 28 of Fayember',
      ],
      ['2052-12-20', 'G29-00-00', 'Friday, G29 Winter, Aligned January'],
      [
        '2052-12-21',
        'G29-00-01',
        'Saturday, G29 Winter 1, Day 1 of January',
      ],
      ['2071-12-21', 'G48-00-00', 'Monday, G48 Winter, Aligned January'],
      // R1: the last day
      [
        '2100-12-20',
        'G76-07-43',
        'Monday, G76 Samhain 43, Day 19 of January',
      ],
    ]
    for (const [day, short, long] of cases) {
      test(`T1 through T5: ${day}`, () => {
        const g = new GravitationismDate(local(day))
        assert.equal(g.shortString, short)
        assert.equal(g.fullString, long)
      })
    }
  })
}
if (pacific) pacificExamples()
