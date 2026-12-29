/**
 * 夫子一對一知識點分析系統 — Google 試算表後端
 *
 * 部署方式見同資料夾的 README.md。
 * 這支腳本要繫在一份試算表上（擴充功能 → Apps Script），第一次請先手動執行 setup()。
 */

var SHARED_TOKEN = '請改成你自己的通關密語';

var SHEETS = {
  branches: { name: '分校', head: ['分校ID', '分校名稱', '啟用'] },
  teachers: { name: '老師', head: ['老師ID', '姓名', '分校ID', '啟用'] },
  students: { name: '學生', head: ['學生ID', '姓名', '年級', '就讀學校', '老師ID', '分校ID', '家長稱呼', '科目ID清單', '啟用'] },
  slots:    { name: '時段', head: ['時段ID', '時段名稱', '老師ID', '分校ID', '星期', '啟用'] },
  roster:   { name: '時段班底', head: ['時段ID', '學生ID'] },
  custom:   { name: '自訂知識點', head: ['知識點ID', '科目ID', '冊次ID', '單元ID', '名稱', '家長說明', '老師ID', '啟用'] },
  marks:    { name: '知識點紀錄', head: ['時間', '上課日期', '學生ID', '科目ID', '知識點ID', '狀態', '老師ID'] },
  lessons:  { name: '課堂紀錄', head: ['時間', '上課日期', '時段ID', '學生ID', '科目ID', '老師ID', '知識點ID清單', '備註'] },
  reports:  { name: '家長報告', head: ['時間', '上課日期', '時段ID', '學生ID', '老師ID', '管道', '內容'] }
};

/* ---------------- 入口 ---------------- */

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    if (req.token !== SHARED_TOKEN) return json({ ok: false, error: '通關密語不正確' });
    var handler = ACTIONS[req.action];
    if (!handler) return json({ ok: false, error: '不認得的動作：' + req.action });
    return json({ ok: true, data: handler(req.payload || {}) });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return json({ ok: true, data: { hint: '這是夫子一對一知識點分析系統的後端，請用系統前端操作。' } });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- 動作 ---------------- */

