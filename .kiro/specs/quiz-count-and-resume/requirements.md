# Requirements Document

## Introduction

本書は、既存の AWS クイズアプリ(`.kiro/specs/aws-quiz-app`、静的 HTML/JS、GitHub Pages 配信、サーバー不使用)に次の 2 機能を追加するための要件を定義する。

1. **出題数の選択**: Top_Screen で出題数(5 問 / 10 問 / 全問)を選び、その数だけ Question をランダムに抽出して出題する。
2. **途中保存と再開**: 回答中の進捗を localStorage へ自動保存し、ブラウザを閉じたりリロードしたりしても、次回起動時に続きから再開できる。

### 既存仕様との整合に関する前提(既存コード確認結果)

- 各 Difficulty の Question は現状 30 問ずつ(計 90 問)である。「全問(30問)」とは、選択した Difficulty の出題可能な Question すべてを指す。
- 既存の `createSession` は、Difficulty ごとに出題可能な Question をシャッフルして全件出題する。本機能はこのシャッフル結果の先頭から指定数を切り出す。
- 既存の Session 状態(`session.js`)は、出題順の Question 配列、選択肢の表示順、解答状況、`currentIndex`、`correctCount` をメモリ内にのみ保持する。本機能はこれらを復元可能な形で保存する。
- 既存の履歴(History_Store)はキー `aws-quiz-app:history:v1` を使用する。本機能の保存データは別キーを使用し、履歴データには影響を与えない。
- localStorage へのアクセスは既存の `storage.js` ラッパを経由し、失敗してもクイズは継続する(既存要件 8.8 と同方針)。
- 既存の Review_Session(誤答のみの復習)も途中で中断され得るため、保存と再開の対象に含める。出題数の選択は通常 Session のみに適用する。

## Glossary

- **Quiz_App**: 既存の AWS クイズ Web アプリケーション全体
- **Top_Screen**: 難易度選択と学習履歴を表示するトップ画面
- **Quiz_Screen**: 1 問ずつ出題するクイズ出題画面
- **Result_Screen**: 最終スコアと復習操作を表示する結果画面
- **Difficulty**: 難易度(Beginner / Basic / Intermediate)
- **Question**: 問題文、4 つの選択肢、正解インデックス、解説を持つ 1 件のクイズデータ
- **Session**: 1 つの Difficulty に対する 1 回の出題から結果表示までの一連の流れ。種別は通常 Session と Review_Session がある
- **Review_Session**: 直前の通常 Session で誤答した Question のみを出題する Session
- **Question_Count_Option**: 出題数の選択肢。「5問」「10問」「全問」の 3 種類
- **Selected_Count**: Question_Count_Option により決まる出題数。5、10、または選択した Difficulty の出題可能な Question の総数
- **Question_Count_Selector**: Top_Screen 上の、Question_Count_Option を選ぶ UI 部品
- **Progress_Store**: 中断中の Session の進捗を localStorage に保存したデータ。History_Store とは別のキーに保存する
- **Progress_Snapshot**: Progress_Store に保存される 1 件の進捗データ。Session 種別、Difficulty、Selected_Count、出題順の Question ID、各 Question の選択肢の表示順、各 Question の解答状況、現在の問題番号、現在のスコア、保存日時を含む
- **Resume_Prompt**: Top_Screen に表示される、前回の続きから再開するための案内。再開ボタンと「最初から始める」操作を含む
- **Resume_Button**: 「前回の続きから再開する(第 N 問目〜)」と表示するボタン。N は再開時に表示される問題番号(1 始まり)
- **Unfinished_Snapshot**: 検証に成功し、未完了の Session を表す Progress_Snapshot
- **Storage_Wrapper**: 既存の `storage.js` が提供する localStorage ラッパ

## Requirements

### Requirement 1: 出題数の選択肢の提示

**User Story:** 学習者として、スタート画面で出題数を選びたい。学習に使える時間に合わせて問題数を調整するためである。

#### Acceptance Criteria

