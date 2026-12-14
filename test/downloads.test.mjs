// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { badge, cnpmTotal, mergeJsr, renderBadges } from '../scripts/update-downloads.mjs'

describe('download statistics', () => {
  it('uses disjoint inclusive ranges even across a leap year boundary', async () => {
    const ranges = []
    const { total, years } = await cnpmTotal('2021-01-01', {}, async (url) => {
      const [start, end] = url.split('/range/')[1].split('/')[0].split(':')
      ranges.push([start, end])
      return { package: 'json-editor-vue', start, end, downloads: [{ day: end, downloads: 12 }] }
    })
    expect(ranges).toEqual([['2020-07-15', '2020-12-31'], ['2021-01-01', '2021-01-01']])
    expect(total).toBe(24)
    expect(years).toEqual({})
  })

  it('archives complete years once and refreshes only the current year each week', async () => {
    const ranges = []
    async function request(url) {
      const [start, end] = url.split('/range/')[1].split('/')[0].split(':')
      ranges.push([start, end])
      return { package: 'json-editor-vue', start, end, downloads: [{ day: start, downloads: 10 }] }
    }
    const first = await cnpmTotal('2022-01-08', { 2020: 66 }, request)
    expect(first.years).toEqual({ 2020: 66, 2021: 10 })
    const next = await cnpmTotal('2022-01-15', first.years, request)
    expect(next.total).toBe(86)
    expect(ranges).toEqual([
      ['2021-01-01', '2021-12-31'],
      ['2022-01-01', '2022-01-08'],
      ['2022-01-01', '2022-01-15'],
    ])
  })

  it('keeps expired JSR history and replaces, rather than adds, overlapping buckets', () => {
    const meta = { timeBucket: '2026-12-11T00:00:00Z', kind: 'jsr_meta', count: 12 }
    const tarball = { ...meta, kind: 'npm_tarball', count: 1 }
    const old = { ...meta, timeBucket: '2026-07-01T00:00:00Z' }
    const previous = mergeJsr({}, [old, meta, tarball])
    const next = mergeJsr(previous, [{ ...meta, count: 24 }, tarball])
    expect(next).toEqual({
      '2026-07-01 jsr_meta': 12,
      '2026-12-11 jsr_meta': 24,
      '2026-12-11 npm_tarball': 1,
    })
    expect(mergeJsr(next, [tarball])).toEqual(next)
  })

  it('renders the selected icons without adding monthly downloads to the total', () => {
    const images = renderBadges({ total: 6393196, npmMonthly: 213577, channels: { jsDelivrHits: 161357 } })
    for (const file of ['downloads.svg', 'downloads.zh-CN.svg']) {
      expect(images[file]).toContain('stroke="#80CBFF"')
      expect(images[file]).toContain('fill="#0969DA"')
    }
    expect(images['downloads.svg']).toContain('6.39M+')
    expect(images['npm-downloads.svg']).toContain('214k/month')
    expect(images['npm-downloads.svg']).toContain('#c12127')
    expect(images['jsdelivr-hits.svg']).toContain('161k hits')
    expect(images['npm-downloads.svg']).toContain('viewBox="0 0 256 256"')
    expect(images['jsdelivr-hits.svg']).toContain('#e14337')
    expect(images['jsdelivr-hits.svg']).toContain('#f9bd3e')
    expect(images['jsdelivr-hits.svg']).toContain('viewBox="0 0 256 273"')
    for (const [file, brand] of [['npm-downloads.svg', 'npm'], ['jsdelivr-hits.svg', 'jsdelivr']]) {
      const original = readFileSync(new URL(`../assets/brand/partners/${brand}.svg`, import.meta.url), 'utf8')
      const embedded = images[file].replace(/<svg x="5" y="\d+" width="\d+" height="\d+" /, '<svg ')
      expect(embedded).toContain(original.trim())
    }
  })

  it('keeps both READMEs and generated badges in sync with the saved snapshot', () => {
    const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
    const data = JSON.parse(read('../.github/downloads.json'))
    const workflow = read('../.github/workflows/downloads.yml')
    for (const [file, image] of Object.entries(renderBadges(data))) {
      expect(read(`../docs/${file}`)).toBe(image)
      expect(workflow).toContain(`docs/${file}`)
    }
    for (const [path, prefix, total] of [['../README.md', './docs/', 'downloads.svg'], ['../docs/README.zh-CN.md', './', 'downloads.zh-CN.svg']]) {
      const doc = read(path)
      for (const file of [total, 'npm-downloads.svg', 'jsdelivr-hits.svg']) {
        expect(doc).toContain(`src="${prefix}${file}"`)
      }
    }
  })

  it('rejects invalid counts', () => {
    expect(() => mergeJsr({}, [{ timeBucket: '2026-12-11T00:00:00Z', kind: 'jsr_meta', count: -1 }])).toThrow()
    expect(() => mergeJsr({}, undefined)).toThrow()
  })

  it.each([
    [6399999, '639 万+', '6.39M+'],
    [6400000, '640 万+', '6.40M+'],
    [10000000, '1000 万+', '10.00M+'],
  ])('truncates %i at ten thousand', (total, zh, en) => {
    expect(badge(total, true)).toContain(zh)
    expect(badge(total, false)).toContain(en)
  })
})
