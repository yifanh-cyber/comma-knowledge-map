/* 試用模式的假資料：沒接 Google 試算表時，老師仍可完整走一遍流程 */
window.CKM = window.CKM || {};

(function (CKM) {
  'use strict';

  var BRANCHES = [
    { id: 'santian', name: '大園參天校' },
    { id: 'fangzhou', name: '園中方舟校' },
    { id: 'xuri', name: '青埔旭日校' },
    { id: 'shengda', name: '青埔升大校' },
    { id: 'xinmengxiang', name: '中壢心夢想校' }
  ];

  var TEACHERS = [
    { id: 't-chen', name: '陳老師', branchId: 'santian' },
    { id: 't-lin', name: '林老師', branchId: 'santian' },
    { id: 't-wang', name: '王老師', branchId: 'fangzhou' },
    { id: 't-huang', name: '黃老師', branchId: 'xuri' }
  ];

  // 一對四家教：老師自己的固定時段，每個時段 2～4 位學生
  var SLOTS = [
    { id: 'sl-chen-1', name: '週二 19:00–21:00', teacherId: 't-chen',  branchId: 'santian',  weekday: 2 },
    { id: 'sl-chen-2', name: '週四 19:00–21:00', teacherId: 't-chen',  branchId: 'santian',  weekday: 4 },
    { id: 'sl-chen-3', name: '週六 10:00–12:00', teacherId: 't-chen',  branchId: 'santian',  weekday: 6 },
    { id: 'sl-lin-1',  name: '週一 17:30–19:30', teacherId: 't-lin',   branchId: 'santian',  weekday: 1 },
    { id: 'sl-lin-2',  name: '週三 19:00–21:00', teacherId: 't-lin',   branchId: 'santian',  weekday: 3 },
    { id: 'sl-lin-3',  name: '週日 14:00–16:00', teacherId: 't-lin',   branchId: 'santian',  weekday: 0 },
    { id: 'sl-wang-1', name: '週二 17:30–19:30', teacherId: 't-wang',  branchId: 'fangzhou', weekday: 2 },
    { id: 'sl-wang-2', name: '週五 19:00–21:00', teacherId: 't-wang',  branchId: 'fangzhou', weekday: 5 },
    { id: 'sl-huang-1', name: '週四 17:30–19:30', teacherId: 't-huang', branchId: 'xuri',    weekday: 4 },
    { id: 'sl-huang-2', name: '週五 19:00–21:00', teacherId: 't-huang', branchId: 'xuri',    weekday: 5 },
    { id: 'sl-huang-3', name: '週六 13:30–15:30', teacherId: 't-huang', branchId: 'xuri',    weekday: 6 }
  ];

  // 年級決定這個孩子可能補哪幾科
  var SUBJECT_POOL = {
    '國一': ['jh-math', 'jh-bio', 'jh-english'],
    '國二': ['jh-math', 'jh-science', 'jh-english'],
    '國三': ['jh-math', 'jh-science', 'jh-english'],
    '高一': ['sh-math1', 'sh-phy1', 'sh-chem1', 'sh-english'],
    '高二': ['sh-math2a', 'sh-math2b', 'sh-phy2', 'sh-chem2', 'sh-english'],
    '高三': ['sh-math3a', 'sh-phy3', 'sh-chem3', 'sh-english']
  };
  var GRADES = ['國一', '國二', '國三', '高一', '高二', '高三'];

  var SCHOOLS = {
    '國一': ['大園國中', '青埔國中', '內壢國中'],
    '國二': ['大園國中', '青埔國中', '新明國中'],
    '國三': ['大園國中', '青埔國中', '過嶺國中'],
    '高一': ['武陵高中', '中大壢中', '南崁高中'],
    '高二': ['武陵高中', '內壢高中', '永豐高中'],
    '高三': ['武陵高中', '中大壢中', '陽明高中']
  };

  var SURNAMES = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴徐'.split('');
  var GIVEN = ['宥辰', '品妍', '承恩', '語彤', '柏睿', '芸熙', '子軒', '詩涵', '睿軒', '若晴',
               '家瑋', '思妤', '祐寧', '苡安', '冠霖', '沛恩', '彥廷', '歆語', '俊傑', '可昀',
               '昱宏', '采潔', '哲瑋', '欣妍'];

  // 固定種子的亂數，讓每次重置試用資料看到的都一樣
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  CKM.demoSeed = function () {
    var rand = rng(20261225);
    var students = [];
    var roster = [];
    var marks = {};
    var nameSeq = 0;

    TEACHERS.forEach(function (teacher) {
      var slots = SLOTS.filter(function (s) { return s.teacherId === teacher.id; });
      var pool = [];

      // 這位老師自己的學生名單，比時段坐得下的人數多一些，才有「從名單加人」可挑
      var count = slots.length * 3 + 3;
      for (var i = 0; i < count; i++) {
        var grade = GRADES[Math.floor(rand() * GRADES.length)];
        var subjects = SUBJECT_POOL[grade].slice();
        // 多數學生一科，約三成兩科
        var howMany = rand() < 0.32 ? 2 : 1;
        var picked = [];
        for (var k = 0; k < howMany && subjects.length; k++) {
          picked.push(subjects.splice(Math.floor(rand() * subjects.length), 1)[0]);
        }

        var name = SURNAMES[Math.floor(rand() * SURNAMES.length)] +
                   GIVEN[(nameSeq++) % GIVEN.length];
        var sid = teacher.id + '-s' + (i + 1);
        var schools = SCHOOLS[grade];

        students.push({
          id: sid,
          name: name,
          grade: grade,
          school: schools[Math.floor(rand() * schools.length)],
          teacherId: teacher.id,
          branchId: teacher.branchId,
          guardian: name + '的家長',
          subjectIds: picked
        });
        pool.push(sid);

        // 每一科各自的進度與底子，報告才看得出差異
        var m = {};
        picked.forEach(function (subjectId) {
          var points = CKM.curriculum.points(subjectId);
          var progress = 0.25 + rand() * 0.45;
          var ability = 0.35 + rand() * 0.5;
          var taught = Math.floor(points.length * progress);
          for (var p = 0; p < taught; p++) {
            var roll = rand();
            m[points[p].id] = roll < ability ? 'mastered'
                            : roll < ability + 0.3 ? 'practicing' : 'weak';
          }
        });
        marks[sid] = m;
      }

      // 把學生排進時段，每段 2～4 位，刻意留幾位不在任何時段
      var cursor = 0;
      slots.forEach(function (slot) {
        var size = 2 + Math.floor(rand() * 3);
        for (var j = 0; j < size && cursor < pool.length; j++) {
          roster.push({ slotId: slot.id, studentId: pool[cursor] });
          cursor += 1;
        }
      });
    });

    return {
      branches: BRANCHES,
      teachers: TEACHERS,
      slots: SLOTS,
      students: students,
      roster: roster,
      marks: marks,
      lessons: [],
      reports: []
    };
  };
})(window.CKM);
