# Implementation Plan: 出題数の選択と途中保存・再開 (quiz-count-and-resume)

## Overview

既存の AWS クイズアプリ(静的 HTML/JS、classic script、UMD 風公開)に、出題数の選択と途中保存・再開を追加する。実装言語は既存コードに合わせて JavaScript とする。テストは既存の構成に合わせ、`tests/unit/*.test.js` と `tests/property/*.property.test.js`(Vitest + fast-check、`numRuns: 100` 以上、`createRequire` で各モジュールを読み込む)に追加する。

実装は次の順に進める。
1. `session.js` の `createSession` に出題数引数を追加する。
2. 新規モジュール `js/question-count.js` と `js/progress.js` を実装する。
3. `top-screen.js` に Question_Count_Selector と Resume_Prompt を追加する。
4. `index.html` の読み込みと `main.js` の配線を行う。

## Tasks

- [x] 1. session.js に出題数引数を追加する
  - [x] 1.1 `createSession(bank, difficulty, count, rng)` に `count` 引数を追加する
    - `js/session.js` を変更する。`count` が正の整数かつ有効件数未満なら、シャッフル後の先頭から `count` 件を採用する。
    - `count` が `undefined`、有効件数以上、0 以下、非整数、非数値の場合は全件出題にする(後方互換)。
    - `createReviewSession` は変更しない。
    - 既存の呼び出し元で第 3 引数に `rng` を渡している箇所があれば、新シグネチャに合わせて修正する。既存テスト(`tests/property/session-*.property.test.js`、`tests/unit/*.test.js`)が引き続き通ることを確認する。
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.11_

  - [ ]* 1.2 通常 Session の出題数と重複なし出題のプロパティテストを書く
    - `tests/property/session-count.property.test.js` を新規作成する。
    - **Property 3: 通常 Session の出題数と重複なし出題**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**

- [x] 2. 出題数選択モジュール question-count.js を実装する
  - [x] 2.1 `js/question-count.js` を新規作成する
    - `isValidOption`、`resolveSelectedCount`、`load`、`save` を実装する。保存キーは `aws-quiz-app:question-count:v1`、保存形式は `{ "version": 1, "option": "10" }` とする。
    - 既定値は `"all"`。未保存、読み取り失敗、不正値の場合は `"all"` を返し、例外を投げない。無効な option の `save` は保存せず `{ ok: false }` を返す。
    - `storage.js` 経由でのみ localStorage にアクセスし、`window.QuizApp.questionCount` と `module.exports` の両方に公開する。
    - _Requirements: 1.2, 1.5, 1.6, 2.1, 2.4, 2.5, 8.2, 8.4_

  - [ ]* 2.2 出題数選択のラウンドトリップとフォールバックのプロパティテストを書く
    - `tests/property/question-count-roundtrip.property.test.js` を新規作成する。
    - **Property 1: 出題数選択のラウンドトリップとデフォルトへのフォールバック**
    - **Validates: Requirements 1.5, 1.6, 1.2**

  - [ ]* 2.3 Selected_Count 決定ロジックのプロパティテストを書く
    - `tests/property/question-count-resolve.property.test.js` を新規作成する。
    - **Property 2: Selected_Count の決定ロジック**
    - **Validates: Requirements 2.1, 2.4, 2.5**

  - [ ]* 2.4 question-count.js の単体テストを書く
    - `tests/unit/question-count.test.js` を新規作成する。
    - 未保存時に `load()` が `"all"` を返すこと、`save("20")` が `{ ok: false }` を返すこと、書き込み失敗時に例外を投げないことを確認する。
    - _Requirements: 1.2, 1.5, 1.6_

