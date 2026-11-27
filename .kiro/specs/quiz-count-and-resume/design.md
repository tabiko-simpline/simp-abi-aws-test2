# 設計書

## Overview

本書は、既存の AWS クイズ Web アプリケーション(Quiz_App、`.kiro/specs/aws-quiz-app` で構築した静的 HTML/JS、GitHub Pages 配信、サーバー不使用)に、次の 2 機能を追加するための設計を定義する。

1. **出題数の選択**: Top_Screen で出題数(5問 / 10問 / 全問)を選び、通常 Session はその件数だけ出題する。
2. **途中保存と再開**: 回答中の進捗を localStorage(Progress_Store)へ自動保存し、ブラウザを閉じたりリロードしても次回起動時に続きから再開できる。

既存の設計方針(ビルド不要、`file://` 対応、classic script、UMD 風公開、純粋ロジックと UI の分離、外部通信ゼロ)をすべて継承する。新規モジュールもこの方針に従う。

### 既存コード確認結果(設計の前提)

既存実装を確認し、以下���設計の前提とする。

- `js/session.js` の `SessionState` は `{ kind, difficulty, questions, currentIndex, answers, correctCount, finished }` の形を持つ。`questions` は出題順に並んだ `PresentedQuestion`(`{ id, text, choices, answerIndex, answerDisplayIndex, explanation }`)の配列で、`choices` は `{ text, originalIndex }` の配列(シャッフル後の表示順)。`answers` は `questions` と同じ長さで、未解答は `null`、解答済みは `{ selectedDisplayIndex, isCorrect }`。
- `createSession(bank, difficulty, rng)` は該当 Difficulty の有効な問題をすべてシャッフルして全件を出題順にする。出題数を絞る変更はこの関数の責務拡張として行う(後方互換を保つ)。
- `js/storage.js` は `isAvailable/read/write/remove` を提供し、例外は内部で捕捉して `{ ok, error }` 形式で返す。新規コードは直接 `localStorage` に触れず、必ずこのラッパを経由する。
- `js/history.js` は `aws-quiz-app:history:v1` キーを使用し、`createRecord/serialize/parse/summarize/recent/load/append/clear` を純粋ロジックと I/O に分けて実装している。Progress_Store も同様の構成(`serialize`/`parse` は純粋関数、`load`/`save`/`clear` は `storage.js` 経由の I/O)を採用し、別キーを用いる。
- `js/main.js` はメモリ内状態(`state`/`lastSession`/`originalScore`)のみを持ち、画面遷移・イベント配線・エラーハンドリング(`guard`/`guardRaw`/`showFatal`/`showStatus`)を集約している。本機能の保存・復元・確認ダイアログの呼び出しもここに追加する。
- `js/ui/top-screen.js` は `render(opts)` が毎回 DOM を再構築する冪等な描画関数で、文字列はすべて `textContent` で設定し、`window.confirm` は `opts.confirmFn` で注入可能にしている。履歴削除の確認ダイアログと同じパターンを、進捗破棄の確認ダイアログにも用いる。
- `js/ui/quiz-screen.js` / `result-screen.js` は `render(state, handlers, opts)` の形で状態を描画し、状態遷移そのものは行わない。Progress_Indicator の文言は `scoring.formatProgress(n, m)` を使っており、`m` は `state.questions.length` から自然に導かれるため、出題数が変わっても変更不要。
- `index.html` の `<script>` 読み込みは依存順に末尾へ列挙し、各タグに `onerror` で `window.__loadErrors` へ push する。新規スクリプトもこの方式に合わせる。
- `tests/property/*.property.test.js` は Vitest + fast-check(`numRuns: 100`)、Node の `createRequire` で各モジュールを `require` している。新規モジュールも同じ形式でテスト可能な UMD 風公開にする。

### 設計方針

