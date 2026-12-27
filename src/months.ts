import { readFileSync, writeFileSync } from 'fs'
import { dataFile } from './folders.ts'

export const lunarMonthNames = [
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
  'Fayember',
] as const

export type LunarMonthName = (typeof lunarMonthNames)[number]

export type LunarMonth = {
  name: LunarMonthName
  start: Date
  end: Date
}

const fromJson = (file: string): LunarMonth[] =>
  JSON.parse(readFileSync(file, 'utf8')).map((s: LunarMonth) => {
    s.start = new Date(s.start)
    s.end = new Date(s.end)
    return s
  }) as LunarMonth[]

/**
 * Name each lunar month. A lunar month is the time from one new moon
 * to the next. January is the month that contains the instant of a
 * winter solstice: `start <= solstice < end`. The local day of the
 * new moon and of the solstice has no effect.
 *
 * The lists must be in time order. The result has no month before
 * the first January, and no month that starts after the last
 * solstice, because their names are not known.
 */
export const nameMonths = (
  newMoons: Date[],
  solstices: Date[],
): LunarMonth[] => {
  const months: LunarMonth[] = []
  // index of the first solstice that is not before this month
  let s = 0
  let whichMonth = -1
  for (let i = 0; i < newMoons.length - 1; i++) {
    const start = newMoons[i]!
    const end = newMoons[i + 1]!
    while (s < solstices.length && solstices[s]! < start) s++
    const solstice = solstices[s]
    if (!solstice) break
    if (solstice < end) whichMonth = 0
    else if (whichMonth === -1) continue
    else whichMonth++
    const name = lunarMonthNames[whichMonth]
    if (!name) {
      throw new Error(
        `more than 13 lunar months before ${solstice.toISOString()}`,
      )
    }
    months.push({ name, start, end })
  }
  return months
}

const lines = (file: string) =>
  readFileSync(dataFile(file), 'utf8').trim().split('\n')

let months: LunarMonth[]
export const getMonths = (): LunarMonth[] => {
  if (months) return months
  try {
    return (months = fromJson(dataFile('months.json')))
  } catch {}
  // Use each solstice and new moon of the data to find the names,
  // then keep only the months in the Unix epoch.
  const newMoons = lines('new-moons.txt').map(d => new Date(d))
  const solstices = lines('events.txt')
    .filter(line => line.startsWith('winter '))
    .map(line => new Date(line.substring('winter '.length)))
  months = nameMonths(newMoons, solstices).filter(
    m => m.start.getTime() >= 0,
  )
  writeFileSync(
    dataFile('months.json'),
    JSON.stringify(months, null, 2) + '\n',
  )
  return months
}
