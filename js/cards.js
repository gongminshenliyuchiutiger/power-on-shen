/**
 * 《電力啟動 POWER ON!》完整卡牌資料庫
 * 依據官方規則書與實體卡牌掃描資料建置（共 61 張遊戲卡 + 15 張城市卡）
 * 所有圖示均採用 Font Awesome 類別名稱
 */

export const CARD_CATEGORIES = {
  COAL: 'coal',
  GAS: 'gas',
  NUCLEAR: 'nuclear',
  SOLAR: 'solar',
  WIND: 'wind',
  HYDRO: 'hydro',
  ACTION: 'action',
  FUEL: 'fuel',
};

export const PLANT_TYPES = ['coal', 'gas', 'nuclear', 'solar', 'wind', 'hydro'];
export const NON_RENEWABLE_TYPES = ['coal', 'gas', 'nuclear'];
export const RENEWABLE_TYPES = ['solar', 'wind', 'hydro'];

/**
 * 依據牌組設計分配牌背發電量數值 (0, 1, 2)
 * 官方牌組 61 張遊戲卡背面印有 0、1 或 2，決定太陽光電與風力發電的即時發電量
 */
function assignBackPowerValues(cards) {
  // 比例約為 0 佔 25%、1 佔 45%、2 佔 30%，確保波動平衡且富有策略性
  const pool = [];
  const total = cards.length;
  const count0 = Math.round(total * 0.25);
  const count2 = Math.round(total * 0.30);
  const count1 = total - count0 - count2;
  for (let i = 0; i < count0; i++) pool.push(0);
  for (let i = 0; i < count1; i++) pool.push(1);
  for (let i = 0; i < count2; i++) pool.push(2);
  // 洗牌分配給每張卡的背面
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return cards.map((card, idx) => ({
    ...card,
    backPower: pool[idx],
  }));
}

/**
 * 建立完整 61 張遊戲卡
 * @param {number} playerCount 玩家人數 (2~4)，2~3 人時移除標註 fourPlayerOnly 的卡牌
 */
