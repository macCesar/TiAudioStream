// Disposable test app only. This probe clears listening history.
const audio = require('ti.audiostream')
const base = Ti.App.Properties.getString('auditBaseURL', 'http://127.0.0.1:18767')
const file = Ti.Filesystem.getFile(Ti.Filesystem.applicationDataDirectory, 'listening.json')
const win = Ti.UI.createWindow({ backgroundColor: 'black' })
const result = { checks: [], starts: [], ends: [], states: [] }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
function save() {
  file.write(JSON.stringify(result))
}
function check(name, passed) {
  if (!passed) throw new Error(name)
  result.checks.push(name)
  save()
}
function once(name, action) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      audio.removeEventListener(name, receive)
      reject(new Error('Timeout waiting for ' + name))
    }, 15000)
    function receive(event) {
      clearTimeout(timeout)
      audio.removeEventListener(name, receive)
      resolve(event.session)
    }
    audio.addEventListener(name, receive)
    action()
  })
}
function snapshot() {
  return once('listeningstats', () => audio.requestListeningStats())
}
function load(id, live) {
  audio.setStream({
    url: base + (live ? '/stream/C.mp3' : '/finite/A.mp3'),
    contentId: id, playbackId: 'test-' + id, isLive: live, title: id
  })
  audio.start()
}
async function run() {
  audio.addEventListener('listeningstart', event => result.starts.push(event.session))
  audio.addEventListener('listeningend', event => result.ends.push(event.session))
  audio.addEventListener('state', event => result.states.push(event.state))
  if (Ti.App.Properties.getBool('checkInterruptedSession', false)) {
    const recovered = audio.getListeningHistory().find(item => item.contentId === 'interrupted')
    check('recover last checkpoint', recovered && recovered.incomplete && recovered.listenedMs >= 900)
    Ti.App.Properties.removeProperty('checkInterruptedSession')
    result.done = true
    return
  }
  audio.setListeningAnalyticsEnabled(false)
  audio.clearListeningHistory()
  check('empty snapshot', (await snapshot()) === null)
  audio.setListeningAnalyticsEnabled(true)
  const first = await once('listeningstart', () => load('episode', false))
  check('identity', first.contentId === 'episode' && first.playbackId === 'test-episode')
  await wait(1200)
  audio.pause()
  await wait(300)
  const paused = await snapshot()
  await wait(800)
  const later = await snapshot()
  check('pause freezes time', paused.listenedMs > 900 && paused.listenedMs === later.listenedMs)
  audio.seekTo({ playbackId: first.playbackId, positionMs: 6500 })
  await wait(300)
  const end = await once('listeningend', () => audio.start())
  check('seek and resume', end.endReason === 'ended' && end.sessionId === first.sessionId &&
    end.listenedSeconds > 2 && end.listenedSeconds < 4 && result.starts.length === 1)
  check('history', audio.getListeningHistory()[0].sessionId === end.sessionId)
  await once('listeningstart', () => load('radio', true))
  audio.setMetadata({ title: 'A new song' })
  await wait(800)
  check('live metadata', (await snapshot()).contentId === 'radio' && result.starts.length === 2)
  await once('listeningstart', () => load('second', true))
  check('replacement', result.ends.length === 2 && result.ends[1].endReason === 'replaced')
  audio.removeListeningSession(first.sessionId)
  check('remove', audio.getListeningHistory().length === 1)
  audio.clearListeningHistory()
  check('clear preserves active', (await snapshot()).contentId === 'second')
  await once('listeningend', () => audio.hardStop())
  check('hard stop', audio.getListeningHistory().length === 1 && (await snapshot()) === null)
  if (Ti.App.Properties.getBool('testInterruption', false)) {
    await once('listeningstart', () => load('interrupted', true))
    await wait(1200)
    audio.pause()
    await wait(500)
    audio.start()
    await wait(1000)
    Ti.App.Properties.setBool('checkInterruptedSession', true)
    result.readyToTerminate = true
    save()
    await wait(180000)
    throw new Error('Expected external process termination')
  }
  result.done = true
}
win.addEventListener('open', () => {
  run().catch(error => { result.error = String(error) }).finally(() => {
    save()
    audio.hardStop()
    audio.setListeningAnalyticsEnabled(false)
  })
})
win.open()
