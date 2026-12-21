// Titanium Classic sample for ti.audiostream.
const audioStream = require('ti.audiostream')

// The module does not expose its version at runtime — keep this in sync with
// modules/*/ti.audiostream/<version>/manifest when bumping it.
const MODULE_VERSION = '2.2.0'

// Used only when the selected station has no available artwork.
const DEFAULT_ARTWORK = '/images/default_artwork.png'
const DEMO_FEED_FILE = 'demo-feed.json'
let demoFeed
let feedError
try {
  demoFeed = readDemoFeed()
} catch (err) {
  feedError = err.message
}

// =============================================================================
// CONFIGURATION & COLORS
// =============================================================================

const COLORS = {
  text: '#1c1c1e',
  card: '#ffffff',
  background: '#f2f2f7',
  secondaryBtn: '#e5e5ea',
  secondaryText: '#8e8e93',
  error: '#ff3b30',
  accent: '#007aff',
  success: '#34c759',
  matrixBg: '#000000',
  matrixText: '#00ff00'
}

const STREAMS = {
  radioParadise: {
    isLive: true,
    title: 'Radio Paradise',
    artist: L('rock'),
    url: 'https://stream.radioparadise.com/aac-320',
    artwork: 'https://upload.wikimedia.org/wikipedia/commons/7/78/Radio_Paradise_logo.png',
  },
  grooveSalad: {
    isLive: true,
    title: 'Groove Salad',
    artist: L('ambient'),
    url: 'http://ice1.somafm.com/groovesalad-128-mp3',
    artwork: 'https://somafm.com/img3/groovesalad-400.png',
  },
  heart: {
    isLive: true,
    title: 'Heart Radio UK',
    artist: L('london'),
    url: 'https://hls.thisisdax.com/hls/HeartLondon/master.m3u8',
    artwork: 'https://cdn.aptoide.com/imgs/1/c/4/1c49a5185c27273e8a56a78ef39f5e58_icon.png',
  },
  jazz24: {
    isLive: true,
    title: 'Jazz24',
    artist: L('seattle'),
    url: 'https://knkx-live-a.edge.audiocdn.com/6285_256k/playlist.m3u8',
  },
  // Test stations stay together in the button grid and next/previous order.
  vipLounge2: {
    isLive: true,
    title: 'The VIP Lounge 2',
    artist: L('second_channel'),
    url: 'https://solid33.streamupsolutions.com/proxy/otrsiktc/stream'
  },
  patrickTest: {
    isLive: true,
    title: L('json_test'),
    artist: L('manual'),
    url: demoFeed && demoFeed.url,
    autoUpdateMetadata: false
  },
  sample: {
    isLive: true,
    title: 'Reference Streams',
    artist: L('reference'),
    url: 'https://streams.radiomast.io/ref-128k-mp3-stereo/hls.m3u8',
  },
  offline: {
    isLive: true,
    title: L('offline_test'),
    artist: L('offline'),
    url: 'https://example.invalid/dead.m3u8',
  },
  dontplay: {
    isLive: true,
    title: 'Radio Caroline',
    artist: L('classic'),
    url: 'http://sc2.radiocaroline.net:8000'
  },
  carolinenorth: {
    isLive: true,
    title: 'Radio Caroline North',
    artist: L('oldies'),
    url: 'https://stream.radiocaroline.net/north'
  },
  notigapeElHeraldo: {
    isLive: true,
    title: 'El Heraldo',
    artist: 'Radiojar',
    url: 'https://stream.radiojar.com/ce31v3yah8nwv'
  },
}

if (!demoFeed) delete STREAMS.patrickTest

const cleanupRules = {
  artist: [
    // "Mission, The" -> "The Mission"
    { match: '^(.+),\\s*The$', replace: 'The $1' }
  ],
  title: [
    // "Tower Of Strength (1987) - Single" OR "Tower Of Strength (1987)" -> "Tower Of Strength"
    { match: '\\s*\\(\\d{4}\\)(?:\\s*-\\s*.+)?$', replace: '' }
  ]
}

