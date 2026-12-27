# Calendar Contracts

These are the rules that the code must obey. They come from
`README.md`. Each rule has an ID. The tests in `test/` name the ID
of the rule that they check.

## Terms

- **Instant**: an exact point in time, the same in all time zones.
- **Local day**: a calendar day in one time zone.
- **Solar event**: the instant that starts a season. The winter
  solstice is the solar event that starts winter.
- **New moon**: the instant of a new moon.
- **Zone**: an IANA time zone, such as `America/Los_Angeles`.

Intervals are half-open. `[a, b)` contains `a` and does not
contain `b`.

## Source Data

- **D1** `data/events.txt` has one line for each solar event, in
  time order. The 8 season events repeat in this order: winter,
  imbolc, spring, beltane, summer, lughnasadh, autumn, samhain.
- **D2** Each year also has one perihelion and one aphelion. These
  do not start a season.
- **D3** `data/new-moons.txt` has one line for each new moon, in
  time order. The time from one new moon to the next is more than
  29.2 days and less than 29.9 days.
- **D4** `data/events.txt` is the output of `src/parse-solar.ts`.
  `data/new-moons.txt` is the output of `src/parse-lunar.ts`.
- **D5** `data/solar-events.json`, `data/solar-seasons.json`, and
  `data/months.json` are the output of the code in `src`, for
  instants at or after 1970-01-01T00:00Z.
- **D6** The source times have a precision of 1 minute. The rules
  compare the times as they are in the data.

## Seasons And Years

- **S1** A season is the interval `[event, next event)`. Its name
  is the name of the solar event that starts it.
- **S2** A year is the interval `[winter solstice, next winter
  solstice)`. It has 8 seasons, in the order of D1. Their numbers
  are 0 (winter) through 7 (samhain).
- **S3** Year G0 starts at the winter solstice of December 2023
  (2023-12-22T03:28Z). Year G(n) starts at the winter solstice of
  December of CE year 2023 + n. Years before G0 are negative.
- **S4** `getSeasons()` gives each season that has a known end, in
  time order: `name`, `date` (the instant of the solar event),
  `gyear`, and `days`.
- **S5** `days` is the count of local days in the season (Z1), in
  the zone of the machine that made the data file. The data file
  in this repository is for `America/Los_Angeles`.

## Lunar Months

- **M1** A lunar month is the interval `[new moon, next new moon)`.
- **M2** A lunar month is January if, and only if, its interval
  contains the instant of a winter solstice: `new moon <= solstice
  < next new moon`. The local day of the events has no effect on
  the name. The name is the same in all zones.
- **M3** If a new moon and a winter solstice are at the same
  instant, the month that starts at that new moon is January. This
  follows from M1 and M2.
- **M4** The months after January have these names, in order:
  Primember, Duember, Triember, Fourember, Pentember, Sexember,
  September, October, November, December, Elfember.
- **M5** If the month after Elfember is not January, its name is
  Fayember. The month after Fayember is always January.
- **M6** Thus, from one January to the next there are 12 or 13
  months. Each winter solstice is in exactly one January, and each
  January contains exactly one winter solstice.
- **M6a** Fayember occurs every 2 or 3 years. Two years in sequence
  do not each have a Fayember, and 3 years in sequence do not all
  have none.
- **M7** `getMonths()` gives each lunar month in time order: `name`,
  `start`, and `end`. The `end` of a month is the `start` of the
  next month. The list has no month whose name is not known. A
  name is not known if the data does not have the winter solstices
  that decide it.
- **M8** `nameMonths(newMoons, solstices)` applies M1 through M7 to
  lists of instants.

### Result Of M2 When The Events Are Near

The new moon can be a short time after the winter solstice. Then
the month that starts at that new moon does not contain the
solstice. It is Primember. The month before it is January.

The data from 1970 through 2100 has these winter solstices with a
new moon less than 24 hours away:

| Solstice (UTC)   | New moon (UTC)   | New moon is        | Month that starts at this new moon |
| ---------------- | ---------------- | ------------------ | ---------------------------------- |
| 1976-12-21 17:35 | 1976-12-21 02:08 | 15 h 27 min before | January                            |
| 1984-12-21 16:23 | 1984-12-22 11:47 | 19 h 24 min after  | Primember                          |
| 1995-12-22 08:17 | 1995-12-22 02:22 | 5 h 55 min before  | January                            |
| 2014-12-21 23:04 | 2014-12-22 01:36 | 2 h 32 min after   | Primember                          |
| 2033-12-21 13:47 | 2033-12-21 18:47 | 5 h 00 min after   | Primember                          |
| 2052-12-21 04:18 | 2052-12-21 04:15 | 3 min before       | January                            |
| 2071-12-21 19:05 | 2071-12-21 11:47 | 7 h 18 min before  | January                            |
| 2090-12-21 09:46 | 2090-12-21 01:30 | 8 h 16 min before  | January                            |

