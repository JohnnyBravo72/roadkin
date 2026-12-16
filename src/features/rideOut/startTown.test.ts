import { describe, expect, it } from 'vitest'
import migration from '../../../supabase/migrations/20261216100000_ride_out_start_town.sql?raw'
import databaseTest from '../../../supabase/tests/start_town.test.sql?raw'
import { meetingArea, startTownFor, startTowns } from './startTown'
import { TOWNS } from './towns'

const unquote = (text: string) => text.replace(/''/g, "'")

describe('the town a ride starts in or near (D73)', () => {
  it('has the same towns as the database', () => {
    const list = migration.split('insert into private.towns')[1]!.split(';')[0]!
    const rows = [...list.matchAll(/\('(\w\w)', '((?:[^']|'')+)', ([\d.]+), ([\d.]+), ([\d.]+)\)/g)]
    expect(rows.map((row) => [row[1], unquote(row[2]!), +row[3]!, +row[4]!, +row[5]!])).toEqual(
      TOWNS.map((town) => [...town]),
    )
    expect(TOWNS).toHaveLength(196)
    expect(new Set(TOWNS.map(([, name]) => name)).size).toBe(TOWNS.length)
  })

  it('says the same as the database for the places its own test checks', () => {
    const places = [
      ...databaseTest.matchAll(
        /^ {2}\('((?:[^']|'')+)', ([\d.]+), ([\d.]+), '([^']+)', (true|false)\)[,;]$/gm,
      ),
    ]
    expect(places).toHaveLength(18)
    for (const [, place, lat, lng, town, near] of places) {
      expect({ place, ...startTowns([+lng!, +lat!])[0] }).toEqual({
        place,
        town,
        near: near === 'true',
      })
    }
  })

  it("works from the 2 km area, so two pins in one area can't be told apart", () => {
    // The same cell as ride_out_feed.test.sql, and two pins about 2.5 km apart in it.
    const [lng, lat] = meetingArea([24.4, 56.9])
    const a: [number, number] = [lng + 0.015, lat + 0.008]
    const b: [number, number] = [lng - 0.015, lat - 0.008]
    expect(meetingArea(a)).toEqual([lng, lat])
    expect(meetingArea(b)).toEqual([lng, lat])
    expect(startTowns(a)).toEqual(startTowns(b))
  })

  it('offers the leader the town and the next nearest ones, at most five', () => {
    expect(startTowns([24.614, 56.8162])).toEqual([
      { town: 'Ogre', near: false },
      { town: 'Ikšķile', near: true },
      { town: 'Ķegums', near: true },
      { town: 'Salaspils', near: true },
      { town: 'Baldone', near: true },
    ])
    // Far from every town in the list: none.
    expect(startTowns([13.405, 52.52])).toEqual([])
    expect(startTownFor([13.405, 52.52], 'Rīga')).toBeNull()
  })

  it("keeps the leader's pick while it is one of the choices", () => {
    const ogre: [number, number] = [24.614, 56.8162]
    expect(startTownFor(ogre, null)).toEqual({ town: 'Ogre', near: false })
    expect(startTownFor(ogre, 'Ikšķile')).toEqual({ town: 'Ikšķile', near: true })
    expect(startTownFor(ogre, 'Vilnius')).toEqual({ town: 'Ogre', near: false })
    expect(startTownFor(null, 'Ogre')).toBeNull()
  })
})
