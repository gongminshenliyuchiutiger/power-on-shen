/**
 * 《電力啟動 POWER ON!》3D 網頁桌遊 UI 控制器
 * 負責：3D 場景與規則引擎雙向綁定、手牌/場上牌/城市渲染、3D 六角碳塔微調、
 * 左下角吉祥物自由拖曳（滑鼠 + 觸控）與全站 Font Awesome 介面更新
 */

import { PowerOnScene3D, renderCardCanvas } from './scene3d.js';
import { PowerOnGame } from './game.js';
import { sound } from './sound.js';
import { RENEWABLE_TYPES, createGameDeck, createCityDeck } from './cards.js';

let scene3d;
let game;
let activeTab = 'hand';
let selectedPlayerCount = 3;
let seatConfigs = [
  { name: '玩家 1', isAI: false },
  { name: '電腦玩家 2', isAI: true },
  { name: '電腦玩家 3', isAI: true },
  { name: '電腦玩家 4', isAI: true },
];
let isDropping = false;

const el = {
  canvasContainer: document.getElementById('canvas-container'),
  turnBanner: document.getElementById('turn-banner'),
  hudAp: document.getElementById('hud-ap'),
  hudPower: document.getElementById('hud-power'),
  hudRenew: document.getElementById('hud-renew'),
  hudTower: document.getElementById('hud-tower'),
  cityDeckLeft: document.getElementById('city-deck-left'),
  gameDeckLeft: document.getElementById('game-deck-left'),
  playersList: document.getElementById('players-list'),
  gameLog: document.getElementById('game-log'),
  sidePanel: document.getElementById('side-panel'),
  promptBanner: document.getElementById('prompt-banner'),
  promptText: document.getElementById('prompt-text'),
  promptButtons: document.getElementById('prompt-buttons'),
  towerPanel: document.getElementById('tower-control-panel'),
  towerRemain: document.getElementById('tower-remaining-badge'),
  sliderX: document.getElementById('slider-x'),
  sliderZ: document.getElementById('slider-z'),
  sliderRot: document.getElementById('slider-rot'),
  btnCenterBlock: document.getElementById('btn-center-block'),
  btnDropBlock: document.getElementById('btn-drop-block'),
  dockCardsArea: document.getElementById('dock-cards-area'),
  handCount: document.getElementById('hand-count'),
  supplyCount: document.getElementById('supply-count'),
  cityCount: document.getElementById('city-count'),
  btnPowerRenew: document.getElementById('btn-power-renew'),
  btnPowerCoal: document.getElementById('btn-power-coal'),
  btnPowerGas: document.getElementById('btn-power-gas'),
  btnPowerNuclear: document.getElementById('btn-power-nuclear'),
  btnEndTurn: document.getElementById('btn-end-turn'),
  modalStart: document.getElementById('modal-start'),
  modalRules: document.getElementById('modal-rules'),
  modalHandoff: document.getElementById('modal-handoff'),
  modalCardZoom: document.getElementById('modal-card-zoom'),
  zoomTitle: document.getElementById('zoom-title'),
  zoomCanvasWrap: document.getElementById('zoom-canvas-wrap'),
  zoomInfo: document.getElementById('zoom-info'),
  btnZoomAction: document.getElementById('btn-zoom-action'),
  modalGallery: document.getElementById('modal-gallery'),
  galleryGrid: document.getElementById('gallery-grid'),
  handoffTitle: document.getElementById('handoff-title'),
  seatConfigList: document.getElementById('seat-config-list'),
  modalGameOver: document.getElementById('modal-gameover'),
  gameoverRankings: document.getElementById('gameover-rankings'),
  mascot: document.getElementById('mascot-widget'),
};

let pendingZoomAction = null;
let currentGalleryFilter = 'all';

function init() {
  // 在手機版預設收合右側戰況面板，讓 3D 桌面更開闊
  if (window.innerWidth <= 768) {
    el.sidePanel.classList.add('collapsed');
  }

  scene3d = new PowerOnScene3D(el.canvasContainer, {
    onSupplyClick: (idx) => handleSupplyInteract(idx),
    onCityClick: (idx) => handleCityInteract(idx),
    onPlayerPlantClick: (plant) => handlePlantQuickClick(plant),
  });

  game = new PowerOnGame(scene3d, renderState, appendLog);

  bindToolbarEvents();
  bindTowerEvents();
  bindModalEvents();
  renderSeatConfigUI();
  initDraggableMascot();

  // 先建立一局背景預覽讓 3D 桌面立刻生動呈現
  game.startNewGame(getActiveSeatConfigs());
}

