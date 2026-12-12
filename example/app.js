/**
 * ti.audiostream example for Titanium Classic.
 * Demonstrates playback states, stream metadata, retries, and the automotive catalog.
 */

const audioStream = require('ti.audiostream')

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
    artist: 'Eclectic Rock',
    url: 'https://stream.radioparadise.com/aac-320',
    artwork: 'https://upload.wikimedia.org/wikipedia/commons/7/78/Radio_Paradise_logo.png',
    metadataRules: {
      artist: [
        // "Lastname, The" → "The Lastname" (common in radio metadata)
        { match: '^(.+),\\s*The$', replace: 'The $1' }
      ],
      title: [
        // Remove a trailing year and any suffix that follows it.
        { match: '\\s*\\(\\d{4}\\)(?:\\s*-\\s*.+)?$', replace: '' }
      ]
    }
  },
  grooveSalad: {
    isLive: true,
    title: 'Groove Salad',
    artist: 'Ambient Beats',
    url: 'http://ice1.somafm.com/groovesalad-128-mp3',
    artwork: 'https://somafm.com/img3/groovesalad-400.png',
  },
  heart: {
    isLive: true,
    title: 'Heart Radio UK',
    artist: 'London\'s No.1 Hit Music Station',
    url: 'https://hls.thisisdax.com/hls/HeartLondon/master.m3u8',
    artwork: 'https://cdn.aptoide.com/imgs/1/c/4/1c49a5185c27273e8a56a78ef39f5e58_icon.png',
  },
  sample: {
    isLive: true,
    title: 'Reference Streams',
    artist: 'Metadata Compliance Test',
    url: 'https://streams.radiomast.io/ref-128k-mp3-stereo/hls.m3u8',
  },
  jazz24: {
    isLive: true,
    title: 'Jazz24',
    artist: 'Public Radio from Seattle',
    url: 'https://knkx-live-a.edge.audiocdn.com/6285_256k/playlist.m3u8',
  },
  offline: {
    isLive: true,
    title: 'Offline Test',
    artist: 'Intentionally broken signal',
    url: 'https://example.invalid/dead.m3u8',
  }
}

let currentStreamKey = 'radioParadise'
let currentStream = STREAMS[currentStreamKey]
let playbackState = 'stopped'

// =============================================================================
// UI COMPONENTS
// =============================================================================

const win = Ti.UI.createWindow({
  barColor: COLORS.card,
  extendSafeArea: false,
  title: 'ti.audiostream',
  backgroundColor: COLORS.background,
  titleAttributes: { color: COLORS.text }
})

const mainContainer = Ti.UI.createScrollView({
  layout: 'vertical',
  contentHeight: Ti.UI.SIZE
})

// Header Section (Reduced spacing)
const header = Ti.UI.createView({ height: 80, top: 10, layout: 'vertical' })
header.add(Ti.UI.createLabel({
  color: COLORS.accent,
  text: 'ti.audiostream',
  font: { fontSize: 28, fontWeight: 'bold' }
}))
header.add(Ti.UI.createLabel({
  font: { fontSize: 13 },
  color: COLORS.secondaryText,
  text: 'Playback and automotive sample'
}))
mainContainer.add(header)

// Artwork Card (Reduced top margin)
const playerCard = Ti.UI.createView({
  elevation: 5,
  borderRadius: 20,
  backgroundColor: COLORS.card,
  width: '90%', height: 300, top: 5,
  shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 10
})

// Container to prevent distortion
const artworkContainer = Ti.UI.createView({
  borderRadius: 15,
  backgroundColor: '#f8f8f8',
  width: 160, height: 160, top: 20
})

const artworkImage = Ti.UI.createImageView({
  image: currentStream.artwork,
  width: 160, height: Ti.UI.SIZE
})
artworkContainer.add(artworkImage)
playerCard.add(artworkContainer)

const trackTitleLabel = Ti.UI.createLabel({
  color: COLORS.text,
  text: currentStream.title,
  font: { fontSize: 18, fontWeight: 'bold' },
  top: 210, textAlign: 'center', width: '90%', height: 24
})
playerCard.add(trackTitleLabel)

const trackArtistLabel = Ti.UI.createLabel({
  font: { fontSize: 15 },
  text: currentStream.artist,
  color: COLORS.secondaryText,
  top: 235, textAlign: 'center', width: '90%', height: 20
})
playerCard.add(trackArtistLabel)

const stateLabel = Ti.UI.createLabel({
  top: 265,
  text: 'READY',
  color: COLORS.accent,
  font: { fontSize: 11, fontWeight: 'bold' }
})
playerCard.add(stateLabel)

mainContainer.add(playerCard)

// Controls (Improved buttons)
const controls = Ti.UI.createView({ top: 15, height: 60, width: Ti.UI.SIZE, layout: 'horizontal' })

