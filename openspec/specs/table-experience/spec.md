# table-experience

## Purpose

玩家從畫面操作的流程。程式基準為分支 `yanchen184/chore-openspec-current-state`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 單人入口

首頁「單人遊戲」SHALL 讓玩家進入一人房間的選牌階段。首頁不顯示尚未完成的「本地對戰（經典）」入口（`src/pages/Home.tsx`）。

#### Scenario: 開始單人局（UI-1）

- **WHEN** 玩家輸入名字並開始
- **THEN** 看到 2 張可選的牌

### Requirement: 兩人第一回合

大廳 SHALL 讓兩位玩家建房、加入並打完第一回合。

#### Scenario: 2560×1440 完整回合（UI-2）

- **WHEN** 兩人選牌、賣牌、召喚並完成結算
- **THEN** 進入第 2 回合

### Requirement: 首頁建房與加入

首頁「創建遊戲」與「加入遊戲」SHALL 使用與 `/multiplayer` 相同的房間格式與大廳帳號身分：創建後進入 `/multiplayer/:gameId` 的等待室，其他玩家輸入房號加入同一間房。

#### Scenario: 從首頁建房並由第二人加入（UI-3）

- **WHEN** 玩家在首頁輸入名字並創建，第二位玩家在首頁輸入名字與房號加入，房主開局
- **THEN** 兩人進入同一間房的選牌階段，資料庫的房間狀態為選牌、玩家名字依座位排列

### Requirement: 空場地結束回合

有玩家場上沒牌時，最後一人結束回合後 SHALL 正常進入結算。

#### Scenario: 單人不召喚就結束（UI-4）

- **WHEN** 玩家結束回合，再按「回合結束」
- **THEN** 顯示結算中、沒有程式錯誤，之後進入第 2 回合

### Requirement: 操作按鈕不被遮擋

在 1440×900、1920×1080 與手機 390×844，手牌面板與記錄面板 SHALL 不蓋住「完成結算」、召喚、賣牌與結束回合等操作；手機寬度 SHALL 不需橫向捲動。

#### Scenario: 常見桌機尺寸（UI-5）

- **WHEN** 玩家以標準或縮小面板點「完成結算」
- **THEN** 點得到，並進入下一回合

#### Scenario: 手機尺寸（UI-6）

- **WHEN** 兩位玩家以 390×844 建房、選牌、賣牌、召喚並完成結算
- **THEN** 每個按鈕都點得到，頁面寬度不超過視窗

### Requirement: 從畫面打完一局

兩位玩家 SHALL 能只靠畫面操作打完一局（第 10 回合或有人達 60 分結束），超過石頭上限時從畫面丟石頭，結束畫面顯示的名次與分數和資料庫一致。

#### Scenario: 完整對局（UI-7）

- **WHEN** 每回合選牌、賣牌、超過上限先丟石頭、收牌、付得起就召喚、結束回合並完成結算
- **THEN** 達結束條件後顯示「遊戲結束」，名次、分數與玩家名稱和資料庫相同

### Requirement: 3 人與 4 人桌

3 人與 4 人房 SHALL 在每位玩家的頁面都顯示所有玩家，並能從畫面打完第 1 回合進入第 2 回合。

#### Scenario: 3 人與 4 人第一回合（TABLE-3、TABLE-4）

- **WHEN** 3 或 4 位玩家建房、加入、選牌、召喚並完成結算
- **THEN** 每一頁都列出所有玩家，房間進入第 2 回合

### Requirement: 重新整理後還原

行動階段重新整理頁面後，畫面 SHALL 依資料庫還原手牌、場上、石頭與輪到誰，玩家可繼續操作。

#### Scenario: 行動階段重新整理（RECONNECT-1）

- **WHEN** 玩家在行動階段重新整理頁面
- **THEN** 手牌、場上、石頭與輪次和資料庫相同，玩家能打完該回合

### Requirement: 從畫面打完擴充版一局

兩位玩家 SHALL 能只靠畫面打完擴充版，每回合選神器，結束畫面的名次與分數和資料庫一致。

#### Scenario: 擴充版完整對局（EXP-1）

- **WHEN** 每回合選神器、選牌、召喚、結束回合並完成結算
- **THEN** 第 10 回合或有人達 80 分後顯示「遊戲結束」，名次與分數和資料庫相同

### Requirement: 超過石頭上限時丟石

超過石頭上限時，右側欄 SHALL 顯示每種石頭的丟石按鈕；按下後到伺服器回覆前按鈕 SHALL 鎖住，回覆後（接受、拒絕或出錯）解鎖；石頭回到上限內時按鈕消失（`src/components/game/RightSidebar.tsx`）。

#### Scenario: 連點只丟一顆

- **WHEN** 請求還沒回覆時再按一次丟石按鈕
- **THEN** 只送出一次請求；回覆後按鈕解鎖

#### Scenario: 總數不變仍解鎖

- **WHEN** 同一次更新裡別的效果 +1、丟石 -1，畫面石頭總數不變
- **THEN** 回覆後按鈕仍解鎖，可以繼續丟

