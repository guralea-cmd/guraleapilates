// Builds the static pages of guraleapilates.com from the content in src/content into dist/.
// Articles, testimonials and FAQ come from the JSON files by default, or from Firestore (what the admin panel
// in src/admin edits) when CONTENT_SOURCE=firestore - both give the renderers the same objects, and the
// pages are always pre-rendered HTML.
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const site = JSON.parse(readFileSync(join(src, 'content', 'site.json'), 'utf8'));
let articles = [];
let stopped = null; // set when Firestore content can't be used - then nothing is written to dist/
if (process.env.CONTENT_SOURCE === 'firestore') {
  try {
    const { loadSiteContent } = await import('./firestore-rest.mjs');
    const content = await loadSiteContent();
    for (const [name, list] of Object.entries(content)) {
      // an empty or unreachable database must never empty the live site
      if (!list.length && !process.env.ALLOW_EMPTY) throw new Error(`Firestore returned no ${name} (ALLOW_EMPTY=1 overrides)`);
    }
    articles = content.articles;
    site.testimonials = content.testimonials;
    site.faq = content.faq;
    console.log(`content from Firestore: ${articles.length} articles, ${site.testimonials.length} testimonials, ${site.faq.length} faq`);
  } catch (err) {
    // reported at the end instead of rethrown: exiting on a thrown error right after fetch crashes Node on Windows
    stopped = err;
  }
} else {
  const articlesDir = join(src, 'content', 'articles');
  articles = readdirSync(articlesDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(articlesDir, f), 'utf8')));
}
articles = articles
  .filter((a) => a.published)
  .sort((a, b) => b.date.localeCompare(a.date));