const METADATA_RULES_BY_STATION = { radioParadise: cleanupRules, vipLounge2: cleanupRules }

let lastLoggedRaw = null
let lastLoggedArtwork = null
let lastLoggedMetadataKey = null
let currentStreamKey = 'radioParadise'
let currentStream = STREAMS[currentStreamKey]
let playbackState = audioStream.playing ? 'playing' : 'stopped'
let playbackMeasurement = null
let configuredStreamKey = null
let playbackStartPending = false
let demoFeedTimer = null
let demoFeedApplied = false
const AUTOMOTIVE_STATIONS_KEY = 'tiaudiostream.example.automotive.stations'
const AUTOMOTIVE_CURRENT_STATION_KEY = 'tiaudiostream.example.automotive.current'

// =============================================================================
// UI COMPONENTS
// =============================================================================

const win = Ti.UI.createWindow({
  exitOnClose: false,
  keepScreenOn: true,
  barColor: COLORS.card,
  extendSafeArea: false,
  title: 'ti.audiostream',
  backgroundColor: COLORS.background,
  titleAttributes: { color: COLORS.text },
  navBarHidden: true,
})

const previousIdleSetting = Ti.App.idleTimerDisabled
Ti.App.idleTimerDisabled = true

const COLUMN_WIDTH = '90%'
const CONSOLE_PANEL_HEIGHT = 200
const mainContainer = Ti.UI.createScrollView({
  top: 0,
  bottom: CONSOLE_PANEL_HEIGHT,
  layout: 'vertical',
  contentHeight: Ti.UI.SIZE
})

// Compact header inside the artwork card.
const header = Ti.UI.createView({ height: 48, top: 10, layout: 'vertical' })
header.add(Ti.UI.createLabel({
  text: 'ti.audiostream',
  height: 30,
  font: { fontSize: 24, fontWeight: 'bold' },
  color: COLORS.accent
}))
header.add(Ti.UI.createLabel({
  text: String.format(L('versions'), MODULE_VERSION, Ti.App.version),
  height: 18,
  font: { fontSize: 12 },
  color: COLORS.secondaryText
}))

// Artwork Card (Reduced top margin)
const playerCard = Ti.UI.createView({
  width: COLUMN_WIDTH, height: 300, top: 5,
  backgroundColor: COLORS.card,
  borderRadius: 20,
  elevation: 5,
  shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 10
})
playerCard.add(header)

// Container to prevent distortion
const artworkContainer = Ti.UI.createView({
  width: 140, height: 140, top: 66,
  backgroundColor: '#f8f8f8',
  borderRadius: 15
})

let artworkImage = Ti.UI.createImageView({
  defaultImage: null,
  height: 140,
  image: null,
  scalingMode: Ti.Media.IMAGE_SCALING_ASPECT_FIT,
  width: 140
})
artworkContainer.add(artworkImage)
const bufferingOverlay = Ti.UI.createView({
  width: 48, height: 48, borderRadius: 24,
  backgroundColor: '#99000000', visible: false,
  touchEnabled: false, zIndex: 2
})
const bufferingIndicator = Ti.UI.createActivityIndicator({
  width: Ti.UI.SIZE, height: Ti.UI.SIZE, indicatorColor: '#ffffff'
})
bufferingOverlay.add(bufferingIndicator)
artworkContainer.add(bufferingOverlay)
playerCard.add(artworkContainer)

let displayedArtwork = null
let pendingArtwork = null
let requestedArtwork = null
let artworkTrackKey = null
let trackArtwork = null

const trackTitleLabel = Ti.UI.createLabel({
  text: currentStream.title,
  font: { fontSize: 18, fontWeight: 'bold' },
  color: COLORS.text,
  top: 216, textAlign: 'center', width: '90%', height: 24
})
playerCard.add(trackTitleLabel)

