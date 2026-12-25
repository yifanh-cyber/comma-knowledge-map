/* 家長報告的圖片版：畫成一張可以直接貼進 LINE 的 PNG */
window.CKM = window.CKM || {};

(function (CKM) {
  'use strict';

  var W = 1080;
  var PAD = 56;
  var INNER = W - PAD * 2;

  var C = {
    paper: '#f7f5f2',
    white: '#ffffff',
    ink: '#111111',
    soft: '#333333',
    muted: '#8a857f',
    line: '#e6e6e6',
    red: '#e63946'
  };

  var ST = {
    mastered:   { bg: '#111111', fg: '#ffffff', label: '已會' },
    practicing: { bg: '#e9a23b', fg: '#231703', label: '練習中' },
    weak:       { bg: '#e63946', fg: '#ffffff', label: '需補強' },
    untaught:   { bg: '#f0eeea', fg: '#a8a29a', label: '還沒教' }
  };

  var FAMILY = '"PingFang TC","Noto Sans TC","Heiti TC","Microsoft JhengHei",sans-serif';

  function font(weight, size) { return weight + ' ' + size + 'px ' + FAMILY; }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  function ellipsis(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    var s = text;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
    return s + '…';
  }

  /* 每個區塊都是 (ctx|null, y, r) => 新的 y；傳 null 就只量高度 */

  function sectionHeader(ctx, y, r) {
    if (ctx) {
      ctx.font = font(800, 26);
      ctx.fillStyle = C.red;
      ctx.fillText('夫子一對一', PAD, y + 26);
      var w = ctx.measureText('夫子一對一').width;
      ctx.fillStyle = C.ink;
      ctx.fillText('｜學習回報', PAD + w, y + 26);

      ctx.font = font(700, 24);
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'right';
      ctx.fillText(CKM.prettyDate(r.date), W - PAD, y + 26);
      ctx.textAlign = 'left';
    }
    y += 34 + 26;

    if (ctx) {
      ctx.font = font(800, 58);
      ctx.fillStyle = C.ink;
      ctx.fillText(r.student.name, PAD, y + 58);
    }
    y += 58 + 12;

    if (ctx) {
      ctx.font = font(700, 25);
      ctx.fillStyle = C.muted;
      ctx.fillText(r.klass.name + '　' + r.subject.name, PAD, y + 25);
    }
    y += 25 + 34;

    if (ctx) {
      ctx.fillStyle = C.line;
      ctx.fillRect(PAD, y, INNER, 1);
    }
    return y + 1 + 36;
  }

  function sectionStats(ctx, y, r) {
    var s = r.summary;
    if (ctx) {
      ctx.font = font(800, 76);
      ctx.fillStyle = C.ink;
      ctx.fillText(s.mastery + '%', PAD, y + 70);
      var w = ctx.measureText(s.mastery + '%').width;

      ctx.font = font(700, 22);
      ctx.fillStyle = C.muted;
      ctx.fillText('教過的部分掌握率', PAD + w + 20, y + 44);
      ctx.fillStyle = C.soft;
      ctx.fillText('課程進度 ' + s.taught + '／' + s.total + ' 個知識點', PAD + w + 20, y + 74);

      ctx.textAlign = 'right';
      ['mastered', 'practicing', 'weak'].forEach(function (k, i) {
        var x = W - PAD - (2 - i) * 130;
        ctx.font = font(800, 34);
        ctx.fillStyle = ST[k].bg === '#f0eeea' ? C.muted : ST[k].bg;
        ctx.fillText(String(s.counts[k]), x, y + 42);
        ctx.font = font(700, 19);
        ctx.fillStyle = C.muted;
        ctx.fillText(ST[k].label, x, y + 70);
      });
      ctx.textAlign = 'left';
    }
    y += 86 + 22;

    if (ctx) {
      roundRect(ctx, PAD, y, INNER, 16, 8);
      ctx.fillStyle = ST.untaught.bg;
      ctx.fill();
      ctx.save();
      roundRect(ctx, PAD, y, INNER, 16, 8);
      ctx.clip();
      var x = PAD;
      ['mastered', 'practicing', 'weak'].forEach(function (k) {
        var w = s.total ? (s.counts[k] / s.total) * INNER : 0;
        if (w <= 0) return;
        ctx.fillStyle = ST[k].bg;
        ctx.fillRect(x, y, w, 16);
        x += w;
      });
      ctx.restore();
    }
    return y + 16 + 44;
  }

  function sectionToday(ctx, y, r) {
    if (!r.today.length) return y;

    if (ctx) {
      ctx.font = font(800, 27);
      ctx.fillStyle = C.ink;
      ctx.fillText('今天上到的內容', PAD, y + 27);
    }
    y += 27 + 22;

    r.today.forEach(function (t) {
      var st = ST[t.status] || ST.untaught;
      if (ctx) {
        roundRect(ctx, PAD, y, INNER, 76, 14);
        ctx.fillStyle = '#fbfaf8';
        ctx.fill();
        ctx.strokeStyle = C.line;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = font(800, 26);
        ctx.fillStyle = C.ink;
        var name = ellipsis(ctx, t.point.name, INNER - 200);
        ctx.fillText(name, PAD + 22, y + 32);

        ctx.font = font(600, 20);
        ctx.fillStyle = C.muted;
        ctx.fillText(ellipsis(ctx, t.point.hint || '', INNER - 200), PAD + 22, y + 60);

        var badgeW = 104;
        roundRect(ctx, W - PAD - 22 - badgeW, y + 20, badgeW, 36, 18);
        ctx.fillStyle = st.bg;
        ctx.fill();
        ctx.font = font(800, 20);
        ctx.fillStyle = st.fg;
        ctx.textAlign = 'center';
        ctx.fillText(st.label, W - PAD - 22 - badgeW / 2, y + 45);
        ctx.textAlign = 'left';
      }
      y += 76 + 12;
    });

    return y + 32;
  }

  function sectionGrid(ctx, y, r) {
    var cells = r.window;
    if (!cells.length) return y;

    if (ctx) {
      var title = r.subject.name + '　學習地圖';
      ctx.font = font(800, 27);
      ctx.fillStyle = C.ink;
      ctx.fillText(title, PAD, y + 27);
      var titleW = ctx.measureText(title).width;
      ctx.font = font(600, 20);
      ctx.fillStyle = C.muted;
      ctx.fillText('（最近學到的知識點）', PAD + titleW + 14, y + 27);
    }
    y += 27 + 22;

    var GAP = 14;
    var COLS = 3;
    var CW = (INNER - GAP * (COLS - 1)) / COLS;
    var CH = 96;

    cells.forEach(function (c, i) {
      var col = i % COLS;
      var row = Math.floor(i / COLS);
      var x = PAD + col * (CW + GAP);
      var cy = y + row * (CH + GAP);
      if (!ctx) return;

      var st = ST[c.status] || ST.untaught;
      roundRect(ctx, x, cy, CW, CH, 16);
      ctx.fillStyle = st.bg;
      ctx.fill();

      if (c.isToday) {
        roundRect(ctx, x + 2.5, cy + 2.5, CW - 5, CH - 5, 14);
        ctx.strokeStyle = c.status === 'weak' ? '#ffffff' : C.red;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.font = font(800, 25);
      ctx.fillStyle = st.fg;
      ctx.fillText(ellipsis(ctx, c.point.name, CW - 28), x + CW / 2, cy + 44);

      ctx.font = font(700, 19);
      ctx.globalAlpha = 0.82;
      ctx.fillText(st.label, x + CW / 2, cy + 74);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    });

    var rows = Math.ceil(cells.length / COLS);
    y += rows * CH + (rows - 1) * GAP + 26;

    if (ctx) {
      var lx = PAD;
      ['mastered', 'practicing', 'weak', 'untaught'].forEach(function (k) {
        roundRect(ctx, lx, y + 4, 18, 18, 5);
        ctx.fillStyle = ST[k].bg;
        ctx.fill();
        ctx.font = font(700, 20);
        ctx.fillStyle = C.muted;
        ctx.fillText(ST[k].label, lx + 26, y + 20);
        lx += 26 + ctx.measureText(ST[k].label).width + 28;
      });
      if (r.today.length) {
        ctx.strokeStyle = C.red;
        ctx.lineWidth = 3;
        roundRect(ctx, lx, y + 4, 18, 18, 5);
        ctx.stroke();
        ctx.font = font(700, 20);
        ctx.fillStyle = C.muted;
        ctx.fillText('今天上到', lx + 26, y + 20);
      }
    }
    return y + 24 + 40;
  }

  function sectionFooter(ctx, y, r) {
    if (ctx) {
      ctx.fillStyle = C.line;
      ctx.fillRect(PAD, y, INNER, 1);
    }
    y += 1 + 26;
    if (ctx) {
      ctx.font = font(700, 22);
      ctx.fillStyle = C.muted;
      ctx.fillText([r.branchName, r.teacherName].filter(Boolean).join('　') || '夫子一對一', PAD, y + 22);
      ctx.textAlign = 'right';
      ctx.fillText('夫子一對一 學習回報', W - PAD, y + 22);
      ctx.textAlign = 'left';
    }
    return y + 22;
  }

  var SECTIONS = [sectionHeader, sectionStats, sectionToday, sectionGrid, sectionFooter];

  function layout(ctx, r) {
    var y = PAD;
    SECTIONS.forEach(function (fn) { y = fn(ctx, y, r); });
    return y + PAD;
  }

  /**
   * @param {object} r CKM.buildReport() 的結果
   * @param {number} scale 2 = 高解析度
   * @returns {HTMLCanvasElement}
   */
  CKM.reportCanvas = function (r, scale) {
    scale = scale || 2;
    var probe = document.createElement('canvas').getContext('2d');
    var height = Math.ceil(layout(probe, r));

    var canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = height * scale;
    var ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, W, height);
    roundRect(ctx, 20, 20, W - 40, height - 40, 26);
    ctx.fillStyle = C.white;
    ctx.fill();

    layout(ctx, r);
    return canvas;
  };
})(window.CKM);
