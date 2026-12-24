(function () {
  var d = document;
  var t = d.getElementById('today');
  if (t) {
    var now = new Date(), day = now.getDate();
    var sfx = (day % 10 === 1 && day !== 11) ? 'st' : (day % 10 === 2 && day !== 12) ? 'nd' : (day % 10 === 3 && day !== 13) ? 'rd' : 'th';
    t.textContent = now.toLocaleDateString('en-US', { weekday: 'long' }) + ', ' + now.toLocaleDateString('en-US', { month: 'long' }) + ' ' + day + sfx + ', ' + now.getFullYear();
  }
  var open = function (id) { var m = d.getElementById(id); if (m) { m.hidden = false; var i = m.querySelector('input'); if (i) i.focus(); } };
  d.addEventListener('click', function (e) {
    var el = e.target.closest('[data-subscribe],[data-search],[data-close],[data-mode],[data-menu],[data-prev],[data-next],[data-copy]');
    if (!el) { if (e.target.classList && e.target.classList.contains('modal')) e.target.hidden = true; return; }
    if (el.hasAttribute('data-subscribe')) open('subscribe');
    if (el.hasAttribute('data-search')) open('search');
    if (el.hasAttribute('data-close')) el.closest('.modal').hidden = true;
    if (el.hasAttribute('data-menu')) { var o = el.closest('.navrow').classList.toggle('open'); el.setAttribute('aria-expanded', o ? 'true' : 'false'); }
    if (el.hasAttribute('data-mode')) {
      var on = d.documentElement.classList.toggle('dark');
      try { localStorage.setItem('bb-dark', on ? '1' : '0'); } catch (x) {}
    }
    if (el.hasAttribute('data-prev') || el.hasAttribute('data-next')) {
      var s = el.closest('[data-slider]'), slides = s.querySelectorAll('.slide'), i = 0;
      slides.forEach(function (x, n) { if (x.classList.contains('on')) i = n; });
      slides[i].classList.remove('on');
      i = (i + (el.hasAttribute('data-next') ? 1 : slides.length - 1)) % slides.length;
      slides[i].classList.add('on');
    }
    if (el.hasAttribute('data-copy')) {
      navigator.clipboard && navigator.clipboard.writeText(el.getAttribute('data-copy'));
      el.textContent = 'Copied';
    }
  });
  // Report an error
  d.addEventListener('click', function (e) {
    var c = e.target.closest('[data-correction]');
    if (c) { e.preventDefault(); open('correction'); }
    var L = e.target.closest('[data-listen]');
    if (L) {
      var ss = window.speechSynthesis;
      if (!ss) { L.textContent = 'Audio not available'; return; }
      if (ss.speaking) { ss.cancel(); L.textContent = '▶ Listen'; return; }
      var art = L.closest('.single');
      var text = [art.querySelector('h1'), art.querySelector('.dek'), art.querySelector('.keypoints'), art.querySelector('.entry')]
        .filter(Boolean).map(function (n) { return n.innerText; }).join('. ');
      var chunks = text.match(/[^.!?]+[.!?]+|\S[^.!?]*$/g) || [text], k = 0;
      var next = function () {
        if (k >= chunks.length) { L.textContent = '▶ Listen'; return; }
        var u = new SpeechSynthesisUtterance(chunks[k++]); u.rate = 1; u.onend = next; ss.speak(u);
      };
      L.textContent = '■ Stop'; next();
    }
    var A = e.target.closest('[data-ask]');
    if (A && A.tagName === 'BUTTON') {
      var box = d.getElementById('answer'), qq = d.getElementById('q').value.trim();
      if (qq.length < 4) { box.textContent = 'Type a question first, then press Ask the Brief.'; return; }
      box.textContent = 'Looking through the Brief…'; A.disabled = true;
      fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: qq }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j.error) { box.textContent = j.error; return; }
          box.innerHTML = '<p></p>' + (j.links && j.links.length ? '<p class="small">From: ' + j.links.map(function (l) { return '<a href="' + l.url + '">' + l.title.replace(/</g, '&lt;') + '</a>'; }).join(' · ') + '</p>' : '');
          box.firstChild.textContent = j.answer;
        })
        .catch(function () { box.textContent = 'Ask the Brief is not available right now.'; })
        .then(function () { A.disabled = false; });
    }
  });
  var cf = d.getElementById('correction-form');
  if (cf) cf.addEventListener('submit', function (e) {
    e.preventDefault();
    var st = d.getElementById('correction-status'), art = d.querySelector('.single[data-slug]');
    st.textContent = 'Sending…';
    fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: art ? art.getAttribute('data-slug') : location.pathname, message: cf.message.value, contact: cf.contact.value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { st.textContent = j.error || 'Thank you. The editor will look at it.'; if (!j.error) cf.reset(); })
      .catch(function () { st.textContent = 'That did not send. Please try again.'; });
  });
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape') d.querySelectorAll('.modal').forEach(function (m) { m.hidden = true; }); });
  var q = d.getElementById('q'), out = d.getElementById('results'), idx = null;
  if (q) q.addEventListener('input', function () {
    var run = function () {
      var v = q.value.trim().toLowerCase();
      if (!v) { out.innerHTML = ''; return; }
      var hits = idx.filter(function (p) { return (p.t + ' ' + p.c).toLowerCase().indexOf(v) > -1; }).slice(0, 12);
      out.innerHTML = hits.length ? hits.map(function (p) { return '<li><a href="' + p.u + '">' + p.t.replace(/</g, '&lt;') + '</a><br><small>' + p.d + '</small></li>'; }).join('') : '<li>No matches.</li>';
    };
    if (!idx && window.__BB_SEARCH) idx = window.__BB_SEARCH;
    if (idx) return run();
    fetch('/search.json').then(function (r) { return r.json(); }).then(function (j) { idx = j; run(); });
  });
  // Swipe the home slider on phones
  d.querySelectorAll('[data-slider]').forEach(function (s) {
    var x0 = null;
    s.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    s.addEventListener('touchend', function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) < 40) return; var b = s.querySelector(dx < 0 ? '[data-next]' : '[data-prev]'); if (b) b.click();
    }, { passive: true });
  });
})();