const trackArtistLabel = Ti.UI.createLabel({
  text: currentStream.artist,
  font: { fontSize: 15 },
  color: COLORS.secondaryText,
  top: 241, textAlign: 'center', width: '90%', height: 20
})
playerCard.add(trackArtistLabel)

const stateLabel = Ti.UI.createLabel({
  text: L('ready'),
  font: { fontSize: 11, fontWeight: 'bold' },
  color: COLORS.accent,
  top: 270
})
playerCard.add(stateLabel)

mainContainer.add(playerCard)

// Every section uses the same centered column. Pin the outer buttons
// to the edges so percentage rounding never pushes a button to a new line.
function controlRow(top) {
  const row = Ti.UI.createView({ top, height: 44, width: COLUMN_WIDTH })
  mainContainer.add(row)
  return row
}

function control(row, position, title, backgroundColor, color, backgroundSelectedColor) {
  const button = Ti.UI.createButton({
    ...position, title, backgroundColor, color, backgroundSelectedColor,
    height: 44, borderRadius: 15,
    font: { fontWeight: 'bold', fontSize: 12 }
  })
  row.add(button)
  return button
}

const first = { left: 0, width: '29%' }
const middle = { width: '38%' }
const last = { right: 0, width: '29%' }
const controls = controlRow(12)
const btnPrev = control(controls, first, L('back'), COLORS.secondaryBtn, COLORS.accent, 'transparent')
const btnPlayPause = control(controls, middle, L('play'), COLORS.accent, '#fff', '#0051d5')
const btnNext = control(controls, last, L('next'), COLORS.secondaryBtn, COLORS.accent, 'transparent')

const stopControls = controlRow(8)
const btnStop = control(stopControls, first, L('stop'), COLORS.secondaryBtn, COLORS.text, 'transparent')
const btnHardStop = control(stopControls, middle, L('hard_stop'), COLORS.error, '#fff', '#d70015')
const btnRestart = control(stopControls, last, L('restart'), '#ff9500', '#fff', '#cc7700')

const volumeLabel = Ti.UI.createLabel({
  top: 12, width: COLUMN_WIDTH, textAlign: 'center', color: COLORS.text,
  font: { fontSize: 14 }
})
const volumeSlider = Ti.UI.createSlider({
  min: 0, max: 100, value: audioStream.volume * 100, width: COLUMN_WIDTH, height: 32,
  accessibilityLabel: L('player_volume')
})
function showVolume(value) {
  volumeLabel.text = String.format(L('player_volume_percent'), Math.round(value))
}
showVolume(volumeSlider.value)
// Android emits change events while attaching the native slider.
volumeSlider.addEventListener('postlayout', function bindVolume() {
  volumeSlider.removeEventListener('postlayout', bindVolume)
  volumeSlider.value = audioStream.volume * 100
  showVolume(volumeSlider.value)
  volumeSlider.addEventListener('change', e => {
    audioStream.volume = e.value / 100
    showVolume(e.value)
  })
})
mainContainer.add(volumeLabel)
mainContainer.add(volumeSlider)


mainContainer.add(Ti.UI.createLabel({
  top: 12, width: COLUMN_WIDTH, textAlign: 'left',
  text: L('stations'),
  color: COLORS.secondaryText,
  font: { fontSize: 11, fontWeight: 'bold' }
}))

const stationList = Ti.UI.createView({
  top: 0, bottom: 8, height: Ti.UI.SIZE, width: COLUMN_WIDTH, layout: 'vertical'
})

const stationButtons = {}

let stationRow
Object.keys(STREAMS).forEach((key, index) => {
  if (index % 2 === 0) {
    stationRow = Ti.UI.createView({ top: 8, height: 44, width: Ti.UI.FILL })
    stationList.add(stationRow)
  }
  const s = STREAMS[key]
  const btn = Ti.UI.createButton({
    title: s.title,
    streamKey: key,
    borderRadius: 10,
    color: COLORS.text,
    font: { fontSize: 11 },
    width: '49%', height: 44,
    backgroundColor: COLORS.card,
    backgroundSelectedColor: COLORS.card,
    ...(index % 2 === 0 ? { left: 0 } : { right: 0 })
  })

  btn.addEventListener('click', () => loadStream(key, true))
  stationRow.add(btn)
  stationButtons[key] = btn
})
mainContainer.add(stationList)