function getActiveSeatConfigs() {
  return seatConfigs.slice(0, selectedPlayerCount).map((c) => ({ ...c }));
}

function renderSeatConfigUI() {
  el.seatConfigList.innerHTML = '';
  for (let i = 0; i < selectedPlayerCount; i++) {
    const cfg = seatConfigs[i];
    const row = document.createElement('div');
    row.className = 'seat-row';
    row.innerHTML = `
      <input type="text" class="seat-name-input" value="${cfg.name}" maxlength="14" aria-label="玩家 ${i + 1} 名稱" />
      <button type="button" class="seat-role-toggle ${cfg.isAI ? 'role-ai' : 'role-human'}">
        <i class="${cfg.isAI ? 'fa-solid fa-desktop' : 'fa-solid fa-user'}"></i>
        <span>${cfg.isAI ? '電腦玩家' : '真人玩家'}</span>
      </button>
    `;
    const input = row.querySelector('.seat-name-input');
    input.addEventListener('input', () => {
      seatConfigs[i].name = input.value.trim() || `玩家 ${i + 1}`;
    });
    const toggle = row.querySelector('.seat-role-toggle');
    toggle.addEventListener('click', () => {
      seatConfigs[i].isAI = !seatConfigs[i].isAI;
      if (!seatConfigs[i].isAI && seatConfigs[i].name.includes('電腦')) {
        seatConfigs[i].name = `玩家 ${i + 1}`;
      } else if (seatConfigs[i].isAI && seatConfigs[i].name === `玩家 ${i + 1}`) {
        seatConfigs[i].name = `電腦玩家 ${i + 1}`;
      }
      renderSeatConfigUI();
    });
    el.seatConfigList.appendChild(row);
  }
}

function appendLog(message, type = 'info') {
  const item = document.createElement('div');
  item.className = `log-item ${type}`;
  const iconMap = {
    system: 'fa-solid fa-gear',
    action: 'fa-solid fa-hand-sparkles',
    power: 'fa-solid fa-bolt',
    city: 'fa-solid fa-star',
    danger: 'fa-solid fa-burst',
    special: 'fa-solid fa-wand-magic-sparkles',
    warn: 'fa-solid fa-circle-exclamation',
    info: 'fa-solid fa-circle-info',
  };
  item.innerHTML = `<i class="${iconMap[type] || iconMap.info}"></i> ${message}`;
  el.gameLog.prepend(item);
  while (el.gameLog.children.length > 40) {
    el.gameLog.removeChild(el.gameLog.lastChild);
  }
}

function isCurrentHumanActive(s) {
  if (!s) return false;
  const curr = s.players[s.currentPlayerIndex];
  return curr && !curr.isAI && s.phase !== 'handoff' && s.phase !== 'gameover';
}

function getDisplayPlayer(s) {
  const curr = s.players[s.currentPlayerIndex];
  if (curr && !curr.isAI) return curr;
  return s.players.find((p) => !p.isAI) || s.players[0];
}

function handleSupplyInteract(idx) {
  const s = game.state;
  if (!isCurrentHumanActive(s)) return;
  if (s.phase === 'pick_supply' && s.pendingAction?.type === 'free_take') {
    game.takeSupplyCard(idx, true);
  } else if (s.phase === 'playing') {
    game.takeSupplyCard(idx, false);
  }
}

function handleCityInteract(idx) {
  const s = game.state;
  if (!isCurrentHumanActive(s)) return;
  if (s.phase === 'pick_city') {
    game.resolveCityDiscount(idx);
  } else if (s.phase === 'playing') {
    game.claimCity(idx);
  }
}

function handlePlantQuickClick(plant) {
  const s = game.state;
  if (!isCurrentHumanActive(s) || s.phase !== 'playing') return;
  if (RENEWABLE_TYPES.includes(plant.category)) {
    game.activateRenewables();
  } else {
    game.startNonRenewablePower(plant.category, 1);
  }
}

