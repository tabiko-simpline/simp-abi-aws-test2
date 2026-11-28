# Requirements Document

## Introduction

本書は、既存の AWS クイズアプリ(`.kiro/specs/aws-quiz-app`、静的 HTML/JS、GitHub Pages 配信、サーバー不使用)に次の 2 機能を追加するための要件を定義する。

1. **出題数の選択**: Top_Screen で出題数(5 問 / 10 問 / 全問)を選び、その数だけ Question をランダムに抽出して出題する。
2. **途中保存と再開**: 回答中の進捗を localStorage へ自動保存し、ブラウザを閉じたりリロードしたりしても、次回起動時に続きから再開できる。

なお、各要件の受入基準は、本アプリが満たすべき仕様を「〜すること」の形式で記述している。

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

### 要件 1: 出題数の選択肢の提示

**User Story:** 学習者として、スタート画面で出題数を選びたい。学習に使える時間に合わせて問題数を調整するためである。

#### Acceptance Criteria

1. Top_Screen は、Question_Count_Selector を表示し、「5問」「10問」「全問(30問)」の 3 つの Question_Count_Option から 1 つを選択できるようにすること。
2. Top_Screen が初めて表示される場合で、有効な前回選択がないときは、Question_Count_Selector は「全問」を選択済みの状態にすること。
3. 学習者が Question_Count_Option を選択した場合、Question_Count_Selector は、選択した 1 つのみを選択済みとして、視覚的にも支援技術向けにも示すこと。
4. Question_Count_Selector は、キーボード操作のみで Question_Count_Option を選択できるようにすること。
5. 学習者が Question_Count_Option を選択した場合、Quiz_App は、その選択を localStorage に保存し、次回の Top_Screen 表示時に選択済みの状態として復元すること。
6. 保存された Question_Count_Option が 3 種類のいずれにも一致しない場合、Quiz_App は、「全問」を選択済みの状態にすること。
7. Top_Screen は、全問の Question_Count_Option のラベルに、選択中の Difficulty に応じた件数ではなく、固定の「全問(30問)」を表示すること。

### 要件 2: 選択した出題数によるランダム抽出

**User Story:** 学習者として、選んだ数だけランダムな問題が出題されてほしい。毎回異なる問題で学習するためである。

#### Acceptance Criteria

1. 学習者が Top_Screen で Difficulty の開始ボタンを押した場合、Quiz_App は、選択済みの Question_Count_Option に対応する Selected_Count 件の通常 Session を生成すること。
2. 通常 Session を生成する場合、Quiz_App は、選択した Difficulty の出題可能な Question をシャッフルし、そのシャッフル結果の先頭から Selected_Count 件を出題順として採用すること。
3. Quiz_App は、1 つの Session 内で同一 ID の Question を 2 回以上出題しないこと。
4. 「全問」が選択されている場合、Quiz_App は、選択した Difficulty の出題可能な Question をすべて出題すること。
5. 選択した Question_Count_Option の件数が、選択した Difficulty の出題可能な Question 数を超える場合、Quiz_App は、出題可能な Question をすべて出題すること。
6. Quiz_App は、通常 Session の各 Question について、既存仕様どおり選択肢の表示順をシャッフルすること。
7. 通常 Session の出題数が Selected_Count である場合、Quiz_Screen は、Progress_Indicator を「第 N / Selected_Count 問」の形式で表示すること。
8. 通常 Session が終了した場合、Quiz_App は、実際に出題した件数を分母として正答率を算出すること。
9. 通常 Session が終了した場合、Quiz_App は、実際に出題した件数を総数として、既存仕様の History_Store へ履歴レコードを追加すること。
10. 学習者が Result_Screen で「もう一度」を選んだ場合、Quiz_App は、直前の Session と同じ Difficulty、同じ Question_Count_Option で新しい通常 Session を開始すること。
11. Review_Session の出題数は、誤答した Question の件数とし、Question_Count_Option の影響を受けないこと。

### 要件 3: 進捗の自動保存

**User Story:** 学習者として、回答中にブラウザを閉じても進捗が失われないでほしい。後で続きから学習するためである。

#### Acceptance Criteria

1. 通常 Session または Review_Session が開始された場合、Quiz_App は、Progress_Snapshot を Storage_Wrapper 経由で Progress_Store に保存すること。
2. 学習者が選択肢を選んで解答した場合、Quiz_App は、更新後の Progress_Snapshot を Progress_Store に保存すること。
3. 学習者が次の問題へ進んだ場合、Quiz_App は、更新後の Progress_Snapshot を Progress_Store に保存すること。
4. Progress_Snapshot は、次の項目を含むこと。
   - 保存形式のバージョン
   - Session 種別
   - Difficulty
   - Selected_Count
   - 出題順の Question ID
   - 各 Question の選択肢の表示順
   - 各 Question の解答状況(未解答、または選択した表示位置)
   - 現在の問題番号
   - 現在のスコア(正答数)
   - 保存日時(ISO 8601)
