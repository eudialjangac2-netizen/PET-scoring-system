/* Nhập bài làm FCE trên máy (Google Sheet "FCE RUBY MOCK TESTS RESULTS") thay cho quét phiếu giấy.
   Đọc 2 tab: "Raw Answers" (từng câu) và "FCE Results" (tổng từng học sinh, có cột VI PHẠM).
   Lưu ý: TIMESTAMP trong sheet là giờ NỘP BÀI (mọi câu của một lần nộp cùng một giờ), không phải giờ làm từng câu.
   Hai cách chọn bài: (1) chọn đợt theo cột ROUND của tab "FCE Results" (rounds / buildRound, cách chính, ghép đúng như sheet);
   (2) tick từng dòng (lines / build, cách cũ, dùng khi sheet không có cột ROUND). */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.OnlineImport = f(); })(typeof window !== 'undefined' ? window : this, function () {
  function parseCSV(t) {
    var rows = [], row = [], cur = '', q = false, i = 0;
    t = String(t).replace(/^﻿/, '');
    for (; i < t.length; i++) {
      var c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function sheetId(s) { var m = /\/d\/([\w-]+)/.exec(s || ''); return m ? m[1] : String(s || '').trim(); }
  function fetchTab(id, tab) {
    var url = 'https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:csv&sheet=' + encodeURIComponent(tab);
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (t) { if (/^\s*</.test(t)) throw new Error('Sheet chưa mở quyền xem'); return parseCSV(t); });
  }
  function fetchSheet(urlOrId) {
    var id = sheetId(urlOrId);
    return Promise.all([fetchTab(id, 'Raw Answers'), fetchTab(id, 'FCE Results')]).then(function (a) { return { raw: a[0], res: a[1] }; });
  }
  function tsMs(s) { // dd/mm/yyyy hh:mm:ss
    var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2}):?(\d{2})?/.exec(s || '');
    return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime() : 0;
  }
  function objs(rows) {
    if (!rows || !rows.length) return [];
    var head = rows[0].map(function (h) { return String(h).toUpperCase().replace(/\s+/g, ' ').trim(); });
    return rows.slice(1).filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); })
      .map(function (r) { var o = {}; head.forEach(function (h, i) { o[h] = r[i] == null ? '' : String(r[i]).trim(); }); return o; });
  }
  function pad(n) { return (+n < 10 ? '0' : '') + +n; }
  function fmtTs(d) { // ô ngày giờ trong file .xlsx (giờ của sheet nằm ở phần UTC)
    return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
  }
  function dayOf(ts) { var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(ts || ''); return m ? pad(m[1]) + '/' + pad(m[2]) + '/' + m[3] : String(ts || '').slice(0, 10); }
  function lineKey(testId, skill, ts) { return testId + '|' + skill + '|' + dayOf(ts); }
  // mọi lần nộp: [{id, name, cls, skill, testId, ts, tsMs, violations, items:[[q, part, given, correct, earned]]}]
  function submissions(sheets) {
    var vio = {}, recs = {};
    objs(sheets.res).forEach(function (r) {
      var k = (r['STUDENT ID'] || '').toUpperCase() + '|' + r['TEST ID'];
      vio[k] = Math.max(vio[k] || 0, parseInt(r['VI PHẠM'], 10) || 0);
    });
    objs(sheets.raw).forEach(function (r) {
      var id = (r['STUDENT ID'] || '').toUpperCase().replace(/\s/g, ''), skill = (r['SKILL'] || '').toLowerCase();
      if (!id || (skill !== 'reading' && skill !== 'listening')) return;
      var key = id + '|' + skill + '|' + r['TEST ID'] + '|' + r['TIMESTAMP'];
      var rec = recs[key] = recs[key] || { id: id, name: r['HỌ VÀ TÊN'], cls: r['LỚP'], skill: skill, testId: r['TEST ID'], ts: r['TIMESTAMP'], tsMs: tsMs(r['TIMESTAMP']), violations: vio[id + '|' + r['TEST ID']] || 0, items: [] };
      var m = /^(\d+(?:\.\d+)?)/.exec(r['POINTS'] || '');
      rec.items.push([parseInt(r['QUESTION'], 10), parseInt(r['PART'], 10), r['GIVEN ANSWER'] || '', r['CORRECT ANSWER'] || '', m ? parseFloat(m[1]) : 0]);
    });
    return Object.keys(recs).map(function (k) { return recs[k]; });
  }
  // Một sheet chứa bài của mọi đợt Mock, nên giáo viên phải chọn "dòng" (mã đề + kỹ năng + ngày nộp) trước khi nhập.
  function lines(sheets, inClass) {
    var out = {};
    submissions(sheets).forEach(function (r) {
      if (!inClass(r.id)) return;
      var key = lineKey(r.testId, r.skill, r.ts);
      var l = out[key] = out[key] || { key: key, testId: r.testId, skill: r.skill, day: dayOf(r.ts), ids: {} };
      l.ids[r.id] = 1;
    });
    var ms = function (l) { return tsMs(l.day + ' 00:00'); };
    return Object.keys(out).map(function (k) { var l = out[k]; l.count = Object.keys(l.ids).length; delete l.ids; return l; })
      .sort(function (a, b) { return ms(b) - ms(a) || a.testId.localeCompare(b.testId) || a.skill.localeCompare(b.skill); });
  }
  // chỉ lấy các dòng được chọn; mỗi học sinh + kỹ năng giữ lần nộp mới nhất trong các dòng đó
  function build(sheets, picked) {
    var latest = {};
    submissions(sheets).forEach(function (r) {
      if ((picked || []).indexOf(lineKey(r.testId, r.skill, r.ts)) < 0) return;
      var g = r.id + '|' + r.skill;
      if (!latest[g] || r.tsMs > latest[g].tsMs) latest[g] = r;
    });
    return Object.keys(latest).map(function (k) { return latest[k]; });
  }
  // ---------- chọn theo cột ROUND của tab "FCE Results" ----------
  // Tab "FCE Results" là bảng điểm nền tảng đã chốt cho từng đợt: mỗi học sinh một dòng có ROUND (vd "Mock Test 2"), mã đề Reading (READ TEST),
  // mã đề Listening (LISTEN TEST) và điểm từng Part. Riêng Use of English có thể lấy từ BÀI LÀM LẠI (Mock 2: mock2_uoeretest_A/B/C): bài này nằm trong
  // Raw Answers với SKILL = reading, chỉ có Part 2-4, nộp sau bài gốc. Nếu chỉ lấy "bài mới nhất" thì bài làm lại đè mất Reading gốc (thiếu trang).
  // Vì vậy mỗi nhóm Part được lấy đúng bài có điểm từng Part khớp với sheet; không khớp thì lấy bài gốc mới nhất và báo lại.
  var COLS = {
    reading: [['REA P1', 1], ['REA P5', 5], ['REA P6', 6], ['REA P7', 7]],
    uoe: [['UOE P2', 2], ['UOE P3', 3], ['UOE P4', 4]],
    listening: [['LIS P1', 1], ['LIS P2', 2], ['LIS P3', 3], ['LIS P4', 4]]
  };
  function numOf(v) { v = String(v == null ? '' : v).trim(); return v !== '' && isFinite(+v) ? +v : null; }
  function wantOf(row, cols) { // điểm từng Part trong sheet; null nếu cả nhóm để trống (học sinh chưa thi)
    var v = cols.map(function (c) { return numOf(row[c[0]]); });
    return v.every(function (x) { return x === null; }) ? null : v.map(function (x) { return x || 0; });
  }
  function hasScore(row) { return !!(wantOf(row, COLS.reading) || wantOf(row, COLS.uoe) || wantOf(row, COLS.listening)); }
  function idOf(r) { return (r['STUDENT ID'] || '').toUpperCase().replace(/\s/g, ''); }
  function partSums(rec) { var s = {}; rec.items.forEach(function (it) { s[it[1]] = (s[it[1]] || 0) + it[4]; }); return s; }
  function matches(rec, cols, want) { var s = partSums(rec); return cols.every(function (c, i) { return (s[c[1]] || 0) === want[i]; }); }
  function partsOnly(rec, cols) { var ok = {}; cols.forEach(function (c) { ok[c[1]] = 1; }); return rec.items.every(function (it) { return ok[it[1]]; }); }
  function pickItems(rec, cols) { var ok = {}; cols.forEach(function (c) { ok[c[1]] = 1; }); return rec.items.filter(function (it) { return ok[it[1]]; }); }
  function latestFirst(a, b) { return b.tsMs - a.tsMs; }
  // mỗi học sinh một dòng trong đợt (dòng có điểm, mới nhất)
  function roundRows(sheets, round) {
    var out = {};
    objs(sheets.res).forEach(function (r) {
      if ((r['ROUND'] || '') !== round || !hasScore(r)) return;
      var id = idOf(r); if (!id) return;
      if (!out[id] || tsMs(r['TIMESTAMP']) >= tsMs(out[id]['TIMESTAMP'])) out[id] = r;
    });
    return out;
  }
  // các đợt có điểm của lớp: [{round, count}] (dòng chỉ có Writing, vd "Mock Test 2 - Retake ...", không tính)
  function rounds(sheets, inClass) {
    var seen = {};
    objs(sheets.res).forEach(function (r) {
      var rd = r['ROUND']; if (!rd || !hasScore(r)) return;
      var id = idOf(r); if (!id || (inClass && !inClass(id))) return;
      (seen[rd] = seen[rd] || {})[id] = 1;
    });
    return Object.keys(seen).map(function (k) { return { round: k, count: Object.keys(seen[k]).length }; })
      .sort(function (a, b) { return a.round.localeCompare(b.round, 'vi', { numeric: true }); });
  }
  // recs: cùng dạng build() (thêm rec.uoe nếu Use of English lấy từ bài làm lại); notes: [{id, name, text}] những chỗ giáo viên cần xem lại
  function buildRound(sheets, round, inClass) {
    var rows = roundRows(sheets, round), mine = {}, recs = [], notes = [], retest = 0;
    submissions(sheets).forEach(function (s) { (mine[s.id] = mine[s.id] || []).push(s); });
    Object.keys(rows).forEach(function (id) {
      if (inClass && !inClass(id)) return;
      var row = rows[id], all = mine[id] || [], name = row['HỌ VÀ TÊN'] || id, vio = parseInt(row['VI PHẠM'], 10) || 0;
      var note = function (t) { notes.push({ id: id, name: name, text: t }); };
      var wr = wantOf(row, COLS.reading), wu = wantOf(row, COLS.uoe), wl = wantOf(row, COLS.listening);
      if (wr || wu) {
        var test = row['READ TEST'], base = all.filter(function (s) { return s.skill === 'reading' && s.testId === test; }).sort(latestFirst);
        var b = (wr && base.filter(function (s) { return matches(s, COLS.reading, wr); })[0]) || base[0];
        if (!b) note('Sheet có điểm Reading' + (test ? ' (đề ' + test + ')' : '') + ' nhưng không thấy bài làm trong Raw Answers.');
        else {
          if (wr && !matches(b, COLS.reading, wr)) note('Điểm Reading trong sheet không khớp bài làm của đề ' + test + ' (lấy bài mới nhất).');
          var u = b;
          if (wu) {
            var cand = all.filter(function (s) { return s.skill === 'reading' && (s === b || (s.tsMs > b.tsMs && partsOnly(s, COLS.uoe))); }).sort(latestFirst);
            u = cand.filter(function (s) { return matches(s, COLS.uoe, wu); })[0];
            if (!u) { u = b; note('Điểm Use of English trong sheet không khớp bài gốc và không thấy bài làm lại nào khớp (đang lấy bài gốc ' + b.testId + ').'); }
          }
          var rec = { id: id, name: b.name, cls: b.cls, skill: 'reading', testId: b.testId, ts: b.ts, tsMs: b.tsMs, violations: vio,
            items: pickItems(b, COLS.reading).concat(pickItems(u, COLS.uoe)) };
          if (u !== b) { rec.uoe = { testId: u.testId, ts: u.ts }; retest++; }
          recs.push(rec);
        }
      }
      if (wl) {
        var lt = row['LISTEN TEST'], ls = all.filter(function (s) { return s.skill === 'listening' && s.testId === lt; }).sort(latestFirst);
        var l = ls.filter(function (s) { return matches(s, COLS.listening, wl); })[0] || ls[0];
        if (!l) note('Sheet có điểm Listening' + (lt ? ' (đề ' + lt + ')' : '') + ' nhưng không thấy bài làm trong Raw Answers.');
        else {
          if (!matches(l, COLS.listening, wl)) note('Điểm Listening trong sheet không khớp bài làm của đề ' + lt + ' (lấy bài mới nhất).');
          recs.push({ id: id, name: l.name, cls: l.cls, skill: 'listening', testId: l.testId, ts: l.ts, tsMs: l.tsMs, violations: vio, items: l.items });
        }
      }
    });
    return { recs: recs, notes: notes, retest: retest };
  }

  var SKILLS = ['reading', 'listening'];
  // Lần nhập mới thay hết bài máy cũ của phiên. Học sinh bị bỏ bài giữ bản ghi rỗng có giờ mới,
  // để việc bỏ được đồng bộ lên Google Sheet và bản cũ không quay lại.
  // fresh: [{key, rec}] -> { next, lost: [{key, skill}] }
  function replace(prev, fresh, now) {
    var next = {}, lost = [];
    Object.keys(prev || {}).forEach(function (k) { next[k] = prev[k].reading || prev[k].listening ? { at: now } : prev[k]; });
    fresh.forEach(function (f) {
      var o = next[f.key];
      if (!o || o.at !== now) o = next[f.key] = { at: now };
      o[f.rec.skill] = { testId: f.rec.testId, ts: f.rec.ts, items: f.rec.items };
      if (f.rec.uoe) o[f.rec.skill].uoe = f.rec.uoe;   // Use of English lấy từ bài làm lại (khác đề gốc)
      o.violations = Math.max(o.violations || 0, f.rec.violations || 0);
    });
    Object.keys(prev || {}).forEach(function (k) { SKILLS.forEach(function (s) { if (prev[k][s] && !next[k][s]) lost.push({ key: k, skill: s }); }); });
    return { next: next, lost: lost };
  }
  // các dòng đã chọn ở lần nhập trước (chỉ bài nhập bằng cách chọn dòng mới có "at"), để tick sẵn
  function pickedBefore(online) {
    var seen = {};
    Object.keys(online || {}).forEach(function (k) {
      var o = online[k];
      if (o.at) SKILLS.forEach(function (s) { if (o[s]) seen[lineKey(o[s].testId, s, o[s].ts)] = 1; });
    });
    return Object.keys(seen);
  }
  return { parseCSV: parseCSV, sheetId: sheetId, fetchSheet: fetchSheet, lines: lines, build: build, rounds: rounds, buildRound: buildRound, replace: replace, pickedBefore: pickedBefore, fmtTs: fmtTs, tsMs: tsMs };
});
