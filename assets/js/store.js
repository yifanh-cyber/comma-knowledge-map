/* 夫子一對一知識點分析系統 — 資料層
 *
 * 正式模式：打 Google Apps Script 網頁應用（資料存在 Google 試算表）
 * 試用模式：沒設定後端網址時，全部存在這台平板的 localStorage，讓老師可以先試用
 */
window.CKM = window.CKM || {};

(function (CKM) {
  'use strict';

  var ENDPOINT_KEY = 'ckm.endpoint';
  var TOKEN_KEY = 'ckm.token';
  var CACHE_KEY = 'ckm.cache.';
  var OUTBOX_KEY = 'ckm.outbox';
  var DEMO_KEY = 'ckm.demo';

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var store = {};

  /* ---------------- 連線設定 ---------------- */

  store.endpoint = function () { return localStorage.getItem(ENDPOINT_KEY) || ''; };
  store.token = function () { return localStorage.getItem(TOKEN_KEY) || ''; };

  store.configure = function (endpoint, token) {
    if (endpoint) localStorage.setItem(ENDPOINT_KEY, endpoint.trim());
    else localStorage.removeItem(ENDPOINT_KEY);
    if (token) localStorage.setItem(TOKEN_KEY, token.trim());
    else localStorage.removeItem(TOKEN_KEY);
  };

  store.mode = function () { return store.endpoint() ? 'sheet' : 'demo'; };

  /* ---------------- 傳輸 ---------------- */

  // Apps Script 的 /exec 對 text/plain 的 POST 不會觸發 CORS 預檢，
  // 這是瀏覽器直接打 Apps Script 唯一穩定的寫入方式。
  function call(action, payload) {
    var url = store.endpoint();
    var body = JSON.stringify({
      action: action,
      token: store.token(),
      payload: payload || {}
    });
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body,
      redirect: 'follow'
    }).then(function (res) {
      if (!res.ok) throw new Error('後端回應 ' + res.status);
      return res.text();
    }).then(function (text) {
      var data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        // 多半是權限沒開成「任何人」，Google 會回登入頁的 HTML
        throw new Error('後端沒有回傳 JSON，請確認網頁應用程式的存取權限設為「任何人」');
      }
      if (!data.ok) throw new Error(data.error || '後端未知錯誤');
      return data.data;
    });
  }

  /* ---------------- 離線待送佇列 ---------------- */

  store.outbox = function () { return readJSON(OUTBOX_KEY, []); };

  function enqueue(action, payload) {
    var box = store.outbox();
    box.push({ action: action, payload: payload, at: Date.now() });
    writeJSON(OUTBOX_KEY, box);
  }

  store.flushOutbox = function () {
    if (store.mode() !== 'sheet') return Promise.resolve(0);
    var box = store.outbox();
    if (!box.length) return Promise.resolve(0);
    var sent = 0;
    return box.reduce(function (chain, item) {
      return chain.then(function () {
        return call(item.action, item.payload).then(function () { sent += 1; });
      });
    }, Promise.resolve()).then(function () {
      writeJSON(OUTBOX_KEY, []);
      return sent;
    }).catch(function () {
      // 還是送不出去就留著，下次開啟再試
      writeJSON(OUTBOX_KEY, box.slice(sent));
      return sent;
    });
  };

  /* ---------------- 試用模式的本機資料 ---------------- */

  function demoData() {
    var data = readJSON(DEMO_KEY, null);
    if (!data) {
      data = CKM.demoSeed ? CKM.demoSeed() : { branches: [], teachers: [], slots: [], students: [], roster: [] };
      data.marks = data.marks || {};
      data.lessons = data.lessons || [];
      data.reports = data.reports || [];
      writeJSON(DEMO_KEY, data);
    }
    return data;
  }

  store.resetDemo = function () {
    localStorage.removeItem(DEMO_KEY);
    return demoData();
  };

  /* ---------------- 對外的查詢 ---------------- */

  store.bootstrap = function () {
    if (store.mode() === 'demo') {
      var d = demoData();
      return Promise.resolve({
        branches: d.branches, teachers: d.teachers,
        slots: d.slots, students: d.students, roster: d.roster
      });
    }
    return call('bootstrap').then(function (data) {
      writeJSON(CACHE_KEY + 'bootstrap', data);
      return data;
    }).catch(function (err) {
      var cached = readJSON(CACHE_KEY + 'bootstrap', null);
      if (cached) {
        CKM.toast('連不上後端，先用上次的名冊', 'warn');
        return cached;
      }
      throw err;
    });
  };

  /** 一位老師名下所有學生的知識點紀錄與最近的課堂 */
  store.teacherState = function (teacherId) {
    if (store.mode() === 'demo') {
      var d = demoData();
      var marks = {};
      d.students.forEach(function (s) {
        if (s.teacherId === teacherId) marks[s.id] = d.marks[s.id] || {};
      });
      return Promise.resolve({
        marks: marks,
        lessons: d.lessons.filter(function (l) { return l.teacherId === teacherId; })
      });
    }
    return call('teacherState', { teacherId: teacherId }).then(function (data) {
      writeJSON(CACHE_KEY + 'teacher.' + teacherId, data);
      return data;
    }).catch(function (err) {
      var cached = readJSON(CACHE_KEY + 'teacher.' + teacherId, null);
      if (cached) {
        CKM.toast('連不上後端，先用上次的紀錄', 'warn');
        return cached;
      }
      throw err;
    });
  };

  /* ---------------- 對外的寫入 ---------------- */

  /**
   * 下課前的一次送出。一對四每位學生的科目與知識點都不同，所以一堂課是多筆 entry。
   * @param {{slotId:string, date:string, teacherId:string,
   *          entries:Array<{studentId:string, subjectId:string, pointIds:string[],
   *                         note:string, marks:Array<{pointId:string, status:string}>}>}} lesson
   */
  store.saveLesson = function (lesson) {
    function applyTo(marks) {
      lesson.entries.forEach(function (e) {
        marks[e.studentId] = marks[e.studentId] || {};
        e.marks.forEach(function (m) { marks[e.studentId][m.pointId] = m.status; });
      });
    }
    var count = lesson.entries.reduce(function (n, e) { return n + e.marks.length; }, 0);

    if (store.mode() === 'demo') {
      var d = demoData();
      applyTo(d.marks);
      lesson.entries.forEach(function (e) {
        d.lessons.push({
          slotId: lesson.slotId, date: lesson.date, teacherId: lesson.teacherId,
          studentId: e.studentId, subjectId: e.subjectId,
          pointIds: e.pointIds, note: e.note, savedAt: Date.now()
        });
      });
      writeJSON(DEMO_KEY, d);
      return Promise.resolve({ saved: count });
    }
    // 先更新本機快取，老師按完馬上就能產報告，不用等網路
    var cacheKey = CACHE_KEY + 'teacher.' + lesson.teacherId;
    var cached = readJSON(cacheKey, null);
    if (cached) {
      applyTo(cached.marks);
      writeJSON(cacheKey, cached);
    }
    return call('saveLesson', lesson).catch(function (err) {
      enqueue('saveLesson', lesson);
      throw err;
    });
  };

  /** 把一位學生排進某個時段的固定班底 */
  store.addToSlot = function (slotId, studentId) {
    if (store.mode() === 'demo') {
      var d = demoData();
      var exists = d.roster.some(function (r) {
        return r.slotId === slotId && r.studentId === studentId;
      });
      if (!exists) d.roster.push({ slotId: slotId, studentId: studentId });
      writeJSON(DEMO_KEY, d);
      return Promise.resolve({});
    }
    var payload = { slotId: slotId, studentId: studentId };
    return call('addToSlot', payload).catch(function (err) {
      enqueue('addToSlot', payload);
      throw err;
    });
  };

  /** 單格修改（完整地圖模式用） */
  store.saveMark = function (mark) {
    if (store.mode() === 'demo') {
      var d = demoData();
      d.marks[mark.studentId] = d.marks[mark.studentId] || {};
      d.marks[mark.studentId][mark.pointId] = mark.status;
      writeJSON(DEMO_KEY, d);
      return Promise.resolve({});
    }
    return call('saveMark', mark).catch(function (err) {
      enqueue('saveMark', mark);
      throw err;
    });
  };

  /** 記下某份家長報告已經產出／送出 */
  store.logReport = function (report) {
    if (store.mode() === 'demo') {
      var d = demoData();
      d.reports.push(report);
      writeJSON(DEMO_KEY, d);
      return Promise.resolve({});
    }
    return call('logReport', report).catch(function () {
      enqueue('logReport', report);
      // 報告記錄送不出去不該擋住老師，吞掉錯誤
    });
  };

  store.ping = function () { return call('ping'); };

  CKM.store = store;
})(window.CKM);