const btnPrev = Ti.UI.createButton({
  backgroundSelectedColor: 'transparent',
  title: ' BACK ', backgroundColor: COLORS.secondaryBtn, color: COLORS.accent,
  borderRadius: 15, height: 40, width: 80, font: { fontWeight: 'bold', fontSize: 12 }
})
const btnPlayPause = Ti.UI.createButton({
  backgroundSelectedColor: '#0051d5',
  borderRadius: 25, height: 50, width: 100, left: 15, right: 15,
  title: '  PLAY  ', backgroundColor: COLORS.accent, color: '#fff'
})
const btnNext = Ti.UI.createButton({
  backgroundSelectedColor: 'transparent',
  title: ' NEXT ', backgroundColor: COLORS.secondaryBtn, color: COLORS.accent,
  borderRadius: 15, height: 40, width: 80, font: { fontWeight: 'bold', fontSize: 12 }
})

controls.add(btnPrev)
controls.add(btnPlayPause)
controls.add(btnNext)
mainContainer.add(controls)

// Station Selection (Reduced spacing)
mainContainer.add(Ti.UI.createLabel({
  top: 20,
  left: 25,
  text: 'SELECT STATION',
  color: COLORS.secondaryText,
  font: { fontSize: 11, fontWeight: 'bold' }
}))

const stationList = Ti.UI.createView({
  top: 5, height: Ti.UI.SIZE, width: Ti.UI.SIZE, layout: 'horizontal'
})

const stationButtons = {}

Object.keys(STREAMS).forEach(key => {
  const s = STREAMS[key]
  const btn = Ti.UI.createButton({
    title: s.title,
    streamKey: key,
    borderRadius: 10,
    color: COLORS.text,
    font: { fontSize: 11 },
    width: '46%', height: 40,
    backgroundColor: COLORS.card,
    backgroundSelectedColor: COLORS.card,
    left: 2, right: 2, top: 2, bottom: 2
  })

  btn.addEventListener('click', () => loadStream(key, true))
  stationList.add(btn)
  stationButtons[key] = btn
})
mainContainer.add(stationList)

// Terminal Matrix Console
const logHeader = Ti.UI.createView({ top: 20, left: 25, right: 25, height: 25 })
logHeader.add(Ti.UI.createLabel({
  left: 0,
  text: 'SYSTEM LOG',
  color: COLORS.secondaryText,
  font: { fontSize: 11, fontWeight: 'bold' }
}))

const btnClear = Ti.UI.createLabel({
  right: 0,
  text: 'CLEAR',
  color: COLORS.accent,
  font: { fontSize: 10, fontWeight: 'bold' }
})
logHeader.add(btnClear)
mainContainer.add(logHeader)

const consoleView = Ti.UI.createScrollView({
  height: 140,
  borderRadius: 10,
  scrollType: 'vertical',
  contentHeight: Ti.UI.SIZE,
  backgroundColor: COLORS.matrixBg,
  top: 5, left: 20, right: 20, bottom: 40
})

const logLabel = Ti.UI.createLabel({
  height: Ti.UI.SIZE,
  color: COLORS.matrixText,
  top: 10, left: 10, right: 10,
  text: '> System initialized\n',
  font: { fontSize: 10, fontFamily: 'monospace' }
})
consoleView.add(logLabel)
mainContainer.add(consoleView)

win.add(mainContainer)

// =============================================================================
// LOGIC
// =============================================================================

function log(msg) {
  Ti.API.info('[ti.audiostream] ' + msg)
  const date = new Date().toLocaleTimeString()
  logLabel.applyProperties({ text: logLabel.text + `[${date}] ${msg}\n` })

  // Auto-scroll to bottom (standard terminal behavior)
  setTimeout(() => {
    consoleView.scrollToBottom()
  }, 100)
}

btnClear.addEventListener('click', () => {
  logLabel.applyProperties({ text: '> Console cleared\n' })
})

function updateButtonStyles(activeKey) {
  Object.keys(stationButtons).forEach(key => {
    const btn = stationButtons[key]
    if (key === activeKey) {
      btn.applyProperties({ color: '#fff', backgroundColor: COLORS.accent })
    } else {
      btn.applyProperties({ color: COLORS.text, backgroundColor: COLORS.card })
    }
  })
}

// Opt in for this demo. Completed sessions remain readable after a missed event.
audioStream.addEventListener('listeningstart', ({ session }) => {
  Ti.API.info('Listening started: ' + session.sessionId)
})
audioStream.addEventListener('listeningend', ({ session }) => {
  Ti.API.info('Seconds played: ' + session.listenedSeconds)
})
audioStream.addEventListener('listeningstats', ({ session }) => {
  if (session) Ti.API.info('Current seconds: ' + session.listenedSeconds)
})
audioStream.setListeningAnalyticsEnabled(true)
audioStream.requestListeningStats()
Ti.API.info('Saved listening sessions: ' + audioStream.getListeningHistory().length)