5. Quiz_App は、Progress_Snapshot を、問題文や解説を含まず、Question ID と選択肢の順序情報のみで保存すること。
6. Quiz_App は、Progress_Store に、History_Store とは異なる localStorage キーを使用すること。
7. Quiz_App は、Progress_Store に常に最大 1 件の Progress_Snapshot のみを保持すること。
8. Progress_Snapshot の保存に失敗した場合、Quiz_App は、Session を継続し、「進捗を保存できませんでした」とステータス領域に表示すること。
9. localStorage が利用できない間、Quiz_App は、進捗の保存を行わず、既存どおり Session をメモリ内のみで実行すること。
10. Quiz_App は、Progress_Snapshot をサーバーへ送信しないこと。

### 要件 4: 再開の案内と再開操作

**User Story:** 学習者として、前回の続きから簡単に再開したい。中断した位置から学習を続けるためである。

#### Acceptance Criteria

1. Top_Screen が表示される場合、Quiz_App は、Progress_Store を読み込み、Progress_Snapshot を検証すること。
2. Unfinished_Snapshot が存在する場合、Top_Screen は、Resume_Prompt を表示すること。
3. Resume_Button は、「前回の続きから再開する(第 N 問目〜)」の形式で、再開時に表示される問題番号 N を含むラベルを表示すること。
4. Resume_Prompt は、Resume_Button の近くに、再開対象の Difficulty の表示名、Session 種別、Selected_Count、現在の正答数を表示すること。
5. Resume_Prompt は、「最初から始める」操作を表示すること。
6. 学習者が Resume_Button を押した場合、Quiz_App は、Progress_Snapshot から Session を復元し、Quiz_Screen を表示すること。
7. Session を復元する場合、Quiz_App は、出題順、各 Question の選択肢の表示順、各 Question の解答状況、現在の問題番号を、Progress_Snapshot と同一に復元すること。
8. Session を復元する場合、Quiz_App は、現在のスコアを、復元した解答状況から再計算した正答数とすること。
9. 現在の問題が解答済みの状態で保存されている場合、Quiz_Screen は、その問題を解答済みの状態(選択結果、正誤、解説)で表示し、次へ進む操作を提供すること。
10. 現在の問題が未解答の状態で保存されている場合、Quiz_Screen は、その問題を未解答の状態で表示すること。
11. Session を復元して Quiz_Screen を表示する場合、Quiz_App は、既存仕様どおり、見出しまたは操作可能な要素へキーボードフォーカスを移動すること。
12. Resume_Button は、キーボード操作のみで押下できること。
13. Unfinished_Snapshot が存在する間も、Top_Screen は、Difficulty の開始ボタンを引き続き操作可能にすること。
14. Unfinished_Snapshot が存在する状態で、学習者が Difficulty の開始ボタンを押した場合、Quiz_App は、保存中の進捗を破棄する旨の確認ダイアログを表示すること。
15. 学習者が確認ダイアログを承認した場合、Quiz_App は、Progress_Store をクリアし、新しい Session を開始すること。
16. 学習者が確認ダイアログをキャンセルした場合、Quiz_App は、Progress_Store を変更せず、Top_Screen の表示を維持すること。

### 要件 5: 最初から始める操作と保存データのクリア

**User Story:** 学習者として、不要になった途中データを消して最初から始めたい。新しい気持ちで学習するためである。

#### Acceptance Criteria

1. 学習者が Resume_Prompt の「最初から始める」を押した場合、Quiz_App は、Progress_Store をクリアし、Resume_Prompt を非表示にすること。
2. 「最初から始める」により Progress_Store がクリアされた場合、Quiz_App は、Top_Screen の表示を維持し、Difficulty と Question_Count_Option を学習者が選び直せる状態にすること。
3. Session が最終問題を終えて Result_Screen が表示された場合、Quiz_App は、Progress_Store をクリアすること。
4. 学習者が Result_Screen から Review_Session を開始した場合、Quiz_App は、新しい Review_Session の Progress_Snapshot で Progress_Store を置き換えること。
5. 学習者が Result_Screen から「もう一度」で新しい通常 Session を開始した場合、Quiz_App は、新しい通常 Session の Progress_Snapshot で Progress_Store を置き換えること。
6. Progress_Store のクリアに失敗した場合、Quiz_App は、Session または画面遷移を継続し、「保存済みの進捗を削除できませんでした」とステータス領域に表示すること。
7. 学習者が履歴を削除した場合、Quiz_App は、Progress_Store を変更しないこと。
8. 学習者が Quiz_Screen から Top_Screen へ戻る操作を行い、Session が未完了である場合、Quiz_App は、Progress_Store を変更せず、再開可能な状態を保持すること。

### 要件 6: 保存データの検証と破損時の扱い

**User Story:** 学習者として、保存データが壊れていてもアプリが正常に動いてほしい。学習を妨げられないためである。

