/* МВВТ Unified Command Center — застосунок (vanilla JS, без збірки).
   Бібліотеки: Chart.js (графіки у стилі shadcn/ui charts), Motion (motion.dev) — вхідні анімації,
   anime.js — лічильники, смуги прогресу. Дані: window.MVVT_DATA (assets/js/data.js). */
(function () {
  'use strict';
  var D = window.MVVT_DATA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var root = document.documentElement;
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Утиліти ---------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('mvvt.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('mvvt.' + k, JSON.stringify(v)); } catch (e) { /* ігноруємо */ } }
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var icon = function (n) { return '<svg class="icon"><use href="#i-' + n + '"/></svg>'; };
  var nf = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 });
  var fmt = function (n) { return nf.format(n); };
  var cssVar = function (n) { return getComputedStyle(root).getPropertyValue(n).trim(); };
  var hsl = function (n, a) { return 'hsl(' + cssVar(n) + (a == null ? ')' : ' / ' + a + ')'); };
  var TIERS = {
    critical: { label: 'Критичний', cls: 't-critical', v: '--critical' },
    high: { label: 'Високий', cls: 't-high', v: '--high' },
    moderate: { label: 'Помірний', cls: 't-moderate', v: '--moderate' },
    normal: { label: 'Нормальний', cls: 't-normal', v: '--normal' },
    planned: { label: 'У розробці', cls: 't-planned', v: '--planned' }
  };
  var TIER_ORDER = ['critical', 'high', 'moderate', 'normal'];
  var badge = function (t, txt) { var T = TIERS[t] || TIERS.planned; return '<span class="badge ' + T.cls + '">' + esc(txt || T.label) + '</span>'; };
  var PZ = {
    critical: { label: 'Критичний ризик зриву', tier: 'critical' },
    tendering: { label: 'Триває тендер', tier: 'moderate' },
    contracted: { label: 'Договір укладено', tier: 'normal' }
  };
  var toastT;
  function toast(msg) {
    var t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function anim(els, kf, opt) {
    if (reduceMotion || !window.Motion || !Motion.animate) return;
    try { if (els && (els.length === undefined || els.length)) Motion.animate(els, kf, opt); } catch (e) { /* ігноруємо */ }
  }
  function enter(scope) {
    var els = $$('.kpi, .card', scope);
    if (!els.length) return;
    var opt = { duration: .45, ease: 'easeOut' };
    if (window.Motion && Motion.stagger) opt.delay = Motion.stagger(.04);
    anim(els, { opacity: [0, 1], transform: ['translateY(10px)', 'translateY(0px)'] }, opt);
  }
  function countUp(el, to, dec, suffix) {
    var fin = function () { el.innerHTML = fmt2(to, dec) + (suffix || ''); };
    if (reduceMotion || !window.anime) return fin();
    var o = { v: 0 };
    anime({ targets: o, v: to, duration: 900, easing: 'easeOutExpo', update: function () { el.innerHTML = fmt2(o.v, dec) + (suffix || ''); }, complete: fin });
  }
  function fmt2(v, d) { return new Intl.NumberFormat('uk-UA', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).format(v); }
  function animateBars(scope) {
    $$('i[data-w]', scope).forEach(function (i) {
      var w = Math.max(0, Math.min(100, +i.dataset.w));
      if (reduceMotion || !window.anime) { i.style.width = w + '%'; return; }
      anime({ targets: i, width: ['0%', w + '%'], duration: 800, easing: 'easeOutCubic' });
    });
  }
  var bar = function (pct, tier) { return '<div class="bar ' + (tier ? TIERS[tier].cls : '') + '" role="img" aria-label="' + fmt(pct) + '%"><i data-w="' + pct + '"></i></div>'; };
  var tierByPct = function (p) { return p >= 85 ? 'normal' : p >= 75 ? 'moderate' : p >= 65 ? 'high' : 'critical'; };

  /* ---------- Стан ---------- */
  var S = {
    version: store.get('version', 'v6.0'), tab: 'overview', sys: 'all', alpha: store.get('alpha', 0.6),
    stress: store.get('stress', {}), words: new Set(store.get('words', null) || D.registry.filter(function (r) { return r.riskLevel === 'critical'; }).map(function (r) { return r.id; })),
    mxTier: new Set(), mxQ: ''
  };
  var TABS = [
    { id: 'overview', label: 'Дашборд директора', icon: 'dash', from: 'v1.0' },
    { id: 'registry', label: 'Реєстр показників', icon: 'table', from: 'v1.0' },
    { id: 'fuel', label: 'ТЕА та ПММ', icon: 'fuel', from: 'v3.0' },
    { id: 'nanu', label: 'Стійкість НАНУ та ігри', icon: 'cpu', from: 'v2.0' },
    { id: 'security', label: 'Безпека ОСПС', icon: 'shield', from: 'v4.0' },
    { id: 'matrix', label: 'Матриця «Порти × Системи»', icon: 'grid', from: 'v4.0' },
    { id: 'prozorro', label: 'Prozorro та NeedsList', icon: 'cart', from: 'v5.0' }
  ];
  var ver = function () { return D.versions.filter(function (v) { return v.id === S.version; })[0] || D.versions[D.versions.length - 1]; };
  var hasTab = function (t) { return ver().tabs.indexOf(t) > -1; };
  var rows = function () { return D.registry.filter(function (r) { return ver().systems.indexOf(r.systemId) > -1; }); };
  var rowsSys = function () { return rows().filter(function (r) { return S.sys === 'all' || r.systemId === S.sys; }); };
  var byId = function (id) { return D.registry.filter(function (r) { return r.id === id; })[0]; };
  var srcName = function (id) { var s = D.sources.filter(function (x) { return x.id === id; })[0]; return s ? s.name : id; };
  var clusters = function () { return Array.from(new Set(D.registry.map(function (r) { return r.cluster; }))); };

  /* ---------- Аналітика ---------- */
  function kAvt(f) { return f.cMaxWeek > 0 ? f.zPhys / (f.cMaxWeek / 7) : 0; }
  function fuelTier(zPhys, cMax, contract, voucher, thr) {
    var k = cMax > 0 ? zPhys / (cMax / 7) : 0;
    if (k < thr || contract === 0 || voucher <= 14) return 'critical';
    if (k <= 14) return 'high';
    if (k <= 30 || contract < 50) return 'moderate';
    return 'normal';
  }
  var thrOf = function (name) { return /МПРС|Держгідро/.test(name) ? 10 : 7; };
  function dims() {
    var d = D.nanu.base.slice();
    D.nanu.stress.forEach(function (s) { if (S.stress[s.id]) Object.keys(s.delta).forEach(function (i) { d[+i] += s.delta[i]; }); });
    return d.map(function (v) { return Math.round(Math.max(25, Math.min(100, v)) * 10) / 10; });
  }
  var avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; };
  function info(rs) {
    var w = rs.map(function (r) { return r.risk_weight; }), t = w.reduce(function (a, b) { return a + b; }, 0) || 1;
    var p = w.map(function (x) { return x / t; }).filter(function (x) { return x > 0; });
    var h = -p.reduce(function (a, x) { return a + x * Math.log2(x); }, 0), hm = p.length > 1 ? Math.log2(p.length) : 1;
    return { h: h, norm: h / hm * 100, hhi: p.reduce(function (a, x) { return a + x * x; }, 0) * 10000 };
  }
  function resLevel(v) { return v >= 85 ? ['normal', 'Висока стійкість'] : v >= 70 ? ['moderate', 'Помірна керована стійкість'] : v >= 55 ? ['high', 'Знижена стійкість'] : ['critical', 'Критичний рівень стійкості']; }
  function game() {
    var res = D.game.map(function (s) { var e = [s.e1, s.e2, s.e3], mn = Math.min.apply(0, e), mx = Math.max.apply(0, e); return { s: s, wald: mn, h: S.alpha * mx + (1 - S.alpha) * mn }; });
    var best = res.reduce(function (a, b) { return b.h > a.h ? b : a; }, res[0]);
    return { res: res, best: best };
  }

  /* ---------- Графіки (shadcn-стиль) ---------- */
  var charts = {};
  function killCharts() { Object.keys(charts).forEach(function (k) { try { charts[k].destroy(); } catch (e) { /* */ } }); charts = {}; }
  function externalTooltip(ctx) {
    var chart = ctx.chart, tip = ctx.tooltip, host = chart.canvas.parentNode, el = host.querySelector('.ct');
    if (!el) { el = document.createElement('div'); el.className = 'ct'; host.appendChild(el); }
    if (tip.opacity === 0) { el.style.opacity = 0; return; }
    var title = (tip.title || []).join(' '), html = title ? '<b>' + esc(title) + '</b>' : '';
    (tip.dataPoints || []).forEach(function (p, i) {
      var c = tip.labelColors[i] && tip.labelColors[i].backgroundColor; var lbl = chart.config.type === 'doughnut' ? p.label : p.dataset.label;
      html += '<div><span><i style="background:' + (Array.isArray(c) ? c[0] : c) + '"></i>' + esc(lbl || '') + '</span><b style="margin:0">' + esc(p.formattedValue) + '</b></div>';
    });
    el.innerHTML = html; el.style.opacity = 1;
    var x = tip.caretX + 12, w = el.offsetWidth; if (x + w > host.clientWidth) x = tip.caretX - w - 12;
    el.style.left = Math.max(0, x) + 'px'; el.style.top = Math.max(0, tip.caretY - 20) + 'px';
  }
  function baseOpts(extra) {
    var grid = hsl('--border'), txt = hsl('--muted-foreground');
    var o = {
      responsive: true, maintainAspectRatio: false, animation: reduceMotion ? false : { duration: 650, easing: 'easeOutQuart' },
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { enabled: false, external: externalTooltip } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: txt, font: { size: 11 } } },
        y: { grid: { color: grid }, border: { display: false }, ticks: { color: txt, font: { size: 11 } }, beginAtZero: true }
      }
    };
    return merge(o, extra || {});
  }
  function merge(a, b) { Object.keys(b).forEach(function (k) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else a[k] = b[k]; }); return a; }
  function chart(id, cfg) {
    var c = document.getElementById(id); if (!c || !window.Chart) return null;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(c, cfg); return charts[id];
  }
  function legend(id, items) { var el = document.getElementById(id); if (el) el.innerHTML = items.map(function (i) { return '<span><i style="background:' + i[1] + '"></i>' + esc(i[0]) + '</span>'; }).join(''); }
  var thresholdPlugin = {
    id: 'thr', afterDatasetsDraw: function (ch, a, o) {
      if (!o || !o.lines) return; var y = ch.scales.y, x = ch.chartArea, c = ch.ctx;
      o.lines.forEach(function (l) { var py = y.getPixelForValue(l.v); c.save(); c.setLineDash([5, 4]); c.strokeStyle = l.c; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x.left, py); c.lineTo(x.right, py); c.stroke(); c.setLineDash([]); c.fillStyle = l.c; c.font = '600 10px IBM Plex Sans'; c.textAlign = 'right'; c.fillText(l.t, x.right - 2, py - 4); c.restore(); });
    }
  };
  var centerPlugin = {
    id: 'ctr', afterDraw: function (ch, a, o) {
      if (!o || o.text == null) return; var m = ch.getDatasetMeta(0).data[0]; if (!m) return; var c = ch.ctx; c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = hsl('--foreground'); c.font = '700 26px IBM Plex Sans'; c.fillText(o.text, m.x, m.y - 6); c.fillStyle = hsl('--muted-foreground'); c.font = '500 11px IBM Plex Sans'; c.fillText(o.sub || '', m.x, m.y + 16); c.restore();
    }
  };
  if (window.Chart) { Chart.register(thresholdPlugin, centerPlugin); Chart.defaults.font.family = '"IBM Plex Sans", system-ui, sans-serif'; }

  /* ---------- DataTable ---------- */
  function DataTable(host, cfg) {
    var fresh = host.cloneNode(false); host.parentNode.replaceChild(fresh, host); host = fresh;
    var key = 'dt.' + cfg.id;
    var st = Object.assign({ q: '', f: {}, quick: [], sort: cfg.sort || null, page: 0, size: cfg.pageSize || 10, hidden: cfg.hiddenCols || [] }, store.get(key, {}));
    st.page = 0;
    var self = {}, filterOpen = false;
    var cols = cfg.cols;
    host.innerHTML = '<div class="dt-bar">' +
      '<div class="search"><svg class="icon"><use href="#i-search"/></svg><input class="inp" data-r="q" placeholder="' + esc(cfg.placeholder || 'Пошук за назвою, показником…') + '" aria-label="Пошук у таблиці"></div>' +
      (cfg.quick ? '<div class="chips" data-r="quick" role="group" aria-label="Швидкий фільтр"></div>' : '') +
      '<button class="btn" data-r="ftoggle" type="button">' + icon('filter') + 'Фільтри <span class="badge t-info no-dot" data-r="fcount" hidden></span></button>' +
      '<div class="menu"><button class="btn" data-r="ctoggle" type="button" aria-haspopup="true">' + icon('cols') + 'Колонки</button><div class="menu-pop" data-r="cmenu" hidden></div></div>' +
      '<button class="btn" data-r="csv" type="button" title="Експорт відфільтрованих рядків у CSV">' + icon('down') + 'CSV</button>' +
      '<button class="btn ghost" data-r="reset" type="button" title="Скинути фільтри">' + icon('reset') + 'Скинути</button></div>' +
      '<div class="dt-filters" data-r="fpanel" hidden></div><div class="dt-active" data-r="active"></div>' +
      '<div class="dt-wrap"><table><thead data-r="thead"></thead><tbody data-r="tbody"></tbody></table></div>' +
      '<div class="dt-foot"><span data-r="info"></span><div class="pager"><label class="small">Рядків: <select class="sel" data-r="size" style="width:auto;display:inline-block;padding:.15rem .4rem;min-height:0"><option>10</option><option>25</option><option>50</option><option value="0">Усі</option></select></label>' +
      '<button class="btn sm" data-r="prev" type="button" aria-label="Попередня">‹</button><span data-r="pg"></span><button class="btn sm" data-r="next" type="button" aria-label="Наступна">›</button></div></div>';
    var R = function (n) { return host.querySelector('[data-r="' + n + '"]'); };
    var visible = function () { return cols.filter(function (c) { return st.hidden.indexOf(c.key) < 0; }); };
    var save = function () { store.set(key, { q: st.q, f: st.f, quick: st.quick, sort: st.sort, size: st.size, hidden: st.hidden }); };
    var base = function () { return cfg.rows().filter(function (r) { return !cfg.extra || cfg.extra(r); }); };

    function filtered(ignoreQuick) {
      var q = st.q.trim().toLowerCase();
      var out = base().filter(function (r) {
        if (q && cfg.search(r).toLowerCase().indexOf(q) < 0) return false;
        for (var i = 0; i < cols.length; i++) {
          var c = cols[i], f = st.f[c.key]; if (!f) continue;
          var v = c.get(r);
          if (c.filter === 'select' && f.v && String(v) !== f.v) return false;
          if (c.filter === 'range') { if (f.min !== '' && f.min != null && v < +f.min) return false; if (f.max !== '' && f.max != null && v > +f.max) return false; }
        }
        if (!ignoreQuick && cfg.quick && st.quick.length && st.quick.indexOf(cfg.quick.get(r)) < 0) return false;
        return true;
      });
      if (st.sort) {
        var c = cols.filter(function (x) { return x.key === st.sort.key; })[0];
        if (c) out.sort(function (a, b) { var x = c.get(a), y = c.get(b); var r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'uk'); return st.sort.dir === 'asc' ? r : -r; });
      }
      return out;
    }
    function buildFilters() {
      var b = base(), html = '';
      cols.forEach(function (c) {
        if (!c.filter || c.filter === 'none') return;
        var f = st.f[c.key] || {};
        if (c.filter === 'select') {
          var vals = Array.from(new Set(b.map(function (r) { return String(c.get(r)); }))).sort(function (x, y) { return x.localeCompare(y, 'uk'); });
          html += '<div class="field"><label>' + esc(c.label) + '</label><select class="sel" data-f="' + c.key + '"><option value="">Усі</option>' + vals.map(function (v) { return '<option value="' + esc(v) + '"' + (f.v === v ? ' selected' : '') + '>' + esc(c.opt ? c.opt(v) : v) + '</option>'; }).join('') + '</select></div>';
        } else if (c.filter === 'range') {
          html += '<div class="field"><label>' + esc(c.label) + ' (від — до)</label><div style="display:flex;gap:.3rem"><input class="inp" type="number" data-fmin="' + c.key + '" placeholder="від" value="' + (f.min == null ? '' : esc(f.min)) + '"><input class="inp" type="number" data-fmax="' + c.key + '" placeholder="до" value="' + (f.max == null ? '' : esc(f.max)) + '"></div></div>';
        }
      });
      R('fpanel').innerHTML = html;
    }
    function buildCols() {
      R('cmenu').innerHTML = cols.map(function (c) { return '<label><input type="checkbox" data-col="' + c.key + '"' + (st.hidden.indexOf(c.key) < 0 ? ' checked' : '') + '>' + esc(c.label) + '</label>'; }).join('');
    }
    function buildQuick() {
      if (!cfg.quick) return;
      var all = filtered(true), el = R('quick');
      el.innerHTML = cfg.quick.options.map(function (o) {
        var n = all.filter(function (r) { return cfg.quick.get(r) === o; }).length;
        return '<button class="chip" type="button" data-q="' + o + '" aria-pressed="' + (st.quick.indexOf(o) > -1) + '">' + esc(cfg.quick.label(o)) + ' <b class="mono">' + n + '</b></button>';
      }).join('');
    }
    function renderHead() {
      var h = '<tr>';
      if (cfg.select) h += '<th style="width:2.4rem"><input type="checkbox" data-r="all" aria-label="Обрати всі видимі"></th>';
      visible().forEach(function (c) {
        var s = st.sort && st.sort.key === c.key ? (st.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
        h += '<th class="' + (c.num ? 'num' : '') + '" aria-sort="' + s + '"><button class="sort" type="button" data-sort="' + c.key + '">' + esc(c.label) + (s === 'ascending' ? ' ↑' : s === 'descending' ? ' ↓' : ' <span style="opacity:.35">↕</span>') + '</button></th>';
      });
      R('thead').innerHTML = h + '</tr>';
    }
    function update(noAnim) {
      var list = filtered(), total = base().length;
      var size = st.size || list.length || 1, pages = Math.max(1, Math.ceil(list.length / size));
      if (st.page >= pages) st.page = pages - 1;
      var slice = st.size ? list.slice(st.page * size, st.page * size + size) : list;
      renderHead();
      var vc = visible();
      R('tbody').innerHTML = slice.length ? slice.map(function (r) {
        var id = cfg.select ? cfg.select.id(r) : '';
        return '<tr class="' + (cfg.onRow ? 'clk ' : '') + (cfg.select && cfg.select.has(id) ? 'sel' : '') + '" data-i="' + cfg.idOf(r) + '">' +
          (cfg.select ? '<td onclick="event.stopPropagation()"><input type="checkbox" data-sel="' + esc(id) + '"' + (cfg.select.has(id) ? ' checked' : '') + ' aria-label="Додати у звіт"></td>' : '') +
          vc.map(function (c) { return '<td class="' + (c.num ? 'num' : '') + '">' + c.render(r) + '</td>'; }).join('') + '</tr>';
      }).join('') : '<tr><td colspan="' + (vc.length + (cfg.select ? 1 : 0)) + '"><div class="empty">Нічого не знайдено. Змініть пошук або <button class="btn sm" data-r="reset2" type="button">скиньте фільтри</button></div></td></tr>';
      R('info').textContent = 'Показано ' + slice.length + ' із ' + list.length + (list.length !== total ? ' (усього ' + total + ')' : '') + ' записів';
      R('pg').textContent = (st.page + 1) + ' / ' + pages; R('prev').disabled = st.page === 0; R('next').disabled = st.page >= pages - 1;
      var nf = Object.keys(st.f).filter(function (k) { var f = st.f[k]; return f && (f.v || (f.min !== '' && f.min != null) || (f.max !== '' && f.max != null)); });
      var fc = R('fcount'); fc.hidden = !nf.length; fc.textContent = nf.length;
      var chips = '';
      if (st.q) chips += '<button class="chip rm" data-rm="q" type="button">«' + esc(st.q) + '» <span class="x">✕</span></button>';
      nf.forEach(function (k) { var c = cols.filter(function (x) { return x.key === k; })[0], f = st.f[k]; var t = f.v ? (c.opt ? c.opt(f.v) : f.v) : ((f.min !== '' && f.min != null ? 'від ' + f.min : '') + ' ' + (f.max !== '' && f.max != null ? 'до ' + f.max : '')).trim(); chips += '<button class="chip rm" data-rm="' + k + '" type="button">' + esc(c.label) + ': ' + esc(t) + ' <span class="x">✕</span></button>'; });
      R('active').innerHTML = chips;
      buildQuick();
      var all = R('all'); if (all && cfg.select) { var ids = list.map(function (r) { return cfg.select.id(r); }); all.checked = ids.length && ids.every(function (i) { return cfg.select.has(i); }); }
      $$('i[data-w]', host).forEach(function (i) { i.style.width = i.dataset.w + '%'; });
      if (!noAnim) anim(R('tbody').querySelectorAll('tr'), { opacity: [0, 1] }, { duration: .25 });
      save();
    }
    self.refresh = function () { buildFilters(); buildCols(); update(true); };
    self.update = update;
    // події
    R('q').value = st.q;
    R('q').addEventListener('input', function (e) { st.q = e.target.value; st.page = 0; update(true); });
    R('ftoggle').addEventListener('click', function () { filterOpen = !filterOpen; R('fpanel').hidden = !filterOpen; });
    R('ctoggle').addEventListener('click', function (e) { e.stopPropagation(); R('cmenu').hidden = !R('cmenu').hidden; });
    document.addEventListener('click', function (e) { var m = R('cmenu'); if (m && document.contains(host) && !m.hidden && !m.contains(e.target) && !e.target.closest('[data-r="ctoggle"]')) m.hidden = true; });
    R('cmenu').addEventListener('change', function (e) { var k = e.target.dataset.col; if (!k) return; var i = st.hidden.indexOf(k); if (e.target.checked && i > -1) st.hidden.splice(i, 1); if (!e.target.checked && i < 0) st.hidden.push(k); update(true); });
    R('fpanel').addEventListener('input', function (e) {
      var t = e.target, k = t.dataset.f || t.dataset.fmin || t.dataset.fmax; if (!k) return; st.f[k] = st.f[k] || {};
      if (t.dataset.f) st.f[k].v = t.value; else if (t.dataset.fmin) st.f[k].min = t.value; else st.f[k].max = t.value; st.page = 0; update(true);
    });
    var doReset = function () { st.q = ''; st.f = {}; st.quick = []; st.page = 0; R('q').value = ''; self.refresh(); };
    R('reset').addEventListener('click', doReset);
    R('csv').addEventListener('click', function () {
      var vc = visible(), list = filtered();
      var line = function (a) { return a.map(function (v) { v = String(v == null ? '' : v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';'); };
      var out = [line(vc.map(function (c) { return c.label; }))].concat(list.map(function (r) { return line(vc.map(function (c) { return c.csv ? c.csv(r) : c.get(r); })); })).join('\r\n');
      download('﻿' + out, 'mvvt-' + cfg.id + '-' + new Date().toISOString().slice(0, 10) + '.csv', 'text/csv;charset=utf-8'); toast('CSV збережено: ' + list.length + ' рядків');
    });
    host.addEventListener('click', function (e) {
      var t = e.target;
      var sb = t.closest('[data-sort]'); if (sb) { var k = sb.dataset.sort; if (!st.sort || st.sort.key !== k) st.sort = { key: k, dir: 'asc' }; else if (st.sort.dir === 'asc') st.sort.dir = 'desc'; else st.sort = null; update(true); return; }
      var rm = t.closest('[data-rm]'); if (rm) { if (rm.dataset.rm === 'q') { st.q = ''; R('q').value = ''; } else delete st.f[rm.dataset.rm]; self.refresh(); return; }
      var qc = t.closest('[data-q]'); if (qc) { var v = qc.dataset.q, i = st.quick.indexOf(v); if (i > -1) st.quick.splice(i, 1); else st.quick.push(v); st.page = 0; update(true); return; }
      if (t.closest('[data-r="reset2"]')) { doReset(); return; }
      if (t.closest('[data-r="prev"]')) { st.page = Math.max(0, st.page - 1); update(true); return; }
      if (t.closest('[data-r="next"]')) { st.page++; update(true); return; }
      var tr = t.closest('tr[data-i]'); if (tr && cfg.onRow && !t.closest('input,button')) cfg.onRow(tr.dataset.i);
    });
    host.addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset.r === 'size') { st.size = +t.value; st.page = 0; update(true); }
      if (t.dataset.sel !== undefined) { cfg.select.toggle(t.dataset.sel, t.checked); update(true); }
      if (t.dataset.r === 'all') { filtered().forEach(function (r) { cfg.select.toggle(cfg.select.id(r), t.checked); }); update(true); }
    });
    R('size').value = String(st.size);
    self.refresh();
    return self;
  }
  function download(content, name, type) {
    var b = new Blob([content], { type: type }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- Колонки таблиць ---------- */
  var tbl = {}, tablesBuilt = false;
  var tierOpt = function (v) { return TIERS[v] ? TIERS[v].label : v; };
  function regCols(full) {
    var c = [
      { key: 'entity', label: "Об'єкт / кластер", get: function (r) { return r.entity; }, render: function (r) { return '<div class="ent"><b>' + esc(r.entity) + '</b><span>' + esc(r.cluster) + '</span></div>'; } },
      { key: 'systemName', label: 'Система', filter: 'select', get: function (r) { return r.systemName; }, render: function (r) { return esc(r.systemName); } },
      { key: 'cluster', label: 'Кластер', filter: 'select', get: function (r) { return r.cluster; }, render: function (r) { return esc(r.cluster); } },
      { key: 'indicator', label: 'Показник', get: function (r) { return r.indicator; }, render: function (r) { return '<span style="display:block;max-width:22rem">' + esc(r.indicator) + '</span>'; } },
      { key: 'value', label: 'Значення', num: true, get: function (r) { return r.value == null ? 0 : r.value; }, render: function (r) { return '<b>' + esc(r.displayValue) + '</b>'; }, csv: function (r) { return r.displayValue; } },
      { key: 'tea', label: 'ТЕА, %', num: true, filter: 'range', get: function (r) { return r.tech_readiness_pct; }, render: function (r) { return '<div style="display:flex;gap:.5rem;align-items:center;justify-content:flex-end"><span>' + fmt(r.tech_readiness_pct) + '</span><div style="width:3.5rem">' + bar(r.tech_readiness_pct, tierByPct(r.tech_readiness_pct)) + '</div></div>'; } },
      { key: 'w', label: 'Вага ризику', num: true, filter: 'range', get: function (r) { return r.risk_weight; }, render: function (r) { return r.risk_weight.toFixed(2); } },
      { key: 'risk', label: 'Статус', filter: 'select', opt: tierOpt, get: function (r) { return r.riskLevel; }, render: function (r) { return badge(r.riskLevel); }, csv: function (r) { return r.riskLabel; } }
    ];
    return full ? c : c.filter(function (x) { return x.key !== 'systemName' && x.key !== 'cluster'; });
  }
  var tierQuick = function (get) { return { options: TIER_ORDER, label: tierOpt, get: get }; };

  function buildTables() {
    var q = function (id) { return document.getElementById(id); };
    if (q('dt-registry')) tbl.registry = DataTable(q('dt-registry'), {
      id: 'registry', rows: rowsSys, cols: regCols(true), hiddenCols: ['cluster'], search: function (r) { return [r.entity, r.cluster, r.indicator, r.systemName, r.id].join(' '); },
      idOf: function (r) { return r.id; }, onRow: function (id) { openDetail(id); }, sort: { key: 'w', dir: 'desc' }, quick: tierQuick(function (r) { return r.riskLevel; }),
      select: { id: function (r) { return r.id; }, has: function (id) { return S.words.has(id); }, toggle: function (id, on) { if (on) S.words.add(id); else S.words.delete(id); persistWords(); } }
    });
    if (q('dt-security')) tbl.security = DataTable(q('dt-security'), {
      id: 'security', rows: function () { return rows().filter(function (r) { return r.systemId === 'portsecurity'; }); }, cols: regCols(false), search: function (r) { return [r.entity, r.cluster, r.indicator].join(' '); },
      idOf: function (r) { return r.id; }, onRow: function (id) { openDetail(id); }, sort: { key: 'w', dir: 'desc' }, pageSize: 25, quick: tierQuick(function (r) { return r.riskLevel; })
    });
    var fuelRows = function () { return D.fuel.map(function (f) { var k = kAvt(f); return Object.assign({}, f, { k: k, zo: Math.max(0, f.zPhys - f.nz), t: fuelTier(f.zPhys, f.cMaxWeek, f.contractPct, f.voucherDays, thrOf(f.name)) }); }); };
    if (q('dt-fuel')) tbl.fuel = DataTable(q('dt-fuel'), {
      id: 'fuel', rows: fuelRows, idOf: function (r) { return r.name; }, search: function (r) { return [r.name, r.cluster, r.decision].join(' '); }, sort: { key: 'k', dir: 'asc' }, pageSize: 10, hiddenCols: ['decision', 'cluster'], quick: tierQuick(function (r) { return r.t; }),
      onRow: function (n) { var f = fuelRows().filter(function (x) { return x.name === n; })[0]; openGeneric({ title: f.name, sub: f.cluster, tier: f.t, fields: [['Z_фіз', fmt(f.zPhys) + ' т'], ['НЗ', fmt(f.nz) + ' т'], ['Z_опер', fmt(f.zo) + ' т'], ['K_авт', fmt(f.k) + ' діб'], ['Пік. споживання', fmt(f.cMaxWeek) + ' т/тиж'], ['Δ факт/план', f.deltaRhythm.toFixed(2)], ['Дія талонів', f.voucherDays + ' діб'], ['Контрактування', f.contractPct + '%'], ['Нафтобази', f.storage.depot + ' т'], ['Бункери', f.storage.bunker + ' т'], ['Талони', f.storage.voucher + ' т']], text: f.decision }); },
      cols: [
        { key: 'name', label: 'Підприємство', get: function (r) { return r.name; }, render: function (r) { return '<div class="ent"><b>' + esc(r.name) + '</b><span>' + esc(r.cluster) + '</span></div>'; } },
        { key: 'cluster', label: 'Кластер', filter: 'select', get: function (r) { return r.cluster; }, render: function (r) { return esc(r.cluster); } },
        { key: 'z', label: 'Z_фіз, т', num: true, filter: 'range', get: function (r) { return r.zPhys; }, render: function (r) { return fmt(r.zPhys); } },
        { key: 'nz', label: 'НЗ, т', num: true, get: function (r) { return r.nz; }, render: function (r) { return fmt(r.nz); } },
        { key: 'zo', label: 'Доступний, т', num: true, get: function (r) { return r.zo; }, render: function (r) { return fmt(r.zo); } },
        { key: 'k', label: 'K_авт, діб', num: true, filter: 'range', get: function (r) { return Math.round(r.k * 10) / 10; }, render: function (r) { return '<b style="color:' + hsl(TIERS[r.t].v) + '">' + fmt(r.k) + '</b>'; } },
        { key: 'd', label: 'Δ факт/план', num: true, get: function (r) { return r.deltaRhythm; }, render: function (r) { return '<span style="' + (r.deltaRhythm > 1.2 ? 'color:' + hsl('--high') + ';font-weight:600' : '') + '">' + r.deltaRhythm.toFixed(2) + '</span>'; } },
        { key: 'v', label: 'Талони, діб', num: true, filter: 'range', get: function (r) { return r.voucherDays; }, render: function (r) { return r.voucherDays <= 14 ? '<b style="color:' + hsl('--critical') + '">' + r.voucherDays + '</b>' : r.voucherDays; } },
        { key: 'c', label: 'Контракт., %', num: true, filter: 'range', get: function (r) { return r.contractPct; }, render: function (r) { return r.contractPct + '%'; } },
        { key: 't', label: 'Світлофор', filter: 'select', opt: tierOpt, get: function (r) { return r.t; }, render: function (r) { return badge(r.t); }, csv: function (r) { return TIERS[r.t].label; } },
        { key: 'decision', label: 'Рішення ДМВВТ', get: function (r) { return r.decision; }, render: function (r) { return '<span class="small" style="display:block;max-width:24rem">' + esc(r.decision) + '</span>'; } }
      ]
    });
    if (q('dt-pz')) tbl.pz = DataTable(q('dt-pz'), {
      id: 'prozorro', rows: function () { return D.prozorro; }, idOf: function (r) { return r.id; }, search: function (r) { return [r.id, r.buyer, r.item, r.validity].join(' '); }, sort: { key: 'cov', dir: 'asc' }, pageSize: 10, quick: { options: ['critical', 'tendering', 'contracted'], label: function (o) { return PZ[o].label; }, get: function (r) { return r.status; } },
      onRow: function (id) { var t = D.prozorro.filter(function (x) { return x.id === id; })[0]; openGeneric({ title: t.item, sub: 'Закупівля ' + t.id, tier: PZ[t.status].tier, tierText: PZ[t.status].label, fields: [['Замовник', t.buyer], ['Бюджет', t.budget], ['Покриття', t.coverage], ['Строк / стан', t.validity]], text: t.status === 'critical' ? 'Потрібне термінове втручання: повторно оголосити тендер або застосувати позапроцедурну закупівлю за критичної потреби; повідомити ДМВВТ.' : '' }); },
      cols: [
        { key: 'id', label: 'ID закупівлі', get: function (r) { return r.id; }, render: function (r) { return '<span class="mono small">' + esc(r.id) + '</span>'; } },
        { key: 'buyer', label: 'Замовник', filter: 'select', get: function (r) { return r.buyer; }, render: function (r) { return '<b>' + esc(r.buyer) + '</b>'; } },
        { key: 'item', label: 'Предмет закупівлі', get: function (r) { return r.item; }, render: function (r) { return '<span style="display:block;max-width:24rem">' + esc(r.item) + '</span>'; } },
        { key: 'bud', label: 'Бюджет, млн ₴', num: true, filter: 'range', get: function (r) { return r.budget_mln; }, render: function (r) { return '<b>' + fmt2(r.budget_mln, 2) + '</b>'; } },
        { key: 'cov', label: 'Покриття, %', num: true, filter: 'range', get: function (r) { return r.coverage_pct; }, render: function (r) { return '<div style="display:flex;gap:.5rem;align-items:center;justify-content:flex-end"><span>' + r.coverage_pct + '%</span><div style="width:3.5rem">' + bar(r.coverage_pct, r.coverage_pct >= 80 ? 'normal' : r.coverage_pct >= 50 ? 'moderate' : 'critical') + '</div></div>'; } },
        { key: 'val', label: 'Строк / стан', get: function (r) { return r.validity; }, render: function (r) { return '<span class="small">' + esc(r.validity) + '</span>'; } },
        { key: 'st', label: 'Статус', filter: 'select', opt: function (v) { return PZ[v] ? PZ[v].label : v; }, get: function (r) { return r.status; }, render: function (r) { return badge(PZ[r.status].tier, PZ[r.status].label); }, csv: function (r) { return PZ[r.status].label; } }
      ]
    });
  }

  /* ---------- Рендер представлень ---------- */
  function renderKpis() {
    var rs = rowsSys(), a = [], inf = info(rs.length ? rs : rows()), d = dims(), nan = avg(d);
    var fuelK = avg(D.fuel.map(kAvt)), dp = rows().filter(function (r) { return r.systemId === 'dataport'; }).reduce(function (s, r) { return s + (r.value || 0); }, 0);
    var crit = rs.filter(function (r) { return r.riskLevel === 'critical'; }).length;
    a.push({ l: 'Вантажообіг (DataPort)', v: dp / 1000, d: 2, u: 'млн т', sub: 'Сума по портах за місяць', c: '--chart-1', go: 'registry' });
    a.push({ l: 'Середня готовність ТЕА', v: avg(rs.map(function (r) { return r.tech_readiness_pct; })), d: 1, u: '%', sub: rs.length + ' показників у вибірці', c: '--chart-2', go: 'registry' });
    if (hasTab('nanu')) a.push({ l: 'Стійкість R_НАНУ', v: nan, d: 1, u: '%', sub: resLevel(nan)[1], c: '--' + resLevel(nan)[0], go: 'nanu' });
    if (hasTab('fuel')) a.push({ l: 'Автономність ПММ K_авт', v: fuelK, d: 1, u: 'діб', sub: D.fuel.filter(function (f) { return fuelTier(f.zPhys, f.cMaxWeek, f.contractPct, f.voucherDays, thrOf(f.name)) === 'critical'; }).length + ' критичних підприємств', c: '--high', go: 'fuel' });
    if (hasTab('nanu')) a.push({ l: 'Ентропія H / HHI', v: inf.h, d: 2, u: 'біт', sub: 'HHI ' + Math.round(inf.hhi) + (inf.hhi < 1000 ? ' · низька концентрація' : inf.hhi < 1800 ? ' · помірна' : ' · висока'), c: '--chart-5', go: 'nanu' });
    if (hasTab('prozorro')) a.push({ l: 'Закупівлі Prozorro', v: D.prozorro.reduce(function (s, t) { return s + t.budget_mln; }, 0), d: 1, u: 'млн ₴', sub: D.prozorro.filter(function (t) { return t.status === 'critical'; }).length + ' критичних · ' + D.prozorro.length + ' процедур', c: '--chart-3', go: 'prozorro' });
    a.push({ l: "Критичні об'єкти", v: crit, d: 0, u: '', sub: 'Червоний рівень світлофора', c: '--critical', go: 'registry' });
    var el = $('#kpis');
    el.innerHTML = a.map(function (k, i) { return '<div class="kpi card clickable" style="--kc:' + hsl(k.c) + '" data-go="' + k.go + '" tabindex="0" role="link"><div class="k-l">' + esc(k.l) + '</div><div class="k-v"><span data-i="' + i + '">0</span><small>' + esc(k.u) + '</small></div><div class="k-d muted">' + esc(k.sub) + '</div></div>'; }).join('');
    a.forEach(function (k, i) { countUp(el.querySelector('[data-i="' + i + '"]'), k.v, k.d); });
  }
  function renderSystems() {
    $('#sys-grid').innerHTML = D.sources.map(function (s) {
      var on = s.enabled && ver().systems.indexOf(s.id) > -1, planned = !s.enabled;
      var n = D.registry.filter(function (r) { return r.systemId === s.id; }).length;
      return '<button class="sys" type="button" data-sys="' + s.id + '" aria-pressed="' + (S.sys === s.id) + '"' + (on ? '' : ' disabled') + '><div style="display:flex;justify-content:space-between;gap:.4rem;align-items:center"><b>' + esc(s.name) + '</b>' + (planned ? badge('planned') : on ? badge('normal', 'Активна') : badge('planned', 'з ' + sysFrom(s.id))) + '</div><span class="small muted">' + esc(s.full_title) + '</span>' + (on ? bar(s.readiness, tierByPct(s.readiness)) : '') + '<div class="small" style="display:flex;justify-content:space-between"><span class="muted">' + esc(s.summary) + '</span>' + (on ? '<b>' + s.readiness + '%</b>' : '') + '</div><span class="small mono muted">' + esc(s.repo) + (on ? ' · ' + n + ' показн.' : '') + '</span></button>';
    }).join('');
    var chip = $('#sys-chip'); chip.textContent = S.sys === 'all' ? 'Усі активні системи (' + ver().systems.length + ')' : srcName(S.sys);
  }
  function sysFrom(id) { var v = D.versions.filter(function (x) { return x.systems.indexOf(id) > -1; })[0]; return v ? v.id : 'v6.0'; }

  function renderOverview() {
    renderKpis(); renderSystems();
    var rs = rowsSys();
    // Вантажообіг
    var dp = D.dataport_chart, c1 = hsl('--chart-1'), cx = hsl('--chart-ctx');
    chart('ch-dp', { type: 'bar', data: { labels: dp.labels, datasets: [{ label: 'Фактичний вантажообіг, тис. т', data: dp.actual, backgroundColor: c1, borderRadius: 5, maxBarThickness: 34 }, { label: 'Пропускна спроможність, тис. т', data: dp.capacity, backgroundColor: cx, borderRadius: 5, maxBarThickness: 34 }] }, options: baseOpts() });
    legend('lg-dp', [['Факт', c1], ['Пропускна спроможність', cx]]);
    // Ризики
    var cnt = TIER_ORDER.map(function (t) { return rs.filter(function (r) { return r.riskLevel === t; }).length; });
    chart('ch-risk', { type: 'doughnut', data: { labels: TIER_ORDER.map(tierOpt), datasets: [{ data: cnt, backgroundColor: TIER_ORDER.map(function (t) { return hsl(TIERS[t].v); }), borderColor: hsl('--card'), borderWidth: 3, hoverOffset: 4 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '70%', animation: baseOpts().animation, plugins: { legend: { display: false }, tooltip: { enabled: false, external: externalTooltip }, ctr: { text: String(rs.length), sub: 'показників' } } } });
    legend('lg-risk', TIER_ORDER.map(function (t, i) { return [tierOpt(t) + ' · ' + cnt[i], hsl(TIERS[t].v)]; }));
    // Кластери
    var cl = {}; rs.forEach(function (r) { (cl[r.cluster] = cl[r.cluster] || []).push(r.tech_readiness_pct); });
    var ks = Object.keys(cl).sort(function (a, b) { return avg(cl[b]) - avg(cl[a]); });
    chart('ch-cl', { type: 'bar', data: { labels: ks, datasets: [{ label: 'Середня ТЕА, %', data: ks.map(function (k) { return Math.round(avg(cl[k]) * 10) / 10; }), backgroundColor: ks.map(function (k) { return hsl(TIERS[tierByPct(avg(cl[k]))].v); }), borderRadius: 5, maxBarThickness: 22 }] }, options: baseOpts({ indexAxis: 'y', scales: { x: { min: 0, max: 100, grid: { display: true, color: hsl('--border') } }, y: { grid: { display: false } } } }) });
    // Топ-5
    $('#top-risk').innerHTML = rs.slice().sort(function (a, b) { return b.risk_weight - a.risk_weight; }).slice(0, 5).map(function (r) {
      return '<button class="sys" type="button" data-open="' + r.id + '" style="gap:.3rem"><div style="display:flex;justify-content:space-between;gap:.5rem"><b>' + esc(r.entity) + '</b>' + badge(r.riskLevel) + '</div><span class="small muted">' + esc(r.indicator) + ' · <b>' + esc(r.displayValue) + '</b></span>' + bar(Math.round(r.risk_weight * 100), r.riskLevel) + '</button>';
    }).join('') || '<div class="empty">Немає даних для обраної системи</div>';
  }

  function renderFuel() {
    var fs = D.fuel.map(function (f) { return Object.assign({ k: kAvt(f), t: fuelTier(f.zPhys, f.cMaxWeek, f.contractPct, f.voucherDays, thrOf(f.name)) }, f); });
    var sh = function (n) { return n.replace(/\s*\(.*\)/, '').replace('Дунайський кластер', '').replace(/^ДП ВШ /, '').replace(/^(КП|ДУ|ДП) /, '').replace(/[«»]/g, ''); };
    chart('ch-fa', { type: 'bar', data: { labels: fs.map(function (f) { return sh(f.name); }), datasets: [{ label: 'K_авт, діб', data: fs.map(function (f) { return Math.round(f.k * 10) / 10; }), backgroundColor: fs.map(function (f) { return hsl(TIERS[f.t].v); }), borderRadius: 5, maxBarThickness: 40 }] }, options: baseOpts({ plugins: { thr: { lines: [{ v: 7, c: hsl('--high'), t: '7 діб' }, { v: 10, c: hsl('--critical'), t: '10 діб (МПРС)' }] } } }) });
    var cs = [hsl('--chart-1'), hsl('--chart-2'), hsl('--chart-3')];
    chart('ch-fl', { type: 'bar', data: { labels: fs.map(function (f) { return sh(f.name); }), datasets: [['Нафтобази', 'depot'], ['Бункери', 'bunker'], ['Талони', 'voucher']].map(function (d, i) { return { label: d[0] + ', т', data: fs.map(function (f) { return f.storage[d[1]]; }), backgroundColor: cs[i], borderRadius: 3, maxBarThickness: 40 }; }) }, options: baseOpts({ scales: { x: { stacked: true }, y: { stacked: true } } }) });
    legend('lg-fl', [['Нафтобази', cs[0]], ['Бункери плавзасобів', cs[1]], ['Талони/картки', cs[2]]]);
    $('#tea-list').innerHTML = D.tea.map(function (t) { return '<div class="tea-row"><div class="h"><span>' + esc(t.title) + '</span><span>' + fmt(t.pct) + '%</span></div>' + bar(t.pct, t.status) + '<div class="small muted">' + badge(t.status) + ' ' + esc(t.note) + '</div></div>'; }).join('');
    $('#sim-presets').innerHTML = ['МПРС', 'Укрводшлях', 'АМПУ'].map(function (n) { return '<button class="chip" type="button" data-preset="' + n + '">Пресет: ' + n + '</button>'; }).join('');
    simCalc();
  }
  function simVal(id) { return Math.max(0, parseFloat($('#' + id).value) || 0); }
  function simCalc() {
    var z = simVal('s-z'), nz = simVal('s-nz'), c = Math.max(.1, simVal('s-c')), k = Math.min(100, simVal('s-k')), v = simVal('s-v'), thr = +$('#s-t').value;
    var daily = c / 7, ka = z / daily, zo = Math.max(0, z - nz), ko = zo / daily, t = fuelTier(z, c, k, v, thr), why = [];
    if (ka < thr) why.push('K_авт = ' + fmt(ka) + ' діб < порогу ' + thr + ' діб'); if (k === 0) why.push('контрактування 0%'); if (v <= 14) why.push('талони спливають за ' + v + ' діб');
    var dec = { critical: 'Спрацювали критичні тригери (' + why.join('; ') + '). Ініціювати терміновий перерозподіл у межах кластера, звернення до Мінекономіки/Держрезерву та щоденний контроль ДМВВТ.', high: 'Автономність 7–14 діб. Вимагати від керівника ДП графік відвантажень і дозавантажити бункери флоту до 90–100%.', moderate: 'Контролювати статус закупівлі у Prozorro (контрактування ' + k + '%) і превентивно скоригувати фінплан ДП за статтею ПММ.', normal: 'Штатний щотижневий моніторинг без регуляторного втручання.' }[t];
    $('#o-k').textContent = fmt(ka) + ' діб'; $('#o-z').textContent = fmt(zo) + ' т'; $('#o-ko').textContent = fmt(ko) + ' діб'; $('#o-t').innerHTML = badge(t); $('#o-d').textContent = dec;
    $('#o-k').style.color = hsl(TIERS[t].v);
  }
  function simPreset(n) {
    var f = D.fuel.filter(function (x) { return x.name.indexOf(n) > -1; })[0]; if (!f) return;
    var set = function (id, v) { $('#' + id).value = Math.round(v); var r = $('input[data-for="' + id + '"]'); if (r) r.value = Math.round(v); };
    set('s-z', f.zPhys); set('s-nz', f.nz); set('s-c', f.cMaxWeek); set('s-k', f.contractPct); set('s-v', f.voucherDays); $('#s-t').value = String(thrOf(f.name)); simCalc();
  }

  function renderNanu() {
    var d = dims(), nan = avg(d), lv = resLevel(nan), g = game(), c1 = hsl('--chart-1');
    $('#nanu-chip').textContent = 'R_НАНУ = ' + fmt(nan) + '% · ' + lv[1]; $('#nanu-chip').className = 'badge ' + TIERS[lv[0]].cls;
    $('#alpha').value = S.alpha; $('#alpha-n').value = S.alpha;
    $('#game-best').textContent = 'Рекомендовано: ' + g.best.s.name.replace(/\s*\(.*\)$/, '');
    $('#game-body').innerHTML = g.res.map(function (r) { var b = r === g.best; return '<tr style="' + (b ? 'background:' + hsl('--normal', .08) : '') + '"><td><b>' + esc(r.s.name.replace(/\s*\(.*\)$/, '')) + '</b>' + (b ? ' ' + badge('normal', 'оптимум') : '') + '</td><td class="num">' + r.s.e1 + '</td><td class="num">' + r.s.e2 + '</td><td class="num">' + r.s.e3 + '</td><td class="num">' + fmt(r.wald) + '</td><td class="num"><b>' + fmt(r.h) + '</b></td></tr>'; }).join('');
    chart('ch-game', { type: 'bar', data: { labels: g.res.map(function (r) { return r.s.id; }), datasets: [{ label: 'Вальд (min)', data: g.res.map(function (r) { return r.wald; }), backgroundColor: hsl('--chart-ctx'), borderRadius: 5, maxBarThickness: 36 }, { label: 'Гурвіц H(α)', data: g.res.map(function (r) { return Math.round(r.h * 10) / 10; }), backgroundColor: g.res.map(function (r) { return r === g.best ? hsl('--normal') : c1; }), borderRadius: 5, maxBarThickness: 36 }] }, options: baseOpts({ scales: { y: { min: 0, max: 100 } } }) });
    chart('ch-nanu', { type: 'radar', data: { labels: D.nanu.labels, datasets: [{ label: 'Базовий сценарій', data: D.nanu.base, borderColor: hsl('--chart-ctx'), borderDash: [5, 4], backgroundColor: 'transparent', pointRadius: 0, borderWidth: 1.5 }, { label: 'Поточний сценарій, %', data: d, borderColor: c1, backgroundColor: hsl('--chart-1', .2), pointBackgroundColor: c1, borderWidth: 2 }] }, options: { responsive: true, maintainAspectRatio: false, animation: baseOpts().animation, plugins: { legend: { display: true, position: 'bottom', labels: { color: hsl('--muted-foreground'), usePointStyle: true, boxWidth: 8 } }, tooltip: { enabled: false, external: externalTooltip } }, scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, backdropColor: 'transparent', color: hsl('--muted-foreground') }, grid: { color: hsl('--border') }, angleLines: { color: hsl('--border') }, pointLabels: { color: hsl('--foreground'), font: { size: 11 } } } } } });
    $('#stress-list').innerHTML = D.nanu.stress.map(function (s) { return '<label class="stress"><input type="checkbox" data-stress="' + s.id + '"' + (S.stress[s.id] ? ' checked' : '') + '><div><b>' + esc(s.title) + '</b><div class="small muted">' + esc(s.note) + '</div></div></label>'; }).join('');
    var i = info(rows()); $('#i-h').textContent = i.h.toFixed(3) + ' біт'; $('#i-n').textContent = fmt(i.norm) + '%'; $('#i-hhi').textContent = Math.round(i.hhi);
    $('#i-txt').textContent = (i.hhi < 1000 ? 'HHI < 1000: ризик розподілено рівномірно між об\'єктами — низька концентрація, немає єдиної точки відмови.' : i.hhi < 1800 ? 'HHI 1000–1800: помірна концентрація ризику; слід стежити за групою об\'єктів із найбільшою вагою.' : 'HHI > 1800: ризик зосереджено в кількох об\'єктах — висока залежність від них.') + ' Розрахунок виконано за розподілом ваг ризику ' + rows().length + ' показників.';
  }
  function renderSecurity() {
    var rs = rows().filter(function (r) { return r.systemId === 'portsecurity'; }), cl = {};
    rs.forEach(function (r) { (cl[r.cluster] = cl[r.cluster] || []).push(r.tech_readiness_pct); });
    var ks = Object.keys(cl);
    chart('ch-sec', { type: 'bar', data: { labels: ks, datasets: [{ label: 'Готовність, %', data: ks.map(function (k) { return Math.round(avg(cl[k]) * 10) / 10; }), backgroundColor: ks.map(function (k) { return hsl(TIERS[tierByPct(avg(cl[k]))].v); }), borderRadius: 5, maxBarThickness: 44 }] }, options: baseOpts({ scales: { y: { min: 0, max: 100 } } }) });
  }
  function renderProzorro() {
    var t = D.prozorro, tot = t.reduce(function (s, x) { return s + x.budget_mln; }, 0), cov = avg(t.map(function (x) { return x.coverage_pct; })), by = function (st) { return t.filter(function (x) { return x.status === st; }); };
    var k = [['Загальний бюджет', fmt2(tot, 1), 'млн ₴', t.length + ' процедур', '--chart-3'], ['Середнє покриття', fmt2(cov, 1), '%', 'контрактування ПММ', '--chart-1'], ['Критичні зриви', by('critical').length, '', fmt2(by('critical').reduce(function (s, x) { return s + x.budget_mln; }, 0), 2) + ' млн ₴ під ризиком', '--critical'], ['Договори укладено', by('contracted').length, '', fmt2(by('contracted').reduce(function (s, x) { return s + x.budget_mln; }, 0), 1) + ' млн ₴', '--normal']];
    $('#pz-kpis').innerHTML = k.map(function (x) { return '<div class="kpi card" style="--kc:' + hsl(x[4]) + '"><div class="k-l">' + x[0] + '</div><div class="k-v">' + x[1] + '<small>' + x[2] + '</small></div><div class="k-d muted">' + esc(x[3]) + '</div></div>'; }).join('');
    var ord = ['critical', 'tendering', 'contracted'];
    chart('ch-pz', { type: 'doughnut', data: { labels: ord.map(function (o) { return PZ[o].label; }), datasets: [{ data: ord.map(function (o) { return Math.round(by(o).reduce(function (s, x) { return s + x.budget_mln; }, 0) * 100) / 100; }), backgroundColor: ord.map(function (o) { return hsl(TIERS[PZ[o].tier].v); }), borderColor: hsl('--card'), borderWidth: 3 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '68%', animation: baseOpts().animation, plugins: { legend: { display: false }, tooltip: { enabled: false, external: externalTooltip }, ctr: { text: fmt2(tot, 0), sub: 'млн ₴' } } } });
    legend('lg-pz', ord.map(function (o) { return [PZ[o].label, hsl(TIERS[PZ[o].tier].v)]; }));
    $('#needs-list').innerHTML = rows().filter(function (r) { return r.systemId === 'needslist'; }).sort(function (a, b) { return b.risk_weight - a.risk_weight; }).map(function (r) { return '<button class="sys" type="button" data-open="' + r.id + '" style="gap:.3rem"><div style="display:flex;justify-content:space-between;gap:.5rem"><b>' + esc(r.entity) + '</b>' + badge(r.riskLevel) + '</div><span class="small muted">' + esc(r.indicator) + ' · <b>' + esc(r.displayValue) + '</b></span></button>'; }).join('') || '<div class="empty">NeedsList недоступний у цій версії</div>';
  }
  function renderMatrix() {
    var srcs = D.sources, ok = ver().systems;
    $('#mx-head').innerHTML = '<th>Порт / підприємство / кластер</th>' + srcs.map(function (s) { return '<th>' + esc(s.name) + '</th>'; }).join('');
    $('#mx-chips').innerHTML = TIER_ORDER.map(function (t) { return '<button class="chip" type="button" data-mxt="' + t + '" aria-pressed="' + S.mxTier.has(t) + '">' + tierOpt(t) + '</button>'; }).join('');
    var q = S.mxQ.trim().toLowerCase();
    var list = D.cross.filter(function (r) { return (!q || r.port.toLowerCase().indexOf(q) > -1) && (!S.mxTier.size || r.cells.some(function (c) { return S.mxTier.has(c.tier) && ok.indexOf(c.sys) > -1; })); });
    $('#mx-body').innerHTML = list.map(function (r) {
      return '<tr><td><b>' + esc(r.port) + '</b></td>' + srcs.map(function (s) {
        var c = r.cells.filter(function (x) { return x.sys === s.id; })[0]; if (!c) return '<td>—</td>';
        var na = s.enabled && ok.indexOf(s.id) < 0, off = na || c.tier === 'planned', hit = S.mxTier.size && S.mxTier.has(c.tier) && !off;
        return '<td><button class="mx-cell ' + TIERS[off ? 'planned' : c.tier].cls + '" type="button"' + (off || !c.itemId ? ' disabled' : ' data-open="' + c.itemId + '"') + ' style="' + (hit ? 'box-shadow:0 0 0 2px ' + hsl(TIERS[c.tier].v) : '') + '"><b>' + esc(na ? '—' : c.label) + '</b><span>' + esc(na ? 'з ' + sysFrom(s.id) : c.sub) + '</span></button></td>';
      }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="7"><div class="empty">Жодного об\'єкта за цим фільтром</div></td></tr>';
  }

  /* ---------- Каркас: навігація, версії, перемикачі ---------- */
  function renderNav() {
    var cnt = { registry: rows().length, fuel: D.fuel.length, security: rows().filter(function (r) { return r.systemId === 'portsecurity'; }).length, prozorro: D.prozorro.length };
    $('#nav').innerHTML = TABS.map(function (t, i) {
      var on = hasTab(t.id);
      return '<button class="nav-btn" role="tab" type="button" data-tab="' + t.id + '" aria-selected="' + (S.tab === t.id) + '"' + (on ? '' : ' disabled title="Доступно з ' + t.from + '"') + '>' + icon(t.icon) + '<span class="lbl">' + esc(t.label) + '</span>' + (on && cnt[t.id] ? '<span class="cnt">' + cnt[t.id] + '</span>' : (on ? '' : '<span class="cnt">' + t.from + '</span>')) + '</button>';
    }).join('');
  }
  function renderVersions() {
    $('#ver-seg').innerHTML = D.versions.map(function (v) { return '<button type="button" data-ver="' + v.id + '" aria-pressed="' + (v.id === S.version) + '" title="' + esc(v.badge) + '">' + v.id + '</button>'; }).join('');
    $('#ver-chip').textContent = ver().badge; $('#ver-banner').innerHTML = '<b>' + esc(ver().badge) + '</b><span class="muted">' + esc(ver().desc) + '</span><span class="small mono muted" style="margin-left:auto">Актуально на ' + new Date(D.meta.release_date).toLocaleDateString('uk-UA') + '</span>';
    $('#foot-date').textContent = 'Версія даних: ' + new Date(D.meta.release_date).toLocaleDateString('uk-UA');
  }
  function showTab(id, noAnim) {
    if (!hasTab(id)) id = 'overview';
    S.tab = id; store.set('tab', id);
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + id); });
    $('#view-title').textContent = TABS.filter(function (t) { return t.id === id; })[0].label;
    renderNav(); killCharts();
    var fn = { overview: renderOverview, fuel: renderFuel, nanu: renderNanu, security: renderSecurity, prozorro: renderProzorro, matrix: renderMatrix }[id]; if (fn) fn();
    var pane = $('#view-' + id);
    if (!tablesBuilt) { buildTables(); tablesBuilt = true; }
    Object.keys(tbl).forEach(function (k) { tbl[k].refresh(); });
    applyFolds(); animateBars(pane); if (!noAnim) enter(pane);
    try { history.replaceState(null, '', '#' + id + '&v=' + S.version); } catch (e) { /* file:// */ }
    updateFoldBtn();
  }
  function rerender() { var p = S.tab; tbl = {}; tablesBuilt = false; renderVersions(); renderNav(); showTab(p, true); enter($('#view-' + S.tab)); $('#word-n').textContent = S.words.size; }
  function setVersion(v) { S.version = v; store.set('version', v); if (S.sys !== 'all' && ver().systems.indexOf(S.sys) < 0) S.sys = 'all'; rerender(); toast('Увімкнено ' + ver().badge); }
  function setTheme(t) { root.dataset.theme = t; store.set('theme', t); try { localStorage.setItem('mvvt.theme', t); } catch (e) { /* */ } $('#btn-theme').innerHTML = icon(t === 'dark' ? 'sun' : 'moon'); showTab(S.tab, true); }
  function persistWords() { store.set('words', Array.from(S.words)); $('#word-n').textContent = S.words.size; }

  /* Згортання блоків */
  function applyFolds() {
    var saved = store.get('folds', {});
    $$('.card.fold').forEach(function (c) { c.classList.toggle('closed', !!saved[c.dataset.fold]); var b = c.querySelector('.fold-btn'); if (b) b.setAttribute('aria-expanded', String(!saved[c.dataset.fold])); });
  }
  function toggleFold(card, force) {
    var f = store.get('folds', {}), closed = force == null ? !card.classList.contains('closed') : force;
    card.classList.toggle('closed', closed); f[card.dataset.fold] = closed; store.set('folds', f);
    var b = card.querySelector('.fold-btn'); if (b) b.setAttribute('aria-expanded', String(!closed));
    if (!closed) { anim(card.querySelector('.card-b'), { opacity: [0, 1], transform: ['translateY(-6px)', 'translateY(0px)'] }, { duration: .3 }); Object.keys(charts).forEach(function (k) { try { charts[k].resize(); } catch (e) { /* */ } }); }
  }
  function updateFoldBtn() {
    var cards = $$('#view-' + S.tab + ' .card.fold'), b = $('#btn-fold-all'); b.style.display = cards.length ? '' : 'none';
    var allClosed = cards.length && cards.every(function (c) { return c.classList.contains('closed'); });
    b.querySelector('span').textContent = allClosed ? 'Розгорнути блоки' : 'Згорнути блоки'; b.querySelector('use').setAttribute('href', allClosed ? '#i-unfold' : '#i-fold'); b.dataset.state = allClosed ? 'closed' : 'open';
  }

  /* ---------- Модалки ---------- */
  var lastFocus = null;
  function openOverlay(id) {
    lastFocus = document.activeElement; var o = document.getElementById(id); o.hidden = false;
    anim(o.firstElementChild, { opacity: [0, 1], transform: ['translateY(12px) scale(.98)', 'translateY(0px) scale(1)'] }, { duration: .25 });
    var f = o.querySelector('input,button'); if (f) setTimeout(function () { f.focus(); }, 30);
  }
  function closeOverlays() { $$('.overlay').forEach(function (o) { o.hidden = true; }); if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) { /* */ } }
  var detailId = null;
  function openGeneric(o) {
    detailId = null; $('#dd-title').textContent = o.title; $('#dd-sub').textContent = o.sub || '';
    $('#dd-body').innerHTML = '<div style="margin-bottom:.8rem">' + badge(o.tier, o.tierText) + '</div><dl class="dl">' + o.fields.map(function (f) { return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join('') + '</dl>' + (o.text ? '<div class="well" style="margin-top:1rem"><div class="lbl-s">Рекомендація / рішення</div><p style="margin:.3rem 0 0">' + esc(o.text) + '</p></div>' : '');
    $('#dd-word').style.display = 'none'; openOverlay('dlg-detail');
  }
  function openDetail(id) {
    var r = byId(id); if (!r) return; detailId = id;
    var f = [['Система', r.systemName], ['Кластер', r.cluster], ['Значення', r.displayValue], ['ТЕА', fmt(r.tech_readiness_pct) + '%'], ['Вага ризику', r.risk_weight.toFixed(2)]];
    Object.keys(r.extra_metrics || {}).forEach(function (k) { f.push([k.replace(/_/g, ' '), r.extra_metrics[k]]); });
    $('#dd-title').textContent = r.entity; $('#dd-sub').textContent = r.indicator;
    $('#dd-body').innerHTML = '<div style="margin-bottom:.8rem">' + badge(r.riskLevel) + '</div><dl class="dl">' + f.map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl><div class="well" style="margin-top:1rem"><div class="lbl-s">Рекомендація ДМВВТ</div><p style="margin:.3rem 0 0">' + esc(r.recommendation) + '</p></div>';
    var b = $('#dd-word'); b.style.display = ''; var upd = function () { b.innerHTML = icon(S.words.has(id) ? 'check' : 'file') + (S.words.has(id) ? 'У звіті Word — прибрати' : 'Додати у звіт Word'); }; upd();
    b.onclick = function () { if (S.words.has(id)) S.words.delete(id); else S.words.add(id); persistWords(); upd(); if (tbl.registry) tbl.registry.update(true); };
    openOverlay('dlg-detail');
  }

  /* Word */
  function wordText() {
    var sel = D.registry.filter(function (r) { return S.words.has(r.id); }), a = D.registry, d = new Date().toLocaleDateString('uk-UA');
    var L = ['МВВТ UNIFIED COMMAND CENTER — ОПЕРАТИВНИЙ ЗВІТ', 'Версія платформи: ' + S.version + ' · Дата: ' + d, '', 'ЗВЕДЕНІ ПОКАЗНИКИ', '• Середня ТЕА: ' + fmt(avg(a.map(function (r) { return r.tech_readiness_pct; }))) + '%', '• Автономність ПММ K_авт (середня): ' + fmt(avg(D.fuel.map(kAvt))) + ' діб', '• R_НАНУ: ' + fmt(avg(dims())) + '%', '• Критичних об\'єктів: ' + a.filter(function (r) { return r.riskLevel === 'critical'; }).length, '', 'ОБРАНІ ПОКАЗНИКИ (' + sel.length + ')', ''];
    sel.forEach(function (r, i) { L.push((i + 1) + '. ' + r.entity + ' [' + r.riskLabel + ']', '   Система: ' + r.systemName + ' · Кластер: ' + r.cluster, '   ' + r.indicator + ': ' + r.displayValue + ' · ТЕА ' + fmt(r.tech_readiness_pct) + '% · вага ризику ' + r.risk_weight.toFixed(2), '   Рекомендація: ' + r.recommendation, ''); });
    return L.join('\n');
  }
  function wordHtml() {
    var sel = D.registry.filter(function (r) { return S.words.has(r.id); }), a = D.registry, d = new Date().toLocaleDateString('uk-UA'), e = esc;
    var th = 'style="background:#0f172a;color:#fff;padding:5px 8px;text-align:left;font-size:10pt"', td = 'style="border:1px solid #cbd5e1;padding:5px 8px;font-size:10pt;vertical-align:top"';
    var col = { critical: '#dc2626', high: '#ea580c', moderate: '#a16207', normal: '#15803d' };
    var fuelRows = D.fuel.map(function (f) { var t = fuelTier(f.zPhys, f.cMaxWeek, f.contractPct, f.voucherDays, thrOf(f.name)); return '<tr><td ' + td + '>' + e(f.name) + '</td><td ' + td + '>' + fmt(f.zPhys) + '</td><td ' + td + '>' + fmt(f.nz) + '</td><td ' + td + '>' + fmt(kAvt(f)) + '</td><td ' + td + '><b style="color:' + col[t] + '">' + tierOpt(t) + '</b></td></tr>'; }).join('');
    return '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Звіт МВВТ</title><style>body{font-family:Calibri,Arial,sans-serif;color:#0f172a}h1{font-size:18pt;color:#0f172a}h2{font-size:13pt;color:#1d4ed8;border-bottom:1px solid #cbd5e1;padding-bottom:3px}table{border-collapse:collapse;width:100%}</style></head><body>' +
      '<h1>МВВТ Unified Command Center — оперативний звіт</h1><p>Версія платформи: <b>' + S.version + '</b> · Дата формування: <b>' + d + '</b> · Автор: ' + e(D.meta.author) + '</p>' +
      '<h2>Зведені показники</h2><table><tr><td ' + td + '>Середня ТЕА</td><td ' + td + '><b>' + fmt(avg(a.map(function (r) { return r.tech_readiness_pct; }))) + '%</b></td><td ' + td + '>K_авт (середня)</td><td ' + td + '><b>' + fmt(avg(D.fuel.map(kAvt))) + ' діб</b></td></tr><tr><td ' + td + '>R_НАНУ</td><td ' + td + '><b>' + fmt(avg(dims())) + '%</b></td><td ' + td + '>Критичних об\'єктів</td><td ' + td + '><b>' + a.filter(function (r) { return r.riskLevel === 'critical'; }).length + '</b></td></tr></table>' +
      '<h2>Обрані показники (' + sel.length + ')</h2><table><tr><th ' + th + '>№</th><th ' + th + '>Об\'єкт</th><th ' + th + '>Система</th><th ' + th + '>Показник</th><th ' + th + '>Значення</th><th ' + th + '>ТЕА</th><th ' + th + '>Статус</th></tr>' +
      sel.map(function (r, i) { return '<tr><td ' + td + '>' + (i + 1) + '</td><td ' + td + '><b>' + e(r.entity) + '</b><br>' + e(r.cluster) + '</td><td ' + td + '>' + e(r.systemName) + '</td><td ' + td + '>' + e(r.indicator) + '</td><td ' + td + '>' + e(r.displayValue) + '</td><td ' + td + '>' + fmt(r.tech_readiness_pct) + '%</td><td ' + td + '><b style="color:' + col[r.riskLevel] + '">' + e(r.riskLabel) + '</b></td></tr><tr><td ' + td + '></td><td colspan="6" ' + td + '><i>Рекомендація:</i> ' + e(r.recommendation) + '</td></tr>'; }).join('') + '</table>' +
      '<h2>Кризовий облік ПММ</h2><table><tr><th ' + th + '>Підприємство</th><th ' + th + '>Z_фіз, т</th><th ' + th + '>НЗ, т</th><th ' + th + '>K_авт, діб</th><th ' + th + '>Світлофор</th></tr>' + fuelRows + '</table></body></html>';
  }
  function renderWord() {
    $('#w-list').innerHTML = D.registry.map(function (r) { return '<label><input type="checkbox" data-w="' + r.id + '"' + (S.words.has(r.id) ? ' checked' : '') + '><span style="flex:1">' + esc(r.entity) + ' <span class="muted small">· ' + esc(r.systemName) + '</span></span>' + badge(r.riskLevel) + '</label>'; }).join('');
    $('#w-prev').textContent = wordText(); $('#dw-count').textContent = 'Обрано показників: ' + S.words.size + ' із ' + D.registry.length; $('#word-n').textContent = S.words.size;
  }
  function setWords(fn) { S.words = new Set(D.registry.filter(fn).map(function (r) { return r.id; })); persistWords(); renderWord(); if (tbl.registry) tbl.registry.update(true); }

  /* Палітра команд */
  var cmdIdx = 0, cmdItems = [];
  function cmdAll() {
    var a = [];
    TABS.forEach(function (t) { if (hasTab(t.id)) a.push({ g: 'Перейти', t: t.label, run: function () { showTab(t.id); } }); });
    D.versions.forEach(function (v) { a.push({ g: 'Версія', t: 'Перемкнути на ' + v.badge, run: function () { setVersion(v.id); } }); });
    a.push({ g: 'Команди', t: 'Перемкнути тему (світла/темна)', run: function () { setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'); } });
    a.push({ g: 'Команди', t: 'Експорт у Word', run: function () { renderWord(); openOverlay('dlg-word'); } });
    a.push({ g: 'Команди', t: 'Оновити дані', run: reload });
    a.push({ g: 'Команди', t: 'Згорнути/розгорнути бічне меню', run: toggleSide });
    a.push({ g: 'Команди', t: 'Скинути збережені налаштування', run: function () { try { Object.keys(localStorage).filter(function (k) { return k.indexOf('mvvt.') === 0; }).forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* */ } location.reload(); } });
    rows().forEach(function (r) { a.push({ g: "Об'єкти", t: r.entity + ' — ' + r.indicator, s: r.riskLabel, run: function () { openDetail(r.id); } }); });
    if (hasTab('fuel')) D.fuel.forEach(function (f) { a.push({ g: 'ПММ', t: f.name, s: 'K_авт ' + fmt(kAvt(f)), run: function () { showTab('fuel'); } }); });
    if (hasTab('prozorro')) D.prozorro.forEach(function (p) { a.push({ g: 'Prozorro', t: p.buyer + ' — ' + p.item, s: p.budget, run: function () { showTab('prozorro'); } }); });
    return a;
  }
  function renderCmd() {
    var q = $('#cmd-q').value.trim().toLowerCase(), all = cmdAll();
    cmdItems = all.filter(function (i) { return !q || (i.g + ' ' + i.t).toLowerCase().indexOf(q) > -1; }).slice(0, 40);
    if (cmdIdx >= cmdItems.length) cmdIdx = 0; var g = '';
    $('#cmd-list').innerHTML = cmdItems.map(function (i, n) { var h = i.g !== g ? '<li class="grp" role="presentation">' + esc(i.g) + '</li>' : ''; g = i.g; return h + '<li role="option" data-n="' + n + '" aria-selected="' + (n === cmdIdx) + '">' + esc(i.t) + (i.s ? '<small>' + esc(i.s) + '</small>' : '') + '</li>'; }).join('') || '<li class="grp">Нічого не знайдено</li>';
    var sel = $('#cmd-list [aria-selected="true"]'); if (sel) sel.scrollIntoView({ block: 'nearest' });
  }
  function runCmd(n) { var i = cmdItems[n]; if (!i) return; closeOverlays(); setTimeout(i.run, 20); }

  /* Прочее */
  function toggleSide() { document.body.classList.toggle('side-collapsed'); store.set('side', document.body.classList.contains('side-collapsed')); setTimeout(function () { Object.keys(charts).forEach(function (k) { try { charts[k].resize(); } catch (e) { /* */ } }); }, 300); }
  function reload() {
    var btn = $('#btn-reload'); btn.disabled = true;
    fetch('data/unified.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
      if (!j.registry) throw new Error('bad'); D = j; window.MVVT_DATA = j; $('#foot-src').textContent = 'Джерело: data/unified.json (' + new Date().toLocaleTimeString('uk-UA') + ')'; rerender(); toast('Дані оновлено з data/unified.json');
    }).catch(function () { toast('Використовується вбудований набір даних (fetch недоступний у режимі file://)'); }).then(function () { btn.disabled = false; });
  }
  function setDensity(d) { root.dataset.density = d; store.set('density', d); $('.d-lbl').textContent = d === 'compact' ? 'Компактна' : 'Звичайна'; }

  /* ---------- Події ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target, x;
    if ((x = t.closest('[data-tab]'))) { if (!x.disabled) showTab(x.dataset.tab); return; }
    if ((x = t.closest('[data-ver]'))) { setVersion(x.dataset.ver); return; }
    if ((x = t.closest('[data-go]'))) { showTab(x.dataset.go); return; }
    if ((x = t.closest('[data-sys]'))) { S.sys = S.sys === x.dataset.sys ? 'all' : x.dataset.sys; renderSystems(); killCharts(); renderOverview(); animateBars($('#view-overview')); if (tbl.registry) tbl.registry.refresh(); return; }
    if ((x = t.closest('[data-open]'))) { if (!x.disabled) openDetail(x.dataset.open); return; }
    if ((x = t.closest('[data-preset]'))) { simPreset(x.dataset.preset); return; }
    if ((x = t.closest('[data-mxt]'))) { var k = x.dataset.mxt; if (S.mxTier.has(k)) S.mxTier.delete(k); else S.mxTier.add(k); renderMatrix(); return; }
    if ((x = t.closest('.fold-h'))) { if (!t.closest('.chip,.badge,.btn')) toggleFold(x.closest('.card')); return; }
    if (t.closest('[data-close]') || t.classList.contains('overlay')) { closeOverlays(); return; }
  });
  document.addEventListener('keydown', function (e) {
    var mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#cmd-q').value = ''; cmdIdx = 0; renderCmd(); openOverlay('dlg-cmd'); return; }
    if (e.key === 'Escape') { closeOverlays(); return; }
    var inCmd = !$('#dlg-cmd').hidden;
    if (inCmd) {
      if (e.key === 'ArrowDown') { e.preventDefault(); cmdIdx = Math.min(cmdItems.length - 1, cmdIdx + 1); renderCmd(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); cmdIdx = Math.max(0, cmdIdx - 1); renderCmd(); }
      if (e.key === 'Enter') { e.preventDefault(); runCmd(cmdIdx); }
      return;
    }
    if (e.altKey && /^[1-7]$/.test(e.key)) { var tb = TABS[+e.key - 1]; if (tb && hasTab(tb.id)) { e.preventDefault(); showTab(tb.id); } return; }
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { var si = $('#view-' + S.tab + ' input[data-r="q"]') || $('#mx-q'); if (si && si.offsetParent) { e.preventDefault(); si.focus(); } }
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('kpi')) showTab(e.target.dataset.go);
  });
  $('#cmd-q').addEventListener('input', function () { cmdIdx = 0; renderCmd(); });
  $('#cmd-list').addEventListener('click', function (e) { var li = e.target.closest('[data-n]'); if (li) runCmd(+li.dataset.n); });
  $('#btn-cmd').addEventListener('click', function () { $('#cmd-q').value = ''; cmdIdx = 0; renderCmd(); openOverlay('dlg-cmd'); });
  $('#btn-theme').addEventListener('click', function () { setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'); });
  $('#btn-density').addEventListener('click', function () { setDensity(root.dataset.density === 'compact' ? 'comfortable' : 'compact'); });
  $('#btn-side').addEventListener('click', toggleSide);
  $('#btn-print').addEventListener('click', function () { window.print(); });
  $('#btn-reload').addEventListener('click', reload);
  $('#btn-word').addEventListener('click', function () { renderWord(); openOverlay('dlg-word'); });
  $('#btn-fold-all').addEventListener('click', function () { var close = this.dataset.state !== 'closed'; $$('#view-' + S.tab + ' .card.fold').forEach(function (c) { toggleFold(c, close); }); updateFoldBtn(); });
  document.addEventListener('click', function (e) { if (e.target.closest('.fold-h')) setTimeout(updateFoldBtn, 0); });
  // Word
  $('#w-list').addEventListener('change', function (e) { var id = e.target.dataset.w; if (!id) return; if (e.target.checked) S.words.add(id); else S.words.delete(id); persistWords(); renderWord(); if (tbl.registry) tbl.registry.update(true); });
  $('#w-all').addEventListener('click', function () { setWords(function () { return true; }); });
  $('#w-crit').addEventListener('click', function () { setWords(function (r) { return r.riskLevel === 'critical'; }); });
  $('#w-high').addEventListener('click', function () { setWords(function (r) { return r.riskLevel === 'critical' || r.riskLevel === 'high'; }); });
  $('#w-none').addEventListener('click', function () { setWords(function () { return false; }); });
  $('#w-copy').addEventListener('click', function () { var t = wordText(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Текст звіту скопійовано'); }).catch(function () { toast('Не вдалося скопіювати — скористайтеся завантаженням .doc'); }); });
  $('#w-dl').addEventListener('click', function () { if (!S.words.size) { toast('Оберіть хоча б один показник'); return; } download('﻿' + wordHtml(), 'mvvt-zvit-' + S.version + '-' + new Date().toISOString().slice(0, 10) + '.doc', 'application/msword'); toast('Звіт Word збережено (' + S.words.size + ' показників)'); });
  // Симулятор
  ['s-z', 's-nz', 's-c', 's-k', 's-v'].forEach(function (id) { $('#' + id).addEventListener('input', function (e) { var r = $('input[data-for="' + id + '"]'); if (r) r.value = e.target.value; simCalc(); }); });
  $$('input[data-for]').forEach(function (r) { r.addEventListener('input', function () { $('#' + r.dataset.for).value = r.value; simCalc(); }); });
  $('#s-t').addEventListener('change', simCalc);
  // Гурвіц + стрес
  function setAlpha(v) { S.alpha = Math.max(0, Math.min(1, parseFloat(v) || 0)); store.set('alpha', S.alpha); renderNanu(); }
  $('#alpha').addEventListener('input', function (e) { setAlpha(e.target.value); });
  $('#alpha-n').addEventListener('change', function (e) { setAlpha(e.target.value); });
  $('#stress-list').addEventListener('change', function (e) { var id = e.target.dataset.stress; if (!id) return; S.stress[id] = e.target.checked; store.set('stress', S.stress); renderNanu(); });
  // Матриця
  $('#mx-q').addEventListener('input', function (e) { S.mxQ = e.target.value; renderMatrix(); });
  $('#mx-reset').addEventListener('click', function () { S.mxQ = ''; S.mxTier.clear(); $('#mx-q').value = ''; renderMatrix(); });
  window.addEventListener('hashchange', function () { var m = location.hash.match(/^#([a-z]+)/); if (m && m[1] !== S.tab && hasTab(m[1])) showTab(m[1]); });

  /* ---------- Старт ---------- */
  (function init() {
    if (store.get('side', false) && window.innerWidth > 860) document.body.classList.add('side-collapsed');
    setDensity(store.get('density', 'comfortable'));
    $('#btn-theme').innerHTML = icon(root.dataset.theme === 'dark' ? 'sun' : 'moon');
    var h = location.hash.match(/^#([a-z]+)(?:&v=(v\d\.\d))?/);
    if (h && h[2] && D.versions.some(function (v) { return v.id === h[2]; })) S.version = h[2];
    var start = (h && h[1]) || store.get('tab', 'overview');
    renderVersions(); persistWords(); showTab(TABS.some(function (t) { return t.id === start; }) ? start : 'overview');
  })();
})();
