/* 知識點表的清單與載入器 */
window.CKM = window.CKM || {};
window.CKM_CURRICULUM = window.CKM_CURRICULUM || {};

(function (CKM) {
  'use strict';

  // 顯示順序就是這個順序
  CKM.SUBJECTS = [
    { id: 'jh-math',    name: '國中數學', level: 'junior' },
    { id: 'jh-bio',     name: '國中生物', level: 'junior' },
    { id: 'jh-science', name: '國中理化', level: 'junior' },
    { id: 'jh-english', name: '國中英文', level: 'junior' },
    { id: 'sh-math1',   name: '高一數學', level: 'senior' },
    { id: 'sh-math2a',  name: '高二數A',  level: 'senior' },
    { id: 'sh-math2b',  name: '高二數B',  level: 'senior' },
    { id: 'sh-math3a',  name: '高三數甲', level: 'senior' },
    { id: 'sh-phy1',    name: '高一物理', level: 'senior' },
    { id: 'sh-phy2',    name: '高二物理', level: 'senior' },
    { id: 'sh-phy3',    name: '高三物理', level: 'senior' },
    { id: 'sh-chem1',   name: '高一化學', level: 'senior' },
    { id: 'sh-chem2',   name: '高二化學', level: 'senior' },
    { id: 'sh-chem3',   name: '高三化學', level: 'senior' },
    { id: 'sh-english', name: '高中英文', level: 'senior' }
  ];

  function loadScript(src) {
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(true); };
      s.onerror = function () {
        console.warn('[CKM] 載入失敗：' + src);
        resolve(false);
      };
      document.head.appendChild(s);
    });
  }

  var base = (function () {
    var self = document.currentScript;
    return self ? self.src.replace(/index\.js(\?.*)?$/, '') : 'assets/js/curriculum/';
  })();

  // 所有頁面都 `CKM.ready.then(...)` 之後才開始跑
  CKM.ready = Promise.all(CKM.SUBJECTS.map(function (s) {
    return loadScript(base + s.id + '.js');
  })).then(function () {
    // 以實際載到的檔案為準，缺檔的科目不顯示在選單裡
    CKM.SUBJECTS = CKM.SUBJECTS.filter(function (s) {
      return !!window.CKM_CURRICULUM[s.id];
    });
    return CKM.SUBJECTS;
  });
})(window.CKM);
