/* ============================================================
   SANCHEZ — логика визитки
   Данные выпусков вшиты в файл (сайт работает без сети),
   а при загрузке страница пробует подтянуть свежий RSS канала.
   ============================================================ */
(function () {
  'use strict';

  var CHANNEL_ID = 'UCW9W8Z99hXkEqMOvKfvpyXQ';
  var UPLOADS    = 'UU' + CHANNEL_ID.slice(2);          // плейлист «все загрузки», новое — первым
  var TWITCH     = 'masonfreak77';

  var ARCHIVE_MAX = 9;
  var STRIP_MAX   = 8;
  var SEO_MAX     = 12;
  var SEEN_MAX    = 80;
  var FEED_TIMEOUT = 6000;

  /* Кадры превью при наведении. Без префикса hq YouTube отдаёт 120×90 —
     на обложке в 480 px это заметное мыло. */
  var PREVIEW_FRAMES  = 3;
  var PREVIEW_QUALITY = 'hq';

  /* Лента приходит от посредников, которых мы не контролируем, а id и дата
     попадают в разметку. В VIDEOS пускаем только то, что имеет на это право. */
  var VIDEO_ID_RE = /^[\w-]{11}$/;
  var ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  /* Необязательный ключ YouTube Data API. Если вписать — список и просмотры
     берутся напрямую у YouTube, без посредников. Как получить — в README. */
  var YT_KEY = '';

  /* Слепок ленты канала на момент сборки — запасной вариант. */
  var VIDEOS = [
    { id: 'HGW_kYJ2VRQ', date: '2026-08-23', views: 1197, title: 'ДУШНЫЙ ПРОКУРОР ПЕРЕИГРАЛ САМОУВЕРЕННОГО АДВОКАТА в GTA 5 RP' },
    { id: 'xURWTM_dYKg', date: '2026-08-16', views: 1297, title: 'РАЗВЯЗАЛ КОНФЛИКТ ПРОТИВ САМОЙ МЕРЗКОЙ СЕМЬИ в GTA 5 RP' },
    { id: '7U4r-X4gYLQ', date: '2026-08-09', views: 2175, title: 'ДИРЕКТОР FIB ПЕРЕИГРАЛ ДУШНИЛ С РУЧНЫМ СУДЬЕЙ в GTA 5 RP' },
    { id: 'GIqlaeTqAsg', date: '2026-08-03', views: 2456, title: 'ВСТАЛ НА ЛИДЕРКУ БЕЗ ЗНАНИЙ И СОСТАВА! МЕНЯ ХОТЯТ СНЯТЬ В GTA 5 RP' },
    { id: 'FEd-tb7tl-0', date: '2026-07-26', views: 2896, title: 'САМОУВЕРЕННЫЕ ДУШНИЛЫ ПЫТАЮТСЯ ПЕРЕИГРАТЬ ПРОКУРОРА в GTA 5 RP' },
    { id: 'pJRMbb-KiT0', date: '2026-07-20', views: 940,  title: 'КОНФЛИКТ ПРОТИВ БЫДЛО НЕПРИКОСОВ С РУЧНЫМ АДМИНОМ в GTA 5 RP' },
    { id: 'ceyVtsddrko', date: '2026-07-12', views: 2385, title: 'МЕДИА ФРИКИ ВЗЯЛИ НА СЕБЯ СЛИШКОМ МНОГО И БЫЛИ НАКАЗАНЫ в GTA 5 RP' },
    { id: 'isyo3y4uLkA', date: '2026-07-05', views: 1667, title: 'ГОСНИКИ КЛОУНЫ ПЫТАЮТСЯ ПЕРЕИГРАТЬ ДУШНОГО ПРОКУРОРА в GTA 5 RP' },
    { id: 'A__Zet2N8iw', date: '2026-06-28', views: 2997, title: 'БЫДЛО ГЕН ПРОКУРОР НЕ ВЫВЕЗ ПОСЛЕДСТВИЙ И БЫЛ УВОЛЕН С ПОЗОРОМ в GTA 5 RP' },
    { id: 'PUwOKlvQbA4', date: '2026-06-21', views: 1526, title: 'МЕДИА ПРОКУРОР ПРОТИВ ЛИЦЕМЕРНЫХ ГОСНИКОВ в GTA 5 RP' },
    { id: 'VOTwLr-nj7M', date: '2026-06-14', views: 2803, title: 'ГЕНЕРАЛЬНЫЙ ПРОКУРОР НАКАЗАЛ ФРАКЦИЮ ДУШНИЛ в GTA 5 RP' },
    { id: '505XM0iblGI', date: '2026-06-08', views: 931,  title: '24 ЧАСА ОХОТИЛСЯ НА САМЫХ АГРЕССИВНЫХ СТРИМЕРОВ в GTA 5 RP' },
    { id: '0N0QNUmGAe8', date: '2026-05-31', views: 1193, title: 'КОНФЛИКТ С САМОЙ БОЛЬШОЙ БАНДОЙ НОНРП ГОСНИКОВ в GTA 5 RP' },
    { id: 'mVhBTLVTmcA', date: '2026-05-24', views: 961,  title: 'ДУШНЫЙ АДВОКАТ ПЕРЕИГРАЛ ГОСНИКОВ НЕ ЗНАЯ ЗАКОН в GTA 5 RP' },
    { id: '8_j7ooaqnwA', date: '2026-05-17', views: 2129, title: 'УСТРОИЛ МЕЖФРАК ПРОТИВ ЦЕЛОЙ ФРАКЦИИ НЫТИКОВ в GTA 5 RP' }
  ];

  /* ── мелочи ───────────────────────────────────────────── */
  var $  = function (s, r) { return (r || document).querySelector(s); };
  var nf = new Intl.NumberFormat('ru-RU');
  var CALM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;






  /* ── момент входа ─────────────────────────────────────── */
  /* Перелив в цвет у страницы один, и играть ему за чёрным экраном
     незачем. Кто ждёт настоящего входа — записывается сюда; шлюз,
     снимаясь, всех и будит. Если шлюза нет, вход открывается сразу
     после сборки страницы. */
  var ENTRY = {
    held: false, done: false, q: [],
    hold: function () { this.held = true; },
    on:   function (fn) { if (this.done) fn(); else this.q.push(fn); },
    open: function () {
      if (this.done) return;
      this.done = true;
      var q = this.q; this.q = [];
      for (var i = 0; i < q.length; i++) q[i]();
    }
  };

  function ruDate(iso) {
    var p = String(iso).slice(0, 10).split('-');
    return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : iso;
  }
  /* «3 дня назад» — сколько прошло с выхода выпуска. */
  function plural(n, one, few, many) {
    var a = n % 100, b = n % 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    if (b >= 2 && b <= 4) return few;
    return many;
  }
  function ago(iso) {
    var t = Date.parse(String(iso).slice(0, 10) + 'T12:00:00Z');
    if (isNaN(t)) return '—';
    var d = Math.floor((Date.now() - t) / 86400000);
    if (d <= 0) return 'сегодня';
    if (d === 1) return 'вчера';
    if (d < 7)   return d + ' ' + plural(d, 'день', 'дня', 'дней') + ' назад';
    if (d < 31)  { var w = Math.floor(d / 7); return w + ' ' + plural(w, 'неделю', 'недели', 'недель') + ' назад'; }
    if (d < 365) { var m = Math.floor(d / 30); return m + ' ' + plural(m, 'месяц', 'месяца', 'месяцев') + ' назад'; }
    var y = Math.floor(d / 365);
    return y + ' ' + plural(y, 'год', 'года', 'лет') + ' назад';
  }

  function thumb(id, big) {
    return 'https://i.ytimg.com/vi/' + id + '/' + (big ? 'maxresdefault' : 'hqdefault') + '.jpg';
  }
  /* YouTube отдаёт три кадра из середины ролика — 1.jpg, 2.jpg, 3.jpg. */
  function frame(id, k) {
    return 'https://i.ytimg.com/vi/' + id + '/' + PREVIEW_QUALITY + k + '.jpg';
  }
  function two(x) { return ('0' + x).slice(-2); }

  /* ── счётчик abacus: заходы и клики по одной и той же схеме ── */
  /* Название счётчика. Меняешь его — отсчёт начинается с нуля. */
  var AB_NS  = 'sanchez-gta5rp-2026';
  var AB_API = 'https://abacus.jasoncameron.dev/';

  function abacus(verb, key) {
    return fetch(AB_API + verb + '/' + AB_NS + '/' + key, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  /* Событие считаем один раз за посещение — иначе цифра врёт. */
  function once(key) {
    try {
      if (sessionStorage.getItem('snz-hit-' + key) === '1') return;
      sessionStorage.setItem('snz-hit-' + key, '1');
    } catch (e) {}
    abacus('hit', key);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Единственная дверь, через которую сетевая лента попадает в VIDEOS. */
  function sanitizeFeed(items) {
    var out = [];
    for (var i = 0; items && i < items.length; i++) {
      var v = items[i];
      if (!v) continue;
      /* Приводим к строке один раз: проверять одно значение, а сохранять
         результат повторного вызова — значит проверять не то, что уйдёт в разметку. */
      var id = String(v.id), date = String(v.date), views = parseInt(v.views, 10);
      if (!VIDEO_ID_RE.test(id)) continue;
      out.push({
        id: id,
        title: v.title == null ? '' : String(v.title),
        date: ISO_DATE_RE.test(date) ? date : '',
        views: views >= 0 ? views : null
      });
    }
    return out;
  }

  /* Пока сверху стоит заслонка входа или модальное окно, остальная страница
     не должна ловить ни фокус, ни скринридер. */
  var SEAL_REGIONS = '.skip, .nav, main, .foot, .hud, .dock';
  var CAN_INERT = 'inert' in HTMLElement.prototype;
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), ' +
                  'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function seal(on) {
    Array.prototype.forEach.call(document.querySelectorAll(SEAL_REGIONS), function (el) {
      if (CAN_INERT) el.inert = on;
      else if (on) el.setAttribute('aria-hidden', 'true');
      else el.removeAttribute('aria-hidden');
    });
  }

  /* ── последнее видео ──────────────────────────────────── */
  function paintLatest() {
    var v = VIDEOS[0];
    if (!v) return;
    var img = $('#liteImg');
    if (img) {
      img.src = thumb(v.id, true);
      img.onerror = function () { this.onerror = null; this.src = thumb(v.id, false); };
    }
    $('#fTitle').textContent = v.title;
    $('#fDate').textContent  = ruDate(v.date);
    $('#fAgo').textContent   = ago(v.date);
    $('#fLink').href = 'https://www.youtube.com/watch?v=' + v.id;

    /* Просмотры знает не каждый источник — строку без числа не показываем
       и обязательно чистим: иначе рядом с новым выпуском осталась бы
       цифра от предыдущего. */
    var row = $('#fViewsRow'), has = v.views != null;
    if (row) {
      row.hidden = !has;
      $('#fViews').textContent = has ? nf.format(v.views) : '';
    }
    var lite = $('#lite');
    if (lite) {
      lite.setAttribute('aria-label', 'Смотреть: ' + v.title);
      if (!lite.__seen) {
        lite.__seen = true;
        lite.addEventListener('click', function () { seenAdd(VIDEOS[0] && VIDEOS[0].id); });
      }
    }
  }

  /* Плеер грузится по клику: страница остаётся лёгкой,
     а плейлист загрузок всегда начинается со свежего выпуска.

     На file:// YouTube отдаёт «Error 153» — у страницы нет источника,
     которому можно доверять. Тогда просто открываем видео на YouTube. */
  var LOCAL = location.protocol === 'file:';

  function wirePlayer() {
    var lite = $('#lite');
    if (!lite) return;

    if (LOCAL) {
      lite.setAttribute('aria-label', 'Открыть последнее видео на YouTube');
      lite.addEventListener('click', function () {
        window.open($('#fLink').href, '_blank', 'noopener');
      });
      return;
    }

    lite.addEventListener('click', function () {
      var f = document.createElement('iframe');
      /* videoseries?list=... YouTube отдаёт в заниженном качестве — плеер
         выбирает поток до того, как узнает свой размер. Поэтому явно
         называем ролик, список оставляем следом, и просим HD. */
      var first = (VIDEOS[0] && VIDEOS[0].id) || '';
      f.src = 'https://www.youtube-nocookie.com/embed/' +
              (first ? first + '?' : 'videoseries?') +
              'list=' + UPLOADS +
              '&autoplay=1&rel=0&modestbranding=1';
      f.width = 1920; f.height = 1080;   /* размер до вёрстки — по нему плеер и берёт поток */
      f.title = 'Последнее видео Sanchez';
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share';
      f.setAttribute('allowfullscreen', '');
      f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      $('#player').innerHTML = '';
      $('#player').appendChild(f);
    });
  }

  /* ── архив ────────────────────────────────────────────── */
  function paintArchive() {
    var box = $('#grid');
    if (!box) return;
    box.innerHTML = VIDEOS.slice(1, 1 + ARCHIVE_MAX).map(function (v) {
      return '<a class="vid" data-id="' + esc(v.id) + '" href="https://www.youtube.com/watch?v=' + esc(v.id) + '" target="_blank" rel="noopener">' +
               '<span class="vid__thumb">' +
                 '<img src="' + esc(thumb(v.id, false)) + '" alt="" loading="lazy" decoding="async" width="480" height="360">' +
                 '<span class="vid__n">' + esc(ruDate(v.date)) + '</span>' +
                 '<span class="vid__seen" aria-hidden="true">\u2713 \u0441\u043c\u043e\u0442\u0440\u0435\u043b</span>' +
               '</span>' +
               '<h3 class="vid__t">' + esc(v.title) + '</h3>' +
               (v.views == null ? '' : '<p class="vid__m"><span>' + nf.format(v.views) + ' просмотров</span></p>') +
             '</a>';
    }).join('');

    /* Перерисовали список — заново вешаем отметки и превью. */
    paintSeen();
    wirePreview(box);
    seo();

    if (!box.__wired) {
      box.__wired = true;
      box.addEventListener('click', function (e) {
        var a = e.target.closest ? e.target.closest('.vid') : null;
        if (a) seenAdd(a.getAttribute('data-id'));
      });
    }
  }

  /* ── бегущая строка из настоящих названий ─────────────── */
  function paintStrip() {
    var box = $('#strip');
    if (!box) return;
    var line = VIDEOS.slice(0, STRIP_MAX).map(function (v) {
      return '<span>' + esc(v.title) + '</span>';
    }).join('');
    box.innerHTML = line + line;               // две копии — для бесшовной петли

    /* Анимация стартует раньше, чем в полосу попадает текст, и её шаг
       (−50 %) считается от ширины, которой ещё нет. Когда названия
       встают на место, ширина меняется — и строка дёргается. Поэтому
       после заполнения перезапускаем цикл и задаём длительность по
       фактической ширине: скорость одинаковая при любых заголовках. */
    if (!CALM) {
      var restart = function () {
        var one = box.scrollWidth / 2;                       // ширина одной копии
        if (one > 0) {
          var sec = Math.max(40, Math.min(140, one / 46));   // ≈46 px/с
          box.style.animationDuration = sec.toFixed(1) + 's';
        }
        box.style.animationName = 'none';
        void box.offsetWidth;                                 // сброс цикла
        box.style.animationName = '';
      };
      restart();
      /* Шрифт приезжает позже разметки и меняет ширину строки — пересчитаем. */
      if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
        document.fonts.ready.then(restart).catch(function () {});
      }
    }
  }

  /* ── статус Twitch ────────────────────────────────────── */
  function twitch() {
    var state = $('#twState'), desc = $('#twDesc');

    function offline(lastTitle) {
      if (state) state.innerHTML = '<i class="dot"></i>оффлайн';
      if (lastTitle && desc) desc.textContent = 'Последний эфир: «' + lastTitle + '»';
    }
    function live(title, viewers) {
      var tail = viewers == null ? 'в эфире' : 'в эфире · ' + nf.format(viewers);
      if (state) { state.classList.add('is-live'); state.innerHTML = '<i class="dot is-live"></i>' + tail; }
      if (desc && title) desc.textContent = 'Сейчас: «' + title + '»';
    }

    var api = function (p) {
      return fetch('https://decapi.me/twitch/' + p + '/' + TWITCH, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .catch(function () { return ''; });
    };

    /* «В эфире» ставим только по явному признаку. Раньше эфиром считалось всё,
       что не похоже на слово offline, — и любой сбой сервиса зажигал красную точку. */
    Promise.all([api('uptime'), api('title'), api('viewercount')]).then(function (r) {
      var up = (r[0] || '').trim();
      var title = (r[1] || '').trim();
      var vc = (r[2] || '').trim();

      var byTime = /\d+\s*(second|minute|hour|day|week|секунд|минут|час|дн|недел)/i.test(up);
      var byViewers = /^\d+$/.test(vc);

      if (byTime || byViewers) live(title, byViewers ? parseInt(vc, 10) : null);
      else offline(title);
    });
  }

  /* ── промокод ─────────────────────────────────────────── */
  /* Копирование одинаково нужно промокоду и нику в подвале. */
  function copyTx(text, ok, fail) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(ok, fail);
      return;
    }
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(); }
    document.body.removeChild(ta);
  }

  /* Кнопка, которая копирует текст и на пару секунд говорит об этом. */
  function wireCopy(btn, act, text, labels, done) {
    if (!btn || !act) return;
    var timer;
    btn.addEventListener('click', function () {
      copyTx(text, function () {
        btn.classList.add('is-done');
        act.textContent = labels[1];
        if (done) done();
        clearTimeout(timer);
        timer = setTimeout(function () {
          btn.classList.remove('is-done');
          act.textContent = labels[0];
        }, 2200);
      }, function () {
        act.textContent = labels[2];
      });
    });
  }

  /* Промокод и кнопка регистрации — один шаг, а не два независимых.
     Скопировал — кнопка становится главной на экране; при следующем
     заходе сайт встречает тем же шагом, на котором человек остановился. */
  var CODE_KEY = 'snz-code';

  function codeTaken(fresh) {
    document.body.classList.add('has-code');
    var nx = $('#promoNext');
    if (nx) {
      nx.hidden = false;
      if (!fresh) nx.textContent = 'Ты остановился на регистрации';
    }
  }

  function promo() {
    wireCopy($('#promo'), $('#promoAct'), 'sanchez',
      ['Копировать', 'Готово', 'Выдели и скопируй'],
      function () {
        codeTaken(true);
        once('code-copy');
        try { localStorage.setItem(CODE_KEY, '1'); } catch (e) {}
      });

    var was = null;
    try { was = localStorage.getItem(CODE_KEY); } catch (e) {}
    if (was === '1') codeTaken(false);
  }

  /* ── что уже смотрел ──────────────────────────────────── */
  /* Личная отметка без всякой регистрации: список id лежит в браузере. */
  var SEEN_KEY = 'snz-seen';

  function seenMap() {
    var raw = '';
    try { raw = localStorage.getItem(SEEN_KEY) || ''; } catch (e) {}
    var m = {}, a = raw.split(',');
    for (var i = 0; i < a.length; i++) if (a[i]) m[a[i]] = 1;
    return m;
  }
  function seenAdd(id) {
    if (!id) return;
    var m = seenMap();
    if (m[id]) return;
    var out = [];
    for (var k in m) out.push(k);
    out.push(id);
    try { localStorage.setItem(SEEN_KEY, out.slice(-SEEN_MAX).join(',')); } catch (e) {}
    paintSeen();
  }
  function paintSeen() {
    var m = seenMap();
    Array.prototype.forEach.call(document.querySelectorAll('.vid'), function (a) {
      a.classList.toggle('is-seen', !!m[a.getAttribute('data-id')]);
    });
  }

  /* ── превью при наведении ─────────────────────────────── */
  /* Три кадра по кругу выглядят как видео-превью и не стоят ни байта
     самого ролика. Только там, где есть настоящее наведение мышью. */
  function wirePreview(box) {
    if (!box || CALM) return;
    if (window.matchMedia && !window.matchMedia('(hover:hover)').matches) return;

    Array.prototype.forEach.call(box.querySelectorAll('.vid'), function (a) {
      var img = a.querySelector('img');
      if (!img) return;
      var id = a.getAttribute('data-id'), base = img.getAttribute('src');
      var timer = 0, i = 0, warm = false;

      a.addEventListener('mouseenter', function () {
        if (!warm) {                                  // кадры подтягиваем один раз
          warm = true;
          for (var k = 1; k <= PREVIEW_FRAMES; k++) { var p = new Image(); p.src = frame(id, k); }
        }
        clearInterval(timer);
        i = 0;
        timer = setInterval(function () {
          i = i % PREVIEW_FRAMES + 1;
          img.src = frame(id, i);
        }, 480);
      });
      a.addEventListener('mouseleave', function () {
        clearInterval(timer);
        img.src = base;
      });
    });
  }

  /* ── микроразметка архива ─────────────────────────────── */
  /* Поисковик видит список выпусков, а не просто набор ссылок. */
  function seo() {
    var old = document.getElementById('ldList');
    if (old) old.parentNode.removeChild(old);

    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.id = 'ldList';
    s.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Архив дел Sanchez',
      itemListElement: VIDEOS.slice(0, SEO_MAX).map(function (v, i) {
        var item = {
          '@type': 'VideoObject',
          name: v.title,
          description: v.title,
          thumbnailUrl: thumb(v.id, false),
          embedUrl: 'https://www.youtube.com/embed/' + v.id,
          url: 'https://www.youtube.com/watch?v=' + v.id
        };
        if (v.date) item.uploadDate = v.date;      // пустая дата ломает разметку
        return { '@type': 'ListItem', position: i + 1, item: item };
      })
    });
    document.head.appendChild(s);
  }

  /* ── частые вопросы для поисковика ────────────────────── */
  /* Текст берём из самой страницы, чтобы разметка и то, что видит
     человек, никогда не разъезжались. */
  function faqSeo() {
    var items = document.querySelectorAll('.faq__i');
    if (!items.length) return;

    var out = [];
    Array.prototype.forEach.call(items, function (d) {
      var q = d.querySelector('summary'), a = d.querySelector('.faq__a');
      if (!q || !a) return;
      out.push({
        '@type': 'Question',
        name: q.textContent.replace(/\s+/g, ' ').trim(),
        acceptedAnswer: {
          '@type': 'Answer',
          text: a.textContent.replace(/\s+/g, ' ').trim()
        }
      });
    });
    if (!out.length) return;

    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.id = 'ldFaq';
    s.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: out
    });
    document.head.appendChild(s);
  }

  /* ── сколько ждать нового дела ────────────────────────── */
  /* Расписание автора, а не посетителя: без фиксированного пояса зритель
     из Владивостока видел бы 18:00 по своим часам. МСК — UTC+3 круглый год.
     weekday: 0 — воскресенье. */
  var DROP = { weekday: 0, hour: 18, tzOffset: 180 };

  function nextDrop(from) {
    var off = DROP.tzOffset * 60000;
    var local = from.getTime() + off;
    var d = new Date(local);
    d.setUTCHours(DROP.hour, 0, 0, 0);
    var add = (DROP.weekday - d.getUTCDay() + 7) % 7;
    if (add === 0 && d.getTime() <= local) add = 7;
    d.setUTCDate(d.getUTCDate() + add);
    return new Date(d.getTime() - off);
  }

  function countdown() {
    var box = $('#next'), out = $('#nextIn');
    if (!box || !out) return;

    var when = nextDrop(new Date());
    box.hidden = false;

    (function tick() {
      var ms = when - Date.now();
      if (ms <= 0) { when = nextDrop(new Date()); ms = when - Date.now(); }
      var s = Math.floor(ms / 1000);
      var dd = Math.floor(s / 86400);
      out.textContent =
        (dd ? dd + ' ' + plural(dd, 'день', 'дня', 'дней') + ' · ' : '') +
        two(Math.floor(s % 86400 / 3600)) + ':' +
        two(Math.floor(s % 3600 / 60)) + ':' + two(s % 60);
      setTimeout(tick, 1000);
    })();
  }

  /* ── липкая плашка промокода ───────────────── */
  /* Промокод всегда в одном клике, на любом экране: плашка
     выезжает, когда герой ушёл с экрана, и убирается в секции «Играть» —
     там тот же код уже стоит крупно. Крестик закрывает её до конца посещения. */
  function dock() {
    var el = $('#dock');
    if (!el) return;

    var hero = document.querySelector('.hero'), play = $('#play');
    var past = false, atPlay = false, gone = false;

    try { gone = sessionStorage.getItem('snz-dock') === 'off'; } catch (e) {}
    if (gone) { el.remove(); return; }

    var show = function () { el.classList.toggle('is-up', past && !atPlay); };

    /* Переводим плашку на следующий шаг, когда код уже скопирован.
       Шаг ровно один: повторный вызов навесил бы второй слушатель. */
    var stepped = false;
    var step = function () {
      if (stepped) return;
      stepped = true;
      var lb = $('#dockLb'), go = $('#dockGo'), reg = $('#reg');
      if (lb) lb.textContent = 'Код у тебя';
      if (go) {
        go.innerHTML = 'Зарегистрироваться <span aria-hidden="true">\u2192</span>';
        if (reg) {
          go.href = reg.href;
          go.target = '_blank';
          go.rel = 'noopener';
          go.addEventListener('click', function () { once('reg-click'); });
        }
      }
    };

    wireCopy($('#dockCode'), $('#dockAct'), 'sanchez',
      ['Копировать', 'Готово', 'Выдели и скопируй'],
      function () {
        codeTaken(true);
        step();
        once('code-copy');
        try { localStorage.setItem(CODE_KEY, '1'); } catch (e) {}
      });

    if (document.body.classList.contains('has-code')) step();

    var x = $('#dockX');
    if (x) x.addEventListener('click', function () {
      el.classList.remove('is-up');
      try { sessionStorage.setItem('snz-dock', 'off'); } catch (e) {}
      setTimeout(function () { el.remove(); }, 500);
    });

    /* Считаем сами, а не наблюдателем: два прямоугольника за кадр стоят
       дешевле, чем кажется, зато состояние всегда верное — в том числе
       после перехода по ссылке-якорю, когда наблюдатель может не сработать. */
    var last = 0;
    var check = function () {
      var vh = window.innerHeight;
      if (hero) {
        var h = hero.getBoundingClientRect();
        past = h.bottom < vh * .55;
      } else { past = true; }
      if (play) {
        var p = play.getBoundingClientRect();
        atPlay = p.top < vh * .85 && p.bottom > 0;
      }
      show();
    };
    /* Придерживаем по времени, а не кадрами: два прямоугольника раз в
       90 мс дешевле кадрового цикла и не зависят от того, рисует ли
       браузер вкладку прямо сейчас. */
    var onScroll = function () {
      var t = Date.now();
      if (t - last < 90) return;
      last = t;
      check();
    };

    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('load', check);
  }

  /* ── что нажимают ─────────────────────────────────────── */
  /* Без этих трёх цифр любое улучшение делается вслепую: сколько людей
     вообще долистало до регистрации и сколько нажало кнопку. */
  function tracks() {
    var reg = $('#reg');
    if (reg) reg.addEventListener('click', function () { once('reg-click'); });

    var sec = $('#play');
    if (sec && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        if (!es[0].isIntersecting) return;
        once('play-seen');
        io.disconnect();
      }, { threshold: .25 });
      io.observe(sec);
    }
  }

  /* Ник для сотрудничества в подвале — копируется одним касанием. */
  function collab() {
    wireCopy($('#collab'), $('#collabAct'), 'sanchez_11',
      ['копировать', 'скопировано', 'выдели и скопируй']);
  }

  /* ── фотографии секций едут медленнее страницы ──── */
  /* Раньше это делал background-attachment:fixed. Выглядело так же, но
     браузер на каждый кадр прокрутки заново рисовал весь слой с фотографией —
     именно оттуда брались рывки. transform браузер отдаёт видеокарте и
     не перерисовывает ничего.

     Положения секций измеряются один раз и при изменении размера окна:
     в обработчике прокрутки ничего не читается из раскладки, иначе тормозить
     будет уже сам параллакс. */
  var SHIFT = 58;                       // на сколько кадр отстаёт от страницы

  function parallax() {
    var els = document.querySelectorAll('.sec__bg');
    if (!els.length || CALM) return;

    var items = [], vh = window.innerHeight, queued = false;

    Array.prototype.forEach.call(els, function (el) {
      items.push({ el: el, sec: el.parentNode, mid: 0 });
    });

    var measure = function () {
      vh = window.innerHeight;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      for (var i = 0; i < items.length; i++) {
        var r = items[i].sec.getBoundingClientRect();
        items[i].mid = r.top + y + r.height / 2;      // центр секции в координатах страницы
      }
    };

    var draw = function () {
      queued = false;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      for (var i = 0; i < items.length; i++) {
        var k = (items[i].mid - y - vh / 2) / vh;     // −1 … 1, когда секция на экране
        if (k < -1.7 || k > 1.7) continue;            // далёкие не трогаем
        items[i].el.style.transform =
          'translate3d(0,' + (k * -SHIFT).toFixed(1) + 'px,0)';
      }
    };

    var onScroll = function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(draw);
    };

    measure();
    draw();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', function () { measure(); onScroll(); });
    window.addEventListener('load', function () { measure(); onScroll(); });
  }

  /* ── появление блоков + липкая шапка ──────────────────── */
  function motion() {
    var nav = $('#nav');
    var onScroll = function () {
      if (nav) nav.classList.toggle('is-stuck', window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    parallax();

    var targets = document.querySelectorAll('.sec__head, .feature, .vid, .card, .play__left, .play__right, .wide');
    if (!('IntersectionObserver' in window)) return;

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });

    Array.prototype.forEach.call(targets, function (el, i) {
      el.setAttribute('data-rev', '');
      el.style.setProperty('--d', Math.min(i % 6, 5) * 60 + 'ms');
      io.observe(el);
    });

    /* Подсветка пункта меню для раздела, который сейчас на экране. */
    var links = document.querySelectorAll('.nav__links a[href^="#"]');
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        Array.prototype.forEach.call(links, function (a) {
          a.classList.toggle('is-here', a.getAttribute('href') === '#' + e.target.id);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });

    Array.prototype.forEach.call(links, function (a) {
      var s = document.querySelector(a.getAttribute('href'));
      if (s) spy.observe(s);
    });
  }

  /* ── свежая лента канала ──────────────────────────────── */
  /* Источники идут по качеству. Побеждает лучший из тех, кто ответил;
     слабый источник не затирает уже показанный сильный.

       3 — YouTube Data API: список и просмотры, нужен ключ
       2 — сырой RSS через прокси: список и просмотры, прокси капризные
       1 — rss2json: список без просмотров, зато отвечает всегда
       0 — слепок в этом файле: только чтобы страница не была пустой

     Любой живой источник отдаёт то, что сейчас на канале: скрытое и удалённое
     из ленты уходит, а с ним — и с сайта. */
  var rank = 0;

  function adopt(items, level) {
    if (level <= rank) return;
    var clean = sanitizeFeed(items);
    if (!clean.length) return;
    rank = level;
    VIDEOS = clean;
    paintLatest(); paintArchive(); paintStrip();
  }

  var FEED = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + CHANNEL_ID;

  function grab(url, kind) {
    var ctl = 'AbortController' in window ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, FEED_TIMEOUT) : 0;
    return fetch(url, ctl ? { signal: ctl.signal, cache: 'no-store' } : { cache: 'no-store' })
      .then(function (r) { return r.ok ? r[kind]() : Promise.reject(r.status); })
      .finally(function () { clearTimeout(timer); });
  }

  /* 3 — напрямую у YouTube */
  function pullApi() {
    if (!YT_KEY) return Promise.reject('нет ключа');
    var base = 'https://www.googleapis.com/youtube/v3/';
    return grab(base + 'playlistItems?part=snippet&maxResults=12&playlistId=' + UPLOADS + '&key=' + YT_KEY, 'json')
      .then(function (d) {
        var items = (d.items || []).map(function (x) {
          return {
            id: x.snippet.resourceId.videoId,
            title: x.snippet.title,
            date: (x.snippet.publishedAt || '').slice(0, 10),
            views: null
          };
        }).filter(function (v) {                       // скрытые и удалённые отсеиваем
          return v.id && !/^(Private|Deleted) video$/.test(v.title);
        });
        if (!items.length) return Promise.reject('пусто');

        return grab(base + 'videos?part=statistics&id=' + items.map(function (v) { return v.id; }).join(',') +
                    '&key=' + YT_KEY, 'json')
          .then(function (s) {
            var by = {};
            (s.items || []).forEach(function (x) { by[x.id] = parseInt(x.statistics.viewCount, 10); });
            items.forEach(function (v) { if (by[v.id] != null) v.views = by[v.id]; });
            return items;
          }, function () { return items; });           // без просмотров тоже сойдёт
      });
  }

  /* 2 — сырой RSS: в нём есть просмотры */
  function pullRaw() {
    var proxies = [
      'https://api.allorigins.win/raw?url=' + encodeURIComponent(FEED),
      'https://corsproxy.io/?url=' + encodeURIComponent(FEED),
      'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(FEED)
    ];
    return proxies.reduce(function (chain, url) {
      return chain.catch(function () { return grab(url, 'text'); });
    }, Promise.reject()).then(function (xml) {
      var doc = new DOMParser().parseFromString(xml, 'text/xml');
      var entries = doc.getElementsByTagName('entry');
      var out = [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var id = e.getElementsByTagName('yt:videoId')[0] || e.getElementsByTagName('videoId')[0];
        var t  = e.getElementsByTagName('title')[0];
        var p  = e.getElementsByTagName('published')[0];
        var st = e.getElementsByTagName('media:statistics')[0] || e.getElementsByTagName('statistics')[0];
        if (!id || !t) continue;
        out.push({
          id: id.textContent,
          title: t.textContent,
          date: p ? p.textContent.slice(0, 10) : '',
          views: st ? parseInt(st.getAttribute('views'), 10) : null
        });
      }
      return out.length ? out : Promise.reject('пусто');
    });
  }

  /* 1 — rss2json: тот же RSS, но с открытым CORS. Просмотры теряются. */
  function pullJson() {
    return grab('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(FEED), 'json')
      .then(function (d) {
        if (d.status !== 'ok') return Promise.reject(d.status);
        var out = (d.items || []).map(function (x) {
          return {
            id: String(x.guid || '').replace('yt:video:', '') || String(x.link || '').split('v=')[1] || '',
            title: x.title,
            date: String(x.pubDate || '').slice(0, 10),
            views: null
          };
        }).filter(function (v) { return v.id; });
        return out.length ? out : Promise.reject('пусто');
      });
  }

  function refresh() {
    var quiet = function () { return null; };
    pullJson().then(function (v) { adopt(v, 1); }, quiet);
    pullRaw().then(function (v) { adopt(v, 2); }, quiet);
    pullApi().then(function (v) { adopt(v, 3); }, quiet);
  }

  /* ── счётчик заходов ──────────────────────────────────── */
  /* Считает abacus.jasoncameron.dev — публичный счётчик без ключей.
     Один заход на вкладку: перезагрузка страницы цифру не накручивает. */
  function counter() {
    var d = new Date();
    var day = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());

    var seen = false;
    try { seen = sessionStorage.getItem('snz-counted') === '1'; } catch (e) {}
    var verb = seen ? 'get' : 'hit';

    var call = function (key) { return abacus(verb, key); };

    /* Ответ без числа равнозначен молчанию: иначе в панель уезжает «NaN». */
    var num = function (r) { return r && typeof r.value === 'number' ? r.value : null; };

    Promise.all([call('visits'), call('d-' + day)]).then(function (r) {
      var total = num(r[0]), today = num(r[1]);
      if (total === null && today === null) {     // сервис молчит — прячем только счётчик
        var stat = document.querySelector('.hud__stat');
        if (stat) stat.remove();
        return;
      }
      if (today !== null) $('#hudToday').textContent = nf.format(today);
      if (total !== null) $('#hudTotal').textContent = nf.format(total);
      try { sessionStorage.setItem('snz-counted', '1'); } catch (e) {}
    }).then(hudUp, hudUp);
  }

  /* Панель выезжает, когда в ней осталось хоть что-то полезное. */
  function hudUp() {
    var hud = $('#hud');
    if (!hud) return;
    if (!hud.children.length) { hud.remove(); return; }
    hud.classList.add('is-up');
  }

  /* ── звук: две дорожки, обе без швов ───────────── */
  /* По сайту фоном идёт первый трек. В секции с роликом он уступает
     место второму — тому самому, под который ролик и смонтирован. Обе
     дорожки крутятся с самого открытия страницы, слышно всегда одну.

     Каждая дорожка держит две копии файла. Пока играет первая, вторая
     ждёт; за секунду до конца они перекрещиваются. Так пропадает пауза,
     которую m4a обязательно вставляет на стыке петли: в файле остаются
     служебная тишина в начале и хвост в конце, а обычный loop честно
     их проигрывает. */
  var AMB = $('#track'), SEC = $('#track2');
  var soundOn = false, inFilm = false;

  var XF   = 1.15;   /* сколько длится перекрёстный переход в петле */
  var TAIL = 0.14;   /* хвост, который не дослушиваем */
  var LERP = 320;    /* за сколько дорожка выходит на свою громкость */

  /* Ползунок отдаёт проценты, ухо слышит квадрат: 35 % — это те самые .12,
     на которых фон был отстроен изначально. */
  var VOLPCT = 35;
  try {
    var saved = localStorage.getItem('snz-vol');
    if (saved !== null && saved !== '') {
      var sn = parseInt(saved, 10);
      if (sn === sn) VOLPCT = Math.max(0, Math.min(100, sn));
    }
  } catch (e) {}
  function gain() { var k = VOLPCT / 100; return k * k; }

  var DECKS = [];

  /* head — с какой секунды начинается дорожка: у второго трека первые
     три секунды пропускаются — и при первом заходе, и на каждом круге. */
  function Deck(el, head) {
    this.head = head || 0;
    this.a    = [el, el.cloneNode(false)];
    this.cur  = 0;
    this.vol  = 0;      /* текущая громкость дорожки */
    this.tgt  = 0;      /* куда она стремится */
    this.on    = false;
    this.roll  = false;  /* идёт ли сейчас перекрёст петли */
    this.rdy   = false;  /* заказана ли вторая копия */
    this.ready = true;   /* можно ли уже грузить и заводить */

    el.parentNode.appendChild(this.a[1]);
    this.a[1].removeAttribute('id');

    var self = this;
    this.a.forEach(function (x, i) {
      x.loop = false;                 /* петлю ведём сами — см. tick */
      /* Вторую копию не тянем сразу: тот, кто зашёл на минуту, не
         должен качать каждый файл дважды. */
      x.preload = i ? 'none' : 'auto';
      x.volume = 0;
      /* У фрагментированного mp4 длина растёт по мере загрузки — запоминаем,
         когда она менялась в последний раз. */
      x.__dt = Date.now();
      x.addEventListener('durationchange', function () { x.__dt = Date.now(); });
      /* Запасной вариант: во вкладке в фоне кадры не идут и перекрёст
         не успевает — тогда просто начинаем сначала. */
      x.addEventListener('ended', function () {
        if (!self.on || self.roll) return;
        try { x.currentTime = self.head; } catch (e) {}
        var p = x.play(); if (p && p.catch) p.catch(function () {});
      });
      /* На место старта встаём, как только браузер узнаёт длину. */
      var seat = function () {
        if (self.head && x.currentTime < self.head) {
          try { x.currentTime = self.head; } catch (e) {}
        }
      };
      if (x.readyState >= 1) seat();
      else x.addEventListener('loadedmetadata', seat, { once: true });
      /* load() здесь не зовём: preload="auto" в разметке уже начал качать
         файл, а load() эту загрузку обрывает и запускает заново. Из-за
         этого дорожка приезжала со второй попытки — отсюда и бралась
         пауза в несколько секунд перед первым звуком. */
    });
    DECKS.push(this);
  }

  /* Дорожка, которую пока не разрешено грузить, не мешает первой. */
  Deck.prototype.wake = function () {
    if (this.ready) return;
    this.ready = true;
    var x = this.a[0];
    x.preload = 'auto';
    if (x.networkState === 0) { try { x.load(); } catch (e) {} }
    if (soundOn) { this.go(); playNow(); }
  };

  Deck.prototype.el   = function () { return this.a[this.cur]; };
  Deck.prototype.time = function () { return this.el().currentTime || 0; };
  Deck.prototype.live = function () { return !this.el().paused; };
  Deck.prototype.mute = function (m) { this.a.forEach(function (x) { x.muted = m; }); };

  /* Поднять вторую копию заранее, чтобы к перекрёсту она была готова. */
  Deck.prototype.arm = function () {
    if (this.rdy) return;
    this.rdy = true;
    var x = this.a[1 - this.cur];
    x.preload = 'auto';
    if (x.networkState === 0) { try { x.load(); } catch (e) {} }
  };

  Deck.prototype.go = function () {
    this.on = true;
    var e = this.el();
    if (this.head && e.readyState >= 1 && e.currentTime < this.head) {
      try { e.currentTime = this.head; } catch (x) {}
    }
    if (!e.paused) return;
    var p = e.play();
    if (p && p.catch) p.catch(function () {});
  };
  Deck.prototype.halt = function () {
    this.on = false; this.roll = false; this.vol = 0; this.tgt = 0;
    this.a.forEach(function (x) { x.pause(); x.volume = 0; });
  };

  Deck.prototype.tick = function (dt) {
    var k = Math.min(1, dt / LERP);
    this.vol += (this.tgt - this.vol) * k;
    if (Math.abs(this.tgt - this.vol) < .0015) this.vol = this.tgt;
    if (!this.on) return;

    var c = this.a[this.cur], nx = this.a[1 - this.cur], d = c.duration;

    /* Длине верим, только когда она устоялась: у mp4 с фрагментами
       браузер сначала называет длиной то, что успел скачать, — и петля
       сработала бы посреди трека. Если не успели — сработает ended. */
    var firm = d && isFinite(d) && d - this.head > XF + 1 &&
               (c.networkState === 1 || Date.now() - (c.__dt || 0) > 2500);

    if (firm) {
      var left = d - TAIL - c.currentTime;
      if (left <= XF + 15) this.arm();          /* вторая копия готовится заранее */
      if (left <= XF && nx.readyState >= 3) {
        if (!this.roll) {
          this.roll = true;
          try { nx.currentTime = this.head; } catch (e) {}
          nx.volume = 0;
          var p = nx.play(); if (p && p.catch) p.catch(function () {});
        }
        var t = Math.max(0, Math.min(1, 1 - left / XF));
        /* равномощный перекрёст: на середине громкость не проваливается */
        c.volume  = this.vol * Math.cos(t * Math.PI / 2);
        nx.volume = this.vol * Math.sin(t * Math.PI / 2);
        if (t >= 1 || c.ended) {
          c.pause();
          try { c.currentTime = this.head; } catch (e) {}
          this.cur  = 1 - this.cur;
          this.roll = false;
          this.rdy  = false;
        }
        return;
      }
    }

    this.roll = false;
    c.volume = this.vol;
    if (!nx.paused) { nx.pause(); nx.volume = 0; }
  };

  var dAmb = AMB ? new Deck(AMB, 0) : null;
  var dSec = SEC ? new Deck(SEC, 3) : null;      /* второй трек идёт с трёх секунд */

  /* Второй трек весит вчетверо больше фонового. Если тянуть оба разом, они
     делят канал с картинками — и фон вступает через несколько секунд после
     захода. Поэтому второй поднимается только когда первый уже пошёл, либо
     когда до его секции остаётся немного, либо просто через четыре секунды. */
  if (dSec) dSec.ready = false;
  function wakeSec() { if (dSec) dSec.wake(); }

  /* Одни часы на обе дорожки: и петля, и переход между ними. */
  (function () {
    var last = 0;
    function frame(ts) {
      var dt = last ? Math.min(120, ts - last) : 16;
      last = ts;
      for (var i = 0; i < DECKS.length; i++) DECKS[i].tick(dt);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })();

  /* Какая дорожка должна звучать прямо сейчас. */
  function current() { return (inFilm && dSec) ? dSec : dAmb; }

  function playNow() {
    if (!soundOn) return;
    var on = current();
    /* Дорожка, которую ещё не разрешали грузить, звучать не может: раньше
       её просто пропускали, второй дорожке ставили ноль — и в секции с
       роликом нажатие на кнопку давало полную тишину. Теперь будим. */
    if (on && !on.ready) { on.wake(); return; }
    DECKS.forEach(function (d) {
      d.tgt = (d === on) ? gain() : 0;
      if (d.ready) d.go();
    });
  }

  /* Где сейчас идёт второй трек — по нему выставляется ролик. */
  function secTime() { return dSec ? dSec.time() : 0; }
  function secLive() { return !!(dSec && dSec.on && dSec.live()); }

  function music() {
    var btn = $('#snd'), tx = $('#sndTx'), sl = $('#vol'), out = $('#volV'), box = $('#volBox');
    if (!AMB || !btn) return;

    /* Ключ сменён намеренно. Прежняя сборка при первом же нажатии на кнопку
       успевала выключить звук и записать 'off' — и дальше страница честно
       молчала при каждом заходе, потому что помнила «человек выключил».
       Со старым ключом это не лечится: значение уже лежит в браузере. */
    var MKEY = 'snz-snd';

    var alive = true;
    /* Браузер разрешает автозапуск только без звука. Пока жеста не было,
       дорожки крутятся немыми: soundOn=true, но слышно ничего. Раньше
       кнопка в этом состоянии писала «Выключить музыку» и по нажатию
       честно всё выключала — человек жал «включить», а получал тишину. */
    var silent = false;
    var armed = false, kick, arm, disarm;

    var dead = function () {
      if (!alive) return;
      alive = false;
      btn.disabled = true;
      tx.textContent = 'Нет трека';
      btn.title = 'Положи файл assets/ambient.m4a рядом с favicon.svg';
      if (box) box.classList.add('is-dead');
      if (sl) sl.disabled = true;
      closeGate();                        /* обещать звук больше нечем */
      console.warn('Не найден assets/ambient.m4a');
    };
    AMB.addEventListener('error', dead);

    /* ── шлюз входа ───────────────────────────────────── */
    var gate = null, entered = false;

    var closeGate = function () {
      ENTRY.open();                       /* странице есть перед кем играть */
      if (!gate) return;
      var g = gate; gate = null;
      seal(false);
      document.body.classList.remove('is-gated');
      g.classList.add('is-off');
      setTimeout(function () {
        if (g.parentNode) g.parentNode.removeChild(g);
      }, CALM ? 0 : 600);
    };

    var openGate = function () {
      if (gate || entered || !alive) return;
      ENTRY.hold();

      gate = document.createElement('div');
      gate.className = 'gate';
      gate.setAttribute('role', 'button');
      gate.setAttribute('tabindex', '0');
      gate.setAttribute('aria-label', 'Войти на сайт — включится музыка');
      gate.innerHTML =
        '<span class="gate__in">' +
          '<span class="gate__t">SANCHEZ</span>' +
          '<span class="gate__rule" aria-hidden="true"></span>' +
          '<span class="gate__d">Нажми <b>в любом месте</b>, чтобы войти</span>' +
          '<span class="gate__snd">' +
            '<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>со звуком' +
          '</span>' +
        '</span>';
      document.body.appendChild(gate);
      document.body.classList.add('is-gated');
      seal(true);
      /* Фокус на экран не переводим: Chrome рисует вокруг него рамку
         как после Tab, а войти и так можно любой клавишей — слушатель
         ниже висит на всём документе. */

      /* Обработчик обязан быть синхронным ответом на жест: уведи снятие
         немоты в setTimeout или в промис — и браузер жест не засчитает. */
      var enter = function (e) {
        /* Сторожим самим экраном, а не флагом звука: браузер мог пустить
           дорожку сам, и тогда `entered` уже true — по старой проверке клик
           уходил вхолостую, а заслонка оставалась висеть. */
        if (!gate) return;
        if (e && e.type === 'keydown') {
          if (e.key === 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
        }
        entered = true;
        document.removeEventListener('keydown', enter);
        if (disarm) disarm();
        closeGate();
        loud();
      };
      gate.addEventListener('click', enter);
      gate.addEventListener('keydown', enter);
      document.addEventListener('keydown', enter);   /* войти можно и с клавиатуры */
    };

    var paint = function () {
      var audible = soundOn && !silent;
      btn.setAttribute('aria-pressed', audible ? 'true' : 'false');
      tx.textContent = audible ? 'Выключить музыку' : 'Включить музыку';
    };

    /* ── ползунок громкости ── */
    if (sl) {
      sl.value = VOLPCT;
      if (out) out.textContent = VOLPCT;
      sl.addEventListener('input', function () {
        VOLPCT = Math.max(0, Math.min(100, parseInt(sl.value, 10) || 0));
        if (out) out.textContent = VOLPCT;
        try { localStorage.setItem('snz-vol', String(VOLPCT)); } catch (e) {}
        if (!soundOn) return;
        var on = current();
        on.tgt = gain();
        on.vol = gain();                     /* ползунок отвечает сразу */
      });
    }

    var stop = function () {
      soundOn = false; silent = false;
      if (disarm) disarm();
      DECKS.forEach(function (d) { d.tgt = 0; });          /* уводим, а не режем */
      setTimeout(function () {
        if (!soundOn) DECKS.forEach(function (d) { d.halt(); });
      }, 420);
      paint();
      try { localStorage.setItem(MKEY, 'off'); } catch (e) {}
    };
    var start = function () {
      soundOn = true; silent = false;
      if (disarm) disarm();
      DECKS.forEach(function (d) { d.mute(false); });
      paint();
      playNow();
      try { localStorage.setItem(MKEY, 'on'); } catch (e) {}
    };

    btn.addEventListener('click', function () {
      if (soundOn && !silent) stop(); else start();
    });
    paint();

    /* Браузер не пустит звук до первого действия человека. Тогда крутим
       дорожки без звука — время идёт, — и снимаем немоту на первом же
       нажатии. Весь этот узел стоит ВЫШЕ проверки сохранённого выбора:
       раньше он был ниже, и при значении 'off' не заводился вообще. */
    var EVS = ['pointerdown', 'mousedown', 'touchstart', 'touchend',
               'keydown', 'click', 'pointerup'];

    /* Второй трек поднимаем независимо от автозапуска. Раньше это стояло
       ниже выхода по `wanted !== 'on'`: стоило один раз нажать «Выключить
       музыку», и при следующих заходах дорожка ролика не просыпалась уже
       никогда — в секции «Каналы» кнопка включала тишину. */
    AMB.addEventListener('playing', wakeSec, { once: true });
    setTimeout(wakeSec, 4000);

    /* Снятие немоты по первому жесту. Определяем ДО проверки сохранённого
       выбора: раньше весь этот узел стоял ниже неё и при 'off' не
       существовал вовсе. */
    disarm = function () {
      if (!armed) return;
      armed = false;
      EVS.forEach(function (ev) { window.removeEventListener(ev, kick, true); });
    };
    arm = function () {
      if (armed || !alive) return;
      armed = true;
      EVS.forEach(function (ev) { window.addEventListener(ev, kick, true); });
    };
    kick = function (e) {
      if (!alive || !soundOn) { disarm(); return; }
      /* Нажатие по самой кнопке звука пропускаем: этот слушатель висит на
         window в фазе перехвата и сработал бы раньше обработчика кнопки —
         звук успевал включиться и тут же выключиться. Кнопка разберётся сама. */
      var t = e && e.target;
      if (t && t.closest && t.closest('#snd')) return;
      silent = false;
      DECKS.forEach(function (d) { d.mute(false); });
      playNow();
      paint();
      setTimeout(function () {
        if (dAmb && dAmb.live() && !dAmb.el().muted) disarm();
      }, 300);
    };

    /* Звук пошёл по-настоящему. Экран отсюда не снимаем: локальный
       файл и браузер с разрешённым автозапуском отвечают успехом через
       мгновение после сборки страницы — заслонка успевала пропасть до первого
       кадра, и экрана входа никто не видел. Снимает его только живой клик
       или облом с дорожкой. */
    var loud = function () {
      entered = true;
      silent = false;
      DECKS.forEach(function (d) { d.mute(false); });
      playNow();
      paint();
    };
    /* Звук не пустили: крутим немыми и ждём жеста. */
    var quiet = function () {
      /* Ответ от play() приходит с задержкой и вполне может долететь уже
         после клика по шлюзу. Тогда глушить нечего — человек уже вошёл. */
      if (entered) return;
      silent = true;
      DECKS.forEach(function (d) { d.mute(true); if (d.ready) d.go(); });
      playNow();
      paint();
      arm();
    };

    /* ── автозапуск при заходе ── */
    var wanted = 'on';
    try { wanted = localStorage.getItem(MKEY) || 'on'; } catch (e) {}





    if (wanted !== 'on') return;

    soundOn = true;
    silent  = true;      /* до подтверждения от браузера звука нет */
    paint();

    /* Экран входа поднимаем только там, где от него есть толк. Выключил
       музыку кнопкой — заслонка не появится: барьер без выгоды не нужен. */
    openGate();

    var pr;
    try { pr = AMB.play(); } catch (e) { pr = null; }
    if (pr && pr.then) pr.then(loud, quiet);
    else quiet();

    /* Слушателя жеста ставим в любом случае — не только на отказе. При
       открытии файла с диска play() может не ответить ни успехом, ни
       отказом (файл ещё не прочитан), и раньше в этой дыре не оставалось
       никого, кто включил бы звук по клику. */
    arm();

    /* Файл мог быть не готов к моменту первой попытки — пробуем снова,
       как только браузер сообщил, что читать есть что. */
    AMB.addEventListener('canplay', function () {
      if (!alive || !soundOn) return;
      if (dAmb && dAmb.live()) return;         /* уже идёт — не трогаем */
      quiet();
    });

    /* Вернулись во вкладку — пробуем ещё раз. */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && soundOn) playNow();
    });
  }

  /* ── заголовок вкладки ────────────────────────────────── */
  /* Печатная машинка стартует с задержкой и уходит вместе с вкладкой:
     в свёрнутой вкладке, в закладках и в рендере поисковика должен
     оставаться настоящий <title>, а не его обрубок с кареткой. */
  var TITLE = {
    prefix: 'SANCHEZ — ',
    caret: '▌',
    lines: [
      'прокурор Лос-Сантоса',
      'вывожу душнил на чистую воду',
      'дело открыто, садитесь',
      'Majestic RP · Phoenix/Orlando',
      'новое дело в воскресенье',
      'семья FREAK на связи'
    ],
    typeMs: 75, eraseMs: 40, holdMs: 1900, gapMs: 320, startMs: 4000
  };

  function titler() {
    if (CALM) return;

    var idle = document.title;
    var i = 0, n = 0, back = false, timer = 0;

    var tick = function () {
      var full = TITLE.lines[i];
      n += back ? -1 : 1;
      document.title = TITLE.prefix + full.slice(0, n) + TITLE.caret;

      var wait = back ? TITLE.eraseMs : TITLE.typeMs;
      if (!back && n === full.length) { back = true; wait = TITLE.holdMs; }
      else if (back && n === 0) { back = false; i = (i + 1) % TITLE.lines.length; wait = TITLE.gapMs; }

      timer = setTimeout(tick, wait);
    };

    var run = function () { if (!timer) timer = setTimeout(tick, TITLE.startMs); };
    var stop = function () {
      clearTimeout(timer); timer = 0;
      n = 0; back = false;
      document.title = idle;
    };

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else run();
    });
    run();
  }

  /* ── раскрашивание при входе ──────────────────────────── */
  /* Страница открывается серой и через мгновение наливается цветом:
     сначала персонаж, потом подпись и рамка, следом обложки и ролик.
     Задержки прописаны в стилях, здесь только команда «начали». */
  function paint() {
    ENTRY.on(function () {
      var go = function () { document.body.classList.add('is-color'); };
      setTimeout(go, CALM ? 0 : 650);
    });
  }

  /* ── ночной монтаж на часах трека ──────────────────────── */
  /* Ролик живёт на часах второго трека: трек не перематывается — он идёт
     с открытия страницы, — поэтому подгоняется ролик. Смещение держит
     монтаж на одном и том же месте от захода к заходу. */
  var FILM_AT = 0;

  function film() {
    var v = $('#film'), sec = $('#channels');
    if (!v || !sec) return;
    if (CALM) return;                                  // просили меньше движения — оставляем постер

    /* Ролик подтягиваем заранее. Раньше он начинал грузиться и
       раскодировываться ровно в тот момент, когда до секции долистали, —
       из-за этого страница на секунду замирала. */
    var warm = function () {
      if (v.networkState === 0) { try { v.load(); } catch (e) {} }
    };
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 2500 });
    else setTimeout(warm, 1200);

    /* Насколько кадр разошёлся с музыкой, с учётом петли ролика. */
    var drift = function () {
      var d = v.duration;
      if (!d || !isFinite(d) || !secLive()) return null;
      var want = ((secTime() - FILM_AT) % d + d) % d;
      var e = want - v.currentTime;
      if (e >  d / 2) e -= d;
      if (e < -d / 2) e += d;
      return e;
    };

    /* Обычно подводим кадр скоростью: перемотка сбрасывает всё
       раскодированное, и именно она каждые полсекунды дёргала страницу.
       Жёстко перематываем, только если разошлись совсем. */
    var sync = function (hard) {
      var e = drift();
      if (e === null) return;
      if (hard && Math.abs(e) > 1) {
        try { v.currentTime = v.currentTime + e; } catch (x) {}
        v.playbackRate = 1;
        return;
      }
      var r = 1 + Math.max(-.06, Math.min(.06, e * .3));
      if (Math.abs(v.playbackRate - r) > .005) v.playbackRate = r;
    };

    var enter = function () {
      inFilm = true;
      wakeSec();
      playNow();                                       // перекрёстно уводим фон во второй трек
      var go = function () {
        var p = v.play(); if (p && p.catch) p.catch(function () {});
        sync(true);                                    // ролик догоняет музыку, а не наоборот
      };
      if (v.readyState >= 3) go();
      else v.addEventListener('canplay', go, { once: true });
    };
    var leave = function () {
      inFilm = false;
      v.pause();
      v.playbackRate = 1;
      playNow();                                       // возвращаем фоновый трек
    };

    if ('IntersectionObserver' in window) {
      /* Запас в 15 % экрана: ролик успевает разойтись до того,
         как секция попадёт на глаза. */
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && !inFilm) enter();
          else if (!e.isIntersecting && inFilm) leave();
        });
      }, { threshold: .2, rootMargin: '15% 0px' }).observe(sec);
    } else {
      v.play().catch(function () {});
    }

    /* Подтягиваем кадр к музыке, если разошлись. */
    (function tick() {
      if (inFilm) sync(false);
      setTimeout(tick, 600);
    })();
  }

  /* ── спасибо за регистрацию ───────────────────────────── */
  function party() {
    var link = $('#reg'), modal = $('#modal'), ok = $('#modalOk'), cv = $('#confetti');
    if (!link || !modal) return;

    var COLORS = ['#ffffff', '#ff3b24', '#8f88b4', '#5865f2', '#ffc53d'];
    var bits = [], raf = 0, ctx = cv && cv.getContext ? cv.getContext('2d') : null;

    var fit = function () {
      if (!ctx) return;
      cv.width = modal.clientWidth;
      cv.height = modal.clientHeight;
    };

    var spawn = function () {
      bits.push({
        x: Math.random() * cv.width,
        y: -20 - Math.random() * 60,
        vx: (Math.random() - .5) * 1.6,
        vy: 1.6 + Math.random() * 2.4,
        w: 5 + Math.random() * 7,
        h: 8 + Math.random() * 10,
        a: Math.random() * Math.PI,
        va: (Math.random() - .5) * .18,
        c: COLORS[(Math.random() * COLORS.length) | 0]
      });
    };

    var frame = function () {
      if (!ctx) return;
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (bits.length < 190) { spawn(); spawn(); }     // сыплет, пока окно открыто

      for (var i = bits.length - 1; i >= 0; i--) {
        var b = bits[i];
        b.x += b.vx; b.y += b.vy; b.a += b.va;
        b.vx += (Math.random() - .5) * .06;            // лёгкое покачивание
        if (b.y > cv.height + 40) { bits.splice(i, 1); continue; }

        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.a);
        ctx.fillStyle = b.c;
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.a * .7)));
        ctx.restore();
      }
      raf = requestAnimationFrame(frame);
    };

    var card = modal.querySelector('.modal__card') || modal;
    var last = null;

    var open = function () {
      last = document.activeElement;
      modal.hidden = false;
      document.body.style.overflow = 'hidden';
      if (ctx && !CALM) { fit(); bits = []; raf = requestAnimationFrame(frame); }
      if (ok) ok.focus();
      seal(true);
    };
    var close = function () {
      seal(false);
      modal.hidden = true;
      document.body.style.overflow = '';
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      bits = [];
      if (last && last.focus) last.focus();
    };

    link.addEventListener('click', function () { setTimeout(open, 120); });  // ссылка открывается своим чередом
    if (ok) ok.addEventListener('click', close);
    modal.addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) close(); });
    document.addEventListener('keydown', function (e) {
      if (modal.hidden) return;
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'Tab') return;
      /* Кольцо по содержимому окна: Shift+Tab обязан работать так же,
         как Tab, иначе это не ловушка фокуса, а его блокировка. */
      var f = card.querySelectorAll(FOCUSABLE);
      if (!f.length) return;
      var head = f[0], tail = f[f.length - 1];
      if (e.shiftKey && document.activeElement === head) { e.preventDefault(); tail.focus(); }
      else if (!e.shiftKey && document.activeElement === tail) { e.preventDefault(); head.focus(); }
    });
    window.addEventListener('resize', function () { if (!modal.hidden) fit(); });
  }

  /* ── старт ────────────────────────────────────────────── */
  music();                          // первым делом: шлюз должен встать до отрисовки
  paintLatest();
  paintArchive();
  paintStrip();
  wirePlayer();
  twitch();
  promo();
  collab();
  countdown();
  faqSeo();
  dock();
  tracks();
  motion();
  refresh();
  counter();
  titler();
  paint();
  film();
  party();

  /* Шлюза может не быть вовсе: музыку выключили кнопкой или нет дорожки.
     Тогда вход считается открытым сразу, иначе перелив ждал бы вечно. */
  if (!ENTRY.held) ENTRY.open();

  setTimeout(hudUp, 3500);          // если счётчик тормозит — панель всё равно выезжает
  $('#yr').textContent = new Date().getFullYear();
})();
