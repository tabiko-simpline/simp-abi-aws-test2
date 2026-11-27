/* progress.js: 途中保存(Progress_Snapshot)の生成・直列化・検証・復元。
 * 純粋ロジック(toSnapshot / serialize / parseAndValidate / restoreSession)と、
 * storage.js 経由の入出力(load / save / clear)で構成する。
 * DOM に依存せず、window.QuizApp.progress と module.exports の両方に公開する(UMD 風)。
 * 保存形式の currentIndex は SessionState と同じ 0 始まり(UI 表示時に +1 する)。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.QuizApp = root.QuizApp || {};
    root.QuizApp.progress = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
  'use strict';

  /** localStorage のキー(履歴・出題数とは別キー) */
  var STORAGE_KEY = 'aws-quiz-app:progress:v1';

  /** 保存形式のバージョン */
  var VERSION = 1;

  var KINDS = ['normal', 'review'];
  var DIFFICULTIES = ['beginner', 'basic', 'intermediate'];

  function isInt(v) {
    return typeof v === 'number' && isFinite(v) && Math.floor(v) === v;
  }

  function fail(reason) {
    return { ok: false, reason: reason };
  }

  /** SessionState から Progress_Snapshot を作る。問題文・選択肢テキスト・解説は含めない */
  function toSnapshot(state, now) {
    var date = now === undefined ? new Date() : now;
    var questions = state.questions || [];
    var answers = state.answers || [];
    return {
      version: VERSION,
      kind: state.kind,
      difficulty: state.difficulty,
      selectedCount: questions.length,
      questionIds: questions.map(function (q) { return q.id; }),
      choiceOrders: questions.map(function (q) {
        return q.choices.map(function (c) { return c.originalIndex; });
      }),
      answers: answers.map(function (a) {
        return a === null || a === undefined
          ? null
          : { selectedDisplayIndex: a.selectedDisplayIndex, isCorrect: a.isCorrect };
      }),
      currentIndex: state.currentIndex,
      correctCount: state.correctCount,
      savedAt: date.toISOString()
    };
  }

  /** Snapshot を保存用 JSON 文字列にする。キー順は固定する */
  function serialize(snapshot) {
    return JSON.stringify({
      version: snapshot.version,
      kind: snapshot.kind,
      difficulty: snapshot.difficulty,
      selectedCount: snapshot.selectedCount,
      questionIds: snapshot.questionIds,
      choiceOrders: snapshot.choiceOrders,
      answers: (snapshot.answers || []).map(function (a) {
        return a === null || a === undefined
          ? null
          : { selectedDisplayIndex: a.selectedDisplayIndex, isCorrect: a.isCorrect };
      }),
      currentIndex: snapshot.currentIndex,
      correctCount: snapshot.correctCount,
      savedAt: snapshot.savedAt
    });
  }

  /** order が 0..len-1 の順列か */
  function isPermutation(order, len) {
    if (!Array.isArray(order) || order.length !== len) return false;
    var seen = [];
    for (var i = 0; i < len; i++) seen.push(false);
    for (var j = 0; j < order.length; j++) {
      var v = order[j];
      if (!isInt(v) || v < 0 || v >= len || seen[v]) return false;
      seen[v] = true;
    }
    return true;
  }

  /**
   * JSON 文字列を解析して検証する。例外は投げない。
   * @returns {{ok:true,snapshot:Object}|{ok:false,reason:string}}
   */
  function parseAndValidate(text, bank) {
    try {
      if (typeof text !== 'string') return fail('文字列ではありません');
      var data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        return fail('JSON として解析できません');
      }
      if (data === null || typeof data !== 'object' || Array.isArray(data)) {
        return fail('オブジェクトではありません');
      }
      // 1. バージョン
      if (data.version !== VERSION) return fail('未対応のバージョンです');
      // 2. 種別・難易度
      if (KINDS.indexOf(data.kind) === -1) return fail('Session 種別が不正です');
      if (DIFFICULTIES.indexOf(data.difficulty) === -1) return fail('難易度が不正です');
      // 3. 問題 ID
      var ids = data.questionIds;
      if (!Array.isArray(ids) || ids.length < 1) return fail('questionIds が不正です');
      var byId = {};
      (Array.isArray(bank) ? bank : []).forEach(function (q) {
        if (q && typeof q.id === 'string' && !Object.prototype.hasOwnProperty.call(byId, q.id)) {
          byId[q.id] = q;
        }
      });
      var seenIds = {};
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i];
        if (typeof id !== 'string') return fail('問題 ID が文字列ではありません');
        if (!Object.prototype.hasOwnProperty.call(byId, id)) return fail('存在しない問題 ID です');
        if (byId[id].difficulty !== data.difficulty) return fail('難易度に属さない問題 ID です');
        if (Object.prototype.hasOwnProperty.call(seenIds, id)) return fail('問題 ID が重複しています');
        seenIds[id] = true;
      }
      var n = ids.length;
      // 4. 選択肢の表示順
      if (!Array.isArray(data.choiceOrders) || data.choiceOrders.length !== n) {
        return fail('choiceOrders の件数が不正です');
      }
      for (var k = 0; k < n; k++) {
        var choices = byId[ids[k]].choices;
        if (!Array.isArray(choices) || !isPermutation(data.choiceOrders[k], choices.length)) {
          return fail('選択肢の表示順が不正です');
        }
      }
      // 5. 現在位置(0 始まり)
      var cur = data.currentIndex;
      if (!isInt(cur) || cur < 0 || cur >= n) return fail('currentIndex が範囲外です');
      // 6. 解答状況
      if (!Array.isArray(data.answers) || data.answers.length !== n) {
        return fail('answers の件数が不正です');
      }
      var answers = [];
      for (var a = 0; a < n; a++) {
        var ans = data.answers[a];
        if (ans === null) {
          answers.push(null);
          continue;
        }
        if (ans === undefined || typeof ans !== 'object' || Array.isArray(ans)) {
          return fail('解答の形式が不正です');
        }
        if (!isInt(ans.selectedDisplayIndex) ||
            ans.selectedDisplayIndex < 0 ||
            ans.selectedDisplayIndex >= data.choiceOrders[a].length) {
          return fail('選択位置が範囲外です');
        }
        if (typeof ans.isCorrect !== 'boolean') return fail('isCorrect が不正です');
        answers.push({ selectedDisplayIndex: ans.selectedDisplayIndex, isCorrect: ans.isCorrect });
      }
      // 7. 現在より前はすべて解答済み / 8. 現在より後はすべて未解答
      for (var p = 0; p < cur; p++) {
        if (answers[p] === null) return fail('現在より前に未解答の問題があります');
      }
      for (var s = cur + 1; s < n; s++) {
        if (answers[s] !== null) return fail('現在より後に解答済みの問題があります');
      }
      // 9. 出題数
      if (data.selectedCount !== n) return fail('selectedCount が問題数と一致しません');
      // 補助項目
      if (!isInt(data.correctCount) || data.correctCount < 0 || data.correctCount > n) {
        return fail('correctCount が不正です');
      }
      if (typeof data.savedAt !== 'string' || isNaN(Date.parse(data.savedAt))) {
        return fail('savedAt が不正です');
      }

      return {
        ok: true,
        snapshot: {
          version: VERSION,
          kind: data.kind,
          difficulty: data.difficulty,
          selectedCount: data.selectedCount,
          questionIds: ids.slice(),
          choiceOrders: data.choiceOrders.map(function (o) { return o.slice(); }),
          answers: answers,
          currentIndex: cur,
          correctCount: data.correctCount,
          savedAt: data.savedAt
        }
      };
    } catch (e) {
      return fail('検証中に予期しないエラーが発生しました');
    }
  }

  /**
   * 検証済み Snapshot から SessionState を復元する。乱数は使わない。
   * correctCount は保存値を信用せず answers から再計算する。
   */
  function restoreSession(snapshot, bank) {
    try {
      var byId = {};
      (Array.isArray(bank) ? bank : []).forEach(function (q) {
        if (q && !Object.prototype.hasOwnProperty.call(byId, q.id)) byId[q.id] = q;
      });
      var questions = [];
      for (var i = 0; i < snapshot.questionIds.length; i++) {
        var q = byId[snapshot.questionIds[i]];
        if (!q) return { error: '保存された問題が見つかりません。' };
        var order = snapshot.choiceOrders[i];
        var choices = [];
        var answerDisplayIndex = 0;
        for (var j = 0; j < order.length; j++) {
          var text = q.choices[order[j]];
          if (text === undefined) return { error: '保存された選択肢の順序が不正です。' };
          choices.push({ text: text, originalIndex: order[j] });
          if (order[j] === q.answerIndex) answerDisplayIndex = j;
        }
        questions.push({
          id: q.id,
          text: q.text,
          choices: choices,
          answerIndex: q.answerIndex,
          answerDisplayIndex: answerDisplayIndex,
          explanation: q.explanation
        });
      }
      var answers = snapshot.answers.map(function (a) {
        return a === null ? null : { selectedDisplayIndex: a.selectedDisplayIndex, isCorrect: a.isCorrect };
      });
      var correctCount = answers.filter(function (a) { return a !== null && a.isCorrect === true; }).length;
      return {
        kind: snapshot.kind,
        difficulty: snapshot.difficulty,
        questions: questions,
        currentIndex: snapshot.currentIndex,
        answers: answers,
        correctCount: correctCount,
        finished: false
      };
    } catch (e) {
      return { error: '進捗を復元できませんでした。' };
    }
  }

  // storage.js を遅延解決する(読み込み順やテスト時の差し替えに対応)
  function getStorage() {
    if (root && root.QuizApp && root.QuizApp.storage) {
      return root.QuizApp.storage;
    }
    if (typeof require === 'function') {
      try {
        return require('./storage');
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  var UNAVAILABLE = 'storage is not available';

  /**
   * 保存済みの進捗を読み込む。例外は投げない。
   * status: "ok"(復元可能)/ "none"(保存なし)/ "invalid"(検証失敗。ストアは破棄済み)/ "unavailable"(読み取り不可)
   */
  function load(bank) {
    try {
      var storage = getStorage();
      if (!storage) return { status: 'unavailable', snapshot: null };
      var res = storage.read(STORAGE_KEY);
      if (!res || !res.ok) return { status: 'unavailable', snapshot: null };
      if (res.value === null || res.value === undefined) return { status: 'none', snapshot: null };
      var parsed = parseAndValidate(res.value, bank);
      if (parsed.ok) return { status: 'ok', snapshot: parsed.snapshot };
      // 検証失敗: 破損データを破棄する(削除失敗でも状態は invalid のまま返す)
      try {
        storage.remove(STORAGE_KEY);
      } catch (e) { /* 無視 */ }
      return { status: 'invalid', snapshot: null };
    } catch (e) {
      return { status: 'unavailable', snapshot: null };
    }
  }

  /** 進捗を保存する。終了済みの state は何もしない。例外は投げない */
  function save(state) {
    try {
      if (!state || state.finished === true) return { ok: true };
      var storage = getStorage();
      if (!storage) return { ok: false, error: UNAVAILABLE };
      var res = storage.write(STORAGE_KEY, serialize(toSnapshot(state)));
      if (res && res.ok) return { ok: true };
      return { ok: false, error: (res && res.error) || 'storage error' };
    } catch (e) {
      return { ok: false, error: (e && e.message) || 'storage error' };
    }
  }

  /** 保存済みの進捗を削除する。例外は投げない */
  function clear() {
    try {
      var storage = getStorage();
      if (!storage) return { ok: false, error: UNAVAILABLE };
      var res = storage.remove(STORAGE_KEY);
      if (res && res.ok) return { ok: true };
      return { ok: false, error: (res && res.error) || 'storage error' };
    } catch (e) {
      return { ok: false, error: (e && e.message) || 'storage error' };
    }
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    VERSION: VERSION,
    toSnapshot: toSnapshot,
    serialize: serialize,
    parseAndValidate: parseAndValidate,
    restoreSession: restoreSession,
    load: load,
    save: save,
    clear: clear
  };
});
