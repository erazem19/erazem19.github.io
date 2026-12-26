import { icon } from './icons.js'
import { exaggeration } from './mountain.js'
import './panels.css'

const chapters = ['Overview', 'Slopes', 'Ski lifts', 'Lodges']
const types = {
  chair_lift: 'Chairlift', gondola: 'Gondola', platter: 'Platter lift',
  magic_carpet: 'Magic carpet', guest_house: 'Guest house', lodge: 'Mountain lodge',
  hotel: 'Hotel', bar: 'Bar', restaurant: 'Restaurant', shelter: 'Mountain hut', peak: 'Summit',
}
const meters = value => Math.round(value).toLocaleString('en-US') + ' m'
const distance = value => value < 1000 ? meters(value) : (value / 1000).toFixed(2) + ' km'
const capitalize = text => text[0].toUpperCase() + text.slice(1)
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Undo the display exaggeration before measuring the mapped path in metres.
function measure({ path }) {
  let length = 0
  const samples = path.map(({ x, y, z }, i) => {
    if (i) {
      const prev = path[i - 1]
      length += Math.hypot(x - prev.x, (y - prev.y) / exaggeration, z - prev.z)
    }
    return { at: length, elevation: y / exaggeration + 1550 }
  })
  const start = samples[0].elevation, end = samples.at(-1).elevation
  return { samples, length, start, end }
}

function profile({ samples, length, start, end }) {
  const altitudes = samples.map(p => p.elevation)
  const high = Math.max(...altitudes), low = Math.min(...altitudes)
  const points = samples.map(({ at, elevation }) => [
    (4 + 272 * at / (length || 1)).toFixed(1),
    (6 + 48 * (high - elevation) / (high - low || 1)).toFixed(1),
  ])
  return `<div class="profile">
    <div><span>${meters(start)}</span><span>${meters(end)}</span></div>
    <svg viewBox="0 0 280 66" preserveAspectRatio="none" role="img"
      aria-label="Estimated elevation profile from ${meters(start)} to ${meters(end)}">
      <defs><linearGradient id="elevation-fill" x2="0" y2="1">
        <stop stop-color="currentColor" stop-opacity=".36"/>
        <stop offset="1" stop-color="currentColor" stop-opacity=".025"/>
      </linearGradient></defs>
      <path d="M4 6H276 M4 30H276 M4 54H276" stroke="white" opacity=".22" stroke-dasharray="3 4"/>
      <path d="M${points.join(' ')}V66H4Z" fill="url(#elevation-fill)"/>
      <polyline points="${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="2.5"
        stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      ${[points[0], points.at(-1)].map(([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="3" stroke="white" fill="currentColor" stroke-width="2"/>`).join('')}
    </svg>
  </div>`
}

function descriptor(f) {
  if (f.kind === 'run') return capitalize(f.difficulty)
  const seats = f.seats > 1 ? ` · ${f.seats} seats` : f.type === 'chair_lift' && f.seats === 1 ? ' · 1 seat' : ''
  return (types[f.type] || capitalize(f.type.replaceAll('_', ' '))) + seats
}

function badge(f) {
  const pictogram = f.kind === 'peak' ? 'Mountain' :
    ['restaurant', 'bar'].includes(f.type) ? 'Utensils' : 'BedDouble'
  return `<span class="badge ${f.kind} ${f.difficulty || ''}">${f.ref ? escape(f.ref) : icon(pictogram, 16)}</span>`
}

function nearestLift([lon, lat], lifts) {
  // Compare stations, not the cable between them. This is a straight-line distance.
  const stations = lifts.flatMap(lift => [lift.points[0], lift.points.at(-1)].map(([x, y]) => ({
    lift, distance: Math.hypot((x - lon) * 77050, (y - lat) * 111170),
  })))
  return stations.sort((a, b) => a.distance - b.distance)[0]
}

export function makePanels({ runs, lifts, lodges, onSelect, onClose }) {
  const panel = document.getElementById('panels')
  const lists = [[], runs, lifts, lodges]
  const measurements = new Map([...runs, ...lifts].map(f => [f, measure(f)]))
  const positions = []
  let lastList = 0, lastRow
  panel.setAttribute('aria-labelledby', 'panel-title')

  function row(f, index) {
    const metric = measurements.has(f) ? distance(measurements.get(f).length) : meters(f.elevation)
    return `<button class="panel-row" data-row="${index}" type="button">
      ${badge(f)}
      <span class="row-title">${escape(f.name)}<small>${descriptor(f)}</small></span>
      <span class="row-metric">${metric}</span>${icon('ChevronRight', 15)}
    </button>`
  }

  function location(f, station) {
    const [lon, lat] = f.point
    return `<div class="panel-location">
      <p>${icon('Mountain', 17)} ${meters(f.elevation)}</p>
      <p>${icon('MapPin', 17)} ${lat.toFixed(5)}° N, ${lon.toFixed(5)}° E</p>
    </div>
    ${station ? `<p class="nearby">Nearest lift station · direct distance</p>
      <button class="panel-row" data-nearest type="button">
        ${icon('CableCar', 18)}<span class="row-title">${escape(station.lift.name)}</span>
        <span class="row-metric">${distance(station.distance)}</span>${icon('ChevronRight', 15)}
      </button>` : ''}`
  }

  function detail(f, close, station) {
    const m = measurements.get(f)
    const prefix = f.kind === 'run' ? 'Slope · ' : ''
    return `<div class="detail ${f.difficulty || ''}">
      <div class="detail-type">${badge(f)} ${prefix}${descriptor(f)}${close}</div>
      <h2 id="panel-title">${escape(f.name).replaceAll(' – ', '&nbsp;– ')}</h2>
      ${m ? `<dl title="Estimated from the mapped terrain">
        <div><dt>Length</dt><dd>${distance(m.length)}</dd></div>
        <div><dt>Vertical ${f.kind === 'run' ? 'drop' : 'rise'}</dt><dd>${meters(Math.abs(m.start - m.end))}</dd></div>
      </dl>${profile(m)}` : location(f, station)}
    </div>`
  }

  return function update(chapter, selected) {
    const wasFocused = panel.contains(document.activeElement)
    if (lastList) positions[lastList] = panel.querySelector('.panel-list').scrollTop
    lastList = selected ? 0 : chapter
    if (!selected && !chapter) {
      panel.replaceChildren()
      return
    }
    const close = `<button class="panel-close" aria-label="Back to ${chapters[selected ? chapter : 0]}" type="button">${icon('X', 18)}</button>`
    const features = lists[chapter]
    const station = selected?.point && nearestLift(selected.point, lifts)
    panel.innerHTML = selected ? detail(selected, close, station) : `
      <div class="panel-head"><h2 id="panel-title">${chapters[chapter]}</h2><span>${features.length}</span>${close}</div>
      <div class="panel-list">${features.map(row).join('')}</div>`
    const dismiss = panel.querySelector('.panel-close')
    dismiss.onclick = () => onClose()
    if (selected) {
      const nearest = panel.querySelector('[data-nearest]')
      if (nearest) nearest.onclick = () => onSelect(station.lift)
    } else {
      const list = panel.querySelector('.panel-list')
      list.scrollTop = positions[chapter] || 0
      list.onclick = event => {
        const button = event.target.closest('[data-row]')
        if (button) {
          lastRow = features[button.dataset.row]
          onSelect(lastRow)
        }
      }
    }
    if (wasFocused) {
      const previous = panel.querySelector(`[data-row="${features.indexOf(lastRow)}"]`)
      const focus = previous || dismiss
      focus.focus({ preventScroll: true })
    }
  }
}