- **既存モジュールへの追加は最小限**: `session.js` の `createSession` は出題数を絞る第 4 引数(件数)を追加するだけとし、既存の呼び出し(`aws-quiz-app` 側の挙動)は引数省略時に現状と同じ「全件出題」になるようにし後方互換を保つ。
- **新規ロジックは新規モジュールに分離**: 出題数選択の状態保存は `js/question-count.js`、進捗の直列化/検証/復元は `js/progress.js` として新規に追加する。いずれも DOM に依存しない純粋関数 + storage.js 経由の I/O という既存パターンを踏襲する。
- **UI は既存コンポーネントを拡張**: `top-screen.js` に Question_Count_Selector と Resume_Prompt の描画を追加する。新しい画面(section)は増やさない。
- **検証に失敗したデータは安全側に倒す**: 破損した Progress_Snapshot は例外を伝播させず、黙って破棄して通常の Top_Screen を表示する(既存の `history.js` の「破損時は空扱い」という方針と同じ)。

## Architecture

### レイヤー構成(追加部分を強調)

```mermaid
graph TD
  subgraph Browser["ブラウザ (静的ファイルのみ)"]
    HTML["index.html"] --> Boot["js/main.js (起動・配線・保存トリガ)"]
    Boot --> UI["UI層 js/ui/*.js"]
    UI --> Logic["ロジック層(純粋関数)"]
    Boot --> Logic
    Logic --> Validator["validator.js"]
    Logic --> Session["session.js (出題数引数を追加)"]
    Logic --> Scoring["scoring.js"]
    Logic --> History["history.js"]
    Logic --> QCount["question-count.js (新規)"]
    Logic --> Progress["progress.js (新規: 直列化/検証/復元)"]
    History --> Storage["storage.js"]
    QCount --> Storage
    Progress --> Storage
    Data["data/questions.js"] --> Boot
  end
  Storage -.-> LS[(localStorage)]
```

### 画面遷移(変更なし。Top_Screen 内の表示内容が増える)

```mermaid
stateDiagram-v2
  [*] --> Loading
  Loading --> Top: データ検証OK
  Top --> Quiz: 難易度選択(Session開始、Question_Count_Option反映)
  Top --> Quiz: Resume_Button押下(Progress_Snapshotから復元)
  Quiz --> Quiz: 次の問題へ(都度Progress保存)
  Quiz --> Result: 最終問題の結果へ進む(Progress_Storeクリア)
  Result --> Quiz: もう一度/復習(新しいProgress_Snapshotで置換)
  Result --> Top: トップへ戻る
```

### 保存タイミング(Requirement 3, 5 のまとめ)

```mermaid
sequenceDiagram
  participant User
  participant Main as main.js
  participant Session as session.js
  participant Progress as progress.js
  participant Storage as storage.js(localStorage)

  User->>Main: 難易度+出題数で開始
  Main->>Session: createSession(bank, difficulty, count, rng)
  Session-->>Main: SessionState
  Main->>Progress: serialize(state) → save()
  Progress->>Storage: write(PROGRESS_KEY, json)
  User->>Main: 選択肢を解答
  Main->>Session: submitAnswer(state, i)
  Main->>Progress: serialize(state) → save()
  User->>Main: 次の問題へ
  Main->>Session: advance(state)
  Main->>Progress: serialize(state) → save()
  Note over Main,Progress: finished=true になったら save せず clear() する
```

### スクリプト読み込み順(追加分)

既存順を維持し、`session.js` の後(依存はないが関連が近い)かつ `history.js` と並ぶ位置に新規モジュールを追加する。

`data/questions.js` → `js/validator.js` → `js/scoring.js` → `js/session.js` → `js/storage.js` → `js/history.js` → **`js/question-count.js`** → **`js/progress.js`** → `js/ui/focus.js` → `js/ui/top-screen.js` → `js/ui/quiz-screen.js` → `js/ui/result-screen.js` → `js/main.js`

`question-count.js` と `progress.js` はいずれも `storage.js` にのみ依存し、相互依存はない。

### ファイル構成(追加分)

```text
js/
├── question-count.js   # 出題数選択の保存/読込・Selected_Count計算(新規)
├── progress.js         # Progress_Snapshotの生成/直列化/検証/復元(新規)
└── ui/
    └── top-screen.js   # Question_Count_Selector と Resume_Prompt の描画を追加(変更)
tests/
├── unit/
│   └── (question-count, progress 関連の example/edge-caseテストを追加)
└── property/
    └── (question-count, progress 関連のプロパティテストを追加)
```

## Components and Interfaces

