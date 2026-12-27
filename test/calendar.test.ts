// GravitationismCalendar, in more than one zone.
// Each test names the rule of CONTRACTS.md that it checks.

import { assert, describe, markSource, test } from 'ubqtest'
import { GravitationismCalendar } from '../src/index.ts'
import {
  addDays,
  describeDay,
  endDay,
  firstDay,
  firstYearDay,
  walk,
  type Described,
  type MonthName,
} from './oracle.ts'

markSource('data')

// Zones with daylight saving time, with none, with a half hour
// offset, and at the two ends of the range of offsets.
const zones = [
  'America/Los_Angeles',
  'UTC',
  'Asia/Dhaka',
  'Asia/Kolkata',
  'Europe/London',
  'Australia/Lord_Howe',
  'Pacific/Pago_Pago',
  'Pacific/Tongatapu',
]

const plain = (day: string) => Temporal.PlainDate.from(day)

for (const zone of zones) {
  describe(zone, () => {
    const cal = new GravitationismCalendar(zone)
    const days = [...walk(zone, firstYearDay(zone))]

    test(
      'GC2, GC3, GC4: the fields of each day in range',
      { timeout: 60_000 },
      () => {
        const bad: unknown[] = []
        for (const d of days) {
          const date = plain(d.day)
          const got = {
            year: cal.year(date),
            month: cal.month(date),
            monthCode: cal.monthCode(date),
            season: cal.season(date),
            day: cal.day(date),
            dayOfYear: cal.dayOfYear(date),
            daysInMonth: cal.daysInMonth(date),
            lunarMonth: cal.lunarMonth(date),
            lunarDay: cal.lunarDay(date),
          }
          const want: typeof got = {
            year: d.year,
            month: d.seasonNumber,
            monthCode: `M0${d.seasonNumber}`,
            season: d.season,
            day: d.seasonDay,
            dayOfYear: d.dayOfYear,
            daysInMonth: d.seasonDays,
            lunarMonth: d.lunarMonth,
            lunarDay: d.lunarDay,
          }
          if (JSON.stringify(got) !== JSON.stringify(want)) {
            bad.push({ day: d.day, got, want })
            if (bad.length >= 5) break
          }
        }
        assert.deepEqual(bad, [])
        assert.greaterThan(days.length, 47_000)
      },
    )

    test(
      'GC5: the fields of each day give the same day back',
      { timeout: 60_000 },
      () => {
        const bad: unknown[] = []
        for (const d of days) {
          const fields = {
            year: d.year,
            month: d.seasonNumber,
            day: d.seasonDay,
          }
          const got = cal
            .dateFromFields(fields, { overflow: 'reject' })
            .toString()
          if (got !== d.day) bad.push({ fields, got, want: d.day })
          if (bad.length >= 5) break
        }
        assert.deepEqual(bad, [])
      },
    )

    test('Z7, GC4: seasons of 44 to 48 days, years of 365 or 366 days', () => {
      const seasonDays = new Set<number>()
      const yearDays = new Map<number, number>()
      for (const d of days) {
        seasonDays.add(d.seasonDays)
        yearDays.set(d.year, (yearDays.get(d.year) ?? 0) + 1)
      }
      assert.deepEqual([...seasonDays].sort(), [44, 45, 46, 47, 48])
      assert.deepEqual([...new Set(yearDays.values())].sort(), [365, 366])
      assert.deepEqual(
        [...yearDays.keys()],
        Array.from({ length: 130 }, (_, i) => i - 53),
      )
      const bad: unknown[] = []
      for (const [year, count] of yearDays) {
        const date = cal.dateFromFields({ year, month: 0, day: 0 })
        const got = [cal.daysInYear(date), cal.inLeapYear(date)]
        const want = [count, count === 366]
        if (got.join() !== want.join()) bad.push({ year, got, want })
      }
      assert.deepEqual(bad, [])
    })

    test('Z7: lunar months of 29 or 30 days', () => {
      const lengths = new Map<number, number>()
      for (const d of days) {
        lengths.set(
          d.lunarMonthStart,
          (lengths.get(d.lunarMonthStart) ?? 0) + 1,
        )
      }
      // the first and the last month are not complete in the range
      const full = [...lengths.values()].slice(1, -1)
      assert.deepEqual([...new Set(full)].sort(), [29, 30])
    })

    test('Z2, Z5: the day numbers start at 0 and go up by 1', () => {
      const bad: string[] = []
      let prev: Described | undefined
      for (const d of days) {
        const date = plain(d.day)
        const sd = cal.day(date)
        const ld = cal.lunarDay(date)
        if (prev) {
          const p = plain(prev.day)
          const sameSeason = cal.month(p) === cal.month(date)
          const sameMonth = cal.lunarMonth(p) === cal.lunarMonth(date)
          if (sd !== (sameSeason ? cal.day(p) + 1 : 0))
            bad.push(`season ${d.day}`)
          if (ld !== (sameMonth ? cal.lunarDay(p) + 1 : 0))
            bad.push(`lunar ${d.day}`)
        }
        prev = d
      }
      assert.deepEqual(bad, [])
    })

    test('GC1: the range is the full years of the data', () => {
      const first = firstYearDay(zone)
      const end = endDay(zone)
      assert.equal(cal.year(first), -53)
      assert.equal(cal.dayOfYear(first), 0)
      assert.equal(cal.year(addDays(end, -1)), 76)
      assert.equal(cal.season(addDays(end, -1)), 'samhain')
      assert.throws(() => cal.year(addDays(first, -1)), RangeError)
      assert.throws(() => cal.year(firstDay(zone)), RangeError)
      assert.throws(() => cal.year(end), RangeError)
      assert.throws(() => cal.lunarMonth(end), RangeError)
      assert.throws(() => cal.year('1969-07-20'), RangeError)
      assert.throws(() => cal.year('2200-01-01'), RangeError)
    })
  })
}

