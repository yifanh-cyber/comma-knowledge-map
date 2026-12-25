/* 夫子一對一知識點分析系統 — 共用工具 */
window.CKM = window.CKM || {};

(function (CKM) {
  'use strict';

  CKM.STATUS = ['mastered', 'practicing', 'weak', 'untaught'];

  CKM.STATUS_META = {
    mastered:   { key: 'mastered',   label: '已會',   short: '會',  icon: '✓', order: 0 },
    practicing: { key: 'practicing', label: '練習中', short: '練',  icon: '～', order: 1 },
    weak:       { key: 'weak',       label: '需補強', short: '補',  icon: '!', order: 2 },
    untaught:   { key: 'untaught',   label: '還沒教', short: '—',  icon: '', order: 3 }
  };

  // 老師在平板上連點時的輪替順序（還沒教 → 已會 → 練習中 → 需補強 → 還沒教）
  CKM.CYCLE = ['untaught', 'mastered', 'practicing', 'weak'];

  CKM.nextStatus = function (status) {
    var i = CKM.CYCLE.indexOf(status || 'untaught');
    return CKM.CYCLE[(i + 1) % CKM.CYCLE.length];
  };

  /* ---------- DOM ---------- */

  CKM.el = function (tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  };

  CKM.$ = function (sel, root) { return (root || document).querySelector(sel); };
  CKM.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  CKM.clear = function (node) { while (node.firstChild) node.removeChild(node.firstChild); };

  /* ---------- 網址參數 ---------- */

  CKM.query = function (key) {
    return new URLSearchParams(window.location.search).get(key);
  };

  CKM.go = function (page, params) {
    var qs = new URLSearchParams(params || {}).toString();
    window.location.href = page + (qs ? '?' + qs : '');
  };

  /* ---------- 日期 ---------- */

  CKM.today = function () {
    var d = new Date();
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0')
    ].join('-');
  };

  CKM.prettyDate = function (iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return iso || '';
    var week = ['日', '一', '二', '三', '四', '五', '六'][
      new Date(+p[0], +p[1] - 1, +p[2]).getDay()
    ];
    return +p[1] + '月' + +p[2] + '日（' + week + '）';
  };

  /* ---------- 提示 ---------- */

  var toastTimer = null;
  CKM.toast = function (message, kind) {
    var box = CKM.$('#ckm-toast');
    if (!box) {
      box = CKM.el('div', { id: 'ckm-toast', class: 'toast' });
      document.body.appendChild(box);
    }
    box.textContent = message;
    box.className = 'toast is-on' + (kind ? ' toast--' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.className = 'toast'; }, 2600);
  };

  /* ---------- 本機偏好 ---------- */

  CKM.pref = {
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem('ckm.pref.' + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem('ckm.pref.' + key, JSON.stringify(value)); } catch (e) {}
    }
  };

  /* ---------- 知識點表查詢 ---------- */

  CKM.curriculum = {
    get: function (subjectId) {
      return (window.CKM_CURRICULUM || {})[subjectId] || null;
    },
    list: function () {
      var all = window.CKM_CURRICULUM || {};
      return Object.keys(all).map(function (k) { return all[k]; });
    },
    // 攤平成知識點陣列，每一項都帶著它的冊次與單元
    points: function (subjectId) {
      var subject = CKM.curriculum.get(subjectId);
      if (!subject) return [];
      if (subject.__flat) return subject.__flat;
      var flat = [];
      (subject.stages || []).forEach(function (stage) {
        (stage.units || []).forEach(function (unit) {
          (unit.points || []).forEach(function (point) {
            flat.push({
              id: point.id,
              name: point.name,
              hint: point.hint || '',
              unitId: unit.id,
              unitName: unit.name,
              stageId: stage.id,
              stageName: stage.name,
              subjectId: subject.id
            });
          });
        });
      });
      Object.defineProperty(subject, '__flat', { value: flat, enumerable: false });
      return flat;
    },
    point: function (subjectId, pointId) {
      var hit = null;
      CKM.curriculum.points(subjectId).some(function (p) {
        if (p.id === pointId) { hit = p; return true; }
        return false;
      });
      return hit;
    }
  };

  /* ---------- 統計 ---------- */

  // marks: { pointId: status }
  CKM.summarise = function (subjectId, marks) {
    var points = CKM.curriculum.points(subjectId);
    var counts = { mastered: 0, practicing: 0, weak: 0, untaught: 0 };
    points.forEach(function (p) {
      var s = (marks || {})[p.id] || 'untaught';
      if (counts[s] === undefined) s = 'untaught';
      counts[s] += 1;
    });
    var taught = counts.mastered + counts.practicing + counts.weak;
    return {
      total: points.length,
      counts: counts,
      taught: taught,
      // 掌握率只看教過的部分，沒教過的不算學生的帳
      mastery: taught ? Math.round((counts.mastered / taught) * 100) : 0,
      coverage: points.length ? Math.round((taught / points.length) * 100) : 0
    };
  };
})(window.CKM);
