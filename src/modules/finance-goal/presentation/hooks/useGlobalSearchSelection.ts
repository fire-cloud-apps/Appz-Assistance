import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { notifications } from '@mantine/notifications'

export function useGlobalSearchSelection<T>(loadItem: (id: string) => Promise<T | undefined>, onSelect: (item: T) => void) {
  const [searchParams, setSearchParams] = useSearchParams()
  const itemId = searchParams.get('itemId')

  useEffect(() => {
    if (!itemId) return
    let cancelled = false
    const selectItem = async () => {
      try {
        const item = await loadItem(itemId)
        if (cancelled) return
        if (!item) throw new Error('The selected item is no longer available.')
        onSelect(item)
      } catch (error) {
        if (cancelled) return
        console.error('Failed to open global search result:', error)
        notifications.show({
          title: 'Global Search',
          message: error instanceof Error ? error.message : 'Could not open the selected item.',
          color: 'red',
        })
      }
      if (!cancelled) {
        setSearchParams(previous => {
          const next = new URLSearchParams(previous)
          next.delete('itemId')
          return next
        }, { replace: true })
      }
    }
    void selectItem()
    return () => { cancelled = true }
  }, [itemId, loadItem, onSelect, setSearchParams])
}
