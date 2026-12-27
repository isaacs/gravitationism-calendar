// The ICS feeds and the gravdate command, in the zone of the system.
// Each test names the rule of CONTRACTS.md that it checks.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import {
  assert,
  beforeAll,
  describe,
  markSource,
  mockImport,
  spy,
  stub,
  test,
} from 'ubqtest'
import { getMonths, getSeasons, loadSolarEvents } from '../src/index.ts'
import { describeDay, localDay, walk } from './oracle.ts'

markSource('data')
markSource('ics')

const zone = Temporal.Now.timeZoneId()
// The files in ics/ are for America/Los_Angeles. The other runs do
// not compare them.
const pacific = zone === 'America/Los_Angeles'

const run = (...args: string[]) => {
  const r = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    maxBuffer: 2 ** 28,
  })
  assert.equal(r.stderr, '')
  assert.equal(r.status, 0)
  return r.stdout
}

type IcsEvent = Record<string, string>

// the properties of each event of a feed, with the text as it was
// before the ICS encoding
const parse = (ics: string): IcsEvent[] =>
  ics
    .replace(/\r\n[ \t]/g, '')
    .split('BEGIN:VEVENT')
    .slice(1)
    .map(block =>
      Object.fromEntries(
        block
          .split('\r\n')
          .filter(line => line.includes(':'))
          .map(line => {
            const i = line.indexOf(':')
            const value = line
              .slice(i + 1)
              .replace(/\\n/g, '\n')
              .replace(/\\([,;\\])/g, '$1')
            return [line.slice(0, i), value]
          }),
      ),
    )

// 20260313 as 2026-03-13
const dashes = (day: string | undefined) =>
  day?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')

// the lines of a feed that do not change from run to run
const stable = (ics: string) =>
  ics.split('\r\n').filter(line => !line.startsWith('DTSTAMP:'))

describe('solar feed', () => {
  let ics = ''
  let events: IcsEvent[] = []
  beforeAll({ timeout: 120_000 }, () => {
    ics = run('src/gen-ics.ts')
    events = parse(ics)
  })

  test(
    'I1: one all-day event for each local day',
    { timeout: 60_000 },
    () => {
      const got = events
        .filter(e => e['DTSTART;VALUE=DATE'])
        .map(e => ({
          day: dashes(e['DTSTART;VALUE=DATE']),
          summary: e.SUMMARY,
          description: e.DESCRIPTION,
        }))
      const want = [...walk(zone)].map(d => ({
        day: d.day,
        summary: d.season + (d.seasonDay ? ` ${d.seasonDay}` : ''),
        description: [d.short, d.long, d.seasonAt].join('\n'),
      }))
      assert.equal(got.length, want.length)
      const bad = got
        .map((g, i) => ({ got: g, want: want[i] }))
        .filter(
          ({ got, want }) => JSON.stringify(got) !== JSON.stringify(want),
        )
      assert.deepEqual(bad.slice(0, 5), [])
      assert.equal(new Set(got.map(g => g.day)).size, got.length)
    },
  )

  test('I2: one timed event for each solar event', () => {
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
    const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.000/g, '')
    const got = events
      .filter(e => e.DTSTART)
      .map(e =>
        [e.DTSTART, e.SUMMARY, e.DESCRIPTION, e.DURATION].join(' '),
      )
    const want = [
      ...loadSolarEvents()
        .filter(e => e.name === 'perihelion' || e.name === 'aphelion')
        .map(e => ({ ...e, gyear: e.date.getUTCFullYear() - 2024 })),
      ...getSeasons(),
    ].map(e =>
      [stamp(e.date), e.name, `G${e.gyear} ${cap(e.name)}`, 'PT1H'].join(
        ' ',
      ),
    )
    assert.deepEqual([...got].sort(), [...want].sort())
    assert.greaterThan(events.length - got.length, 47_000)
  })

  test('I1, I2: each event has its own UID', () => {
    assert.equal(new Set(events.map(e => e.UID)).size, events.length)
    assert.equal(
      events.every(e => e.UID),
      true,
    )
  })

  if (pacific) {
    test('I4: ics/solar-events.ics is the output', () => {
      const file = readFileSync('ics/solar-events.ics', 'utf8').trimEnd()
      // one comparison of the text: a difference of all lines is too
      // large to show
      assert(stable(file).join('\n') === stable(ics.trimEnd()).join('\n'))
    })
  }
})

describe('lunar feed', () => {
  let ics = ''
  let events: IcsEvent[] = []
  beforeAll({ timeout: 120_000 }, () => {
    ics = run('src/gen-ics.ts', 'months')
    events = parse(ics)
  })

  test('I3: one all-day event for each lunar month', () => {
    const got = events.map(e => ({
      start: dashes(e['DTSTART;VALUE=DATE']),
      end: dashes(e['DTEND;VALUE=DATE']),
      summary: e.SUMMARY,
    }))
    const want = getMonths().map(m => ({
      start: localDay(m.start.getTime(), zone),
      end: localDay(m.end.getTime(), zone),
      summary: m.name,
    }))
    assert.deepEqual<unknown>(got, want)
    assert.equal(new Set(events.map(e => e.UID)).size, events.length)
  })

  test('I3: the first day of the event is lunar day 0 of the month', () => {
    const bad = events
      .map(e => ({
        day: dashes(e['DTSTART;VALUE=DATE'])!,
        name: e.SUMMARY,
      }))
      // the first month starts before the first day of the range
      .slice(1)
      .filter(({ day, name }) => {
        const d = describeDay(day, zone)
        return d.lunarDay !== 0 || d.lunarMonth !== name
      })
    assert.deepEqual(bad, [])
  })

  if (pacific) {
    test('I4: ics/months.ics is the output', () => {
      const file = readFileSync('ics/months.ics', 'utf8').trimEnd()
      assert.deepEqual(stable(file), stable(ics.trimEnd()))
    })
  }
})

describe('feed errors', () => {
  test('an error of the ics package stops the command', async () => {
    stub(process, 'argv', [process.argv[0]!, 'src/gen-ics.ts', 'months'])
    const createEvents = spy((_events: unknown[], _headers: unknown) => ({
      error: new Error('bad event'),
    }))
    await assert.rejects(
      mockImport(
        () => import('../src/gen-ics.ts'),
        [[() => import('ics'), { createEvents }]],
      ),
      /bad event/,
    )
    assert.wasCalledTimes(createEvents, 1)
    assert.equal(createEvents.calls[0]?.args[0].length, getMonths().length)
  })
})

describe('gravdate', () => {
  test('I5: prints the long form of a date', () => {
    const d = describeDay('2026-03-13', zone)
    assert.equal(run('bin/gravdate.js', '2026-03-13T12:00'), d.long + '\n')
    assert.equal(
      run('src/current-gdate.ts', '2026-03-13T12:00'),
      d.long + '\n',
    )
  })

  test('I5: with no argument, prints the long form of the current time', () => {
    // the local day can change while the test runs
    const today = () =>
      describeDay(Temporal.Now.plainDateISO(zone).toString(), zone).long
    const before = today()
    const out = run('bin/gravdate.js').trimEnd()
    assert.contains([before, today()], out)
  })

  test('I5: a date out of range is an error', () => {
    const r = spawnSync(
      process.execPath,
      ['bin/gravdate.js', '1969-07-20'],
      {
        encoding: 'utf8',
      },
    )
    assert.equal(r.status, 1)
    assert.match(r.stderr, /RangeError: date out of range/)
    assert.equal(r.stdout, '')
  })
})
