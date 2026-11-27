/**
 * top-screen.js
 * Top 画面(難易度カード・履歴・エラー表示)の描画。
 * 要件: 1.6, 3.1, 3.2, 3.5, 8.2〜8.5, 8.8, 8.10, 9.13, 9.14
 * ブラウザでは window.QuizApp.topScreen、Node(テスト)では module.exports で公開する。
 * 文字列はすべて textContent で設定する(innerHTML には値を渡さない)。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.QuizApp = root.QuizApp || {};
    root.QuizApp.topScreen = api;
  }
})(typeof window !== "undefined" ? window : undefined, function () {
  "use strict";

  /** 難易度の定義(名称・説明は design.md の表のとおり) */
  var DIFFICULTIES = [
    {
      id: "beginner",
      name: "AWS初心者",
      description: "クラウドの基本概念と、主要な AWS サービスの役割を学びます。",
    },
    {
      id: "basic",
      name: "基礎だけわかる初級者",
      description: "EC2・S3・VPC・IAM などの基本操作と設計の入り口を学びます。",
    },
    {
      id: "intermediate",
      name: "中級エンジニア向け",
      description:
        "可用性・セキュリティ設計、コスト最適化、サーバーレス連携を実務レベルで学びます。",
    },
  ];

  var LOAD_FAILED_MESSAGE =
    "必要なファイルの読み込みに失敗しました。ページを再読み込みしてください。";
  var CONFIRM_MESSAGE = "履歴をすべて削除します。よろしいですか?";

  /** 難易度 ID から表示名を返す(未知の ID はそのまま返す) */
  function difficultyName(id) {
    for (var i = 0; i < DIFFICULTIES.length; i++) {
      if (DIFFICULTIES[i].id === id) return DIFFICULTIES[i].name;
    }
    return String(id);
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  /**
   * ISO 8601 文字列をローカル時刻の「YYYY/MM/DD HH:mm」に整形する。
   * 解析できない値は空文字を返す。
   */
  function formatDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return (
      d.getFullYear() + "/" + pad2(d.getMonth() + 1) + "/" + pad2(d.getDate()) +
      " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes())
    );
  }

  /** 要素を作成してテキストを設定する */
  function el(doc, tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** 子要素をすべて取り除く */
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  /** 出題数の選択肢(値とラベル) */
  var COUNT_OPTIONS = [
    { value: "5", label: "5問" },
    { value: "10", label: "10問" },
    { value: "all", label: "全問(30問)" },
  ];
  var DEFAULT_COUNT_OPTION = "all";
  var DISCARD_CONFIRM_MESSAGE =
    "保存中の進捗を破棄して新しく始めます。よろしいですか?";

  /** Session 種別の表示名 */
  function kindName(kind) {
    return kind === "review" ? "復習" : "通常";
  }

  /**
   * 再開時の問題番号(1 始まり)を返す。
   * currentNumber(1 始まり)があればそれを使い、なければ 0 始まりの currentIndex に +1 する。
   */
  function resumeNumber(snap) {
    if (typeof snap.currentNumber === "number") return snap.currentNumber;
    if (typeof snap.currentIndex === "number") return snap.currentIndex + 1;
    return 1;
  }

  /** 指定 ID の領域を取得する。なければ難易度リストの直前に作成する */
  function ensureArea(doc, id, className) {
    var area = doc.getElementById(id);
    if (area) return area;
    var list = doc.getElementById("difficulty-list");
    if (!list || !list.parentNode) return null;
    area = doc.createElement("div");
    area.id = id;
    if (className) area.className = className;
    list.parentNode.insertBefore(area, list);
    return area;
  }

  /** 出題数セレクタ(ネイティブのラジオボタン)を描画する */
  function buildCountSelector(doc, opts, handlers) {
    var area = ensureArea(doc, "question-count-area", "question-count");
    if (!area) return;
    clear(area);

    var selected = opts.questionCountOption;
    var valid = COUNT_OPTIONS.some(function (o) { return o.value === selected; });
    if (!valid) selected = DEFAULT_COUNT_OPTION;

    var fieldset = el(doc, "fieldset", "question-count__group");
    fieldset.appendChild(el(doc, "legend", "question-count__legend", "出題数"));

    COUNT_OPTIONS.forEach(function (o) {
      var id = "question-count-" + o.value;
      var label = el(doc, "label", "question-count__option");
      label.setAttribute("for", id);

      var input = el(doc, "input", "question-count__input");
      input.type = "radio";
      input.name = "question-count";
      input.id = id;
      input.value = o.value;
      input.checked = o.value === selected;
      input.addEventListener("change", function () {
        if (input.checked && handlers.onSelectCount) handlers.onSelectCount(o.value);
      });

      label.appendChild(input);
      label.appendChild(el(doc, "span", "", o.label));
      fieldset.appendChild(label);
    });
    area.appendChild(fieldset);
  }

  /** 再開の案内を描画する(未完了の進捗がなければ空にする) */
  function buildResumePrompt(doc, opts, handlers) {
    var area = ensureArea(doc, "resume-area", "resume-prompt");
    if (!area) return;
    clear(area);
    var snap = opts.unfinishedSnapshot;
    if (!snap) return;

    var n = resumeNumber(snap);
    var resumeButton = el(doc, "button", "button", "前回の続きから再開する(第 " + n + " 問目〜)");
    resumeButton.type = "button";
    resumeButton.addEventListener("click", function () {
      if (handlers.onResume) handlers.onResume();
    });
    area.appendChild(resumeButton);

    var info = el(doc, "ul", "resume-prompt__info");
    info.appendChild(el(doc, "li", "", "難易度: " + difficultyName(snap.difficulty)));
    info.appendChild(el(doc, "li", "", "種別: " + kindName(snap.kind)));
    info.appendChild(el(doc, "li", "", "出題数: " + snap.selectedCount + " 問"));
    info.appendChild(el(doc, "li", "", "現在の正答数: " + snap.correctCount + " 問"));
    area.appendChild(info);

    var startOver = el(doc, "button", "button button--secondary", "最初から始める");
    startOver.type = "button";
    startOver.addEventListener("click", function () {
      if (handlers.onStartOver) handlers.onStartOver();
    });
    area.appendChild(startOver);
  }

  /** 難易度カード 1 枚を組み立てる */
  function buildCard(doc, def, summary, canStart, onStart, hasUnfinished, confirmFn) {
    var card = el(doc, "article", "card");
    card.appendChild(el(doc, "h2", "card__title", def.name));
    card.appendChild(el(doc, "p", "card__text", def.description));

    if (summary && summary.latest) {
      var latest = summary.latest;
      var list = el(doc, "ul", "card__stats");
      list.appendChild(
        el(doc, "li", "", "前回: " + latest.correct + " / " + latest.total +
          " 問(" + latest.percent + "%)")
      );
      list.appendChild(el(doc, "li", "", "最高正答率: " + summary.bestPercent + "%"));
      list.appendChild(el(doc, "li", "", "挑戦回数: " + summary.attempts + " 回"));
      card.appendChild(list);
    } else {
      card.appendChild(el(doc, "p", "muted", "未挑戦"));
    }

    var button = el(doc, "button", "button", "開始");
    button.type = "button";
    button.setAttribute("aria-label", def.name + "を開始");
    if (!canStart) {
      button.disabled = true;
    } else {
      button.addEventListener("click", function () {
        // 未完了の進捗がある場合は破棄の確認を挟む(承認時のみ開始。要件 4.14〜4.16)
        if (hasUnfinished && !confirmFn(DISCARD_CONFIRM_MESSAGE)) return;
        if (onStart) onStart(def.id);
      });
    }
    card.appendChild(button);
    return card;
  }

  /** 履歴エリアを組み立てる */
  function buildHistory(doc, opts, handlers, confirmFn) {
    var area = doc.getElementById("history-area");
    if (!area) return;
    clear(area);

    area.appendChild(el(doc, "h2", "", "直近の履歴"));

    if (opts.historyStatus === "unavailable") {
      area.appendChild(el(doc, "p", "muted", "履歴を利用できません"));
      return;
    }

    var recent = Array.isArray(opts.recent) ? opts.recent.slice(0, 10) : [];
    if (recent.length === 0) {
      area.appendChild(el(doc, "p", "muted", "履歴はまだありません。"));
      return;
    }

    var list = el(doc, "ul", "history-list");
    list.style.listStyle = "none";
    list.style.padding = "0";
    recent.forEach(function (r) {
      var text =
        difficultyName(r.difficulty) + " / " + formatDateTime(r.playedAt) +
        " / " + r.correct + " / " + r.total + " 問(" + r.percent + "%)";
      list.appendChild(el(doc, "li", "history-item", text));
    });
    area.appendChild(list);

    var clearButton = el(doc, "button", "button button--secondary", "履歴を削除");
    clearButton.type = "button";
    clearButton.addEventListener("click", function () {
      // 承認時のみ削除を実行し、キャンセル時は何もしない(要件 8.10)
      if (confirmFn(CONFIRM_MESSAGE) && handlers.onClearHistory) {
        handlers.onClearHistory();
      }
    });
    area.appendChild(clearButton);
  }

  /** エラー表示領域を更新する(なければ空にする) */
  function buildAlert(doc, opts) {
    var alertEl = doc.getElementById("app-alert");
    if (!alertEl) return;
    clear(alertEl);
    var messages = Array.isArray(opts.errors) ? opts.errors.slice() : [];
    if (opts.loadFailed && messages.length === 0) messages.push(LOAD_FAILED_MESSAGE);
    messages.forEach(function (m) {
      alertEl.appendChild(el(doc, "p", "", m));
    });
  }

  /**
   * Top 画面を描画する。再描画しても重複しないよう毎回作り直す。
   * @param {object} opts 仕様は呼び出し側(main.js)との契約に従う
   */
  function render(opts) {
    opts = opts || {};
    var doc = opts.doc || (typeof document !== "undefined" ? document : null);
    if (!doc) return;
    var handlers = opts.handlers || {};
    var confirmFn =
      opts.confirmFn ||
      function (message) {
        return typeof window !== "undefined" ? window.confirm(message) : false;
      };
    var startable = opts.startable || {};
    var summaries = opts.summaries || {};

    var hasUnfinished = !!opts.unfinishedSnapshot;
    var listEl = doc.getElementById("difficulty-list");
    if (listEl) {
      // セレクタと再開の案内は難易度リストの直前に配置する
      buildCountSelector(doc, opts, handlers);
      buildResumePrompt(doc, opts, handlers);
      clear(listEl);
      DIFFICULTIES.forEach(function (def) {
        var canStart = startable[def.id] === true && !opts.loadFailed;
        listEl.appendChild(
          buildCard(
            doc, def, summaries[def.id] || null, canStart, handlers.onStart,
            hasUnfinished, confirmFn
          )
        );
      });
    }

    buildHistory(doc, opts, handlers, confirmFn);
    buildAlert(doc, opts);
  }

  return {
    DIFFICULTIES: DIFFICULTIES,
    render: render,
    formatDateTime: formatDateTime,
  };
});
