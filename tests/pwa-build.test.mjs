import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { build, createLogger } from 'vite'

test('production PWA emits install assets and precaches the application shell', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'appz-pwa-test-'))
  const warnings = []
  const logger = createLogger('silent')
  logger.warn = message => warnings.push(message)

  try {
    await build({ build: { outDir, emptyOutDir: false }, customLogger: logger, logLevel: 'silent' })
    assert.doesNotMatch(warnings.join('\n'), /not recognized as a valid pseudo-element/)

    const [html, manifestText, registration, serviceWorker] = await Promise.all(
      ['index.html', 'manifest.webmanifest', 'registerSW.js', 'sw.js'].map(file =>
        readFile(join(outDir, file), 'utf8'),
      ),
    )
    const manifest = JSON.parse(manifestText)

    assert.match(html, /href="\/manifest\.webmanifest"/)
    assert.match(html, /src="\/registerSW\.js"/)
    assert.match(html, /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/)
    assert.match(registration, /serviceWorker\.register\('\/sw\.js'/)
    assert.equal(manifest.display, 'standalone')

    const appleIcon = await readFile(join(outDir, 'apple-touch-icon.png'))
    assert.equal(appleIcon.readUInt32BE(16), 180)
    assert.equal(appleIcon.readUInt32BE(20), 180)
    assert.ok(serviceWorker.includes('apple-touch-icon.png'))

    for (const size of [192, 512]) {
      const icon = manifest.icons.find(item => item.sizes === `${size}x${size}`)
      assert.equal(icon?.type, 'image/png')
      const image = await readFile(join(outDir, icon.src))
      assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
      assert.equal(image.readUInt32BE(16), size)
      assert.equal(image.readUInt32BE(20), size)
      assert.ok(serviceWorker.includes(icon.src), `${icon.src} is not precached`)
    }

    const assets = await readdir(join(outDir, 'assets'))
    const portfolioChunk = assets.find(file => /^FinanceGoalPortfolioPage-.*\.js$/.test(file))
    assert.ok(portfolioChunk, 'portfolio screen should have its own chunk')
    assert.ok(!html.includes(portfolioChunk), 'portfolio chunk should not be loaded by the application shell')

    const css = (await Promise.all(assets.filter(file => file.endsWith('.css')).map(file =>
      readFile(join(outDir, 'assets', file), 'utf8'),
    ))).join('\n')
    assert.match(css, /::highlight\(appz-note-speech\)\s*\{[^}]*--mantine-color-yellow-2/)
    assert.match(css, /::highlight\(appz-note-speech\)\s*\{[^}]*--mantine-color-yellow-5/)

    for (const file of assets) {
      assert.ok(serviceWorker.includes(`assets/${file}`), `${file} is not precached`)
      if (file.endsWith('.js')) {
        const { size } = await stat(join(outDir, 'assets', file))
        assert.ok(size <= 1_200_000, `${file} exceeds the 1200 kB chunk warning limit`)
      }
    }
    assert.ok(serviceWorker.includes('index.html'))
    assert.ok(serviceWorker.includes('manifest.webmanifest'))
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
})