### Requirement: 桌機與手機走完整流程

桌機 1440×900 與手機 390×844 SHALL 能從登入提示、狩獵、行動、結算、遊戲結束、再來一局的等待房走到返回大廳；每個畫面沒有橫向捲動，可點的按鈕、連結與輸入框寬高都至少 44 px。操作紀錄與棄置牌堆按鈕在桌機 SHALL 放在左、右欄底部，不蓋住場上區與玩家計數。

#### Scenario: 桌機走訪（TOUR-desktop）

- **WHEN** 1440×900 視窗依序開啟未登入提示、狩獵、行動、結算、遊戲結束、再來一局的等待房、返回大廳、非房間成員與連線失敗畫面
- **THEN** 每個畫面橫向溢出為 0，沒有小於 44 px 的點擊目標，結束畫面的名次與分數和資料庫相同

#### Scenario: 手機走訪（TOUR-mobile）

- **WHEN** 390×844 視窗走同一組畫面
- **THEN** 每個畫面橫向溢出為 0，沒有小於 44 px 的點擊目標

### Requirement: 桌機對局版面對齊目標稿

桌機 1440×900 行動階段 SHALL 依 `docs/pixel-match/targets/1440-playing.png` 排版：手牌面板距左右各 332 px、距底 20 px、標準高度 348 px（`src/index.css`），左右欄的玩家卡片完整顯示、不被欄底截斷；中央捲動區止於手牌面板上緣（`src/pages/MultiplayerGame.tsx` `HAND_PANEL_INSET`），面板下方不露出場上卡片；左欄玩家資訊優先，操作紀錄只佔剩餘高度（`src/components/game/LeftSidebar.tsx`）。自己的玩家區不顯示手牌預覽列，自己的手牌只在「我的手牌」面板顯示；對手玩家區顯示手牌張數（`src/components/game/PlayersFieldArea.tsx`）。與目標稿的字級差 SHALL ≤ 2 px、間距差 ≤ 4 px；超出的項目在 `docs/pixel-match/README.md` 差異表註明原因。

#### Scenario: 1440 行動階段（TOUR-desktop）

- **WHEN** 1440×900 視窗進入行動階段
- **THEN** 截圖 `desktop-04-action.png` 與目標稿逐區比對，差異都在容差內或已在差異表說明

### Requirement: 手機行動階段本回合牌與場上怪獸不超出視窗

手機 390×844 行動階段，玩家區塊同時有本回合牌與場上怪獸時，「本回合牌」與「場上怪獸」兩個區塊 SHALL 上下排列、各自完整在視窗內，寬度至少 200 px；區塊內放不下的牌在該區塊的牌列內橫向捲動（`src/components/game/PlayersFieldArea.tsx`，`lg` 以上維持左右並排）。小卡寬高由 `src/index.css` 的 `--vale-card-w`、`--vale-card-h` 決定：640 px 以下 8.5rem × 12.75rem，本回合兩張牌並排不需捲動；640 px 以上 10.5rem × 15.75rem。640 px 以下小卡底部顯示名稱與兩行效果摘要（`card-summary`），點擊開啟完整效果視窗（`src/components/game/Card.tsx`，視窗掛在 `document.body`）。手機目標稿 `docs/pixel-match/targets/390-playing.png`。

#### Scenario: 390 行動階段（LAYOUT-390）

- **WHEN** 390×844 視窗打到某位玩家同時有本回合牌與場上怪獸的行動階段
- **THEN** `turn-cards-section` 與 `field-cards-section` 的左緣 ≥ 0、右緣 ≤ 390、寬度 ≥ 200 px
- **THEN** 每張本回合牌都在 0～390 內，所在牌列沒有橫向捲動，摘要有文字
- **THEN** 點第一張牌的摘要開啟完整效果視窗，視窗在視窗範圍內，按關閉後消失

### Requirement: 行動紀錄顯示中文

行動紀錄 SHALL 以中文名稱顯示每一種動作代碼（`src/lib/action-log-labels.ts` 的 `ACTION_LABELS`，含召喚效果 `card_effect`）；未知代碼顯示「其他動作」，不顯示原始代碼。

#### Scenario: 召喚效果寫入紀錄