function renderState(s) {
  if (!s) return;
  const curr = s.players[s.currentPlayerIndex];
  const viewPlayer = getDisplayPlayer(s);
  const isMyTurn = isCurrentHumanActive(s);

  // 多人熱座換手保護遮罩
  if (s.phase === 'handoff' && !curr.isAI) {
    el.handoffTitle.textContent = `第 ${s.round} 回合 — 輪到【${curr.name}】`;
    el.modalHandoff.classList.remove('hidden');
  } else {
    el.modalHandoff.classList.add('hidden');
  }

  // 頂部 HUD
  el.turnBanner.innerHTML = !curr.isAI
    ? `<i class="fa-solid fa-user-check"></i> 第 ${s.round} 回合・輪到 ${curr.name} 行動`
    : `<i class="fa-solid fa-robot fa-spin"></i> 第 ${s.round} 回合・${curr.name} 思考中...`;

  el.hudAp.textContent = `${s.ap} / 3`;
  el.hudPower.textContent = `${s.turnPower}`;
  el.hudRenew.textContent = `${s.renewablePower}`;
  el.hudTower.textContent = `${scene3d.getTowerHeight()} 層`;
  el.cityDeckLeft.textContent = `${s.cityDeck.length}`;
  el.gameDeckLeft.textContent = `${s.gameDeck.length}`;

  el.handCount.textContent = `${viewPlayer.hand.length}`;
  el.supplyCount.textContent = `${s.supply.filter((c) => c !== null).length}`;
  el.cityCount.textContent = `${s.cities.filter((c) => c !== null).length}`;

  // 玩家列表
  el.playersList.innerHTML = s.players
    .map((p, i) => {
      const isActive = i === s.currentPlayerIndex;
      const icon = p.isAI ? 'fa-solid fa-microchip' : 'fa-solid fa-user-astronaut';
      return `
        <div class="player-row ${isActive ? 'active-turn' : ''}">
          <div class="player-meta">
            <div class="player-name"><i class="${icon}"></i> ${p.name}</div>
            <div class="player-sub">
              <span><i class="fa-solid fa-clone"></i> 手牌 ${p.hand.length}</span>
              <span><i class="fa-solid fa-industry"></i> 電廠 ${p.plants.length}</span>
            </div>
          </div>
          <div class="player-stars">
            <i class="fa-solid fa-star"></i> ${p.stars}
          </div>
        </div>
      `;
    })
    .join('');

  // 特殊功能卡操作提示條
  if (isMyTurn && s.phase === 'pick_city') {
    el.promptBanner.classList.remove('hidden');
    el.promptText.textContent = `請點擊場上 1 張城市卡，讓它本回合用電需求 -${s.pendingAction.amount}！`;
    el.promptButtons.innerHTML = '';
    activeTab = 'cities';
    syncTabUI();
  } else if (isMyTurn && s.phase === 'pick_supply') {
    el.promptBanner.classList.remove('hidden');
    el.promptText.textContent = `功能卡獎勵：請從場上免費選擇 ${s.pendingAction.remaining} 張牌！`;
    el.promptButtons.innerHTML = '';
    activeTab = 'supply';
    syncTabUI();
  } else if (isMyTurn && s.phase === 'pick_target') {
    el.promptBanner.classList.remove('hidden');
    el.promptText.textContent = '核安疑慮：請選擇要拆除核能發電廠的對手：';
    el.promptButtons.innerHTML = s.pendingAction.targets
      .map((tid) => {
        const tp = s.players.find((p) => p.id === tid);
        return `<button data-target="${tid}"><i class="fa-solid fa-radiation"></i> ${tp.name}</button>`;
      })
      .join('');
    el.promptButtons.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => game.resolveNuclearSafety(Number(btn.dataset.target)));
    });
  } else {
    el.promptBanner.classList.add('hidden');
  }

  // 3D 六角碳排放堆疊控制面板
  if (isMyTurn && s.phase === 'stacking' && s.stackingTask) {
    el.towerPanel.classList.remove('hidden');
    el.towerRemain.textContent = `剩餘 ${s.stackingTask.remainingBlocks} / ${s.stackingTask.totalBlocks} 顆`;
  } else {
    el.towerPanel.classList.add('hidden');
  }

  // 發電按鈕可用狀態
  const canPlay = isMyTurn && s.phase === 'playing' && !s.towerCollapsedThisTurn;
  const hasAvailRenew = viewPlayer.plants.some(
    (pl) => RENEWABLE_TYPES.includes(pl.category) && !s.activatedPlantIds.includes(pl.id)
  );
  const canType = (t) =>
    canPlay &&
    s.ap > 0 &&
    viewPlayer.plants.some((pl) => pl.category === t && !s.activatedPlantIds.includes(pl.id)) &&
    Boolean(game.computeFuelPlan(viewPlayer, t, 1));

  el.btnPowerRenew.disabled = !(canPlay && hasAvailRenew);
  el.btnPowerCoal.disabled = !canType('coal');
  el.btnPowerGas.disabled = !canType('gas');
  el.btnPowerNuclear.disabled = !canType('nuclear');
  el.btnEndTurn.disabled = !(isMyTurn && s.phase === 'playing');

  // 渲染底部卡片區
  renderDockCards(s);

  // 遊戲結束彈窗
  if (s.phase === 'gameover') {
    const sorted = [...s.players].sort((a, b) => b.stars - a.stars);
    el.gameoverRankings.innerHTML = sorted
      .map((p, idx) => {
        const isWin = s.winnerIds.includes(p.id);
        return `
          <div class="rank-item ${isWin ? 'winner' : ''}">
            <div>
              <strong>#${idx + 1} ${p.name}</strong>
              <div style="font-size:0.76rem;color:#94a3b8;margin-top:2px;">
                <i class="fa-solid fa-city"></i> 點亮 ${p.cities.length} 座城市 ・
                <i class="fa-solid fa-industry"></i> ${p.plants.length} 座電廠
              </div>
            </div>
            <div class="player-stars">
              <i class="fa-solid fa-star"></i> ${p.stars}
            </div>
          </div>
        `;
      })
      .join('');
    el.modalGameOver.classList.remove('hidden');
  }
}

