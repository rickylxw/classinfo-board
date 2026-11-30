/* Electron 桌面端主进程（独立应用）：本地打包界面 + 主进程 API 代理 + 悬浮时钟 + 托盘 + 自有更新通道
 *
 * 界面：dist/ 打进安装包，经自定义协议 app://classinfo 本地加载（与在线网页同一套 Vue 代码）。
 *   - app://classinfo/api/*  → net.fetch 代理转发到板子服务器（含 SSE 流式，Authorization 透传）
 *   - app://classinfo/clh/*  → 本地静态 + 课件助手专用安全头（unsafe-eval/jsdelivr/同源 iframe）
 *   - 其余路径               → 本地静态（MIME + SPA 回退；/clh 缺文件 404 不回退）
 * 配置（gitignored，不入库）：.desktop-server-url（板子地址）、.desktop-qqreader-path（QQ Reader 目录）。
 * 查找顺序：exe 同目录（portable）→ 仓库根（开发）→ 应用数据目录（首次运行引导写入）。
 *
 * 本地服务「探活复用、缺失拉起、退出不杀」：QQ Reader server.mjs（127.0.0.1:3210 只读消息）。
 * 悬浮时钟 = 透明置顶无边框小窗；托盘常驻；应用内检查更新（走板子 /desktop-update/latest.json）。
 */
import { app, BrowserWindow, ipcMain, shell, dialog, Tray, Menu, globalShortcut, powerMonitor, session, nativeImage, screen, net, protocol, clipboard } from 'electron'
import { readFileSync, statSync, writeFile, rename, appendFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(DIR, '..')
const DEV = !!process.env.ELECTRON_DEV
const QQ_BASE = 'http://127.0.0.1:3210'
const PARTITION = 'persist:classinfo'
const APP_ORIGIN = 'app://classinfo'
const APP_PROTOCOL = 'app'
const APP_HOST = 'classinfo'
const VERSION = app.getVersion()

// 自定义协议的特权必须在 app ready 之前注册
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_PROTOCOL,
    privileges: {
      standard: true,        // 标准 scheme：支持相对路径/同源语义/localStorage
      secure: true,          // 视为安全上下文：clipboard 等可用（SW 另行在页面侧跳过）
      supportFetchAPI: true, // 页面 fetch() 可达本协议
      corsEnabled: true,
      stream: true,          // 支持流式响应体（SSE 透传必需）
      codeCache: true
    }
  }
])

// ---------- 配置 ----------
function configDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) return process.env.PORTABLE_EXECUTABLE_DIR
  if (app.isPackaged) return path.dirname(app.getPath('exe'))
  return ROOT
}
function readConfig(name) {
  for (const dir of [configDir(), ROOT, app.getPath('userData')]) {
    try {
      const v = readFileSync(path.join(dir, name), 'utf8').trim()
      if (v) return v
    } catch { /* 试下一个位置 */ }
  }
  return ''
}

const serverUrl = readConfig('.desktop-server-url')
const configValid = /^https?:\/\/[^\s/]+(:\d+)?$/.test(serverUrl)

// 主进程兜底：未捕获异常记日志并继续，不弹 Error 对话框、不退出
function logMainError(kind, e) {
  try {
    appendFileSync(path.join(app.getPath('userData'), 'main-errors.log'),
      `${new Date().toISOString()} [${kind}] ${e?.stack || e}\n`)
  } catch { /* 日志失败忽略 */ }
}
process.on('uncaughtException', e => logMainError('uncaught', e))
process.on('unhandledRejection', e => logMainError('rejection', e))

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else if (!configValid) {
  app.whenReady().then(showConfigWindow)
} else {
  main()
}

