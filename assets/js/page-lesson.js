/* 下課前檢核：一對四，每位學生各自的科目與知識點 */
(function (CKM) {
  'use strict';

  var $ = CKM.$;
  var el = CKM.el;

  var slotId = CKM.query('slotId');
  var date = CKM.query('date') || CKM.today();

  var ctx = {};        // slot, teacher, branch, pool（這位老師的學生）, marks
  var attending = [];  // [{ studentId, subjectId, by: { subjectId: {pointIds, draft, note} } }]
  var activeIdx = 0;
  var activeStage = null;

  /* ---------------- 取用 ---------------- */

  function studentOf(id) {
    return ctx.pool.filter(function (s) { return s.id === id; })[0] || null;
  }

  function subjectsOf(student) {
    return (student.subjectIds || []).filter(function (id) { return CKM.curriculum.get(id); });
  }

  function entryAt(i) { return attending[i] || null; }
  function active() { return entryAt(activeIdx); }

  /** 每位學生的每一科各有自己的一組知識點與評分，切回來不會掉 */
  function bucket(entry, subjectId) {
    entry.by[subjectId] = entry.by[subjectId] || { pointIds: [], draft: {}, note: '' };
    return entry.by[subjectId];
  }

  function activeBucket() {
    var e = active();
    return e ? bucket(e, e.subjectId) : null;
  }

  function bucketDone(b) {
    return b.pointIds.length > 0 && b.pointIds.every(function (pid) { return b.draft[pid]; });
  }

  function entryDone(entry) {
    var used = Object.keys(entry.by).filter(function (sid) { return entry.by[sid].pointIds.length; });
    return used.length > 0 && used.every(function (sid) { return bucketDone(entry.by[sid]); });
  }

  function attend(studentId) {
    if (attending.some(function (e) { return e.studentId === studentId; })) return;
    var student = studentOf(studentId);
    if (!student) return;
    var subjects = subjectsOf(student);
    attending.push({
      studentId: studentId,
      subjectId: subjects[0] || '',
      by: {}
    });
  }

  /* ---------------- 進度推估 ---------------- */

  // 這位學生這一科「教到哪裡」：最後一個有紀錄的知識點，的下一個
  function frontierStage(studentId, subjectId) {
    var points = CKM.curriculum.points(subjectId);
    if (!points.length) return null;
    var marks = ctx.marks[studentId] || {};
    var last = -1;
    points.forEach(function (p, i) {
      if (marks[p.id] && marks[p.id] !== 'untaught') last = i;
    });
    return points[Math.min(last + 1, points.length - 1)].stageId;
  }

  /* ---------------- 繪製 ---------------- */

  function renderHead() {
    $('#slot-name').textContent = ctx.slot.name;
    $('#slot-sub').textContent = [ctx.teacherName, ctx.branchName, CKM.prettyDate(date)]
      .filter(Boolean).join('・');
  }

  function renderAttending() {
    var box = $('#attending');
    CKM.clear(box);
    if (!attending.length) {
      box.appendChild(el('span', {
        class: 'card__note',
        text: '這個時段還沒有人，按右上角「＋ 從名單加學生」把今天來的孩子加進來'
      }));
      return;
    }
    attending.forEach(function (entry, i) {
      var student = studentOf(entry.studentId);
      var subject = CKM.curriculum.get(entry.subjectId);
      box.appendChild(el('span', { class: 'chip chip--on' }, [
        el('span', { text: student.name + '・' + (subject ? subject.short || subject.name : '未設科目') }),
        el('button', {
          class: 'chip__x chip__btn',
          title: '移出今天這一堂',
          text: '×',
          onclick: function () { drop(i); }
        })
      ]));
    });
  }

  function drop(i) {
    var entry = attending[i];
    var marked = Object.keys(entry.by).some(function (sid) {
      return Object.keys(entry.by[sid].draft).length;
    });
    if (marked && !window.confirm(studentOf(entry.studentId).name + ' 已經點過狀況了，確定移出？')) return;
    attending.splice(i, 1);
    if (activeIdx >= attending.length) activeIdx = Math.max(0, attending.length - 1);
    syncStage();
    renderAll();
  }

  function renderTabs() {
    var box = $('#tabs');
    CKM.clear(box);
    box.hidden = attending.length === 0;
    attending.forEach(function (entry, i) {
      var student = studentOf(entry.studentId);
      box.appendChild(el('button', {
        class: (i === activeIdx ? 'is-on' : '') + (entryDone(entry) ? ' is-done' : ''),
        onclick: function () { activeIdx = i; syncStage(); renderAll(); }
      }, [
        el('span', { text: student.name }),
        el('span', { class: 'tabbar__tick', text: entryDone(entry) ? '✓' : '' })
      ]));
    });
  }

  function renderSubjectbar() {
    var box = $('#subjectbar');
    CKM.clear(box);
    var entry = active();
    if (!entry) return;
    var student = studentOf(entry.studentId);
    var subjects = subjectsOf(student);

    if (!subjects.length) {
      box.appendChild(el('span', {
        class: 'card__note',
        text: student.name + ' 的名單上沒有填科目，請先在「學生」工作表的「科目ID清單」補上'
      }));
      return;
    }
    if (subjects.length === 1) return;

    box.appendChild(el('span', { class: 'card__note', text: '今天上哪一科？' }));
    subjects.forEach(function (sid) {
      var subject = CKM.curriculum.get(sid);
      var b = entry.by[sid];
      var n = b ? b.pointIds.length : 0;
      box.appendChild(el('button', {
        class: 'chip' + (sid === entry.subjectId ? ' chip--on' : ''),
        onclick: function () { entry.subjectId = sid; syncStage(); renderAll(); }
      }, [el('span', { text: subject.name + (n ? '（' + n + '）' : '') })]));
    });
  }

  function renderLegend() {
    var box = $('#legend');
    CKM.clear(box);
    if (!active()) return;
    box.appendChild(el('span', { class: 'card__note', text: '色塊代表上次的狀態：' }));
    ['mastered', 'practicing', 'weak', 'untaught'].forEach(function (k) {
      box.appendChild(el('span', { class: 'legend__item' }, [
        el('span', { class: 'legend__swatch', style: 'background:var(--st-' + k + '-bg)' }),
        el('span', { text: CKM.STATUS_META[k].label })
      ]));
    });
  }

  function renderStagebar() {
    var box = $('#stagebar');
    CKM.clear(box);
    var entry = active();
    var subject = entry && CKM.curriculum.get(entry.subjectId);
    if (!subject) return;
    subject.stages.forEach(function (stage) {
      box.appendChild(el('button', {
        class: stage.id === activeStage ? 'is-on' : '',
        text: stage.name,
        onclick: function () { activeStage = stage.id; renderStagebar(); renderUnits(); }
      }));
    });
  }

  /** 「上次是什麼狀態」的色卡，用的是全系統共通的四個顏色 */
  function statusPill(status) {
    var known = status && status !== 'untaught';
    return el('span', {
      class: 'pill',
      'data-s': known ? status : 'untaught',
      text: known ? '上次 ' + CKM.STATUS_META[status].label : '還沒教過'
    });
  }

  function renderUnits() {
    var box = $('#units');
    CKM.clear(box);
    var entry = active();
    var subject = entry && CKM.curriculum.get(entry.subjectId);
    if (!subject) return;
    var b = activeBucket();
    var marks = ctx.marks[entry.studentId] || {};

    var stage = subject.stages.filter(function (s) { return s.id === activeStage; })[0];
    if (!stage) return;

    stage.units.forEach(function (unit) {
      var grid = el('div', { class: 'pointgrid' });
      unit.points.forEach(function (point) {
        var on = b.pointIds.indexOf(point.id) >= 0;
        var prev = marks[point.id];
        grid.appendChild(el('button', {
          class: 'pointbtn' + (on ? ' is-on' : ''),
          'data-prev': prev && prev !== 'untaught' ? prev : 'untaught',
          onclick: function () { togglePoint(point.id); }
        }, [
          el('span', { text: point.name }),
          el('span', { class: 'pointbtn__meta' }, [statusPill(prev)])
        ]));
      });
      box.appendChild(el('div', { class: 'unit' }, [
        el('div', { class: 'unit__name', text: unit.name }),
        grid
      ]));
    });
  }

  function renderChosen() {
    var box = $('#chosen');
    CKM.clear(box);
    var entry = active();
    if (!entry) return;
    var b = activeBucket();
    if (!b.pointIds.length) {
      box.appendChild(el('span', { class: 'card__note', text: '還沒選知識點，下面點一下就會加到這裡' }));
      return;
    }
    b.pointIds.forEach(function (pid) {
      var p = CKM.curriculum.point(entry.subjectId, pid);
      box.appendChild(el('button', {
        class: 'chip chip--on',
        onclick: function () { togglePoint(pid); }
      }, [
        el('span', { text: p ? p.name : pid }),
        el('span', { class: 'chip__x', text: '×' })
      ]));
    });
  }

  function togglePoint(pointId) {
    var b = activeBucket();
    var i = b.pointIds.indexOf(pointId);
    if (i >= 0) {
      b.pointIds.splice(i, 1);
      delete b.draft[pointId];
    } else {
      b.pointIds.push(pointId);
    }
    renderChosen();
    renderUnits();
    renderMarks();
    renderTabs();
    renderProgress();
  }

  function renderMarks() {
    var entry = active();
    var b = entry && activeBucket();
    var card = $('#marks-card');
    card.hidden = !b || !b.pointIds.length;
    if (card.hidden) return;

    var student = studentOf(entry.studentId);
    $('#marks-title').textContent = student.name + ' 今天的掌握狀況';
    $('#note-label').textContent = student.name + ' 的課堂備註（會出現在他的家長報告裡，可留空）';
    $('#note').value = b.note;

    var box = $('#marks');
    CKM.clear(box);
    var marks = ctx.marks[entry.studentId] || {};

    b.pointIds.forEach(function (pid) {
      var point = CKM.curriculum.point(entry.subjectId, pid);
      var current = b.draft[pid];
      var previous = marks[pid];

      var seg = el('div', { class: 'seg' });
      ['mastered', 'practicing', 'weak'].forEach(function (status) {
        seg.appendChild(el('button', {
          'data-s': status,
          class: current === status ? 'is-on' : '',
          text: CKM.STATUS_META[status].label,
          onclick: function () { setMark(pid, status); }
        }));
      });

      box.appendChild(el('div', { class: 'rrow' + (current ? ' is-done' : '') }, [
        el('div', { class: 'rrow__name' }, [
          el('span', { class: 'rrow__dot' }),
          el('span', { text: point ? point.name : pid }),
          statusPill(previous)
        ]),
        el('div', { class: 'rcells' }, [el('div', { class: 'rcell' }, [seg])])
      ]));
    });
  }

  function setMark(pointId, status) {
    var b = activeBucket();
    // 再點一次同一顆就取消，避免誤觸無法回頭
    if (b.draft[pointId] === status) delete b.draft[pointId];
    else b.draft[pointId] = status;
    renderMarks();
    renderTabs();
    renderProgress();
  }

  function renderProgress() {
    var info = $('#progress');
    if (!attending.length) { info.textContent = '還沒有學生'; return; }
    var done = attending.filter(entryDone).length;
    info.textContent = CKM.prettyDate(date) + '・' + attending.length + ' 位到課・已點完 ' +
      done + '/' + attending.length + ' 位';
  }

  function renderPointsCard() {
    var entry = active();
    $('#points-card').hidden = !entry;
    if (!entry) return;
    var student = studentOf(entry.studentId);
    var subject = CKM.curriculum.get(entry.subjectId);
    $('#points-title').textContent = student.name + ' 今天上了哪些知識點？' +
      (subject ? '（' + subject.name + '）' : '');
  }

  function renderAll() {
    renderAttending();
    renderTabs();
    renderPointsCard();
    renderSubjectbar();
    renderChosen();
    renderStagebar();
    renderLegend();
    renderUnits();
    renderMarks();
    renderProgress();
  }

  function syncStage() {
    var entry = active();
    if (!entry || !entry.subjectId) { activeStage = null; return; }
    var b = bucket(entry, entry.subjectId);
    if (b.pointIds.length) {
      var first = CKM.curriculum.point(entry.subjectId, b.pointIds[0]);
      activeStage = first ? first.stageId : null;
      if (activeStage) return;
    }
    activeStage = frontierStage(entry.studentId, entry.subjectId);
  }

  /* ---------------- 加學生 ---------------- */

  function openAdd() {
    var dlg = $('#add-dialog');
    var box = $('#add-list');
    CKM.clear(box);

    var here = attending.map(function (e) { return e.studentId; });
    var rest = ctx.pool.filter(function (s) { return here.indexOf(s.id) < 0; });

    if (!rest.length) {
      box.appendChild(el('div', { class: 'empty', text: '你名單上的學生今天都在這堂了' }));
    }
    rest.forEach(function (s) {
      var names = subjectsOf(s).map(function (id) { return CKM.curriculum.get(id).name; });
      box.appendChild(el('button', {
        class: 'pick',
        onclick: function () { addStudent(s.id); }
      }, [
        el('div', { class: 'pick__name', text: s.name }),
        el('div', {
          class: 'pick__meta',
          text: [s.grade, names.join('、') || '未設科目'].filter(Boolean).join('・')
        })
      ]));
    });
    dlg.showModal();
  }

  function addStudent(id) {
    attend(id);
    activeIdx = attending.length - 1;
    syncStage();
    renderAll();
    $('#add-dialog').close();
    CKM.toast(studentOf(id).name + ' 已加入今天這一堂');

    if ($('#chk-pin').checked) {
      CKM.store.addToSlot(slotId, id).then(function () {
        CKM.toast(studentOf(id).name + ' 已設為這個時段的固定班底');
      }).catch(function () {
        CKM.toast('固定班底先存在平板上，連上網路會自動補送', 'warn');
      });
    }
  }

  /* ---------------- 自己加知識點 ---------------- */

  /** 自訂知識點的 ID 帶著老師代號，不同老師各加各的也不會撞在一起 */
  function nextCustomId(subjectId) {
    var prefix = subjectId + '-x' + String(ctx.slot.teacherId).replace(/[^a-z0-9]/gi, '') + '-';
    var re = new RegExp('^' + prefix + '(\\d+)$');
    var max = 0;
    ctx.custom.forEach(function (c) {
      var m = re.exec(c.id || '');
      if (m) max = Math.max(max, Number(m[1]));
    });
    return prefix + (max + 1);
  }

  function openPointDialog() {
    var entry = active();
    var subject = entry && CKM.curriculum.get(entry.subjectId);
    if (!subject) { CKM.toast('先選一位學生和他今天上的科目', 'warn'); return; }

    var sel = $('#np-unit');
    CKM.clear(sel);
    subject.stages.forEach(function (stage) {
      var group = el('optgroup', { label: stage.name });
      stage.units.forEach(function (unit) {
        group.appendChild(el('option', {
          value: stage.id + '|' + unit.id,
          text: unit.name
        }));
      });
      sel.appendChild(group);
    });

    // 預設落在老師目前正在看的那一冊，多半就是要加在這附近
    var stage = subject.stages.filter(function (s) { return s.id === activeStage; })[0]
      || subject.stages[0];
    if (stage && stage.units.length) sel.value = stage.id + '|' + stage.units[0].id;

    $('#np-lede').textContent = '系統沒收錄、但你會教的內容加在這裡，之後上「' +
      subject.name + '」都會出現。';
    $('#np-name').value = '';
    $('#np-hint').value = '';
    $('#point-dialog').showModal();
    $('#np-name').focus();
  }

  function savePoint() {
    var entry = active();
    if (!entry) return;
    var name = $('#np-name').value.trim();
    var hint = $('#np-hint').value.trim();
    if (!name) { CKM.toast('請先填知識點名稱', 'warn'); return; }
    // 家長報告會直接印這句話，空白的話報告上會出現一行沒頭沒尾的字
    if (!hint) { CKM.toast('請補一句寫給家長看的說明', 'warn'); return; }

    var pick = String($('#np-unit').value).split('|');
    var point = {
      id: nextCustomId(entry.subjectId),
      subjectId: entry.subjectId,
      stageId: pick[0],
      unitId: pick[1],
      name: name,
      hint: hint,
      teacherId: ctx.slot.teacherId
    };

    ctx.custom.push(point);
    CKM.curriculum.applyCustom([point]);
    activeStage = point.stageId;
    bucket(entry, entry.subjectId).pointIds.push(point.id);

    $('#point-dialog').close();
    renderAll();

    CKM.store.addCustomPoint(point).then(function () {
      CKM.toast('已新增「' + name + '」，之後這一科都會出現');
    }).catch(function () {
      CKM.toast('先存在平板上，連上網路會自動補送', 'warn');
    });
  }

  /* ---------------- 動作 ---------------- */

  function collect() {
    var out = [];
    attending.forEach(function (entry) {
      Object.keys(entry.by).forEach(function (sid) {
        var b = entry.by[sid];
        var marks = Object.keys(b.draft).map(function (pid) {
          return { pointId: pid, status: b.draft[pid] };
        });
        if (!marks.length) return;
        out.push({
          studentId: entry.studentId,
          subjectId: sid,
          pointIds: b.pointIds.slice(),
          note: b.note,
          marks: marks
        });
      });
    });
    return out;
  }

  function save(thenReport) {
    var entries = collect();
    if (!entries.length) { CKM.toast('還沒有點任何學生的狀況', 'warn'); return; }

    var lesson = {
      slotId: slotId,
      date: date,
      teacherId: ctx.slot.teacherId,
      entries: entries
    };

    // 先寫進本地的 marks 與「上次」，報告頁馬上就能用
    entries.forEach(function (e) {
      ctx.marks[e.studentId] = ctx.marks[e.studentId] || {};
      e.marks.forEach(function (m) { ctx.marks[e.studentId][m.pointId] = m.status; });
      CKM.pref.set('lastPoints.' + e.studentId + '.' + e.subjectId, e.pointIds);
    });
    CKM.pref.set('lastLesson.' + slotId, {
      date: date,
      entries: entries.map(function (e) {
        return { studentId: e.studentId, subjectId: e.subjectId, pointIds: e.pointIds, note: e.note };
      })
    });

    var n = entries.reduce(function (sum, e) { return sum + e.marks.length; }, 0);
    var done = function () {
      if (thenReport) CKM.go('report.html', { slotId: slotId, date: date });
      else {
        attending.forEach(function (entry) {
          Object.keys(entry.by).forEach(function (sid) { entry.by[sid].draft = {}; });
        });
        renderAll();
      }
    };

    CKM.store.saveLesson(lesson).then(function () {
      CKM.toast('已儲存 ' + n + ' 筆紀錄');
      done();
    }).catch(function (err) {
      CKM.toast('先存在平板上，連上網路會自動補送（' + err.message + '）', 'warn');
      done();
    });
  }

  function reuseLast() {
    var entry = active();
    if (!entry) return;
    var last = CKM.pref.get('lastPoints.' + entry.studentId + '.' + entry.subjectId, null);
    if (!last || !last.length) {
      CKM.toast(studentOf(entry.studentId).name + ' 這一科還沒有上次的紀錄', 'warn');
      return;
    }
    var b = activeBucket();
    b.pointIds = last.slice();
    syncStage();
    renderAll();
    CKM.toast('已帶回上次的 ' + last.length + ' 個知識點');
  }

  function markAllMastered() {
    var b = activeBucket();
    if (!b || !b.pointIds.length) { CKM.toast('先選今天上到的知識點', 'warn'); return; }
    b.pointIds.forEach(function (pid) {
      if (!b.draft[pid]) b.draft[pid] = 'mastered';
    });
    renderMarks();
    renderTabs();
    renderProgress();
    CKM.toast('先全部設為已會，再把需要調整的點掉就好');
  }

  /* ---------------- 啟動 ---------------- */

  CKM.ready.then(function () {
    return CKM.store.bootstrap();
  }).then(function (data) {
    ctx.slot = data.slots.filter(function (s) { return s.id === slotId; })[0];
    if (!ctx.slot) throw new Error('找不到這個時段');

    var teacher = data.teachers.filter(function (t) { return t.id === ctx.slot.teacherId; })[0];
    var branch = data.branches.filter(function (b) { return b.id === ctx.slot.branchId; })[0];
    ctx.teacherName = teacher ? teacher.name : '';
    ctx.branchName = branch ? branch.name : '';

    ctx.pool = data.students.filter(function (s) { return s.teacherId === ctx.slot.teacherId; });
    ctx.rosterIds = data.roster.filter(function (r) { return r.slotId === slotId; })
      .map(function (r) { return r.studentId; });

    return CKM.store.teacherState(ctx.slot.teacherId);
  }).then(function (state) {
    ctx.marks = state.marks || {};
    ctx.custom = state.custom || [];
    ctx.rosterIds.forEach(attend);

    renderHead();
    syncStage();
    renderAll();

    $('#note').addEventListener('input', function (ev) {
      var b = activeBucket();
      if (b) b.note = ev.target.value;
    });
    $('#btn-map').addEventListener('click', function () {
      var entry = active();
      CKM.go('map.html', entry
        ? { teacherId: ctx.slot.teacherId, studentId: entry.studentId, subjectId: entry.subjectId }
        : { teacherId: ctx.slot.teacherId });
    });
    $('#btn-add').addEventListener('click', openAdd);
    $('#btn-close-add').addEventListener('click', function () { $('#add-dialog').close(); });
    $('#btn-new-point').addEventListener('click', openPointDialog);
    $('#btn-close-point').addEventListener('click', function () { $('#point-dialog').close(); });
    $('#btn-save-point').addEventListener('click', savePoint);
    $('#btn-reuse').addEventListener('click', reuseLast);
    $('#btn-all-mastered').addEventListener('click', markAllMastered);
    $('#btn-save').addEventListener('click', function () { save(false); });
    $('#btn-save-report').addEventListener('click', function () { save(true); });
  }).catch(function (err) {
    $('#attending').appendChild(el('div', { class: 'empty', text: '讀取失敗：' + err.message }));
  });
})(window.CKM);