function renderDockCards(s) {
  const viewPlayer = getDisplayPlayer(s);
  const isMyTurn = isCurrentHumanActive(s);
  el.dockCardsArea.innerHTML = '';

  if (s.phase === 'handoff') {
    el.dockCardsArea.innerHTML = `<div class="empty-hint"><i class="fa-solid fa-user-shield"></i> 換手保護中，手牌已暫時隱藏...</div>`;
    return;
  }

  if (activeTab === 'hand') {
    if (viewPlayer.hand.length === 0) {
      el.dockCardsArea.innerHTML = `<div class="empty-hint"><i class="fa-solid fa-hand"></i> 目前沒有手牌，可從場上拿牌補充！</div>`;
      return;
    }
    viewPlayer.hand.forEach((card, idx) => {
      const canPlayNow = isMyTurn && s.phase === 'playing' && s.ap > 0 && card.kind !== 'fuel';
      const actionLabel = card.kind === 'plant' ? '興建此發電廠 (1 行動)' : '打出此功能卡 (1 行動)';
      const div = createUnifiedCardElement(card, 'game', {
        hintHtml: `<i class="${card.icon}"></i> ${card.kind === 'fuel' ? '點擊放大檢視' : '點擊出牌'}`,
        onZoom: () =>
          openCardZoom(card, 'game', {
            actionText: canPlayNow ? actionLabel : null,
            onAction: canPlayNow ? () => game.playHandCard(idx) : null,
          }),
      });
      div.addEventListener('click', () => {
        if (card.kind === 'fuel') {
          openCardZoom(card, 'game');
          return;
        }
        if (!isMyTurn) {
          openCardZoom(card, 'game');
          return;
        }
        game.playHandCard(idx);
      });
      el.dockCardsArea.appendChild(div);
    });
  } else if (activeTab === 'supply') {
    const validSupplyCount = s.supply.filter((c) => c !== null).length;
    if (validSupplyCount === 0) {
      el.dockCardsArea.innerHTML = `<div class="empty-hint"><i class="fa-solid fa-layer-group"></i> 場上目前沒有牌。</div>`;
      return;
    }
    s.supply.forEach((card, idx) => {
      if (!card) return;
      const isFree = s.phase === 'pick_supply';
      const canTake = isMyTurn && (isFree || (s.phase === 'playing' && s.ap > 0));
      const hint = isFree ? '點擊免費取得' : '點擊拿到手牌 (1 行動)';
      const div = createUnifiedCardElement(card, 'game', {
        hintHtml: `<i class="${card.icon}"></i> ${hint}`,
        onZoom: () =>
          openCardZoom(card, 'game', {
            actionText: canTake ? (isFree ? '免費拿取此牌' : '拿到手牌 (1 行動)') : null,
            onAction: canTake ? () => handleSupplyInteract(idx) : null,
          }),
      });
      div.addEventListener('click', () => handleSupplyInteract(idx));
      el.dockCardsArea.appendChild(div);
    });
  } else if (activeTab === 'cities') {
    const validCityCount = s.cities.filter((c) => c !== null).length;
    if (validCityCount === 0) {
      el.dockCardsArea.innerHTML = `<div class="empty-hint"><i class="fa-solid fa-lightbulb"></i> 本回合城市卡皆已點亮，結束回合後將補上新城市！</div>`;
      return;
    }
    s.cities.forEach((city, idx) => {
      if (!city) return;
      const discount = s.cityDiscounts[city.id] || 0;
      const need = Math.max(0, city.demand - discount);
      const canClaim = isMyTurn && s.turnPower >= need && !s.towerCollapsedThisTurn;
      const isPickDiscount = isMyTurn && s.phase === 'pick_city';
      const hint = isPickDiscount
        ? '<i class="fa-solid fa-wand-magic-sparkles"></i> 套用減免'
        : canClaim
        ? '<i class="fa-solid fa-check-circle"></i> 點擊點亮'
        : '<i class="fa-solid fa-lock"></i> 電力尚不足';

      const div = createUnifiedCardElement(city, 'city', {
        discount,
        highlight: canClaim || isPickDiscount,
        hintHtml: hint,
        onZoom: () =>
          openCardZoom(city, 'city', {
            discount,
            actionText: isPickDiscount ? '套用用電減免' : canClaim ? '消耗電力點亮此城市' : null,
            onAction: isPickDiscount || canClaim ? () => handleCityInteract(idx) : null,
          }),
      });
      div.addEventListener('click', () => handleCityInteract(idx));
      el.dockCardsArea.appendChild(div);
    });
  }
}

