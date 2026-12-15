import { useLiveQuery } from 'dexie-react-hooks'
import { useStorageState } from './runtime'

export function useStorageLiveQuery<T>(read: () => T | Promise<T>, dependencies: unknown[] = [], defaultResult?: T): T | undefined {
  const identity = useStorageState(state => state.identity)
  const revision = useStorageState(state => state.revision)
  return useLiveQuery(read, [...dependencies, identity, revision], defaultResult)
}