1. THE Top_Screen SHALL Question_Count_Selector を表示し、「5問」「10問」「全問(30問)」の 3 つの Question_Count_Option から 1 つを選択できるようにする。
2. WHEN Top_Screen が初めて表示される、かつ有効な前回選択がない場合、THE Question_Count_Selector SHALL 「全問」を選択済みの状態にする。
3. WHEN 学習者が Question_Count_Option を選択する、THE Question_Count_Selector SHALL 選択した 1 つのみを選択済みとして視覚的かつ支援技術向けに示す。
4. THE Question_Count_Selector SHALL キーボード操作のみで Question_Count_Option を選択できるようにする。
5. WHEN 学習者が Question_Count_Option を選択する、THE Quiz_App SHALL その選択を localStorage に保存し、次回の Top_Screen 表示時に選択済みの状態として復元する。
6. IF 保存された Question_Count_Option が 3 種類のいずれにも一致しない、THEN THE Quiz_App SHALL 「全問」を選択済みの状態にする。
7. THE Top_Screen SHALL 全問の Question_Count_Option のラベルに、選択中の Difficulty ではなく固定の「全問(30問)」を表示する。

### Requirement 2: 選択した出題数によるランダム抽出

**User Story:** 学習者として、選んだ数だけランダムな問題が出題されてほしい。毎回異なる問題で学習するためである。

#### Acceptance Criteria

1. WHEN 学習者が Top_Screen で Difficulty の開始ボタンを押す、THE Quiz_App SHALL 選択済みの Question_Count_Option に対応する Selected_Count 件の通常 Session を生成する。
2. WHEN 通常 Session を生成する、THE Quiz_App SHALL 選択した Difficulty の出題可能な Question をシャッフルし、そのシャッフル結果の先頭から Selected_Count 件を出題順として採用する。
3. THE Quiz_App SHALL 1 つの Session 内で同一 ID の Question を 2 回以上出題しない。
4. WHERE 「全問」が選択されている、THE Quiz_App SHALL 選択した Difficulty の出題可能な Question すべてを出題する。
5. IF 選択した Question_Count_Option の件数が、選択した Difficulty の出題可能な Question 数を超える、THEN THE Quiz_App SHALL 出題可能な Question すべてを出題する。
6. THE Quiz_App SHALL 通常 Session の各 Question について、既存仕様どおり選択肢の表示順をシャッフルする。
7. WHEN 通常 Session の出題数が Selected_Count である、THE Quiz_Screen SHALL Progress_Indicator を「第 N / Selected_Count 問」の形式で表示する。
8. WHEN 通常 Session が終了する、THE Quiz_App SHALL 正答率を Selected_Count(実際に出題した件数)を分母として算出する。
9. WHEN 通常 Session が終了する、THE Quiz_App SHALL 実際に出題した件数を総数として、既存仕様の History_Store へ履歴レコードを追加する。
10. WHEN 学習者が Result_Screen で「もう一度」を選ぶ、THE Quiz_App SHALL 直前の Session と同じ Difficulty と同じ Question_Count_Option で新しい通常 Session を開始する。
11. THE Quiz_App SHALL Review_Session の出題数を、誤答した Question の件数とし、Question_Count_Option の影響を受けない。

### Requirement 3: 進捗の自動保存

**User Story:** 学習者として、回答中にブラウザを閉じても進捗が失われないでほしい。後で続きから学習するためである。

#### Acceptance Criteria

1. WHEN 通常 Session または Review_Session が開始される、THE Quiz_App SHALL Progress_Snapshot を Storage_Wrapper 経由で Progress_Store に保存する。
2. WHEN 学習者が選択肢を選んで解答する、THE Quiz_App SHALL 更新後の Progress_Snapshot を Progress_Store に保存する。
3. WHEN 学習者が次の問題へ進む、THE Quiz_App SHALL 更新後の Progress_Snapshot を Progress_Store に保存する。
4. THE Progress_Snapshot SHALL 次の項目を含む: 保存形式のバージョン、Session 種別、Difficulty、Selected_Count、出題順の Question ID、各 Question の選択肢の表示順、各 Question の解答状況(未解答、または選択した表示位置)、現在の問題番号、現在のスコア(正答数)、保存日時(ISO 8601)。
5. THE Quiz_App SHALL Progress_Snapshot を、問題文や解説を含まない Question ID と選択肢の順序情報のみで保存する。
6. THE Quiz_App SHALL Progress_Store に、History_Store とは異なる localStorage キーを使用する。
7. THE Quiz_App SHALL Progress_Store に常に最大 1 件の Progress_Snapshot のみを保持する。
8. IF Progress_Snapshot の保存に失敗する、THEN THE Quiz_App SHALL Session を継続し、「進捗を保存できませんでした」とステータス領域に表示する。
9. WHILE localStorage が利用できない、THE Quiz_App SHALL 進捗の保存を行わず、既存どおり Session をメモリ内のみで実行する。
10. THE Quiz_App SHALL Progress_Snapshot をサーバーへ送信しない。

### Requirement 4: 再開の案内と再開操作