/**
 * 與 3D 桌面 100% 共用同一套精繪牌面（直式俐落圓角卡牌 + 右上角放大檢視按鈕）
 */
function createUnifiedCardElement(
  card,
  type = 'game',
  { discount = 0, highlight = false, hintHtml = '', onZoom = null } = {}
) {
  const div = document.createElement('div');
  div.className = `game-card-unified ${highlight ? 'card-highlight' : ''}`;
  const infoText = card.fact || card.desc || '';
  div.title =
    type === 'city'
      ? `${card.name}｜星星 ${card.stars}｜所需電力 ${Math.max(0, card.demand - discount)}`
      : `${card.name} (${card.enName || ''})\n${card.costText}\n${infoText}`;

  const canvas = renderCardCanvas(card, type, { discount, highlight });
  canvas.className = 'card-canvas-face';
  div.appendChild(canvas);

  if (onZoom) {
    const zoomBtn = document.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.className = 'card-zoom-btn';
    zoomBtn.title = '放大檢視牌卡詳細內容';
    zoomBtn.innerHTML = '<i class="fa-solid fa-magnifying-glass-plus"></i>';
    zoomBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onZoom();
    });
    div.appendChild(zoomBtn);
  }

  if (hintHtml) {
    const badge = document.createElement('div');
    badge.className = 'card-hover-hint';
    badge.innerHTML = hintHtml;
    div.appendChild(badge);
  }
  return div;
}

/**
 * 開啟單張牌卡大圖放大檢視彈窗
 */
