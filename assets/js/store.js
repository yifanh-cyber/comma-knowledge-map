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
      data.custom = data.custom || [];
      writeJSON(DEMO_KEY, data);
    }
    data.custom = data.custom || [];
    return data;
  }

  store.resetDemo = function () {
    localStorage.removeItem(DEMO_KEY);
    return demoData();
  };

  /* ---------------- 對外的查詢 ---------------- */

  /** 停用的項目不進一般流程，但管理頁看得到（才有辦法恢復） */
  function enabled(list) {
    return (list || []).filter(function (x) { return x.active !== false; });
  }

  store.bootstrap = function () {
    if (store.mode() === 'demo') {
      var d = demoData();
      return Promise.resolve({
        branches: enabled(d.branches), teachers: enabled(d.teachers),
        slots: enabled(d.slots), students: enabled(d.students), roster: d.roster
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

  /**
   * 一位老師名下所有學生的知識點紀錄、最近的課堂，以及他自己加的知識點。
   * 自訂知識點在這裡就併進知識點表——課堂頁、地圖頁、報告頁都是讀同一棵樹，
   * 擺在這裡才不會漏掉某一頁。
   */
  store.teacherState = function (teacherId) {
    function done(state) {
      CKM.curriculum.applyCustom(state.custom || []);
      return state;
    }

    if (store.mode() === 'demo') {
      var d = demoData();
      var marks = {};
      d.students.forEach(function (s) {
        if (s.teacherId === teacherId) marks[s.id] = d.marks[s.id] || {};
      });
      return Promise.resolve(done({
        marks: marks,
        lessons: d.lessons.filter(function (l) { return l.teacherId === teacherId; }),
        custom: d.custom.filter(function (c) { return c.teacherId === teacherId; })
      }));
    }
    return call('teacherState', { teacherId: teacherId }).then(function (data) {
      writeJSON(CACHE_KEY + 'teacher.' + teacherId, data);
      return done(data);
    }).catch(function (err) {
      var cached = readJSON(CACHE_KEY + 'teacher.' + teacherId, null);
      if (cached) {
        CKM.toast('連不上後端，先用上次的紀錄', 'warn');
        return done(cached);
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

  /**
   * 老師自己加的一個知識點。ID 由前端配好（見 page-lesson.js），後端只負責落地，
   * 和名冊管理走的是同一套做法。
   * @param {{id, subjectId, stageId, unitId, name, hint, teacherId}} point
   */
  store.addCustomPoint = function (point) {
    if (store.mode() === 'demo') {
      var d = demoData();
      if (!d.custom.some(function (c) { return c.id === point.id; })) d.custom.push(point);
      writeJSON(DEMO_KEY, d);
      return Promise.resolve({});
    }
    // 先補進本機快取，連不上網路時重開頁面也還看得到這個知識點
    var cacheKey = CACHE_KEY + 'teacher.' + point.teacherId;
    var cached = readJSON(cacheKey, null);
    if (cached) {
      cached.custom = cached.custom || [];
      if (!cached.custom.some(function (c) { return c.id === point.id; })) cached.custom.push(point);
      writeJSON(cacheKey, cached);
    }
    return call('addCustomPoint', point).catch(function (err) {
      enqueue('addCustomPoint', point);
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

  /* ---------------- 管理名冊 ---------------- */

  /** 管理頁用的完整名冊，連停用的都帶回來 */
  store.adminState = function () {
    if (store.mode() === 'demo') {
      var d = demoData();
      return Promise.resolve({
        branches: d.branches, teachers: d.teachers,
        slots: d.slots, students: d.students, roster: d.roster
      });
    }
    return call('adminState');
  };

  /**
   * 寫入一批新的老師／時段／學生／班底對應。ID 由前端配好（見 importer.js），
   * 單筆新增與貼 CSV 匯入走的是同一條路。
   * 管理頁要當場知道有沒有寫進去，所以這裡不排進離線佇列，錯誤直接往外丟。
   */
  store.applyPlan = function (plan) {
    if (store.mode() === 'demo') {
      var d = demoData();
      (plan.teachers || []).forEach(function (t) { d.teachers.push(t); });
      (plan.slots || []).forEach(function (s) { d.slots.push(s); });
      (plan.students || []).forEach(function (s) {
        d.students.push(s);
        d.marks[s.id] = d.marks[s.id] || {};
      });
      (plan.roster || []).forEach(function (r) {
        var dup = d.roster.some(function (x) {
          return x.slotId === r.slotId && x.studentId === r.studentId;
        });
        if (!dup) d.roster.push(r);
      });
      writeJSON(DEMO_KEY, d);
      return Promise.resolve({
        teachers: (plan.teachers || []).length,
        slots: (plan.slots || []).length,
        students: (plan.students || []).length,
        roster: (plan.roster || []).length
      });
    }
    return call('importPlan', plan).then(function (res) {
      localStorage.removeItem(CACHE_KEY + 'bootstrap');
      return res;
    });
  };

  /** 停用／恢復。不刪資料，否則舊的知識點紀錄就對不上人了 */
  store.setActive = function (kind, id, on) {
    if (store.mode() === 'demo') {
      var d = demoData();
      (d[kind] || []).forEach(function (x) { if (x.id === id) x.active = on; });
      writeJSON(DEMO_KEY, d);
      return Promise.resolve({ changed: 1 });
    }
    return call('setActive', { kind: kind, id: id, active: on }).then(function (res) {
      localStorage.removeItem(CACHE_KEY + 'bootstrap');
      return res;
    });
  };

  store.ping = function () { return call('ping'); };

  CKM.store = store;
})(window.CKM);
