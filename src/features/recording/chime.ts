/** Two short notes and a buzz: "Still riding?" (D64). Silent where the phone doesn't allow it. */
export function chime(): void {
  try {
    navigator.vibrate?.([200, 100, 200])
    const audio = new AudioContext()
    for (const [at, pitch] of [
      [0, 660],
      [0.25, 880],
    ]) {
      const note = audio.createOscillator()
      const volume = audio.createGain()
      note.frequency.value = pitch
      volume.gain.value = 0.2
      note.connect(volume).connect(audio.destination)
      note.start(audio.currentTime + at)
      note.stop(audio.currentTime + at + 0.2)
    }
    window.setTimeout(() => void audio.close(), 1000)
  } catch {
    // No sound: the banner is on the screen.
  }
}