#### Acceptance Criteria

1. Progress_Snapshot を読み込む場合、Quiz_App は、JSON として解析でき、保存形式のバージョンが対応済みの値であることを検証すること。
2. Progress_Snapshot を読み込む場合、Quiz_App は、Session 種別が通常またはレビューのいずれかであり、Difficulty が既存の 3 種類のいずれかであることを検証すること。
3. Progress_Snapshot を読み込む場合、Quiz_App は、出題順のすべての Question ID が、現在の Question_Data に存在し、保存された Difficulty に属し、重複していないことを検証すること。
4. Progress_Snapshot を読み込む場合、Quiz_App は、各 Question の選択肢の表示順が、その Question の選択肢数と同じ長さの順列であることを検証すること。
5. Progress_Snapshot を読み込む場合、Quiz_App は、現在の問題番号が 1 以上、出題数以下の整数であることを検証すること。
6. Progress_Snapshot を読み込む場合、Quiz_App は、解答状況の件数が出題数と一致し、各解答の選択位置が選択肢数の範囲内の整数であることを検証すること。
7. Progress_Snapshot を読み込む場合、Quiz_App は、現在の問題より前のすべての Question が解答済みであることを検証すること。
8. Progress_Snapshot を読み込む場合、Quiz_App は、現在の問題より後のすべての Question が未解答であることを検証すること。
9. Progress_Snapshot を読み込む場合、Quiz_App は、Selected_Count が出題順の Question 件数と一致することを検証すること。
10. Progress_Snapshot が 1 つでも検証に失敗した場合、Quiz_App は、Resume_Prompt を表示せず、Progress_Store をクリアし、通常の Top_Screen を表示すること。
11. Progress_Snapshot の読み込みが例外または読み取り失敗となった場合、Quiz_App は、Resume_Prompt を表示せず、Top_Screen を通常どおり表示すること。
12. Progress_Snapshot の検証失敗により Progress_Store をクリアした場合、Quiz_App は、「保存された進捗を読み込めなかったため、破棄しました」とステータス領域に表示すること。
13. Quiz_App は、Progress_Snapshot の読み込み中に発生する例外を、呼び出し元へ伝播させないこと。

### 要件 7: 保存データのシリアライズとラウンドトリップ

**User Story:** 開発者として、保存と復元が正確に対応していることを保証したい。再開後の状態が中断時と一致するためである。

#### Acceptance Criteria

1. Quiz_App は、Session から Progress_Snapshot を作る処理(シリアライザ)を提供すること。
2. Quiz_App は、JSON 文字列から Progress_Snapshot を解析し検証する処理(パーサ)を提供すること。
3. Quiz_App は、Progress_Snapshot から Session を復元する処理を提供すること。
4. 有効な Session をすべて対象として、Progress_Snapshot へのシリアライズ、JSON 文字列化、解析、Session への復元を順に行った結果は、元の Session と、出題順、選択肢の表示順、解答状況、現在の問題番号、正答数がそれぞれ等しいこと(ラウンドトリップ特性)。
5. 有効な Progress_Snapshot をすべて対象として、解析してから再度シリアライズした結果は、元の Progress_Snapshot と等価であること(ラウンドトリップ特性)。
6. 任意の文字列に対して、パーサは例外を投げず、検証結果として成功または失敗のいずれかを返すこと。

### 要件 8: 既存機能との整合と非機能制約

**User Story:** 保守担当者として、既存機能を壊さずに機能を追加したい。品質と運用性を維持するためである。

#### Acceptance Criteria

1. Quiz_App は、静的ファイルのみで動作し、サーバー側処理を使用しないこと。
2. Quiz_App は、進捗と出題数の選択を localStorage のみに保存すること。
3. Quiz_App は、既存の classic script 形式(ES モジュール形式を使用しない)で新規スクリプトを読み込み、`file://` でも動作すること。
4. Quiz_App は、新規ロジックを DOM に依存しない純粋関数として実装し、Node でテストできる UMD 風の公開形式にすること。
5. Quiz_App は、新しい UI 文字列をすべて `textContent` で設定し、`innerHTML` に外部由来の値を渡さないこと。
6. Quiz_App は、既存の History_Store の保存形式(`aws-quiz-app:history:v1`)と履歴表示の仕様を変更しないこと。
7. Quiz_App は、既存の難易度ごとの開始可否判定(出題可能な Question が 1 件以上)を維持すること。
8. 進捗の保存、解析、復元のいずれかで予期しない例外が発生した場合、Quiz_App は、既存のエラー表示(トップへ戻る導線を含む)を用いて通知し、画面操作を継続できる状態を保つこと。
9. Quiz_App は、Progress_Store への書き込みを、1 回の操作(解答または次へ)につき 1 回に限ること。
10. 360px 以上の Viewport_Width で表示する場合、Top_Screen は、Question_Count_Selector と Resume_Prompt を横スクロールなしで表示すること。