describe('days near a solstice and a new moon', () => {
  // The examples of CONTRACTS.md for Z8 and Z9
  const cases: [
    day: string,
    zone: string,
    short: string,
    month: MonthName,
    lunarDay: number,
    aligned: boolean,
  ][] = [
    [
      '1995-12-21',
      'America/Los_Angeles',
      'G-29-07-44',
      'January',
      0,
      false,
    ],
    [
      '1995-12-22',
      'America/Los_Angeles',
      'G-28-00-00',
      'January',
      1,
      false,
    ],
    ['1995-12-22', 'UTC', 'G-28-00-00', 'January', 0, true],
    [
      '2014-12-21',
      'America/Los_Angeles',
      'G-9-00-00',
      'Primember',
      0,
      false,
    ],
    ['2014-12-21', 'UTC', 'G-9-00-00', 'January', 29, false],
    ['2014-12-22', 'UTC', 'G-9-00-01', 'Primember', 0, false],
    [
      '2033-12-20',
      'America/Los_Angeles',
      'G9-07-44',
      'January',
      29,
      false,
    ],
    [
      '2033-12-21',
      'America/Los_Angeles',
      'G10-00-00',
      'Primember',
      0,
      false,
    ],
    ['2033-12-21', 'UTC', 'G10-00-00', 'Primember', 0, false],
    ['2033-12-21', 'Asia/Dhaka', 'G10-00-00', 'January', 29, false],
    ['2033-12-22', 'Asia/Dhaka', 'G10-00-01', 'Primember', 0, false],
    ['2052-12-20', 'America/Los_Angeles', 'G29-00-00', 'January', 0, true],
    ['2052-12-21', 'UTC', 'G29-00-00', 'January', 0, true],
    ['2052-12-21', 'Pacific/Tongatapu', 'G29-00-00', 'January', 0, true],
  ]
  const pad2 = (n: number) => String(n).padStart(2, '0')
  for (const [day, zone, short, month, lunarDay, aligned] of cases) {
    test(`Z4, Z8, Z9: ${day} in ${zone}`, () => {
      const cal = new GravitationismCalendar(zone)
      assert.equal(
        `G${cal.year(day)}-${pad2(cal.month(day))}-${pad2(cal.day(day))}`,
        short,
      )
      assert.equal(cal.lunarMonth(day), month)
      assert.equal(cal.lunarDay(day), lunarDay)
      // the oracle agrees with the table
      assert.match(describeDay(day, zone), {
        short,
        lunarMonth: month,
        lunarDay,
        aligned,
      })
    })
  }

  test('Z8: the aligned Januaries of each zone', () => {
    const aligned = (zone: string) =>
      [...walk(zone)].filter(d => d.aligned).map(d => d.day)
    assert.deepEqual(aligned('UTC'), [
      '1976-12-21',
      '1995-12-22',
      '2052-12-21',
      '2071-12-21',
      '2090-12-21',
    ])
    assert.deepEqual(aligned('America/Los_Angeles'), [
      '2052-12-20',
      '2071-12-21',
    ])
    assert.deepEqual(aligned('Asia/Dhaka'), [
      '1976-12-21',
      '1995-12-22',
      '2052-12-21',
      '2090-12-21',
    ])
  })
})

