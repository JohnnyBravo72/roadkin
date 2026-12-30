/*
 * Runs inside index.html before anything is downloaded (scripts/startScreen.ts puts it there and
 * fills __START__): shows the intro on a first visit, "Opening…" otherwise, in the phone's
 * language, and works on its own until the app takes over (src/start/startScreen.ts).
 */
;(function () {
  var data = __START__
  var root = document.getElementById('start')
  var find = function (selector) {
    return root.querySelector(selector)
  }
  var read = function (key) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }
  var keep = function (key, value) {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Blocked storage: the app shows the intro once more.
    }
  }
  // The same rule as pickInitialLanguage (src/i18n/language.ts).
  var phone = String(navigator.language || '')
    .slice(0, 2)
    .toLowerCase()
  var saved = read(data.keys.language)
  var lang = data.texts[saved] ? saved : data.texts[phone] ? phone : 'en'
  var slide = 0
  var leaving = false

  // The app's texts in this language start downloading now, not once the app has run.
  if (data.chunks[lang]) {
    var link = document.createElement('link')
    link.rel = 'modulepreload'
    link.href = data.chunks[lang]
    document.head.appendChild(link)
  }

  // Nothing of RoadKin on this phone yet?
  var isNew =
    read(data.keys.introSeen) !== '1' && read(data.keys.guest) !== '1' && !read(data.keys.session)
  var intro = isNew && location.pathname === data.base && !location.search && !location.hash
  var state = (window.roadkinStart = { slide: 0 })

  function draw() {
    var words = data.texts[lang]
    root.lang = document.documentElement.lang = lang
    if (!intro) {
      find('.start-opening .start-body').textContent = words.tagline
      find('.start-state').textContent = words.opening
      find('.start-again').textContent = words.again
      return
    }
    var text = words.slides[slide]
    var last = slide === words.slides.length - 1
    find('.start-eyebrow').textContent = text.eyebrow
    find('h1').textContent = text.title
    find('.start-text .start-body').textContent = text.body
    find('.start-skip').textContent = words.skip
    find('.start-skip').hidden = last
    find('.start-next span').textContent = leaving ? words.opening : last ? words.start : words.next
    find('.start-next').setAttribute('aria-busy', String(leaving))
    root.querySelectorAll('.start-photos img').forEach(function (img, i) {
      if (i === slide && !img.src) img.src = data.photos[i]
      img.className = i === slide ? 'is-on' : ''
    })
    find('.start-dots').setAttribute('aria-label', words.steps)
    root.querySelectorAll('.start-dots button').forEach(function (dot, i) {
      dot.setAttribute('aria-label', words.step.replace('{{n}}', i + 1).replace('{{total}}', 3))
      if (i === slide) dot.setAttribute('aria-current', 'step')
      else dot.removeAttribute('aria-current')
    })
    find('.start-lang').setAttribute('aria-label', words.language)
    root.querySelectorAll('.start-lang button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.lang === lang))
    })
  }
  function show(next) {
    if (next < 0 || next > 2 || leaving) return
    state.slide = slide = next
    draw()
  }
  /** Skip or Get started: the app opens Sign in as soon as it is there. */
  function leave() {
    keep(data.keys.introSeen, '1')
    leaving = true
    draw()
  }

  if (intro) {
    for (var i = 0; i < 3; i++) {
      var dot = document.createElement('button')
      dot.type = 'button'
      dot.onclick = show.bind(null, i)
      find('.start-dots').appendChild(dot)
    }
    data.languages.forEach(function (one) {
      var button = document.createElement('button')
      button.type = 'button'
      button.lang = one.code
      button.textContent = one.code.toUpperCase()
      button.setAttribute('aria-label', one.code.toUpperCase() + ' ' + one.name)
      button.onclick = function () {
        lang = one.code
        keep(data.keys.language, lang)
        draw()
      }
      find('.start-lang').appendChild(button)
    })
    find('.start-skip').onclick = leave
    find('.start-next').onclick = function () {
      if (slide === 2) leave()
      else show(slide + 1)
    }
    var from = null
    root.addEventListener('touchstart', function (event) {
      from = event.touches[0]
    })
    root.addEventListener('touchend', function (event) {
      var to = event.changedTouches[0]
      if (!from || !to) return
      var dx = to.clientX - from.clientX
      if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(to.clientY - from.clientY)) {
        show(slide + (dx < 0 ? 1 : -1))
      }
      from = null
    })
    find('.start-intro').hidden = false
  } else {
    find('.start-opening').hidden = false
    if (!isNew) find('.start-opening').className += ' is-late'
    find('.start-again').onclick = function () {
      location.reload()
    }
  }
  draw()
  root.hidden = false

  // The app itself didn't arrive: say so instead of waiting for ever.
  window.addEventListener(
    'error',
    function (event) {
      if (!root.isConnected || !event.target || event.target.tagName !== 'SCRIPT') return
      intro = false
      find('.start-intro').hidden = true
      find('.start-opening').hidden = false
      find('.start-opening').className = 'start-opening'
      draw()
      find('.start-state').textContent = data.texts[lang].failed
      find('.start-again').hidden = false
      find('.start-again').onclick = function () {
        location.reload()
      }
    },
    true,
  )
})()
