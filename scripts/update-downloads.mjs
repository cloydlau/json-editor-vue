import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const name = 'json-editor-vue'
const firstDay = '2020-07-15'
const snapshot = new URL('../.github/downloads.json', import.meta.url)

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Invalid download count')
  }
  return value
}

async function get(url) {
  // Keep the last snapshot on failure and wait for the next scheduled run.
  const response = await fetch(url, { signal: AbortSignal.timeout(45000) })
  if (!response.ok) {
    throw new Error(`${response.status} for ${url}`)
  }
  return response.json()
}

// The mirror accepts at most a year per request. Both endpoints are inclusive.
export async function cnpmTotal(today, previousYears, request = get) {
  const years = { ...previousYears }
  let total = 0
  for (let year = 2020; year <= Number(today.slice(0, 4)); year++) {
    if (Object.hasOwn(years, year)) {
      total += count(years[year])
      continue
    }
    const start = year === 2020 ? firstDay : `${year}-01-01`
    const end = `${year}-12-31` < today ? `${year}-12-31` : today
    const data = await request(`https://registry.npmmirror.com/downloads/range/${start}:${end}/${name}`)
    if (data.package !== name || data.start !== start || data.end !== end || !Array.isArray(data.downloads)) {
      throw new Error(`Invalid cnpm range ${start}:${end}`)
    }
    let annual = 0
    const days = new Set()
    for (const { day, downloads } of data.downloads) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < start || day > end || days.has(day)) {
        throw new Error(`Unexpected cnpm day ${day}`)
      }
      days.add(day)
      annual += count(downloads)
    }
    total += annual
    // Allow a week for late December data to settle before freezing the year.
    if (today >= `${year + 1}-01-08` && annual > 0) {
      years[year] = annual
    }
  }
  return { total: count(total), years }
}

// JSR returns a rolling window. Replace overlapping buckets, retain older ones.
// Only use total, since recentVersions is a breakdown of the same requests.
export function mergeJsr(previous, buckets) {
  if (!Array.isArray(buckets)) {
    throw new TypeError('Invalid JSR response')
  }
  const history = { ...previous }
  for (const { timeBucket, kind, count: value } of buckets) {
    if (!/^\d{4}-\d{2}-\d{2}T00:00:00Z$/.test(timeBucket) || !/^[a-z][a-z_]+$/.test(kind)) {
      throw new Error('Invalid JSR bucket')
    }
    history[`${timeBucket.slice(0, 10)} ${kind}`] = count(value)
  }
  return history
}

function brandIcon(file, size) {
  const svg = readFileSync(new URL(`../assets/brand/partners/${file}.svg`, import.meta.url), 'utf8').trim()
  // eslint-disable-next-line financial/no-division
  const y = (20 - size) / 2
  return svg.replace('<svg ', `<svg x="5" y="${y}" width="${size}" height="${size}" `)
}

const arrow = '<path transform="translate(7 3) scale(.875)" d="M8 1.7v8.2M4.6 6.7 8 10.1l3.4-3.4M2.1 10.7v2.1q0 1 1 1h9.8q1 0 1-1v-2.1" fill="none" stroke="#80CBFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 })

function renderBadge({ label, value, color, icon, left, right }) {
  const width = left + right
  // Pixel coordinates for the two badge segments.
  // eslint-disable-next-line financial/no-division
  const labelX = Math.ceil(left / 2) + 8
  // eslint-disable-next-line financial/no-division
  const valueX = left + Math.ceil(right / 2)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20" role="img" aria-label="${label}: ${value}">
  <title>${label}: ${value}</title>
  <rect width="${width}" height="20" rx="3" fill="${color}"/>
  <path fill="#555" d="M3 0H${left}V20H3Q0 20 0 17V3Q0 0 3 0Z"/>
  ${icon}
  <g fill="white" font-family="Verdana,sans-serif" font-size="11" text-anchor="middle">
    <text x="${labelX}" y="14">${label}</text>
    <text x="${valueX}" y="14">${value}</text>
  </g>
</svg>
`
}

export function badge(total, chinese) {
  const digits = String(count(total)).padStart(7, '0').slice(0, -4)
  const label = chinese ? '累计' : 'total'
  const value = chinese ? `${Number(digits)} 万+` : `${digits.slice(0, -2)}.${digits.slice(-2)}M+`
  return renderBadge({ label, value, color: '#0969DA', icon: arrow, left: 56, right: 14 + value.length * 8 })
}

export function renderBadges({ total, npmMonthly, channels }) {
  const monthly = compact.format(count(npmMonthly)).replace('K', 'k')
  const hits = compact.format(count(channels.jsDelivrHits)).replace('K', 'k')
  return {
    'downloads.svg': badge(total, false),
    'downloads.zh-CN.svg': badge(total, true),
    'npm-downloads.svg': renderBadge({
      label: 'npm',
      value: `${monthly}/month`,
      icon: brandIcon('npm', 12),
      color: '#CB3837',
      left: 51,
      right: 79,
    }),
    'jsdelivr-hits.svg': renderBadge({
      label: 'jsDelivr',
      value: `${hits} hits`,
      icon: brandIcon('jsdelivr', 14),
      color: '#F76032',
      left: 67,
      right: 61,
    }),
  }
}

async function refresh(previous) {
  if (!previous.jsrBuckets || Object.values(previous.jsrBuckets).reduce((sum, value) => sum + count(value), 0) !== previous.channels.jsr) {
    throw new Error('Missing or inconsistent JSR history')
  }
  const [npm, cnpm, cdn, jsr, monthly] = await Promise.all([
    get(`https://npm.chart.dev/api/packages/${name}`),
    cnpmTotal(new Date().toISOString().slice(0, 10), previous.cnpmYears),
    get(`https://data.jsdelivr.com/v1/stats/packages/npm/${name}?period=all`),
    get(`https://jsr.io/api/scopes/cloydlau/packages/${name}/downloads`),
    get(`https://api.npmjs.org/downloads/point/last-month/${name}`),
  ])
  if (npm.name !== name || monthly.package !== name) {
    throw new Error('Unexpected npm package')
  }
  const jsrBuckets = mergeJsr(previous.jsrBuckets, jsr.total)
  const channels = {
    npm: count(npm.total),
    cnpm: cnpm.total,
    jsDelivrHits: count(cdn.hits.total),
    jsr: Object.values(jsrBuckets).reduce((sum, value) => sum + count(value), 0),
  }
  if (Object.entries(channels).some(([key, value]) => !value || value < previous.channels[key])) {
    throw new Error('Incomplete download statistics')
  }
  const total = count(Object.values(channels).reduce((sum, value) => sum + value, 0))
  console.info({ total, channels })
  return { total, npmMonthly: count(monthly.downloads), channels, cnpmYears: cnpm.years, jsrBuckets }
}

if (import.meta.main) {
  const previous = JSON.parse(readFileSync(snapshot, 'utf8'))
  const data = process.argv.includes('--render') ? previous : await refresh(previous)
  const badges = renderBadges(data)
  if (data !== previous) {
    writeFileSync(snapshot, `${JSON.stringify(data, null, 2)}\n`)
  }
  for (const [file, svg] of Object.entries(badges)) {
    writeFileSync(new URL(`../docs/${file}`, import.meta.url), svg)
  }
}
