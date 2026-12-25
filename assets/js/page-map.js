/* 完整知識點地圖：單一學生單一科目的整張矩陣，點一格就切換狀態 */
(function (CKM) {
  'use strict';

  var $ = CKM.$;
  var el = CKM.el;

  var teacherId = CKM.query('teacherId');
  var studentId = CKM.query('studentId');
  var subjectId = CKM.query('subjectId');
  var ctx = {};

  function studentOf(id) {
    return ctx.students.filter(function (s) { return s.id === id; })[0] || null;
  }

  function subjectsOf(student) {
    return (student.subjectIds || []).filter(function (id) { return CKM.curriculum.get(id); });
  }

  function renderStudents() {
    var box = $('#student-list');
    CKM.clear(box);
    if (!ctx.students.length) {
      box.appendChild(el('div', { class: 'empty', text: '這位老師的名單上還沒有學生' }));
      return;
    }
    ctx.students.forEach(function (s) {
      var subjects = subjectsOf(s);
      var marks = ctx.marks[s.id] || {};
      var parts = subjects.map(function (id) {
        return CKM.curriculum.get(id).short || CKM.curriculum.get(id).name;
      });
      // 正在看的那一位就顯示當下這一科，其餘顯示第一科
      var shown = (s.id === studentId && subjects.indexOf(subjectId) > -1) ? subjectId : subjects[0];
      var main = shown ? CKM.summarise(shown, marks) : null;
      box.appendChild(el('button', {
        class: 'pick' + (s.id === studentId ? ' is-on' : ''),
        onclick: function () {
          studentId = s.id;
          subjectId = subjects[0] || null;
          renderStudents();
          renderDetail();
        }
      }, [
        el('div', { class: 'pick__name', text: s.name }),
        el('div', { class: 'pick__meta', text: [s.grade, parts.join('、')].filter(Boolean).join('・') }),
        el('div', {
          class: 'pick__meta',
          text: main ? '教過 ' + main.taught + '/' + main.total + '・掌握 ' + main.mastery + '%' : '未設科目'
        })
      ]));
    });
  }

  function renderSubjectbar() {
    var box = $('#subjectbar');
    CKM.clear(box);
    var student = studentOf(studentId);
    if (!student) return;
    var subjects = subjectsOf(student);
    if (subjects.length < 2) return;
    subjects.forEach(function (id) {
      box.appendChild(el('button', {
        class: 'chip' + (id === subjectId ? ' chip--on' : ''),
        onclick: function () { subjectId = id; renderStudents(); renderDetail(); }
      }, [el('span', { text: CKM.curriculum.get(id).name })]));
    });
  }

  function renderLegend() {
    var box = $('#legend');
    CKM.clear(box);
    ['mastered', 'practicing', 'weak', 'untaught'].forEach(function (k) {
      box.appendChild(el('span', { class: 'legend__item' }, [
        el('span', { class: 'legend__swatch', style: 'background:var(--st-' + k + '-bg)' }),
        el('span', { text: CKM.STATUS_META[k].label })
      ]));
    });
  }

  function renderSummary() {
    var sum = CKM.summarise(subjectId, ctx.marks[studentId] || {});

    var stats = $('#stats');
    CKM.clear(stats);
    [
      { num: sum.mastery + '%', label: '教過的部分掌握率' },
      { num: sum.counts.mastered, label: '已會' },
      { num: sum.counts.practicing, label: '練習中' },
      { num: sum.counts.weak, label: '需補強' },
      { num: sum.taught + '/' + sum.total, label: '課程進度' }
    ].forEach(function (s) {
      stats.appendChild(el('div', {}, [
        el('div', { class: 'stat__num', text: String(s.num) }),
        el('div', { class: 'stat__label', text: s.label })
      ]));
    });

    var bar = $('#bar');
    CKM.clear(bar);
    ['mastered', 'practicing', 'weak'].forEach(function (k) {
      var pct = sum.total ? (sum.counts[k] / sum.total) * 100 : 0;
      if (!pct) return;
      bar.appendChild(el('span', {
        style: 'width:' + pct + '%;background:var(--st-' + k + '-bg)'
      }));
    });
  }

  function renderMatrix() {
    var box = $('#matrix');
    CKM.clear(box);
    var marks = ctx.marks[studentId] || {};
    var subject = CKM.curriculum.get(subjectId);
    if (!subject) return;

    subject.stages.forEach(function (stage) {
      var stageBox = el('div', {}, [
        el('div', { class: 'matrix__stage', text: stage.name })
      ]);

      stage.units.forEach(function (unit) {
        var grid = el('div', { class: 'cellgrid' });
        unit.points.forEach(function (point) {
          var status = marks[point.id] || 'untaught';
          grid.appendChild(el('button', {
            class: 'cell',
            'data-s': status,
            title: point.hint || '',
            onclick: function (ev) { cycle(ev.currentTarget, point.id); }
          }, [
            el('div', { class: 'cell__name', text: point.name }),
            el('div', { class: 'cell__state', text: CKM.STATUS_META[status].label })
          ]));
        });
        stageBox.appendChild(el('div', { class: 'unit' }, [
          el('div', { class: 'unit__name', text: unit.name }),
          grid
        ]));
      });

      box.appendChild(stageBox);
    });
  }

  function cycle(node, pointId) {
    var marks = ctx.marks[studentId] = ctx.marks[studentId] || {};
    var next = CKM.nextStatus(marks[pointId] || 'untaught');
    marks[pointId] = next;

    node.setAttribute('data-s', next);
    node.lastChild.textContent = CKM.STATUS_META[next].label;
    renderSummary();
    renderStudents();

    CKM.store.saveMark({
      studentId: studentId,
      subjectId: subjectId,
      pointId: pointId,
      status: next,
      teacherId: teacherId,
      date: CKM.today()
    }).catch(function () {
      CKM.toast('先存在平板上，連上網路會自動補送', 'warn');
    });
  }

  function renderDetail() {
    var student = studentOf(studentId);
    var subject = student && CKM.curriculum.get(subjectId);
    if (!student || !subject) {
      $('#summary-card').hidden = true;
      $('#matrix-card').hidden = true;
      $('#title').textContent = '知識點地圖';
      return;
    }
    $('#title').textContent = student.name + '・' + subject.name;
    $('#subtitle').textContent = [ctx.teacherName, student.grade, student.school]
      .filter(Boolean).join('・');
    $('#summary-card').hidden = false;
    $('#matrix-card').hidden = false;
    renderSubjectbar();
    renderSummary();
    renderMatrix();
  }

  CKM.ready.then(function () {
    return CKM.store.bootstrap();
  }).then(function (data) {
    if (!teacherId && studentId) {
      var s = data.students.filter(function (x) { return x.id === studentId; })[0];
      teacherId = s ? s.teacherId : null;
    }
    if (!teacherId) throw new Error('沒有指定老師');

    var teacher = data.teachers.filter(function (t) { return t.id === teacherId; })[0];
    ctx.teacherName = teacher ? teacher.name : '';
    ctx.students = data.students.filter(function (x) { return x.teacherId === teacherId; });

    return CKM.store.teacherState(teacherId);
  }).then(function (state) {
    ctx.marks = state.marks || {};

    if (studentId && !subjectId) {
      var student = studentOf(studentId);
      subjectId = student ? subjectsOf(student)[0] : null;
    }

    $('#subtitle').textContent = ctx.teacherName;
    $('#btn-back').addEventListener('click', function () { window.history.back(); });

    renderLegend();
    renderStudents();
    renderDetail();
  }).catch(function (err) {
    $('#student-list').appendChild(el('div', { class: 'empty', text: '讀取失敗：' + err.message }));
  });
})(window.CKM);
