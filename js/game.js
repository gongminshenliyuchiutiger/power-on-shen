/**
 * 《電力啟動 POWER ON!》核心遊戲引擎與 AI 決策系統
 * 完整實作官方規則：3 行動點、手牌上限 8、非再生/再生能源發電、功能卡結算、
 * 3D 碳塔堆疊倒塌懲罰、城市卡得分、牌堆重洗與 2~4 人智慧 AI 對手
 */

import {
  createGameDeck,
  createCityDeck,
  shuffle,
  NON_RENEWABLE_TYPES,
  RENEWABLE_TYPES,
} from './cards.js';
import { sound } from './sound.js';

const HAND_LIMIT = 8;
const SUPPLY_TARGET = 6;
const CITY_TARGET = 3;

export class PowerOnGame {
  constructor(scene3d, onStateChange, onLog) {
    this.scene3d = scene3d;
    this.onStateChange = onStateChange;
    this.onLog = onLog;
    this.state = null;
    this._aiBusy = false;
  }

  /**
   * 開啟新局（支援全真人、部分真人 + AI、或單人 vs AI）
   * @param {Array<{name: string, isAI: boolean}>|number} configOrCount 玩家設定陣列或人數
   */
  startNewGame(configOrCount = 3) {
    this._aiBusy = false;
    this.scene3d.resetTower();
    this.scene3d.setTowerPlacementMode(false);

    let configs;
    if (Array.isArray(configOrCount)) {
      configs = configOrCount;
    } else {
      const count = Math.max(2, Math.min(4, Number(configOrCount) || 3));
      configs = Array.from({ length: count }, (_, i) => ({
        name: i === 0 ? '玩家 1' : `電腦玩家 ${i + 1}`,
        isAI: i !== 0,
      }));
    }

    const playerCount = configs.length;
    const gameDeck = shuffle(createGameDeck(playerCount));
    const cityDeck = shuffle(createCityDeck(playerCount));

    const players = configs.map((cfg, i) => ({
      id: i,
      name: cfg.name || (cfg.isAI ? `電腦玩家 ${i + 1}` : `玩家 ${i + 1}`),
      isAI: Boolean(cfg.isAI),
      hand: [],
      plants: [],
      cities: [],
      stars: 0,
    }));

    const humanCount = players.filter((p) => !p.isAI).length;

    const state = {
      playerCount,
      humanCount,
      players,
      currentPlayerIndex: 0,
      round: 1,
      ap: 3,
      turnPower: 0,
      activatedPlantIds: [],
      carbonHalved: false,
      cityDiscounts: {},
      towerCollapsedThisTurn: false,
      gameDeck,
      discardPile: [],
      supply: Array(SUPPLY_TARGET).fill(null),
      cityDeck,
      cities: Array(CITY_TARGET).fill(null),
      renewablePower: 1,
      phase: 'playing', // playing | stacking | pick_city | pick_supply | pick_target | handoff | gameover
      pendingAction: null,
      stackingTask: null,
      winnerIds: [],
    };

    this.state = state;

    // 每位玩家起始抽 5 張牌
    for (let p = 0; p < playerCount; p++) {
      for (let k = 0; k < 5; k++) {
        const c = this._drawFromGameDeck();
        if (c) players[p].hand.push(c);
      }
    }

    // 場上翻開 6 張遊戲卡與 3 張城市卡
    this._refillSupply();
    this._refillCities();
    this._updateRenewablePower();

    const modeDesc =
      humanCount === playerCount
        ? `全真人 ${playerCount} 人局`
        : humanCount > 1
        ? `${humanCount} 真人 + ${playerCount - humanCount} 電腦混合局`
        : `單人對戰 ${playerCount - 1} 電腦`;

    this.log(`新局開始（${modeDesc}）！目前太陽／風力發電量為 ${state.renewablePower}。`, 'system');
    this.notify();

    // 若首位玩家剛好設為 AI，自動啟動 AI 回合
    if (this.currentPlayer.isAI) {
      this._runAITurn();
    }
  }

