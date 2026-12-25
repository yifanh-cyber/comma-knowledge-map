/* 家長報告：一位學生一份文字＋一張圖，老師貼進 LINE */
(function (CKM) {
  'use strict';

  var $ = CKM.$;
  var el = CKM.el;

  var slotId = CKM.query('slotId');
  var date = CKM.query('date') || CKM.today();

  var ctx = {};
  var items = [];      // [{ studentId, subjectId, pointIds, note }] 今天要產報告的對象
  var activeIdx = 0;
  var currentCanvas = null;
  var sent = {};       // key -> true

  function keyOf(item) { return item.studentId + '|' + item.subjectId; }

  function studentOf(id) {
    return ctx.students.filter(function (s) { return s.id === id; })[0] || null;
  }

  function todayPointIds(item) {
    return $('#chk-overall').checked ? [] : (item.pointIds || []);
  }

  function buildFor(item) {
    return CKM.buildReport({
      student: studentOf(item.studentId),
      klass: { name: ctx.slot.name },
      subject: CKM.curriculum.get(item.subjectId),
      teacherName: ctx.teacherName,
      branchName: ctx.branchName,
      marks: ctx.marks[item.studentId] || {},
      todayPointIds: todayPointIds(item),
      note: item.note || '',
      date: date
    });
  }

  function renderList() {
    var box = $('#student-list');
    CKM.clear(box);
    items.forEach(function (item, i) {
      var student = studentOf(item.studentId);
      var subject = CKM.curriculum.get(item.subjectId);
      var sum = CKM.summarise(item.subjectId, ctx.marks[item.studentId] || {});
      box.appendChild(el('button', {
        class: 'pick' + (i === activeIdx ? ' is-on' : ''),
        onclick: function () { activeIdx = i; renderList(); renderReport(); }
      }, [
        el('div', { class: 'pick__name', text: student.name + (sent[keyOf(item)] ? '　✓' : '') }),
        el('div', { class: 'pick__meta', text: subject ? subject.name : item.subjectId }),
        el('div', {
          class: 'pick__meta',
          text: '掌握 ' + sum.mastery + '%・需補強 ' + sum.counts.weak + ' 項'
        })
      ]));
    });
    $('#dock-info').textContent = '已產出 ' + Object.keys(sent).length + '/' + items.length + ' 份';
  }

  function renderReport() {
    var item = items[activeIdx];
    if (!item) {
      $('#report-area').hidden = true;
      $('#dock').hidden = true;
      return;
    }
    $('#report-area').hidden = false;
    $('#dock').hidden = false;

    var r = buildFor(item);
    $('#text').value = CKM.reportText(r);

    currentCanvas = CKM.reportCanvas(r, 2);
    $('#preview').src = currentCanvas.toDataURL('image/png');
    $('#sent-tag').textContent = r.student.name + '　' + CKM.prettyDate(r.date);
  }

  function copyText() {
    var text = $('#text').value;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text)
        .then(function () { CKM.toast('文字已複製，貼到 LINE 就好'); })
        .catch(fallbackCopy);
    }
    return Promise.resolve(fallbackCopy());

    function fallbackCopy() {
      var ta = $('#text');
      ta.focus();
      ta.select();
      try { document.execCommand('copy'); CKM.toast('文字已複製'); }
      catch (e) { CKM.toast('複製失敗，請長按文字框手動複製', 'bad'); }
    }
  }

  function fileName() {
    var item = items[activeIdx];
    var student = item && studentOf(item.studentId);
    return '夫子學習回報_' + (student ? student.name : '') + '_' + date + '.png';
  }

  function downloadImage() {
    if (!currentCanvas) return Promise.resolve();
    return new Promise(function (resolve) {
      currentCanvas.toBlob(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fileName();
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        CKM.toast('圖片已下載');
        resolve();
      }, 'image/png');
    });
  }

  function markSentAndNext() {
    var item = items[activeIdx];
    if (!item) return Promise.resolve();
    return copyText().then(downloadImage).then(function () {
      sent[keyOf(item)] = true;
      CKM.store.logReport({
        date: date,
        slotId: slotId,
        studentId: item.studentId,
        teacherId: ctx.slot.teacherId,
        channel: 'line-manual',
        text: $('#text').value
      });
      var next = -1;
      for (var i = activeIdx + 1; i < items.length; i++) {
        if (!sent[keyOf(items[i])]) { next = i; break; }
      }
      if (next < 0) {
        for (var j = 0; j < items.length; j++) {
          if (!sent[keyOf(items[j])]) { next = j; break; }
        }
      }
      if (next >= 0) activeIdx = next;
      renderList();
      renderReport();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (next < 0) CKM.toast('這一堂都產出完了');
    });
  }

  /** 沒有課堂紀錄時，退回用時段班底做整體回顧 */
  function fallbackItems() {
    var out = [];
    ctx.rosterIds.forEach(function (sid) {
      var student = studentOf(sid);
      if (!student) return;
      (student.subjectIds || []).forEach(function (subjectId) {
        if (!CKM.curriculum.get(subjectId)) return;
        out.push({ studentId: sid, subjectId: subjectId, pointIds: [], note: '' });
      });
    });
    return out;
  }

  CKM.ready.then(function () {
    return CKM.store.bootstrap();
  }).then(function (data) {
    ctx.slot = data.slots.filter(function (s) { return s.id === slotId; })[0];
    if (!ctx.slot) throw new Error('找不到這個時段');

    var teacher = data.teachers.filter(function (t) { return t.id === ctx.slot.teacherId; })[0];
    var branch = data.branches.filter(function (b) { return b.id === ctx.slot.branchId; })[0];
    ctx.teacherName = teacher ? teacher.name : '';
    ctx.branchName = branch ? branch.name : '';

    ctx.students = data.students.filter(function (s) { return s.teacherId === ctx.slot.teacherId; });
    ctx.rosterIds = data.roster.filter(function (r) { return r.slotId === slotId; })
      .map(function (r) { return r.studentId; });

    return CKM.store.teacherState(ctx.slot.teacherId);
  }).then(function (state) {
    ctx.marks = state.marks || {};

    var last = CKM.pref.get('lastLesson.' + slotId, null);
    var hasLesson = !!(last && last.date === date && last.entries && last.entries.length);
    items = hasLesson ? last.entries.slice() : fallbackItems();

    $('#subtitle').textContent = ctx.slot.name + '・' + CKM.prettyDate(date);
    $('#scope-note').textContent = hasLesson
      ? '依這堂課每位學生實際上到的知識點產生'
      : '這個時段沒有這天的課堂紀錄，會直接產出整體回顧';
    if (!hasLesson) {
      $('#chk-overall').checked = true;
      $('#chk-overall').disabled = true;
    }

    $('#btn-back').addEventListener('click', function () {
      CKM.go('lesson.html', { slotId: slotId, date: date });
    });
    $('#chk-overall').addEventListener('change', renderReport);
    $('#btn-copy').addEventListener('click', copyText);
    $('#btn-regen').addEventListener('click', renderReport);
    $('#btn-download').addEventListener('click', downloadImage);
    $('#btn-open').addEventListener('click', function () {
      if (currentCanvas) window.open(currentCanvas.toDataURL('image/png'), '_blank');
    });
    $('#btn-done').addEventListener('click', markSentAndNext);

    renderList();
    renderReport();
  }).catch(function (err) {
    $('#student-list').appendChild(el('div', { class: 'empty', text: '讀取失敗：' + err.message }));
  });
})(window.CKM);