既存同様、すべて `window.QuizApp.<モジュール名>` と `module.exports` の両方に公開する(UMD 風)。

### session.js(変更: 出題数引数の追加)

```ts
// 既存シグネチャに count を追加(省略時は従来どおり全件)
createSession(bank: Question[], difficulty: Difficulty, count?: number, rng?: () => number): SessionState | { error: string };
```

- `count` が `undefined`、または有効件数以上の場合は従来どおり全件を出題する(要件 2.4, 2.5)。
- `count` が正の整数かつ有効件数未満の場合、シャッフル後の先頭から `count` 件を採用する(要件 2.2)。
- `count` が 0 以下、非整数、非数値の場合は無視して全件扱いにする(防御的デフォルト)。
- `createReviewSession` は変更しない。誤答件数で出題し、`Question_Count_Option` の影響を受けない(要件 2.11)。

既存の呼び出し元(`aws-quiz-app` の `main.js` 相当コード)で `count` を渡さない呼び出しは、互換性のため挙動が変わらない。

### question-count.js(新規・純粋ロジック + storage.js 経由 I/O)

```ts
type QuestionCountOption = "5" | "10" | "all";

const STORAGE_KEY = "aws-quiz-app:question-count:v1";
const OPTIONS: QuestionCountOption[] = ["5", "10", "all"];
const DEFAULT_OPTION: QuestionCountOption = "all";

isValidOption(v: unknown): v is QuestionCountOption;
resolveSelectedCount(option: QuestionCountOption, availableCount: number): number;
  // "5"→min(5, availableCount) / "10"→min(10, availableCount) / "all"→availableCount

load(): { option: QuestionCountOption };
  // storage.js で読めない/値が不正なら DEFAULT_OPTION を返す(要件1.6)。例外は投げない
save(option: QuestionCountOption): { ok: boolean };
  // 無効な option は保存せず { ok: false } を返す
```

- `resolveSelectedCount` は `Selected_Count` を計算する唯一の関数。Top_Screen の開始ボタン押下時と、Progress_Snapshot 復元時の整合性検証の双方で使う。
- 保存失敗時もクイズの開始自体は継続できるよう、呼び出し側(`main.js`)は戻り値の `ok` を見て `showStatus` するかどうかを決める(履歴保存失敗時のパターンと同じ)。要件 1.5 は「選択の保存」であり、失敗時にクイズ機能自体を止めない方針は要件 8.8 の精神を踏襲する。

### progress.js(新規・直列化/検証/復元。DOM に依存しない純粋関数 + I/O)

```ts
type SessionKind = "normal" | "review";

interface ProgressSnapshot {
  version: 1;
  kind: SessionKind;
  difficulty: Difficulty;
  selectedCount: number;              // Selected_Count(出題順Question件数と一致)
  questionIds: string[];              // 出題順のQuestion ID
  choiceOrders: number[][];           // 各QuestionのoriginalIndexの並び(表示順)
  answers: (null | { selectedDisplayIndex: number; isCorrect: boolean })[];
  currentIndex: number;               // 0始まり(内部表現はSessionStateに合わせる)
  correctCount: number;
  savedAt: string;                    // ISO 8601 (ミリ秒精度)
}

const STORAGE_KEY = "aws-quiz-app:progress:v1";

toSnapshot(state: SessionState, now?: Date): ProgressSnapshot;
serialize(snapshot: ProgressSnapshot): string;                 // JSON.stringify
parseAndValidate(text: string, bank: Question[]): 
  { ok: true; snapshot: ProgressSnapshot } | { ok: false; reason: string };
restoreSession(snapshot: ProgressSnapshot, bank: Question[]): SessionState | { error: string };

load(bank: Question[]): { status: "ok" | "none" | "invalid" | "unavailable"; snapshot: ProgressSnapshot | null };
save(state: SessionState): { ok: boolean; error?: string };
clear(): { ok: boolean; error?: string };
```

**toSnapshot / restoreSession のラウンドトリップ設計(要件 7.1〜7.6 に対応)**