- [x] 3. 進捗保存モジュール progress.js を実装する
  - [x] 3.1 純粋ロジック(`toSnapshot`、`serialize`、`parseAndValidate`、`restoreSession`)を実装する
    - `js/progress.js` を新規作成する。保存キーは `aws-quiz-app:progress:v1`、`version: 1`。
    - `toSnapshot` は問題文・選択肢テキスト・解説を含めず、`questionIds` と `choiceOrders` などのみを保存する。
    - `parseAndValidate` は設計書の検証順序 1〜9 を実装し、例外を投げずに `{ ok, snapshot | reason }` を返す。どんな入力文字列でも例外を投げない。
    - `restoreSession` は `bank` から問題を引き直し、乱数を使わずに `PresentedQuestion` を再構築する。`correctCount` は `answers` から再計算する。
    - `window.QuizApp.progress` と `module.exports` の両方に公開する。
    - _Requirements: 3.4, 3.5, 4.7, 4.8, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.13, 7.1, 7.2, 7.3, 8.4_

  - [x] 3.2 I/O 層(`load`、`save`、`clear`)を実装する
    - `js/progress.js` に追加する。`storage.js` 経由でのみ読み書きする。
    - `load(bank)` は `status: "ok" | "none" | "invalid" | "unavailable"` を返す。`invalid` の場合は内部で Progress_Store をクリアする。
    - `save(state)` は `finished` な state では何もしない。失敗時は `{ ok: false, error }` を返す。
    - `clear()` は失敗時に `{ ok: false, error }` を返す。
    - _Requirements: 3.1, 3.6, 3.7, 3.8, 3.9, 5.1, 5.6, 6.10, 6.11, 8.2_

  - [ ]* 3.3 Progress_Snapshot が問題本文を含まないことのプロパティテストを書く
    - `tests/property/progress-no-content.property.test.js` を新規作成する。
    - **Property 4: Progress_Snapshot は問題本文を含まない**
    - **Validates: Requirements 3.5**

  - [ ]* 3.4 復元時のスコア再計算のプロパティテストを書く
    - `tests/property/progress-restore-score.property.test.js` を新規作成する。
    - **Property 7: 復元時のスコアは解答状況から再計算される**
    - **Validates: Requirements 4.8**

  - [ ]* 3.5 破損 Snapshot の検証失敗のプロパティテストを書く
    - `tests/property/progress-validation.property.test.js` を新規作成する。
    - 有効な Snapshot の検証項目を 1 つだけ壊す mutator を用意し、壊せば失敗、壊さなければ成功することを確認する。検証失敗した Snapshot を `load` した後の `load` が「保存なし」になることも確認する。
    - **Property 8: 破損した Progress_Snapshot の検証失敗とクリア**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10**

  - [ ]* 3.6 保存・復元のラウンドトリップ(Session)のプロパティテストを書く
    - `tests/property/progress-roundtrip-session.property.test.js` を新規作成する。
    - 通常 Session と Review_Session の両方、および複数回の `submitAnswer`/`advance` を経た中間状態を生成して検証する。
    - **Property 9: 保存・復元のラウンドトリップ(中核プロパティ)**
    - **Validates: Requirements 7.4**

  - [ ]* 3.7 Snapshot のラウンドトリップのプロパティテストを書く
    - `tests/property/progress-roundtrip-snapshot.property.test.js` を新規作成する。
    - **Property 10: Progress_Snapshot のラウンドトリップ**
    - **Validates: Requirements 7.5**

  - [ ]* 3.8 パーサの例外安全性のプロパティテストを書く
    - `tests/property/progress-parse-safety.property.test.js` を新規作成する。
    - 任意の文字列、および構造の異なる JSON を入力する。
    - **Property 11: パーサの例外安全性**
    - **Validates: Requirements 6.13, 7.6**

  - [ ]* 3.9 Progress_Store の上書きとクリアのプロパティテストを書く
    - `tests/property/progress-overwrite.property.test.js` を新規作成する。インメモリの storage スタブを使う。
    - **Property 5: Progress_Store は常に最新の 1 件のみを保持する(上書き)**
    - **Validates: Requirements 3.7, 5.1, 5.4, 5.5**

  - [ ]* 3.10 progress.js の単体テストを書く
    - `tests/unit/progress.test.js` を新規作成する。
    - 書き込み失敗時に `save()` が `{ ok: false, error }` を返すこと、読み取り失敗時に `load()` が `status: "unavailable"` で例外を投げないこと、`finished` な state を `save()` しても書き込まれないことを確認する。
    - _Requirements: 3.8, 3.9, 5.6, 6.11_

