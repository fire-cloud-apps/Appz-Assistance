import { useState } from 'react'
import { ActionIcon, Box, Button, Combobox, Group, Loader, Modal, Select, Stack, Text, TextInput, useCombobox } from '@mantine/core'
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { Icon } from '@iconify/react'
import { searchGlobalItems, type GlobalSearchItem, type GlobalSearchModule } from '../services/globalSearch'
import styles from './GlobalSearchControl.module.css'

interface GlobalSearchControlProps {
  modules: GlobalSearchModule[]
  onSelect: (item: GlobalSearchItem) => void
  defaultModuleId?: string
}

export function GlobalSearchControl({ modules, onSelect, defaultModuleId }: GlobalSearchControlProps) {
  const [moduleId, setModuleId] = useState(defaultModuleId)
  const [query, setQuery] = useState('')
  const [mobileOpened, setMobileOpened] = useState(false)
  const isMobile = useMediaQuery('(max-width: 47.99em)')
  const [debouncedQuery] = useDebouncedValue(query, 250)
  const selectedModule = modules.find(module => module.id === moduleId) ?? modules[0]
  const ready = !!query.trim() && query === debouncedQuery
  const combobox = useCombobox({ onDropdownClose: () => combobox.resetSelectedOption() })
  const { data: results = [], isPending, isFetching, isError, refetch } = useQuery({
    queryKey: ['global-search', selectedModule?.id, debouncedQuery],
    queryFn: async () => {
      if (!selectedModule) throw new Error('No searchable module is available.')
      return searchGlobalItems(await selectedModule.getItems(), debouncedQuery)
    },
    enabled: !!selectedModule && ready,
    staleTime: 0,
    retry: 1,
    networkMode: 'always',
  })

  const fields = (
    <Box className={styles.searchControl}>
      <Select
        aria-label="Search module"
        data={modules.map(module => ({ value: module.id, label: module.label }))}
        value={selectedModule?.id ?? null}
        allowDeselect={false}
        disabled={!selectedModule}
        className={styles.moduleSelector}
        classNames={{ input: styles.moduleInput }}
        leftSectionWidth={30}
        rightSectionWidth={26}
        leftSection={<Icon icon={selectedModule?.icon ?? 'lucide:layout-grid'} width={16} aria-hidden="true" />}
        renderOption={({ option }) => (
          <Group gap="xs" wrap="nowrap">
            <Icon icon={modules.find(module => module.id === option.value)?.icon ?? 'lucide:layout-grid'} width={16} aria-hidden="true" />
            <span>{option.label}</span>
          </Group>
        )}
        onChange={value => {
          if (!value) return
          setModuleId(value)
          setQuery('')
          combobox.closeDropdown()
        }}
      />
      <Combobox
        store={combobox}
        withinPortal
        zIndex={1100}
        onOptionSubmit={value => {
          const item = results.find(result => result.id === value)
          if (!item || !ready) return
          combobox.closeDropdown()
          setQuery('')
          setMobileOpened(false)
          onSelect(item)
        }}
      >
        <Combobox.Target>
          <TextInput
            aria-label="Global search"
            placeholder={isMobile ? 'Search...' : 'Search names and descriptions'}
            value={query}
            disabled={!selectedModule}
            rightSection={isFetching ? <Loader size="xs" /> : <Icon icon="lucide:search" width={18} aria-hidden="true" />}
            className={styles.searchInputRoot}
            classNames={{ input: styles.searchInput }}
            onChange={event => {
              setQuery(event.currentTarget.value)
              combobox.resetSelectedOption()
              combobox.openDropdown()
            }}
            onFocus={() => {
              if (ready) void refetch()
              combobox.openDropdown()
            }}
            onBlur={() => combobox.closeDropdown()}
          />
        </Combobox.Target>
        <Combobox.Dropdown className={styles.searchDropdown}>
          <Combobox.Options>
            {!query.trim() ? (
              <Combobox.Empty>Type to search {selectedModule?.label}.</Combobox.Empty>
            ) : !ready || isPending || isFetching ? (
              <Combobox.Empty>Searching...</Combobox.Empty>
            ) : isError ? (
              <Combobox.Empty>
                <Text size="sm" c="red" role="alert">Search failed. Please try again.</Text>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => {
                    combobox.openDropdown()
                    void refetch()
                  }}
                >
                  Retry
                </Button>
              </Combobox.Empty>
            ) : results.length === 0 ? (
              <Combobox.Empty>No matches found.</Combobox.Empty>
            ) : results.map(item => (
              <Combobox.Option key={item.id} value={item.id}>
                <Stack gap={2}>
                  <Group justify="space-between" wrap="nowrap">
                    <Text size="sm" fw={500} lineClamp={1}>{item.title}</Text>
                    <Text size="xs" c="dimmed">{item.type}</Text>
                  </Group>
                  {item.description && <Text size="xs" c="dimmed" lineClamp={2}>{item.description}</Text>}
                </Stack>
              </Combobox.Option>
            ))}
          </Combobox.Options>
        </Combobox.Dropdown>
      </Combobox>
    </Box>
  )

  if (isMobile) {
    return (
      <>
        <ActionIcon variant="subtle" aria-label="Open global search" onClick={() => setMobileOpened(true)}>
          <Icon icon="lucide:search" width={20} />
        </ActionIcon>
        <Modal
          opened={mobileOpened}
          onClose={() => { setMobileOpened(false); combobox.closeDropdown() }}
          title="Global Search Control"
          padding="sm"
          classNames={{ inner: styles.modalInner }}
        >
          {fields}
        </Modal>
      </>
    )
  }

  return <Box style={{ flex: 1, minWidth: 0, maxWidth: 520 }}>{fields}</Box>
}