- `toSnapshot` は `SessionState.questions` から `questionIds`(各 `q.id`)と `choiceOrders`(各 `q.choices.map(c => c.originalIndex)`)を抽出する。問題文・選択肢テキスト・解説は保存しない(要件 3.5)。`answers` はそのまま保存する(`selectedDisplayIndex`/`isCorrect` のみで判定情報は再現可能)。
- `restoreSession` は `bank`(最新の `Question_Data`)から `questionIds` を順に引き直し、各 `Question` と対応する `choiceOrders[i]` を使って `PresentedQuestion` を再構築する(選択肢テキストは `choiceOrders[i]` の `originalIndex` 順で `q.choices[originalIndex]` を引く)。これにより `session.js` の `presentQuestion` と同じ形の `questions` 配列を、乱数を使わずに再現する。
- `currentIndex` と `correctCount` はそのまま復元する(要件 4.8 により `correctCount` は `answers` から再計算する: `restoreSession` 内部で再計算し、保存値を信用しない。これにより保存データの破損・改ざんの影響を減らす)。

**parseAndValidate の検証順序(要件 6.1〜6.9 に対応)**

1. JSON として解析できるか、`version === 1` か(6.1)
2. `kind` が `"normal"|"review"`、`difficulty` が 3 種類のいずれか(6.2)
3. `questionIds` の各 ID が `bank` に存在し、`difficulty` に属し、重複がないか(6.3)
4. `choiceOrders` の各要素が、対応する `Question.choices.length` と同じ長さの順列か(0 始まり連番の並び替えであること)(6.4)
5. `currentIndex` が `1`〜`questionIds.length` の範囲の整数か(※内部表現は 0 始まりだが、検証仕様としては要件の「現在の問題番号」と同義に扱い、内部では `currentIndex - 1` に変換する)(6.5)
6. `answers.length === questionIds.length` で、各要素が `null` または `selectedDisplayIndex` が `0`〜`choiceOrders[i].length-1` の整数(6.6)
7. `currentIndex` より前の全問題が解答済み(6.7)
8. `currentIndex` より後の全問題が未解答(6.8)
9. `selectedCount === questionIds.length`(6.9)

いずれか 1 つでも失敗したら `{ ok: false, reason }` を返す(例外は投げない。要件 6.13, 7.6)。呼び出し側(`load`)はこの結果を見て Progress_Store をクリアする。

**load / save / clear(I/O 層。history.js の load/append/clear と同じ構成)**

- `load(bank)`: `storage.js.read(STORAGE_KEY)` → 値なしは `status: "none"`、読込失敗は `status: "unavailable"`、値ありは `parseAndValidate` → 成功で `status: "ok"`、失敗で `status: "invalid"` かつ内部で `storage.js.remove(STORAGE_KEY)` を呼ぶ(要件 6.10)。
- `save(state)`: `finished` な state は保存しない(呼び出し側で制御するが、防御的にも内部で no-op にする)。`toSnapshot` → `serialize` → `storage.js.write`。失敗時は `{ ok: false, error }` を返し、呼び出し側が `showStatus` する(要件 3.8)。
- `clear()`: `storage.js.remove(STORAGE_KEY)`。失敗時は `{ ok: false, error }` を返す(要件 5.6)。

### ui/top-screen.js(変更: Question_Count_Selector と Resume_Prompt の追加)

```ts
interface TopScreenRenderOptions {
  // 既存フィールドに追加
  questionCountOption: QuestionCountOption;
  unfinishedSnapshot: null | {
    kind: SessionKind;
    difficulty: Difficulty;
    selectedCount: number;
    currentNumber: number;     // 1始まりの再開時問題番号
    correctCount: number;
  };
  handlers: {
    // 既存 onStart, onClearHistory に追加
    onSelectCount: (option: QuestionCountOption) => void;
    onResume: () => void;
    onStartOver: () => void;   // 「最初から始める」
  };
}
```

