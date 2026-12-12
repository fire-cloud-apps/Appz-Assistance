const allowedTags = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'])
const allowedAttributes = new Set([
  'viewBox', 'width', 'height', 'd', 'fill', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'x2', 'y1', 'y2',
  'points', 'transform', 'fill-rule', 'clip-rule', 'opacity',
])

export function sanitizeIconSvg(source: string): string {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = document.documentElement
  for (const element of [...root.querySelectorAll('*')].reverse()) {
    if (!allowedTags.has(element.localName)) {
      element.remove()
      continue
    }
    for (const attribute of [...element.attributes]) {
      if (!allowedAttributes.has(attribute.name) || /url\s*\(|javascript:/i.test(attribute.value)) element.removeAttribute(attribute.name)
    }
  }
  for (const attribute of [...root.attributes]) {
    if (!allowedAttributes.has(attribute.name) || /url\s*\(|javascript:/i.test(attribute.value)) root.removeAttribute(attribute.name)
  }
  if (root.localName !== 'svg' || !root.getAttribute('viewBox') || root.querySelector('parsererror')) {
    throw new Error('Icon provider returned an invalid SVG.')
  }
  return new XMLSerializer().serializeToString(root)
}