var ACTIONS = {
  ping: function () {
    return {
      sheet: SpreadsheetApp.getActiveSpreadsheet().getName(),
      students: rows(SHEETS.students).length
    };
  },

  bootstrap: function () {
    return {
      branches: rows(SHEETS.branches).filter(active(2)).map(function (r) {
        return { id: str(r[0]), name: str(r[1]) };
      }),
      teachers: rows(SHEETS.teachers).filter(active(3)).map(function (r) {
        return { id: str(r[0]), name: str(r[1]), branchId: str(r[2]) };
      }),
      students: rows(SHEETS.students).filter(active(8)).map(function (r) {
        return {
          id: str(r[0]), name: str(r[1]), grade: str(r[2]), school: str(r[3]),
          teacherId: str(r[4]), branchId: str(r[5]), guardian: str(r[6]),
          subjectIds: splitList(r[7])
        };
      }),
      slots: rows(SHEETS.slots).filter(active(5)).map(function (r) {
        return {
          id: str(r[0]), name: str(r[1]), teacherId: str(r[2]),
          branchId: str(r[3]), weekday: weekdayOf(r[4])
        };
      }),
      roster: rows(SHEETS.roster).map(function (r) {
        return { slotId: str(r[0]), studentId: str(r[1]) };
      })
    };
  },

  teacherState: function (p) {
    var ids = {};
    rows(SHEETS.students).forEach(function (r) {
      if (str(r[4]) === p.teacherId) ids[str(r[0])] = true;
    });

    // 紀錄表是逐筆附加的，同一格以最後一筆為準
    var marks = {};
    rows(SHEETS.marks).forEach(function (r) {
      var sid = str(r[2]);
      if (!ids[sid]) return;
      marks[sid] = marks[sid] || {};
      marks[sid][str(r[4])] = str(r[5]);
    });
    Object.keys(ids).forEach(function (sid) { marks[sid] = marks[sid] || {}; });

    var lessons = rows(SHEETS.lessons)
      .filter(function (r) { return str(r[5]) === p.teacherId; })
      .slice(-60)
      .map(function (r) {
        return {
          date: dateStr(r[1]), slotId: str(r[2]), studentId: str(r[3]),
          subjectId: str(r[4]), teacherId: str(r[5]),
          pointIds: splitList(r[6]),
          note: str(r[7])
        };
      });

    var custom = rows(SHEETS.custom)
      .filter(active(7))
      .filter(function (r) { return str(r[6]) === p.teacherId; })
      .map(function (r) {
        return {
          id: str(r[0]), subjectId: str(r[1]), stageId: str(r[2]), unitId: str(r[3]),
          name: str(r[4]), hint: str(r[5]), teacherId: str(r[6])
        };
      });

    return { marks: marks, lessons: lessons, custom: custom };
  },

  /** 老師自己加的知識點。ID 前端配好，同一個 ID 重送不會長出兩筆 */
  addCustomPoint: function (p) {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      return {
        added: appendNew(SHEETS.custom, [[
          p.id, p.subjectId, p.stageId, p.unitId, p.name, p.hint || '', p.teacherId, ''
        ]])
      };
    } finally {
      lock.releaseLock();
    }
  },

  saveLesson: function (p) {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var now = new Date();
      var entries = p.entries || [];
      var lessonRows = [];
      var markRows = [];

      entries.forEach(function (e) {
        lessonRows.push([now, p.date, p.slotId, e.studentId, e.subjectId, p.teacherId,
                         (e.pointIds || []).join(','), e.note || '']);
        (e.marks || []).forEach(function (m) {
          markRows.push([now, p.date, e.studentId, e.subjectId, m.pointId, m.status, p.teacherId]);
        });
      });

      appendBlock(SHEETS.lessons, lessonRows);
      appendBlock(SHEETS.marks, markRows);
      return { saved: markRows.length };
    } finally {
      lock.releaseLock();
    }
  },

  addToSlot: function (p) {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var dup = rows(SHEETS.roster).some(function (r) {
        return str(r[0]) === p.slotId && str(r[1]) === p.studentId;
      });
      if (!dup) sheetOf(SHEETS.roster).appendRow([p.slotId, p.studentId]);
      return { added: dup ? 0 : 1 };
    } finally {
      lock.releaseLock();
    }
  },

  saveMark: function (p) {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      sheetOf(SHEETS.marks).appendRow([
        new Date(), p.date, p.studentId, p.subjectId, p.pointId, p.status, p.teacherId
      ]);
      return { saved: 1 };
    } finally {
      lock.releaseLock();
    }
  },

  logReport: function (p) {
    sheetOf(SHEETS.reports).appendRow([
      new Date(), p.date, p.slotId, p.studentId, p.teacherId, p.channel || '', p.text || ''
    ]);
    return { saved: 1 };
  },

  /** 管理頁專用：連停用的也一起回傳，才有辦法在平板上恢復 */
  adminState: function () {
    return {
      branches: rows(SHEETS.branches).map(function (r) {
        return { id: str(r[0]), name: str(r[1]), active: isActive(r[2]) };
      }),
      teachers: rows(SHEETS.teachers).map(function (r) {
        return { id: str(r[0]), name: str(r[1]), branchId: str(r[2]), active: isActive(r[3]) };
      }),
      students: rows(SHEETS.students).map(function (r) {
        return {
          id: str(r[0]), name: str(r[1]), grade: str(r[2]), school: str(r[3]),
          teacherId: str(r[4]), branchId: str(r[5]), guardian: str(r[6]),
          subjectIds: splitList(r[7]), active: isActive(r[8])
        };
      }),
      slots: rows(SHEETS.slots).map(function (r) {
        return {
          id: str(r[0]), name: str(r[1]), teacherId: str(r[2]),
          branchId: str(r[3]), weekday: weekdayOf(r[4]), active: isActive(r[5])
        };
      }),
      roster: rows(SHEETS.roster).map(function (r) {
        return { slotId: str(r[0]), studentId: str(r[1]) };
      })
    };
  },

  /**
   * 管理頁的寫入。前端（importer.js）已經比對過現有名冊、配好 ID，
   * 這裡只負責落地，所以「單筆新增」跟「貼 CSV 匯入」走的是同一條路。
   * ID 已存在的列會跳過，重按一次不會長出兩筆。
   */
  importPlan: function (p) {
    var lock = LockService.getScriptLock();
    lock.waitLock(60000);
    try {
      var made = {
        teachers: appendNew(SHEETS.teachers, (p.teachers || []).map(function (t) {
          return [t.id, t.name, t.branchId || '', ''];
        })),
        slots: appendNew(SHEETS.slots, (p.slots || []).map(function (s) {
          return [s.id, s.name, s.teacherId || '', s.branchId || '',
                  (s.weekday === undefined || s.weekday < 0) ? '' : s.weekday, ''];
        })),
        students: appendNew(SHEETS.students, (p.students || []).map(function (s) {
          return [s.id, s.name, s.grade || '', s.school || '', s.teacherId || '',
                  s.branchId || '', s.guardian || '', (s.subjectIds || []).join(','), ''];
        })),
        roster: 0
      };

      var seen = {};
      rows(SHEETS.roster).forEach(function (r) { seen[str(r[0]) + '|' + str(r[1])] = true; });
      var links = [];
      (p.roster || []).forEach(function (r) {
        var key = r.slotId + '|' + r.studentId;
        if (!r.slotId || !r.studentId || seen[key]) return;
        seen[key] = true;
        links.push([r.slotId, r.studentId]);
      });
      appendBlock(SHEETS.roster, links);
      made.roster = links.length;

      return made;
    } finally {
      lock.releaseLock();
    }
  },

  /** 停用／恢復。不刪列，否則舊的知識點紀錄就對不上人了 */
  setActive: function (p) {
    var def = SHEETS[p.kind];
    var col = ACTIVE_COL[p.kind];
    if (!def || col === undefined) throw new Error('這張表沒有啟用欄：' + p.kind);

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var sheet = sheetOf(def);
      var last = sheet.getLastRow();
      if (last < 2) return { changed: 0 };
      var ids = sheet.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]).trim() === p.id) {
          sheet.getRange(i + 2, col + 1).setValue(p.active ? '' : 'N');
          return { changed: 1 };
        }
      }
      return { changed: 0 };
    } finally {
      lock.releaseLock();
    }
  }
};