describe('README examples', () => {
  const cal = new GravitationismCalendar('America/Los_Angeles')
  const date = plain('2026-03-13')

  test('GC2, GC3: the fields of 2026-03-13', () => {
    assert.equal(cal.id, 'gravitationism')
    assert.equal(cal.timeZone, 'America/Los_Angeles')
    assert.equal(cal.year(date), 2)
    assert.equal(cal.month(date), 1)
    assert.equal(cal.monthCode(date), 'M01')
    assert.equal(cal.season(date), 'imbolc')
    assert.equal(cal.day(date), 38)
    assert.equal(cal.lunarMonth(date), 'Duember')
    assert.equal(cal.lunarDay(date), 24)
  })

  test('GC5: G2 Summer is 2026-06-21', () => {
    assert.equal(
      cal.dateFromFields({ year: 2, month: 4, day: 0 }).toString(),
      '2026-06-21',
    )
  })

  test('GC8, GC9: dateAdd and dateUntil', () => {
    assert.equal(cal.dateAdd(date, { months: 1 }).toString(), '2026-04-27')
    assert.equal(cal.season('2026-04-27'), 'spring')
    assert.equal(cal.day('2026-04-27'), 38)
    assert.equal(
      cal
        .dateUntil(date, '2028-01-01', { largestUnit: 'year' })
        .toString(),
      'P1Y6M17D',
    )
  })
})