- **WHEN** 召喚效果寫入一筆 `card_effect` 紀錄
- **THEN** 行動紀錄顯示「召喚效果」

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 單人入口 | UI-1 | `tests/server/current-state.ui.ts` | UI-1 單人：從首頁進入，建立一人房間並進入選牌 | 已驗 |
| 兩人第一回合 | UI-2 | `tests/server/current-state.ui.ts` | UI-2 兩人：建房、選牌、賣牌、召喚、結算，進入第 2 回合（視窗 2560×1440） | 已驗 |
| 首頁建房與加入 | UI-3 | `tests/server/current-state.ui.ts` | UI-3 首頁「創建遊戲」「加入遊戲」：建房進等待室，第二人以房號加入，開局進選牌 | 已驗 |
| 空場地結束回合 | UI-4 | `tests/server/current-state.ui.ts` | UI-4 場上沒牌時結束回合，正常進結算再進第 2 回合 | 已驗 |
| 操作按鈕不被遮擋 | UI-5 | `tests/server/current-state.ui.ts` | UI-5 1440×900 與 1920×1080 的標準、縮小模式都點得到「完成結算」 | 已驗 |
| 操作按鈕不被遮擋 | UI-6 | `tests/server/current-state.ui.ts` | UI-6 手機 390×844：建房、選牌、賣牌、召喚、結算都點得到，畫面不需橫向捲動 | 已驗 |
| 從畫面打完一局 | UI-7 | `tests/server/current-state.ui.ts` | UI-7 兩人只靠畫面打完一局（第 10 回合或 60 分結束），結束畫面的名次與分數對得上資料庫 | 已驗 |
| 行動紀錄顯示中文 | — | `src/lib/__tests__/action-log-labels.test.ts` | 掃得到寫入點（含召喚效果 card_effect） | 已驗 |
| 行動紀錄顯示中文 | — | `src/lib/__tests__/action-log-labels.test.ts` | 每個寫入的代碼都有中文名稱 | 已驗 |
| 行動紀錄顯示中文 | — | `src/lib/__tests__/action-log-labels.test.ts` | card_effect 顯示為中文；未知代碼不顯示原始代碼 | 已驗 |
| 3 人與 4 人桌 | TABLE-3 | `tests/server/table.ui.ts` | TABLE-3 3 人：每一頁都顯示所有玩家，打完第 1 回合進第 2 回合 | 已驗 |
| 3 人與 4 人桌 | TABLE-4 | `tests/server/table.ui.ts` | TABLE-4 4 人：每一頁都顯示所有玩家，打完第 1 回合進第 2 回合 | 已驗 |
| 重新整理後還原 | RECONNECT-1 | `tests/server/table.ui.ts` | RECONNECT-1 行動階段重新整理頁面，手牌、場上、石頭與輪次照資料庫還原，並能繼續打完回合 | 已驗 |
| 從畫面打完擴充版一局 | EXP-1 | `tests/server/table.ui.ts` | EXP-1 擴充版兩人只靠畫面打完：每回合選神器，第 10 回合或 80 分結束，結束畫面對得上資料庫 | 已驗 |
| 超過石頭上限時丟石 | — | `src/components/game/__tests__/RightSidebar.discard.test.tsx` | 請求進行中鎖住，連點只送出一次；伺服器回覆後解鎖 | 已驗 |
| 超過石頭上限時丟石 | — | `src/components/game/__tests__/RightSidebar.discard.test.tsx` | 伺服器接受後畫面上的石頭數沒變，按鈕仍解鎖 | 已驗 |
| 超過石頭上限時丟石 | — | `src/components/game/__tests__/RightSidebar.discard.test.tsx` | 伺服器拒絕時解鎖，可以再試 | 已驗 |
| 超過石頭上限時丟石 | — | `src/components/game/__tests__/RightSidebar.discard.test.tsx` | 請求丟錯時解鎖，可以再試 | 已驗 |
| 超過石頭上限時丟石 | — | `src/components/game/__tests__/RightSidebar.discard.test.tsx` | 石頭降到上限內時按鈕消失 | 已驗 |
| 超過石頭上限時丟石 | DISCARD-1 | `tests/server/table.ui.ts` | DISCARD-1 丟石：伺服器先推送新的石頭數再回覆結果，按鈕解鎖時畫面已是新的石頭數 | 已驗 |
| 桌機與手機走完整流程 | TOUR-desktop | `tests/server/tour.ui.ts` | TOUR-desktop 1440px 全流程截圖與點擊目標量測 | 已驗 |
| 桌機與手機走完整流程 | TOUR-mobile | `tests/server/tour.ui.ts` | TOUR-mobile 390px 全流程截圖與點擊目標量測 | 已驗 |
| 桌機對局版面對齊目標稿 | TOUR-desktop | `tests/server/tour.ui.ts` | TOUR-desktop 1440px 全流程截圖與點擊目標量測 | 已驗 |
| 手機行動階段本回合牌與場上怪獸不超出視窗 | LAYOUT-390 | `tests/server/field-layout.ui.ts` | LAYOUT-390 行動階段本回合牌與場上怪獸區塊都在視窗內 | 已驗 |

- 重連只測重新整理頁面，未在畫面測試中測網路中斷；斷線處理由 `db-remote.test.ts` 以假 WebSocket 驗。
- 畫面測試丟石前先等畫面石頭數等於資料庫（`tests/server/ui-helpers.ts` 的 `discardExcess`）。
- UI-7 與 EXP-1 打法固定（每回合賣一張、收一張），不涵蓋各牌效果的選擇。
- 手機上手牌面板展開時佔畫面大半，可縮小；場上區域在面板內捲動。
- UI-2 與 UI-5 的捕捉牌由測試指定，以便固定賣牌與召喚的內容。
- 對局版面與目標稿的比對是人工逐區量測截圖（`docs/pixel-match/`），測試不自動斷言像素值；已有桌機 1440 與手機 390 行動階段兩張目標稿，結算等其他階段沒有目標稿。
