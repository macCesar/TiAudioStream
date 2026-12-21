'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function abrirApp({ playing = false, restored = null, badFeed = false } = {}) {
  const views = []
  const commands = []
  const logs = []
  const timers = new Map()
  let nextTimer = 0
  let clock = 1000
  class AppDate extends Date {
    static now() { return clock }
  }
  const properties = new Map()
  if (restored) properties.set('tiaudiostream.example.automotive.current', JSON.stringify(restored))
  const audio = new EventEmitter()
  audio.volume = 1
  let clipboard = ''
  const strings = Object.fromEntries([...readFileSync(path.join(__dirname, '../example/i18n/en/strings.xml'), 'utf8')
    .matchAll(/<string name="([^"]+)">([^<]+)<\/string>/g)].map(m => [m[1], m[2]]))
  audio.getListeningHistory = () => []
  audio.playing = playing
  audio.addEventListener = audio.on.bind(audio)
  for (const method of ['setListeningAnalyticsEnabled', 'requestListeningStats', 'start', 'pause', 'stop', 'hardStop', 'setStream', 'setMetadata', 'setAutoUpdateMetadata', 'setMetadataRules', 'setCarCatalog', 'setCurrentCarItem']) {
    audio[method] = value => commands.push({ method, value })
  }
  function crearVista(options) {
    const view = Object.assign(new EventEmitter(), options)
    view.addEventListener = view.on.bind(view)
    view.removeEventListener = view.off.bind(view)
    view.add = child => { child.parent = view }
    view.remove = child => { child.parent = null }
    view.show = () => { view.visible = true }
    view.hide = () => { view.visible = false }
    view.open = () => {}
    view.scrollToBottom = () => {}
    views.push(view)
    return view
  }
  const Ti = {
    UI: { SIZE: 'SIZE', Clipboard: { setText(value) { clipboard = value } } },
    API: { info: line => logs.push(line) },
    Platform: { osname: 'android' },
    Media: { IMAGE_SCALING_ASPECT_FIT: 1 },
    Filesystem: {
      resourcesDirectory: path.join(__dirname, '../example'),
      getFile: (...parts) => ({ read: () => ({ text: badFeed ? '{' : readFileSync(path.join(...parts), 'utf8') }) })
    },
    App: {
      version: '1.1.2',
      Properties: {
        setString: (key, value) => properties.set(key, value),
        getString: (key, fallback) => properties.get(key) || fallback
      }
    }
  }
  for (const type of ['Window', 'ScrollView', 'View', 'Label', 'ImageView', 'Button', 'ActivityIndicator', 'Slider']) {
    Ti.UI['create' + type] = options => Object.assign(crearVista(options), { viewType: type })
  }
  vm.runInNewContext(readFileSync(path.join(__dirname, '../example/app.js'), 'utf8'), {
    L: key => strings[key],
    String: Object.assign(value => String(value), { format: (template, ...args) => {
      let index = 0
      return template.replace(/%(?:(\d+)\$)?([ds%])/g, (_, pos, type) =>
        type === '%' ? '%' : args[pos ? Number(pos) - 1 : index++])
    }, fromCharCode: String.fromCharCode }),
    Ti, require: () => audio, Date: AppDate,
    setTimeout(callback, delay) {
      const id = ++nextTimer
      timers.set(id, { callback, at: clock + delay })
      return id
    },
    clearTimeout(id) { timers.delete(id) }
  })
  const playbackCommands = () => commands.filter(c => ['start', 'pause', 'stop', 'hardStop', 'setStream'].includes(c.method))
  return {
    clipboard: () => clipboard, audio, views, commands, logs, properties, playbackCommands,
    advance(ms) { clock += ms },
    runTimers(ms) {
      clock += ms
      for (const [id, timer] of [...timers]) {
        if (timer.at <= clock && timers.delete(id)) timer.callback()
      }
    },
    artwork() { return views.find(v => v.viewType === 'ImageView' && v.parent && v.opacity !== 0) },
    loadArtwork(url) { views.filter(v => v.viewType === 'ImageView' && v.image === url).at(-1).emit('load', { state: 'image' }) },
    click(title) { views.find(v => v.title && v.title.trim() === title).emit('click') },
    station(key) { views.find(v => v.streamKey === key).emit('click') }
  }
}