- Question_Count_Selector はラジオボタン相当の `role="radiogroup"` + `<button role="radio" aria-checked>` 群、またはネイティブ `<input type="radio" name="question-count">` のいずれかで実装する。既存コードがネイティブ要素を多用している(`button`、`input` は使っていないが標準フォーム部品で十分)ため、**ネイティブ `<input type="radio">` + `<label>`** を採用し、キーボード操作(矢印キー/Tab)を標準動作に委ねる(要件 1.4 を自然に満たす)。
- 選択変更は `change` イベントで `handlers.onSelectCount(option)` を呼ぶ。
- Resume_Prompt は `unfinishedSnapshot` が非 null のときのみ表示する。表示内容は Resume_Button(要件 4.3 のラベル形式)、難易度表示名・Session 種別・Selected_Count・現在の正答数(要件 4.4)、「最初から始める」ボタン(要件 4.5)。
- 「最初から始める」ボタンは確認ダイアログを出さない(要件 5.1 は直接クリア)。一方、Unfinished_Snapshot がある状態で難易度の開始ボタンを押したときは `confirmFn` 経由の確認ダイアログを表示する(要件 4.14〜4.16)。既存の履歴削除確認と同じ `opts.confirmFn` 注入パターンを再利用する。
- すべての新規文字列は `textContent` で設定する(要件 8.5)。

### main.js(変更: 保存トリガと復元フローの追加)

- `onStart(difficulty)` は `question-count.js.load()` で現在の option を読み、`question-count.js.resolveSelectedCount(option, availableCount)` で `Selected_Count` を求め、`session.createSession(bank.validQuestions, difficulty, selectedCount)` を呼ぶ。Unfinished_Snapshot がある場合は確認ダイアログを経由してから実行する(`confirmAndStart` のようなラッパを追加)。
- `onAnswer` / `onNext` の末尾で `progress.save(state)` を呼び、失敗時は `showStatus('進捗を保存できませんでした')`(要件 3.8)。
- `onFinish` で `finished.finished === true` になったら `progress.clear()` を呼ぶ(履歴保存の try/catch と同様、失敗しても画面遷移は継続。要件 5.3, 5.6)。
- `onRetry` / `onReview` で新しい Session を開始する直前に、新しい `progress.save(state)` で置き換える(要件 5.4, 5.5。`clear` は不要で `save` の上書きで十分)。
- `renderTop` で `progress.load(bank.validQuestions)` を呼び、`status === "ok"` のときだけ `unfinishedSnapshot` を組み立てて `topScreen.render` に渡す。`status === "invalid"` のときは内部で既にクリアされているため、`showStatus('保存された進捗を読み込めなかったため、破棄しました')` を表示する(要件 6.12)。
- `onResume()` は `progress.load(bank.validQuestions)` の結果から `progress.restoreSession(snapshot, bank.validQuestions)` を呼び、成功したら `state` にセットして `showQuiz()`、失敗時は Resume_Prompt を出さず通常の Top 表示に落とす(要件 6.10 と同じフォールバック)。
- `onStartOver()` は `progress.clear()` → `renderTop()`(要件 5.1, 5.2)。
- Top_Screen から Quiz_Screen への遷移以外(Quiz_Screen 滞在中にブラウザが閉じられる等)は保存済みデータを変更しない(要件 5.8 は「何もしない」ことで自然に満たされる。明示的な「戻る」操作は既存 UI にはないため、追加の実装は不要)。

## Data Models

### Question_Count_Option / Selected_Count

```ts
type QuestionCountOption = "5" | "10" | "all";
// Selected_Count = resolveSelectedCount(option, availableCount)
```

### ProgressSnapshot(localStorage 保存形式、`aws-quiz-app:progress:v1` キー)

```json
{
  "version": 1,
  "kind": "normal",
  "difficulty": "basic",
  "selectedCount": 10,
  "questionIds": ["q1", "q7", "q3", "..."],
  "choiceOrders": [[2, 0, 3, 1], [0, 1, 2, 3], ["..."]],
  "answers": [
    { "selectedDisplayIndex": 1, "isCorrect": true },
    null,
    null
  ],
  "currentIndex": 2,
  "correctCount": 1,
  "savedAt": "2025-01-01T12:00:00.000Z"
}
```

- `choiceOrders[i]` は `questions[i].choices` の `originalIndex` を表示順に並べたもの。これと `questionIds[i]` から元の `Question`(`bank` から検索)を使って `presentQuestion` 相当の再構築ができる。
- `currentIndex` は内部 `SessionState.currentIndex` と同じ 0 始まり。要件文中の「現在の問題番号」(1 始まり)との対応は UI 表示時・検証時に `+1`/`-1` で変換する。

