/**
 * Mobile UI + touch smoke test (Playwright iPhone SE viewport).
 * Requires Vite on :5173 and PartyKit on :1999.
 */
import { chromium, devices } from 'playwright'
import PartySocket from 'partysocket'
import fs from 'fs'
import path from 'path'

const OUT = path.resolve('scripts/mobile-shots')
fs.mkdirSync(OUT, { recursive: true })

const BASE = 'http://127.0.0.1:5173'
const PARTY = '127.0.0.1:1999'

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function joinGuest(room, name = 'Bob') {
  const socket = new PartySocket({ host: PARTY, room })
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('guest join timeout')), 10000)
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'JOIN', name }))
    })
    socket.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data)
      if (
        msg.type === 'STATE_UPDATE' &&
        msg.state.players.some((p) => p.name === name)
      ) {
        clearTimeout(t)
        resolve()
      }
    })
    socket.addEventListener('error', () => {
      clearTimeout(t)
      reject(new Error('guest socket error'))
    })
  })
  return socket
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  const iPhone = devices['iPhone SE']
  const context = await browser.newContext({
    ...iPhone,
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  const issues = []

  // --- Home ---
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(OUT, '01-home.png'), fullPage: true })

  const homeBox = await page.locator('body').boundingBox()
  const vw = page.viewportSize()?.width ?? 0
  if (homeBox && homeBox.width > vw + 2) {
    issues.push(`Home horizontal overflow: body ${homeBox.width}px > viewport ${vw}px`)
  }

  // Check touch targets ≥ 44px for primary CTA
  const createBtn = page.getByRole('button', { name: 'Create Lobby' })
  const createBox = await createBtn.boundingBox()
  if (!createBox || createBox.height < 44) {
    issues.push(`Create Lobby height ${createBox?.height} < 44`)
  }

  // Name input font-size ≥ 16 (no iOS zoom)
  const nameInput = page.getByPlaceholder('Your name')
  const fontSize = await nameInput.evaluate(
    (el) => getComputedStyle(el).fontSize,
  )
  if (parseFloat(fontSize) < 16) {
    issues.push(`Name input font-size ${fontSize} may trigger iOS zoom`)
  }

  await nameInput.fill('MobileAlice')
  await createBtn.click()
  await page.waitForURL(/\?room=[A-Z]{4}/, { timeout: 10000 })
  const room = new URL(page.url()).searchParams.get('room')
  console.log('room', room)

  await page.waitForSelector('text=Room code', { timeout: 10000 })
  await page.screenshot({
    path: path.join(OUT, '02-lobby.png'),
    fullPage: true,
  })

  // Guest joins
  const guest = await joinGuest(room)
  await page.waitForSelector('text=Bob', { timeout: 10000 })
  await page.screenshot({
    path: path.join(OUT, '03-lobby-2p.png'),
    fullPage: true,
  })

  const startBtn = page.getByRole('button', { name: 'Start Match' })
  await startBtn.click()

  // Countdown then board
  await page.waitForSelector('text=Ready', { timeout: 10000 }).catch(() => {})
  await page.screenshot({
    path: path.join(OUT, '04-countdown.png'),
    fullPage: true,
  })

  await page.waitForSelector('.board-surface', { timeout: 60000 })
  await sleep(500)
  await page.screenshot({
    path: path.join(OUT, '05-match.png'),
    fullPage: true,
  })

  // Verify board touch-action
  const touchAction = await page
    .locator('.board-surface')
    .evaluate((el) => getComputedStyle(el).touchAction)
  if (touchAction !== 'none') {
    issues.push(`board touch-action is "${touchAction}", expected none`)
  }

  // Simulate finger swipe across first row tiles
  const tiles = page.locator('.board-surface .aspect-square')
  const count = await tiles.count()
  if (count !== 16) issues.push(`expected 16 tiles, got ${count}`)

  const t0 = await tiles.nth(0).boundingBox()
  const t1 = await tiles.nth(1).boundingBox()
  const t2 = await tiles.nth(2).boundingBox()
  if (!t0 || !t1 || !t2) throw new Error('missing tile boxes')

  const p0 = { x: t0.x + t0.width / 2, y: t0.y + t0.height / 2 }
  const p1 = { x: t1.x + t1.width / 2, y: t1.y + t1.height / 2 }
  const p2 = { x: t2.x + t2.width / 2, y: t2.y + t2.height / 2 }

  await page.touchscreen.tap(p0.x, p0.y) // warm
  // Drag path with touch
  await page.evaluate(
    async ({ a, b, c }) => {
      const surface = document.querySelector('.board-surface')
      if (!surface) throw new Error('no board')
      const fire = (type, x, y, pointerId = 1) => {
        surface.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId,
            pointerType: 'touch',
            isPrimary: true,
            clientX: x,
            clientY: y,
            buttons: type === 'pointerup' ? 0 : 1,
          }),
        )
      }
      fire('pointerdown', a.x, a.y)
      await new Promise((r) => setTimeout(r, 30))
      fire('pointermove', b.x, b.y)
      await new Promise((r) => setTimeout(r, 30))
      fire('pointermove', c.x, c.y)
      await new Promise((r) => setTimeout(r, 30))
      fire('pointerup', c.x, c.y)
    },
    { a: p0, b: p1, c: p2 },
  )

  await sleep(800)
  await page.screenshot({
    path: path.join(OUT, '06-after-swipe.png'),
    fullPage: true,
  })

  // Check no horizontal scroll at match
  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  )
  const clientWidth = await page.evaluate(
    () => document.documentElement.clientWidth,
  )
  if (scrollWidth > clientWidth + 1) {
    issues.push(`Match horizontal overflow: scrollWidth ${scrollWidth} > ${clientWidth}`)
  }

  // Compact scores toggle on mobile
  const scoresToggle = page.getByRole('button', { name: /Scores|Hide scores/ })
  if (await scoresToggle.count()) {
    await scoresToggle.click()
    await sleep(200)
    await page.screenshot({
      path: path.join(OUT, '07-scores-open.png'),
      fullPage: true,
    })
  } else {
    issues.push('Mobile Scores toggle missing')
  }

  // Mute button min size
  const mute = page.getByRole('button', { name: /Mute|Unmute|Sound|Muted/ })
  const muteBox = await mute.boundingBox()
  if (!muteBox || muteBox.height < 40 || muteBox.width < 40) {
    issues.push(`Mute control too small: ${JSON.stringify(muteBox)}`)
  }

  try {
    guest.close()
  } catch {
    /* ignore */
  }
  await browser.close()

  const report = { room, viewport: iPhone.viewport, issues, shots: OUT }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  process.exit(issues.length ? 1 : 0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
