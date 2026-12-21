# scoring-and-end

## Purpose

最終計分與遊戲結束。程式基準為分支 `yanchen184/chore-openspec-current-state`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動結束

全員完成結算時，若已是第 10 回合，或任一玩家分數達 60（擴充模式 80），系統 SHALL 把狀態設為已結束並記錄結束時間，不再進下一回合。「回合結束」與「完成結算」兩條路徑 SHALL 結果相同。

#### Scenario: 第 10 回合（ROUND-2）

- **WHEN** 第 10 回合全員完成結算，最高 5 分
- **THEN** 狀態為已結束，回合仍為 10

#### Scenario: 60 分（ROUND-2）

- **WHEN** 第 4 回合全員完成結算，有人 60 分
- **THEN** 狀態為已結束

#### Scenario: 未達條件（ROUND-2）

- **WHEN** 第 9 回合全員完成結算，最高 59 分
- **THEN** 進入第 10 回合選牌

#### Scenario: 擴充模式（ROUND-2b）

- **WHEN** 擴充模式最高 79 分與 80 分
- **THEN** 79 分繼續，80 分結束

### Requirement: 最終分數

最終分數 SHALL 等於計分軌上的累積分數，計算時不改寫它。名次 SHALL 依分數排序；同分時場上牌多者在前，再相同則並列，下一名跳號。

#### Scenario: 已有累積分數（SCORE-1）

- **WHEN** 執行最終計分
- **THEN** 每人最終分數等於計分軌分數，資料庫中的分數不變

### Requirement: 空場地計分

任一玩家場上沒牌時，最終計分 SHALL 照常完成。

#### Scenario: 場上沒牌與同分（SCORE-2）

- **WHEN** 有玩家場上沒牌，且有人同分
- **THEN** 計分成功；同分者場上牌多的名次在前，完全相同則並列

### Requirement: 結束後進入最終計分

多人遊戲頁在狀態變為已結束時 SHALL 立即打開「遊戲結束」視窗，再呼叫最終計分顯示名次與分數。每次讀取限時 5 秒，最多 3 次、間隔 1 秒（`src/lib/final-standings-loader.ts` 的 `DEFAULT_FINAL_STANDINGS_OPTIONS`）。讀取期間顯示「正在計算最終分數…」（`src/pages/MultiplayerGame.tsx` 的 `final-scores-loading`）。名次出來後，視窗在分數表上方 SHALL 依看畫面的玩家顯示自己的結果（`src/components/game/GameOutcomeBanner.tsx`，判定在 `src/lib/final-ranking.ts` 的 `getViewerOutcome`）：唯一第 1 名顯示「勝利」、與他人並列第 1 名顯示「平手」、其他名次顯示「落敗」與名次；單人房沒有對手，顯示「本局完成」與得分。

#### Scenario: 遊戲自動結束

- **WHEN** 狀態變為已結束
- **THEN** 顯示「遊戲結束」，名次與分數和資料庫一致；每位玩家的畫面依自己的名次顯示「勝利」「平手」或「落敗」（UI-7、EXP-1）

#### Scenario: 平手

- **WHEN** 兩位玩家最終分數與場上牌數都相同
- **THEN** 兩位都顯示第 1 名，兩人的畫面都顯示「平手」

#### Scenario: 單人局結束

- **WHEN** 一人房間的對局結束
- **THEN** 顯示「本局完成」與「你拿到 N 分」，不顯示勝負

#### Scenario: 最終計分讀不到

- **WHEN** 3 次讀取都失敗或逾時，且畫面上有玩家資料
- **THEN** 視窗照常顯示，以畫面上的分數排名，並顯示「無法從伺服器取得最終分數，以下是本機畫面上的分數。」、失敗原因與「重新取得分數」按鈕

#### Scenario: 最終計分讀不到且沒有玩家資料

- **WHEN** 3 次讀取都失敗，且畫面上沒有玩家資料
- **THEN** 視窗顯示「無法取得最終分數，請重試。」、失敗原因與「重新取得分數」按鈕

### Requirement: 再來一局

多人對局結束後，「遊戲結束」視窗 SHALL 提供「再來一局」按鈕（`rematch-btn`，單人模式不顯示）。第一個按的玩家以同樣人數與擴充設定開新房並成為房主，舊房記下新房（`rematch`），其他玩家的按鈕改為「加入再來一局」，按下加入同一間新房；伺服器只接受舊房成員、且舊房已結束（`src/services/multiplayer-game.ts` 的 `requestRematch`）。

#### Scenario: 開新房與加入