function openCardZoom(card, type = 'game', { discount = 0, actionText = null, onAction = null } = {}) {
  el.zoomCanvasWrap.innerHTML = '';
  const canvas = renderCardCanvas(card, type, { discount, highlight: false });
  el.zoomCanvasWrap.appendChild(canvas);

  if (type === 'city') {
    const effective = Math.max(0, card.demand - discount);
    const starsIcons = Array.from({ length: card.stars })
      .map(() => '<i class="fa-solid fa-star" style="color:#f59e0b"></i>')
      .join(' ');
    el.zoomTitle.innerHTML = `<i class="fa-solid fa-lightbulb"></i> 城市卡・${card.name}`;
    el.zoomInfo.innerHTML = `
      <h3>${card.name}</h3>
      <div class="zoom-en">CITY POWER REQUIREMENT</div>
      <div class="zoom-tag">${starsIcons} &nbsp; 獲得 ${card.stars} 顆星星</div>
      <div class="zoom-fact-box">
        <div><strong><i class="fa-solid fa-bolt"></i> 本回合所需電力：</strong>${effective}${discount ? `（原需求 ${card.demand}，已折抵 -${discount}）` : ''}</div>
        <div class="zoom-en-fact">當本回合累積發電量達標時，可點亮此城市卡並獲得對應星星分數。</div>
      </div>
    `;
  } else {
    el.zoomTitle.innerHTML = `<i class="${card.icon}"></i> 牌卡詳細檢視・${card.name}`;
    const powerLabel =
      card.kind === 'plant'
        ? `發電量 ${card.power}${card.carbon > 0 ? ` ｜ 碳排放 ${card.carbon} 顆` : ' ｜ 零碳排放'}`
        : card.costText;
    el.zoomInfo.innerHTML = `
      <h3>${card.name}</h3>
      <div class="zoom-en">${card.enName || ''}</div>
      <div class="zoom-tag"><i class="${card.icon}"></i> ${powerLabel}</div>
      <div class="zoom-fact-box">
        <div><strong><i class="fa-solid fa-circle-info"></i> 發電／使用條件：</strong>${card.desc || card.costText}</div>
        ${
          card.fact && card.fact !== card.desc
            ? `<div style="margin-top:8px;"><strong><i class="fa-solid fa-book-open"></i> 能源小知識：</strong>${card.fact}</div>`
            : ''
        }
        ${card.enFact ? `<div class="zoom-en-fact">${card.enFact}</div>` : ''}
      </div>
    `;
  }

  pendingZoomAction = onAction;
  if (actionText && onAction) {
    el.btnZoomAction.innerHTML = `<i class="fa-solid fa-check"></i> ${actionText}`;
    el.btnZoomAction.classList.remove('hidden');
  } else {
    el.btnZoomAction.classList.add('hidden');
  }

  el.modalCardZoom.classList.remove('hidden');
}

/**
 * 渲染全套牌卡總覽圖鑑（61 張遊戲卡 + 15 張城市卡依種類彙整）
 */
function renderCardGallery(filter = 'all') {
  currentGalleryFilter = filter;
  el.galleryGrid.innerHTML = '';

  const allGameCards = createGameDeck(4);
  const allCities = createCityDeck(4);

  // 依「名稱 + 科普內容」分組以展示每種牌面與總張數
  const grouped = [];
  const map = new Map();

  allGameCards.forEach((c) => {
    const key = `${c.name}__${c.fact}`;
    if (!map.has(key)) {
      const entry = { card: c, type: 'game', kind: c.kind, count: 0, fourP: 0 };
      map.set(key, entry);
      grouped.push(entry);
    }
    const e = map.get(key);
    e.count += 1;
    if (c.fourPlayerOnly) e.fourP += 1;
  });

  allCities.forEach((c) => {
    const key = `city__${c.name}__${c.demand}`;
    if (!map.has(key)) {
      const entry = { card: c, type: 'city', kind: 'city', count: 0, fourP: 0 };
      map.set(key, entry);
      grouped.push(entry);
    }
    const e = map.get(key);
    e.count += 1;
    if (c.fourPlayerOnly) e.fourP += 1;
  });

  const filtered = filter === 'all' ? grouped : grouped.filter((g) => g.kind === filter);

  filtered.forEach((entry) => {
    const item = document.createElement('div');
    item.className = 'gallery-item';

    const box = document.createElement('div');
    box.className = 'gallery-card-box';
    const canvas = renderCardCanvas(entry.card, entry.type, { highlight: false });
    box.appendChild(canvas);

    const pill = document.createElement('div');
    pill.className = 'gallery-count-pill';
    pill.innerHTML = `<i class="fa-solid fa-clone"></i> 共 ${entry.count} 張${
      entry.fourP > 0 ? `（含 4 人局 ${entry.fourP} 張）` : ''
    }`;

    item.appendChild(box);
    item.appendChild(pill);
    el.galleryGrid.appendChild(item);
  });
}

function syncTabUI() {
  document.querySelectorAll('.dock-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === activeTab);
  });
}

