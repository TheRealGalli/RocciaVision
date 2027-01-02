// sRGB #rrggbb in ingresso e uscita. I calcoli di luce usano RGB lineare.
export function linearRGB(hex) {
  return [1, 3, 5].map(i => {
    const s = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
}

export function luminance(hex) {
  const [r, g, b] = linearRGB(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function swatch(rgb) {
  return '#' + rgb.map(value => {
    const c = Math.max(0, Math.min(1, value))
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
    return Math.round(s * 255).toString(16).padStart(2, '0')
  }).join('')
}