## Local Days

A calendar date is a local day. These rules give the season and
the lunar month of a local day in a zone.

- **Z1** A season starts on the local day that contains its solar
  event. A local day is in the last season that starts on or
  before that day.
- **Z2** The season day of a local day is the count of days from
  the first day of its season. The first day is day 0.
- **Z3** The year of a local day is the year of its season. Thus a
  year starts on the local day that contains the winter solstice.
- **Z4** A lunar month starts on the local day that contains its
  new moon. A local day is in the last lunar month that starts on
  or before that day.
- **Z5** The lunar day of a local day is the count of days from the
  first day of its lunar month. The first day is day 0.
- **Z6** The time of day has no effect. All instants in one local
  day have the same season, year, lunar month, and day numbers.
- **Z7** A season has 44 through 48 local days. A year has 365 or
  366 local days. A lunar month has 29 or 30 local days. This rule
  does not apply to a zone in the years when it moved across the
  date line (for example `Pacific/Apia` in 2011), because that
  zone then has a calendar day that did not occur.
- **Z8** A January is **aligned** in a zone if its first local day
  is also the first local day of winter. This occurs if, and only
  if, the new moon is at or before the solstice, and the two are
  in the same local day.
- **Z9** If the new moon is after the solstice, and the two are in
  the same local day, then that day is day 0 of winter and day 0
  of Primember. It is not aligned. In that zone, the days of that
  January end one day before the solstice day. This follows from
  M2 and Z4, because local days depend on the zone. The instant of
  the solstice is still in January (M2): winter started in the
  last hours of January.

- **Z10** The season, the year, the lunar month, and the day
  numbers of an instant depend on the zone, because local days
  depend on the zone. Two zones can give different dates for the
  same instant. Thus the border between two zones can act as a
  date line. This is accepted. A calendar that gives the same date
  in all zones is future work, and it cannot use local days in
  this way.

Examples for Z8 and Z9:

| Local day  | Zone                | Season             | Lunar month      |
| ---------- | ------------------- | ------------------ | ---------------- |
| 1995-12-21 | America/Los_Angeles | G-29 Samhain 44    | January, day 0   |
| 1995-12-22 | America/Los_Angeles | G-28 Winter, day 0 | January, day 1   |
| 1995-12-22 | UTC                 | G-28 Winter, day 0 | Aligned January  |
| 2014-12-21 | America/Los_Angeles | G-9 Winter, day 0  | Primember, day 0 |
| 2014-12-21 | UTC                 | G-9 Winter, day 0  | January, day 29  |
| 2014-12-22 | UTC                 | G-9 Winter 1       | Primember, day 0 |
| 2033-12-20 | America/Los_Angeles | G9 Samhain 44      | January, day 29  |
| 2033-12-21 | America/Los_Angeles | G10 Winter, day 0  | Primember, day 0 |
| 2033-12-21 | Asia/Dhaka          | G10 Winter, day 0  | January, day 29  |
| 2033-12-22 | Asia/Dhaka          | G10 Winter 1       | Primember, day 0 |
| 2052-12-20 | America/Los_Angeles | G29 Winter, day 0  | Aligned January  |
| 2052-12-21 | UTC                 | G29 Winter, day 0  | Aligned January  |

## Text Forms

- **T1** The short form is `G<year>-<season number>-<season day>`.
  The season number and the season day each have 2 digits, with a
  zero in front if necessary. The year has no added zero.
  Example: `G2-01-38`. A negative year has a minus sign: `G-9-00-00`.
- **T2** The long form is `<weekday>, G<year> <Season>[ <season
  day>], [Day <lunar day> of ]<Month>`. Example: `Friday, G2
  Imbolc 38, Day 24 of Duember`.
- **T3** Season day 0 has no number: `Sunday, G2 Summer, Day 7 of
  Sexember`.
- **T4** Lunar day 0 has no number: `Sunday, G2 Winter 28,
  Primember`.
