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
    if (el.hasAttribute('data-menu')) el.closest('.navrow').classList.toggle('open');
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
})();