test('la cabecera identifica el módulo 2.2.0', () => {
  const app = abrirApp()
  assert.ok(app.views.some(v => v.text === 'Module v2.2.0 · App v1.1.2'))
})

test('durante buffering el botón indica PAUSE y permite cancelar sin otra carga', () => {
  const app = abrirApp()
  app.commands.length = 0
  app.audio.emit('state', { state: 'buffering' })
  app.click('PAUSE')
  assert.deepEqual(app.playbackCommands().map(c => c.method), ['pause'])
})

test('reanudar una pausa llama start sin volver a configurar la fuente', () => {
  const app = abrirApp()
  app.commands.length = 0
  app.audio.emit('state', { state: 'paused' })
  app.click('PLAY')
  assert.deepEqual(app.playbackCommands().map(c => c.method), ['start'])
})

test('tocar la estación activa no reinicia audio, metadatos ni carátula', () => {
  for (const state of ['playing', 'buffering']) {
    const app = abrirApp()
    app.audio.emit('metadata', { title: 'Track A', artist: 'Artist', artwork: 'https://image/a' })
    app.loadArtwork('https://image/a')
    app.audio.emit('state', { state })
    const image = app.artwork()
    const logCount = app.logs.length
    app.commands.length = 0
    app.station('radioParadise')
    assert.equal(app.commands.length, 0, state)
    assert.equal(app.logs.length, logCount, state)
    assert.equal(app.artwork(), image)
    assert.ok(app.views.some(v => v.text === 'Track A'))
  }
})

test('los toques repetidos antes del primer buffering no duplican el arranque', () => {
  const app = abrirApp()
  app.commands.length = 0
  app.station('grooveSalad')
  app.station('grooveSalad')
  assert.deepEqual(app.playbackCommands().map(c => c.method), ['setStream', 'start'])
})

test('la misma estación permite reintentar tras stop o error y otra estación siempre se carga', () => {
  for (const state of ['stopped', 'error']) {
    const app = abrirApp()
    app.audio.emit('state', { state: 'playing' })
    app.audio.emit('state', { state })
    app.commands.length = 0
    app.station('radioParadise')
    assert.deepEqual(app.playbackCommands().map(c => c.method), ['setStream', 'start'], state)
  }
  const app = abrirApp()
  app.audio.emit('state', { state: 'playing' })
  app.commands.length = 0
  app.station('grooveSalad')
  assert.deepEqual(app.playbackCommands().map(c => c.method), ['setStream', 'start'])
})

test('el coche sólo sincroniza UI y reglas, sin repetir reproducción nativa', () => {
  const app = abrirApp()
  app.commands.length = 0
  app.audio.emit('caritemselected', { source: 'androidauto', station: { id: 'vipLounge2', streamUrl: 'https://unused' } })
  assert.equal(app.playbackCommands().length, 0)
  assert.ok(app.commands.some(c => c.method === 'setAutoUpdateMetadata' && c.value === true))
  assert.ok(app.commands.some(c => c.method === 'setMetadataRules' && c.value.title))
  assert.ok(app.views.some(v => v.text === 'The VIP Lounge 2'))
})

test('una estación manual conserva su política al seleccionarla desde el coche', () => {
  const app = abrirApp()
  app.commands.length = 0
  app.audio.emit('caritemselected', { station: { id: 'patrickTest' } })
  assert.ok(app.commands.some(c => c.method === 'setAutoUpdateMetadata' && c.value === false))
  app.audio.emit('metadata', { title: 'Track', artist: 'Artist', artwork: 'https://image/new' })
  assert.ok(app.views.some(v => v.text === 'JSON Feed Test'))
})

