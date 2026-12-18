import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

const browserOptions = { executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true }
const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19087'

test('Notes read aloud supports voices, playback, highlighting and both editor formats without changing content', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 120_000,
}, async () => {
  const browser = await chromium.launch(browserOptions)
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
  await context.addInitScript(() => {
    class Utterance {
      constructor(text) { this.text = text }
    }
    const events = new EventTarget()
    const state = { voices: [], utterances: [], current: null, cancels: 0, pauses: 0, resumes: 0 }
    const synthesis = Object.assign(events, {
      paused: false,
      getVoices: () => state.voices,
      speak: utterance => { state.current = utterance; state.utterances.push(utterance) },
      cancel: () => {
        state.cancels++
        const previous = state.current
        state.current = null
        setTimeout(() => previous?.onerror?.({ error: 'canceled' }), 0)
      },
      pause: () => { state.pauses++; synthesis.paused = true },
      resume: () => { state.resumes++; synthesis.paused = false },
    })
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synthesis })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: Utterance })
    window.testSpeech = Object.assign(state, {
      loadVoices: () => {
        state.voices = [
          { voiceURI: 'local-a', name: 'Local English', lang: 'en-US', default: true, localService: true },
          { voiceURI: 'local-b', name: 'Local Tamil', lang: 'ta-IN', default: false, localService: true },
          { voiceURI: 'remote', name: 'Remote voice', lang: 'en-US', default: false, localService: false },
        ]
        events.dispatchEvent(new Event('voiceschanged'))
      },
      boundary: (charIndex, charLength = 0) => state.current?.onboundary?.({ name: 'word', charIndex, charLength }),
      end: () => {
        const previous = state.current
        state.current = null
        previous?.onend?.()
      },
      error: () => state.current?.onerror?.({ error: 'audio-busy' }),
    })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const controls = page.getByRole('region', { name: 'Read aloud controls' })
  try {
    await page.route('https://api.iconify.design/**', route => route.abort())
    await page.route(/^https:\/\/[^/]+\.clarity\.ms\//, route => route.abort())
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New Folder', exact: true }).click()
    await page.getByLabel(/^Folder Name/).fill('Read aloud tests')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByText('Read aloud tests', { exact: true }).first().click()
    await page.waitForURL('**/notes/folder/*')
    await page.getByRole('button', { name: 'New Note', exact: true }).first().click()
    const createDialog = page.getByRole('dialog', { name: 'Create Note' })
    await createDialog.getByLabel('Title').fill('Speech draft')
    const editor = createDialog.getByRole('textbox', { name: 'Content', exact: true })
    assert.equal(await createDialog.getByRole('button', { name: 'Read aloud', exact: true }).isDisabled(), true)
    await editor.evaluate(element => {
      const data = new DataTransfer()
      data.setData('text/plain', 'Hello world. Read aloud.')
      data.setData('text/html', '<h2>Hello <em>world</em>.</h2><p>Read <strong>aloud</strong>.</p><pre><code>skipThisCode()</code></pre><ul><li>List item</li></ul><table><tr><th>Name</th><th>Value</th></tr><tr><td>First</td><td>Second</td></tr></table>')
      element.focus()
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await editor.locator('table').waitFor()
    const original = await editor.innerHTML()
    await createDialog.getByRole('button', { name: 'Read aloud', exact: true }).hover()
    await page.getByRole('tooltip', { name: 'Read aloud', exact: true }).waitFor()
    await createDialog.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByText(/No on-device voices are available\./).waitFor()
    assert.equal(await controls.getByRole('button', { name: 'Play read aloud' }).isDisabled(), true)
    await page.evaluate(() => window.testSpeech.loadVoices())
    await controls.getByLabel('Voice', { exact: true }).selectOption('local-b')
    assert.equal(await controls.getByLabel('Voice', { exact: true }).locator('option').count(), 2)
    await controls.getByLabel('Reading speed').selectOption('1.25')
    assert.equal(await page.getByRole('region', { name: 'Read aloud text' }).count(), 0)
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    const readable = await page.evaluate(() => window.testSpeech.current?.text)
    assert.deepEqual(errors, [])
    assert.ok(readable, await controls.innerText())
    assert.match(readable, /Hello world\./)
    assert.match(readable, /Read aloud\./)
    assert.match(readable, /Name\s+Value/)
    assert.doesNotMatch(readable, /skipThisCode/)
    assert.deepEqual(await page.evaluate(() => ({
      voice: window.testSpeech.current.voice.voiceURI,
      lang: window.testSpeech.current.lang,
      rate: window.testSpeech.current.rate,
    })), { voice: 'local-b', lang: 'ta-IN', rate: 1.25 })
    assert.equal(await page.evaluate(() => {
      const ranges = [...CSS.highlights.get('appz-note-speech')]
      const editor = document.querySelector('[role="textbox"][aria-label="Content"]')
      return ranges.length > 1 && ranges.every(range => editor.contains(range.startContainer) && editor.contains(range.endContainer)) &&
        !ranges.some(range => range.toString().includes('skipThisCode'))
    }), true)
    await page.evaluate(() => window.testSpeech.boundary(6, 5))
    await page.waitForFunction(() => [...CSS.highlights.get('appz-note-speech')].map(range => range.toString()).join('') === 'world')
    assert.equal(await editor.locator('mark').count(), 0)
    const highlightColors = await editor.evaluate(element => {
      const root = document.documentElement
      const previous = root.getAttribute('data-mantine-color-scheme')
      const colors = ['light', 'dark'].map(scheme => {
        root.setAttribute('data-mantine-color-scheme', scheme)
        const style = getComputedStyle(element, '::highlight(appz-note-speech)')
        return { background: style.backgroundColor, color: style.color }
      })
      if (previous) root.setAttribute('data-mantine-color-scheme', previous)
      else root.removeAttribute('data-mantine-color-scheme')
      return colors
    })
    for (const style of highlightColors) {
      assert.notEqual(style.background, 'rgba(0, 0, 0, 0)')
      assert.notEqual(style.background, style.color)
    }
    await controls.getByRole('button', { name: 'Pause read aloud' }).click()
    await controls.getByText('Paused', { exact: true }).waitFor()
    await controls.getByRole('button', { name: 'Resume read aloud' }).click()
    assert.equal(await page.evaluate(() => window.testSpeech.resumes), 1)
    await controls.getByRole('button', { name: 'Pause read aloud' }).click()
    await controls.getByRole('button', { name: 'Stop read aloud' }).click()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    assert.equal(await page.evaluate(() => speechSynthesis.paused), false)
    await controls.getByRole('button', { name: 'Pause read aloud' }).waitFor()
    assert.equal(await editor.innerHTML(), original)
    await createDialog.getByLabel('Title').click()
    assert.ok(await page.evaluate(() => window.testSpeech.current))
    await controls.getByLabel('Voice', { exact: true }).focus()
    await page.keyboard.press('Escape')
    await controls.waitFor({ state: 'hidden' })
    assert.ok(await page.evaluate(() => window.testSpeech.current))
    assert.equal(await page.evaluate(() => CSS.highlights.has('appz-note-speech')), true)
    await createDialog.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Stop read aloud' }).click()
    assert.equal(await page.evaluate(() => CSS.highlights.has('appz-note-speech')), false)
    await controls.getByRole('button', { name: 'Close read aloud' }).click()
    await createDialog.getByRole('button', { name: 'Create', exact: true }).click()
    await createDialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Open Speech draft' }).click()
    const fullEditor = page.getByRole('textbox', { name: 'Note', exact: true })
    await fullEditor.waitFor()
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    await page.evaluate(() => window.testSpeech.error())
    await controls.getByRole('alert').getByText(/audio-busy/).waitFor()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    await page.evaluate(() => { while (window.testSpeech.current) window.testSpeech.end() })
    await controls.getByText('Ready', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => CSS.highlights.has('appz-note-speech')), false)
    await controls.getByLabel('Voice', { exact: true }).focus()
    await page.keyboard.press('Escape')
    await controls.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    await fullEditor.fill('Editing stops read aloud')
    await controls.getByText('Ready', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.testSpeech.current), null)
    assert.equal(await page.evaluate(() => CSS.highlights.has('appz-note-speech')), false)
    await controls.getByRole('button', { name: 'Close read aloud' }).click()
    await controls.waitFor({ state: 'hidden' })
    await fullEditor.press('Control+Alt+0')
    await fullEditor.fill('# Markdown speech')
    await page.getByRole('button', { name: 'Markdown preview', exact: true }).click()
    await page.getByRole('region', { name: 'Note Markdown preview', exact: true }).getByRole('heading', { name: 'Markdown speech' }).waitFor()
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    assert.equal((await page.evaluate(() => window.testSpeech.current.text)).trim(), 'Markdown speech')
    assert.equal(await page.evaluate(() => {
      const preview = document.querySelector('[aria-label="Note Markdown preview"]')
      return [...CSS.highlights.get('appz-note-speech')].every(range => preview.contains(range.startContainer))
    }), true)
    await controls.getByRole('button', { name: 'Close read aloud' }).click()
    assert.ok(await page.evaluate(() => window.testSpeech.current))
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Stop read aloud' }).click()
    await controls.getByRole('button', { name: 'Close read aloud' }).click()
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await fullEditor.innerText(), '# Markdown speech')
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Edit as Markdown', exact: true }).click()
    const markdown = page.locator('textarea[aria-label="Note"]')
    await markdown.waitFor()
    await markdown.fill('# Draft heading\n\n**Bold** words and [a link](https://example.test).\n\n```mermaid\ngraph TD\nA-->B\n```')
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Read aloud', exact: true }).getAttribute('aria-expanded'), 'true')
    await page.locator('[aria-label="Note reading preview"]').waitFor()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    assert.equal((await page.evaluate(() => window.testSpeech.current.text)).replace(/\s+/g, ' '), 'Draft heading Bold words and a link.')
    assert.equal(await page.evaluate(() => {
      const preview = document.querySelector('[aria-label="Note reading preview"]')
      return [...CSS.highlights.get('appz-note-speech')].every(range => preview.contains(range.startContainer))
    }), true)
    await controls.getByRole('button', { name: 'Close read aloud' }).click()
    assert.ok(await page.evaluate(() => window.testSpeech.current))
    await page.locator('[aria-label="Note reading preview"]').waitFor()
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Pause read aloud' }).waitFor()
    await controls.getByLabel('Reading speed').selectOption('0.75')
    assert.equal(await page.evaluate(() => window.testSpeech.current), null)
    await controls.getByLabel('Voice', { exact: true }).focus()
    await page.keyboard.press('Escape')
    await controls.waitFor({ state: 'hidden' })
    const longNote = Array.from({ length: 60 }, (_, index) => `Sentence ${index} has words for continuous reading and highlighting.`).join(' ')
    await markdown.fill(longNote)
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    const firstChunk = await page.evaluate(() => window.testSpeech.current.text)
    await controls.getByRole('button', { name: 'Pause read aloud' }).click()
    await page.evaluate(() => window.testSpeech.end())
    assert.equal(await page.evaluate(() => speechSynthesis.paused), true)
    await controls.getByRole('button', { name: 'Resume read aloud' }).click()
    const remainingChunks = await page.evaluate(() => {
      const result = []
      while (window.testSpeech.current && result.length < 100) {
        result.push(window.testSpeech.current.text)
        window.testSpeech.end()
      }
      return result
    })
    const spoken = [firstChunk, ...remainingChunks]
    assert.ok(spoken.length > 10)
    assert.equal(spoken.join(' '), longNote)
    await controls.getByText('Ready', { exact: true }).waitFor()
    await page.setViewportSize({ width: 375, height: 812 })
    await page.waitForFunction(() => {
      const box = document.querySelector('[aria-label="Read aloud controls"]').getBoundingClientRect()
      return box.left >= 0 && box.right <= innerWidth
    })
    const box = await controls.boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= 376, JSON.stringify(box))
    assert.equal(await page.evaluate(() => {
      const controls = document.querySelector('[aria-label="Read aloud controls"]').getBoundingClientRect()
      const preview = document.querySelector('[aria-label="Note reading preview"]').getBoundingClientRect()
      return preview.top >= controls.bottom
    }), true, 'Read-aloud controls must not cover the note')
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    await page.getByPlaceholder('Note title').click()
    assert.ok(await page.evaluate(() => window.testSpeech.current))
    await controls.getByRole('button', { name: 'Close read aloud' }).click()
    assert.ok(await page.evaluate(() => window.testSpeech.current))
    await page.evaluate(() => window.testSpeech.end())
    assert.ok(await page.evaluate(() => window.testSpeech.current))
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Stop read aloud' }).click()
    await controls.getByRole('button', { name: 'Close read aloud' }).click()
    assert.equal(await page.evaluate(() => window.testSpeech.current), null)
    assert.equal(await markdown.inputValue(), longNote)
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await controls.getByRole('button', { name: 'Play read aloud' }).click()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.waitForURL('**/notes/folder/*')
    assert.equal(await page.evaluate(() => window.testSpeech.current), null)
    assert.equal(await page.evaluate(() => CSS.highlights.has('appz-note-speech')), false)
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
    await browser.close()
  }
})

for (const missing of ['speech', 'highlight']) test(`Notes read aloud explains unavailable ${missing} support`, {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 30_000,
}, async () => {
  const browser = await chromium.launch(browserOptions)
  const context = await browser.newContext()
  await context.addInitScript(missing => {
    if (missing === 'speech') Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: undefined })
    else Object.defineProperty(CSS, 'highlights', { configurable: true, value: undefined })
  }, missing)
  const page = await context.newPage()
  try {
    await page.goto(`${base}/notes/create`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('textbox', { name: 'Note', exact: true }).fill('Browser support')
    await page.getByRole('button', { name: 'Read aloud', exact: true }).click()
    await page.getByRole('region', { name: 'Read aloud controls' }).getByText(missing === 'speech'
      ? 'Read aloud is not supported by this browser.'
      : 'This browser does not support in-note highlighting. Update your browser to use read aloud.').waitFor()
  } finally {
    await context.close()
    await browser.close()
  }
})
