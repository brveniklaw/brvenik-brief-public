// The page shown while there is no newsroom data yet: it draws the Brief in the
// reader's browser straight from the WordPress site (the earlier preview mode).
export const shellHtml = (cfg) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${cfg.name} – ${cfg.tagline}</title><meta name="robots" content="noindex,nofollow">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Oswald:wght@400;500;700&family=PT+Serif:wght@400;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css"><script>try{if(localStorage.getItem('bb-dark')==='1')document.documentElement.classList.add('dark')}catch(e){}</script></head>
<body><div class="site-header"><div class="wrap brand"><div class="logo"><a href="/">${cfg.name}</a></div><div class="tagline">${cfg.tagline}</div></div></div><p class="wrap empty" id="bb-status" style="padding:40px 15px">Loading the Brief…</p><script type="module" src="/assets/app.mjs"></script></body></html>`;
