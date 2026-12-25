/* 名冊管理：新增老師／時段／學生，以及貼表格批次匯入 */
(function (CKM) {
  'use strict';

  var $ = CKM.$;
  var el = CKM.el;
  var data = null;
  var teacherId = CKM.pref.get('teacherId', null);
  var pending = null;   // 預覽過、等著寫入的匯入計畫

  var GRADES = ['國一', '國二', '國三', '高一', '高二', '高三'];
  var WEEK = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

  /* ---------------- 查詢 ---------------- */

  function branchName(id) {
    var hit = null;
    data.branches.forEach(function (b) { if (b.id === id) hit = b.name; });
    return hit || '';
  }

  function subjectName(id) {
    var hit = null;
    CKM.SUBJECTS.forEach(function (s) { if (s.id === id) hit = s.name; });
    return hit || id;
  }

  function currentTeacher() {
    var hit = null;
    data.teachers.forEach(function (t) { if (t.id === teacherId) hit = t; });
    return hit;
  }

  function slotsOf(id) {
    return data.slots.filter(function (s) { return s.teacherId === id; });
  }

  function studentsOf(id) {
    return data.students.filter(function (s) { return s.teacherId === id; });
  }

  function membersOf(slotId) {
    var name = {};
    data.students.forEach(function (s) { name[s.id] = s.name; });
    return data.roster
      .filter(function (r) { return r.slotId === slotId; })
      .map(function (r) { return name[r.studentId]; })
      .filter(Boolean);
  }

  function slotsOfStudent(studentId) {
    var name = {};
    data.slots.forEach(function (s) { name[s.id] = s.name; });
    return data.roster
      .filter(function (r) { return r.studentId === studentId; })
      .map(function (r) { return name[r.slotId]; })
      .filter(Boolean);
  }

  /* ---------------- 共用的條列 ---------------- */

  /**
   * @param {{name:string, meta:string, on:boolean, off:boolean,
   *          onpick:Function, kind:string, id:string}} o
   */
  function listRow(o) {
    var cls = 'lrow' + (o.on ? ' is-on' : '') + (o.off ? ' is-off' : '');
    return el('div', { class: cls }, [
      el('button', { class: 'lrow__pick', onclick: o.onpick || null }, [
        el('div', { class: 'lrow__name', text: o.name }),
        el('div', { class: 'lrow__meta', text: o.meta })
      ]),
      el('button', {
        class: 'btn btn--sm btn--ghost',
        text: o.off ? '恢復' : '停用',
        onclick: function () { toggleActive(o.kind, o.id, o.name, o.off); }
      })
    ]);
  }

  function toggleActive(kind, id, name, isOff) {
    if (!isOff && !window.confirm('要停用「' + name + '」嗎？\n舊的紀錄都會保留，只是不再出現在上課流程裡。')) return;
    CKM.store.setActive(kind, id, isOff)
      .then(function () {
        CKM.toast(isOff ? name + ' 已恢復' : name + ' 已停用');
        return load();
      })
      .catch(function (e) { CKM.toast(e.message, 'bad'); });
  }

  /* ---------------- 三張清單 ---------------- */

  function renderTeachers() {
    var box = $('#teacher-list');
    CKM.clear(box);
    box.className = 'roster';

    if (!data.teachers.length) {
      box.appendChild(el('div', { class: 'empty', text: '還沒有任何老師，按右上角新增一位' }));
      return;
    }

    data.teachers.forEach(function (t) {
      box.appendChild(listRow({
        kind: 'teachers', id: t.id, name: t.name,
        meta: [branchName(t.branchId), slotsOf(t.id).length + ' 個時段',
               studentsOf(t.id).length + ' 位學生'].filter(Boolean).join('・'),
        on: t.id === teacherId,
        off: t.active === false,
        onpick: function () {
          teacherId = t.id;
          CKM.pref.set('teacherId', t.id);
          renderAll();
        }
      }));
    });
  }

  function renderSlots() {
    var box = $('#slot-list');
    CKM.clear(box);
    var t = currentTeacher();
    $('#btn-add-slot').disabled = !t;

    if (!t) {
      box.appendChild(el('div', { class: 'empty', text: '先選一位老師' }));
      return;
    }
    var list = slotsOf(t.id);
    if (!list.length) {
      box.appendChild(el('div', { class: 'empty', text: t.name + ' 還沒有設定時段' }));
      return;
    }

    list.forEach(function (s) {
      var members = membersOf(s.id);
      box.appendChild(listRow({
        kind: 'slots', id: s.id, name: s.name,
        meta: [s.weekday >= 0 ? WEEK[s.weekday] : '未指定星期',
               members.length ? members.join('、') : '還沒排人'].join('・'),
        off: s.active === false
      }));
    });
  }

  function renderStudents() {
    var box = $('#student-list');
    CKM.clear(box);
    var t = currentTeacher();
    $('#btn-add-student').disabled = !t;

    if (!t) {
      box.appendChild(el('div', { class: 'empty', text: '先選一位老師' }));
      return;
    }
    var list = studentsOf(t.id);
    if (!list.length) {
      box.appendChild(el('div', { class: 'empty', text: t.name + ' 還沒有學生' }));
      return;
    }

    list.forEach(function (s) {
      var slots = slotsOfStudent(s.id);
      box.appendChild(listRow({
        kind: 'students', id: s.id, name: s.name,
        meta: [s.grade, s.school,
               (s.subjectIds || []).map(subjectName).join('、') || '還沒設定科目',
               slots.length ? slots.join('、') : '未排時段'].filter(Boolean).join('・'),
        off: s.active === false
      }));
    });
  }

  function renderAll() {
    var t = currentTeacher();
    $('#subtitle').textContent = t
      ? t.name + '　' + branchName(t.branchId)
      : data.teachers.length + ' 位老師・' + data.students.length + ' 位學生';
    renderTeachers();
    renderSlots();
    renderStudents();
  }

  /* ---------------- 新增（單筆） ---------------- */

  function commit(plan) {
    return CKM.store.applyPlan(plan)
      .then(function () { return load(); })
      .catch(function (e) { CKM.toast(e.message, 'bad'); throw e; });
  }

  function openTeacher() {
    var sel = $('#t-branch');
    CKM.clear(sel);
    sel.appendChild(el('option', { value: '', text: '（不指定）' }));
    data.branches.forEach(function (b) {
      sel.appendChild(el('option', { value: b.id, text: b.name }));
    });
    $('#t-name').value = '';
    $('#dlg-teacher').showModal();
  }

  function saveTeacher() {
    var name = $('#t-name').value.trim();
    if (!name) { CKM.toast('請填老師姓名', 'bad'); return; }
    var ledger = CKM.ledger(data);
    var made = ledger.teacher(name, $('#t-branch').value);
    if (!made.created) { CKM.toast('已經有一位' + name + '了', 'warn'); return; }

    $('#dlg-teacher').close();
    commit(ledger.plan).then(function () {
      teacherId = made.item.id;
      CKM.pref.set('teacherId', teacherId);
      renderAll();
      CKM.toast('已新增 ' + name);
    });
  }

  function openSlot() {
    var t = currentTeacher();
    if (!t) return;
    $('#slot-for').textContent = '新增給 ' + t.name + ' 的時段。';
    $('#s-name').value = '';
    $('#s-weekday').value = '-1';
    $('#dlg-slot').showModal();
  }

  function saveSlot() {
    var t = currentTeacher();
    var name = $('#s-name').value.trim();
    if (!name) { CKM.toast('請填時段名稱', 'bad'); return; }
    var ledger = CKM.ledger(data);
    var made = ledger.slot(name, t, Number($('#s-weekday').value));
    if (!made.created) { CKM.toast('這位老師已經有「' + name + '」了', 'warn'); return; }

    $('#dlg-slot').close();
    commit(ledger.plan).then(function () { CKM.toast('已新增 ' + name); });
  }

  function openStudent() {
    var t = currentTeacher();
    if (!t) return;
    $('#student-for').textContent = '新增給 ' + t.name + ' 的學生。';
    $('#st-name').value = '';
    $('#st-school').value = '';
    $('#st-guardian').value = '';

    var grade = $('#st-grade');
    CKM.clear(grade);
    GRADES.forEach(function (g) { grade.appendChild(el('option', { value: g, text: g })); });

    var subs = $('#st-subjects');
    CKM.clear(subs);
    CKM.SUBJECTS.forEach(function (s) {
      subs.appendChild(el('button', {
        class: 'chip', 'data-id': s.id, text: s.name,
        onclick: function (ev) { ev.currentTarget.classList.toggle('chip--on'); }
      }));
    });

    var box = $('#st-slots');
    CKM.clear(box);
    var slots = slotsOf(t.id);
    if (!slots.length) {
      box.appendChild(el('div', { class: 'card__note', text: '這位老師還沒有時段，可以之後再排' }));
    }
    slots.forEach(function (s) {
      box.appendChild(el('button', {
        class: 'chip', 'data-id': s.id, text: s.name,
        onclick: function (ev) { ev.currentTarget.classList.toggle('chip--on'); }
      }));
    });

    $('#dlg-student').showModal();
  }

  function pickedIds(sel) {
    return CKM.$$(sel + ' .chip--on').map(function (b) { return b.getAttribute('data-id'); });
  }

  function saveStudent() {
    var t = currentTeacher();
    var name = $('#st-name').value.trim();
    if (!name) { CKM.toast('請填學生姓名', 'bad'); return; }
    var subjectIds = pickedIds('#st-subjects');
    if (!subjectIds.length) { CKM.toast('至少選一科', 'bad'); return; }

    var ledger = CKM.ledger(data);
    var made = ledger.student({
      name: name,
      grade: $('#st-grade').value,
      school: $('#st-school').value.trim(),
      guardian: $('#st-guardian').value.trim(),
      subjectIds: subjectIds
    }, t);
    if (!made.created) { CKM.toast(t.name + ' 底下已經有一位' + name + '了', 'warn'); return; }
    pickedIds('#st-slots').forEach(function (slotId) { ledger.link(slotId, made.item.id); });

    $('#dlg-student').close();
    commit(ledger.plan).then(function () { CKM.toast('已新增 ' + name); });
  }

  /* ---------------- 批次匯入 ---------------- */

  function renderPreview(result) {
    var box = $('#preview');
    CKM.clear(box);
    var p = result.plan;
    var n = CKM.planSize(p);

    var lines = el('div', { class: 'plan' });

    if (n) {
      var made = [];
      if (p.teachers.length) made.push(p.teachers.length + ' 位老師');
      if (p.slots.length) made.push(p.slots.length + ' 個時段');
      if (p.students.length) made.push(p.students.length + ' 位學生');
      lines.appendChild(el('div', { html: '將新增 <b>' + made.join('、') + '</b>' +
        (p.roster.length ? '，並排進時段 <b>' + p.roster.length + '</b> 筆' : '') }));
    } else if (!result.errors.length) {
      lines.appendChild(el('div', { text: '沒有要新增的，這些資料名冊裡都已經有了。' }));
    }

    var reused = [];
    if (result.reused.teachers) reused.push('老師 ' + result.reused.teachers + ' 次');
    if (result.reused.slots) reused.push('時段 ' + result.reused.slots + ' 次');
    if (result.reused.students) reused.push('學生 ' + result.reused.students + ' 次');
    if (reused.length) {
      lines.appendChild(el('div', { text: '沿用現有資料：' + reused.join('、') + '（不會重複新增）' }));
    }
    if (!result.hasHeader) {
      lines.appendChild(el('div', { text: '第一列不像標題，已照預設欄序讀。' }));
    }

    result.errors.forEach(function (msg) {
      lines.appendChild(el('div', { class: 'plan__bad', text: '⚠ ' + msg }));
    });

    box.appendChild(lines);

    if (result.rows.length) {
      var rowBox = el('div', { class: 'plan__rows' });
      result.rows.forEach(function (r) {
        var what = r.student
          ? r.student.name + (r.isNew ? '（新）' : '（已存在）')
          : '只建時段';
        rowBox.appendChild(el('div', { class: 'lrow' }, [
          el('div', { class: 'lrow__pick' }, [
            el('div', { class: 'lrow__name', text: what }),
            el('div', {
              class: 'lrow__meta',
              text: [r.teacher.name, r.slot ? r.slot.name : '未排時段',
                     r.student ? (r.student.subjectIds || []).map(subjectName).join('、') : '']
                     .filter(Boolean).join('・')
            })
          ])
        ]));
      });
      box.appendChild(rowBox);
    }

    pending = n ? p : null;
    $('#btn-import').disabled = !pending;
  }

  function doPreview() {
    var text = $('#f-csv').value;
    if (!text.trim()) { CKM.toast('先把表格貼進來', 'bad'); return; }
    renderPreview(CKM.planImport(text, data));
  }

  function doImport() {
    if (!pending) return;
    $('#btn-import').disabled = true;
    var p = pending;
    CKM.store.applyPlan(p).then(function (made) {
      CKM.toast('已寫入：老師 ' + (made.teachers || 0) + '、時段 ' + (made.slots || 0) +
                '、學生 ' + (made.students || 0) + '、班底 ' + (made.roster || 0));
      pending = null;
      $('#f-csv').value = '';
      CKM.clear($('#preview'));
      return load();
    }).catch(function (e) {
      CKM.toast(e.message, 'bad');
      $('#btn-import').disabled = false;
    });
  }

  /* ---------------- 啟動 ---------------- */

  function load() {
    return CKM.store.adminState().then(function (d) {
      data = d;
      renderAll();
      return d;
    });
  }

  function wire() {
    $('#btn-back').addEventListener('click', function () { CKM.go('index.html'); });

    $('#btn-add-teacher').addEventListener('click', openTeacher);
    $('#btn-add-slot').addEventListener('click', openSlot);
    $('#btn-add-student').addEventListener('click', openStudent);

    CKM.$$('dialog [data-close]').forEach(function (b) {
      b.addEventListener('click', function () { b.closest('dialog').close(); });
    });
    var savers = { teacher: saveTeacher, slot: saveSlot, student: saveStudent };
    CKM.$$('dialog [data-ok]').forEach(function (b) {
      b.addEventListener('click', function () { savers[b.getAttribute('data-ok')](); });
    });

    $('#btn-preview').addEventListener('click', doPreview);
    $('#btn-import').addEventListener('click', doImport);
    $('#btn-sample').addEventListener('click', function () {
      $('#f-csv').value = CKM.importSample;
      doPreview();
    });
    $('#btn-clear-csv').addEventListener('click', function () {
      $('#f-csv').value = '';
      CKM.clear($('#preview'));
      pending = null;
      $('#btn-import').disabled = true;
    });

    var tag = $('#mode-tag');
    if (CKM.store.mode() === 'sheet') {
      tag.textContent = '連線試算表';
      tag.style.background = '#111';
      tag.style.color = '#fff';
    } else {
      tag.textContent = '單機試用';
    }
  }

  CKM.ready.then(function () {
    wire();
    $('#col-order').textContent = CKM.IMPORT_COLUMNS.join('　');
    return load();
  }).catch(function (err) {
    $('#teacher-list').appendChild(el('div', { class: 'empty', text: '讀取失敗：' + err.message }));
  });
})(window.CKM);