  /**
   * 多人熱座換手確認：進入該真人玩家的行動階段
   */
  confirmHandoff() {
    const s = this.state;
    if (!s || s.phase !== 'handoff') return;
    s.phase = 'playing';
    this.notify();
  }

  get currentPlayer() {
    return this.state.players[this.state.currentPlayerIndex];
  }

  log(msg, type = 'info') {
    if (this.onLog) this.onLog(msg, type);
  }

  notify() {
    if (this.scene3d && this.state) {
      this.scene3d.syncGameState(this.state);
    }
    if (this.onStateChange) this.onStateChange(this.state);
  }

  _drawFromGameDeck() {
    const s = this.state;
    if (s.gameDeck.length === 0) {
      if (s.discardPile.length === 0) return null;
      s.gameDeck = shuffle(s.discardPile);
      s.discardPile = [];
      this.log('遊戲卡牌堆已耗盡，自動將棄牌堆重新洗混！', 'system');
    }
    const card = s.gameDeck.pop();
    this._updateRenewablePower();
    return card;
  }

  _updateRenewablePower() {
    const s = this.state;
    if (s.gameDeck.length > 0) {
      s.renewablePower = s.gameDeck[s.gameDeck.length - 1].backPower;
    } else if (s.discardPile.length > 0) {
      s.renewablePower = s.discardPile[0].backPower;
    }
  }

  _refillSupply() {
    const s = this.state;
    // 移除超過 6 格的空臨時槽位
    while (s.supply.length > SUPPLY_TARGET && s.supply[s.supply.length - 1] === null) {
      s.supply.pop();
    }
    // 優先將前 6 個固定槽位的空位補滿，其餘場上卡片維持原位不動
    for (let i = 0; i < SUPPLY_TARGET; i++) {
      if (!s.supply[i]) {
        const c = this._drawFromGameDeck();
        if (!c) break;
        s.supply[i] = c;
      }
    }
    this._updateRenewablePower();
  }

  _refillCities() {
    const s = this.state;
    for (let i = 0; i < CITY_TARGET; i++) {
      if (!s.cities[i]) {
        if (s.cityDeck.length === 0) {
          return false; // 無法補滿 3 張城市卡，觸發結束遊戲！
        }
        s.cities[i] = s.cityDeck.pop();
      }
    }
    return true;
  }

  _hasAnySupplyCard() {
    return this.state.supply.some((c) => c !== null);
  }

  // ==================== 動作一：從場上拿牌 ====================
  takeSupplyCard(supplyIndex, isFree = false) {
    const s = this.state;
    const player = this.currentPlayer;
    if (s.phase === 'gameover') return false;
    if (!isFree && (s.phase !== 'playing' || s.ap <= 0)) return false;
    if (player.hand.length >= HAND_LIMIT) {
      this.log(`${player.name} 的手牌已達上限 (${HAND_LIMIT} 張)，無法再拿牌！`, 'warn');
      sound.playError();
      return false;
    }
    if (supplyIndex < 0 || supplyIndex >= s.supply.length || !s.supply[supplyIndex]) return false;

    const card = s.supply[supplyIndex];
    if (supplyIndex < SUPPLY_TARGET) {
      // 固定前 6 格留空位，不遞補移動其他牌
      s.supply[supplyIndex] = null;
    } else {
      // 能源座談會額外翻開的臨時牌位直接移除
      s.supply.splice(supplyIndex, 1);
    }
    player.hand.push(card);
    if (!isFree) s.ap -= 1;

    sound.playCardDraw();
    this.log(`${player.name} 從場上取得了【${card.name}】。`, 'action');

    // 處理功能卡附帶的免費拿牌階段
    if (isFree && s.pendingAction && s.pendingAction.type === 'free_take') {
      s.pendingAction.remaining -= 1;
      if (s.pendingAction.remaining <= 0 || player.hand.length >= HAND_LIMIT || !this._hasAnySupplyCard()) {
        s.pendingAction = null;
        s.phase = 'playing';
      }
    }

    this.notify();
    return true;
  }