- **WHEN** 已結束的 3 人擴充局中，一位玩家按「再來一局」，另一位接著按
- **THEN** 新房為等待中、房主是第一位、成員依序是兩人、3 人、擴充；重按回到同一間（RM-2）

#### Scenario: 還沒結束或不是成員

- **WHEN** 對局還沒結束時要求再來一局，或非成員要求
- **THEN** 分別回「遊戲還沒結束」「不是這個房間的玩家」（RM-1、RM-3）

#### Scenario: 從畫面再來一局

- **WHEN** 結束畫面上第二位玩家按「再來一局」
- **THEN** 進入新房的等待畫面，房主的按鈕變成「加入再來一局」（TOUR-desktop、TOUR-mobile）

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動結束 | ROUND-2 | `tests/server/current-state.test.ts` | ROUND-2 %s：第 %i 回合、最高 %i 分 → %s | 已驗 |
| 自動結束 | ROUND-2b | `tests/server/current-state.test.ts` | ROUND-2b 擴充模式 80 分才結束 | 已驗 |
| 自動結束 | FULL-1 | `tests/server/full-game.test.ts` | FULL-1 固定牌序：沒人達 60 分，打滿 10 回合後結束，中途洗回棄牌，牌數守恆 | 已驗 |
| 自動結束 | FULL-2 | `tests/server/full-game.test.ts` | FULL-2 固定牌序：有人達 60 分，該回合結算完就結束，不打到第 10 回合 | 已驗 |
| 自動結束 | FULL-3 | `tests/server/full-game.test.ts` | FULL-3 隨機牌序：依規則在第 10 回合或有人達 60 分時結束，牌數守恆 | 已驗 |
| 自動結束 | — | `src/services/__tests__/round-transition.test.ts` | shouldEndGame | 已驗 |
| 最終分數 | SCORE-1 | `tests/server/current-state.test.ts` | SCORE-1 最終分數就是計分軌分數，計算時不改寫它 | 已驗 |
| 最終分數 | — | `src/lib/__tests__/final-ranking.test.ts` | rankFinalStandings | 已驗 |
| 空場地計分 | SCORE-2 | `tests/server/current-state.test.ts` | SCORE-2 場上沒牌也能計分；同分時場上數量多者勝，再相同則並列 | 已驗 |
| 結束後進入最終計分 | — | `src/lib/__tests__/final-standings-loader.test.ts` | 失敗兩次後第三次成功 | 已驗 |
| 結束後進入最終計分 | — | `src/lib/__tests__/final-standings-loader.test.ts` | 每次都不回應時以逾時錯誤結束 | 已驗 |
| 結束後進入最終計分 | — | `src/lib/__tests__/final-standings-loader.test.ts` | 平手：伺服器回來的兩位玩家同為第 1 名 | 已驗 |
| 結束後進入最終計分 | — | `src/lib/__tests__/final-standings-loader.test.ts` | 平手且結算讀取一直沒回應：改用本機資料，仍是兩位第 1 名並附錯誤原因 | 已驗 |
| 結束後進入最終計分 | — | `src/lib/__tests__/final-standings-loader.test.ts` | 結算讀取失敗且本機沒有玩家資料：丟出錯誤 | 已驗 |
| 結束後進入最終計分 | — | `src/lib/__tests__/final-ranking.test.ts` | getViewerOutcome | 已驗 |
| 結束後進入最終計分 | EXP-1 | `tests/server/table.ui.ts` | EXP-1 擴充版兩人只靠畫面打完：每回合選神器，第 10 回合或 80 分結束，結束畫面對得上資料庫 | 已驗 |
| 結束後進入最終計分 | UI-7 | `tests/server/current-state.ui.ts` | UI-7 兩人只靠畫面打完一局（第 10 回合或 60 分結束），結束畫面的名次與分數對得上資料庫 | 已驗 |
| 再來一局 | RM-1 | `tests/server/rematch.test.ts` | RM-1 對局還沒結束不能再來一局 | 已驗 |
| 再來一局 | RM-2 | `tests/server/rematch.test.ts` | RM-2 第一位開新房，其他人加入同一間，人數與擴充設定沿用 | 已驗 |
| 再來一局 | RM-3 | `tests/server/rematch.test.ts` | RM-3 非成員不能再來一局 | 已驗 |

- 原版同分規則的第二層（場上牌數相同後）以並列處理，規則書未寫更細的判定。
- 「平手」與「本局完成」的畫面文字只由 `getViewerOutcome` 單元測試與正式站單人局實測驗；本機畫面測試的兩人局沒有固定打出平手。