**User Story:** 学習者として、前回の続きから簡単に再開したい。中断した位置から学習を続けるためである。

#### Acceptance Criteria

1. WHEN Top_Screen が表示される、THE Quiz_App SHALL Progress_Store を読み込み、Progress_Snapshot を検証する。
2. WHEN Unfinished_Snapshot が存在する、THE Top_Screen SHALL Resume_Prompt を表示する。
3. THE Resume_Button SHALL 「前回の続きから再開する(第 N 問目〜)」の形式で、再開時に表示される問題番号 N を含むラベルを表示する。
4. THE Resume_Prompt SHALL Resume_Button の近くに、再開対象の Difficulty の表示名、Session 種別、Selected_Count、現在の正答数を表示する。
5. THE Resume_Prompt SHALL 「最初から始める」操作を表示する。
6. WHEN 学習者が Resume_Button を押す、THE Quiz_App SHALL Progress_Snapshot から Session を復元し、Quiz_Screen を表示する。
7. WHEN Session を復元する、THE Quiz_App SHALL 出題順、各 Question の選択肢の表示順、各 Question の解答状況、現在の問題番号を Progress_Snapshot と同一に復元する。
8. WHEN Session を復元する、THE Quiz_App SHALL 現在のスコアを、復元した解答状況から再計算した正答数とする。
9. WHEN 現在の問題が解答済みの状態で保存されている、THE Quiz_Screen SHALL その問題を解答済みの状態(選択結果、正誤、解説)で表示し、次へ進む操作を提供する。
10. WHEN 現在の問題が未解答の状態で保存されている、THE Quiz_Screen SHALL その問題を未解答の状態で表示する。
11. WHEN Session を復元して Quiz_Screen を表示する、THE Quiz_App SHALL 既存仕様どおり、見出しまたは操作可能な要素へキーボードフォーカスを移動する。
12. THE Resume_Button SHALL キーボード操作のみで押下できる。
13. WHILE Unfinished_Snapshot が存在する、THE Top_Screen SHALL Difficulty の開始ボタンを引き続き操作可能にする。
14. WHEN Unfinished_Snapshot が存在する状態で、学習者が Difficulty の開始ボタンを押す、THE Quiz_App SHALL 保存中の進捗を破棄する旨の確認ダイアログを表示する。
15. WHEN 学習者が確認ダイアログを承認する、THE Quiz_App SHALL Progress_Store をクリアし、新しい Session を開始する。
16. WHEN 学習者が確認ダイアログをキャンセルする、THE Quiz_App SHALL Progress_Store を変更せず、Top_Screen の表示を維持する。

### Requirement 5: 最初から始める操作と保存データのクリア

**User Story:** 学習者として、不要になった途中データを消して最初から始めたい。新しい気持ちで学習するためである。

#### Acceptance Criteria

1. WHEN 学習者が Resume_Prompt の「最初から始める」を押す、THE Quiz_App SHALL Progress_Store をクリアし、Resume_Prompt を非表示にする。
2. WHEN 「最初から始める」により Progress_Store がクリアされる、THE Quiz_App SHALL Top_Screen の表示を維持し、Difficulty と Question_Count_Option を学習者が選び直せる状態にする。
3. WHEN Session が最終問題を終えて Result_Screen が表示される、THE Quiz_App SHALL Progress_Store をクリアする。
4. WHEN 学習者が Result_Screen から Review_Session を開始する、THE Quiz_App SHALL 新しい Review_Session の Progress_Snapshot で Progress_Store を置き換える。
5. WHEN 学習者が Result_Screen から「もう一度」で新しい通常 Session を開始する、THE Quiz_App SHALL 新しい通常 Session の Progress_Snapshot で Progress_Store を置き換える。
6. IF Progress_Store のクリアに失敗する、THEN THE Quiz_App SHALL Session または画面遷移を継続し、「保存済みの進捗を削除できませんでした」とステータス領域に表示する。
7. WHEN 学習者が履歴を削除する、THE Quiz_App SHALL Progress_Store を変更しない。
8. WHEN 学習者が Quiz_Screen から Top_Screen へ戻る操作を行い、Session が未完了である、THE Quiz_App SHALL Progress_Store を変更せず、再開可能な状態を保持する。

### Requirement 6: 保存データの検証と破損時の扱い

**User Story:** 学習者として、保存データが壊れていてもアプリが正常に動いてほしい。学習を妨げられないためである。

#### Acceptance Criteria

1. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL JSON として解析でき、保存形式のバージョンが対応済みの値であることを検証する。
2. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL Session 種別が通常またはレビューのいずれかであり、Difficulty が既存の 3 種類のいずれかであることを検証する。
3. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL 出題順のすべての Question ID が、現在の Question_Data に存在し、保存された Difficulty に属し、重複していないことを検証する。
4. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL 各 Question の選択肢の表示順が、その Question の選択肢数と同じ長さの順列であることを検証する。
5. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL 現在の問題番号が 1 以上、出題数以下の整数であることを検証する。
6. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL 解答状況の件数が出題数と一致し、各解答の選択位置が選択肢数の範囲内の整数であることを検証する。
7. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL 現在の問題より前のすべての Question が解答済みであることを検証する。
8. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL 現在の問題より後のすべての Question が未解答であることを検証する。
9. WHEN Progress_Snapshot を読み込む、THE Quiz_App SHALL Selected_Count が出題順の Question 件数と一致することを検証する。
10. IF Progress_Snapshot が 1 つでも検証に失敗する、THEN THE Quiz_App SHALL Resume_Prompt を表示せず、Progress_Store をクリアし、通常の Top_Screen を表示する。
11. IF Progress_Snapshot の読み込みが例外または読み取り失敗となる、THEN THE Quiz_App SHALL Resume_Prompt を表示せず、Top_Screen を通常どおり表示する。
12. IF Progress_Snapshot の検証失敗により Progress_Store をクリアした、THEN THE Quiz_App SHALL 「保存された進捗を読み込めなかったため、破棄しました」とステータス領域に表示する。
13. THE Quiz_App SHALL Progress_Snapshot の読み込み中に発生する例外を呼び出し元へ伝播させない。

### Requirement 7: 保存データのシリアライズとラウンドトリップ

**User Story:** 開発者として、保存と復元が正確に対応していることを保証したい。再開後の状態が中断時と一致するためである。

#### Acceptance Criteria

1. THE Quiz_App SHALL Session から Progress_Snapshot を作る処理(シリアライザ)を提供する。
2. THE Quiz_App SHALL JSON 文字列から Progress_Snapshot を解析し検証する処理(パーサ)を提供する。
3. THE Quiz_App SHALL Progress_Snapshot から Session を復元する処理を提供する。
4. FOR ALL 有効な Session について、Progress_Snapshot へのシリアライズ、JSON 文字列化、解析、Session への復元を順に行った結果は、元の Session と出題順、選択肢の表示順、解答状況、現在の問題番号、正答数が等しい(ラウンドトリップ特性)。
5. FOR ALL 有効な Progress_Snapshot について、解析してから再度シリアライズした結果は、元の Progress_Snapshot と等価である(ラウンドトリップ特性)。
6. FOR ALL 任意の文字列について、パーサは例外を投げず、検証結果として成功または失敗のいずれかを返す。

### Requirement 8: 既存機能との整合と非機能制約

**User Story:** 保守担当者として、既存機能を壊さずに機能を追加したい。品質と運用性を維持するためである。

#### Acceptance Criteria

1. THE Quiz_App SHALL 静的ファイルのみで動作し、サーバー側処理を使用しない。
2. THE Quiz_App SHALL 進捗と出題数の選択を localStorage のみに保存する。
3. THE Quiz_App SHALL 既存の classic script 形式(ES モジュール形式を使用しない)で新規スクリプトを読み込み、file:// でも動作する。
4. THE Quiz_App SHALL 新規ロジックを DOM に依存しない純粋関数として実装し、Node でテストできる UMD 風の公開形式にする。
5. THE Quiz_App SHALL 新しい UI 文字列をすべて textContent で設定し、innerHTML に外部由来の値を渡さない。
6. THE Quiz_App SHALL 既存の History_Store の保存形式(`aws-quiz-app:history:v1`)と履歴表示の仕様を変更しない。
7. THE Quiz_App SHALL 既存の難易度ごとの開始可否判定(出題可能な Question が 1 件以上)を維持する。
8. WHEN 進捗の保存、解析、復元のいずれかで予期しない例外が発生する、THE Quiz_App SHALL 既存のエラー表示(トップへ戻る導線を含む)を用いて通知し、画面操作を継続できる状態を保つ。
9. THE Quiz_App SHALL Progress_Store への書き込みを、1 回の操作(解答または次へ)につき 1 回に限る。
10. WHEN Quiz_Screen の表示が 360px 以上の Viewport_Width で行われる、THE Top_Screen SHALL Question_Count_Selector と Resume_Prompt を横スクロールなしで表示する。