  // ==================== 動作二：打出發電廠或功能卡 ====================
  playHandCard(handIndex) {
    const s = this.state;
    const player = this.currentPlayer;
    if (s.phase !== 'playing' || s.ap <= 0) return false;
    const card = player.hand[handIndex];
    if (!card) return false;

    if (card.kind === 'fuel') {
      this.log('燃料卡不可直接打出，請在啟動「燃氣」或「核能」發電廠時作為燃料棄掉！', 'warn');
      sound.playError();
      return false;
    }

    if (card.kind === 'plant') {
      player.hand.splice(handIndex, 1);
      player.plants.push(card);
      s.ap -= 1;
      sound.playCardPlay();
      this.log(`${player.name} 興建了【${card.name}】！`, 'action');
      this.notify();
      return true;
    }

    if (card.kind === 'action') {
      return this._executeActionCard(handIndex);
    }
    return false;
  }

  _executeActionCard(handIndex) {
    const s = this.state;
    const player = this.currentPlayer;
    const card = player.hand[handIndex];

    // 檢查核安疑慮是否有可指定目標
    if (card.actionType === 'nuclear_safety') {
      const targets = s.players.filter(
        (p) => p.id !== player.id && p.plants.some((pl) => pl.category === 'nuclear')
      );
      if (targets.length === 0) {
        this.log('場上其他玩家目前都沒有核能發電廠，無法使用【核安疑慮】！', 'warn');
        sound.playError();
        return false;
      }
    }

    // 扣除手牌與行動點
    player.hand.splice(handIndex, 1);
    s.discardPile.push(card);
    s.ap -= 1;
    sound.playCardPlay();
    this.log(`${player.name} 打出功能卡【${card.name}】！`, 'special');

    switch (card.actionType) {
      case 'smart_grid': {
        if (player.isAI) {
          const validCityIdx = s.cities.findIndex((c) => c !== null);
          if (validCityIdx !== -1) this._applyCityDiscount(validCityIdx, 2);
        } else {
          s.phase = 'pick_city';
          s.pendingAction = { type: 'discount_city', amount: 2, freeTakeAfter: 0 };
        }
        break;
      }
      case 'energy_saving': {
        if (player.isAI) {
          const validCityIdx = s.cities.findIndex((c) => c !== null);
          if (validCityIdx !== -1) this._applyCityDiscount(validCityIdx, 1);
          const firstSupply = s.supply.findIndex((c) => c !== null);
          if (player.hand.length < HAND_LIMIT && firstSupply !== -1) {
            this.takeSupplyCard(firstSupply, true);
          }
        } else {
          s.phase = 'pick_city';
          s.pendingAction = { type: 'discount_city', amount: 1, freeTakeAfter: 1 };
        }
        break;
      }
      case 'energy_summit': {
        // 從牌堆翻開 2 張牌到場上（優先填入空位，否則加在後方），接著從場上取得 2 張牌
        for (let i = 0; i < 2; i++) {
          const drawn = this._drawFromGameDeck();
          if (drawn) {
            const emptyIdx = s.supply.findIndex((c) => c === null);
            if (emptyIdx !== -1) s.supply[emptyIdx] = drawn;
            else s.supply.push(drawn);
          }
        }
        this.log('能源座談會：已從牌堆額外翻開 2 張牌到場上！', 'special');
        if (player.isAI) {
          for (let i = 0; i < 2; i++) {
            const validIdx = s.supply.findIndex((c) => c !== null);
            if (player.hand.length < HAND_LIMIT && validIdx !== -1) {
              this.takeSupplyCard(validIdx, true);
            }
          }
        } else if (player.hand.length < HAND_LIMIT && this._hasAnySupplyCard()) {
          s.phase = 'pick_supply';
          s.pendingAction = { type: 'free_take', remaining: 2 };
        }
        break;
      }
      case 'carbon_capture': {
        s.carbonHalved = true;
        this.log(`${player.name} 本回合發電產生的碳排量減半！`, 'special');
        if (player.isAI) {
          const validIdx = s.supply.findIndex((c) => c !== null);
          if (player.hand.length < HAND_LIMIT && validIdx !== -1) {
            this.takeSupplyCard(validIdx, true);
          }
        } else if (player.hand.length < HAND_LIMIT && this._hasAnySupplyCard()) {
          s.phase = 'pick_supply';
          s.pendingAction = { type: 'free_take', remaining: 1 };
        }
        break;
      }
      case 'early_decommission': {
        const myCount = player.plants.length;
        let affected = 0;
        s.players.forEach((p) => {
          if (p.id !== player.id && p.plants.length > myCount) {
            const removed = p.plants.pop();
            if (removed) {
              s.discardPile.push(removed);
              affected++;
              this.log(`提前除役：${p.name} 被迫棄掉了【${removed.name}】！`, 'warn');
            }
          }
        });
        if (affected === 0) {
          this.log('目前沒有玩家的發電廠數量比你多，無人受到影響。', 'info');
        }
        break;
      }
      case 'nuclear_safety': {
        const targets = s.players.filter(
          (p) => p.id !== player.id && p.plants.some((pl) => pl.category === 'nuclear')
        );
        if (player.isAI || targets.length === 1) {
          this.resolveNuclearSafety(targets[0].id);
        } else {
          s.phase = 'pick_target';
          s.pendingAction = { type: 'nuclear_safety', targets: targets.map((t) => t.id) };
        }
        break;
      }
    }

    this.notify();
    return true;
  }