test('JSON Feed Test reproduce la URL del archivo y aplica sus metadatos tras la descarga simulada', () => {
  const app = abrirApp()
  app.commands.length = 0
  app.station('patrickTest')
  const source = app.commands.find(c => c.method === 'setStream').value
  assert.equal(source.url, 'https://stream.radioparadise.com/aac-320')
  assert.equal(source.autoUpdateMetadata, false)
  app.runTimers(1499)
  assert.equal(app.commands.filter(c => c.method === 'setMetadata').length, 0)
  app.runTimers(1)
  const metadata = app.commands.find(c => c.method === 'setMetadata').value
  assert.equal(metadata.title, 'Test Track')
  assert.equal(metadata.artist, 'Test Artist')
  assert.equal(metadata.artwork, '/images/default_artwork.png')
  assert.equal(metadata.url, undefined)
  app.audio.emit('metadata', { title: 'Real Track', artist: 'Real Artist', artwork: 'https://image/real' })
  assert.ok(app.views.some(v => v.text === 'Test Track'))
  assert.ok(app.views.some(v => v.text === 'Test Artist'))
  assert.equal(app.artwork().image, '/images/default_artwork.png')
  assert.equal(app.playbackCommands().filter(c => c.method === 'setStream').length, 1)
  assert.ok(app.logs.some(line => line.includes('DEMO FEED')))
})

test('la respuesta JSON pendiente se cancela al cambiar de estación, detener o cerrar', () => {
  for (const action of ['station', 'STOP', 'HARD STOP', 'close']) {
    const app = abrirApp()
    app.station('patrickTest')
    if (action === 'station') app.station('grooveSalad')
    else if (action === 'close') app.views.find(v => v.viewType === 'Window').emit('close')
    else app.click(action)
    app.runTimers(1500)
    assert.equal(app.commands.filter(c => c.method === 'setMetadata').length, 0, action)
  }
})

test('cambiar a una estación sin foto envía null y un evento sin carátula retira la anterior', () => {
  const app = abrirApp()
  app.station('vipLounge2')
  assert.equal(app.commands.filter(c => c.method === 'setStream').at(-1).value.artwork, null)
  app.audio.emit('metadata', { title: 'Track A', artwork: 'https://image/old' })
  app.loadArtwork('https://image/old')
  app.audio.emit('metadata', { title: 'Track B', artwork: null })
  assert.equal(app.artwork().image, '/images/default_artwork.png')
})

test('un logo remoto no intercala el icono al iniciar ni al cambiar de estación', () => {
  const app = abrirApp()
  assert.notEqual(app.artwork().image, '/images/default_artwork.png')
  const paradiseLogo = 'https://upload.wikimedia.org/wikipedia/commons/7/78/Radio_Paradise_logo.png'
  app.loadArtwork(paradiseLogo)
  app.station('grooveSalad')
  app.audio.emit('state', { state: 'stopped' })
  app.audio.emit('state', { state: 'buffering' })
  assert.equal(app.artwork().image, paradiseLogo)
  app.loadArtwork('https://somafm.com/img3/groovesalad-400.png')
  assert.equal(app.artwork().image, 'https://somafm.com/img3/groovesalad-400.png')
})

test('la carátula cambia sólo al cargar y buffering conserva la imagen visible', () => {
  const app = abrirApp()
  app.loadArtwork('https://upload.wikimedia.org/wikipedia/commons/7/78/Radio_Paradise_logo.png')
  const logo = app.artwork()
  const logoImage = logo.image
  app.audio.emit('metadata', { title: 'Track A', artwork: 'https://image/a' })
  assert.equal(app.artwork(), logo)
  assert.equal(app.artwork().image, logoImage)
  app.audio.emit('state', { state: 'buffering' })
  const indicator = app.views.find(v => v.viewType === 'ActivityIndicator')
  assert.equal(indicator.visible, true)
  assert.equal(app.artwork(), logo)
  app.audio.emit('metadata', { title: 'Track A', artwork: null })
  app.audio.emit('metadata', { title: 'Track A', artwork: 'https://image/a' })
  assert.equal(app.views.filter(v => v.image === 'https://image/a').length, 1)
  app.loadArtwork('https://image/a')
  assert.equal(app.artwork().image, 'https://image/a')
  app.audio.emit('metadata', { title: 'Track A', artwork: null })
  assert.equal(app.artwork().image, 'https://image/a')
  app.audio.emit('state', { state: 'playing' })
  assert.equal(indicator.visible, false)
})