function loadStream(key, shouldStart) {
  currentStreamKey = key
  currentStream = STREAMS[key]

  log('Loading: ' + currentStream.title)
  updateButtonStyles(key)

  trackTitleLabel.applyProperties({ text: currentStream.title })
  trackArtistLabel.applyProperties({ text: currentStream.artist })
  artworkImage.applyProperties({ image: currentStream.artwork || null })

  const streamOpts = {
    contentId: key,
    url: currentStream.url,
    isLive: currentStream.isLive,
    title: currentStream.title,
    artist: currentStream.artist,
    artwork: currentStream.artwork || null,
    // Clear the previous station's cleanup rules when this station has none.
    metadataRules: currentStream.metadataRules || null
  }

  audioStream.setStream(streamOpts)

  // Keep the car head unit's "now playing" / resume target in sync.
  if (supportsAutomotive) audioStream.setCurrentCarItem(toAutomotiveStation(key))

  if (shouldStart) audioStream.start()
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
// ANDROID AUTO / CARPLAY
// =============================================================================
// Feature-detect: these methods only exist on module builds with car support.
const supportsAutomotive = typeof audioStream.setCarCatalog === 'function'

// Map a STREAMS entry to the payload the car head unit expects.
// NOTE: the URL field must be `streamUrl` (not `url`), and each station needs a
// stable `id` so the module can match taps back to a station.
function toAutomotiveStation(key) {
  const s = STREAMS[key]
  return {
    id: key,
    isLive: s.isLive !== false,
    streamUrl: s.url,
    title: s.title,
    subtitle: s.artist || '',
    artist: s.artist || '',
    artwork: s.artwork || null
  }
}

function buildAutomotiveStations() {
  return Object.keys(STREAMS).map(toAutomotiveStation)
}

// =============================================================================
// EVENT LISTENERS
// =============================================================================

audioStream.addEventListener('state', (e) => {
  playbackState = e.state
  log('State: ' + e.state)
  stateLabel.applyProperties({
    text: e.state.toUpperCase(),
    color: (e.state === 'error') ? COLORS.error : COLORS.accent
  })
  const canPause = playbackState === 'playing' || playbackState === 'buffering'
  btnPlayPause.applyProperties({ title: canPause ? ' PAUSE ' : '  PLAY  ' })
})

audioStream.addEventListener('error', (e) => {
  const errorMsg = e.message || 'The stream URL is invalid or the server is unreachable.'
  // The module can retry after an error. Keep the controls available.
  log('ERROR: ' + errorMsg)
})

audioStream.addEventListener('metadata', (e) => {
  log('METADATA: ' + e.title + ' - ' + e.artist)
  if (e.raw) log('RAW: ' + JSON.stringify(e.raw))

  if (e.title) trackTitleLabel.applyProperties({ text: e.title })
  if (e.artist) trackArtistLabel.applyProperties({ text: e.artist })
  if (e.artwork) artworkImage.applyProperties({ image: e.artwork })
})

audioStream.addEventListener('remotecontrol', (e) => {
  log('Remote Action: ' + e.action)
  if (e.action === 'NEXT') loadStream(getNextKey(), true)
  if (e.action === 'PREV') loadStream(getPrevKey(), true)
})

audioStream.addEventListener('caritemselected', (e) => {
  // User tapped a station in the car's browse list. The module ALREADY started
  // playback natively — here we only sync the phone UI to match.
  const station = e.station || {}
  const key = station.id
  if (!key || !STREAMS[key]) return

  log('Car selected station: ' + STREAMS[key].title)
  currentStreamKey = key
  currentStream = STREAMS[key]
  updateButtonStyles(key)
  trackTitleLabel.applyProperties({ text: currentStream.title })
  trackArtistLabel.applyProperties({ text: currentStream.artist })
  artworkImage.applyProperties({ image: currentStream.artwork || null })
})

btnPlayPause.addEventListener('click', () => {
  if (audioStream.playing || playbackState === 'buffering') audioStream.pause()
  else audioStream.start()
})

btnNext.addEventListener('click', () => loadStream(getNextKey(), true))
btnPrev.addEventListener('click', () => loadStream(getPrevKey(), true))

win.addEventListener('close', () => audioStream.hardStop())

// Initialize
win.open()

// Register the station list so it shows up in the Android Auto / CarPlay browse
// list — even when the app is launched cold from the car. The module persists
// this natively, so the list survives the app being killed.
if (supportsAutomotive) audioStream.setCarCatalog(buildAutomotiveStations())

loadStream(currentStreamKey, false)