  _applyCityDiscount(cityIdx, amount) {
    const s = this.state;
    const city = s.cities[cityIdx];
    if (!city) return;
    s.cityDiscounts[city.id] = (s.cityDiscounts[city.id] || 0) + amount;
    this.log(`【${city.name}】本回合用電需求減少 ${amount}！`, 'special');
  }

  resolveCityDiscount(cityIdx) {
    const s = this.state;
    if (s.phase !== 'pick_city' || !s.pendingAction) return;
    this._applyCityDiscount(cityIdx, s.pendingAction.amount);
    const freeTake = s.pendingAction.freeTakeAfter || 0;
    if (freeTake > 0 && this.currentPlayer.hand.length < HAND_LIMIT && this._hasAnySupplyCard()) {
      s.phase = 'pick_supply';
      s.pendingAction = { type: 'free_take', remaining: freeTake };
    } else {
      s.phase = 'playing';
      s.pendingAction = null;
    }
    this.notify();
  }

  resolveNuclearSafety(targetPlayerId) {
    const s = this.state;
    const target = s.players.find((p) => p.id === targetPlayerId);
    if (target) {
      const idx = target.plants.findIndex((pl) => pl.category === 'nuclear');
      if (idx !== -1) {
        const [removed] = target.plants.splice(idx, 1);
        s.discardPile.push(removed);
        this.log(`核安疑慮：${target.name} 棄掉了【${removed.name}】！`, 'warn');
      }
    }
    s.phase = 'playing';
    s.pendingAction = null;
    this.notify();
  }

  // ==================== 再生能源發電（免費・0 行動點） ====================
  activateRenewables() {
    const s = this.state;
    const player = this.currentPlayer;
    if (s.phase !== 'playing' || s.towerCollapsedThisTurn) return 0;

    let gain = 0;
    let count = 0;
    player.plants.forEach((pl) => {
      if (RENEWABLE_TYPES.includes(pl.category) && !s.activatedPlantIds.includes(pl.id)) {
        s.activatedPlantIds.push(pl.id);
        count++;
        if (pl.category === 'hydro') {
          gain += 1;
        } else {
          gain += s.renewablePower;
        }
      }
    });

    if (count === 0) {
      this.log('目前沒有尚未啟動的再生能源發電廠。', 'info');
      return 0;
    }

    s.turnPower += gain;
    sound.playPowerUp();
    this.scene3d.spawnPowerBurst(0x84cc16);
    this.log(`${player.name} 免費啟動了 ${count} 座再生能源電廠，獲得 +${gain} 電力！`, 'power');
    this.notify();
    return gain;
  }