// Terminal Matrix Console
// A sibling of the main ScrollView keeps console gestures independent.
const consolePanel = Ti.UI.createView({
  bottom: 0, width: COLUMN_WIDTH,
  height: CONSOLE_PANEL_HEIGHT,
  layout: 'vertical',
  backgroundColor: COLORS.background
})
const logHeader = Ti.UI.createView({ top: 4, width: Ti.UI.FILL, height: 36 })
logHeader.add(Ti.UI.createLabel({
  left: 0,
  text: L('system_log'),
  color: COLORS.secondaryText,
  font: { fontSize: 11, fontWeight: 'bold' }
}))

const btnListening = Ti.UI.createLabel({
  right: '42%', width: '34%', height: 36, textAlign: 'right',
  text: L('listening_stats'),
  color: COLORS.accent,
  font: { fontSize: 11, fontWeight: 'bold' }
})
logHeader.add(btnListening)

const btnCopy = Ti.UI.createLabel({
  right: '21%', width: '21%', height: 36, textAlign: 'right',
  text: L('copy'),
  color: COLORS.success,
  font: { fontSize: 11, fontWeight: 'bold' }
})
logHeader.add(btnCopy)

const btnClear = Ti.UI.createLabel({
  right: '0%', width: '21%', height: 36, textAlign: 'right',
  text: L('clear'),
  color: COLORS.accent,
  font: { fontSize: 11, fontWeight: 'bold' }
})
logHeader.add(btnClear)
consolePanel.add(logHeader)

const consoleView = Ti.UI.createScrollView({
  top: 4, width: Ti.UI.FILL,
  height: 140,
  backgroundColor: COLORS.matrixBg,
  borderRadius: 10,
  contentHeight: Ti.UI.SIZE,
  scrollType: 'vertical'
})

const logLabel = Ti.UI.createLabel({
  height: Ti.UI.SIZE,
  color: COLORS.matrixText,
  top: 10, left: 10, right: 10,
  text: String.format(L('startup'), Ti.App.name, Ti.App.version, MODULE_VERSION) + '\n',
  font: { fontSize: 10, fontFamily: 'monospace' }
})
consoleView.add(logLabel)
consolePanel.add(consoleView)

win.add(mainContainer)
win.add(consolePanel)

// =============================================================================
// LOGIC
// =============================================================================