- **T5** The first day of an aligned January (Z8) has `Aligned
  January` as its month part: `Friday, G29 Winter, Aligned
  January`. No other day has it.

## Range

- **R1** The data supports local days from the first day of the
  first season in `getSeasons()` (imbolc of G-54, February 1970)
  to the day before the last winter solstice in the data (December
  2100).
- **R2** `getMonths()` has a lunar month for each local day of R1,
  in each zone.

## GravitationismDate

`GravitationismDate` uses the zone of the system.

- **GD1** The constructor accepts a `Date`, a number of
  milliseconds, a date string, or a `GravitationismDate`. With no
  argument, it uses the current time. `isoDate` is that instant.
- **GD2** `season`, `seasonDate`, `year`, `lunarMonth`, and
  `lunarDate` obey Z1 through Z6, for the local day of `isoDate`.
- **GD3** `shortString` obeys T1. `fullString` and `toString()`
  obey T2 through T5.
- **GD5** `solarLongitude` is the ecliptic longitude of the Sun at
  `isoDate`, in radians, from 0 up to 2π. At the solar event of
  season number `n` (S2) it is the turn `0.75 + n / 8`, less whole
  turns, times 2π. Thus it is 0 at the spring equinox and 3π/2 at
  the winter solstice. At other instants it is an estimate: the
  part of the season that is done, times π/4, added to the value at
  the solar event of the season of the local day. On season day 0,
  an instant before the solar event has a value that is less than
  the value at the event.
- **GD4** A date that is not valid, or that is not in the range
  R1, throws a `RangeError`.

## GravitationismCalendar

`new GravitationismCalendar(zone)` uses the given zone. The default
is the zone of the system.

- **GC1** The calendar supports full years only: from the first
  local day of the first winter in `getSeasons()` (G-53) to the
  end of R1 (the last day of G76). A date that is not in this
  range throws a `RangeError`.
- **GC2** `year`, `season`, and `day` obey Z1 through Z3. `month`
  is the season number of S2. `monthCode` is `M00` through `M07`.
- **GC3** `lunarMonth` and `lunarDay` obey Z4 and Z5.
- **GC4** `dayOfYear` is the count of days from the first day of
  the year. The first day is day 0. `daysInMonth` is the count of
  local days in the season. `daysInYear` is the count of local
  days in the year. `inLeapYear` is true if the year has 366 days.
  `monthsInYear` is 8. `daysInWeek` is 7. `dayOfWeek` is 1 (Monday)
  through 7 (Sunday).
- **GC5** `dateFromFields({ year, month, day })` gives the ISO date
  with those fields. For each date in range, the fields of the
  date give the same date back.
- **GC6** `dateFromFields` accepts `monthCode` in place of `month`.
  If the two do not agree, it throws a `RangeError`. If the two
  are absent, it throws a `TypeError`. A field that is not an
  integer throws a `RangeError`. A year with no data throws a
  `RangeError`.
- **GC7** With `overflow: 'constrain'` (the default),
  `dateFromFields` moves a `month` or `day` that is out of range to
  the nearest valid value. With `overflow: 'reject'`, it throws a
  `RangeError`.
- **GC8** `dateAdd` first adds the years and months as years and
  seasons, and keeps the season day (with the `overflow` rule of
  GC7). Then it adds the weeks and days as ISO days.
- **GC9** `dateUntil` with `largestUnit` of `day` or `week` gives
  the ISO difference. With `month` or `year`, it gives a duration
  in seasons (and years), and days. `dateAdd(one, dateUntil(one,
  two))` is `two`. No part of the duration has a sign opposite to
  the direction from `one` to `two`.

## ICS Feeds And Commands

The feeds use the zone of the system.

- **I1** The solar feed has one all-day event for each local day
  of R1. No day is absent, and no day occurs two times. The
  summary is the season name, then the season day if it is not 0.
  The description has the short form and the long form of that
  day.
- **I2** The solar feed has one timed event at the instant of each
  perihelion, each aphelion, and the start of each season of
  `getSeasons()`.
- **I3** The lunar feed has one all-day event for each lunar month
  of `getMonths()`. The event starts on the local day of the new
  moon (Z4), and ends on the local day of the next new moon. The
  summary is the name of the month.
- **I4** The files in `ics/` are the output of `src/gen-ics.ts` in
  `America/Los_Angeles`. The `DTSTAMP` lines are the time of the
  run and are not compared.
- **I5** `gravdate [date]` prints the long form of the date. With
  no argument, it prints the long form of the current time.