  // ==================== 動作三：非再生能源發電 ====================
  /**
   * 檢查玩家是否負擔得起啟動 count 座指定類別非再生能源電廠，並自動選出最佳燃料組合
   */
  computeFuelPlan(player, type, count = 1) {
    const hand = player.hand;
    if (type === 'coal') {
      // 每座需要 1 張任意手牌
      if (hand.length < count) return null;
      // 優先挑非專用燃料與較次要手牌供建議
      const indices = hand.map((_, i) => i).slice(0, count);
      return { requiredIndices: indices, minCards: count };
    }
    if (type === 'gas') {
      // 每座需要 1 張天然氣燃料卡，或 2 張任意手牌
      const gasIdx = [];
      const otherIdx = [];
      hand.forEach((c, i) => {
        if (c.kind === 'fuel' && c.fuelType === 'gas') gasIdx.push(i);
        else otherIdx.push(i);
      });
      const usedGas = Math.min(count, gasIdx.length);
      const remainPlants = count - usedGas;
      if (otherIdx.length + (gasIdx.length - usedGas) < remainPlants * 2) return null;
      const chosen = [
        ...gasIdx.slice(0, usedGas),
        ...otherIdx.slice(0, remainPlants * 2),
      ];
      return { requiredIndices: chosen, minCards: chosen.length };
    }
    if (type === 'nuclear') {
      // 每座需要：1 張核廢料貯存桶(只能用 nuclear_dual 卡) + 1 份核燃料(nuclear_dual 卡或 2 張任意手牌)
      const nucIdx = [];
      const otherIdx = [];
      hand.forEach((c, i) => {
        if (c.kind === 'fuel' && c.fuelType === 'nuclear_dual') nucIdx.push(i);
        else otherIdx.push(i);
      });
      if (nucIdx.length < count) return null; // 貯存桶不足
      const drums = nucIdx.slice(0, count);
      const extraNuc = nucIdx.slice(count);
      const fuelFromNuc = Math.min(count, extraNuc.length);
      const fuelFromOther = count - fuelFromNuc;
      if (otherIdx.length < fuelFromOther * 2) return null;
      const chosen = [
        ...drums,
        ...extraNuc.slice(0, fuelFromNuc),
        ...otherIdx.slice(0, fuelFromOther * 2),
      ];
      return { requiredIndices: chosen, minCards: chosen.length };
    }
    return null;
  }

  /**
   * 啟動同一類別的非再生能源發電廠
   * @param {string} type 'coal' | 'gas' | 'nuclear'
   * @param {number} count 要啟動的座數
   * @param {number[]|null} customDiscardIndices 玩家自選棄牌索引（若為 null 則使用系統建議）
   */
  startNonRenewablePower(type, count = 1, customDiscardIndices = null) {
    const s = this.state;
    const player = this.currentPlayer;
    if (s.phase !== 'playing' || s.ap <= 0 || s.towerCollapsedThisTurn) return false;
    if (!NON_RENEWABLE_TYPES.includes(type)) return false;

    const available = player.plants.filter(
      (pl) => pl.category === type && !s.activatedPlantIds.includes(pl.id)
    );
    if (available.length < count || count <= 0) {
      this.log('沒有足夠尚未啟動的同類發電廠！', 'warn');
      sound.playError();
      return false;
    }

    const plan = this.computeFuelPlan(player, type, count);
    if (!plan) {
      this.log(`手牌燃料不足，無法啟動 ${count} 座${this._typeName(type)}發電廠！`, 'warn');
      sound.playError();
      return false;
    }

    // 消耗行動點與燃料手牌
    const indicesToDiscard = (customDiscardIndices || plan.requiredIndices)
      .slice()
      .sort((a, b) => b - a);
    indicesToDiscard.forEach((idx) => {
      const [removed] = player.hand.splice(idx, 1);
      if (removed) s.discardPile.push(removed);
    });

    s.ap -= 1;
    const chosenPlants = available.slice(0, count);
    const chosenIds = chosenPlants.map((p) => p.id);

    const powerPerPlant = type === 'coal' ? 4 : type === 'gas' ? 3 : 6;
    const baseCarbon = type === 'coal' ? 4 : type === 'gas' ? 2 : 0;
    const carbonPerPlant = s.carbonHalved ? Math.floor(baseCarbon / 2) : baseCarbon;
    const totalCarbon = carbonPerPlant * count;
    const totalPower = powerPerPlant * count;

    if (totalCarbon === 0) {
      // 核能發電：不需疊碳塔，直接完成發電
      s.activatedPlantIds.push(...chosenIds);
      s.turnPower += totalPower;
      sound.playPowerUp();
      this.scene3d.spawnPowerBurst(0x38bdf8);
      this.log(`${player.name} 啟動 ${count} 座核能發電廠，穩定產生 +${totalPower} 電力！`, 'power');
      this.notify();
      return true;
    }

    // 燃煤 / 燃氣：進入 3D 堆疊碳塔模式！
    s.phase = 'stacking';
    s.stackingTask = {
      type,
      plantIds: chosenIds,
      powerGain: totalPower,
      remainingBlocks: totalCarbon,
      totalBlocks: totalCarbon,
    };
    this.log(
      `${player.name} 啟動 ${count} 座${this._typeName(type)}發電廠，需成功堆疊 ${totalCarbon} 顆碳積木才能發電 (+${totalPower} 電)！`,
      'warn'
    );

    if (!player.isAI) {
      this.scene3d.setTowerPlacementMode(true);
    } else {
      this.scene3d.setCameraPreset('tower');
    }
    this.notify();
    return true;
  }