describe('calendar methods', () => {
  const zone = 'America/Los_Angeles'
  const cal = new GravitationismCalendar(zone)

  test('the default zone is the zone of the system', () => {
    assert.equal(
      new GravitationismCalendar().timeZone,
      Temporal.Now.timeZoneId(),
    )
  })

  test('GC2: a date can be a string, a PlainDate, a PlainDateTime, or a ZonedDateTime', () => {
    const want = 38
    assert.equal(cal.day('2026-03-13'), want)
    assert.equal(cal.day(plain('2026-03-13')), want)
    assert.equal(
      cal.day(Temporal.PlainDateTime.from('2026-03-13T23:59')),
      want,
    )
    assert.equal(
      cal.day(
        Temporal.ZonedDateTime.from(
          '2026-03-13T00:00[America/Los_Angeles]',
        ),
      ),
      want,
    )
  })

  test('GC4: the week', () => {
    assert.equal(cal.daysInWeek(), 7)
    assert.equal(cal.monthsInYear(), 8)
    // 2026-03-13 is a Friday
    assert.equal(cal.dayOfWeek('2026-03-13'), 5)
    assert.equal(cal.dayOfWeek('2026-03-15'), 7)
    assert.equal(cal.dayOfWeek('2026-03-16'), 1)
  })

  test('GC4: the days of G2', () => {
    // 2025-12-21 through 2026-12-20
    assert.equal(cal.dayOfYear('2025-12-21'), 0)
    assert.equal(cal.dayOfYear('2026-12-20'), 364)
    assert.equal(cal.daysInYear('2026-06-01'), 365)
    assert.equal(cal.inLeapYear('2026-06-01'), false)
    assert.equal(cal.year('2026-12-21'), 3)
    assert.equal(cal.daysInMonth('2026-03-13'), 45)
    // 2027-12-21 through 2028-12-20, with 2028-02-29
    assert.equal(cal.daysInYear('2028-06-01'), 366)
    assert.equal(cal.inLeapYear('2028-06-01'), true)
  })

  test('GC6: monthCode in place of month', () => {
    assert.equal(
      cal.dateFromFields({ year: 2, monthCode: 'M04', day: 0 }).toString(),
      '2026-06-21',
    )
    assert.equal(
      cal
        .dateFromFields({ year: 2, month: 4, monthCode: 'M04', day: 3 })
        .toString(),
      '2026-06-24',
    )
    assert.throws(
      () =>
        cal.dateFromFields({
          year: 2,
          month: 3,
          monthCode: 'M04',
          day: 0,
        }),
      RangeError,
    )
    for (const monthCode of ['M08', 'M09', 'M4', 'M04L', '4']) {
      assert.throws(
        () => cal.dateFromFields({ year: 2, monthCode, day: 0 }),
        RangeError,
        monthCode,
      )
    }
    assert.throws(() => cal.dateFromFields({ year: 2, day: 0 }), TypeError)
  })

  test('GC6: fields that are not integers, and years with no data', () => {
    const bad = [
      { year: 2.5, month: 4, day: 0 },
      { year: 2, month: 4.5, day: 0 },
      { year: 2, month: 4, day: 0.5 },
      { year: NaN, month: 4, day: 0 },
      { year: -54, month: 4, day: 0 },
      { year: 77, month: 0, day: 0 },
    ]
    for (const fields of bad) {
      assert.throws(
        () => cal.dateFromFields(fields),
        RangeError,
        JSON.stringify(fields),
      )
    }
    assert.equal(
      cal.dateFromFields({ year: -53, month: 0, day: 0 }).toString(),
      firstYearDay(zone),
    )
    assert.equal(
      cal.dateFromFields({ year: 76, month: 7, day: 43 }).toString(),
      addDays(endDay(zone), -1),
    )
  })

  test('GC7: overflow', () => {
    // G2 Imbolc has 45 days: 0 through 44
    const last = cal
      .dateFromFields({ year: 2, month: 1, day: 44 })
      .toString()
    assert.equal(last, '2026-03-19')
    const f = (
      month: number,
      day: number,
      overflow?: 'constrain' | 'reject',
    ) =>
      cal
        .dateFromFields(
          { year: 2, month, day },
          overflow ? { overflow } : {},
        )
        .toString()
    assert.equal(f(1, 45), last)
    assert.equal(f(1, 999, 'constrain'), last)
    assert.equal(f(1, -1), '2026-02-03')
    assert.equal(f(-1, 0), '2025-12-21')
    assert.equal(f(8, 0), '2026-11-07')
    assert.throws(() => f(1, 45, 'reject'), RangeError)
    assert.throws(() => f(1, -1, 'reject'), RangeError)
    assert.throws(() => f(-1, 0, 'reject'), RangeError)
    assert.throws(() => f(8, 0, 'reject'), RangeError)
    assert.equal(f(1, 44, 'reject'), last)
  })

  test('GC8: dateAdd adds years and seasons, and keeps the season day', () => {
    const add = (
      day: string,
      duration: Temporal.DurationLike | string,
      overflow?: 'reject',
    ) =>
      cal.dateAdd(day, duration, overflow ? { overflow } : {}).toString()
    // G2 Imbolc 38
    const day = '2026-03-13'
    assert.equal(add(day, { days: 10 }), '2026-03-23')
    assert.equal(add(day, { weeks: 1, days: 2 }), '2026-03-22')
    assert.equal(add(day, { weeks: -1, days: -2 }), '2026-03-04')
    assert.equal(add(day, 'P1M'), '2026-04-27')
    assert.equal(add(day, { months: -1 }), describe2(2, 0, 38))
    assert.equal(add(day, { years: 1 }), describe2(3, 1, 38))
    assert.equal(add(day, { years: -1 }), describe2(1, 1, 38))
    assert.equal(add(day, { years: -1, months: -1 }), describe2(1, 0, 38))
    assert.equal(add(day, { months: 8 }), add(day, { years: 1 }))
    assert.equal(add(day, { months: -9 }), describe2(1, 0, 38))
    assert.equal(
      add(day, { years: 1, months: 1, weeks: 1, days: 1 }),
      addDays(describe2(3, 2, 38), 8),
    )
    // Summer has 47 or 48 days, and Winter has 44 or 45
    const summer = cal
      .dateFromFields({ year: 2, month: 4, day: 46 })
      .toString()
    assert.equal(cal.daysInMonth(summer), 47)
    const winter3 = cal
      .dateFromFields({ year: 3, month: 0, day: 0 })
      .toString()
    const winterDays = cal.daysInMonth(winter3)
    assert.equal(
      add(summer, { months: 4 }),
      addDays(winter3, winterDays - 1),
    )
    assert.throws(() => add(summer, { months: 4 }, 'reject'), RangeError)
    // the day is constrained before the days are added
    assert.equal(
      add(summer, { months: 4, days: 1 }),
      addDays(winter3, winterDays),
    )
  })

  // the ISO day of a year, season number, and season day
  const describe2 = (year: number, month: number, day: number) =>
    cal
      .dateFromFields({ year, month, day }, { overflow: 'reject' })
      .toString()

  test('GC8: dateAdd out of the range of the data', () => {
    assert.throws(
      () => cal.dateAdd('2026-03-13', { years: 100 }),
      RangeError,
    )
    assert.throws(
      () => cal.dateAdd('2026-03-13', { years: -100 }),
      RangeError,
    )
    assert.throws(
      () => cal.dateAdd('2100-12-01', { days: 30 }),
      RangeError,
    )
    assert.throws(
      () => cal.dateAdd('1970-12-25', { days: -30 }),
      RangeError,
    )
  })

  test('GC9: dateUntil in days and weeks is the ISO difference', () => {
    const until = (
      a: string,
      b: string,
      largestUnit?: 'day' | 'days' | 'week' | 'weeks',
    ) => cal.dateUntil(a, b, largestUnit ? { largestUnit } : {}).toString()
    assert.equal(until('2026-03-13', '2026-03-13'), 'PT0S')
    assert.equal(until('2026-03-13', '2026-04-27'), 'P45D')
    assert.equal(until('2026-03-13', '2026-04-27', 'days'), 'P45D')
    assert.equal(until('2026-04-27', '2026-03-13', 'day'), '-P45D')
    assert.equal(until('2026-03-13', '2026-04-27', 'week'), 'P6W3D')
    assert.equal(until('2026-03-13', '2026-04-27', 'weeks'), 'P6W3D')
  })

  test('GC9: dateUntil in seasons and years', () => {
    const until = (
      a: string,
      b: string,
      largestUnit: 'month' | 'months' | 'year' | 'years',
    ) => cal.dateUntil(a, b, { largestUnit }).toString()
    assert.equal(until('2026-03-13', '2026-03-13', 'month'), 'PT0S')
    assert.equal(until('2026-03-13', '2026-04-27', 'month'), 'P1M')
    assert.equal(until('2026-03-13', '2026-04-27', 'months'), 'P1M')
    assert.equal(until('2026-03-13', '2026-04-26', 'month'), 'P44D')
    assert.equal(until('2026-03-13', '2026-04-28', 'month'), 'P1M1D')
    assert.equal(until('2026-04-27', '2026-03-13', 'month'), '-P1M')
    assert.equal(until('2026-03-13', '2028-01-01', 'month'), 'P14M17D')
    assert.equal(until('2026-03-13', '2028-01-01', 'years'), 'P1Y6M17D')
  })

  test(
    'GC9: dateAdd of dateUntil gives the second date',
    { timeout: 60_000 },
    () => {
      const days = [...walk(zone, firstYearDay(zone))].map(d => d.day)
      // a fixed sequence of numbers that looks random
      let seed = 12345
      const pick = () => {
        seed = (seed * 1103515245 + 12345) % 2 ** 31
        return days[seed % days.length]!
      }
      const bad: unknown[] = []
      for (let i = 0; i < 3000 && bad.length < 5; i++) {
        const one = pick()
        // near dates are the most likely to show a fault
        const two = i % 2 ? pick() : addDays(one, (i % 200) - 100)
        if (two < days[0]! || two > days[days.length - 1]!) continue
        for (const largestUnit of ['month', 'year'] as const) {
          const d = cal.dateUntil(one, two, { largestUnit })
          const back = cal.dateAdd(one, d).toString()
          const want = Math.sign(Temporal.PlainDate.compare(two, one))
          const signs = [d.years, d.months, d.weeks, d.days].map(Math.sign)
          if (
            back !== two ||
            signs.some(s => s !== 0 && s !== want) ||
            (largestUnit === 'month' && d.years !== 0) ||
            Math.abs(d.months) > (largestUnit === 'year' ? 7 : Infinity)
          ) {
            bad.push({
              one,
              two,
              largestUnit,
              duration: d.toString(),
              back,
            })
          }
        }
      }
      assert.deepEqual(bad, [])
    },
  )
})
