// Run after the shared example in a fresh Titanium Classic test process.
const audio = require('ti.audiostream')
const report = Ti.Filesystem.getFile(Ti.Filesystem.applicationDataDirectory, 'volume.json')
const results = []
function checkVolume(expected, step) {
  const actual = audio.volume
  results.push({ step, expected, actual, ok: Math.abs(actual - expected) < 0.000001 })
  report.write(JSON.stringify(results))
}
checkVolume(1, 'default')
for (const value of [-2, 3, 0, 0.45]) {
  audio.volume = value
  checkVolume(Math.max(0, Math.min(value, 1)), 'set ' + value)
}
for (const value of [true, '0.2', null, NaN, Infinity, -Infinity]) {
  audio.volume = value
  checkVolume(0.45, 'ignore ' + value)
}
for (let i = 0; i <= 75; i++) audio.volume = i / 100
checkVolume(0.75, 'rapid changes')
let phase = 0
function select(live) {
  audio.setStream({ url: 'http://127.0.0.1:18768/test.mp3?live=' + live, isLive: live, playbackId: 'volume-' + phase })
  audio.start()
}
audio.addEventListener('state', e => {
  if (e.state !== 'playing') return
  if (phase === 0) {
    phase++
    checkVolume(0.75, 'live')
    audio.volume = 0
    setTimeout(() => {
      checkVolume(0, 'silent')
      audio.pause()
      setTimeout(() => {
        checkVolume(0, 'paused')
        audio.volume = 0.3
        audio.start()
      }, 500)
    }, 500)
  } else if (phase === 1) {
    phase++
    checkVolume(0.3, 'resumed')
    audio.hardStop()
    setTimeout(() => select(false), 1000)
  } else if (phase === 2) {
    phase++
    checkVolume(0.3, 'on demand after hard stop')
    audio.hardStop()
  }
})
setTimeout(() => select(true), 1200)
