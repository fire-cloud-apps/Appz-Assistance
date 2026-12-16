import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Notes render, edit, copy and restore Mermaid diagrams in both themes', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 120_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      write: async items => { window.copiedText = await (await items[0].getType('text/plain')).text() },
      writeText: async text => { window.copiedText = text },
    } })
  })
  const page = await context.newPage()
  const errors = []
  const imageRequests = []
  page.on('pageerror', error => errors.push(error.stack ?? error.message))
  page.on('request', request => {
    if (request.url().includes('mermaid-image.invalid')) imageRequests.push(request.url())
  })
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  const source = 'graph TD\n  messageClient --> |sendMessage|messageBackend\n  messageBackend --> userService\n  userService --> userDB[(userDB)]\n  messageBackend --> messageDB\n  messageQueue>messageQueue]\n  messageDB[(messageDB)] -->|change data capture|messageQueue\n  messageQueue --> messageNotifier\n  messageNotifier --> pushNotifications{{pushNotifications}}'
  try {
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New Folder', exact: true }).click()
    await page.getByLabel(/^Folder Name/).fill('Mermaid test folder')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByText('Mermaid test folder', { exact: true }).first().click()
    await page.getByRole('button', { name: 'New Note', exact: true }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Title').fill('Mermaid test note')
    const editor = dialog.getByRole('textbox', { name: 'Content', exact: true })
    await editor.click()
    await editor.evaluate((element, source) => {
      const data = new DataTransfer()
      data.setData('text/plain', '```mermaid\n' + source + '\n```')
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    }, source)
    const frame = dialog.locator('iframe[title="Mermaid diagram"]')
    await frame.waitFor({ timeout: 30000 })
    assert.equal(await frame.getAttribute('sandbox'), '')
    assert.match(await frame.getAttribute('srcdoc'), /messageClient/)
    assert.match(await frame.getAttribute('srcdoc'), /Content-Security-Policy/)
    assert.match(await frame.contentFrame().locator('svg').textContent(), /messageClient/)
    assert.ok((await frame.boundingBox()).height >= 160)
    assert.match(await editor.locator('pre').innerText(), /messageBackend/)
    await dialog.getByRole('button', { name: 'Copy note content' }).click()
    await page.waitForFunction(() => window.copiedText?.includes('messageClient'))
    await dialog.getByRole('button', { name: 'Create', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Open Mermaid test note' }).click()
    const fullEditor = page.getByRole('textbox', { name: 'Note', exact: true })
    await fullEditor.locator('iframe[title="Mermaid diagram"]').waitFor({ timeout: 30000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await fullEditor.locator('iframe[title="Mermaid diagram"]').waitFor({ timeout: 30000 })
    assert.match(await fullEditor.locator('pre').innerText(), /messageBackend/)
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    await fullEditor.locator('iframe[title="Mermaid diagram"]').waitFor()
    const lightDiagram = await fullEditor.locator('iframe').getAttribute('srcdoc')
    const lightFill = await fullEditor.locator('iframe').contentFrame().locator('.node rect').first().evaluate(element => getComputedStyle(element).fill)
    await page.evaluate(() => {
      localStorage.setItem('mantine-color-scheme-value', 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: 'mantine-color-scheme-value', newValue: 'dark', storageArea: localStorage }))
    })
    await page.waitForFunction(() => document.documentElement.dataset.mantineColorScheme === 'dark')
    await fullEditor.locator('iframe[title="Mermaid diagram"]').waitFor({ timeout: 30000 })
    await page.waitForFunction(light => {
      const frame = document.querySelector('iframe[title="Mermaid diagram"]')
      return frame && frame.getAttribute('srcdoc') !== light
    }, lightDiagram)
    assert.match(await fullEditor.locator('iframe').getAttribute('srcdoc'), /messageClient/)
    const darkFill = await fullEditor.locator('iframe').contentFrame().locator('.node rect').first().evaluate(element => getComputedStyle(element).fill)
    assert.notEqual(darkFill, lightFill)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    const code = fullEditor.locator('pre code')
    const replaceSource = async value => {
      await code.click()
      await code.evaluate(element => {
        const range = document.createRange()
        range.selectNodeContents(element)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
      })
      const lines = value.split('\n')
      for (let i = 0; i < lines.length; i++) {
        if (i) await page.keyboard.press('Enter')
        await page.keyboard.insertText(lines[i])
      }
    }
    await replaceSource('not a valid diagram')
    assert.match(await code.innerText(), /not a valid diagram/)
    await page.getByText('Could not render this Mermaid diagram. Check its syntax and try again.').waitFor({ timeout: 30000 })
    assert.match(await code.innerText(), /not a valid diagram/)
    await replaceSource('graph TD\n  corrected --> works')
    assert.match(await code.innerText(), /corrected/)
    await page.waitForFunction(() => document.querySelector('iframe[title="Mermaid diagram"]')?.getAttribute('srcdoc')?.includes('corrected'), null, { timeout: 30000 })
    const updated = await fullEditor.locator('iframe').getAttribute('srcdoc')
    assert.ok(updated.includes('corrected'))
    await replaceSource('```mermaid\ngraph TD\n  saved --> fenced\n```')
    await page.waitForFunction(() => document.querySelector('iframe[title="Mermaid diagram"]')?.getAttribute('srcdoc')?.includes('saved'), null, { timeout: 30000 })
    assert.match(await code.innerText(), /```mermaid/)
    await replaceSource('flowchart LR\n  A@{ img: "https://mermaid-image.invalid/test.png", label: "A" }')
    await page.getByText('Mermaid image nodes, custom styles, and configuration directives are not supported in previews.').waitFor()
    await page.waitForTimeout(1000)
    assert.deepEqual(imageRequests, [])

    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByText('Mermaid test folder', { exact: true }).first().click()
    await page.getByRole('button', { name: 'New Note', exact: true }).first().click()
    await dialog.getByRole('button', { name: 'Insert Mermaid diagram' }).click()
    await dialog.getByText('Enter Mermaid syntax to preview the diagram.').waitFor()
    await dialog.locator('pre code').click()
    await dialog.getByRole('textbox', { name: 'Content', exact: true }).evaluate((element, source) => {
      const data = new DataTransfer()
      data.setData('text/plain', '```mermaid\n' + source + '\n```')
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    }, source)
    assert.equal(await dialog.locator('pre code').innerText(), source)
    await dialog.locator('iframe[title="Mermaid diagram"]').waitFor({ timeout: 30000 })
    assert.match(await dialog.locator('iframe').getAttribute('srcdoc'), /messageClient/)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'New Note', exact: true }).first().click()
    await dialog.getByRole('textbox', { name: 'Content', exact: true }).click()
    await dialog.getByRole('textbox', { name: 'Content', exact: true }).evaluate(element => {
      const data = new DataTransfer()
      data.setData('text/plain', 'graph LR\n  bare --> syntax')
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await dialog.locator('iframe[title="Mermaid diagram"]').waitFor({ timeout: 30000 })
    assert.match(await dialog.locator('iframe').getAttribute('srcdoc'), /bare/)
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
    await browser.close()
  }
})
