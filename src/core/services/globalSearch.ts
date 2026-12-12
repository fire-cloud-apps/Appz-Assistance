export interface GlobalSearchItem {
  id: string
  title: string
  description: string
  type: string
  path: string
}

export interface GlobalSearchModule {
  id: string
  label: string
  icon?: string
  getItems: () => Promise<GlobalSearchItem[]>
}

export function searchGlobalItems(items: GlobalSearchItem[], query: string): GlobalSearchItem[] {
  const normalizedQuery = query.trim().toLowerCase()
  if (!normalizedQuery) return []

  const terms = normalizedQuery.split(/\s+/)
  return items
    .map(item => {
      const title = item.title.toLowerCase()
      const text = `${title} ${item.description.toLowerCase()}`
      const score = title === normalizedQuery ? 0
        : title.startsWith(normalizedQuery) ? 1
        : title.includes(normalizedQuery) ? 2
        : terms.every(term => title.includes(term)) ? 3
        : 4
      return { item, score, matches: terms.every(term => text.includes(term)) }
    })
    .filter(result => result.matches)
    .sort((a, b) => a.score - b.score || a.item.title.localeCompare(b.item.title) || a.item.id.localeCompare(b.item.id))
    .slice(0, 5)
    .map(result => result.item)
}
