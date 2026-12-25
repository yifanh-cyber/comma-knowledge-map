/* 名冊批次匯入：把貼進來的表格文字變成一份「要新增哪些列」的計畫
 *
 * 計畫裡的 ID 在這裡就配好，所以單筆新增與 CSV 匯入送給後端的是同一種東西，
 * 也因此可以在真的寫入之前先把結果整個攤給老師看。
 */
window.CKM = window.CKM || {};

(function (CKM) {
  'use strict';

  /* ---------------- 貼上的文字 → 二維陣列 ---------------- */

  /** 從試算表貼過來是 Tab 分隔，從 .csv 貼過來是逗號，兩種都接 */
  function parseTable(text) {
    var sep = (text.match(/\t/g) || []).length > (text.match(/,/g) || []).length ? '\t' : ',';
    var table = [];
    var row = [];
    var field = '';
    var quoted = false;

    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (quoted) {
        if (c !== '"') { field += c; }
        else if (text.charAt(i + 1) === '"') { field += '"'; i += 1; }
        else { quoted = false; }
        continue;
      }
      if (c === '"') { quoted = true; continue; }
      if (c === sep) { row.push(field); field = ''; continue; }
      if (c === '\r') continue;
      if (c === '\n') { row.push(field); table.push(row); row = []; field = ''; continue; }
      field += c;
    }
    row.push(field);
    table.push(row);

    return table
      .map(function (r) { return r.map(function (x) { return x.trim(); }); })
      .filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  }

  /* ---------------- 欄位對應 ---------------- */

  // 第一個名稱就是標準寫法，其餘是常見的別名
  var COLUMNS = [
    { key: 'teacher',  names: ['老師', '老師姓名', '教師', '導師', 'teacher'] },
    { key: 'branch',   names: ['分校', '校區', '校別', 'branch'] },
    { key: 'slot',     names: ['時段', '時段名稱', '班別', '上課時間', 'slot'] },
    { key: 'weekday',  names: ['星期', '週', '上課日', 'weekday'] },
    { key: 'student',  names: ['學生', '學生姓名', '姓名', 'student'] },
    { key: 'grade',    names: ['年級', 'grade'] },
    { key: 'school',   names: ['學校', '就讀學校', 'school'] },
    { key: 'guardian', names: ['家長稱呼', '家長', 'guardian'] },
    { key: 'subjects', names: ['科目', '科目ID清單', '科目清單', 'subjects'] }
  ];

  CKM.IMPORT_COLUMNS = COLUMNS.map(function (c) { return c.names[0]; });

  function keyOf(header) {
    var h = header.replace(/\s/g, '').toLowerCase();
    var hit = null;
    COLUMNS.some(function (c) {
      if (c.names.some(function (n) { return n.toLowerCase() === h; })) { hit = c.key; return true; }
      return false;
    });
    return hit;
  }

  /** 認得出兩個以上的欄名才當成標題列，否則就照預設欄序讀 */
  function mapColumns(first) {
    var keys = first.map(keyOf);
    var known = keys.filter(Boolean).length;
    if (known >= 2) return { keys: keys, hasHeader: true };
    return {
      keys: COLUMNS.map(function (c) { return c.key; }).slice(0, first.length),
      hasHeader: false
    };
  }

  /* ---------------- 工具 ---------------- */

  function splitList(v) {
    return String(v || '').split(/[,、\s]+/).filter(function (x) { return x !== ''; });
  }

  function weekdayOf(v) {
    var s = String(v || '').trim();
    if (s === '') return -1;
    if (/^[0-6]$/.test(s)) return Number(s);
    var hit = '日一二三四五六'.indexOf(s.replace(/[週星期]/g, ''));
    if (hit >= 0) return hit;
    return ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].indexOf(s.slice(0, 3).toUpperCase());
  }

  /** 時段名稱裡有「週三」就不用另外填星期欄 */
  function weekdayFromName(name) {
    var m = /[週星期]\s*([日一二三四五六])/.exec(String(name || ''));
    return m ? '日一二三四五六'.indexOf(m[1]) : -1;
  }

  function find(list, fn) {
    for (var i = 0; i < list.length; i++) if (fn(list[i])) return list[i];
    return null;
  }

  /** 新 ID 一律是「前綴＋流水號」，接在現有最大號後面 */
  function seqOf(list, prefix) {
    var re = new RegExp('^' + prefix + '(\\d+)$');
    var max = 0;
    list.forEach(function (x) {
      var m = re.exec(x.id || '');
      if (m) max = Math.max(max, Number(m[1]));
    });
    return max;
  }

  /** 科目可以填 ID（jh-math）也可以填名稱（國中數學） */
  function resolveSubjects(raw) {
    var out = [];
    var bad = [];
    splitList(raw).forEach(function (token) {
      var hit = find(CKM.SUBJECTS, function (s) { return s.id === token || s.name === token; });
      if (hit) { if (out.indexOf(hit.id) < 0) out.push(hit.id); }
      else bad.push(token);
    });
    return { ids: out, bad: bad };
  }

  /* ---------------- 產生計畫 ---------------- */

  CKM.emptyPlan = function () {
    return { teachers: [], slots: [], students: [], roster: [] };
  };

  CKM.planSize = function (plan) {
    return plan.teachers.length + plan.slots.length + plan.students.length + plan.roster.length;
  };

  /**
   * 開一本帳，一邊比對現有名冊一邊累積要新增的列。
   * 單筆新增（addTeacher 等）與整批匯入共用，所以兩邊配出來的 ID 不會撞。
   * @param {{branches:Array, teachers:Array, slots:Array, students:Array, roster:Array}} data
   */
  CKM.ledger = function (data) {
    var branches = (data.branches || []).slice();
    var teachers = (data.teachers || []).slice();
    var slots = (data.slots || []).slice();
    var students = (data.students || []).slice();
    var linked = {};
    (data.roster || []).forEach(function (r) { linked[r.slotId + '|' + r.studentId] = true; });

    var seq = {
      teachers: seqOf(teachers, 't-'),
      slots: seqOf(slots, 'sl-'),
      students: seqOf(students, 's-')
    };
    var plan = CKM.emptyPlan();

    return {
      plan: plan,

      branch: function (nameOrId) {
        if (!nameOrId) return null;
        return find(branches, function (b) { return b.id === nameOrId || b.name === nameOrId; });
      },

      /** 同名同分校視為同一人 */
      teacher: function (name, branchId) {
        var hit = find(teachers, function (t) {
          return t.name === name && (!branchId || t.branchId === branchId);
        });
        if (hit) return { item: hit, created: false };
        seq.teachers += 1;
        var made = { id: 't-' + seq.teachers, name: name, branchId: branchId || '' };
        teachers.push(made);
        plan.teachers.push(made);
        return { item: made, created: true };
      },

      /** 時段名稱在同一位老師底下不重複 */
      slot: function (name, teacher, weekday) {
        var hit = find(slots, function (s) { return s.name === name && s.teacherId === teacher.id; });
        if (hit) return { item: hit, created: false };
        seq.slots += 1;
        var wd = weekday === undefined || weekday < 0 ? weekdayFromName(name) : weekday;
        var made = {
          id: 'sl-' + seq.slots, name: name, teacherId: teacher.id,
          branchId: teacher.branchId || '', weekday: wd
        };
        slots.push(made);
        plan.slots.push(made);
        return { item: made, created: true };
      },

      /** 同一位老師底下同名視為同一個孩子 */
      student: function (fields, teacher) {
        var hit = find(students, function (s) {
          return s.name === fields.name && s.teacherId === teacher.id;
        });
        if (hit) return { item: hit, created: false };
        seq.students += 1;
        var made = {
          id: 's-' + seq.students,
          name: fields.name,
          grade: fields.grade || '',
          school: fields.school || '',
          teacherId: teacher.id,
          branchId: teacher.branchId || '',
          guardian: fields.guardian || (fields.name + '的家長'),
          subjectIds: fields.subjectIds || []
        };
        students.push(made);
        plan.students.push(made);
        return { item: made, created: true };
      },

      link: function (slotId, studentId) {
        var key = slotId + '|' + studentId;
        if (linked[key]) return false;
        linked[key] = true;
        plan.roster.push({ slotId: slotId, studentId: studentId });
        return true;
      }
    };
  };

  /**
   * @param {string} text 貼進來的表格
   * @param {object} data 目前的名冊（adminState）
   * @returns {{plan:object, rows:Array, errors:Array<string>, hasHeader:boolean, reused:object}}
   */
  CKM.planImport = function (text, data) {
    var table = parseTable(text || '');
    var errors = [];
    if (!table.length) return { plan: CKM.emptyPlan(), rows: [], errors: ['沒有讀到任何資料'], hasHeader: false, reused: {} };

    var mapped = mapColumns(table[0]);
    var body = mapped.hasHeader ? table.slice(1) : table;
    if (!body.length) errors.push('只有標題列，沒有資料');

    var ledger = CKM.ledger(data);
    var preview = [];
    var reused = { teachers: 0, slots: 0, students: 0 };

    body.forEach(function (cells, i) {
      var at = '第 ' + (i + (mapped.hasHeader ? 2 : 1)) + ' 列';
      var row = {};
      mapped.keys.forEach(function (key, c) { if (key) row[key] = cells[c] || ''; });

      // 先把整列檢查完才動名冊，有問題的列不會留下半個老師
      if (!row.teacher) { errors.push(at + '：沒有填老師'); return; }

      var branchId = '';
      if (row.branch) {
        var b = ledger.branch(row.branch);
        if (!b) { errors.push(at + '：找不到分校「' + row.branch + '」'); return; }
        branchId = b.id;
      }

      var subjects = resolveSubjects(row.subjects);
      if (row.student && subjects.bad.length) {
        errors.push(at + '：不認得的科目「' + subjects.bad.join('、') + '」');
        return;
      }

      var t = ledger.teacher(row.teacher, branchId);
      if (!t.created) reused.teachers += 1;

      var slot = null;
      if (row.slot) {
        slot = ledger.slot(row.slot, t.item, weekdayOf(row.weekday));
        if (!slot.created) reused.slots += 1;
      }

      if (!row.student) {
        preview.push({ at: at, teacher: t.item, slot: slot && slot.item, student: null, linked: false });
        return;
      }

      if (!subjects.ids.length) errors.push(at + '：' + row.student + ' 沒有填科目，之後要在管理頁補');

      var st = ledger.student({
        name: row.student, grade: row.grade, school: row.school,
        guardian: row.guardian, subjectIds: subjects.ids
      }, t.item);
      if (!st.created) reused.students += 1;

      var linkedNow = slot ? ledger.link(slot.item.id, st.item.id) : false;
      preview.push({
        at: at, teacher: t.item, slot: slot && slot.item,
        student: st.item, isNew: st.created, linked: linkedNow
      });
    });

    return {
      plan: ledger.plan,
      rows: preview,
      errors: errors,
      hasHeader: mapped.hasHeader,
      reused: reused
    };
  };

  CKM.importSample = [
    CKM.IMPORT_COLUMNS.join(','),
    '陳老師,大園參天校,週二 19:00–21:00,二,王小明,國二,大園國中,王媽媽,國中數學',
    '陳老師,大園參天校,週二 19:00–21:00,二,李小華,國三,青埔國中,李爸爸,國中數學、國中理化',
    '陳老師,大園參天校,週四 19:00–21:00,四,林大佑,高一,武陵高中,林媽媽,sh-math1'
  ].join('\n');
})(window.CKM);
