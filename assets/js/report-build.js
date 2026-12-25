/* 家長報告的內容組裝：決定要講哪些知識點、怎麼講 */
window.CKM = window.CKM || {};

(function (CKM) {
  'use strict';

  var MARK = { mastered: '◎', practicing: '△', weak: '▲' };
  var VERDICT = {
    mastered: '已經會了',
    practicing: '方向對了，再多練幾題就會穩',
    weak: '今天還沒抓到，需要再陪一下'
  };

  /**
   * @param {object} opt {student, klass, subject, teacherName, branchName, marks, todayPointIds, note, date}
   * @returns {object} 報告資料，給文字版與圖片版共用
   */
  CKM.buildReport = function (opt) {
    var subjectId = opt.subject.id;
    var points = CKM.curriculum.points(subjectId);
    var marks = opt.marks || {};
    var todayIds = opt.todayPointIds || [];

    var today = todayIds.map(function (pid) {
      var p = CKM.curriculum.point(subjectId, pid);
      if (!p) return null;
      return { point: p, status: marks[pid] || 'untaught' };
    }).filter(Boolean);

    // 需補強的知識點：今天的排前面，其餘照課程順序，最多三個
    var weak = points.filter(function (p) { return marks[p.id] === 'weak'; })
      .map(function (p) {
        return {
          id: p.id, name: p.name, hint: p.hint,
          isToday: todayIds.indexOf(p.id) >= 0
        };
      });
    weak.sort(function (a, b) { return (a.isToday ? 0 : 1) - (b.isToday ? 0 : 1); });

    var practicing = points.filter(function (p) {
      return marks[p.id] === 'practicing' && todayIds.indexOf(p.id) >= 0;
    });

    var summary = CKM.summarise(subjectId, marks);

    return {
      date: opt.date || CKM.today(),
      student: opt.student,
      klass: opt.klass,
      subject: opt.subject,
      teacherName: opt.teacherName || '',
      branchName: opt.branchName || '',
      note: (opt.note || '').trim(),
      today: today,
      weak: weak.slice(0, 3),
      practicing: practicing.slice(0, 2),
      summary: summary,
      window: progressWindow(points, marks, todayIds)
    };
  };

  /**
   * 圖片上要畫的 12 格。家長要看到的是「孩子真的學過的東西」，
   * 所以先放今天上到的與最近教過的，有空位才補上接下來要教的。
   */
  function progressWindow(points, marks, todayIds) {
    var SIZE = 12;
    var chosen = {};

    todayIds.forEach(function (pid) { chosen[pid] = true; });

    var taught = points.filter(function (p) {
      return !chosen[p.id] && marks[p.id] && marks[p.id] !== 'untaught';
    });
    taught.slice(-(SIZE - Object.keys(chosen).length)).forEach(function (p) {
      chosen[p.id] = true;
    });

    // 還有空位就往後補「接下來要上的」，讓家長看得到進度在整科的位置
    if (Object.keys(chosen).length < SIZE) {
      var lastIdx = -1;
      points.forEach(function (p, i) { if (chosen[p.id]) lastIdx = i; });
      for (var i = lastIdx + 1; i < points.length && Object.keys(chosen).length < SIZE; i++) {
        chosen[points[i].id] = true;
      }
    }

    return points.filter(function (p) { return chosen[p.id]; }).map(function (p) {
      return {
        point: p,
        status: marks[p.id] || 'untaught',
        isToday: todayIds.indexOf(p.id) >= 0
      };
    });
  }

  /** 組成要貼到 LINE 的純文字 */
  CKM.reportText = function (r) {
    var L = [];
    var who = r.student.name;

    L.push('【夫子一對一｜學習回報】');
    L.push(who + '　' + CKM.prettyDate(r.date));
    L.push(r.klass.name + '（' + r.subject.name + '）');
    L.push('');

    if (r.today.length) {
      L.push('▍今天上到的內容');
      r.today.forEach(function (t) {
        L.push('・' + t.point.name);
        if (t.point.hint) L.push('　　' + t.point.hint);
      });
      L.push('');

      L.push('▍' + who + '今天的狀況');
      r.today.forEach(function (t) {
        var m = MARK[t.status];
        if (!m) return;
        L.push(m + ' ' + t.point.name + '　' + VERDICT[t.status]);
      });
      L.push('');
    }

    L.push('▍這一科目前的進度');
    L.push('已經教到 ' + r.summary.taught + '／' + r.summary.total + ' 個知識點，' +
           '其中 ' + r.summary.counts.mastered + ' 個已經穩了。');
    L.push('教過的部分掌握率 ' + r.summary.mastery + '%。');
    L.push('');

    if (r.weak.length || r.practicing.length) {
      L.push('▍回家可以這樣陪');
      r.weak.forEach(function (p) {
        L.push('・' + p.name + '（需補強）');
        if (p.hint) L.push('　　要練到：' + p.hint);
        L.push('　　建議把' + (p.isToday ? '今天' : '這個單元') +
               '的課堂例題重做一次，不懂的地方圈起來帶回來問。');
      });
      r.practicing.forEach(function (p) {
        L.push('・' + p.name + '（練習中）');
        L.push('　　今天方向抓到了，再做兩三題就會順，不需要加量。');
      });
      L.push('');
    } else if (r.today.length) {
      L.push('▍回家可以這樣陪');
      L.push('今天的內容都掌握得不錯，陪孩子把今天的題目再看過一次就可以了。');
      L.push('');
    }

    if (r.note) {
      L.push('▍老師補充');
      L.push(r.note);
      L.push('');
    }

    L.push('—— 夫子一對一　' + (r.branchName ? r.branchName + '　' : '') + r.teacherName);
    return L.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };
})(window.CKM);