/* ---------------- 工具 ---------------- */

function sheetOf(def) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(def.name);
  if (!sheet) {
    sheet = ss.insertSheet(def.name);
    sheet.appendRow(def.head);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** 回傳不含標題列的資料；空表回空陣列 */
function rows(def) {
  var sheet = sheetOf(def);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, def.head.length).getValues()
    .filter(function (r) { return String(r[0]).trim() !== ''; });
}

/** 「啟用」欄留白視為啟用，填 N／否／FALSE 才停用 */
function isActive(v) {
  var s = String(v === undefined || v === null ? '' : v).trim().toUpperCase();
  return s !== 'N' && s !== 'NO' && s !== 'FALSE' && s !== '否' && s !== '停用';
}

function active(col) {
  return function (r) { return isActive(r[col]); };
}

/** 各表「啟用」欄的位置（0 起算），沒有這一欄的表就不能停用 */
var ACTIVE_COL = { branches: 2, teachers: 3, students: 8, slots: 5, custom: 7 };

function appendBlock(def, block) {
  if (!block.length) return;
  var sheet = sheetOf(def);
  sheet.getRange(sheet.getLastRow() + 1, 1, block.length, def.head.length).setValues(block);
}

/** 第一欄的 ID 已經在表裡就跳過，回傳實際新增的列數 */
function appendNew(def, block) {
  var seen = {};
  rows(def).forEach(function (r) { seen[str(r[0])] = true; });
  var fresh = block.filter(function (row) {
    var id = String(row[0]).trim();
    if (!id || seen[id]) return false;
    seen[id] = true;
    return true;
  });
  appendBlock(def, fresh);
  return fresh.length;
}

/** 逗號／頓號／空白分隔都接受，例如「jh-math, jh-english」 */
function splitList(v) {
  var s = str(v);
  if (!s) return [];
  return s.split(/[,、\s]+/).filter(function (x) { return x !== ''; });
}

/** 「星期」欄可以填 2、週二、二、Tue，都轉成 0=日 的數字；填不出來回 -1 */
function weekdayOf(v) {
  var s = str(v);
  if (s === '') return -1;
  if (/^[0-6]$/.test(s)) return Number(s);
  var hit = '日一二三四五六'.indexOf(s.replace(/[週星期]/g, ''));
  if (hit >= 0) return hit;
  hit = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].indexOf(s.slice(0, 3).toUpperCase());
  return hit;
}

function str(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return dateStr(v);
  return String(v).trim();
}

function dateStr(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(v || '').trim();
}

/* ---------------- 第一次安裝 ---------------- */

/** 手動執行一次，建立所有工作表與標題列 */
function setup() {
  Object.keys(SHEETS).forEach(function (k) { sheetOf(SHEETS[k]); });
  SpreadsheetApp.getActiveSpreadsheet().toast('工作表已建立完成', '夫子一對一', 5);
}

/**
 * 紀錄表是逐筆附加的，長期下來會愈來愈大。
 * 這支會把每個（學生 × 知識點）只留最後一筆，其餘刪除。建議學期末跑一次。
 */
function compactMarks() {
  var lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    var data = rows(SHEETS.marks);
    var keep = {};
    data.forEach(function (r, i) { keep[str(r[2]) + '|' + str(r[4])] = i; });
    var kept = Object.keys(keep).map(function (k) { return data[keep[k]]; });

    var sheet = sheetOf(SHEETS.marks);
    sheet.clear();
    sheet.appendRow(SHEETS.marks.head);
    sheet.setFrozenRows(1);
    if (kept.length) {
      sheet.getRange(2, 1, kept.length, SHEETS.marks.head.length).setValues(kept);
    }
    SpreadsheetApp.getActiveSpreadsheet()
      .toast(data.length + ' 列精簡為 ' + kept.length + ' 列', '夫子一對一', 5);
  } finally {
    lock.releaseLock();
  }
}
