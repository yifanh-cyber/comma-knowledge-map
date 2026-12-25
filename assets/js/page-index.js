/* 首頁：選老師 → 選上課日期 → 選時段 */
(function (CKM) {
  'use strict';

  var $ = CKM.$;
  var el = CKM.el;
  var data = null;
  var teacherId = CKM.pref.get('teacherId', null);
  var date = CKM.today();

  function renderMode() {
    var tag = $('#mode-tag');
    if (CKM.store.mode() === 'sheet') {
      tag.textContent = '連線試算表';
      tag.style.background = '#111';
      tag.style.color = '#fff';
    } else {
      tag.textContent = '單機試用';
    }
    var pending = CKM.store.outbox().length;
    if (pending) tag.textContent += '・' + pending + ' 筆待送';
  }

  function teacherStudents(id) {
    return data.students.filter(function (s) { return s.teacherId === id; });
  }

  function renderTeachers() {
    var box = $('#teacher-list');
    CKM.clear(box);
    var branchName = {};
    data.branches.forEach(function (b) { branchName[b.id] = b.name; });

    if (!data.teachers.length) {
      box.appendChild(el('div', { class: 'empty', text: '名冊還是空的，先到右上角「名冊管理」新增老師或匯入名單' }));
      return;
    }

    data.teachers.forEach(function (t) {
      var slots = data.slots.filter(function (s) { return s.teacherId === t.id; }).length;
      box.appendChild(el('button', {
        class: 'pick' + (t.id === teacherId ? ' is-on' : ''),
        onclick: function () {
          teacherId = t.id;
          CKM.pref.set('teacherId', t.id);
          renderTeachers();
          renderSlots();
        }
      }, [
        el('div', { class: 'pick__name', text: t.name }),
        el('div', {
          class: 'pick__meta',
          text: (branchName[t.branchId] || '') + '・' + slots + ' 個時段・' +
                teacherStudents(t.id).length + ' 位學生'
        })
      ]));
    });
  }

  function renderSlots() {
    var box = $('#slot-list');
    CKM.clear(box);
    $('#btn-map').disabled = !teacherId;

    if (!teacherId) {
      box.appendChild(el('div', { class: 'empty', text: '先選一位老師' }));
      return;
    }

    var list = data.slots.filter(function (s) { return s.teacherId === teacherId; });
    if (!list.length) {
      box.appendChild(el('div', { class: 'empty', text: '這位老師還沒有設定時段' }));
      return;
    }

    var name = {};
    data.students.forEach(function (s) { name[s.id] = s.name; });

    // 跟所選日期同一個星期幾的時段排前面，其餘仍可選（補課、調課）
    var weekday = new Date(date + 'T00:00:00').getDay();
    list = list.slice().sort(function (a, b) {
      return (a.weekday === weekday ? 0 : 1) - (b.weekday === weekday ? 0 : 1);
    });

    list.forEach(function (slot) {
      var members = data.roster
        .filter(function (r) { return r.slotId === slot.id; })
        .map(function (r) { return name[r.studentId]; })
        .filter(Boolean);
      var offDay = slot.weekday >= 0 && slot.weekday !== weekday;

      box.appendChild(el('button', {
        class: 'pick',
        onclick: function () {
          CKM.go('lesson.html', { slotId: slot.id, date: date });
        }
      }, [
        el('div', { class: 'pick__name', text: slot.name }),
        el('div', {
          class: 'pick__meta',
          text: members.length ? members.join('、') : '還沒排固定班底，進去再加人'
        }),
        offDay ? el('div', { class: 'pick__meta', text: '（不是這天的固定時段）' }) : null
      ]));
    });
  }

  function wireSettings() {
    $('#btn-admin').addEventListener('click', function () { CKM.go('admin.html'); });
    $('#btn-add-teacher').addEventListener('click', function () { CKM.go('admin.html'); });

    var dlg = $('#settings');
    $('#btn-settings').addEventListener('click', function () {
      $('#f-endpoint').value = CKM.store.endpoint();
      $('#f-token').value = CKM.store.token();
      dlg.showModal();
    });
    $('#btn-close-settings').addEventListener('click', function () { dlg.close(); });
    $('#btn-save-settings').addEventListener('click', function () {
      CKM.store.configure($('#f-endpoint').value, $('#f-token').value);
      dlg.close();
      window.location.reload();
    });
    $('#btn-test').addEventListener('click', function () {
      CKM.store.configure($('#f-endpoint').value, $('#f-token').value);
      CKM.store.ping()
        .then(function (r) { CKM.toast('連線正常：' + (r.sheet || '試算表') + '，' + (r.students || 0) + ' 位學生'); })
        .catch(function (e) { CKM.toast(e.message, 'bad'); });
    });
    $('#btn-reset-demo').addEventListener('click', function () {
      if (!window.confirm('會清掉這台平板上的試用紀錄，確定嗎？')) return;
      CKM.store.resetDemo();
      window.location.reload();
    });
  }

  CKM.ready.then(function () {
    wireSettings();
    renderMode();
    CKM.store.flushOutbox().then(function (n) {
      if (n) { CKM.toast('補送了 ' + n + ' 筆離線紀錄'); renderMode(); }
    });
    return CKM.store.bootstrap();
  }).then(function (d) {
    data = d;
    $('#f-date').value = date;
    $('#f-date').addEventListener('change', function (ev) {
      date = ev.target.value || CKM.today();
      renderSlots();
    });
    $('#btn-map').addEventListener('click', function () {
      if (teacherId) CKM.go('map.html', { teacherId: teacherId });
    });
    renderTeachers();
    renderSlots();
  }).catch(function (err) {
    $('#teacher-list').appendChild(el('div', { class: 'empty', text: '讀取失敗：' + err.message }));
  });
})(window.CKM);