function bindToolbarEvents() {
  const bottomDock = document.getElementById('bottom-dock');
  const btnToggleDock = document.getElementById('btn-toggle-dock');

  const setDockCollapsed = (collapsed) => {
    bottomDock.classList.toggle('dock-collapsed', collapsed);
    btnToggleDock.innerHTML = collapsed
      ? '<i class="fa-solid fa-chevron-up"></i><span>展開牌列</span>'
      : '<i class="fa-solid fa-chevron-down"></i><span>收合牌列</span>';
  };

  btnToggleDock.addEventListener('click', () => {
    setDockCollapsed(!bottomDock.classList.contains('dock-collapsed'));
  });

  document.querySelectorAll('.dock-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      syncTabUI();
      renderDockCards(game.state);
      // 若目前是收合狀態，點選頁籤時自動展開方便操作
      if (bottomDock.classList.contains('dock-collapsed')) {
        setDockCollapsed(false);
      }
    });
  });

  document.getElementById('btn-cam-overview').addEventListener('click', () => scene3d.setCameraPreset('overview'));
  document.getElementById('btn-cam-tower').addEventListener('click', () => scene3d.setCameraPreset('tower'));
  document.getElementById('btn-cam-top').addEventListener('click', () => scene3d.setCameraPreset('top'));
  document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
    el.sidePanel.classList.toggle('collapsed');
  });

  const btnTheme = document.getElementById('btn-theme');
  btnTheme.addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark-theme');
    scene3d.setTheme(!isDark);
    btnTheme.innerHTML = isDark
      ? '<i class="fa-solid fa-sun"></i>'
      : '<i class="fa-solid fa-moon"></i>';
  });

  const btnSound = document.getElementById('btn-sound');
  btnSound.addEventListener('click', () => {
    const muted = sound.toggleMute();
    btnSound.innerHTML = muted
      ? '<i class="fa-solid fa-volume-xmark"></i>'
      : '<i class="fa-solid fa-volume-high"></i>';
  });

  el.btnPowerRenew.addEventListener('click', () => game.activateRenewables());
  el.btnPowerCoal.addEventListener('click', () => triggerNonRenewPower('coal'));
  el.btnPowerGas.addEventListener('click', () => triggerNonRenewPower('gas'));
  el.btnPowerNuclear.addEventListener('click', () => triggerNonRenewPower('nuclear'));
  el.btnEndTurn.addEventListener('click', () => game.endTurn());
}

function triggerNonRenewPower(type) {
  const s = game.state;
  if (!isCurrentHumanActive(s)) return;
  const active = s.players[s.currentPlayerIndex];
  const availCount = active.plants.filter(
    (pl) => pl.category === type && !s.activatedPlantIds.includes(pl.id)
  ).length;
  // 嘗試一次啟動最多可負擔的同類電廠
  let best = 0;
  for (let c = availCount; c >= 1; c--) {
    if (game.computeFuelPlan(active, type, c)) {
      best = c;
      break;
    }
  }
  if (best > 0) {
    game.startNonRenewablePower(type, best);
  }
}

function bindTowerEvents() {
  const updatePreview = () => {
    scene3d.updateGhost(
      parseFloat(el.sliderX.value),
      parseFloat(el.sliderZ.value),
      parseFloat(el.sliderRot.value)
    );
  };

  el.sliderX.addEventListener('input', updatePreview);
  el.sliderZ.addEventListener('input', updatePreview);
  el.sliderRot.addEventListener('input', updatePreview);

  el.btnCenterBlock.addEventListener('click', () => {
    el.sliderX.value = 0;
    el.sliderZ.value = 0;
    updatePreview();
  });

  el.btnDropBlock.addEventListener('click', async () => {
    if (isDropping) return;
    isDropping = true;
    el.btnDropBlock.disabled = true;
    await game.placeOneCarbonBlock(
      parseFloat(el.sliderX.value),
      parseFloat(el.sliderZ.value),
      parseFloat(el.sliderRot.value)
    );
    // 下一顆自動歸零微調並旋轉 30 度增添六角立體層次
    el.sliderX.value = 0;
    el.sliderZ.value = 0;
    el.sliderRot.value = (parseFloat(el.sliderRot.value) + 30) % 180;
    if (game.state.phase === 'stacking') {
      updatePreview();
    }
    el.btnDropBlock.disabled = false;
    isDropping = false;
  });
}