test('una descarga fallida o de la estación anterior no reemplaza la carátula', () => {
  const app = abrirApp()
  app.station('vipLounge2')
  app.audio.emit('metadata', { title: 'Track A', artwork: 'https://image/ready' })
  app.loadArtwork('https://image/ready')
  app.audio.emit('metadata', { title: 'Track A', artwork: 'https://image/fails' })
  assert.notEqual(app.artwork().image, 'https://image/fails')
  app.views.find(v => v.image === 'https://image/fails').emit('error', {})
  assert.equal(app.artwork().image, 'https://image/ready')
  app.audio.emit('metadata', { title: 'Track A', artwork: 'https://image/late' })
  app.station('jazz24')
  app.loadArtwork('https://image/late')
  assert.equal(app.artwork().image, '/images/default_artwork.png')
})

test('foco y tiempos de respuesta aparecen en el log', () => {
  const app = abrirApp()
  app.click('PLAY')
  app.advance(25)
  app.audio.emit('state', { state: 'buffering' })
  app.advance(95)
  app.audio.emit('state', { state: 'playing' })
  app.audio.emit('audiofocuschange', { focusChange: -2, focused: false })
  assert.ok(app.logs.some(line => /Timing.*buffering 25 ms/.test(line)))
  assert.ok(app.logs.some(line => /Timing.*playing 120 ms/.test(line)))
  assert.ok(app.logs.some(line => /Audio focus.*-2/.test(line)))
})

test('un relanzamiento adopta la estación persistida que ya suena sin reiniciarla', () => {
  const app = abrirApp({ playing: true, restored: { id: 'grooveSalad' } })
  assert.equal(app.playbackCommands().length, 0)
  assert.ok(app.views.some(v => v.text === 'Groove Salad'))
})

test('STOP, HARD STOP y RESTART conservan sus tres caminos independientes', () => {
  const app = abrirApp()
  app.commands.length = 0
  app.click('STOP')
  app.click('HARD STOP')
  app.click('RESTART')
  assert.deepEqual(app.playbackCommands().map(c => c.method), ['stop', 'hardStop', 'start'])
})

test('la consulta de escucha muestra el historial y el acumulado sin modificar el transporte', () => {
  const app = abrirApp()
  assert.equal(app.commands.find(c => c.method === 'setListeningAnalyticsEnabled').value, true)
  assert.equal(app.commands.find(c => c.method === 'setStream').value.contentId, 'radioParadise')
  app.audio.getListeningHistory = () => [
    { contentId: 'old', endReason: 'stopped', listenedSeconds: 12.5 },
    { contentId: 'other', endReason: 'replaced', listenedSeconds: 6 },
    { contentId: 'old', endReason: 'replaced', listenedSeconds: 15 }
  ]
  app.commands.length = 0
  app.views.find(v => v.text === 'STATS').emit('click')
  assert.deepEqual(app.commands.map(c => c.method), ['requestListeningStats'])
  app.audio.emit('listeningstats', { session: { contentId: 'radioParadise', state: 'paused', listenedSeconds: 4 } })
  assert.ok(app.logs.some(line => line.includes([
    'Saved sessions: 3', '#1 [old] 12.50 s · stopped',
    '#2 [other] 6.00 s · replaced', '#3 [old] 15.00 s · replaced'
  ].join('\n'))))
  assert.ok(app.logs.some(line => line.includes('Current [radioParadise] 4.00 s · paused')))
})

