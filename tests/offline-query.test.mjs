import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { onlineManager } from '@tanstack/react-query'
import ts from 'typescript'

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('/queryClient.ts')) {
      return {
        format: 'module',
        source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
          compilerOptions: { module: ts.ModuleKind.ESNext },
        }).outputText,
        shortCircuit: true,
      }
    }
    return nextLoad(url, context)
  },
})

const { queryClient } = await import('../src/core/services/queryClient.ts')

test('local queries and mutations run while the browser is offline', { timeout: 5000 }, async () => {
  const previousOnline = onlineManager.isOnline()
  onlineManager.setOnline(false)

  try {
    let value = 'before'
    assert.equal(await queryClient.fetchQuery({
      queryKey: ['offline-test'],
      queryFn: async () => value,
    }), 'before')

    await queryClient.getMutationCache().build(queryClient, {
      mutationFn: async next => { value = next },
    }).execute('after')
    assert.equal(value, 'after')
    assert.equal(await queryClient.fetchQuery({
      queryKey: ['offline-test-after'],
      queryFn: async () => value,
    }), 'after')
  } finally {
    queryClient.clear()
    onlineManager.setOnline(previousOnline)
  }
})