### Question_Count_Store(localStorage 保存形式、`aws-quiz-app:question-count:v1` キー)

```json
{ "version": 1, "option": "10" }
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: 出題数選択のラウンドトリップとデフォルトへのフォールバック

*For any* 有効な Question_Count_Option を保存すると、直後に読み込んだ結果は保存した値と一致する。*For any* 保存値が存在しない、または 3 種類のいずれにも一致しない不正な値である場合、読み込んだ結果は常に「全問」になる。

**Validates: Requirements 1.5, 1.6, 1.2**

### Property 2: Selected_Count の決定ロジック

*For any* Question_Count_Option と出題可能な Question の総数(1 件以上)の組み合わせについて、`resolveSelectedCount` が返す値は、「5」のとき `min(5, 総数)`、「10」のとき `min(10, 総数)`、「全問」のとき総数と等しい。

**Validates: Requirements 2.1, 2.4, 2.5**

### Property 3: 通常 Session の出題数と重複なし出題

*For any* 出題可能な Question の集合(1 件以上)、Difficulty、Question_Count_Option について、`createSession` が生成する Session の出題数は Property 2 で定義される Selected_Count と等しく、出題された Question の ID はすべて重複がなく、かつすべて元の集合の部分集合である。

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**

### Property 4: Progress_Snapshot は問題本文を含まない

*For any* 有効な SessionState について、`toSnapshot` の出力を JSON 文字列化した結果には、いずれの Question の `text`・`choices` のテキスト・`explanation` の内容も含まれない。

**Validates: Requirements 3.5**

### Property 5: Progress_Store は常に最新の 1 件のみを保持する(上書き)

*For any* 2 つの有効な SessionState を順に `save` した場合、その後に `load` して得られる内容は 2 回目に保存した SessionState から導かれるものだけであり、1 回目の内容を含まない。*For any* 既存の保存内容がある状態で `clear` を呼んだ場合、その後の `load` は常に「保存なし」を返す。

**Validates: Requirements 3.7, 5.1, 5.4, 5.5**

### Property 6: Resume_Prompt の表示内容

*For any* 有効な Unfinished_Snapshot について、Top_Screen の描画結果には Resume_Prompt が含まれ、そのラベルには「第 N 問目」(N は保存された現在の問題番号)、再開対象の Difficulty の表示名、Session 種別、Selected_Count、現在の正答数がすべて含まれる。

**Validates: Requirements 4.2, 4.3, 4.4**

### Property 7: 復元時のスコアは解答状況から再計算される

*For any* 有効な Progress_Snapshot について、`restoreSession` が返す SessionState の `correctCount` は、Snapshot に保存された `correctCount` の値に関わらず、`answers` 配列中の `isCorrect === true` の件数と常に一致する。

**Validates: Requirements 4.8**

### Property 8: 破損した Progress_Snapshot の検証失敗とクリア

*For any* 有効な Progress_Snapshot に対して、検証項目(バージョン、種別、Difficulty、QuestionID の存在・所属・重複なし、choiceOrders の順列性、currentIndex の範囲、answers の件数と選択位置の範囲、currentIndex 前後の解答済み/未解答の整合性、selectedCount の一致)のいずれか 1 つを意図的に破壊すると、`parseAndValidate` は常に検証失敗を返す。*For all* 何も破壊しない有効な Progress_Snapshot については、`parseAndValidate` は常に検証成功を返す。検証に失敗した Snapshot を `load` した場合、その後の `load` は常に「保存なし」を返す。

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10**

### Property 9: 保存・復元のラウンドトリップ(中核プロパティ)

*For all* 有効な SessionState について、`toSnapshot` → `JSON.stringify` → `JSON.parse` → `parseAndValidate` → `restoreSession` を順に適用した結果は、元の SessionState と出題順(Question ID の並び)、各 Question の選択肢の表示順、解答状況、現在の問題番号が等しい。

**Validates: Requirements 7.4**

### Property 10: Progress_Snapshot のラウンドトリップ

*For all* 有効な Progress_Snapshot について、`serialize` してから `parseAndValidate` で解析した結果の Snapshot は、元の Snapshot と等価である。

**Validates: Requirements 7.5**

### Property 11: パーサの例外安全性

*For all* 任意の文字列(JSON として不正な文字列、構造の異なる JSON を含む)について、`parseAndValidate` は例外を投げず、常に検証成功または検証失敗のいずれかの結果を返す。

**Validates: Requirements 6.13, 7.6**

</content>

## Error Handling

既存の `main.js` のエラーハンドリング方針(`guard`/`guardRaw`/`showFatal`/`showStatus`、通知領域は `#app-alert`(致命的)と `#app-status`(情報))をそのまま継承する。本機能で新たに発生し得るエラーケースと対応を以下に示す。