// ---------- 首次运行引导 ----------
function showConfigWindow() {
  const win = new BrowserWindow({
    width: 440,
    height: 240,
    resizable: false,
    title: '课程信息板 · 初始配置',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(DIR, 'config-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.setMenuBarVisibility(false)
  win.loadFile(path.join(DIR, 'config', 'index.html'))
}

ipcMain.handle('config:save', (_e, payload) => {
  const p = payload && typeof payload === 'object' ? payload : { serverUrl: payload }
  const u = String(p.serverUrl || '').trim()
  if (!/^https?:\/\/[^\s/]+(:\d+)?$/.test(u)) {
    return { ok: false, error: '格式不对：应为 http:// 或 https:// 开头的完整地址（可带端口，不带路径）' }
  }
  try {
    const ud = app.getPath('userData')
    const qq = String(p.qqPath || '').trim()
    if (qq) writeFile(path.join(ud, '.desktop-qqreader-path'), qq + '\n', () => {})
    writeFile(path.join(ud, '.desktop-server-url'), u + '\n', () => {
      app.relaunch()
      app.exit(0)
    })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e?.message || '写入失败' }
  }
})

// ---------- 通用工具 ----------
function logMainError2(e) { logMainError('runtime', e) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

function main() {
  // ---------- 本地服务（QQ Reader）：探活复用、缺失拉起、退出不杀 ----------
  const qqPath = readConfig('.desktop-qqreader-path')
  const qq = { available: false, reason: qqPath ? 'starting' : 'unconfigured' }
  let qqReadyResolve
  const qqReadyPromise = new Promise(r => { qqReadyResolve = r })

  async function probe(url, timeoutMs = 800) {
    try {
      // net.fetch 走 Chromium 网络栈，避开 Node undici 的断言崩溃
      const res = await net.fetch(url, { signal: AbortSignal.timeout(timeoutMs), bypassCustomProtocolHandlers: true })
      await res.arrayBuffer()
      return res.ok
    } catch { return false }
  }

  function ensureLocalService(name, svc, base, probePath, cwd, readyResolve) {
    return (async () => {
      if (!cwd) { svc.reason = 'unconfigured'; readyResolve(); return }
      if (await probe(base + probePath)) { svc.available = true; svc.reason = ''; readyResolve(); return }
      try {
        const child = spawn('node', ['server.mjs'], { cwd, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
        const errLog = path.join(app.getPath('userData'), `${name}-stderr.log`)
        try { writeFile(errLog, '') } catch { /* 忽略 */ }
        child.stderr?.on('data', d => { try { appendFileSync(errLog, d) } catch { /* 忽略 */ } })
        child.on('error', () => { if (!svc.available) { svc.reason = 'spawn-failed'; readyResolve() } })
        child.on('exit', () => { if (!svc.available) { svc.reason = 'spawn-failed'; readyResolve() } })
      } catch {
        svc.reason = 'spawn-failed'; readyResolve(); return
      }
      for (let i = 0; i < 10 && !svc.available; i++) {
        await sleep(1000)
        if (await probe(base + probePath)) { svc.available = true; svc.reason = '' }
      }
      if (!svc.available) svc.reason = 'unreachable'
      readyResolve()
    })()
  }

  ensureLocalService('qq-reader', qq, QQ_BASE, '/api/stats', qqPath, qqReadyResolve)

  // ---------- app:// 协议：本地界面 + /api 代理 ----------
  const DIST = DEV
    ? path.join(ROOT, 'dist')
    : path.join(DIR, '..', 'dist')   // 打包版在 app.asar 内，fs 读取对 asar 透明
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.wasm': 'application/wasm',
    '.map': 'application/json'
  }
  const BASE_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'"
  }
  // /clh/*（课件助手）专用：免构建 Vue 需 unsafe-eval；OCR 懒加载放行 jsdelivr；AI 接口放行 connect-src
  const CLH_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; connect-src 'self' https: http:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'"
  }
  const htmlResp = (html) => new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...BASE_HEADERS } })

  function registerAppProtocol(ses) {
    ses.protocol.handle(APP_PROTOCOL, async (request) => {
      try {
        const u = new URL(request.url)
        if (u.host !== APP_HOST) return new Response('bad host', { status: 400 })
        const p = decodeURIComponent(u.pathname)

        // /api/* → 代理转发到板子服务器（SSE 长连接不设超时，随客户端取消而中断）
        if (p === '/api' || p.startsWith('/api/')) {
          // 请求头清洗：host/origin/referer 换源后语义失效，content-length 由 body 重新计算
          const fwd = {}
          for (const [k, v] of request.headers) {
            if (['host', 'origin', 'referer', 'content-length'].includes(k.toLowerCase())) continue
            fwd[k] = v
          }
          const upstream = await net.fetch(serverUrl + '/api' + p.slice(4) + u.search, {
            method: request.method,
            headers: fwd,
            body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
            bypassCustomProtocolHandlers: true
          })
          // 响应头清洗：body 已是解码后的流，content-encoding/length 必须删除，
          // 否则渲染进程会对已解压内容二次解压导致加载失败
          const h = new Headers(upstream.headers)
          h.delete('content-encoding')
          h.delete('content-length')
          return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: h })
        }

        // 本地静态（dist 打包快照）
        const clhPath = p === '/clh' || p.startsWith('/clh/')
        let filePath = path.normalize(path.join(DIST, p))
        if (!filePath.startsWith(DIST)) return new Response('Forbidden', { status: 403, headers: CLH_HEADERS })
        if (!fsExists(filePath)) {
          if (clhPath) return new Response('404 Not Found', { status: 404, headers: CLH_HEADERS })
          filePath = path.join(DIST, 'index.html')   // SPA 回退
        } else {
          try { if (fsIsDir(filePath)) filePath = path.join(filePath, 'index.html') } catch { /* 忽略 */ }
        }
        const buf = await fsRead(filePath)
        const headers = {
          'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          ...(clhPath ? CLH_HEADERS : BASE_HEADERS)
        }
        return new Response(buf, { status: 200, headers })
      } catch (e) {
        logMainError2(e)
        return new Response(JSON.stringify({ error: '本地资源加载失败' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
      }
    })
  }
  function fsExists(p) { try { statSync(p); return true } catch { return false } }
  function fsIsDir(p) { return statSync(p).isDirectory() }
  function fsRead(p) { return readFile(p) }

  // ---------- IPC：QQ Reader 只读桥 ----------
  const QQ_API_RE = /^\/api\/(chats|messages|search|stats)(\?.*)?$/
  ipcMain.handle('qq:status', async () => {
    await qqReadyPromise
    return { available: qq.available, reason: qq.reason, endpoint: QQ_BASE }
  })
  ipcMain.handle('qq:fetch', async (_e, p) => {
    await qqReadyPromise
    if (typeof p !== 'string' || !QQ_API_RE.test(p)) return { ok: false, error: '不支持的端点' }
    if (!qq.available) return { ok: false, error: '消息服务不可用' }
    try {
      const res = await net.fetch(QQ_BASE + p, { signal: AbortSignal.timeout(15000), bypassCustomProtocolHandlers: true })
      const data = await res.json()
      if (data && data.error) return { ok: false, error: data.error }
      return { ok: true, data }
    } catch (e) {
      return { ok: false, error: e?.message || '请求失败' }
    }
  })

  // ---------- IPC：通用 ----------
  ipcMain.handle('util:copy-text', (_e, text) => { clipboard.writeText(String(text ?? '')); return true })

  ipcMain.handle('tool:open', async (_e, name) => {
    if (name === 'clock') { toggleClock(); return { ok: true } }
    return { ok: false, error: '未知工具' }
  })

  ipcMain.handle('schedule:info', (_e, info) => {
    if (clockWin && !clockWin.isDestroyed()) clockWin.webContents.send('schedule:info', info)
  })

  // ---------- IPC：悬浮时钟 ----------
  const clockDataFile = () => path.join(app.getPath('userData'), 'clock-data.json')
  const CLOCK_DEFAULT = { daily: {}, settings: { goals: { 工作: 120, 学习: 240, 游戏: 60 }, pomodoro: false, idlePause: true }, todos: {} }
  const atomicWrite = (file, text) => {
    const tmp = file + '.tmp'
    writeFile(tmp, text, e => {
      if (e) return
      rename(tmp, file, () => {})
    })
  }
  ipcMain.handle('clock:load', async () => {
    try {
      const text = await readFile(clockDataFile(), 'utf8')
      return JSON.parse(text)
    } catch { return CLOCK_DEFAULT }
  })
  ipcMain.handle('clock:save', (_e, data) => {
    if (!data || typeof data !== 'object') return false
    atomicWrite(clockDataFile(), JSON.stringify(data))
    return true
  })
  ipcMain.handle('clock:idle', () => powerMonitor.getSystemIdleTime())
  ipcMain.handle('clock:click-through', (_e, on) => {
    if (!clockWin || clockWin.isDestroyed()) return false
    clockClickThrough = !!on
    clockWin.setIgnoreMouseEvents(clockClickThrough, { forward: true })
    refreshTrayMenu()
    return clockClickThrough
  })
  ipcMain.handle('clock:set-size', (_e, w, h) => {
    if (!clockWin || clockWin.isDestroyed()) return false
    const bw = Math.round(Math.min(Math.max(+w || 0, 60), 600))
    const bh = Math.round(Math.min(Math.max(+h || 0, 24), 400))
    const [x, y] = clockWin.getPosition()
    clockWin.setSize(bw, bh)
    clockWin.setPosition(x, y)
    return true
  })
  ipcMain.handle('clock:hide', () => { if (clockWin && !clockWin.isDestroyed()) clockWin.hide() })

  // ---------- 应用内更新 ----------
  const UPDATE_MANIFEST = () => serverUrl.replace(/\/+$/, '') + '/desktop-update/latest.json'
  function isNewerVersion(remote, local) {
    const a = String(remote || '').replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0)
    const b = String(local || '').replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0)
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0)
    }
    return false
  }
  let updateWin = null
  function showUpdateProgress() {
    if (updateWin && !updateWin.isDestroyed()) { updateWin.show(); return }
    updateWin = new BrowserWindow({
      width: 380, height: 120, resizable: false, minimizable: false, maximizable: false,
      title: '下载更新', autoHideMenuBar: true, show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false }
    })
    updateWin.setMenuBarVisibility(false)
    updateWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
      `<!DOCTYPE html><meta charset="utf-8"><body style="font:13px/1.6 'Segoe UI','Microsoft YaHei';color:#1c2434;background:#eef0f5;padding:26px 24px">
       <div id="t">正在下载更新…</div>
       <div style="height:6px;background:#d3d8e2;border-radius:3px;margin-top:10px;overflow:hidden"><div id="bar" style="height:100%;width:0;background:#5457e5;transition:width .3s"></div></div>
       <div id="p" style="font-size:11px;color:#6c7688;margin-top:6px"></div>`)
    )
    updateWin.once('ready-to-show', () => updateWin.show())
  }
  function updateProgressUI(pct, text) {
    if (!updateWin || updateWin.isDestroyed()) return
    try {
      updateWin.webContents.executeJavaScript(
        `document.getElementById('bar').style.width='${Math.round(pct)}%';` +
        `document.getElementById('p').textContent=${JSON.stringify(text)}`, true)
    } catch { /* 忽略 */ }
  }
  function closeUpdateProgress() {
    try { if (updateWin && !updateWin.isDestroyed()) updateWin.close() } catch { /* 忽略 */ }
    updateWin = null
  }

  async function checkForUpdate(interactive) {
    try {
      const res = await net.fetch(UPDATE_MANIFEST(), { bypassCustomProtocolHandlers: true, signal: AbortSignal.timeout(10000) })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const m = await res.json()
      if (!isNewerVersion(m.version, VERSION)) {
        if (interactive) dialog.showMessageBox({ type: 'info', title: '检查更新', message: `已是最新版本（${VERSION}）` })
        return { ok: true, update: false }
      }
      const go = dialog.showMessageBoxSync({
        type: 'info',
        title: '发现新版本',
        message: `发现新版本 ${m.version}（当前 ${VERSION}）`,
        detail: (m.notes || '') + '\n\n下载完成后将自动安装并重启应用。',
        buttons: ['下载并安装', '暂不更新'],
        defaultId: 0,
        cancelId: 1
      }) === 0
      if (!go) return { ok: true, update: false }
      showUpdateProgress()
      const res2 = await net.fetch(new URL(m.url, serverUrl + '/').href, { bypassCustomProtocolHandlers: true })
      if (!res2.ok) throw new Error('下载失败：HTTP ' + res2.status)
      const total = Number(res2.headers.get('content-length')) || 0
      const dest = path.join(app.getPath('temp'), `classinfo-board-setup-${m.version}.exe`)
      const reader = res2.body.getReader()
      const chunks = []
      let got = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value); got += value.length
        updateProgressUI(total ? got / total * 100 : 50, `已下载 ${(got / 1048576).toFixed(1)} MB`)
      }
      const buf = Buffer.concat(chunks.map(c => Buffer.from(c)))
      writeFileSync(dest, buf)
      closeUpdateProgress()
      spawn(dest, ['/S'], { detached: true, stdio: 'ignore' }).unref()
      app.quit()
      return { ok: true, update: true }
    } catch (e) {
      closeUpdateProgress()
      const msg = e?.message || '未知错误'
      if (interactive) dialog.showMessageBox({ type: 'warning', title: '检查更新', message: '检查更新失败', detail: msg })
      logMainError2(e)
      return { ok: false, error: msg }
    }
  }
  ipcMain.handle('app:check-update', () => checkForUpdate(true))

  // ---------- 窗口 ----------
  let mainWin = null
  let clockWin = null
  let tray = null
  let clockClickThrough = false
  let quitting = false

  function attachCommon(win) {
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools()
    })
    win.webContents.setWindowOpenHandler(({ url }) => {
      shell.openExternal(url)
      return { action: 'deny' }
    })
  }

  const mainPosFile = () => path.join(app.getPath('userData'), 'win-pos.json')
  function clampToWorkArea(win) {
    try {
      const [x, y] = win.getPosition()
      const displays = screen.getAllDisplays()
      const ok = displays.some(d => x >= d.workArea.x - 40 && x <= d.workArea.x + d.workArea.width - 40 &&
        y >= d.workArea.y - 20 && y <= d.workArea.y + d.workArea.height - 20)
      if (!ok) {
        const wa = screen.getPrimaryDisplay().workArea
        win.setPosition(wa.x + 60, wa.y + 60)
      }
    } catch { /* 忽略 */ }
  }
  function rememberWindow(win, file) {
    const save = () => {
      try {
        if (!win || win.isDestroyed() || win.isMinimized()) return
        const [x, y] = win.getPosition()
        const [w, h] = win.getSize()
        writeFile(file, JSON.stringify({ x, y, w, h }), () => {})
      } catch { /* 忽略 */ }
    }
    win.on('resize', save)
    win.on('move', save)
  }

  function createMainWindow() {
    let bounds = null
    try { bounds = JSON.parse(readFileSync(mainPosFile(), 'utf8')) } catch { /* 首次 */ }
    mainWin = new BrowserWindow({
      width: (bounds && bounds.w) || 1280,
      height: (bounds && bounds.h) || 800,
      x: bounds && Number.isFinite(bounds.x) ? bounds.x : undefined,
      y: bounds && Number.isFinite(bounds.y) ? bounds.y : undefined,
      minWidth: 960,
      minHeight: 640,
      title: '课程信息板',
      autoHideMenuBar: true,
      backgroundColor: '#eef0f5',
      webPreferences: {
        preload: path.join(DIR, 'preload.cjs'),
        partition: PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false
      }
    })
    mainWin.setMenuBarVisibility(false)
    if (bounds && Number.isFinite(bounds.x)) clampToWorkArea(mainWin)
    attachCommon(mainWin)
    mainWin.on('close', e => {
      if (!quitting) { e.preventDefault(); mainWin.hide() }
    })
    rememberWindow(mainWin, mainPosFile())
    mainWin.loadURL(DEV ? 'http://localhost:5173/' : APP_ORIGIN + '/index.html')
    return mainWin
  }

  function showMainWindow() {
    if (!mainWin || mainWin.isDestroyed()) { createMainWindow(); return }
    mainWin.show()
    mainWin.focus()
  }

  const clockPosFile = () => path.join(app.getPath('userData'), 'clock-pos.json')

  function createClockWindow() {
    const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize
    clockWin = new BrowserWindow({
      width: 420,
      height: 76,
      x: Math.round(sw * 0.62),
      y: Math.round(sh * 0.08),
      minWidth: 120,
      minHeight: 24,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: false,
      webPreferences: {
        preload: path.join(DIR, 'clock-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false
      }
    })
    clockWin.setAlwaysOnTop(true, 'screen-saver')
    try {
      const pos = JSON.parse(readFileSync(clockPosFile(), 'utf8'))
      if ([pos.x, pos.y].every(n => Number.isFinite(n) && n > -32000 && n < 32000)) clockWin.setPosition(pos.x, pos.y)
    } catch { /* 首次无位置记录 */ }
    // 屏幕外找回：当前可见工作区里找不到就回到默认位置
    const [cx, cy] = clockWin.getPosition()
    const onScreen = screen.getAllDisplays().some(d =>
      cx >= d.workArea.x - 60 && cx <= d.workArea.x + d.workArea.width - 60 &&
      cy >= d.workArea.y - 20 && cy <= d.workArea.y + d.workArea.height - 20)
    if (!onScreen) clockWin.setPosition(Math.round(sw * 0.62), Math.round(sh * 0.08))
    clockWin.on('moved', () => {
      try {
        const [x, y] = clockWin.getPosition()
        writeFile(clockPosFile(), JSON.stringify({ x, y }), () => {})
      } catch { /* 忽略 */ }
    })
    // 拖拽区会吞掉 contextmenu：主进程的 context-menu 事件在拖拽区同样触发，转发给渲染层
    clockWin.webContents.on('context-menu', (_e, params) => {
      if (clockWin && !clockWin.isDestroyed()) clockWin.webContents.send('clock:ctx-menu', { x: params.x, y: params.y })
    })
    clockWin.loadFile(path.join(DIR, 'clock', 'index.html'))
  }

  function toggleClock() {
    if (!clockWin || clockWin.isDestroyed()) { createClockWindow(); return }
    if (clockWin.isVisible()) clockWin.hide()
    else { clockWin.show(); clockWin.focus() }
    refreshTrayMenu()
  }

  // ---------- 托盘 ----------
  function trayIcon() {
    for (const p of [path.join(ROOT, 'public', 'icons', 'icon-192.png'), path.join(DIST, 'icons', 'icon-192.png'), path.join(configDir(), 'icon-192.png')]) {
      try {
        const img = nativeImage.createFromPath(p)
        if (!img.isEmpty()) return img
      } catch { /* 下一个 */ }
    }
    return nativeImage.createEmpty()
  }

  function refreshTrayMenu() {
    if (!tray) return
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示课表板', click: showMainWindow },
      { label: '⏱ 悬浮时钟', click: toggleClock },
      { label: '🔄 检查更新', click: () => checkForUpdate(true) },
      { type: 'separator' },
      { label: '时钟穿透锁定 (Ctrl+Alt+L)', type: 'checkbox', checked: clockClickThrough, click: item => { toggleClickThrough(item.checked) } },
      { type: 'separator' },
      { label: '退出', click: () => { quitting = true; app.quit() } }
    ]))
  }

  function toggleClickThrough(on) {
    if (!clockWin || clockWin.isDestroyed()) return
    clockClickThrough = on
    clockWin.setIgnoreMouseEvents(on, { forward: true })
    refreshTrayMenu()
  }

  function createTray() {
    tray = new Tray(trayIcon())
    tray.setToolTip('课程信息板')
    tray.on('click', showMainWindow)
    refreshTrayMenu()
  }

  function registerShortcuts() {
    globalShortcut.register('Control+Alt+L', () => toggleClickThrough(!clockClickThrough))
  }

  // ---------- 生命周期 ----------
  app.on('second-instance', () => showMainWindow())

  app.whenReady().then(async () => {
    try { registerAppProtocol(session.fromPartition(PARTITION).protocol) } catch (e) { logMainError2(e) }
    createMainWindow()
    createTray()
    registerShortcuts()
    session.fromPartition(PARTITION).on('will-download', (_e, item) => {
      const saveTo = dialog.showSaveDialogSync({ defaultPath: item.getFilename() })
      if (!saveTo) { item.cancel(); return }
      item.setSavePath(saveTo)
    })
    // 静默检查更新：启动 30 秒后一次，之后每 4 小时（交互式检查走托盘菜单）
    setTimeout(() => { checkForUpdate(false).catch(() => {}) }, 30_000)
    setInterval(() => { checkForUpdate(false).catch(() => {}) }, 4 * 3600 * 1000)
  })

  app.on('window-all-closed', () => {
    // 托盘常驻：只有用户明确退出才离开
  })
  app.on('before-quit', () => { quitting = true })
  app.on('will-quit', () => globalShortcut.unregisterAll())
}
