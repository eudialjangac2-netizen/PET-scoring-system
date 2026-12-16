/* nhan-xet-tien-bo.js — nhận xét tiến bộ theo đợt Mock + chọn "3 ưu tiên" cho phiếu KET / PET / FCE.
 * Hàm thuần, không đụng DOM, chạy được trong trình duyệt lẫn Node. Lời văn nằm trong nhan-xet-mau.json (khối "tienBo");
 * các mặc định bên dưới chỉ dùng khi file đó chưa có khối này.
 *
 *   NhanXetTienBo.build(cfg, ctx)      -> { co, groups, tien, dong, below }      câu "so với Mock N" + câu kết theo đợt
 *   NhanXetTienBo.pick(cfg, cands)     -> danh sách ưu tiên đã xếp hạng (tối đa 3)
 *   NhanXetTienBo.text(cfg, c)         -> câu hiển thị trong khung "3 ưu tiên": Part (v/n) · Dạng bài · Tập trung
 *   NhanXetTienBo.short(c)             -> "Reading Part 4 (3/5)" dùng trong nhận xét
 *   NhanXetTienBo.strategies(cfg, sg)  -> 2 ưu tiên chiến lược làm bài (Mock 5)
 *
 * Quy ước: em = chủ ngữ của mọi câu nhận xét. Ngưỡng điểm Scale: tăng >= 4 là "có tiến bộ", >= 8 là "tiến bộ nhiều",
 * giảm >= 4 là "giảm"; lên Grade chỉ tính khi vừa qua ranh giới vừa tăng >= 4 (chênh 1-3 điểm nằm trong sai số đo).
 */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.NhanXetTienBo = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DEF = {
    nguong: { tang: 4, nhieu: 8 },
    theoDot: { '2': { so: 1, nhan: 'Mock 1' }, '3': { so: 2, nhan: 'Mock 2' }, '4': { so: 2, nhan: 'Mock 2 (cuối kỳ 1)' }, '5': { so: 4, nhan: 'Mock 4' } },
    cauMo: 'So với {nhan}, ',
    nhom: {
      lenGrade: 'em đã nâng {list}, một bước tiến đáng khen.',
      nhieu: 'em đã tiến bộ nhiều ở {list}.',
      tang: 'em có tiến bộ ở {list}.',
      cham: 'em vừa chạm Grade {grade} ở {list}, em cần củng cố để giữ vững.',
      giuVung: 'em giữ vững phong độ ở {list}.',
      chuaDoi: '{list} chưa có thay đổi đáng kể và vẫn dưới Grade C, em cần luyện tập tích cực hơn để đạt chuẩn {cefr}.',
      giam: '{list}, em cần ôn lại các phần còn yếu để lấy lại phong độ.',
      tut: '{list}, em cần ôn lại để lấy lại mức đã đạt.'
    },
    vePhu: ', song {list} vẫn chưa đạt chuẩn {cefr}',
    ketThuc: {
      '2': { co: 'Sang kỳ 2, em thực hiện các ưu tiên ở khung bên cạnh.', khong: 'Sang kỳ 2, em tiếp tục luyện tập đều đặn.' },
      '3': { tot: 'Em đã giữ được nhịp học sau kỳ nghỉ Tết, hãy tiếp tục thực hiện các ưu tiên ở khung bên cạnh.', trungTinh: 'Em cần củng cố thêm sau kỳ nghỉ Tết, hãy thực hiện các ưu tiên ở khung bên cạnh.', xau: 'Điểm giảm sau kỳ nghỉ dài là điều thường gặp; em cần lấy lại nhịp học, bắt đầu từ các ưu tiên ở khung bên cạnh.' },
      '4': { co: 'Em tiếp tục thực hiện các ưu tiên ở khung bên cạnh để chuẩn bị cho kỳ thi.', khong: 'Em tiếp tục luyện tập đều đặn để chuẩn bị cho kỳ thi.' },
      '5': { duoi: 'Còn 2 tuần nữa là đến kỳ thi, em tập trung nhất vào {below} và chiến lược làm bài, không học thêm kiến thức mới.', dat: 'Còn 2 tuần nữa là đến kỳ thi, em tập trung vào chiến lược làm bài và quản lý thời gian, không học thêm kiến thức mới.' }
    },
    uuTien: { minMat: 2, toiDa: 3, moiKyNang: 2, duoiChuanTruoc: true, chienLuocMock: [5] },
    chienLuoc: {
      thoiGian: 'Quản lý thời gian: chia thời gian theo từng Part, không dừng quá lâu ở một câu.',
      kiemTra: 'Kiểm tra lại: dành vài phút cuối để rà soát đáp án và chính tả.',
      khongBoTrong: 'Không bỏ trống câu nào: trả lời sai không bị trừ điểm.',
      toDung: 'Tô kín một ô tròn cho mỗi câu để không mất điểm oan.',
      chinhTa: 'Chính tả và dạng từ: kiểm tra lại cách viết trước khi nộp bài.'
    },
    ruRi: { boTrong: 'Không bỏ trống câu nào: trả lời sai không bị trừ điểm.', toSai: 'Tô kín một ô tròn cho mỗi câu để không mất điểm oan.', ca2: 'Không bỏ trống và tô kín một ô tròn cho mỗi câu để không mất điểm oan.' },
    macDinh: { dang: '', mui: 'xem lại các câu sai và đối chiếu đáp án' },
    nhan: { dang: 'Dạng bài', mui: 'Tập trung' }
  };
  var fill = function (t, o) { return String(t || '').replace(/\{(\w+)\}/g, function (_, k) { return o[k] != null ? o[k] : ''; }); };
  var joinList = function (a) { return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]; };
  var isObj = function (x) { return x && typeof x === 'object' && !Array.isArray(x); };
  var merge = function (a, b) { var o = {}; Object.keys(a).forEach(function (k) { o[k] = a[k]; }); Object.keys(b || {}).forEach(function (k) { o[k] = (isObj(b[k]) && isObj(a[k])) ? merge(a[k], b[k]) : b[k]; }); return o; };
  var rankOf = function (grades, v) { for (var i = 0; i < grades.length; i++) if (v >= grades[i][0]) return grades.length - i; return 0; };
  var letterOf = function (grades, v) { for (var i = 0; i < grades.length; i++) if (v >= grades[i][0]) return grades[i][1]; return ''; };
  var cap1 = function (t) { return String(t || '').replace(/^./, function (c) { return c.toUpperCase(); }); };

  function classify(cfg, grades, cur, prev) {
    var d = cur - prev, gc = rankOf(grades, cur), gp = rankOf(grades, prev), T = cfg.nguong;
    if (gc > gp && d >= T.tang) return 'lenGrade';
    if (gc > gp) return 'cham';
    if (gc < gp && d <= -T.tang) return 'tut';
    if (d >= T.nhieu) return 'nhieu';
    if (d >= T.tang) return 'tang';
    if (d <= -T.tang) return 'giam';
    return gc >= 1 ? 'giuVung' : 'chuaDoi';
  }

  /* ctx = { dot, cur: {id:{ten,scale}}, ref: {id:scale}|null, grades:[[ngưỡng,'A'],..], cefr, hasPrio }
   * Kỹ năng thiếu điểm ở một trong hai đợt thì bỏ qua (không so được). */
  function build(userCfg, ctx) {
    var cfg = merge(DEF, userCfg || {}), dm = cfg.theoDot[String(ctx.dot)] || null, out = { co: false, groups: {}, tien: '', dong: '', below: [] };
    Object.keys(ctx.cur).forEach(function (id) { var c = ctx.cur[id]; if (c.scale != null && rankOf(ctx.grades, c.scale) < 1) out.below.push(c.ten); });
    if (!ctx.ref) return out;
    var groups = {}, order = ['lenGrade', 'nhieu', 'tang', 'cham', 'giuVung', 'chuaDoi', 'giam', 'tut'];
    Object.keys(ctx.cur).forEach(function (id) {
      var c = ctx.cur[id], p = ctx.ref[id]; if (c.scale == null || p == null) return;
      var k = classify(cfg, ctx.grades, c.scale, p); (groups[k] = groups[k] || []).push({ id: id, ten: c.ten, d: c.scale - p, cur: c.scale, prev: p });
    });
    if (!Object.keys(groups).length) return out;
    out.co = true; out.groups = groups;
    var item = {
      lenGrade: function (x) { var gc = letterOf(ctx.grades, x.cur), gp = letterOf(ctx.grades, x.prev); return gp ? x.ten + ' từ Grade ' + gp + ' lên Grade ' + gc : x.ten + ' lên Grade ' + gc + ' (đạt chuẩn ' + ctx.cefr + ')'; },
      nhieu: function (x) { return x.ten + ' (tăng ' + x.d + ' điểm Scale)'; },
      tang: function (x) { return x.ten + ' (tăng ' + x.d + ' điểm Scale)'; },
      giam: function (x) { return x.ten + ' giảm ' + Math.abs(x.d) + ' điểm Scale'; },
      tut: function (x) { var gc = letterOf(ctx.grades, x.cur), gp = letterOf(ctx.grades, x.prev); return x.ten + (gc ? ' giảm từ Grade ' + gp + ' xuống Grade ' + gc : ' giảm từ Grade ' + gp + ' xuống dưới Grade C'); }
    };
    var sens = [];
    order.forEach(function (k) {
      var g = groups[k]; if (!g) return;
      var names = g.map(function (x) { return item[k] ? item[k](x) : x.ten; });
      var s = fill(cfg.nhom[k], { list: joinList(names), cefr: ctx.cefr, grade: letterOf(ctx.grades, g[0].cur) });
      if (k === 'nhieu' || k === 'tang') {
        var bl = g.filter(function (x) { return rankOf(ctx.grades, x.cur) < 1; }).map(function (x) { return x.ten; });
        if (bl.length) s = s.replace(/\.$/, '') + fill(cfg.vePhu, { list: joinList(bl), cefr: ctx.cefr }) + '.';
      }
      sens.push(s);
    });
    var nhan = ctx.nhan || (dm ? dm.nhan : 'lần trước');
    sens = sens.map(function (s, i) { return i === 0 ? fill(cfg.cauMo, { nhan: nhan }) + s : cap1(s); });
    out.tien = cap1(sens.join(' '));
    var ks = cfg.ketThuc[String(ctx.dot)];
    if (ks) {
      if (ctx.dot === 2 || ctx.dot === 4) out.dong = fill(ctx.hasPrio === false ? ks.khong : ks.co, {});
      else if (ctx.dot === 3) out.dong = fill((groups.giam || groups.tut) ? ks.xau : groups.chuaDoi ? ks.trungTinh : ks.tot, {});
      else if (ctx.dot === 5) out.dong = fill(out.below.length ? ks.duoi : ks.dat, { below: joinList(out.below) });
    }
    return out;
  }

  /* cands: [{skill, label:'Reading Part 4', v, n, lost, cost, duoi, dang, mui}] -> kỹ năng dưới chuẩn (duoi) đứng trước, rồi xếp theo điểm Scale ước tính mất nhiều nhất;
   * chỉ nhận mục mất từ minMat điểm thô trở lên; tối đa moiKyNang mục mỗi kỹ năng, toiDa mục tổng. */
  function pick(userCfg, cands) {
    var U = merge(DEF, userCfg || {}).uuTien, per = {}, out = [];
    cands.filter(function (c) { return c.lost >= U.minMat; })
      .sort(function (a, b) { return (U.duoiChuanTruoc ? (b.duoi ? 1 : 0) - (a.duoi ? 1 : 0) : 0) || (b.cost - a.cost) || (b.lost - a.lost) || (a.v / a.n - b.v / b.n); })
      .forEach(function (c) { if (out.length >= U.toiDa) return; per[c.skill] = per[c.skill] || 0; if (per[c.skill] >= U.moiKyNang) return; per[c.skill]++; out.push(c); });
    return out;
  }
  var short = function (c) { return c.label + ' (' + c.v + '/' + c.n + ')'; };
  function text(userCfg, c) {
    var cfg = merge(DEF, userCfg || {}), L = cfg.nhan, parts = [short(c)];
    if (c.dang) parts.push(L.dang + ': ' + c.dang);
    parts.push(L.mui + ': ' + (c.mui || cfg.macDinh.mui));
    return parts.join(' · ').replace(/[.\s]+$/, '') + '.';
  }
  /* sg = { boTrong, toSai, cuoi (bỏ trống dồn Part cuối), chinhTa } -> 2 dòng chiến lược, ưu tiên theo dấu hiệu thật của học sinh */
  function strategies(userCfg, sg) {
    var C = merge(DEF, userCfg || {}).chienLuoc, out = [];
    sg = sg || {};
    if (sg.cuoi) out.push(C.thoiGian);
    if (sg.boTrong) out.push(C.khongBoTrong);
    if (sg.toSai) out.push(C.toDung);
    if (sg.chinhTa) out.push(C.chinhTa);
    [C.thoiGian, C.kiemTra].forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out.slice(0, 2);
  }
  return { build: build, pick: pick, text: text, short: short, strategies: strategies, classify: classify, DEF: DEF, merge: merge };
});