| ケース | 発生箇所 | 対応 | 関連要件 |
|---|---|---|---|
| Question_Count_Option の保存失敗(localStorage 書き込み不可) | `question-count.js.save` | クイズ開始自体は継続する。選択内容は次回復元されないが、致命的エラーにはしない | 1.5(方針は8.8に準拠) |
| Question_Count_Option の読み込み失敗・不正値 | `question-count.js.load` | 例外を投げず、常に `"all"` を返す | 1.6 |
| Progress_Snapshot の保存失敗(localStorage 書き込み不可) | `progress.js.save` → `main.js` | Session を継続。`#app-status` に「進捗を保存できませんでした」を表示 | 3.8 |
| localStorage が利用不可(プライベートモード等) | `storage.js.isAvailable` → `progress.js` | 進捗保存を行わずメモリ内のみで Session を実行する。エラー表示はしない(既存要件8.8と同方針の黙示的縮退) | 3.9 |
| Progress_Snapshot の検証失敗(破損・改ざん・旧バージョン) | `progress.js.parseAndValidate` → `progress.js.load` | 例外を投げず `{ ok: false }` を返す。呼び出し元の `load` が内部で Progress_Store をクリアし、Resume_Prompt は表示しない。`main.js` が `#app-status` に「保存された進捗を読み込めなかったため、破棄しました」を表示 | 6.1〜6.10, 6.12 |
| Progress_Snapshot の読み込み自体が例外・読み取り失敗 | `storage.js.read` → `progress.js.load` | `status: "unavailable"` を返す。Resume_Prompt を表示せず、通常の Top_Screen を表示する(ステータス表示はしない。読み込み不可は「保存が無い」と同じ扱い) | 6.11 |
| Progress_Store のクリア失敗(localStorage 削除不可) | `progress.js.clear` → `main.js` | Session または画面遷移を継続。`#app-status` に「保存済みの進捗を削除できませんでした」を表示 | 5.6 |
| 保存・解析・復元処理内で予期しない例外が発生 | `progress.js` / `question-count.js` / `main.js` のハンドラ | すべて `main.js` の `guard`/`guardRaw` でラップされており、捕捉できなかった例外は既存の `showFatal`(トップへ戻る導線付き)で通知する | 8.8 |
| Unfinished_Snapshot がある状態で難易度の開始ボタンを押す | `top-screen.js` → `main.js` | `confirmFn` による確認ダイアログを表示。承認時のみ `progress.clear()` 後に新しい Session を開始し、キャンセル時は Progress_Store・画面を変更しない | 4.14〜4.16 |

いずれのケースも、新規コードの外側で発生する例外は `main.js` の既存ガード機構に吸収され、Quiz_App 全体がクラッシュしないことを保証する。

## Testing Strategy

### 単体テスト(`tests/unit/`)

既存の `tests/unit/*.test.js` と同様、Vitest で特定の例・UI 構造・エッジケースを検証する。新規に追加するテスト対象:

- **question-count.js**
  - `load()` は値が未保存のとき `"all"` を返す(example)
  - `save()` が無効な option(例: `"20"`)を拒否し `{ ok: false }` を返す(example)
- **progress.js**
  - `storage.write` が失敗する場合に `save()` が `{ ok: false, error }` を返す(example、storage.js をモック)
  - `storage.isAvailable()` が false のとき、Session の進行自体(`submitAnswer`/`advance`)に影響がないことの確認(example)
  - `storage.read` が失敗する場合に `load()` が `status: "unavailable"` を返し、例外を投げない(example)