- [x] 4. Checkpoint - ロジック層の確認
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Top_Screen に Question_Count_Selector と Resume_Prompt を追加する
  - [x] 5.1 `js/ui/top-screen.js` を拡張する
    - `render(opts)` に `questionCountOption`、`unfinishedSnapshot`、`handlers.onSelectCount`、`handlers.onResume`、`handlers.onStartOver` を追加する。
    - Question_Count_Selector はネイティブの `input type="radio"` と `label`(ラベルは「5問」「10問」「全問(30問)」)で実装し、`change` で `onSelectCount` を呼ぶ。
    - Resume_Prompt は `unfinishedSnapshot` が非 null のときのみ表示する。「前回の続きから再開する(第 N 問目〜)」ボタン、Difficulty の表示名・Session 種別・Selected_Count・正答数、「最初から始める」ボタンを含める。
    - Unfinished_Snapshot がある状態で Difficulty の開始ボタンを押したときは、既存の `confirmFn` パターンで破棄確認を行い、承認時のみ `onStart` を呼ぶ。キャンセル時は何も変更しない。
    - 文字列はすべて `textContent` で設定し、`innerHTML` に外部由来の値を渡さない。
    - _Requirements: 1.1, 1.3, 1.4, 1.7, 4.2, 4.3, 4.4, 4.5, 4.12, 4.13, 4.14, 4.15, 4.16, 8.5_

  - [x] 5.2 `css/components.css` に Selector と Resume_Prompt のスタイルを追加する
    - 既存のデザイントークン(`css/tokens.css`)を使い、360px 幅で横スクロールが出ないようにする。フォーカス表示を既存ボタンと揃える。
    - `tests/unit/color-tokens.test.js` が通ることを確認する。
    - _Requirements: 1.3, 4.12, 8.10_

  - [ ]* 5.3 Resume_Prompt の表示内容のプロパティテストを書く
    - `tests/property/top-screen-resume-prompt.property.test.js` を新規作成する。既存の `tests/unit/ui.test.js` が使う DOM 環境(jsdom など)の方式に合わせる。
    - **Property 6: Resume_Prompt の表示内容**
    - **Validates: Requirements 4.2, 4.3, 4.4**

  - [ ]* 5.4 Top_Screen 拡張の単体テストを書く
    - `tests/unit/ui.test.js` に追加する。
    - Selector が 3 択を描画し `change` で `onSelectCount` を呼ぶこと、`unfinishedSnapshot` が `null` のとき Resume_Prompt が描画されないこと、`confirmFn` が `true`/`false` のときの開始ボタンの分岐を確認する。
    - _Requirements: 1.1, 1.3, 4.2, 4.14, 4.15, 4.16_

- [x] 6. index.html に新規スクリプトを追加する
  - [x] 6.1 `index.html` の `<script>` を更新する
    - `js/history.js` の後、`js/ui/focus.js` の前に `js/question-count.js` と `js/progress.js` をこの順で追加する。
    - 既存タグと同じく classic script とし、`onerror` で `window.__loadErrors` に push する。`type="module"` は使わない。
    - _Requirements: 8.3_