  /**
   * 執行放置一顆碳積木
   */
  async placeOneCarbonBlock(offsetX = 0, offsetZ = 0, rotDeg = 0) {
    const s = this.state;
    if (s.phase !== 'stacking' || !s.stackingTask) return null;

    const rotY = (rotDeg * Math.PI) / 180;
    const isAI = this.currentPlayer.isAI;
    const result = await this.scene3d.dropCarbonBlock(offsetX, offsetZ, rotY, isAI);

    if (result.collapsed) {
      sound.playTowerCollapse();
      this._handleTowerCollapse();
      return { collapsed: true };
    }

    sound.playBlockDrop();
    s.stackingTask.remainingBlocks -= 1;

    if (s.stackingTask.remainingBlocks <= 0) {
      // 全部積木成功堆疊！完成發電！
      const task = s.stackingTask;
      s.activatedPlantIds.push(...task.plantIds);
      s.turnPower += task.powerGain;
      s.stackingTask = null;
      s.phase = 'playing';
      this.scene3d.setTowerPlacementMode(false);
      sound.playPowerUp();
      this.scene3d.spawnPowerBurst(0xf59e0b);
      this.log(
        `堆疊成功！${this.currentPlayer.name} 獲得 +${task.powerGain} 電力（碳塔高度：${result.height} 層）。`,
        'power'
      );
      this.notify();
      return { collapsed: false, completed: true };
    }

    this.notify();
    return { collapsed: false, completed: false };
  }

  _handleTowerCollapse() {
    const s = this.state;
    const culprit = this.currentPlayer;
    s.stackingTask = null;
    s.towerCollapsedThisTurn = true;
    s.ap = 0;
    s.turnPower = 0;
    s.phase = 'playing';
    this.scene3d.setTowerPlacementMode(false);

    this.log(`碳塔倒塌！${culprit.name} 本次發電失敗並強制結束回合！`, 'danger');

    // 規則：碳塔倒塌時，其他所有玩家各自棄掉 1 張手牌
    s.players.forEach((p) => {
      if (p.id !== culprit.id && p.hand.length > 0) {
        const dropped = p.hand.pop();
        s.discardPile.push(dropped);
        this.log(`受碳排崩塌波及，${p.name} 棄掉了 1 張手牌【${dropped.name}】。`, 'danger');
      }
    });

    this.notify();

    // 若是真人玩家倒塌，稍等 1.4 秒讓玩家看清倒塌動畫後自動換下一位
    if (!culprit.isAI) {
      setTimeout(() => {
        if (this.state && this.state.currentPlayerIndex === culprit.id && this.state.towerCollapsedThisTurn) {
          this.endTurn();
        }
      }, 1500);
    }
  }

