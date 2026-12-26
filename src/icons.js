import {
  ArrowDown, ArrowLeft, ArrowUpRight, ArrowUp, ArrowDownToLine, BedDouble, CableCar, ChartSpline,
  ChevronRight, ChevronDown, ChevronUp, Coffee, ExternalLink, Focus, House, Info, Layers, MapPin, Maximize,
  Menu, Minimize, Minus, Mountain, MountainSnow, Plus, Route, Tags, Utensils, X
} from 'lucide'

const icons = {
  ArrowDown, ArrowLeft, ArrowUpRight, ArrowUp, ArrowDownToLine, BedDouble, CableCar, ChartSpline,
  ChevronRight, ChevronDown, ChevronUp, Coffee, ExternalLink, Focus, House, Info, Layers, MapPin, Maximize,
  Menu, Minimize, Minus, Mountain, MountainSnow, Plus, Route, Tags, Utensils, X
}

export function icon(name, size=20) {
  const shape=icons[name].map(([tag,attr])=>`<${tag} ${Object.entries(attr).map(([k,v])=>`${k}="${v}"`).join(' ')}/>`).join('')
  return `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`
}