- [x] 7. main.js に保存・復元の配線を行う
  - [x] 7.1 出題数の反映と開始時の確認を配線する
    - `js/main.js` を変更する。`onSelectCount` で `questionCount.save` を呼び、失敗してもクイズは継続する。
    - `onStart(difficulty)` で `questionCount.load` と `resolveSelectedCount` から `Selected_Count` を求め、`createSession` に渡す。開始直後に `progress.save(state)` を呼ぶ。
    - Unfinished_Snapshot がある場合は確認承認後に `progress.clear()` してから開始する。
    - `onRetry` は直前の Session と同じ Difficulty と同じ件数で再開始し、`progress.save` で置き換える。
    - 既存の `guard`/`guardRaw` でラップする。
    - _Requirements: 1.5, 2.1, 2.7, 2.8, 2.9, 2.10, 3.1, 4.14, 4.15, 5.5, 8.7, 8.8_

  - [x] 7.2 解答・次へ・終了時の保存とクリアを配線する
    - `js/main.js` の `onAnswer` と `onNext` の末尾で `progress.save(state)` を 1 回だけ呼ぶ。失敗時は `showStatus('進捗を保存できませんでした')` を表示する。
    - 最終問題を終えて Result_Screen へ進む際に `progress.clear()` を呼ぶ。失敗しても画面遷移は継続し、`showStatus('保存済みの進捗を削除できませんでした')` を表示する。
    - `onReview` で Review_Session 開始時に `progress.save` で置き換える。
    - 履歴削除は Progress_Store に触れない。
    - _Requirements: 3.2, 3.3, 3.8, 5.3, 5.4, 5.6, 5.7, 8.9_

  - [x] 7.3 起動時の復元フローを配線する
    - `js/main.js` の `renderTop` で `progress.load(bank.validQuestions)` を呼び、`status === "ok"` のときのみ `unfinishedSnapshot`(現在の問題番号は 1 始まり)と `questionCountOption` を `topScreen.render` に渡す。`invalid` のときは `showStatus('保存された進捗を読み込めなかったため、破棄しました')` を表示する。
    - `onResume()` は `restoreSession` で復元して `showQuiz()` へ進む。失敗時は通常の Top 表示に戻す。復元後は既存どおりフォーカスを移動する。
    - `onStartOver()` は `progress.clear()` 後に `renderTop()` を呼ぶ。
    - _Requirements: 1.2, 4.1, 4.6, 4.7, 4.9, 4.10, 4.11, 5.1, 5.2, 5.8, 6.10, 6.11, 6.12_

  - [ ]* 7.4 main.js の配線の単体テストを書く
    - `tests/unit/main-resume.test.js` を新規作成する(既存の `tests/unit/ui.test.js` の DOM とスクリプト読み込み方式に合わせる)。
    - 解答・次へのたびに `progress.save` が 1 回だけ呼ばれること、Session 終了で `progress.clear` が呼ばれること、確認ダイアログの承認/キャンセルで `onStart` が分岐すること、復元後に解答済み/未解答の表示が保存どおりになることを確認する。
    - _Requirements: 3.2, 3.3, 4.9, 4.10, 4.14, 4.15, 4.16, 5.3, 8.9_

  - [ ]* 7.5 静的構造テストを拡張する
    - `tests/unit/static-structure.test.js` に追加する。
    - `index.html` が `question-count.js` と `progress.js` を正しい順序の classic script として読み込み、`type="module"` を使わないこと、新規コードが `innerHTML` に変数を渡していないことを確認する。
    - _Requirements: 8.3, 8.5_

- [x] 8. Final checkpoint - 全体の確認
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- `*` 付きのサブタスクはテスト関連で任意。MVP を優先する場合はスキップできる。
- 各タスクは要件番号を参照しており、トレーサビリティを確保している。
- プロパティテストは設計書の Property 1〜11 に 1 対 1 で対応する。
- 既存のテスト(`tests/property/session-*.property.test.js` など)は `createSession` の変更後も通ることを、タスク 1.1 と各チェックポイントで確認する。

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "2.3", "2.4", "3.1"] },
    { "id": 2, "tasks": ["3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8"] },
    { "id": 3, "tasks": ["3.9", "3.10", "5.1", "5.2", "6.1"] },
    { "id": 4, "tasks": ["5.3", "5.4", "7.1"] },
    { "id": 5, "tasks": ["7.2"] },
    { "id": 6, "tasks": ["7.3"] },
    { "id": 7, "tasks": ["7.4", "7.5"] }
  ]
}
```
