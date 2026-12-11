/* Interactive automotive integration fixture for a dedicated test app. */
const audio = require('ti.audiostream')
const base = 'http://127.0.0.1:18766'
const finiteBase = Ti.App.Properties.getString('auditBaseURL', 'http://127.0.0.1:18767')
let automotivePlaybackId
let stations
const observed = { states: [], selections: [], actions: [], progress: [], ends: [] }
const win = Ti.UI.createWindow({ backgroundColor: '#fff', layout: 'vertical' })
const status = Ti.UI.createLabel({ text: 'CarPlay QA', color: '#111', top: 18, height: 70 })
const scroll = Ti.UI.createScrollView({ layout: 'vertical', width: Ti.UI.FILL, height: Ti.UI.FILL })
win.add(scroll)
scroll.add(status)
function record(kind, value) {
  observed[kind].push(value)
  status.text = kind + ': ' + JSON.stringify(value)
  Ti.Filesystem.getFile(Ti.Filesystem.applicationDataDirectory, 'carplay-results.json').write(JSON.stringify(observed, null, 2))
}
function catalog() {
  stations = [
    { id: 'a', title: 'QA A — RED', subtitle: 'Station A', streamUrl: base + '/live.mp3?id=a', artwork: base + '/slow-red.png', isLive: true },
    { id: 'b', title: 'QA B — BLUE', subtitle: 'Station B', streamUrl: base + '/live.mp3?id=b', artwork: base + '/blue.png', isLive: true }
  ]
  audio.setAutomotiveStations(stations)
  record('actions', 'catalog registered')
}
function button(title, callback) {
  const item = Ti.UI.createButton({ title, top: 10, height: 42, width: '90%' })
  item.addEventListener('click', callback)
  scroll.add(item)
}
button('1. Reset catalog', catalog)
button('2. Play A', () => {
  audio.setCurrentAutomotiveStation(stations[0])
  audio.setStream({ url: stations[0].streamUrl, title: stations[0].title, artist: 'CarPlay QA', artwork: stations[0].artwork, autoUpdateMetadata: false })
  audio.start()
})
button('3. Race: replace rows and artwork', () => {
  const nonce = Date.now()
  audio.setAutomotiveStations([{ ...stations[0], artwork: base + '/slow-red.png?n=' + nonce }, stations[1]])
  setTimeout(() => {
    stations = [
      { id: 'b', title: 'QA B — GREEN', subtitle: 'Reused first row', streamUrl: base + '/live.mp3?id=b', artwork: base + '/green.png', isLive: true },
      { id: 'a', title: 'QA A — YELLOW', subtitle: 'Reused second row', streamUrl: base + '/live.mp3?id=a', artwork: base + '/yellow.png', isLive: true }
    ]
    audio.setAutomotiveStations(stations)
    record('actions', 'race expected GREEN first / YELLOW second after slow RED finishes')
  }, 200)
})
button('4. Clear artwork', () => {
  stations = stations.map(station => ({ ...station, artwork: null }))
  audio.setAutomotiveStations(stations)
  audio.setMetadata({ artwork: null })
  record('actions', 'clear all artwork')
})
button('5. Pause', () => audio.pause())
button('6. Soft stop', () => audio.stop())
button('7. Resume', () => audio.start())
button('8. Hard stop', () => audio.hardStop())
button('9. Register finite fixtures', () => {
  stations = [
    { id: 'mp3', title: 'MP3 episode', streamUrl: finiteBase + '/finite/A.mp3', isLive: false },
    { id: 'hls', title: 'HLS episode', streamUrl: finiteBase + '/hls/episode.m3u8', isLive: false },
    { id: 'live', title: 'Live radio', streamUrl: finiteBase + '/stream/C.mp3', isLive: true }
  ]
  audio.setAutomotiveStations(stations)
  record('actions', 'finite fixtures registered')
})
button('10. Discover active episode', () => audio.requestPlaybackProgress())
button('11. Seek to 4 seconds', () => {
  if (automotivePlaybackId) audio.seekTo({ playbackId: automotivePlaybackId, positionMs: 4000 })
})
audio.addEventListener('playbackprogress', event => {
  if (event.station) automotivePlaybackId = event.playbackId
  record('progress', event)
})
audio.addEventListener('ended', event => record('ends', event))
audio.addEventListener('state', event => record('states', event.state))
audio.addEventListener('automotivestationselected', event => {
  automotivePlaybackId = event.playbackId
  record('selections', { id: event.station.id, source: event.source, playbackId: event.playbackId })
})
audio.addEventListener('error', event => { status.text = 'ERROR: ' + event.message })
win.open()
catalog()