const catLabel = (a) => (site.categories.find((c) => c.slug === a.categorySlug) || {}).label || a.category;
const catsWithArticles = site.categories.filter((c) => articles.some((a) => a.categorySlug === c.slug));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// An image is a file name under `base` (JSON content) or a full URL (uploaded in the admin panel to Firebase Storage).
const imgUrl = (base, file) => (/^https?:\/\//.test(file) ? file : base + file);
const year = new Date().getFullYear();
const pages = [];

const waIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7a11.4 11.4 0 0 1-4.4-3.9c-.3-.5-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .6l-.4.6-.3.4c-.1.1-.2.3-.1.5.2.3.7 1.2 1.5 1.9 1 .9 1.9 1.2 2.2 1.3.2.1.4.1.5-.1l.8-.9c.2-.2.4-.2.6-.1l1.9.9c.2.1.4.2.4.3.1.1.1.6-.1 1.2z"/></svg>';

const fbIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8v3h2.6V21h2.9z"/></svg>';
const igIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 7.3A4.7 4.7 0 1 0 16.7 12 4.7 4.7 0 0 0 12 7.3zm0 7.7a3 3 0 1 1 3-3 3 3 0 0 1-3 3zm6-7.9a1.1 1.1 0 1 1-1.1-1.1A1.1 1.1 0 0 1 18 7.1zM21.9 8.2a5.4 5.4 0 0 0-1.5-3.8 5.4 5.4 0 0 0-3.8-1.5C15.1 2.8 8.9 2.8 7.4 2.9a5.4 5.4 0 0 0-3.8 1.5 5.4 5.4 0 0 0-1.5 3.8c-.1 1.5-.1 7.7 0 9.2a5.4 5.4 0 0 0 1.5 3.8 5.4 5.4 0 0 0 3.8 1.5c1.5.1 7.7.1 9.2 0a5.4 5.4 0 0 0 3.8-1.5 5.4 5.4 0 0 0 1.5-3.8c.1-1.5.1-7.7 0-9.2zm-2.1 10.8a3 3 0 0 1-1.7 1.7c-1.2.5-4 .4-5.3.4s-4.1.1-5.3-.4a3 3 0 0 1-1.7-1.7c-.5-1.2-.4-4-.4-5.3s-.1-4.1.4-5.3a3 3 0 0 1 1.7-1.7c1.2-.5 4-.4 5.3-.4s4.1-.1 5.3.4a3 3 0 0 1 1.7 1.7c.5 1.2.4 4 .4 5.3s.1 4.1-.4 5.3z"/></svg>';

function formHtml(heading = site.form.heading) {
  const f = site.form;
  return `<form class="lead-form" data-lead-form novalidate>
  ${heading ? `<h2 class="form-title">${esc(heading)}</h2>` : ''}
  <label>${esc(f.name)}<input type="text" name="name" autocomplete="name" required></label>
  <label>${esc(f.phone)}<input type="tel" name="phone" autocomplete="tel" inputmode="tel" required></label>
  <button type="submit" class="btn">${esc(f.submit)}</button>
  <p class="form-status" aria-live="polite"></p>
</form>`;
}

function blocksHtml(blocks) {
  return blocks.map((b) => {
    if (b.lines) return `<p>${b.lines.map(esc).join('<br>')}</p>`;
    if (b.h2) return `<h2>${esc(b.h2)}</h2>`;
    if (b.h3) return `<h3>${esc(b.h3)}</h3>`;
    if (b.ul) return `<ul>${b.ul.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
    if (b.p) return `<p>${esc(b.p)}</p>`;
    return '';
  }).join('\n');
}

function articleCard(a, r) {
  return `<article class="card">
  <a href="${r}articles/${a.slug}/"><img src="${esc(imgUrl(`${r}assets/images/`, a.image))}" alt="${esc(a.imageAlt)}" loading="lazy" width="600" height="600"></a>
  <div class="card-body"><a class="tag" href="${r}topics/${a.categorySlug}/">${esc(catLabel(a))}</a><h3><a href="${r}articles/${a.slug}/">${esc(a.title)}</a></h3></div>
</article>`;
}

function add(path, { title, description, body, jsonld = [], form = false, wide = false, ogImage, landing = false }) {
  pages.push({ path, title, description, body, jsonld, form, wide, ogImage, landing });
}

function render({ path, title, description, body, jsonld, form, wide, ogImage, landing }) {
  const depth = path === '' ? 0 : path.split('/').length;
  const r = depth ? '../'.repeat(depth) : './';
  const first = path.split('/')[0];
  const section = first === 'topics' ? 'articles' : first;
  const fullTitle = path === '' ? site.h1 : `${title} | ${site.name}`;
  const nav = site.nav.map((n) => `<li><a href="${r}${n.path ? n.path + '/' : ''}"${n.path === section ? ' aria-current="page"' : ''}>${esc(n.label)}</a></li>`).join('');
  const ld = jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
${site.ga4Id ? `<!-- Google tag (gtag.js) - skipped on ?_scan=1 like guralea.com -->
<script async src="https://www.googletagmanager.com/gtag/js?id=${site.ga4Id}"></script>
<script>
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
if (location.search.indexOf('_scan=1') === -1) {
gtag('config', '${site.ga4Id}');
}
</script>` : ''}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${landing ? `<meta name="robots" content="noindex">
<!-- Meta Pixel: landing page only -->
<script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
if (location.search.indexOf('_scan=1') === -1) { fbq('init', '1002367290734793'); fbq('track', 'PageView'); }
</script>
<!-- Microsoft Clarity (2.11.2026, Leah): session recordings + heatmaps for the landing page, same project as guralea.com -->
<script>
if (location.search.indexOf('_scan=1') === -1) {
(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, "clarity", "script", "yzoiohtbv8");
}
</script>` : `<!-- Microsoft Clarity (29.11.2026, Leah: "להתקין" on every page) -->
<script>
if (location.search.indexOf('_scan=1') === -1) {
(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, "clarity", "script", "yzoiohtbv8");
}
</script>`}
<title>${esc(fullTitle)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
<link rel="canonical" href="${site.baseUrl}/${path ? path + '/' : ''}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:image" content="${ogImage || site.baseUrl + '/assets/images/hero.jpg'}">
<meta property="og:locale" content="he_IL">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Assistant:wght@400;600;700&family=Rubik:wght@500;600;700&display=swap">
<link rel="stylesheet" href="${r}assets/css/site.css${landing ? "?v=8" : ""}">
${ld}
</head>
<body>
<a class="skip" href="#main">דלג לתוכן הראשי</a>
<header class="top">
  <div class="wrap top-inner">
    <a class="logo" href="${r}">לאה גורא<span>פילאטיס מכשירים${landing ? " ברמלה" : ""}</span></a>
    ${landing ? '' : `<button class="menu-btn" aria-expanded="false" aria-controls="nav" aria-label="תפריט"><span></span><span></span><span></span></button>
    <nav id="nav" class="nav" aria-label="ניווט ראשי"><ul>${nav}</ul></nav>`}
${landing ? '' : `<div class="top-links">
      <a class="pill-link" href="${site.community.url}" target="_blank" rel="noopener">${esc(site.community.name)}</a>
      <a class="icon-link" href="${site.facebookUrl}" target="_blank" rel="noopener" aria-label="פייסבוק - לאה גורא פילאטיס מכשירים ברמלה">${fbIcon}</a>
      <a class="icon-link" href="${site.instagramUrl}" target="_blank" rel="noopener" aria-label="אינסטגרם - lea_gura_pilates">${igIcon}</a>
    </div>`}
  </div>
</header>
<main id="main" class="${wide ? '' : 'wrap narrow'}">
${body(r)}
</main>
<footer class="foot">
  <div class="wrap foot-inner">
    <p>© ${year} לאה גורא | כל הזכויות שמורות</p>
    <p class="foot-links"><a href="${r}accessibility/">הצהרת נגישות</a> <a href="${site.facebookUrl}" target="_blank" rel="noopener">${fbIcon}עקבו אחרינו בפייסבוק - הסטודיו</a> <a href="${site.instagramUrl}" target="_blank" rel="noopener">${igIcon}עקבו אחרינו באינסטגרם - הסטודיו</a></p>
    ${landing ? '' : `<p class="foot-links"><a href="${site.community.url}" target="_blank" rel="noopener">${esc(site.community.name)}</a> <a href="${site.community.facebookUrl}" target="_blank" rel="noopener">${fbIcon}עקבו אחרינו בפייסבוק - ${esc(site.community.name)}</a> <a href="${site.community.instagramUrl}" target="_blank" rel="noopener">${igIcon}עקבו אחרינו באינסטגרם - ${esc(site.community.name)}</a></p>`}
  </div>
</footer>
${landing ? '' : `<a class="wa" href="${site.whatsappUrl}" target="_blank" rel="noopener" aria-label="וואטסאפ ${site.phoneDisplay}">${waIcon}<span>${site.phoneDisplay}</span></a>`}
<script src="${r}assets/js/site.js" defer></script>
${form ? `<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js" defer></script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js" defer></script>
<script src="${r}assets/js/lead-form.js?v=2" defer></script>` : ''}
</body>
</html>
`;
}

const business = {
  '@context': 'https://schema.org',
  '@type': 'LocalBusiness',
  name: site.name,
  url: site.baseUrl + '/',
  email: site.email,
  telephone: '+972505338620',
  image: site.baseUrl + '/assets/images/hero.jpg',
  address: { '@type': 'PostalAddress', addressLocality: 'רמלה', addressCountry: 'IL' },
  sameAs: [site.facebookUrl, site.instagramUrl]
};

// The weekly main article on the home page (Leah 17.9): the newest article marked "featured".
const featured = articles.find((a) => a.featured);
// its opening - every block before the first sub-heading
const teaserBlocks = (a) => {
  const i = a.blocks.findIndex((b) => b.h2);
  return i === -1 ? a.blocks.slice(0, 3) : a.blocks.slice(0, i);
};

// בית
add('', {
  description: site.description,
  jsonld: [business],
  form: true,
  wide: true,
  body: (r) => `
<section class="hero">
  <div class="hero-band">
    <h1>${esc(site.h1)}</h1>
    <a class="hero-phone" href="${site.whatsappUrl}" target="_blank" rel="noopener">${waIcon}<span>${site.phoneDisplay}</span></a>
  </div>
  <img src="${r}assets/images/hero.jpg" alt="לאה גורא בתרגיל על מיטת רפורמר בסטודיו" width="1920" height="897" fetchpriority="high">
</section>
${featured ? `<div class="wrap home-feature">
  <article class="feature">
    <a class="tag" href="${r}topics/${featured.categorySlug}/">${esc(catLabel(featured))}</a>
    <h2><a href="${r}articles/${featured.slug}/">${esc(featured.title)}</a></h2>
    <a href="${r}articles/${featured.slug}/"><img class="feature-img" src="${esc(imgUrl(`${r}assets/images/`, featured.image))}" alt="${esc(featured.imageAlt)}" width="1080" height="1080"></a>
    ${blocksHtml(teaserBlocks(featured))}
    <a class="btn read-more" href="${r}articles/${featured.slug}/">${esc(site.readMore)}</a>
  </article>
  <aside class="feature-side">
    <section class="panel">${formHtml()}</section>
    <a class="side-wa" href="${site.whatsappUrl}" target="_blank" rel="noopener">${waIcon}<span>${site.phoneDisplay}</span></a>
  </aside>
</div>` : `<div class="wrap narrow home">
  <section class="panel">${formHtml()}</section>
</div>`}
${homeSections(r)}`
});

// Home sections under the weekly article (3.10.2026) - only existing site content; each heading = the nav label and links to its page.
function homeSections(r) {
  const label = (path) => esc((site.nav.find((n) => n.path === path) || {}).label || '');
  const more = articles.filter((a) => a !== featured).slice(0, 3);
  return `
<section class="home-sec soft">
  <div class="wrap about-teaser">
    <img src="${r}assets/images/${aboutVideo ? aboutVideo.poster : 'leah.jpg'}" alt="לאה גורא" loading="lazy">
    <div>
      <h2><a href="${r}about/">${label('about')}</a></h2>
      <p>${esc((site.about.paragraphs[0].match(/[^.]+\./g) || []).slice(0, 3).join('').trim())}</p>
    </div>
  </div>
</section>
<section class="home-sec">
  <div class="wrap">
    <h2><a href="${r}studio/">${label('studio')}</a></h2>
    <p>${esc(site.about.paragraphs[site.about.paragraphs.length - 1])}</p>
    <ul class="pills">${site.suitable.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <p class="muted">${esc(site.suitableNote)}</p>
    <p>${esc(site.studio.intro)}</p>
    <div class="home-gallery">${['studio-reformer-room.jpg', 'studio-chairs-balls-group.jpg', 'studio-reformer-action.jpg', 'studio-chairs-standing-group.jpg'].map((f) => site.studio.images.find((i) => i.file === f)).filter(Boolean).map((i) => `<a href="${r}studio/"><img src="${r}assets/images/studio/${i.file}" alt="${esc(i.alt)}" loading="lazy"></a>`).join('')}</div>
  </div>
</section>
<section class="home-sec soft">
  <div class="wrap">
    <h2><a href="${r}testimonials/">${label('testimonials')}</a></h2>
    <div class="home-shots">${site.testimonials.slice(0, 4).map((t) => `<figure class="shot"><img src="${esc(imgUrl(`${r}assets/images/testimonials/`, t.file))}" alt="${esc(t.alt)}" loading="lazy">${t.caption ? `<figcaption>${esc(t.caption)}</figcaption>` : ''}</figure>`).join('')}</div>
  </div>
</section>
${more.length ? `<section class="home-sec">
  <div class="wrap">
    <h2><a href="${r}articles/">${label('articles')}</a></h2>
    <div class="cards">${more.map((a) => articleCard(a, r)).join('')}</div>
  </div>
</section>` : ''}`;
}

// מאמרים וטיפים
add('articles', {
  title: 'מאמרים וטיפים',
  wide: true,
  body: (r) => `
<div class="wrap">
  <h1>מאמרים וטיפים</h1>
  <ul class="chips">${catsWithArticles.map((c) => `<li><a href="${r}topics/${c.slug}/">${esc(c.label)}</a></li>`).join('')}</ul>
  <ul class="article-list" id="article-list">${site.categories.flatMap((c) => articles.filter((a) => a.categorySlug === c.slug)).map((a) => `<li data-slug="${a.slug}"><a href="${r}articles/${a.slug}/"><img src="${esc(imgUrl(`${r}assets/images/`, a.image))}" alt="" loading="lazy" width="96" height="96"><span><span class="tag">${esc(catLabel(a))}</span><strong>${esc(a.title)}</strong></span></a></li>`).join('')}</ul>
</div>
<script>
// Instagram bio link lands here: move the articles of the 3 latest tip posts (07:30/12:30/19:30 cycle from 2.10.2026) to the top, newest first.
(function () {
  var ORDER = ${JSON.stringify(site.tipCycle || [])};
  if (!ORDER.length) return;
  var SLOTS = ['07:30', '12:30', '19:30'], now = Date.now(), n = -1;
  for (var i = 0; i < 3 * 400; i++) {
    var d = new Date(Date.UTC(2026, 9, 2 + Math.floor(i / 3))).toISOString().slice(0, 10);
    var off = d >= '2026-10-25' && d < '2027-03-26' ? '+02:00' : '+03:00';
    if (new Date(d + 'T' + SLOTS[i % 3] + ':00' + off).getTime() > now) break;
    n = i;
  }
  if (n < 0) return;
  var list = document.getElementById('article-list');
  for (var k = Math.max(0, n - 2); k <= n; k++) {
    var li = list.querySelector('li[data-slug="' + ORDER[k % ORDER.length] + '"]');
    if (li) list.insertBefore(li, list.firstChild);
  }
})();
</script>`
});

for (const c of catsWithArticles) {
  add(`topics/${c.slug}`, {
    title: c.label,
    wide: true,
    body: (r) => `
<div class="wrap">
  <h1>${esc(c.label)}</h1>
  <ul class="chips">${catsWithArticles.map((x) => `<li><a href="${r}topics/${x.slug}/"${x.slug === c.slug ? ' aria-current="page"' : ''}>${esc(x.label)}</a></li>`).join('')}</ul>
  <div class="cards">${articles.filter((a) => a.categorySlug === c.slug).map((a) => articleCard(a, r)).join('')}</div>
</div>`
  });
}

for (const a of articles) {
  add(`articles/${a.slug}`, {
    title: a.title,
    ogImage: imgUrl(`${site.baseUrl}/assets/images/`, a.image),
    description: a.blocks.find((b) => b.lines)?.lines.join(' '),
    form: true,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Article', headline: a.title, datePublished: a.date, image: imgUrl(`${site.baseUrl}/assets/images/`, a.image), author: { '@type': 'Person', name: 'לאה גורא' }, publisher: { '@type': 'Organization', name: site.name } }],
    body: (r) => `
<article class="article">
  <a class="tag" href="${r}topics/${a.categorySlug}/">${esc(catLabel(a))}</a>
  <h1>${esc(a.title)}</h1>
  <img class="article-img" src="${esc(imgUrl(`${r}assets/images/`, a.image))}" alt="${esc(a.imageAlt)}">
  ${blocksHtml(a.blocks)}
  <p class="cta">${esc(a.cta)}</p>
  <section class="panel">${formHtml('')}</section>
</article>`
  });
}

// קצת עליי - text and video side by side on wide screens, stacked on phones
const aboutVideo = site.about.video;
add('about', {
  title: 'קצת עליי',
  wide: true,
  body: (r) => `
<div class="wrap">
  <h1>קצת עליי</h1>
  <div class="about-grid">
    <div class="about-text">
${site.about.image ? `<img class="portrait" src="${r}assets/images/${site.about.image}" alt="לאה גורא">` : ''}
${site.about.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('\n')}
    </div>
${aboutVideo ? `    <div class="about-video"><video controls preload="metadata" playsinline poster="${r}assets/images/${aboutVideo.poster}" width="${aboutVideo.width}" height="${aboutVideo.height}"><source src="${r}assets/videos/${aboutVideo.file}" type="video/mp4"></video></div>` : ''}
  </div>
</div>`
});

// הסטודיו
add('studio', {
  title: 'הסטודיו',
  wide: true,
  body: (r) => `
<div class="wrap">
  <h1>הסטודיו</h1>
  <p>${esc(site.studio.intro)}</p>
  <div class="gallery">${site.studio.images.map((i) => `<img src="${r}assets/images/studio/${i.file}" alt="${esc(i.alt)}" loading="lazy">`).join('')}</div>
</div>`
});

// המלצות
add('testimonials', {
  title: 'המלצות',
  body: (r) => `
<h1>המלצות</h1>
<div class="shots">${site.testimonials.map((t) => `<figure class="shot"><img src="${esc(imgUrl(`${r}assets/images/testimonials/`, t.file))}" alt="${esc(t.alt)}" loading="lazy">${t.caption ? `<figcaption>${esc(t.caption)}</figcaption>` : ''}</figure>`).join('')}</div>`
});

// שאלות ותשובות
add('faq', {
  title: 'שאלות ותשובות',
  jsonld: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: site.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }],
  body: () => `
<h1>שאלות ותשובות</h1>
<dl class="faq">${site.faq.map((f) => `<div><dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd></div>`).join('')}</dl>`
});

// יצירת קשר
add('contact', {
  title: 'יצירת קשר',
  form: true,
  body: () => `
<h1>יצירת קשר</h1>
<ul class="contact">
  <li>${esc(site.area)}</li>
  <li><a href="${site.whatsappUrl}" target="_blank" rel="noopener"><strong>${site.phoneDisplay}</strong></a> · ${esc(site.whatsappNote)}</li>
  <li><a href="mailto:${site.email}">${site.email}</a></li>
</ul>
<section class="panel">${formHtml()}</section>`
});

// הצהרת נגישות
// Permanent landing page for paid ads (Leah 31.10.2026). No menu and no WhatsApp button: the one action is the form. noindex: ads only.
const landingList = ['החלפת מפרק ירך וברך', 'פיברומיאלגיה', 'פריצות דיסק ובלט', 'כאבי גב', 'צפיפות עצם', 'עקמת', 'דלקות מפרקים', 'קושי בשיווי משקל', 'כתף קפואה'];
add('pilates-ramla', {
  title: 'פילאטיס מכשירים ברמלה',
  description: 'פילאטיס מכשירים ברמלה עם לאה גורא - שיקום, עיצוב וחיטוב הגוף.',
  form: true,
  landing: true,
  body: (r) => `<div class="lp">
  <h1>החיים קצרים מדי בשביל שתסבלי</h1>
  <p class="lp-area">${esc(site.area)}</p>
  <div class="lp-me"><img src="${r}assets/images/leah-landing-2026-11-11.jpg" alt="לאה גורא" width="84" height="84"><p><strong>אני לאה גורא, בת 72.</strong> בגיל 45 עברתי ניתוח לב פתוח ואירוע מוחי והייתי משותקת בחצי גוף. היום אני מאמנת כושר, מאמנת פילאטיס ומנטורית לחוסן מנטלי.<span class="lp-cert">מוסמכת לשיקום סב אקוטי, משנת 2014.</span></p></div>
  <h2>למי זה מתאים</h2>
  <p class="lp-what">לכל מי שאף פעם לא התאמנה ולא זזה, ולכל מי שרוצה לחזק את השרירים, לרדת באחוזי שומן, להגמיש את הגוף ולהעלים את הכאבים.</p>
  <p class="lp-what lp-also">ובנוסף, גם לכל מי שמתמודדת עם:</p>
  <ul class="pills lp-cols">${landingList.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
  <p class="muted">${esc(site.suitableNote)}</p>
  <section class="panel">${formHtml('לתיאום שיעור היכרות השאירי פרטים')}</section>
</div>`
});

add('accessibility', {
  title: 'הצהרת נגישות',
  body: () => `
<h1>הצהרת נגישות</h1>
${site.accessibility.map((b) => (b.h2 ? `<h2>${esc(b.h2)}</h2>` : `<p>${esc(b.p)}</p>`)).join('\n')}`
});

if (stopped) {
  console.error(`build stopped, dist/ left as it was: ${stopped.message}`);
  process.exitCode = 1;
} else {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  cpSync(join(src, 'assets'), join(dist, 'assets'), { recursive: true });
  for (const p of pages) {
    const dir = join(dist, p.path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), render(p), 'utf8');
  }
  writeFileSync(join(dist, '.nojekyll'), '');
  writeFileSync(join(dist, 'CNAME'), 'guraleapilates.com\n');
  writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.baseUrl}/sitemap.xml\n`);
  writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.filter((p) => !p.landing).map((p) => `  <url><loc>${site.baseUrl}/${p.path ? p.path + '/' : ''}</loc></url>`).join('\n')}\n</urlset>\n`);
  console.log(`built ${pages.length} pages -> dist/`);
}