- **ui/top-screen.js**
  - Question_Count_Selector が 3 つの選択肢を描画し、`change` イベントで `onSelectCount` を呼ぶ(example)
  - Unfinished_Snapshot が `null` のとき Resume_Prompt が描画されない(example)
  - `confirmFn` が `true`/`false` を返す場合の「最初から始める」確認ダイアログの分岐(example)
- **main.js 統合**
  - `onAnswer`/`onNext` の呼び出しごとに `progress.save` が 1 回だけ呼ばれる(example、呼び出し回数のモック検証。要件 8.9)
  - Session 終了時に `progress.clear` が呼ばれる(example)
  - 確認ダイアログの承認/キャンセルで `onStart` の分岐が正しく動く(example)
- **静的構造テスト**(既存 `static-structure.test.js` のパターンを拡張)
  - `index.html` が `question-count.js`/`progress.js` を classic script として読み込み、`type="module"` を使っていないこと
  - 新規 UI コードが `innerHTML` に変数を渡していないこと(grep ベース)

単体テストは、Property-Based Testing では表現しにくい「失敗注入」「配線確認」「固定文言・固定UI構造」を中心に扱う。カバレッジの網羅性は Property テストに委ねる。

### プロパティテスト(`tests/property/`)

既存の `tests/property/*.property.test.js` と同じ構成(Vitest + fast-check、`createRequire` で CommonJS モジュールを `require`、`numRuns: 100` 以上)で実装する。各テストファイルの先頭コメントに `Feature: quiz-count-and-resume, Property {番号}: {性質}` を記載し、設計書の Property と対応づける。

| ファイル | 対応する Property |
|---|---|
| `question-count-roundtrip.property.test.js` | Property 1 |
| `question-count-resolve.property.test.js` | Property 2 |
| `session-count.property.test.js` | Property 3 |
| `progress-no-content.property.test.js` | Property 4 |
| `progress-overwrite.property.test.js` | Property 5 |
| `top-screen-resume-prompt.property.test.js` | Property 6 |
| `progress-restore-score.property.test.js` | Property 7 |
| `progress-validation.property.test.js` | Property 8 |
| `progress-roundtrip-session.property.test.js` | Property 9(中核) |
| `progress-roundtrip-snapshot.property.test.js` | Property 10 |
| `progress-parse-safety.property.test.js` | Property 11 |

- 既存の `tests/property/session-lock.property.test.js` 等と同様に、問題バンクの生成器(`questionArb`/`bankArb`)、再現可能な `rng`(線形合同法)、不変更新の検証(`snapshot`)の手法を再利用する。
- Property 8・11 では、有効な Snapshot を 1 つ生成し、検証項目のうち 1 つだけをランダムに選んで破壊する生成器(mutator)を用意し、「どの項目を壊しても検証が失敗する」ことと「何も壊さなければ成功する」ことの両方を検証する。
- Property 9(中核のラウンドトリップ)は、`createSession` → 0 回以上の `submitAnswer`/`advance` を経た任意の中間状態を生成する既存の `sessionStateArb` パターンを再利用し、通常 Session・Review_Session の両方、および最終問題まで進んだ状態(`finished: true` になる手前まで)を含めて網羅する。

### PBT 適用外の受入基準

以下は Property-Based Testing の対象外とし、理由とともに単体テスト・静的確認に委ねる(前述の単体テストで一部カバー)。

- UI の見た目・レイアウト・a11y 属性(要件 1.1, 1.3, 1.4, 1.7, 4.5, 4.12, 4.13, 8.10): JSDOM にはレイアウトエンジンがなく視覚的検証はできない。固定文言・属性の存在は example テストで確認する。
- 既存ロジックの単純な結合・再利用(要件 2.6〜2.11 の一部, 3.1〜3.3, 4.1, 4.6, 4.9〜4.11, 5.2, 5.3, 5.7, 5.8, 6.12, 8.6, 8.7, 8.9): 新規性がなく、配線確認や回帰確認の example テストで十分。
- アーキテクチャ制約(要件 8.1〜8.5): 実行時の入出力プロパティではなく、静的構造テスト・コードレビューで確認する。
- サーバー送信をしないこと(要件 3.10): 否定的事実であり、該当コードが存在しないことで自明に満たされる。
