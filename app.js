/* ============================================================
   우리의 하트 달력 — 단독 PWA
   은혜(❤️)와 윤이(💚)의 생리일·예상 생리일·배란일을 한 달력에.
   민감한 건강 기록이므로 서버로 보내지 않고 이 폰(localStorage)에만 저장합니다.
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'heart_calendar_v1';
  var LOCK_SESSION_KEY = 'heart_calendar_unlocked';
  var DAY_MS = 86400000;

  var PROFILES = [
    { id: 'mom', name: '은혜', emoji: '❤️', color: '#E85D66', spot: '#B85C86' },
    { id: 'yun', name: '윤이', emoji: '💚', color: '#4FA664', spot: '#2F9E92' }
  ];
  /* 부정출혈은 생리 주기·기간·예정일·배란일 계산에 쓰지 않고 화면에 따로 표시만 합니다. */
  var PMAP = {};
  PROFILES.forEach(function (p) { PMAP[p.id] = p; });

  var HEART_PATH = 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';

  /* ---------------- 날짜 유틸 ---------------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) {
    var a = s.split('-').map(Number);
    return new Date(a[0], a[1] - 1, a[2]);
  }
  function todayStr() { return ymd(new Date()); }
  function addDays(s, n) {
    var d = parseYmd(s);
    d.setDate(d.getDate() + n);
    return ymd(d);
  }
  function diffDays(a, b) {
    return Math.round((parseYmd(b) - parseYmd(a)) / DAY_MS);
  }
  function isDateStr(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function mmdd(s) {
    var a = s.split('-').map(Number);
    return a[1] + '월 ' + a[2] + '일';
  }
  function weekdayKo(s) { return '일월화수목금토'[parseYmd(s).getDay()]; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function escAttr(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------------- 저장 데이터 ---------------- */
  function defaultProfile(id) {
    return { cycle: 28, period: 5, autoAvg: true, starts: [], days: {}, memos: {}, spotting: [] };
  }
  function defaultData() {
    return {
      v: 1,
      profiles: { mom: defaultProfile('mom'), yun: defaultProfile('yun') },
      ui: { filter: 'all', showFertile: true, lastPid: 'mom' },
      lock: { enabled: false, pinHash: null, salt: null }
    };
  }
  function sanitizeProfile(raw, id) {
    var p = defaultProfile(id);
    if (!raw || typeof raw !== 'object') return p;
    if (raw.cycle != null && isFinite(+raw.cycle)) p.cycle = clamp(Math.round(+raw.cycle), 21, 45);
    if (raw.period != null && isFinite(+raw.period)) p.period = clamp(Math.round(+raw.period), 2, 10);
    p.autoAvg = raw.autoAvg !== false;
    if (Array.isArray(raw.starts)) {
      var seen = {};
      p.starts = raw.starts.filter(function (s) { if (!isDateStr(s) || seen[s]) return false; seen[s] = true; return true; }).sort();
    }
    if (raw.days && typeof raw.days === 'object') {
      Object.keys(raw.days).forEach(function (k) { if (isDateStr(k) && raw.days[k]) p.days[k] = true; });
    }
    if (raw.memos && typeof raw.memos === 'object') {
      Object.keys(raw.memos).forEach(function (k) {
        if (isDateStr(k) && typeof raw.memos[k] === 'string' && raw.memos[k].trim()) p.memos[k] = raw.memos[k].slice(0, 120);
      });
    }
    /* 부정출혈 날짜 — 예전 저장값·백업에 없으면 빈 배열로만 시작하고 기존 starts/days/memos는 그대로 둔다 */
    if (Array.isArray(raw.spotting)) {
      var sseen = {};
      p.spotting = raw.spotting.filter(function (s) { if (!isDateStr(s) || sseen[s]) return false; sseen[s] = true; return true; }).sort();
    }
    return p;
  }
  function loadData() {
    var d = defaultData();
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return d;
      var obj = JSON.parse(raw);
      if (obj && obj.profiles) {
        d.profiles.mom = sanitizeProfile(obj.profiles.mom, 'mom');
        d.profiles.yun = sanitizeProfile(obj.profiles.yun, 'yun');
      }
      if (obj && obj.ui) {
        d.ui.filter = ['all', 'mom', 'yun'].indexOf(obj.ui.filter) >= 0 ? obj.ui.filter : 'all';
        d.ui.showFertile = obj.ui.showFertile !== false;
        d.ui.lastPid = (obj.ui.lastPid === 'yun') ? 'yun' : 'mom';
      }
      if (obj && obj.lock && obj.lock.enabled && obj.lock.pinHash) {
        d.lock = { enabled: true, pinHash: String(obj.lock.pinHash), salt: String(obj.lock.salt || '') };
      }
    } catch (e) { /* 깨진 저장값은 기본값으로 */ }
    return d;
  }
  var data = loadData();
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
  }

  var todayInit = parseYmd(todayStr());
  var viewMonth = { y: todayInit.getFullYear(), m: todayInit.getMonth() };
  var currentView = 'calendar';
  var sheet = null;   /* { date, pid } */

  /* ---------------- 주기 계산 & 예측 ---------------- */
  function validIntervals(p) {
    var s = p.starts.slice().sort();
    var arr = [];
    for (var i = 1; i < s.length; i++) {
      var d = diffDays(s[i - 1], s[i]);
      if (d >= 15 && d <= 60) arr.push(d);
    }
    return arr;
  }
  function averageCycle(p) {
    var a = validIntervals(p);
    if (!a.length) return null;
    var sum = a.reduce(function (x, y) { return x + y; }, 0);
    return Math.round((sum / a.length) * 10) / 10;
  }
  function effectiveCycle(p) {
    if (p.autoAvg) {
      var avg = averageCycle(p);
      if (avg != null) return avg;
    }
    return p.cycle;
  }
  function usingAutoAvg(p) { return p.autoAvg && averageCycle(p) != null; }

  /* 다음 예정일 기준(앞으로 6개월)으로 예상 생리일·배란일·가임기를 만든다 */
  function buildPrediction(p, today) {
    var out = { period: {}, ovu: {}, fertile: {}, next: null, cycle: effectiveCycle(p) };
    var starts = p.starts.slice().sort();
    if (!starts.length) return out;
    var cyc = Math.max(1, Math.round(effectiveCycle(p)));
    var anchor = null;
    for (var i = 0; i < starts.length; i++) if (starts[i] <= today) anchor = starts[i];
    if (!anchor) anchor = starts[0]; /* 기록이 전부 미래인 경우 */
    var next = addDays(anchor, cyc);
    out.next = next;

    var occ = next;
    var guard = 0;
    var limit = addDays(today, 190);   /* 약 6개월 */
    var tooOld = addDays(today, -45);
    while (occ <= limit && guard++ < 60) {
      var occEnd = addDays(occ, p.period - 1);
      if (occEnd >= tooOld) {
        for (var k = 0; k < p.period; k++) out.period[addDays(occ, k)] = true;
        var o = addDays(occ, -14);
        if (o >= tooOld) {
          out.ovu[o] = true;
          for (var f = -5; f <= 1; f++) out.fertile[addDays(o, f)] = true;
        }
      }
      occ = addDays(occ, cyc);
    }
    return out;
  }
  function ddayInfo(pred, today) {
    if (!pred.next) return null;
    var diff = diffDays(today, pred.next);
    if (diff > 0) return { text: 'D-' + diff, cls: 'future' };
    if (diff === 0) return { text: '오늘 예정', cls: 'today' };
    return { text: (-diff) + '일 지남', cls: 'late' };
  }
  function visibleIds() {
    return data.ui.filter === 'all' ? ['mom', 'yun'] : [data.ui.filter];
  }

  /* ---------------- SVG 조각 ---------------- */
  function heartSvg(color, opts) {
    opts = opts || {};
    var size = opts.size || 18;
    if (opts.dashed) {
      return '<svg class="h-ico" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path d="' + HEART_PATH + '" fill="' + color + '26" stroke="' + color + '" stroke-width="2" stroke-dasharray="3.1 2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    return '<svg class="h-ico" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="' + HEART_PATH + '" fill="' + color + '"/>' +
      '<ellipse cx="8" cy="8.2" rx="2.2" ry="1.25" fill="#fff" opacity=".32" transform="rotate(-25 8 8.2)"/></svg>';
  }
  function sparkSvg(color, size) {
    size = size || 9;
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 1.8l2.5 7.7 7.7 2.5-7.7 2.5L12 22.2l-2.5-7.7L1.8 12l7.7-2.5z" fill="' + color + '"/></svg>';
  }
  /* 부정출혈 물방울 배지 (생리 하트와 구별되는 모양·색) */
  function dropSvg(color, size) {
    size = size || 10;
    return '<svg class="drop-ico" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 2.3C12 2.3 5.2 10.3 5.2 14.9a6.8 6.8 0 0 0 13.6 0C18.8 10.3 12 2.3 12 2.3z" fill="' + color + '"/>' +
      '<ellipse cx="9.3" cy="15.2" rx="1.5" ry="2.2" fill="#fff" opacity=".42" transform="rotate(-18 9.3 15.2)"/></svg>';
  }
  function spottingInMonth(p, y, m) {
    var ym = y + '-' + pad(m + 1) + '-';
    var n = 0;
    var list = p.spotting || [];
    for (var i = 0; i < list.length; i++) if (list[i].indexOf(ym) === 0) n++;
    return n;
  }

  /* ---------------- DOM ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var gridEl, sumsEl, hintsEl, chipsEl, legendEl, sheetWrap, sheetEl, sheetBody;
  var settingsEl, fabEl, toastEl, pinWrap, pinTitleEl, pinErrEl, pinDotsEl, pinPadEl, pinCancelEl;

  /* ---------------- 렌더: 필터 칩 ---------------- */
  function renderChips() {
    var btns = chipsEl.querySelectorAll('.chip');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].dataset.f === data.ui.filter;
      btns[i].classList.toggle('on', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  /* ---------------- 렌더: 요약 카드 ---------------- */
  function renderSummaries() {
    var today = todayStr();
    var vis = visibleIds();
    sumsEl.innerHTML = vis.map(function (pid) {
      var p = data.profiles[pid], info = PMAP[pid];
      var pred = buildPrediction(p, today);
      var dd = ddayInfo(pred, today);
      var cyc = Math.round(effectiveCycle(p) * 10) / 10;
      var cycTxt = Number.isInteger(cyc) ? cyc : cyc.toFixed(1);
      var auto = usingAutoAvg(p);
      var line1 = info.name + ' · 다음 예정';
      var ddHtml = '';
      if (dd) {
        ddHtml = '<b class="dd ' + dd.cls + '">' + dd.text + '</b>';
      } else {
        line1 = info.name + ' · 아직 기록 없음';
      }
      var spotN = spottingInMonth(p, viewMonth.y, viewMonth.m);
      var mLabel = (viewMonth.y === todayInit.getFullYear() && viewMonth.m === todayInit.getMonth()) ? '이번 달' : (viewMonth.m + 1) + '월';
      var spotPill = '<span class="spot-pill ' + pid + '">' + dropSvg(info.spot, 9) + mLabel + ' 부정출혈 ' + (spotN ? spotN + '일' : '없음') + '</span>';
      return '<div class="sum-card ' + pid + '" data-pid="' + pid + '" role="group" aria-label="' + info.name + ' 요약">' +
        '<span class="sum-ava">' + heartSvg(info.color, { size: 26 }) + '</span>' +
        '<span class="sum-txt">' +
          '<span class="sum-l1">' + line1 + ' ' + ddHtml + '</span>' +
          '<span class="sum-l2">주기 ' + cycTxt + '일 · 기간 ' + p.period + '일' + (auto ? '<em class="auto-tag">자동 평균</em>' : '') + spotPill + '</span>' +
        '</span>' +
      '</div>';
    }).join('');

    var none = data.profiles.mom.starts.length === 0 && data.profiles.yun.starts.length === 0;
    hintsEl.classList.toggle('hidden', !none);
  }

  /* ---------------- 렌더: 달력 ---------------- */
  function dayCellHTML(date, d, today, pred, vis) {
    var actual = [], expected = [], ovu = [], fertile = [], spot = [], labels = [], memoAny = false;
    for (var i = 0; i < vis.length; i++) {
      var pid = vis[i], info = PMAP[pid], p = data.profiles[pid];
      var isActual = !!p.days[date];
      var isStart = p.starts.indexOf(date) >= 0;
      if (isActual) {
        actual.push(pid);
        labels.push(info.name + ' 생리일' + (isStart ? '(시작일)' : ''));
      } else if (pred[pid].period[date]) {
        expected.push(pid);
        labels.push(info.name + ' 생리 예정일');
      }
      if ((p.spotting || []).indexOf(date) >= 0) {
        spot.push(pid);
        labels.push(info.name + ' 부정출혈');
      }
      if (pred[pid].ovu[date]) {
        ovu.push(pid);
        labels.push(info.name + ' 배란일');
      } else if (data.ui.showFertile && pred[pid].fertile[date]) {
        fertile.push(pid);
        labels.push(info.name + ' 가임기');
      }
      if (p.memos[date]) { memoAny = true; labels.push(info.name + ' 메모 있음'); }
    }

    var cls = ['day'];
    var dow = parseYmd(date).getDay();
    if (dow === 0) cls.push('sun');
    if (dow === 6) cls.push('sat');
    if (date === today) cls.push('today');
    if (sheet && sheet.date === date) cls.push('sel');
    if (actual.length === 2) cls.push('bg-both');
    else if (actual[0] === 'mom') cls.push('bg-mom');
    else if (actual[0] === 'yun') cls.push('bg-yun');

    var items = actual.map(function (pid) { return { pid: pid, kind: 'actual' }; })
      .concat(expected.map(function (pid) { return { pid: pid, kind: 'expected' }; }));
    var marks = '';
    if (items.length) {
      var sz = items.length > 1 ? 16 : 19;
      marks = '<span class="row marks">' + items.map(function (it) {
        return '<span class="mark ' + it.kind + ' ' + it.pid + '">' +
          heartSvg(PMAP[it.pid].color, { size: sz, dashed: it.kind === 'expected' }) + '</span>';
      }).join('') + '</span>';
    }

    var spotHtml = '';
    if (spot.length) {
      spotHtml = '<span class="row spot-row">' + spot.map(function (pid) {
        return '<span class="spot-mark ' + pid + '" title="' + PMAP[pid].name + ' 부정출혈">' + dropSvg(PMAP[pid].spot, 10) + '</span>';
      }).join('') + '</span>';
    }

    var ovuHtml = '';
    if (ovu.length) {
      ovuHtml = '<span class="row ovu">' + ovu.map(function (pid) {
        return '<span class="ovu-item ' + pid + '">' + sparkSvg(PMAP[pid].color, 8) + '<em>배란</em></span>';
      }).join('') + '</span>';
    }

    var fertHtml = '';
    if (data.ui.showFertile && fertile.length) {
      fertHtml = '<span class="fert-row">' + fertile.map(function (pid) {
        return '<i class="fert-dot ' + pid + '"></i>';
      }).join('') + '</span>';
    }

    var memoMark = memoAny ? '<span class="memo-mark" aria-hidden="true">✎</span>' : '';
    var mm = +date.slice(5, 7);
    var aria = mm + '월 ' + d + '일 ' + weekdayKo(date) + '요일' + (labels.length ? ', ' + labels.join(', ') : '');

    return '<button type="button" class="' + cls.join(' ') + '" data-date="' + date + '" aria-label="' + aria + '">' +
      '<span class="dnum">' + d + '</span>' + marks + spotHtml + ovuHtml + fertHtml + memoMark +
      '</button>';
  }

  function renderCalendar() {
    var today = todayStr();
    var y = viewMonth.y, m = viewMonth.m;
    $('calMonthBig').textContent = (m + 1) + '월';
    $('calYearSmall').textContent = y + '년';

    var firstDow = new Date(y, m, 1).getDay();
    var daysInMonth = new Date(y, m + 1, 0).getDate();
    var pred = {
      mom: buildPrediction(data.profiles.mom, today),
      yun: buildPrediction(data.profiles.yun, today)
    };
    var vis = visibleIds();
    var html = '';
    var i;
    for (i = 0; i < firstDow; i++) html += '<span class="day blank" aria-hidden="true"></span>';
    for (var d = 1; d <= daysInMonth; d++) {
      var date = y + '-' + pad(m + 1) + '-' + pad(d);
      html += dayCellHTML(date, d, today, pred, vis);
    }
    var tail = (7 - ((firstDow + daysInMonth) % 7)) % 7;
    for (i = 0; i < tail; i++) html += '<span class="day blank" aria-hidden="true"></span>';
    gridEl.innerHTML = html;

    var lgF = $('lgFertile');
    if (lgF) lgF.classList.toggle('hidden', !data.ui.showFertile);
  }

  function renderLegend() {
    var mom = PMAP.mom, yun = PMAP.yun;
    legendEl.innerHTML =
      '<span class="lg-item"><span class="mark">' + heartSvg(mom.color, { size: 13 }) + '</span>은혜</span>' +
      '<span class="lg-item"><span class="mark">' + heartSvg(yun.color, { size: 13 }) + '</span>윤이</span>' +
      '<span class="lg-item"><span class="mark">' + heartSvg(mom.color, { size: 13, dashed: true }) + '</span>예정일</span>' +
      '<span class="lg-item">' + sparkSvg('#D98A4A', 12) + '배란일</span>' +
      '<span class="lg-item" id="lgFertile"><i class="fert-dot mom"></i>가임기</span>' +
      '<span class="lg-item"><span class="spot-mark mom">' + dropSvg(mom.spot, 10) + '</span><span class="spot-mark yun">' + dropSvg(yun.spot, 10) + '</span>부정출혈</span>';
  }

  function refresh() {
    renderChips();
    renderSummaries();
    renderCalendar();
    if (currentView === 'settings') renderSettings();
    if (sheet) renderSheet();
  }

  /* ---------------- 바텀시트 ---------------- */
  function blockStartFor(p, date) {
    if (p.starts.indexOf(date) >= 0) return date;
    var best = null;
    for (var i = 0; i < p.starts.length; i++) {
      var s = p.starts[i];
      if (s <= date && date <= addDays(s, 9)) {
        if (!best || s > best) best = s;
      }
    }
    return best || date;
  }

  function openSheet(date, pid) {
    var f = data.ui.filter;
    var usePid = pid || (f === 'all' ? data.ui.lastPid : f);
    sheet = { date: date, pid: usePid === 'yun' ? 'yun' : 'mom' };
    sheetWrap.classList.remove('hidden');
    document.body.classList.add('no-scroll');
    renderSheet();
    renderCalendar();
  }
  function closeSheet() {
    if (!sheet) return;
    sheet = null;
    sheetWrap.classList.add('hidden');
    document.body.classList.remove('no-scroll');
    renderCalendar();
  }

  function renderSheet() {
    if (!sheet) return;
    var date = sheet.date;
    var pid = sheet.pid;
    var p = data.profiles[pid], info = PMAP[pid];
    var today = todayStr();
    var pred = buildPrediction(p, today);
    var memo = p.memos[date] || '';
    var isStart = p.starts.indexOf(date) >= 0;
    var isPeriod = !!p.days[date];
    var isSpotting = (p.spotting || []).indexOf(date) >= 0;
    var isExpected = !isPeriod && !!pred.period[date];
    var isOvu = !!pred.ovu[date];

    var blockStart = blockStartFor(p, date);
    var pills = '';
    var countOn = 0;
    for (var i = 0; i < 10; i++) {
      var d = addDays(blockStart, i);
      var on = !!p.days[d];
      if (on) countOn++;
      var dw = parseYmd(d).getDay();
      var wk = '일월화수목금토'[dw];
      var dd = +d.slice(8, 10);
      var isStartDay = p.starts.indexOf(d) >= 0;
      pills += '<button type="button" class="pill' + (on ? ' on' : '') + (isStartDay ? ' start' : '') + (d === date ? ' cur' : '') + '" data-pill="' + d + '" aria-pressed="' + on + '" aria-label="' + mmdd(d) + ' ' + wk + '요일 ' + (on ? '생리일' : '생리 아님') + '">' +
        '<span class="pw' + (dw === 0 ? ' sun' : dw === 6 ? ' sat' : '') + '">' + wk + '</span>' +
        '<span class="pn">' + dd + '</span>' +
        (on ? '<span class="ph">' + heartSvg(info.color, { size: 11 }) + '</span>' : '') +
        '</button>';
    }

    var status;
    if (isStart) {
      status = info.emoji + ' ' + info.name + ' · 생리 시작일' + (isPeriod ? ' · 1일차' : '');
    } else if (isPeriod) {
      var dayNo = null;
      for (var j = 0; j < p.starts.length; j++) {
        var idx = diffDays(p.starts[j], date);
        if (idx >= 0 && idx < 15) dayNo = idx + 1;
      }
      status = info.emoji + ' ' + info.name + ' · 생리일' + (dayNo ? ' · ' + dayNo + '일차' : '');
    } else if (isExpected) {
      status = info.emoji + ' ' + info.name + ' · 생리 예정일 (점선 하트)';
    } else if (isOvu) {
      status = info.emoji + ' ' + info.name + ' · 배란일';
    } else if (isSpotting) {
      status = info.emoji + ' ' + info.name + ' · 💧 부정출혈';
    } else {
      status = info.emoji + ' ' + info.name + ' · 기록 없음';
    }
    if (isSpotting && (isStart || isPeriod || isExpected || isOvu)) status += ' · 💧 부정출혈';

    var hasRecord = isPeriod || isStart || isSpotting || !!memo.trim();
    sheetEl.dataset.pid = pid;

    sheetBody.innerHTML =
      '<div class="sheet-head">' +
        '<div>' +
          '<div class="sheet-date">' + mmdd(date) + ' (' + weekdayKo(date) + ')' + (date === today ? ' <span class="today-tag">오늘</span>' : '') + '</div>' +
          '<div class="sheet-status ' + pid + '">' + status + '</div>' +
        '</div>' +
        '<button type="button" class="sheet-x" id="sheetClose" aria-label="닫기">✕</button>' +
      '</div>' +
      '<div class="seg" role="group" aria-label="누구 기록">' +
        '<button type="button" class="seg-btn mom' + (pid === 'mom' ? ' on' : '') + '" data-pid="mom" aria-pressed="' + (pid === 'mom') + '">❤️ 은혜</button>' +
        '<button type="button" class="seg-btn yun' + (pid === 'yun' ? ' on' : '') + '" data-pid="yun" aria-pressed="' + (pid === 'yun') + '">💚 윤이</button>' +
      '</div>' +
      '<button type="button" class="start-btn ' + pid + (isStart ? ' on' : '') + '" id="startBtn" aria-pressed="' + isStart + '">' +
        (isStart ? '✓ 생리 시작일로 기록됨 · 누르면 해제' : info.emoji + ' 생리 시작일 지정') +
      '</button>' +
      '<div class="strip-label"><b>생리 기간</b> · 끄고 켜서 길게/짧게 <span>' + countOn + '일</span></div>' +
      '<div class="pill-grid">' + pills + '</div>' +
      '<div class="spot-sec ' + pid + '">' +
        '<button type="button" class="spot-btn ' + pid + (isSpotting ? ' on' : '') + '" id="spotBtn" aria-pressed="' + isSpotting + '">' +
          '<span class="spot-ico">' + dropSvg(info.spot, 15) + '</span>' +
          '<span class="spot-txt">' + (isSpotting ? '✓ 부정출혈로 기록됨 · 누르면 해제' : '부정출혈 기록') + '</span>' +
        '</button>' +
        '<div class="spot-note">부정출혈은 생리 주기·기간·예정일·배란일 계산에 들어가지 않아요</div>' +
      '</div>' +
      '<div class="memo-label">간단 메모</div>' +
      '<input type="text" id="memoInput" class="memo-input" maxlength="60" placeholder="예: 배 아팠어요, 컨디션 좋음" value="' + escAttr(memo) + '" autocomplete="off">' +
      '<button type="button" class="del-btn" id="delBtn"' + (hasRecord ? '' : ' disabled') + '>기록 삭제</button>';

    sheetBody.querySelector('#sheetClose').onclick = closeSheet;
    var segs = sheetBody.querySelectorAll('.seg-btn');
    for (var s = 0; s < segs.length; s++) {
      segs[s].onclick = function () {
        if (!sheet) return;
        sheet.pid = this.dataset.pid;
        data.ui.lastPid = sheet.pid;
        save();
        renderSheet();
        renderCalendar();
      };
    }
    sheetBody.querySelector('#startBtn').onclick = function () { onStartBtn(pid, date); };
    var pillBtns = sheetBody.querySelectorAll('.pill');
    for (var q = 0; q < pillBtns.length; q++) {
      pillBtns[q].onclick = function () { toggleDay(pid, this.dataset.pill); };
    }
    var mi = sheetBody.querySelector('#memoInput');
    mi.oninput = function () {
      var v = mi.value.slice(0, 60);
      if (v.trim()) p.memos[date] = v; else delete p.memos[date];
      save();
      renderCalendar();
      var db = sheetBody.querySelector('#delBtn');
      if (db) db.disabled = !(!!p.days[date] || p.starts.indexOf(date) >= 0 || (p.spotting || []).indexOf(date) >= 0 || !!v.trim());
    };
    sheetBody.querySelector('#spotBtn').onclick = function () { toggleSpotting(pid, date); };
    sheetBody.querySelector('#delBtn').onclick = function () { onDeleteBtn(pid, date); };
  }

  function addStart(p, date) {
    if (p.starts.indexOf(date) < 0) {
      p.starts.push(date);
      p.starts.sort();
    }
    for (var i = 0; i < p.period; i++) p.days[addDays(date, i)] = true;
  }
  function removeStart(p, date) {
    p.starts = p.starts.filter(function (s) { return s !== date; });
    /* 기본 기간 + 토글로 길게 켜 둔 날까지, 도중에 빈 날은 건너뛰며 정리 */
    for (var i = 0; i < 14; i++) {
      var d = addDays(date, i);
      var covered = p.starts.some(function (s) { return d >= s && d <= addDays(s, p.period - 1); });
      var wasOn = !!p.days[d];
      if (!covered && wasOn) delete p.days[d];
      if (i >= p.period && !wasOn) break;
    }
  }
  function onStartBtn(pid, date) {
    var p = data.profiles[pid], info = PMAP[pid];
    if (p.starts.indexOf(date) >= 0) {
      removeStart(p, date);
      toast('생리 시작일을 해제했어요');
    } else {
      addStart(p, date);
      toast(info.emoji + ' ' + info.name + ' ' + mmdd(date) + '~' + mmdd(addDays(date, p.period - 1)) + ' (' + p.period + '일) 기록했어요');
    }
    save();
    refresh();
  }
  function toggleDay(pid, d) {
    var p = data.profiles[pid];
    if (p.days[d]) delete p.days[d]; else p.days[d] = true;
    save();
    refresh();
  }
  /* 부정출혈 토글 — starts/days/memos를 건드리지 않아 생리 주기·예정일·배란일 계산과 완전히 분리 */
  function toggleSpotting(pid, date) {
    var p = data.profiles[pid], info = PMAP[pid];
    if (!Array.isArray(p.spotting)) p.spotting = [];
    var i = p.spotting.indexOf(date);
    if (i >= 0) {
      p.spotting.splice(i, 1);
      toast(info.emoji + ' ' + info.name + ' ' + mmdd(date) + ' 부정출혈 기록을 해제했어요');
    } else {
      p.spotting.push(date);
      p.spotting.sort();
      toast('💧 ' + info.name + ' ' + mmdd(date) + ' 부정출혈을 기록했어요 (주기 계산에는 넣지 않아요)');
    }
    save();
    refresh();
  }
  function onDeleteBtn(pid, date) {
    var p = data.profiles[pid];
    if (p.starts.indexOf(date) >= 0) removeStart(p, date);
    delete p.days[date];
    delete p.memos[date];
    if (Array.isArray(p.spotting)) p.spotting = p.spotting.filter(function (s) { return s !== date; });
    save();
    refresh();
    toast('기록을 지웠어요');
  }

  /* ---------------- 주기 설정 화면 ---------------- */
  function profileSettingsHTML(pid) {
    var p = data.profiles[pid], info = PMAP[pid];
    var intervals = validIntervals(p);
    var avg = averageCycle(p);
    var autoActive = usingAutoAvg(p);
    var recordInfo = p.starts.length
      ? '기록 ' + p.starts.length + '회' + (intervals.length ? ' · 평균 간격 ' + avg + '일' : '')
      : '아직 기록 없음';
    var note;
    if (!p.autoAvg) note = '자동 평균 꺼짐 · 설정한 주기 ' + p.cycle + '일을 사용해요';
    else if (avg != null) note = '지금은 기록 ' + intervals.length + '개 간격의 평균 ' + avg + '일로 계산 중이에요';
    else note = '기록이 2회 이상 쌓이면 실제 간격의 평균을 주기로 써요';

    return '<div class="set-prof ' + pid + '" data-prof="' + pid + '">' +
      '<div class="set-head">' +
        '<span class="ava">' + heartSvg(info.color, { size: 22 }) + '</span>' +
        '<div><b>' + info.emoji + ' ' + info.name + '</b><small>' + recordInfo + '</small></div>' +
      '</div>' +
      '<div class="set-row">' +
        '<label for="rng-' + pid + '-cycle">생리 주기</label>' +
        '<div class="stepper">' +
          '<button type="button" data-step="' + pid + ':cycle:-1" aria-label="' + info.name + ' 주기 줄이기">−</button>' +
          '<span class="val" data-val="' + pid + ':cycle">' + p.cycle + '일</span>' +
          '<button type="button" data-step="' + pid + ':cycle:1" aria-label="' + info.name + ' 주기 늘리기">+</button>' +
        '</div>' +
      '</div>' +
      '<input type="range" class="range" id="rng-' + pid + '-cycle" min="21" max="45" step="1" value="' + p.cycle + '" data-range="' + pid + ':cycle" aria-label="' + info.name + ' 생리 주기 21일에서 45일">' +
      '<div class="set-row">' +
        '<label for="rng-' + pid + '-period">생리 기간</label>' +
        '<div class="stepper">' +
          '<button type="button" data-step="' + pid + ':period:-1" aria-label="' + info.name + ' 기간 줄이기">−</button>' +
          '<span class="val" data-val="' + pid + ':period">' + p.period + '일</span>' +
          '<button type="button" data-step="' + pid + ':period:1" aria-label="' + info.name + ' 기간 늘리기">+</button>' +
        '</div>' +
      '</div>' +
      '<input type="range" class="range" id="rng-' + pid + '-period" min="2" max="10" step="1" value="' + p.period + '" data-range="' + pid + ':period" aria-label="' + info.name + ' 생리 기간 2일에서 10일">' +
      '<div class="set-toggle">' +
        '<div><b>자동 평균 계산</b><small>기록이 2회 이상이면 실제 간격 평균을 써요</small></div>' +
        '<button type="button" class="switch' + (p.autoAvg ? ' on' : '') + '" role="switch" aria-checked="' + p.autoAvg + '" data-auto="' + pid + '" aria-label="' + info.name + ' 자동 평균 계산"><i></i></button>' +
      '</div>' +
      '<div class="avg-note">' + note + '</div>' +
    '</div>';
  }

  function renderSettings() {
    var lockOn = !!(data.lock && data.lock.enabled);
    settingsEl.innerHTML =
      '<div class="set-card">' +
        '<h3>🗓 주기 &amp; 생리기간</h3>' +
        profileSettingsHTML('mom') +
        profileSettingsHTML('yun') +
      '</div>' +

      '<div class="set-card">' +
        '<h3>🎨 달력 표시</h3>' +
        '<div class="set-toggle">' +
          '<div><b>가임기 연한 점 표시</b><small>배란일 앞뒤 가임기에 작은 점을 찍어요</small></div>' +
          '<button type="button" class="switch' + (data.ui.showFertile ? ' on' : '') + '" role="switch" aria-checked="' + data.ui.showFertile + '" data-fertile="1" aria-label="가임기 표시"><i></i></button>' +
        '</div>' +
        '<p class="set-note spot-set-note">💧 부정출혈은 달력 날짜를 눌러 기록해요. 생리 주기·기간·예정일·배란일 계산에는 들어가지 않아요.</p>' +
      '</div>' +

      '<div class="set-card">' +
        '<h3>💾 백업</h3>' +
        '<p class="set-note">모든 기록은 이 폰 안(localStorage)에만 저장되고 서버로 보내지 않아요. 폰을 바꾸거나 기록을 지우기 전에 JSON 파일로 내보내 보관해 주세요. 내보낸 파일에는 민감한 기록이 들어 있어요.</p>' +
        '<div class="btn-row">' +
          '<button type="button" class="soft-btn" id="exportBtn">📤 JSON 내보내기</button>' +
          '<button type="button" class="soft-btn" id="importBtn">📥 JSON 불러오기</button>' +
        '</div>' +
        '<button type="button" class="soft-btn small paste-toggle" id="pasteBtn">📋 텍스트 붙여넣기</button>' +
        '<div class="paste-box hidden" id="pasteBox">' +
          '<textarea id="pasteArea" class="paste-area" rows="4" placeholder="내보낸 JSON 또는 #import= 링크를 붙여넣어 주세요" aria-label="불러올 백업 내용 붙여넣기"></textarea>' +
          '<div class="paste-actions">' +
            '<button type="button" class="soft-btn small" id="pasteCancel">닫기</button>' +
            '<button type="button" class="soft-btn small" id="pasteApply">불러오기</button>' +
          '</div>' +
        '</div>' +
        '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
      '</div>' +

      '<div class="set-card">' +
        '<h3>🔒 앱 잠금 (4자리 PIN)</h3>' +
        '<p class="set-note">앱을 열 때 PIN을 물어봐요. 기본은 꺼짐이에요.</p>' +
        '<div class="lock-row">' +
          '<span class="lock-state' + (lockOn ? ' on' : '') + '">' + (lockOn ? '🔒 잠금 켜짐' : '🔓 잠금 꺼짐') + '</span>' +
          '<span class="lock-btns">' +
            (lockOn
              ? '<button type="button" class="soft-btn small" data-lock="change">PIN 바꾸기</button><button type="button" class="soft-btn small danger" data-lock="off">잠금 끄기</button>'
              : '<button type="button" class="soft-btn small" data-lock="set">PIN 설정하기</button>') +
          '</span>' +
        '</div>' +
      '</div>' +
      '<p class="about-note">우리의 하트 달력 · 기록은 이 폰에만 저장돼요</p>';
  }

  function setSetting(pid, key, value) {
    var p = data.profiles[pid];
    if (key === 'cycle') {
      p.cycle = clamp(Math.round(value), 21, 45);
      if (p.autoAvg && averageCycle(p) != null) {
        p.autoAvg = false;
        toast('자동 평균을 끄고 설정한 주기로 바꿨어요');
      }
    } else if (key === 'period') {
      p.period = clamp(Math.round(value), 2, 10);
    }
    save();
    refresh();
  }
  function adjustSetting(pid, key, delta) {
    var p = data.profiles[pid];
    setSetting(pid, key, p[key] + delta);
  }

  function exportJSON() {
    var out = {
      app: 'heart-calendar',
      version: 1,
      exportedAt: new Date().toISOString(),
      note: '우리의 하트 달력 백업 — 민감한 기록이 들어 있어요',
      data: {
        profiles: data.profiles,
        ui: { filter: data.ui.filter, showFertile: data.ui.showFertile, lastPid: data.ui.lastPid }
      }
    };
    var blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'heart-calendar-backup-' + todayStr() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast('JSON 파일로 내보냈어요');
  }
  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var obj = null;
      try { obj = JSON.parse(String(reader.result)); } catch (e) {}
      if (obj) importFromObject(obj);
      else toast('불러올 수 없는 파일이에요');
    };
    reader.readAsText(file);
  }

  /* ---------------- 원터치 링크(#import=) · 텍스트 붙여넣기 불러오기 ---------------- */
  /* # 뒤 해시는 HTTP 요청으로 서버에 보내지 않아요. 불러온 뒤 주소창에서 바로 지웁니다. */
  function b64urlDecode(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    if (window.TextDecoder) {
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    }
    var pct = '';
    for (var j = 0; j < bin.length; j++) pct += '%' + ('00' + bin.charCodeAt(j).toString(16)).slice(-2);
    return decodeURIComponent(pct);
  }

  function backupSource(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var src = obj.data ? obj.data : obj;
    if (!src || !src.profiles || !src.profiles.mom || !src.profiles.yun) return null;
    return src;
  }

  function recordMonthSpan() {
    var first = null, last = null;
    function see(d) {
      if (!first || d < first) first = d;
      if (!last || d > last) last = d;
    }
    ['mom', 'yun'].forEach(function (pid) {
      var p = data.profiles[pid];
      Object.keys(p.days).forEach(see);
      p.starts.forEach(see);
      Object.keys(p.memos).forEach(see);
      (p.spotting || []).forEach(see);
    });
    if (!first) return 0;
    var a = first.split('-'), b = last.split('-');
    return (+b[0] - +a[0]) * 12 + (+b[1] - +a[1]) + 1;
  }

  function importFromObject(obj) {
    var src = backupSource(obj);
    if (!src) { toast('불러올 수 없는 데이터예요'); return false; }
    var mom = sanitizeProfile(src.profiles.mom, 'mom');
    var yun = sanitizeProfile(src.profiles.yun, 'yun');
    var spotMsg = (mom.spotting.length || yun.spotting.length) ? ' · 부정출혈 은혜 ' + mom.spotting.length + '일·윤이 ' + yun.spotting.length + '일' : '';
    if (!window.confirm('백업 기록(은혜 ' + mom.starts.length + '회 · 윤이 ' + yun.starts.length + '회' + spotMsg + ')을 불러올까요? 기존 기록은 덮어씁니다.')) return false;
    data.profiles.mom = mom;
    data.profiles.yun = yun;
    if (src.ui) {
      data.ui.filter = ['all', 'mom', 'yun'].indexOf(src.ui.filter) >= 0 ? src.ui.filter : 'all';
      data.ui.showFertile = src.ui.showFertile !== false;
      data.ui.lastPid = src.ui.lastPid === 'yun' ? 'yun' : 'mom';
    }
    save();
    refresh();
    var months = recordMonthSpan();
    toast(months > 0 ? months + '개월치 기록을 불러왔어요!' : '백업 기록을 불러왔어요!');
    return true;
  }

  var pendingHashImport = false;

  function checkImportHash() {
    var h = location.hash || '';
    if (h.indexOf('#import=') !== 0) return;
    var payload = h.slice(8);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    var obj = null;
    try { obj = JSON.parse(b64urlDecode(payload)); } catch (e) {}
    if (obj) importFromObject(obj);
    else toast('불러올 수 없는 링크예요');
  }

  function parsePastedBackup(text) {
    var t = String(text || '').trim();
    if (!t) return null;
    var m = t.match(/[#?&]import=([A-Za-z0-9\-_]+=*)/);
    if (m) {
      try { t = b64urlDecode(m[1]); } catch (e) { return null; }
    } else if (t.charAt(0) !== '{') {
      try { t = b64urlDecode(t); } catch (e) { return null; }
    }
    try { return JSON.parse(t); } catch (e) { return null; }
  }

  /* ---------------- PIN 잠금 ---------------- */
  var pinUI = null; /* { mode, stage, first, buffer, err, title } */

  function randHex(len) {
    var s = '';
    try {
      var a = new Uint8Array(len);
      crypto.getRandomValues(a);
      for (var i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, '0');
      return s;
    } catch (e) {
      for (var j = 0; j < len * 2; j++) s += Math.floor(Math.random() * 16).toString(16);
      return s;
    }
  }
  function hashPin(code, salt) {
    var str = String(salt || '') + ':' + String(code);
    try {
      if (window.crypto && crypto.subtle && window.TextEncoder) {
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
          return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
        });
      }
    } catch (e) {}
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return Promise.resolve('fnv' + h.toString(16));
  }
  function verifyPin(code) {
    if (!data.lock || !data.lock.enabled) return Promise.resolve(true);
    return hashPin(code, data.lock.salt).then(function (h) { return h === data.lock.pinHash; });
  }

  var PIN_TITLES = {
    lock: 'PIN 4자리를 입력해 주세요',
    set: '새 PIN 4자리 입력',
    'verify-off': '잠금을 끄려면 현재 PIN',
    'verify-change': '현재 PIN을 입력하세요'
  };
  function openPin(mode) {
    pinUI = { mode: mode, stage: mode, first: '', buffer: '', err: '', title: PIN_TITLES[mode] || 'PIN 4자리 입력' };
    pinWrap.classList.remove('hidden');
    pinWrap.classList.toggle('lock-mode', mode === 'lock');
    pinCancelEl.classList.toggle('hidden', mode === 'lock');
    updatePinUI();
  }
  function closePin() {
    pinWrap.classList.add('hidden');
    pinWrap.classList.remove('lock-mode');
    pinUI = null;
  }
  function updatePinUI(shake) {
    if (!pinUI) return;
    pinTitleEl.textContent = pinUI.title;
    pinErrEl.textContent = pinUI.err || '';
    var dots = pinDotsEl.querySelectorAll('i');
    for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < pinUI.buffer.length);
    if (shake) {
      var box = pinWrap.querySelector('.pin-box');
      box.classList.remove('shake');
      void box.offsetWidth;
      box.classList.add('shake');
    }
  }
  function pinPress(k) {
    if (!pinUI) return;
    if (k === 'del') { pinUI.buffer = pinUI.buffer.slice(0, -1); updatePinUI(); return; }
    if (pinUI.buffer.length >= 4) return;
    pinUI.buffer += k;
    pinUI.err = '';
    updatePinUI();
    if (pinUI.buffer.length === 4) {
      var code = pinUI.buffer;
      setTimeout(function () { pinSubmit(code); }, 130);
    }
  }
  function pinSubmit(code) {
    if (!pinUI) return;
    var mode = pinUI.mode;
    if (mode === 'set') {
      if (pinUI.stage === 'set') {
        pinUI.first = code;
        pinUI.stage = 'confirm';
        pinUI.buffer = '';
        pinUI.title = '한 번 더 입력해 주세요';
        updatePinUI();
        return;
      }
      if (code === pinUI.first) {
        var salt = randHex(16);
        hashPin(code, salt).then(function (h) {
          data.lock = { enabled: true, pinHash: h, salt: salt };
          save();
          closePin();
          toast('앱 잠금을 켰어요');
          if (currentView === 'settings') renderSettings();
        });
        return;
      }
      pinUI.stage = 'set';
      pinUI.first = '';
      pinUI.buffer = '';
      pinUI.title = PIN_TITLES.set;
      pinUI.err = 'PIN이 서로 달라요. 처음부터 다시 입력해 주세요.';
      updatePinUI(true);
      return;
    }

    verifyPin(code).then(function (ok) {
      if (!pinUI) return;
      if (!ok) {
        pinUI.buffer = '';
        pinUI.err = 'PIN이 맞지 않아요. 다시 입력해 주세요.';
        updatePinUI(true);
        return;
      }
      if (mode === 'lock') {
        try { sessionStorage.setItem(LOCK_SESSION_KEY, '1'); } catch (e) {}
        closePin();
        if (pendingHashImport) { pendingHashImport = false; checkImportHash(); }
      } else if (mode === 'verify-off') {
        data.lock = { enabled: false, pinHash: null, salt: null };
        save();
        closePin();
        toast('앱 잠금을 껐어요');
        if (currentView === 'settings') renderSettings();
      } else if (mode === 'verify-change') {
        pinUI.mode = 'set';
        pinUI.stage = 'set';
        pinUI.first = '';
        pinUI.buffer = '';
        pinUI.err = '';
        pinUI.title = PIN_TITLES.set;
        pinCancelEl.classList.remove('hidden');
        updatePinUI();
      }
    });
  }

  /* ---------------- 토스트 ---------------- */
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2300);
  }

  /* ---------------- 화면 전환 ---------------- */
  function setView(view) {
    currentView = view === 'settings' ? 'settings' : 'calendar';
    $('view-calendar').classList.toggle('hidden', currentView !== 'calendar');
    $('view-settings').classList.toggle('hidden', currentView !== 'settings');
    fabEl.classList.toggle('hidden', currentView !== 'calendar');
    var tabs = document.querySelectorAll('.tab-btn');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].dataset.view === currentView;
      tabs[i].classList.toggle('on', on);
      if (on) tabs[i].setAttribute('aria-current', 'page'); else tabs[i].removeAttribute('aria-current');
    }
    if (currentView === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }

  /* ---------------- 초기화 & 이벤트 ---------------- */
  function bindEvents() {
    chipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      data.ui.filter = b.dataset.f;
      save();
      refresh();
    });

    gridEl.addEventListener('click', function (e) {
      var b = e.target.closest('.day[data-date]');
      if (!b) return;
      var f = data.ui.filter;
      openSheet(b.dataset.date, f === 'all' ? data.ui.lastPid : f);
    });

    $('prevMonth').addEventListener('click', function () {
      viewMonth.m--;
      if (viewMonth.m < 0) { viewMonth.m = 11; viewMonth.y--; }
      renderSummaries();
      renderCalendar();
    });
    $('nextMonth').addEventListener('click', function () {
      viewMonth.m++;
      if (viewMonth.m > 11) { viewMonth.m = 0; viewMonth.y++; }
      renderSummaries();
      renderCalendar();
    });
    $('todayBtn').addEventListener('click', function () {
      var t = new Date();
      viewMonth.y = t.getFullYear();
      viewMonth.m = t.getMonth();
      renderSummaries();
      renderCalendar();
    });

    fabEl.addEventListener('click', function () {
      var f = data.ui.filter;
      openSheet(todayStr(), f === 'all' ? data.ui.lastPid : f);
    });

    sheetWrap.addEventListener('click', function (e) {
      if (e.target === sheetWrap) closeSheet();
    });

    $('gearBtn').addEventListener('click', function () { setView('settings'); });
    var tabs = document.querySelectorAll('.tab-btn');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () { setView(this.dataset.view); });
    }

    settingsEl.addEventListener('click', function (e) {
      var step = e.target.closest('[data-step]');
      if (step) {
        var sp = step.dataset.step.split(':');
        adjustSetting(sp[0], sp[1], +sp[2]);
        return;
      }
      var autoBtn = e.target.closest('[data-auto]');
      if (autoBtn) {
        var pid = autoBtn.dataset.auto;
        data.profiles[pid].autoAvg = !data.profiles[pid].autoAvg;
        save();
        refresh();
        return;
      }
      var fertBtn = e.target.closest('[data-fertile]');
      if (fertBtn) {
        data.ui.showFertile = !data.ui.showFertile;
        save();
        refresh();
        return;
      }
      var lockBtn = e.target.closest('[data-lock]');
      if (lockBtn) {
        var act = lockBtn.dataset.lock;
        if (act === 'set') openPin('set');
        else if (act === 'off') openPin('verify-off');
        else if (act === 'change') openPin('verify-change');
        return;
      }
      if (e.target.closest('#exportBtn')) { exportJSON(); return; }
      if (e.target.closest('#importBtn')) {
        var fileEl = settingsEl.querySelector('#importFile');
        if (fileEl) fileEl.click();
        return;
      }
      if (e.target.closest('#pasteBtn')) {
        var pbox = settingsEl.querySelector('#pasteBox');
        if (pbox) {
          pbox.classList.toggle('hidden');
          if (!pbox.classList.contains('hidden')) {
            var pta = pbox.querySelector('#pasteArea');
            if (pta) pta.focus();
          }
        }
        return;
      }
      if (e.target.closest('#pasteCancel')) {
        var cbox = settingsEl.querySelector('#pasteBox');
        if (cbox) cbox.classList.add('hidden');
        return;
      }
      if (e.target.closest('#pasteApply')) {
        var ata = settingsEl.querySelector('#pasteArea');
        var pob = parsePastedBackup(ata ? ata.value : '');
        if (!pob) { toast('붙여넣은 내용에서 기록을 찾지 못했어요'); return; }
        importFromObject(pob);
        return;
      }
    });

    settingsEl.addEventListener('input', function (e) {
      var r = e.target.closest('input[type="range"][data-range]');
      if (!r) return;
      var rp = r.dataset.range.split(':');
      var lbl = settingsEl.querySelector('[data-val="' + rp[0] + ':' + rp[1] + '"]');
      if (lbl) lbl.textContent = r.value + '일';
    });
    settingsEl.addEventListener('change', function (e) {
      var r = e.target.closest('input[type="range"][data-range]');
      if (r) {
        var rp = r.dataset.range.split(':');
        setSetting(rp[0], rp[1], +r.value);
        return;
      }
      if (e.target && e.target.id === 'importFile') {
        var file = e.target.files && e.target.files[0];
        e.target.value = '';
        handleImportFile(file);
      }
    });

    pinPadEl.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-key]');
      if (!b) return;
      var k = b.dataset.key;
      if (k === 'cancel') { closePin(); return; }
      pinPress(k);
    });
    document.addEventListener('keydown', function (e) {
      if (!pinUI) {
        if (e.key === 'Escape' && sheet) closeSheet();
        return;
      }
      if (/^[0-9]$/.test(e.key)) { pinPress(e.key); e.preventDefault(); }
      else if (e.key === 'Backspace') { pinPress('del'); e.preventDefault(); }
      else if (e.key === 'Escape' && pinUI.mode !== 'lock') { closePin(); }
    });

    window.addEventListener('hashchange', function () {
      if (pinUI && pinUI.mode === 'lock') { pendingHashImport = true; return; }
      checkImportHash();
    });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }

  function init() {
    gridEl = $('grid');
    sumsEl = $('sums');
    hintsEl = $('hint');
    chipsEl = $('chips');
    legendEl = $('legend');
    sheetWrap = $('sheetWrap');
    sheetEl = $('sheet');
    sheetBody = $('sheetBody');
    settingsEl = $('view-settings');
    fabEl = $('fab');
    toastEl = $('toast');
    pinWrap = $('pinWrap');
    pinTitleEl = $('pinTitle');
    pinErrEl = $('pinErr');
    pinDotsEl = $('pinDots');
    pinPadEl = $('pinPad');
    pinCancelEl = $('pinCancel');

    renderLegend();
    bindEvents();
    refresh();
    registerSW();

    var unlocked = false;
    try { unlocked = sessionStorage.getItem(LOCK_SESSION_KEY) === '1'; } catch (e) {}
    if (data.lock && data.lock.enabled && !unlocked) {
      if ((location.hash || '').indexOf('#import=') === 0) pendingHashImport = true;
      openPin('lock');
    } else {
      checkImportHash();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