export function createGameDeck(playerCount = 4) {
  const raw = [];
  let uid = 1;

  const pushCard = (template, count = 1, fourPlayerCount = 0, facts = []) => {
    for (let i = 0; i < count; i++) {
      const is4P = i < fourPlayerCount;
      const factObj = facts.length > 0 ? facts[i % facts.length] : null;
      raw.push({
        id: `g_${uid++}`,
        ...template,
        fourPlayerOnly: is4P,
        fact: factObj ? factObj.zh : template.desc,
        enFact: factObj ? factObj.en : template.enDesc || '',
      });
    }
  };

  // 1. 燃煤發電 (8 張，其中 2 張為 4 人專用)
  pushCard(
    {
      category: CARD_CATEGORIES.COAL,
      kind: 'plant',
      name: '燃煤發電',
      enName: 'COAL-FIRED POWER PLANT',
      power: 4,
      carbon: 4,
      color: '#d9483b',
      accent: '#ff8a7a',
      icon: 'fa-solid fa-industry',
      costText: '棄1手牌 + 疊4碳',
      desc: '發電量 4，需棄 1 張手牌並堆疊 4 顆碳積木。',
    },
    8,
    2,
    [
      { zh: '以煤炭為燃料，燃料成本較低', en: 'Cheap energy source from coal firing' },
      { zh: '供電穩定，可 24 小時運轉發電', en: 'Stable supply of electricity' },
      { zh: '發電過程產生空氣污染與碳排放等環境影響', en: 'Air pollution and carbon emission during operation' },
    ]
  );

  // 2. 燃氣發電 (7 張，其中 1 張為 4 人專用)
  pushCard(
    {
      category: CARD_CATEGORIES.GAS,
      kind: 'plant',
      name: '燃氣發電',
      enName: 'GAS-FIRED POWER PLANT',
      power: 3,
      carbon: 2,
      color: '#eb7a26',
      accent: '#ffbe76',
      icon: 'fa-solid fa-fire-flame-curved',
      costText: '1天然氣(或2牌) + 疊2碳',
      desc: '發電量 3，需棄 1 張天然氣（或 2 張手牌）並堆疊 2 顆碳積木。',
    },
    7,
    1,
    [
      { zh: '供電穩定，可 24 小時運轉發電', en: 'Stable supply of electricity' },
      { zh: '發電過程產生的空氣污染與碳排放強度低於燃煤發電', en: 'Lower pollution than Coal-fired power' },
      { zh: '以天然氣為燃料，燃料成本較燃煤發電高', en: 'Higher cost than Coal-fired power' },
    ]
  );

  // 3. 核能發電 (7 張，其中 1 張為 4 人專用)
  pushCard(
    {
      category: CARD_CATEGORIES.NUCLEAR,
      kind: 'plant',
      name: '核能發電',
      enName: 'NUCLEAR POWER PLANT',
      power: 6,
      carbon: 0,
      color: '#2d8299',
      accent: '#6ee7f5',
      icon: 'fa-solid fa-radiation',
      costText: '1核燃料(或2牌) + 1貯存桶',
      desc: '發電量 6，不產碳排；需棄 1 張核燃料（或 2 手牌）與 1 張核廢料貯存桶。',
    },
    7,
    1,
    [
      { zh: '發電量大且穩定，可 24 小時運轉發電', en: 'Stable and enormous supply of electricity' },
      { zh: '以鈾為燃料，透過核分裂反應產生能量', en: 'Powered by Nuclear fission of Uranium' },
      { zh: '發電過程不產生空氣污染與碳排放，但有核廢料處置問題', en: 'No carbon emission but with nuclear waste issue' },
    ]
  );

  // 4. 太陽光電 (4 張，其中 1 張為 4 人專用)
  pushCard(
    {
      category: CARD_CATEGORIES.SOLAR,
      kind: 'plant',
      name: '太陽光電',
      enName: 'SOLAR POWER PLANT',
      power: '?',
      carbon: 0,
      color: '#6ca832',
      accent: '#c2f078',
      icon: 'fa-solid fa-solar-panel',
      costText: '免燃料・0 行動點',
      desc: '再生能源，不消耗燃料與行動數，發電量依牌堆頂部數字 (0~2) 而定。',
    },
    4,
    1,
    [
      { zh: '發電量受日照條件影響，屬於間歇性發電能源', en: 'Intermittent energy source from sun exposure' },
      { zh: '發電過程不產生空氣污染與碳排放', en: 'No air pollution or carbon emission' },
      { zh: '隨著技術創新、大量推廣與產能提升，發電成本持續下降', en: 'Better efficiency and price with new technologies' },
    ]
  );

  // 5. 風力發電 (4 張，其中 1 張為 4 人專用)
  pushCard(
    {
      category: CARD_CATEGORIES.WIND,
      kind: 'plant',
      name: '風力發電',
      enName: 'WIND POWER PLANT',
      power: '?',
      carbon: 0,
      color: '#5c9e31',
      accent: '#b4ec72',
      icon: 'fa-solid fa-fan',
      costText: '免燃料・0 行動點',
      desc: '再生能源，不消耗燃料與行動數，發電量依牌堆頂部數字 (0~2) 而定。',
    },
    4,
    1,
    [
      { zh: '發電量受風場條件影響，屬於間歇性發電能源', en: 'Intermittent energy source from wind force' },
      { zh: '發電過程不產生空氣污染與碳排放，但有低頻噪音問題', en: 'No carbon emission but with low frequency noise' },
      { zh: '隨著技術創新、大量推廣與產能提升，發電成本持續下降', en: 'Better efficiency and price with new technologies' },
    ]
  );

  // 6. 川流式水力發電 (3 張)
  pushCard(
    {
      category: CARD_CATEGORIES.HYDRO,
      kind: 'plant',
      name: '川流式水力發電',
      enName: 'HYDROELECTRIC POWER PLANT',
      power: 1,
      carbon: 0,
      color: '#4c9438',
      accent: '#9be884',
      icon: 'fa-solid fa-water',
      costText: '免燃料・0 行動點',
      desc: '再生能源，不消耗燃料與行動數，發電量穩定為 1。',
    },
    3,
    0,
    [
      { zh: '發電效率穩定，可 24 小時運轉發電', en: 'Stable supply of electricity' },
      { zh: '利用流動的河川或水位落差發電，效率受水流的流量影響', en: 'Efficiency influenced by water flow' },
    ]
  );

  // 7. 功能卡 (15 張)
  pushCard(
    {
      category: CARD_CATEGORIES.ACTION,
      kind: 'action',
      actionType: 'smart_grid',
      name: '智慧電網',
      enName: 'SMART GRID',
      color: '#8f3428',
      accent: '#f5b041',
      icon: 'fa-solid fa-network-wired',
      costText: '功能卡・立即生效',
      desc: '這回合中，指定一張城市的用電需求 -2。',
      enDesc: 'Choose 1 City Card. Its energy requirement -2 in this round.',
    },
    2,
    0
  );

  pushCard(
    {
      category: CARD_CATEGORIES.ACTION,
      kind: 'action',
      actionType: 'energy_saving',
      name: '節能獎勵',
      enName: 'ENERGY SAVING REWARDS',
      color: '#8f3428',
      accent: '#f5b041',
      icon: 'fa-solid fa-leaf',
      costText: '功能卡・立即生效',
      desc: '這回合中，指定一張城市的用電需求 -1，接著你從場上取得 1 張牌。',
      enDesc: 'Choose 1 City Card. Its energy requirement -1 in this round. Take 1 Action Card.',
    },
    3,
    0
  );

  pushCard(
    {
      category: CARD_CATEGORIES.ACTION,
      kind: 'action',
      actionType: 'energy_summit',
      name: '能源座談會',
      enName: 'ENERGY SUMMIT',
      color: '#8f3428',
      accent: '#f5b041',
      icon: 'fa-solid fa-people-group',
      costText: '功能卡・立即生效',
      desc: '從牌堆翻開 2 張牌到場上，接著你從場上取得 2 張牌。',
      enDesc: 'Draw 2 Action Cards to the supply. You may take 2 Action Cards from the supply.',
    },
    4,
    0
  );

  pushCard(
    {
      category: CARD_CATEGORIES.ACTION,
      kind: 'action',
      actionType: 'carbon_capture',
      name: '碳捕獲與封存',
      enName: 'CARBON CAPTURE AND STORAGE',
      color: '#8f3428',
      accent: '#f5b041',
      icon: 'fa-solid fa-cloud-arrow-down',
      costText: '功能卡・立即生效',
      desc: '這回合中你發電所產生的碳排量減半，接著你從場上取得 1 張牌。',
      enDesc: 'Your carbon emission is halved in this round. You may take 1 Action Card.',
    },
    2,
    0
  );

  pushCard(
    {
      category: CARD_CATEGORIES.ACTION,
      kind: 'action',
      actionType: 'early_decommission',
      name: '提前除役',
      enName: 'EARLY DECOMMISSION',
      color: '#8f3428',
      accent: '#f5b041',
      icon: 'fa-solid fa-hammer',
      costText: '功能卡・立即生效',
      desc: '所有面前發電廠比你多的玩家，各自棄掉自己面前的一座發電廠。',
      enDesc: 'Players who have more power plants than you must discard 1 power plant.',
    },
    2,
    1
  );

  pushCard(
    {
      category: CARD_CATEGORIES.ACTION,
      kind: 'action',
      actionType: 'nuclear_safety',
      name: '核安疑慮',
      enName: 'NUCLEAR SAFETY ISSUE',
      color: '#8f3428',
      accent: '#f5b041',
      icon: 'fa-solid fa-triangle-exclamation',
      costText: '功能卡・立即生效',
      desc: '指定一名玩家，他必須棄掉面前的一座核電廠。',
      enDesc: 'Choose 1 player. Discard 1 of his/her Nuclear Power Plants.',
    },
    2,
    2
  );

  // 8. 燃料卡 (13 張)
  pushCard(
    {
      category: CARD_CATEGORIES.FUEL,
      kind: 'fuel',
      fuelType: 'gas',
      name: '天然氣燃料',
      enName: 'NATURAL GAS FUEL',
      color: '#f2ead8',
      textColor: '#3a2b1c',
      accent: '#eb7a26',
      icon: 'fa-solid fa-oil-well',
      costText: '燃氣發電專用燃料',
      desc: '作為燃氣發電廠的 1 份天然氣燃料使用（可省去棄 2 張手牌）。',
      enDesc: 'Natural gas fuel for Gas-fired Power Plant (+2 carbon -> 3 power).',
    },
    6,
    0
  );

  pushCard(
    {
      category: CARD_CATEGORIES.FUEL,
      kind: 'fuel',
      fuelType: 'nuclear_dual',
      name: '核燃料 / 貯存桶',
      enName: 'URANIUM OR WASTE DRUM',
      color: '#f2ead8',
      textColor: '#1a3a45',
      accent: '#2d8299',
      icon: 'fa-solid fa-atom',
      costText: '核燃料 或 核廢料貯存桶',
      desc: '啟動核電廠時可當作「核燃料」或「核廢料貯存桶」（貯存桶無法以手牌代替）。',
      enDesc: 'Acts as Uranium Fuel or Nuclear Waste Drum for Nuclear Power Plant.',
    },
    7,
    1
  );

  const filtered = playerCount < 4 ? raw.filter((c) => !c.fourPlayerOnly) : raw;
  return assignBackPowerValues(filtered);
}

