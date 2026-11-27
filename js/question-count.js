/* question-count.js: 出題数の選択(Question_Count_Option)の検証・決定・保存。
 * 純粋ロジック(isValidOption / resolveSelectedCount)と、
 * storage.js 経由の入出力(load / save)で構成する。
 * storage.js は呼び出し時に遅延解決する(読み込み順やテスト時の差し替えに対応)。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.QuizApp = root.QuizApp || {};
    root.QuizApp.questionCount = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
  'use strict';

  /** localStorage のキー */
  var STORAGE_KEY = 'aws-quiz-app:question-count:v1';

  /** 保存形式のバージョン */
  var VERSION = 1;

  /** 出題数の選択肢 */
  var OPTIONS = ['5', '10', 'all'];

  /** 既定の選択肢 */
  var DEFAULT_OPTION = 'all';

  // storage.js を遅延解決する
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

  /** 値が有効な Question_Count_Option か判定する */
  function isValidOption(v) {
    return typeof v === 'string' && OPTIONS.indexOf(v) !== -1;
  }

  /** Selected_Count を決定する。不正な option は全件扱いにする */
  function resolveSelectedCount(option, availableCount) {
    var total = (typeof availableCount === 'number' && isFinite(availableCount) && availableCount > 0)
      ? Math.floor(availableCount)
      : 0;
    if (option === '5') return Math.min(5, total);
    if (option === '10') return Math.min(10, total);
    return total;
  }

  /** 保存済みの選択を読み込む。失敗・未保存・不正値は既定値。例外は投げない */
  function load() {
    try {
      var storage = getStorage();
      if (!storage) return { option: DEFAULT_OPTION };
      var res = storage.read(STORAGE_KEY);
      if (!res || !res.ok || typeof res.value !== 'string') return { option: DEFAULT_OPTION };
      var data = JSON.parse(res.value);
      if (data === null || typeof data !== 'object' || Array.isArray(data)) return { option: DEFAULT_OPTION };
      if (data.version !== VERSION || !isValidOption(data.option)) return { option: DEFAULT_OPTION };
      return { option: data.option };
    } catch (e) {
      return { option: DEFAULT_OPTION };
    }
  }

  /** 選択を保存する。無効な option は保存しない。例外は投げない */
  function save(option) {
    try {
      if (!isValidOption(option)) return { ok: false };
      var storage = getStorage();
      if (!storage) return { ok: false };
      var res = storage.write(STORAGE_KEY, JSON.stringify({ version: VERSION, option: option }));
      return { ok: !!(res && res.ok) };
    } catch (e) {
      return { ok: false };
    }
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    OPTIONS: OPTIONS,
    DEFAULT_OPTION: DEFAULT_OPTION,
    isValidOption: isValidOption,
    resolveSelectedCount: resolveSelectedCount,
    load: load,
    save: save
  };
});