function readDemoFeed() {
  const file = Ti.Filesystem.getFile(Ti.Filesystem.resourcesDirectory, DEMO_FEED_FILE)
  const data = JSON.parse(file.read().text)
  if (!data || !['url', 'title', 'artist', 'artwork'].every(key => typeof data[key] === 'string') ||
      !/^https?:\/\//i.test(data.url)) throw new Error(L('invalid_feed'))
  return data
}

function cancelDemoFeed() {
  if (demoFeedTimer !== null) clearTimeout(demoFeedTimer)
  demoFeedTimer = null
}

function scheduleDemoFeed() {
  if (currentStreamKey !== 'patrickTest' || demoFeedTimer !== null || demoFeedApplied) return
  log(L('feed_wait'))
  demoFeedTimer = setTimeout(() => {
    demoFeedTimer = null
    if (currentStreamKey !== 'patrickTest') return
    try {
      const data = readDemoFeed()
      const metadata = { title: data.title, artist: data.artist, artwork: data.artwork }
      audioStream.setMetadata(metadata)
      updateMetadataUI(metadata)
      demoFeedApplied = true
      log(String.format(L('feed_applied'), JSON.stringify(metadata)))
    } catch (err) {
      log(String.format(L('feed_error'), err.message))
    }
  }, 1500)
}

function updateMetadataUI(data) {
  const title = data.title || trackTitleLabel.text
  const artist = data.artist || (data.title && data.title !== trackTitleLabel.text
    ? currentStream.artist : trackArtistLabel.text)
  const artwork = data.artwork || ''
  const metadataKey = title + '|' + artist
  trackTitleLabel.text = title || currentStream.title
  trackArtistLabel.text = artist || currentStream.artist
  // Partial metadata for the same song must not erase its cover or cancel
  // a download already in flight. A new song without artwork uses the logo.
  if (artwork || metadataKey !== artworkTrackKey) {
    trackArtwork = artwork || currentStream.artwork || null
    showArtwork(trackArtwork)
  }
  artworkTrackKey = metadataKey
  persistCurrentAutomotiveStation(currentStreamKey, {
    title: title || currentStream.title,
    artist: artist || currentStream.artist,
    subtitle: artist || currentStream.artist,
    artwork: trackArtwork
  })
}

function cancelArtworkLoad() {
  if (pendingArtwork) artworkContainer.remove(pendingArtwork)
  pendingArtwork = null
  requestedArtwork = displayedArtwork
}

function showArtwork(source, resetStation) {
  source = source || DEFAULT_ARTWORK
  if (!resetStation && source === requestedArtwork) return
  cancelArtworkLoad()

  const remote = /^https?:\/\//i.test(source)
  if (!remote) {
    // Local station logos and the fallback are available immediately. For a
    // remote logo, keep the visible image until the replacement is decoded.
    displayedArtwork = source
    artworkImage.image = displayedArtwork
  }
  requestedArtwork = source
  if (!remote || source === displayedArtwork) return

  // Load behind the current image. Reveal only the decoded image, so the
  // ImageView's temporary placeholder never replaces the visible artwork.
  const candidate = Ti.UI.createImageView({
    width: 140, height: 140, opacity: 0, defaultImage: null,
    scalingMode: Ti.Media.IMAGE_SCALING_ASPECT_FIT
  })
  pendingArtwork = candidate
  candidate.addEventListener('load', e => {
    if (pendingArtwork !== candidate || e.state !== 'image') return
    candidate.opacity = 1
    artworkContainer.remove(artworkImage)
    artworkImage = candidate
    displayedArtwork = source
    pendingArtwork = null
  })
  candidate.addEventListener('error', () => {
    if (pendingArtwork !== candidate) return
    cancelArtworkLoad()
    if (!displayedArtwork) showArtwork(DEFAULT_ARTWORK)
    log(String.format(L('art_error'), source))
  })
  artworkContainer.add(candidate)
  candidate.image = source
}

function log(msg) {
  Ti.API.info('[ti.audiostream] ' + msg)
  const date = new Date().toLocaleTimeString()
  logLabel.text += `[${date}] ${msg}\n`

  // Auto-scroll to bottom (standard terminal behavior)
  setTimeout(() => {
    consoleView.scrollToBottom()
  }, 100)
}

function resetMetadataLogState() {
  lastLoggedMetadataKey = null
  lastLoggedRaw = null
  lastLoggedArtwork = null
}

function supportsAutomotiveStations() {
  return audioStream &&
    typeof audioStream.setCarCatalog === 'function' &&
    typeof audioStream.setCurrentCarItem === 'function'
}

function safeParseJSON(value, fallback) {
  if (!value) {
    return fallback
  }

  try {
    return JSON.parse(value)
  } catch (err) {
    log(String.format(L('feed_error'), err.message))
    return fallback
  }
}

function createAutomotiveStationPayload(key, overrides) {
  const stream = STREAMS[key]
  if (!stream) {
    return null
  }

  const data = overrides || {}
  return {
    id: key,
    isLive: stream.isLive !== false,
    streamUrl: stream.url,
    title: data.title || stream.title,
    subtitle: data.subtitle || stream.artist || '',
    artist: data.artist || stream.artist || '',
    artwork: data.artwork !== undefined ? data.artwork : (stream.artwork || null),
    programName: data.title || stream.title,
    stationName: data.artist || stream.artist || '',
  }
}

function buildAutomotiveStations() {
  return Object.keys(STREAMS)
    .map(key => createAutomotiveStationPayload(key))
    .filter(Boolean)
}

function publishAutomotiveStations() {
  if (!supportsAutomotiveStations()) {
    return
  }

  // Discard old catalogs when stations, test URLs or translations change.
  const stations = buildAutomotiveStations()
  const serialized = JSON.stringify(stations)
  const saved = Ti.App.Properties.getString(AUTOMOTIVE_STATIONS_KEY, '')
  if (saved !== serialized) Ti.App.Properties.setString(AUTOMOTIVE_STATIONS_KEY, serialized)
  audioStream.setCarCatalog(saved === serialized ? JSON.parse(saved) : stations)
}

function persistCurrentAutomotiveStation(key, overrides) {
  const payload = createAutomotiveStationPayload(key, overrides)
  if (!payload) {
    return
  }

  Ti.App.Properties.setString(AUTOMOTIVE_CURRENT_STATION_KEY, JSON.stringify(payload))
  if (supportsAutomotiveStations()) audioStream.setCurrentCarItem(payload)
}

function restoreAutomotiveState() {
  const saved = safeParseJSON(Ti.App.Properties.getString(AUTOMOTIVE_CURRENT_STATION_KEY, ''), null)
  return saved && Object.prototype.hasOwnProperty.call(STREAMS, saved.id) ? saved.id : null
}

function handleAutomotiveStationSelected(station) {
  if (!station) {
    return
  }

  const matches = Object.keys(STREAMS).filter(key => STREAMS[key].url === station.streamUrl)
  const selectedKey = Object.prototype.hasOwnProperty.call(STREAMS, station.id)
    ? station.id : (matches.length === 1 ? matches[0] : null)
  if (!selectedKey || !STREAMS[selectedKey]) {
    log(String.format(L('unknown'), JSON.stringify(station)))
    return
  }

  log(String.format(L('car_selected'), selectedKey))
  playbackMeasurement = null
  playbackStartPending = false
  syncStreamSelection(selectedKey)
  scheduleDemoFeed()
  // Native playback already started. Apply this bench's metadata policy without
  // issuing another source or transport command.
  audioStream.setAutoUpdateMetadata(currentStream.autoUpdateMetadata !== false)
  audioStream.setMetadataRules(METADATA_RULES_BY_STATION[selectedKey] || null)
}


btnCopy.addEventListener('click', () => {
  Ti.UI.Clipboard.setText(logLabel.text)
  log(L('copied'))
})

btnClear.addEventListener('click', () => {
  logLabel.text = L('cleared') + '\n'
  resetMetadataLogState()
})
function updateButtonStyles(activeKey) {
  Object.keys(stationButtons).forEach(key => {
    const btn = stationButtons[key]
    if (key === activeKey) {
      btn.backgroundColor = COLORS.accent
      btn.color = '#fff'
    } else {
      btn.backgroundColor = COLORS.card
      btn.color = COLORS.text
    }
  })
}

function syncStreamSelection(key) {
  cancelDemoFeed()
  demoFeedApplied = false
  currentStreamKey = key
  currentStream = STREAMS[key]
  configuredStreamKey = key
  const metadataRules = METADATA_RULES_BY_STATION[key] || null
  resetMetadataLogState()

  logLabel.text += '\n\n'
  log(String.format(L('selected'), currentStream.title))
  log(metadataRules ? String.format(L('rules_on'), key) : L('rules_off'))
  log(currentStream.autoUpdateMetadata === false ? L('auto_off') : L('auto_on'))
  updateButtonStyles(key)

  trackTitleLabel.text = currentStream.title
  trackArtistLabel.text = currentStream.artist
  artworkTrackKey = null
  trackArtwork = currentStream.artwork || null
  showArtwork(currentStream.artwork, true)
  persistCurrentAutomotiveStation(key)
}

function beginPlaybackMeasurement() {
  playbackStartPending = true
  playbackMeasurement = { key: currentStreamKey, startedAt: Date.now(), bufferingReported: false }
}

function loadStream(key, shouldStart) {
  // Ignore repeated selections before touching metadata, artwork or transport.
  if (shouldStart && configuredStreamKey === key &&
      (playbackStartPending || playbackState === 'playing' || playbackState === 'buffering')) return
  syncStreamSelection(key)
  const metadataRules = METADATA_RULES_BY_STATION[key] || null
  if (shouldStart) beginPlaybackMeasurement()

  // Configure each source with its own metadata policy and rewrite rules.
  audioStream.setStream({
    contentId: key,
    url: currentStream.url,
    isLive: currentStream.isLive,
    title: currentStream.title,
    artist: currentStream.artist,
    artwork: currentStream.artwork || null,
    autoUpdateMetadata: currentStream.autoUpdateMetadata !== false,
    metadataRules
  })

  if (shouldStart) {
    scheduleDemoFeed()
    audioStream.start()
  }
}

function getNextKey() {
  const keys = Object.keys(STREAMS)
  return keys[(keys.indexOf(currentStreamKey) + 1) % keys.length]
}

function getPrevKey() {
  const keys = Object.keys(STREAMS)
  const idx = keys.indexOf(currentStreamKey)
  return keys[(idx - 1 + keys.length) % keys.length]
}

// =============================================================================
// EVENT LISTENERS
// =============================================================================

function handlePlaybackState(e) {
  playbackState = e.state
  // A source replacement can emit stopped before its start is acknowledged.
  if (e.state !== 'stopped') playbackStartPending = false
  if (e.state === 'error' || (e.state === 'stopped' && !playbackStartPending)) cancelDemoFeed()
  if (e.state === 'playing') scheduleDemoFeed()
  if (e.state === 'buffering') {
    bufferingOverlay.show()
    bufferingIndicator.show()
  } else {
    bufferingIndicator.hide()
    bufferingOverlay.hide()
  }
  log(String.format(L('state'), e.state))
  if (playbackMeasurement && !(e.state === 'stopped' && playbackStartPending)) {
    if (e.state === 'playing' || (e.state === 'buffering' && !playbackMeasurement.bufferingReported)) {
      log(String.format(L('timing'), playbackMeasurement.key, e.state, Date.now() - playbackMeasurement.startedAt))
      playbackMeasurement.bufferingReported = true
    }
    if (e.state !== 'buffering') playbackMeasurement = null
  }
  const states = { playing: L('playing'), paused: L('paused'), buffering: L('buffering'),
    stopped: L('stopped'), error: L('error') }
  stateLabel.text = states[e.state] || e.state.toUpperCase()
  stateLabel.color = (e.state === 'error') ? COLORS.error : COLORS.accent
  btnPlayPause.title = (e.state === 'playing' || e.state === 'buffering') ? L('pause') : L('play')
}

function logListening(label, session) {
  log(String.format(label, session.contentId || session.title, session.listenedSeconds.toFixed(2),
    session.endReason || session.state))
}

audioStream.addEventListener('listeningstart', e => logListening(L('listening_start'), e.session))
audioStream.addEventListener('listeningend', e => logListening(L('listening_end'), e.session))
audioStream.addEventListener('listeningstats', e => {
  if (e.session) logListening(L('listening_current'), e.session)
  else log(L('listening_idle'))
})
btnListening.addEventListener('click', () => {
  const history = audioStream.getListeningHistory()
  const rows = history.map((session, index) => String.format(L('listening_record'),
    index + 1, session.contentId || session.title, session.listenedSeconds.toFixed(2), session.endReason))
  log([String.format(L('listening_count'), history.length), ...rows].join('\n'))
  audioStream.requestListeningStats()
})
audioStream.setListeningAnalyticsEnabled(true)

audioStream.addEventListener('state', handlePlaybackState)

audioStream.addEventListener('error', (e) => {
  playbackStartPending = false
  cancelDemoFeed()
  playbackMeasurement = null
  const errorMsg = e.message || L('unreachable')
  log(String.format(L('failure'), errorMsg))
})

audioStream.addEventListener('metadata', (e) => {
  const title = e.title || ''
  const artist = e.artist || ''
  const artwork = e.artwork || ''
  const metadataKey = title + '|' + artist
  const rawText = e.raw == null ? '' : JSON.stringify(e.raw)

  if (metadataKey !== lastLoggedMetadataKey) {
    log(String.format(artwork ? L('meta_ready') : L('meta_wait'), title, artist))
    lastLoggedArtwork = artwork
    lastLoggedMetadataKey = metadataKey
  } else if (artwork && artwork !== lastLoggedArtwork) {
    log(String.format(L('art_ready'), artwork))
  }

  if (rawText && rawText !== lastLoggedRaw) {
    log(String.format(L('raw'), rawText))
    lastLoggedRaw = rawText
  }

  if (artwork) lastLoggedArtwork = artwork

  if (currentStream.autoUpdateMetadata === false) return

  updateMetadataUI(e)
})
audioStream.addEventListener('remotecontrol', (e) => {
  if (e.action === 'STOP') {
    cancelDemoFeed()
    playbackStartPending = false
    playbackMeasurement = null
  }
  log(String.format(L('remote'), e.action))
  if (e.action === 'NEXT') loadStream(getNextKey(), true)
  if (e.action === 'PREV') loadStream(getPrevKey(), true)
})
audioStream.addEventListener('caritemselected', (e) => {
  log(String.format(L('car_data'), JSON.stringify(e.station || {})))
  handleAutomotiveStationSelected(e.station)
})
audioStream.addEventListener('audiofocuschange', (e) => {
  log(String.format(L('focus'), e.focusChange, String(e.focused)))
})

btnPlayPause.addEventListener('click', () => {
  if (playbackState === 'playing' || playbackState === 'buffering') {
    playbackMeasurement = null
    playbackStartPending = false
    audioStream.pause()
  } else if (!playbackStartPending) {
    beginPlaybackMeasurement()
    scheduleDemoFeed()
    audioStream.start()
  }
})

btnStop.addEventListener('click', () => {
  playbackStartPending = false
  cancelDemoFeed()
  log(L('manual_stop'))
  resetMetadataLogState()
  playbackMeasurement = null
  audioStream.stop()
})

btnHardStop.addEventListener('click', () => {
  playbackStartPending = false
  cancelDemoFeed()
  log(L('manual_hard'))
  resetMetadataLogState()
  playbackMeasurement = null
  if (typeof audioStream.hardStop === 'function') audioStream.hardStop()
  else audioStream.stop({ hard: true })
})

btnRestart.addEventListener('click', () => {
  scheduleDemoFeed()
  log(L('manual_restart'))
  beginPlaybackMeasurement()
  audioStream.start()
})

btnNext.addEventListener('click', () => loadStream(getNextKey(), true))
btnPrev.addEventListener('click', () => loadStream(getPrevKey(), true))

win.addEventListener('close', () => {
  Ti.App.idleTimerDisabled = previousIdleSetting
  playbackMeasurement = null
  playbackStartPending = false
  cancelDemoFeed()
  cancelArtworkLoad()
  if (typeof audioStream.hardStop === 'function') audioStream.hardStop()
  else audioStream.stop({ hard: true })
})

// Initialize
win.open()
const restoredStreamKey = restoreAutomotiveState()
publishAutomotiveStations()
if (feedError) log(String.format(L('feed_error'), feedError))
if (audioStream.playing) {
  if (restoredStreamKey) handleAutomotiveStationSelected({ id: restoredStreamKey })
  handlePlaybackState({ state: 'playing' })
  log(L('adopt'))
} else {
  loadStream(restoredStreamKey || 'radioParadise', false)
}