function bindModalEvents() {
  document.querySelectorAll('.count-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.count-opt').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedPlayerCount = Number(btn.dataset.count);
      renderSeatConfigUI();
    });
  });

  // 快速身分預設按鈕：單人+電腦 / 混合真人 / 全真人
  document.getElementById('preset-solo').addEventListener('click', () => {
    const names = ['玩家 1', '電腦玩家 2', '電腦玩家 3', '電腦玩家 4'];
    seatConfigs.forEach((c, idx) => {
      c.isAI = idx !== 0;
      c.name = names[idx];
    });
    renderSeatConfigUI();
  });

  document.getElementById('preset-mix').addEventListener('click', () => {
    const names = ['玩家 1', '玩家 2', '電腦玩家 3', '電腦玩家 4'];
    seatConfigs.forEach((c, idx) => {
      c.isAI = idx >= 2;
      c.name = names[idx];
    });
    renderSeatConfigUI();
  });

  document.getElementById('preset-all-human').addEventListener('click', () => {
    seatConfigs.forEach((c, idx) => {
      c.isAI = false;
      c.name = `玩家 ${idx + 1}`;
    });
    renderSeatConfigUI();
  });

  document.getElementById('btn-start-confirm').addEventListener('click', () => {
    sound.init();
    el.modalStart.classList.add('hidden');
    game.startNewGame(getActiveSeatConfigs());
  });

  document.getElementById('btn-handoff-confirm').addEventListener('click', () => {
    sound.init();
    game.confirmHandoff();
  });

  document.getElementById('btn-new-game').addEventListener('click', () => {
    el.modalGameOver.classList.add('hidden');
    el.modalStart.classList.remove('hidden');
  });

  document.getElementById('btn-play-again').addEventListener('click', () => {
    el.modalGameOver.classList.add('hidden');
    game.startNewGame(getActiveSeatConfigs());
  });

  document.getElementById('btn-rules').addEventListener('click', () => {
    el.modalRules.classList.remove('hidden');
  });

  document.getElementById('btn-close-rules').addEventListener('click', () => {
    el.modalRules.classList.add('hidden');
  });

  el.modalRules.addEventListener('click', (e) => {
    if (e.target === el.modalRules) el.modalRules.classList.add('hidden');
  });

  // 單張牌卡放大檢視彈窗控制
  const closeZoom = () => {
    el.modalCardZoom.classList.add('hidden');
    pendingZoomAction = null;
  };
  document.getElementById('btn-close-zoom').addEventListener('click', closeZoom);
  document.getElementById('btn-zoom-cancel').addEventListener('click', closeZoom);
  el.modalCardZoom.addEventListener('click', (e) => {
    if (e.target === el.modalCardZoom) closeZoom();
  });
  el.btnZoomAction.addEventListener('click', () => {
    const fn = pendingZoomAction;
    closeZoom();
    if (fn) fn();
  });

  // 全套牌卡總覽圖鑑彈窗控制
  document.getElementById('btn-gallery').addEventListener('click', () => {
    renderCardGallery(currentGalleryFilter);
    el.modalGallery.classList.remove('hidden');
  });
  document.getElementById('btn-close-gallery').addEventListener('click', () => {
    el.modalGallery.classList.add('hidden');
  });
  el.modalGallery.addEventListener('click', (e) => {
    if (e.target === el.modalGallery) el.modalGallery.classList.add('hidden');
  });
  document.querySelectorAll('#gallery-filter-bar .gallery-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#gallery-filter-bar .gallery-tab').forEach((b) => b.classList.remove('active'));
      tab.classList.add('active');
      renderCardGallery(tab.dataset.filter);
    });
  });
}

/**
 * 左下角吉祥物自由拖曳功能（支援滑鼠與觸控，可移動到網頁上任何位置）
 */
function initDraggableMascot() {
  const widget = el.mascot;
  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  widget.addEventListener('pointerdown', (e) => {
    dragging = true;
    widget.classList.add('dragging');
    widget.setPointerCapture(e.pointerId);
    const rect = widget.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    // 切換為 left/top 定位以支援任意座標
    widget.style.left = `${rect.left}px`;
    widget.style.top = `${rect.top}px`;
    widget.style.bottom = 'auto';
    widget.style.right = 'auto';
  });

  widget.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const maxX = window.innerWidth - widget.offsetWidth;
    const maxY = window.innerHeight - widget.offsetHeight;
    const nextX = Math.max(0, Math.min(maxX, e.clientX - offsetX));
    const nextY = Math.max(0, Math.min(maxY, e.clientY - offsetY));
    widget.style.left = `${nextX}px`;
    widget.style.top = `${nextY}px`;
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    widget.classList.remove('dragging');
    try {
      widget.releasePointerCapture(e.pointerId);
    } catch (_) {
      // 忽略已釋放的 pointer
    }
  };

  widget.addEventListener('pointerup', endDrag);
  widget.addEventListener('pointercancel', endDrag);
}

init();