  // ==================== 完成城市用電需求 ====================
  claimCity(cityIndex) {
    const s = this.state;
    const player = this.currentPlayer;
    if (s.phase !== 'playing' || s.towerCollapsedThisTurn) return false;
    const city = s.cities[cityIndex];
    if (!city) return false;

    const discount = s.cityDiscounts[city.id] || 0;
    const needed = Math.max(0, city.demand - discount);
    if (s.turnPower < needed) {
      this.log(`目前發電量 (${s.turnPower}) 不足，【${city.name}】需要 ${needed} 電力！`, 'warn');
      sound.playError();
      return false;
    }

    s.turnPower -= needed;
    // 城市卡同樣維持原位留空，回合結束再補新城市卡
    s.cities[cityIndex] = null;
    player.cities.push(city);
    player.stars += city.stars;

    sound.playCityClaim();
    this.scene3d.spawnPowerBurst(0xffe066);
    this.log(`${player.name} 點亮了【${city.name}】，獲得 ${city.stars} 顆星星！`, 'city');
    this.notify();
    return true;
  }

  // ==================== 結束回合 & 檢查勝負 ====================
  endTurn() {
    const s = this.state;
    if (!s || s.phase === 'gameover') return;
    if (s.phase === 'stacking') {
      this.log('請先完成碳排放積木堆疊！', 'warn');
      return;
    }

    // 補滿供應區與城市卡
    this._refillSupply();
    const citiesOk = this._refillCities();
    if (!citiesOk) {
      this._finishGame();
      return;
    }

    // 重置回合狀態並換下一位玩家
    s.currentPlayerIndex = (s.currentPlayerIndex + 1) % s.playerCount;
    if (s.currentPlayerIndex === 0) s.round += 1;
    s.ap = 3;
    s.turnPower = 0;
    s.activatedPlantIds = [];
    s.carbonHalved = false;
    s.cityDiscounts = {};
    s.towerCollapsedThisTurn = false;
    s.pendingAction = null;

    // 若本局有 2 位以上真人，且輪到真人玩家時，先進入換手保護畫面防偷看手牌
    if (s.humanCount > 1 && !this.currentPlayer.isAI) {
      s.phase = 'handoff';
    } else {
      s.phase = 'playing';
    }

    this.log(`第 ${s.round} 回合 — 輪到 ${this.currentPlayer.name} 行動（太陽／風力：${s.renewablePower}）。`, 'system');
    this.notify();

    if (this.currentPlayer.isAI) {
      this._runAITurn();
    }
  }

  _finishGame() {
    const s = this.state;
    s.phase = 'gameover';
    const maxStars = Math.max(...s.players.map((p) => p.stars));
    s.winnerIds = s.players.filter((p) => p.stars === maxStars).map((p) => p.id);
    const names = s.players
      .filter((p) => s.winnerIds.includes(p.id))
      .map((p) => p.name)
      .join('、');
    sound.playCityClaim();
    this.log(`城市牌堆耗盡，遊戲結束！獲勝者：${names}（${maxStars} 顆星星）！`, 'city');
    this.notify();
  }