test('restaura la estación sin reproducir ni aplicar el JSON hasta PLAY', () => {
  const app = abrirApp({ restored: { id: 'patrickTest' } })
  app.runTimers(2000)
  assert.deepEqual(app.playbackCommands().map(c => c.method), ['setStream'])
  assert.equal(app.playbackCommands()[0].value.contentId, 'patrickTest')
  assert.ok(!app.commands.some(c => c.method === 'setMetadata'))
  app.click('PLAY')
  app.runTimers(1500)
  assert.ok(app.commands.some(c => c.method === 'setMetadata'))
})

test('el volumen cambia con el control y sobrevive al cambio de estación', () => {
  const app = abrirApp()
  const slider = app.views.find(v => v.viewType === 'Slider')
  slider.emit('change', { value: 0 })
  assert.equal(app.audio.volume, 1)
  slider.emit('postlayout')
  slider.emit('change', { value: 37 })
  app.station('heart')
  app.click('HARD STOP')
  assert.equal(app.audio.volume, 0.37)
  assert.ok(app.views.some(v => v.text === 'Player volume 37%'))
})

test('copiar y limpiar respetan el historial y filtran metadatos duplicados', () => {
  const app = abrirApp()
  const event = { title: 'One', artist: 'Two', raw: { id: 1 } }
  for (const item of [event, event, { ...event, artwork: 'https://image/new' }]) app.audio.emit('metadata', item)
  app.views.find(v => v.text === 'COPY').emit('click')
  const log = app.clipboard()
  for (const label of ['Metadata:', 'Raw data:', 'Artwork ready:']) assert.equal(log.split(label).length, 2)
  app.commands.length = 0
  app.views.find(v => v.text === 'CLEAR').emit('click')
  assert.ok(app.views.some(v => v.text === 'Console cleared\n'))
  assert.equal(app.commands.length, 0)
})

test('las once entradas distinguen dos fuentes con la misma URL', () => {
  const app = abrirApp()
  const catalog = app.commands.find(c => c.method === 'setCarCatalog').value
  assert.equal(catalog.length, 11)
  app.commands.length = 0
  app.audio.emit('caritemselected', { station: { streamUrl: catalog[0].streamUrl } })
  assert.equal(app.commands.length, 0)
  app.audio.emit('caritemselected', { station: { streamUrl: catalog[1].streamUrl } })
  assert.equal(app.commands.find(c => c.method === 'setCurrentCarItem').value.id, 'grooveSalad')
})

test('un archivo dañado solo desactiva la prueba JSON', () => {
  const app = abrirApp({ badFeed: true })
  const catalog = app.commands.find(c => c.method === 'setCarCatalog').value
  assert.equal(catalog.length, 10)
  assert.ok(!catalog.some(item => item.id === 'patrickTest'))
  app.station('heart')
  assert.equal(app.playbackCommands().at(-1).method, 'start')
})

test('un STOP remoto o un error cancela el JSON mientras se prepara la señal', () => {
  for (const [name, event] of [['remotecontrol', { action: 'STOP' }], ['error', { message: 'HTTP 404' }]]) {
    const app = abrirApp()
    app.station('patrickTest')
    app.audio.emit(name, event)
    app.runTimers(1500)
    assert.ok(!app.commands.some(c => c.method === 'setMetadata'))
  }
})

test('la misma canción conserva su carátula en el auto al recibir datos parciales', () => {
  const app = abrirApp()
  app.audio.emit('metadata', { title: 'One', artist: 'Two', artwork: 'https://image/song' })
  app.audio.emit('metadata', { title: 'One' })
  const item = app.commands.filter(c => c.method === 'setCurrentCarItem').at(-1).value
  assert.equal(item.artist, 'Two')
  assert.equal(item.artwork, 'https://image/song')
})