/**
 * 建立完整 15 張城市卡
 * @param {number} playerCount 玩家人數 (2~4)
 */
export function createCityDeck(playerCount = 4) {
  const specs = [
    { name: '綠意小鎮', demand: 6, stars: 2, color: '#6ea845', count: 2, fourP: 0 },
    { name: '港灣城市', demand: 7, stars: 3, color: '#47947b', count: 3, fourP: 0 },
    { name: '工業都心', demand: 9, stars: 3, color: '#ba8338', count: 4, fourP: 1 },
    { name: '科技都會', demand: 10, stars: 4, color: '#e06760', count: 3, fourP: 0 },
    { name: '超級大都會', demand: 12, stars: 4, color: '#3962b8', count: 3, fourP: 3 },
  ];

  const deck = [];
  let uid = 1;
  for (const s of specs) {
    for (let i = 0; i < s.count; i++) {
      const is4P = i < s.fourP;
      if (playerCount < 4 && is4P) continue;
      deck.push({
        id: `c_${uid++}`,
        name: s.name,
        demand: s.demand,
        stars: s.stars,
        color: s.color,
        fourPlayerOnly: is4P,
        icon: 'fa-solid fa-lightbulb',
      });
    }
  }
  return deck;
}

/**
 * Fisher-Yates 洗牌演算法
 */
export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