  // ==================== 智慧 AI 自動遊玩邏輯 ====================
  async _runAITurn() {
    if (this._aiBusy) return;
    this._aiBusy = true;

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const s = this.state;
    const ai = this.currentPlayer;

    await sleep(650);

    // 1. 先免費啟動所有再生能源
    const hasRenew = ai.plants.some((pl) => RENEWABLE_TYPES.includes(pl.category));
    if (hasRenew) {
      this.activateRenewables();
      await sleep(450);
    }

    // 2. 執行最多 3 個行動
    let safety = 0;
    while (s.phase === 'playing' && s.ap > 0 && !s.towerCollapsedThisTurn && safety < 6) {
      safety++;

      // 2a. 檢查是否能直接啟動發電廠並滿足某張城市卡
      const validCities = s.cities.filter((c) => c !== null);
      const minCityNeed =
        validCities.length > 0
          ? Math.min(...validCities.map((c) => Math.max(0, c.demand - (s.cityDiscounts[c.id] || 0))))
          : 99;

      let didAction = false;

      // 優先啟動核能（高電量且無碳塔風險）
      const nucPlants = ai.plants.filter(
        (pl) => pl.category === 'nuclear' && !s.activatedPlantIds.includes(pl.id)
      );
      if (nucPlants.length > 0 && this.computeFuelPlan(ai, 'nuclear', 1)) {
        this.startNonRenewablePower('nuclear', 1);
        didAction = true;
      }

      // 若還沒夠電，考慮啟動燃氣或燃煤（視碳塔高度決定是否冒險）
      if (!didAction && s.turnPower < minCityNeed) {
        const towerH = this.scene3d.getTowerHeight();
        for (const t of ['gas', 'coal']) {
          const avail = ai.plants.filter(
            (pl) => pl.category === t && !s.activatedPlantIds.includes(pl.id)
          );
          if (avail.length > 0 && this.computeFuelPlan(ai, t, 1)) {
            const needBlocks = (t === 'coal' ? 4 : 2) / (s.carbonHalved ? 2 : 1);
            // 碳塔太高 (> 14 層) 時 AI 會有較高機率猶豫，但仍可能冒險搶分
            if (towerH + needBlocks <= 17 || Math.random() < 0.35) {
              this.startNonRenewablePower(t, 1);
              // AI 一顆一顆堆疊碳積木
              while (s.phase === 'stacking' && s.stackingTask) {
                await sleep(520);
                const ox = (Math.random() - 0.5) * 0.16;
                const oz = (Math.random() - 0.5) * 0.16;
                const rot = Math.floor(Math.random() * 4) * 45;
                const res = await this.placeOneCarbonBlock(ox, oz, rot);
                if (res && res.collapsed) break;
              }
              didAction = true;
              break;
            }
          }
        }
      }

      // 2b. 若沒發電，考慮打出功能卡或興建發電廠
      if (!didAction && !s.towerCollapsedThisTurn) {
        const plantIdx = ai.hand.findIndex((c) => c.kind === 'plant');
        const actionIdx = ai.hand.findIndex(
          (c) => c.kind === 'action' && c.actionType !== 'nuclear_safety'
        );
        if (plantIdx !== -1 && ai.plants.length < 5) {
          this.playHandCard(plantIdx);
          didAction = true;
        } else if (actionIdx !== -1 && Math.random() < 0.65) {
          this.playHandCard(actionIdx);
          didAction = true;
        }
      }

      // 2c. 否則從場上挑一張最有價值的牌
      if (!didAction && !s.towerCollapsedThisTurn) {
        if (ai.hand.length < HAND_LIMIT && this._hasAnySupplyCard()) {
          // 優先拿核能/燃氣/再生能源或燃料卡
          let bestIdx = -1;
          let bestScore = -1;
          s.supply.forEach((c, idx) => {
            if (!c) return;
            let sc = 1;
            if (c.kind === 'plant' && ai.plants.length < 4) sc += 3;
            if (c.kind === 'fuel') sc += 2;
            if (c.category === 'nuclear' || c.category === 'solar' || c.category === 'wind') sc += 2;
            if (sc > bestScore) {
              bestScore = sc;
              bestIdx = idx;
            }
          });
          if (bestIdx !== -1) {
            this.takeSupplyCard(bestIdx);
            didAction = true;
          }
        } else {
          break;
        }
      }

      await sleep(520);
    }

    // 3. 嘗試點亮場上分數最高且負擔得起的城市
    if (!s.towerCollapsedThisTurn && s.phase === 'playing') {
      let claimed = true;
      while (claimed) {
        claimed = false;
        let bestCityIdx = -1;
        let bestStars = -1;
        s.cities.forEach((city, idx) => {
          if (!city) return;
          const need = Math.max(0, city.demand - (s.cityDiscounts[city.id] || 0));
          if (s.turnPower >= need && city.stars > bestStars) {
            bestStars = city.stars;
            bestCityIdx = idx;
          }
        });
        if (bestCityIdx !== -1) {
          this.claimCity(bestCityIdx);
          claimed = true;
          await sleep(480);
        }
      }
    }

    await sleep(550);
    this._aiBusy = false;
    this.endTurn();
  }

  _typeName(type) {
    const map = { coal: '燃煤', gas: '燃氣', nuclear: '核能' };
    return map[type] || type;
  }
}
