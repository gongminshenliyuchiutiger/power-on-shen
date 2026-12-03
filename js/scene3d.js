/**
 * 《電力啟動 POWER ON!》3D 桌遊場景與物理碳塔引擎
 * 基於 Three.js 建置：3D 互動桌面、動態 Canvas 卡牌、3D 迷你電廠模型、真實重心物理碳排放積木塔
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const HEX_RADIUS = 0.36;
const BLOCK_H = 0.26;
const TOWER_BASE_POS = new THREE.Vector3(5.6, 0.12, -0.4);

/**
 * 程式繪製六角形碳排放積木頂面紋理（六角蜂巢 + CO2 標記）
 */
function createHexCarbonTopTexture(isEven = true) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = isEven ? '#232933' : '#2f3744';
  ctx.fillRect(0, 0, 256, 256);

  // 六角內框發光線
  ctx.save();
  ctx.translate(128, 128);
  ctx.strokeStyle = isEven ? '#f59e0b' : '#fb923c';
  ctx.lineWidth = 8;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 6;
    const x = Math.cos(a) * 96;
    const y = Math.sin(a) * 96;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  // 中央 CO2 字樣
  ctx.fillStyle = '#fde68a';
  ctx.font = '900 54px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CO₂', 0, 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 建立一顆 3D 六角柱碳排放積木（含六角霓虹邊線增加立體辨識度）
 */
function createHexCarbonMesh(level, isGhost = false) {
  const geo = new THREE.CylinderGeometry(HEX_RADIUS, HEX_RADIUS, BLOCK_H, 6);
  let mesh;
  if (isGhost) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.68,
      roughness: 0.2,
    });
    mesh = new THREE.Mesh(geo, mat);
  } else {
    const isEven = level % 2 === 0;
    const topTex = createHexCarbonTopTexture(isEven);
    const sideMat = new THREE.MeshStandardMaterial({
      color: isEven ? 0x262d38 : 0x343d4c,
      roughness: 0.65,
      metalness: 0.25,
      emissive: 0x9a3412,
      emissiveIntensity: 0.16,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: topTex,
      roughness: 0.45,
      metalness: 0.2,
    });
    mesh = new THREE.Mesh(geo, [sideMat, topMat, sideMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }

  // 六角稜線發光邊框
  const edges = new THREE.EdgesGeometry(geo);
  const line = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({
      color: isGhost ? 0x7dd3fc : 0xf59e0b,
      transparent: true,
      opacity: isGhost ? 0.9 : 0.65,
    })
  );
  mesh.add(line);
  return mesh;
}

/**
 * 純程式繪製向量五角星（避免依賴字型符號）
 */
function drawVectorStar(ctx, cx, cy, spikes, outerR, innerR) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * 純程式繪製向量閃電圖騰
 */
function drawVectorBolt(ctx, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(4, -18);
  ctx.lineTo(-10, 2);
  ctx.lineTo(0, 2);
  ctx.lineTo(-5, 18);
  ctx.lineTo(11, -3);
  ctx.lineTo(1, -3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * 建立真正俐落圓角的 3D 卡牌 ExtrudeGeometry，並將頂面 UV 精準映射至 [0, 1]
 */
function createRoundedCardGeometry(width, depth, thickness = 0.045, radius = 0.13) {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 16,
  });

  // 轉成平放於 XZ 平面（頂面朝 +Y）
  geo.rotateX(-Math.PI / 2);

  // 重新計算平面 UV，讓頂面完整貼合 0..1 紋理，無任何灰邊或露角
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const u = (x + hw) / width;
    const v = 1 - (z + hd) / depth;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 繪製高解析 3D/2D 共用卡牌 Canvas（512x720 俐落滿版，供桌上 3D 牌卡與底部手牌 100% 統一樣式）
 */
export function renderCardCanvas(card, type = 'game', extra = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2); // 沿用 256x360 座標系但以 2 倍高解析度渲染

  // 滿版底色（讓真實 3D 圓角幾何體裁切出完美邊緣，完全不會露出灰角或黑縫）
  const bgGrad = ctx.createLinearGradient(0, 0, 256, 360);
  bgGrad.addColorStop(0, card.color || '#2c3e50');
  bgGrad.addColorStop(1, '#18222f');
  ctx.fillStyle = card.kind === 'fuel' ? card.color : bgGrad;
  ctx.fillRect(0, 0, 256, 360);

  // 內縮俐落圓角邊框線
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 348, 16);
  ctx.lineWidth = extra.highlight ? 6 : 3.5;
  ctx.strokeStyle = extra.highlight ? '#ffd166' : 'rgba(255,255,255,0.42)';
  ctx.stroke();

  if (type === 'city') {
    // 城市卡紋理：發光燈泡與程式繪製城市天際線
    const grad = ctx.createRadialGradient(128, 130, 12, 128, 130, 92);
    grad.addColorStop(0, '#fff9d6');
    grad.addColorStop(0.62, 'rgba(255,235,160,0.48)');
    grad.addColorStop(1, 'rgba(255,255,255,0.04)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(128, 130, 82, 0, Math.PI * 2);
    ctx.fill();

    // 向量五角星星分數 (頂部)
    ctx.fillStyle = '#ffe066';
    const starSpacing = 28;
    const startX = 128 - ((card.stars - 1) * starSpacing) / 2;
    for (let s = 0; s < card.stars; s++) {
      drawVectorStar(ctx, startX + s * starSpacing, 34, 5, 11, 5);
    }

    // 城市剪影建築
    ctx.fillStyle = 'rgba(18, 28, 38, 0.82)';
    ctx.fillRect(68, 145, 20, 42);
    ctx.fillRect(92, 120, 26, 67);
    ctx.fillRect(122, 100, 24, 87);
    ctx.fillRect(150, 132, 22, 55);
    ctx.fillRect(176, 152, 16, 35);
    // 建築亮窗
    ctx.fillStyle = '#fde68a';
    for (let wy = 112; wy < 176; wy += 14) {
      ctx.fillRect(128, wy, 5, 7);
      ctx.fillRect(136, wy, 5, 7);
      if (wy >= 128) ctx.fillRect(99, wy, 10, 6);
    }

    // 燈泡螺旋底座
    ctx.fillStyle = '#f4c542';
    ctx.beginPath();
    ctx.roundRect(96, 198, 64, 34, 8);
    ctx.fill();
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(102, 210);
    ctx.lineTo(154, 210);
    ctx.moveTo(104, 222);
    ctx.lineTo(152, 222);
    ctx.stroke();

    // 下半部深色資訊區
    ctx.fillStyle = '#141e27';
    ctx.beginPath();
    ctx.roundRect(10, 242, 236, 108, [4, 4, 14, 14]);
    ctx.fill();

    // 城市名稱
    ctx.fillStyle = '#e8f1f5';
    ctx.font = 'bold 21px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(card.name, 128, 272);

    // 需求電量
    const effectiveDemand = Math.max(0, card.demand - (extra.discount || 0));
    ctx.fillStyle = extra.discount ? '#4ade80' : '#ffd166';
    ctx.font = '900 46px "Noto Sans TC", sans-serif';
    ctx.fillText(`${effectiveDemand}`, 128, 326);

    ctx.fillStyle = '#9db4c0';
    ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
    ctx.fillText(extra.discount ? `原需求 ${card.demand} (已折抵)` : '所需電力', 128, 344);
  } else {
    // 遊戲卡紋理
    const isFuel = card.kind === 'fuel';
    const textColor = isFuel ? card.textColor || '#222' : '#ffffff';

    // 頂部標題帶
    ctx.fillStyle = isFuel ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.roundRect(12, 14, 232, 58, 12);
    ctx.fill();

    // 數值徽章（純向量閃電 + 數字）
    if (card.kind === 'plant') {
      ctx.fillStyle = '#ffd166';
      drawVectorBolt(ctx, 34, 43, 0.95);
      ctx.font = '900 32px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${card.power}`, 50, 54);

      if (card.carbon > 0) {
        ctx.fillStyle = '#1f2933';
        ctx.beginPath();
        ctx.roundRect(154, 22, 82, 40, 10);
        ctx.fill();
        ctx.fillStyle = '#ff9f43';
        ctx.font = 'bold 19px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`碳 x${card.carbon}`, 195, 49);
      } else if (card.category === 'nuclear') {
        ctx.fillStyle = '#132a33';
        ctx.beginPath();
        ctx.roundRect(146, 22, 88, 40, 10);
        ctx.fill();
        ctx.fillStyle = '#6ee7f5';
        ctx.font = 'bold 17px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('需貯存桶', 190, 48);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.roundRect(148, 22, 86, 40, 10);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 17px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('再生能源', 191, 48);
      }
    } else if (card.kind === 'action') {
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 21px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('功能卡 ACTION', 128, 50);
    } else {
      ctx.fillStyle = card.accent;
      ctx.font = 'bold 21px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('燃料卡 FUEL', 128, 50);
    }

    // 中央精繪程式向量插畫
    ctx.save();
    ctx.translate(128, 152);
    ctx.fillStyle = isFuel ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isFuel ? card.accent : '#ffffff';
    ctx.strokeStyle = isFuel ? card.accent : '#ffffff';
    ctx.lineWidth = 5;
    if (card.category === 'coal') {
      // 雙煙囪與白煙
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.beginPath();
      ctx.arc(-18, -32, 10, 0, Math.PI * 2);
      ctx.arc(-6, -42, 12, 0, Math.PI * 2);
      ctx.arc(18, -36, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-26, -14, 15, 44);
      ctx.fillRect(10, -24, 15, 54);
      ctx.fillRect(-36, 16, 72, 20);
    } else if (card.category === 'gas') {
      // 天然氣火焰與雙層儲槽
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.quadraticCurveTo(32, -2, 0, 34);
      ctx.quadraticCurveTo(-32, -2, 0, -38);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(14, 6, 0, 24);
      ctx.quadraticCurveTo(-14, 6, 0, -14);
      ctx.fill();
    } else if (card.category === 'nuclear') {
      // 原子核與三軌電子環
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      for (let a = 0; a < 3; a++) {
        ctx.save();
        ctx.rotate((a * Math.PI) / 3);
        ctx.beginPath();
        ctx.ellipse(0, 0, 38, 14, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (card.category === 'solar') {
      // 太陽與斜角光電板
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(24, -26, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(-34, -8, 68, 36);
      ctx.beginPath();
      ctx.moveTo(-34, 10);
      ctx.lineTo(34, 10);
      ctx.moveTo(-11, -8);
      ctx.lineTo(-11, 28);
      ctx.moveTo(11, -8);
      ctx.lineTo(11, 28);
      ctx.stroke();
    } else if (card.category === 'wind') {
      // 風力發電機三葉片
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 40);
      ctx.stroke();
      for (let a = 0; a < 3; a++) {
        const ang = (a * 2 * Math.PI) / 3 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * 34, Math.sin(ang) * 34);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (card.category === 'hydro') {
      // 水力波浪與渦輪環
      for (let y = -16; y <= 16; y += 16) {
        ctx.beginPath();
        ctx.moveTo(-34, y);
        ctx.quadraticCurveTo(-17, y - 11, 0, y);
        ctx.quadraticCurveTo(17, y + 11, 34, y);
        ctx.stroke();
      }
    } else if (card.kind === 'fuel') {
      // 燃料桶 / 氣槽造型
      ctx.lineWidth = 4;
      ctx.strokeRect(-22, -26, 44, 52);
      ctx.beginPath();
      ctx.moveTo(-22, -8);
      ctx.lineTo(22, -8);
      ctx.moveTo(-22, 10);
      ctx.lineTo(22, 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 1, 7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 功能卡科技電網節點
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.stroke();
      drawVectorBolt(ctx, 0, 0, 1.15);
    }
    ctx.restore();

    // 卡牌名稱與英文副標
    ctx.fillStyle = textColor;
    ctx.font = '900 22px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(card.name, 128, 224);

    ctx.fillStyle = isFuel ? 'rgba(0,0,0,0.52)' : 'rgba(255,255,255,0.68)';
    ctx.font = 'bold 9.5px sans-serif';
    ctx.fillText((card.enName || '').slice(0, 32), 128, 239);

    // 費用標籤列
    ctx.fillStyle = isFuel ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.roundRect(18, 246, 220, 22, 6);
    ctx.fill();
    ctx.fillStyle = isFuel ? card.accent : '#fde68a';
    ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
    ctx.fillText(card.costText || '', 128, 261);

    // 原牌卡完整中文說明 / 能源小知識（自動換行排版）
    const infoText = card.fact || card.desc || '';
    ctx.fillStyle = isFuel ? 'rgba(0,0,0,0.82)' : 'rgba(255,255,255,0.94)';
    ctx.font = '500 11.5px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    const maxW = 216;
    const lines = [];
    let currentLine = '';
    for (const ch of infoText) {
      if (ctx.measureText(currentLine + ch).width > maxW) {
        lines.push(currentLine);
        currentLine = ch;
      } else {
        currentLine += ch;
      }
    }
    if (currentLine) lines.push(currentLine);
    lines.slice(0, 3).forEach((ln, idx) => {
      ctx.fillText(ln, 128, 286 + idx * 15);
    });

    // 原牌卡英文說明（單行/雙行微字）
    if (card.enFact && !extra.activated) {
      ctx.fillStyle = isFuel ? 'rgba(0,0,0,0.48)' : 'rgba(255,255,255,0.62)';
      ctx.font = 'italic 8.5px sans-serif';
      const enWords = card.enFact.split(' ');
      const enLines = [];
      let eline = '';
      for (const w of enWords) {
        const test = eline ? `${eline} ${w}` : w;
        if (ctx.measureText(test).width > maxW) {
          enLines.push(eline);
          eline = w;
        } else {
          eline = test;
        }
      }
      if (eline) enLines.push(eline);
      const baseEnY = 286 + Math.min(lines.length, 3) * 15 + 2;
      enLines.slice(0, 2).forEach((ln, idx) => {
        ctx.fillText(ln, 128, baseEnY + idx * 11);
      });
    }

    // 若已於本回合啟動發電，顯示發電中標記
    if (extra.activated) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.94)';
      ctx.beginPath();
      ctx.roundRect(38, 320, 180, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
      ctx.fillText('本回合已發電', 128, 338);
    }
  }

  return canvas;
}

/**
 * 將共用卡牌 Canvas 轉為 Three.js Texture
 */
function createCardTexture(card, type = 'game', extra = {}) {
  const canvas = renderCardCanvas(card, type, extra);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 繪製牌堆頂部 0 / 1 / 2 黃色發電開關卡背紋理（512x720 高解析滿版）
 */
function createDeckBackTexture(powerValue) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);

  const grad = ctx.createLinearGradient(0, 0, 256, 360);
  grad.addColorStop(0, '#ffe600');
  grad.addColorStop(1, '#ffb703');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 360);
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 348, 16);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(180, 83, 9, 0.85)';
  ctx.font = '900 22px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('電力啟動 POWER ON!', 128, 52);

  ctx.fillStyle = '#d97706';
  ctx.font = '900 132px "Noto Sans TC", sans-serif';
  ctx.fillText(`${powerValue}`, 128, 200);

  // 紅色開關裝飾
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(62, 232, 132, 84, 14);
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.roundRect(120, 244, 62, 60, 10);
  ctx.fill();
  ctx.fillStyle = '#15803d';
  ctx.font = '900 22px sans-serif';
  ctx.fillText('ON', 92, 282);

  ctx.fillStyle = '#78350f';
  ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
  ctx.fillText('太陽 / 風力即時發電量', 128, 340);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 依據電廠類型建立精緻 3D 迷你發電廠建築模型
 */
function createMiniPlantModel(category, activated = false) {
  const group = new THREE.Group();
  const emissiveIntensity = activated ? 0.65 : 0.08;

  if (category === 'coal') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.28, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xb9382c, roughness: 0.6, emissive: 0xff5533, emissiveIntensity })
    );
    base.position.y = 0.14;
    group.add(base);
    [-0.16, 0.16].forEach((x) => {
      const chim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.09, 0.56, 12),
        new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.7 })
      );
      chim.position.set(x, 0.42, -0.05);
      group.add(chim);
    });
  } else if (category === 'gas') {
    const tank = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0xeb7a26, roughness: 0.35, metalness: 0.3, emissive: 0xff9f43, emissiveIntensity })
    );
    tank.position.set(-0.14, 0.24, 0);
    group.add(tank);
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.44, 12),
      new THREE.MeshStandardMaterial({ color: 0xf4a261, roughness: 0.4, metalness: 0.4 })
    );
    pipe.position.set(0.18, 0.22, 0);
    group.add(pipe);
  } else if (category === 'nuclear') {
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.26, 0.62, 16),
      new THREE.MeshStandardMaterial({ color: 0x9ecae1, roughness: 0.4, emissive: 0x38bdf8, emissiveIntensity })
    );
    tower.position.set(-0.12, 0.31, 0);
    group.add(tower);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x2d8299, roughness: 0.3, metalness: 0.25 })
    );
    dome.position.set(0.18, 0.12, 0.05);
    group.add(dome);
  } else if (category === 'solar') {
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.06, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.2, metalness: 0.6, emissive: 0x60a5fa, emissiveIntensity })
    );
    panel.position.set(0, 0.24, 0);
    panel.rotation.x = 0.42;
    group.add(panel);
    const stand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.06, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8 })
    );
    stand.position.y = 0.11;
    group.add(stand);
  } else if (category === 'wind') {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.05, 0.68, 10),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3 })
    );
    pole.position.y = 0.34;
    group.add(pole);
    const rotor = new THREE.Group();
    rotor.position.set(0, 0.66, 0.05);
    rotor.userData.isWindRotor = true;
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.32, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xa3e635, emissive: 0x84cc16, emissiveIntensity })
      );
      blade.position.y = 0.15;
      const holder = new THREE.Group();
      holder.rotation.z = (i * Math.PI * 2) / 3;
      holder.add(blade);
      rotor.add(holder);
    }
    group.add(rotor);
  } else if (category === 'hydro') {
    const dam = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.26, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.2, emissive: 0x0ea5e9, emissiveIntensity })
    );
    dam.position.y = 0.13;
    group.add(dam);
    const wheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.045, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 })
    );
    wheel.position.set(0, 0.26, 0.18);
    wheel.userData.isWindRotor = true;
    group.add(wheel);
  }

  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return group;
}

export class PowerOnScene3D {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.isLightTheme = true;
    this.scene.background = new THREE.Color(0xeaf2fa);
    this.scene.fog = new THREE.FogExp2(0xeaf2fa, 0.015);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
    if (w / h < 0.9) {
      this.camera.position.set(0, 17.5, 16.5);
    } else {
      this.camera.position.set(0, 12.8, 12.2);
    }

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2.18;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 24;
    this.controls.target.set(0, 0.3, 0.4);

    // 鏡頭平滑動畫狀態
    this.cameraLerp = null;

    // 互動射線檢測
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.clickableMeshes = [];
    this.hoveredMesh = null;

    // 場景物件群組
    this.supplyGroup = new THREE.Group();
    this.cityGroup = new THREE.Group();
    this.plantsGroup = new THREE.Group();
    this.deckGroup = new THREE.Group();
    this.towerGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();

    this.scene.add(this.supplyGroup);
    this.scene.add(this.cityGroup);
    this.scene.add(this.plantsGroup);
    this.scene.add(this.deckGroup);
    this.scene.add(this.towerGroup);
    this.scene.add(this.fxGroup);

    // 碳塔物理資料
    this.towerBlocks = [];
    this.fallingBlocks = []; // 倒塌散落物理物件
    this.droppingBlock = null; // 正在下落的一顆積木
    this.ghostBlock = null;
    this.towerMode = false;
    this.ghostState = { x: 0, z: 0, rotY: 0 };
    this.particles = [];
    this.clock = new THREE.Clock();

    this._setupLights();
    this._setupTable();
    this._setupTowerBase();
    this._bindEvents();
    this._animate();
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.15);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfffaf0, 1.45);
    this.dirLight.position.set(7, 16, 9);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 36;
    const d = 12;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    // 柔和補光
    this.accentLight = new THREE.PointLight(0x38bdf8, 0.55, 18);
    this.accentLight.position.set(5.6, 5.5, 2.2);
    this.scene.add(this.accentLight);

    this.warmLight = new THREE.PointLight(0xf59e0b, 0.45, 18);
    this.warmLight.position.set(-5.5, 4.5, 3.5);
    this.scene.add(this.warmLight);
  }

  _createTableTexture(light = true) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 768;
    const ctx = c.getContext('2d');

    const grad = ctx.createRadialGradient(512, 384, 60, 512, 384, 620);
    if (light) {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.65, '#f2f6fb');
      grad.addColorStop(1, '#e2ebf5');
    } else {
      grad.addColorStop(0, '#192a3d');
      grad.addColorStop(0.65, '#111d2c');
      grad.addColorStop(1, '#0b131e');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 768);

    // 細緻電路格線
    ctx.strokeStyle = light ? 'rgba(14, 116, 144, 0.08)' : 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= 1024; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 768);
      ctx.stroke();
    }
    for (let y = 0; y <= 768; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1024, y);
      ctx.stroke();
    }

    // 區域分隔光框
    ctx.strokeStyle = light ? 'rgba(217, 119, 6, 0.35)' : 'rgba(251, 191, 36, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 976, 720);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _setupTable() {
    const tex = this._createTableTexture(this.isLightTheme);
    const woodColor = this.isLightTheme ? 0xc99c6d : 0x2a1f18;
    const tableGeo = new THREE.BoxGeometry(17.2, 0.45, 11.4);
    this.tableTopMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.06 });
    this.tableSideMat = new THREE.MeshStandardMaterial({ color: woodColor, roughness: 0.65 });
    const tableMat = [
      this.tableSideMat,
      this.tableSideMat,
      this.tableTopMat,
      this.tableSideMat,
      this.tableSideMat,
      this.tableSideMat,
    ];
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.position.y = -0.225;
    table.receiveShadow = true;
    this.scene.add(table);

    // 桌面原木外框條
    const rimGeo = new THREE.BoxGeometry(17.6, 0.52, 11.8);
    this.rimMat = new THREE.MeshStandardMaterial({
      color: this.isLightTheme ? 0xb58454 : 0x3b2a1e,
      roughness: 0.55,
      metalness: 0.1,
    });
    const rim = new THREE.Mesh(rimGeo, this.rimMat);
    rim.position.y = -0.28;
    rim.receiveShadow = true;
    this.scene.add(rim);
  }

  _setupTowerBase() {
    // 六角形碳排放積木堆疊平台（與精緻六角積木等比搭配）
    this.towerBaseMat = new THREE.MeshStandardMaterial({
      color: this.isLightTheme ? 0xdbe5f0 : 0x1e293b,
      roughness: 0.4,
      metalness: 0.25,
    });
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.26, 0.14, 6),
      this.towerBaseMat
    );
    base.position.set(TOWER_BASE_POS.x, 0.07, TOWER_BASE_POS.z);
    base.receiveShadow = true;
    base.castShadow = true;
    this.scene.add(base);

    // 六角警示發光環
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.96, 6),
      new THREE.MeshBasicMaterial({ color: 0xea580c, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.rotation.z = Math.PI / 6;
    ring.position.set(TOWER_BASE_POS.x, 0.145, TOWER_BASE_POS.z);
    this.scene.add(ring);

    // 預覽放置六角碳積木 (Ghost Hex Block)
    this.ghostBlock = createHexCarbonMesh(0, true);
    this.ghostBlock.visible = false;
    this.scene.add(this.ghostBlock);
  }

  /**
   * 即時切換 3D 場景明亮 / 深色主題
   */
  setTheme(light = true) {
    this.isLightTheme = light;
    const bgHex = light ? 0xeaf2fa : 0x0b1320;
    this.scene.background.setHex(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, light ? 0.015 : 0.022);

    if (this.hemiLight) {
      this.hemiLight.color.setHex(light ? 0xffffff : 0xdbeafe);
      this.hemiLight.groundColor.setHex(light ? 0xcbd5e1 : 0x1e293b);
      this.hemiLight.intensity = light ? 1.15 : 0.72;
    }
    if (this.tableTopMat) {
      if (this.tableTopMat.map) this.tableTopMat.map.dispose();
      this.tableTopMat.map = this._createTableTexture(light);
      this.tableTopMat.needsUpdate = true;
    }
    if (this.tableSideMat) this.tableSideMat.color.setHex(light ? 0xc99c6d : 0x2a1f18);
    if (this.rimMat) this.rimMat.color.setHex(light ? 0xb58454 : 0x3b2a1e);
    if (this.towerBaseMat) this.towerBaseMat.color.setHex(light ? 0xdbe5f0 : 0x1e293b);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    const updatePointer = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    dom.addEventListener('pointermove', (e) => {
      updatePointer(e);
      if (this.towerMode && !this.droppingBlock) {
        // 在碳塔模式中，可透過滑鼠微調 X/Z 偏移
        return;
      }
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);
      if (hits.length > 0) {
        const hit = hits[0].object;
        if (this.hoveredMesh !== hit) {
          if (this.hoveredMesh) this.hoveredMesh.userData.targetY = this.hoveredMesh.userData.baseY;
          this.hoveredMesh = hit;
          this.hoveredMesh.userData.targetY = this.hoveredMesh.userData.baseY + 0.22;
        }
        dom.style.cursor = 'pointer';
      } else {
        if (this.hoveredMesh) {
          this.hoveredMesh.userData.targetY = this.hoveredMesh.userData.baseY;
          this.hoveredMesh = null;
        }
        dom.style.cursor = 'grab';
      }
    });

    let downPos = { x: 0, y: 0 };
    dom.addEventListener('pointerdown', (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 8) return; // 拖曳旋轉鏡頭不算點擊

      updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData;
        if (data.onClick) data.onClick();
      }
    });

    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /**
   * 切換 3D 攝影機視角
   */
  setCameraPreset(preset = 'overview') {
    const towerTopY = TOWER_BASE_POS.y + Math.max(0.9, this.towerBlocks.length * BLOCK_H);
    if (preset === 'tower') {
      this.cameraLerp = {
        pos: new THREE.Vector3(TOWER_BASE_POS.x + 2.1, towerTopY + 2.0, TOWER_BASE_POS.z + 3.4),
        target: new THREE.Vector3(TOWER_BASE_POS.x, Math.max(0.6, towerTopY - 0.35), TOWER_BASE_POS.z),
        alpha: 0,
      };
    } else if (preset === 'top') {
      this.cameraLerp = {
        pos: new THREE.Vector3(0, 17.5, 2.2),
        target: new THREE.Vector3(0, 0, 0),
        alpha: 0,
      };
    } else {
      const isPortrait = this.camera.aspect < 0.9;
      this.cameraLerp = {
        pos: isPortrait ? new THREE.Vector3(0, 17.5, 16.5) : new THREE.Vector3(0, 12.6, 12.4),
        target: new THREE.Vector3(0, 0.2, 0.5),
        alpha: 0,
      };
    }
  }

  /**
   * 釋放群組內所有舊物件與紋理
   */
  _clearGroup(group) {
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
      obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => {
              if (m.map) m.map.dispose();
              m.dispose();
            });
          } else {
            if (child.material.map) child.material.map.dispose();
            child.material.dispose();
          }
        }
      });
    }
  }

  /**
   * 依據遊戲狀態完整同步 3D 桌面
   */
  syncGameState(state) {
    this.clickableMeshes = [];
    this.hoveredMesh = null;

    // 1. 繪製牌堆（真正圓角立體牌疊，頂部顯示 0 / 1 / 2 太陽與風力發電量）
    this._clearGroup(this.deckGroup);
    const deckCount = state.gameDeck.length;
    const stackH = Math.max(0.14, Math.min(1.4, deckCount * 0.025));
    const deckGeo = createRoundedCardGeometry(1.54, 2.16, stackH, 0.14);
    const topTex = createDeckBackTexture(state.renewablePower);
    const deckSideMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.55 });
    const deckMesh = new THREE.Mesh(deckGeo, [
      new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.32 }),
      deckSideMat,
    ]);
    deckMesh.position.set(-5.6, 0.02, -1.55);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    this.deckGroup.add(deckMesh);

    // 統一 3x3 九張牌對齊網格參數（上方 3 張城市卡 + 下方 2x3 場上遊戲卡完全垂直對齊）
    const GRID_CARD_W = 1.54;
    const GRID_CARD_D = 2.16;
    const GRID_START_X = -2.15;
    const GRID_COL_GAP = 1.98;
    const ROW_CITY_Z = -4.05;
    const ROW_SUPPLY_Z = [-1.55, 0.95];

    // 2. 繪製場上 6 張遊戲卡供應區（固定格位，取走後該格留空、其他卡片維持原位不動）
    this._clearGroup(this.supplyGroup);
    state.supply.forEach((card, idx) => {
      if (!card) return;
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const tex = createCardTexture(card, 'game', {
        highlight: state.pendingMode === 'pick_supply',
      });
      const cardEdgeColor = card.kind === 'fuel' ? 0xd8cebc : 0x1e293b;
      const mesh = new THREE.Mesh(
        createRoundedCardGeometry(GRID_CARD_W, GRID_CARD_D, 0.045, 0.13),
        [
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.34 }),
          new THREE.MeshStandardMaterial({ color: cardEdgeColor, roughness: 0.55 }),
        ]
      );
      const bx = GRID_START_X + col * GRID_COL_GAP;
      const bz = ROW_SUPPLY_Z[row] !== undefined ? ROW_SUPPLY_Z[row] : 0.95 + (row - 1) * 2.4;
      mesh.position.set(bx, 0.02, bz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = {
        baseY: 0.02,
        targetY: 0.02,
        onClick: () => {
          if (this.callbacks.onSupplyClick) this.callbacks.onSupplyClick(idx);
        },
      };
      this.supplyGroup.add(mesh);
      this.clickableMeshes.push(mesh);
    });

    // 3. 繪製場上 3 張城市卡（固定 3 欄格位，點亮後留空、其他城市維持原位不動）
    this._clearGroup(this.cityGroup);
    const activePlayer = state.players[state.currentPlayerIndex];
    const isHumanTurn = activePlayer && !activePlayer.isAI && state.phase !== 'handoff';
    state.cities.forEach((city, idx) => {
      if (!city) return;
      const discount = state.cityDiscounts[city.id] || 0;
      const effectiveDemand = Math.max(0, city.demand - discount);
      const canClaim =
        isHumanTurn &&
        state.turnPower >= effectiveDemand &&
        !state.towerCollapsedThisTurn;
      const tex = createCardTexture(city, 'city', {
        discount,
        highlight: state.pendingMode === 'pick_city' || canClaim,
      });
      const mesh = new THREE.Mesh(
        createRoundedCardGeometry(GRID_CARD_W, GRID_CARD_D, 0.05, 0.13),
        [
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3 }),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
        ]
      );
      mesh.position.set(GRID_START_X + idx * GRID_COL_GAP, 0.02, ROW_CITY_Z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = {
        baseY: 0.02,
        targetY: 0.02,
        onClick: () => {
          if (this.callbacks.onCityClick) this.callbacks.onCityClick(idx);
        },
      };
      this.cityGroup.add(mesh);
      this.clickableMeshes.push(mesh);
    });

    // 4. 繪製當前焦點玩家與對手的 3D 發電廠區（同樣使用俐落圓角幾何體）
    this._clearGroup(this.plantsGroup);
    const focusIndex =
      activePlayer && !activePlayer.isAI
        ? state.currentPlayerIndex
        : Math.max(0, state.players.findIndex((p) => !p.isAI));
    const focusPlayer = state.players[focusIndex];
    if (focusPlayer) {
      const count = focusPlayer.plants.length;
      const spacing = Math.min(1.6, 10.5 / Math.max(1, count));
      const startX = -((count - 1) * spacing) / 2 - 0.15;
      focusPlayer.plants.forEach((plant, idx) => {
        const activated =
          focusIndex === state.currentPlayerIndex &&
          state.activatedPlantIds.includes(plant.id);
        const tex = createCardTexture(plant, 'game', { activated, highlight: activated });
        const cardMesh = new THREE.Mesh(
          createRoundedCardGeometry(1.34, 1.88, 0.045, 0.12),
          [
            new THREE.MeshStandardMaterial({ map: tex, roughness: 0.34 }),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }),
          ]
        );
        const px = startX + idx * spacing;
        const pz = 3.85;
        cardMesh.position.set(px, 0.02, pz);
        cardMesh.castShadow = true;
        cardMesh.receiveShadow = true;
        cardMesh.userData = {
          baseY: 0.02,
          targetY: 0.02,
          onClick: () => {
            if (this.callbacks.onPlayerPlantClick) this.callbacks.onPlayerPlantClick(plant);
          },
        };
        this.plantsGroup.add(cardMesh);
        this.clickableMeshes.push(cardMesh);

        // 迷你 3D 電廠建築模型放在卡牌上緣
        const mini = createMiniPlantModel(plant.category, activated);
        mini.position.set(px, 0.07, pz - 0.25);
        this.plantsGroup.add(mini);
      });
    }
  }

  /**
   * 進入/退出碳塔堆疊互動模式
   */
  setTowerPlacementMode(active) {
    this.towerMode = active;
    this.ghostBlock.visible = active;
    if (active) {
      this.ghostState = { x: 0, z: 0, rotY: (this.towerBlocks.length % 2) * (Math.PI / 2) };
      this._updateGhostTransform();
      this.setCameraPreset('tower');
    } else {
      this.setCameraPreset('overview');
    }
  }

  /**
   * 更新預覽碳積木的位置與角度
   */
  updateGhost(offsetX, offsetZ, rotDeg) {
    this.ghostState.x = THREE.MathUtils.clamp(offsetX, -0.4, 0.4);
    this.ghostState.z = THREE.MathUtils.clamp(offsetZ, -0.4, 0.4);
    this.ghostState.rotY = (rotDeg * Math.PI) / 180;
    this._updateGhostTransform();
  }

  _updateGhostTransform() {
    const level = this.towerBlocks.length;
    const prevCenter = this._getTopSupportCenter();
    const targetX = prevCenter.x + this.ghostState.x;
    const targetZ = prevCenter.z + this.ghostState.z;
    const targetY = TOWER_BASE_POS.y + 0.04 + level * BLOCK_H + BLOCK_H / 2 + 0.45;

    this.ghostBlock.position.set(targetX, targetY, targetZ);
    this.ghostBlock.rotation.set(0, this.ghostState.rotY, 0);

    // 預估危險度變色（純視覺警示）
    const risk = this.estimateStabilityRisk(targetX, targetZ);
    if (risk > 0.85) {
      this.ghostBlock.material.color.setHex(0xef4444);
      this.ghostBlock.material.emissive.setHex(0xdc2626);
    } else if (risk > 0.55) {
      this.ghostBlock.material.color.setHex(0xf59e0b);
      this.ghostBlock.material.emissive.setHex(0xd97706);
    } else {
      this.ghostBlock.material.color.setHex(0x38bdf8);
      this.ghostBlock.material.emissive.setHex(0x0ea5e9);
    }
  }

  _getTopSupportCenter() {
    if (this.towerBlocks.length === 0) {
      return { x: TOWER_BASE_POS.x, z: TOWER_BASE_POS.z };
    }
    const top = this.towerBlocks[this.towerBlocks.length - 1];
    return { x: top.x, z: top.z };
  }

  /**
   * 計算若將新積木放到 (x, z) 後的碳塔失衡風險 (0~1.5，> 1.0 代表倒塌)
   * 規則：每層往上疊，質心與下層支撐面偏移會隨塔高放大；塔越高越難保持絕對穩定！
   */
  estimateStabilityRisk(newX, newZ) {
    const hypothetical = [
      ...this.towerBlocks.map((b) => ({ x: b.x, z: b.z })),
      { x: newX, z: newZ },
    ];
    const n = hypothetical.length;
    if (n === 1) {
      const dist = Math.hypot(newX - TOWER_BASE_POS.x, newZ - TOWER_BASE_POS.z);
      return dist / 0.72;
    }

    let maxRisk = 0;
    // 1. 檢查新積木相對於正下方積木的接觸穩定度
    const below = hypothetical[n - 2];
    const stepDist = Math.hypot(newX - below.x, newZ - below.z);
    // 接觸半徑隨高度微幅收緊，模擬真實木頭微晃與摩擦力極限
    const contactLimit = Math.max(0.18, 0.34 - n * 0.008);
    maxRisk = Math.max(maxRisk, stepDist / contactLimit);

    // 2. 檢查每一層以上的累積質心是否超出該支撐層
    for (let i = 0; i < n - 1; i++) {
      let sumX = 0;
      let sumZ = 0;
      const aboveCount = n - 1 - i;
      for (let j = i + 1; j < n; j++) {
        sumX += hypothetical[j].x;
        sumZ += hypothetical[j].z;
      }
      const comX = sumX / aboveCount;
      const comZ = sumZ / aboveCount;
      const support = hypothetical[i];
      const comOffset = Math.hypot(comX - support.x, comZ - support.z);
      // 越高的塔承受力矩越小
      const torqueLimit = Math.max(0.17, 0.36 - aboveCount * 0.011);
      maxRisk = Math.max(maxRisk, comOffset / torqueLimit);
    }

    // 3. 檢查相對於桌面基座的整體力矩
    let totalX = 0;
    let totalZ = 0;
    hypothetical.forEach((b) => {
      totalX += b.x;
      totalZ += b.z;
    });
    const baseOffset = Math.hypot(totalX / n - TOWER_BASE_POS.x, totalZ / n - TOWER_BASE_POS.z);
    const baseLimit = Math.max(0.24, 0.56 - n * 0.013);
    maxRisk = Math.max(maxRisk, baseOffset / baseLimit);

    return maxRisk;
  }

  /**
   * 執行放置一顆碳積木（玩家與 AI 皆呼叫此方法）
   * 回傳 Promise<{ collapsed: boolean, height: number }>
   */
  dropCarbonBlock(offsetX = 0, offsetZ = 0, rotY = 0, isAI = false) {
    return new Promise((resolve) => {
      const level = this.towerBlocks.length;
      const support = this._getTopSupportCenter();

      // 加上極微小擬真手抖偏差（高度越高手抖越有感）
      const jitterScale = isAI ? 0.08 + level * 0.014 : 0.03 + level * 0.006;
      const jitterX = (Math.random() - 0.5) * jitterScale;
      const jitterZ = (Math.random() - 0.5) * jitterScale;

      const x = support.x + offsetX + jitterX;
      const z = support.z + offsetZ + jitterZ;
      const targetY = TOWER_BASE_POS.y + 0.04 + level * BLOCK_H + BLOCK_H / 2;

      const mesh = createHexCarbonMesh(level, false);
      mesh.position.set(x, targetY + 1.35, z);
      mesh.rotation.set(0, rotY, 0);
      this.towerGroup.add(mesh);

      const risk = this.estimateStabilityRisk(x, z);
      // 超過 24 顆（實體桌遊積木極限）或風險值 > 1.0 必倒
      const willCollapse = risk >= 1.0 || this.towerBlocks.length >= 24;

      this.droppingBlock = {
        mesh,
        x,
        z,
        rotY,
        targetY,
        vy: 0,
        willCollapse,
        resolve,
      };
    });
  }

  /**
   * 觸發 3D 碳塔真實散落倒塌動畫
   */
  triggerTowerCollapse() {
    this.ghostBlock.visible = false;
    this.towerBlocks.forEach((b, idx) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 2.4 + idx * 0.12;
      this.fallingBlocks.push({
        mesh: b.mesh,
        vx: Math.cos(angle) * speed,
        vy: 0.8 + Math.random() * 1.8,
        vz: Math.sin(angle) * speed,
        rx: (Math.random() - 0.5) * 9,
        ry: (Math.random() - 0.5) * 9,
        rz: (Math.random() - 0.5) * 9,
        life: 2.2,
      });
    });
    this.towerBlocks = [];
  }

  /**
   * 重置碳塔（清空所有積木）
   */
  resetTower() {
    this._clearGroup(this.towerGroup);
    this.towerBlocks = [];
    this.fallingBlocks = [];
    this.droppingBlock = null;
  }

  /**
   * 發電特效：在桌面釋放金色能量粒子
   */
  spawnPowerBurst(colorHex = 0xfbbf24) {
    const geo = new THREE.SphereGeometry(0.09, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < 24; i++) {
      const p = new THREE.Mesh(geo, mat);
      p.position.set((Math.random() - 0.5) * 5, 0.5, 3.6 + (Math.random() - 0.5) * 1.2);
      this.fxGroup.add(p);
      this.particles.push({
        mesh: p,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 2.2 + Math.random() * 3.4,
        vz: (Math.random() - 0.5) * 3.2,
        life: 1.0,
      });
    }
  }

  getTowerHeight() {
    return this.towerBlocks.length;
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // 1. 鏡頭平滑過渡
    if (this.cameraLerp) {
      this.cameraLerp.alpha += dt * 3.2;
      const t = Math.min(1, this.cameraLerp.alpha);
      this.camera.position.lerp(this.cameraLerp.pos, t * 0.18 + 0.04);
      this.controls.target.lerp(this.cameraLerp.target, t * 0.18 + 0.04);
      if (t >= 1) this.cameraLerp = null;
    }
    this.controls.update();

    // 2. 卡牌懸停平滑浮動
    this.clickableMeshes.forEach((m) => {
      if (m.userData.targetY !== undefined) {
        m.position.y += (m.userData.targetY - m.position.y) * 0.18;
      }
    });

    // 3. 風力發電機葉片與水輪轉動
    this.plantsGroup.traverse((obj) => {
      if (obj.userData && obj.userData.isWindRotor) {
        obj.rotation.z -= dt * 2.6;
      }
    });

    // 4. 碳塔整體微微搖晃（高度越高搖晃越明顯）
    if (this.towerBlocks.length >= 4) {
      const swayAmp = Math.min(0.035, (this.towerBlocks.length - 3) * 0.0028);
      this.towerGroup.rotation.z = Math.sin(elapsed * 2.8) * swayAmp;
      this.towerGroup.rotation.x = Math.cos(elapsed * 2.2) * swayAmp * 0.7;
    } else {
      this.towerGroup.rotation.set(0, 0, 0);
    }

    // 5. 處理正在下落的碳積木
    if (this.droppingBlock) {
      const d = this.droppingBlock;
      d.vy -= 18 * dt;
      d.mesh.position.y += d.vy * dt;
      if (d.mesh.position.y <= d.targetY) {
        d.mesh.position.y = d.targetY;
        const blockRecord = { mesh: d.mesh, x: d.x, z: d.z, y: d.targetY, rotY: d.rotY };
        this.towerBlocks.push(blockRecord);
        const collapsed = d.willCollapse;
        const height = this.towerBlocks.length;
        const resolver = d.resolve;
        this.droppingBlock = null;

        if (collapsed) {
          this.triggerTowerCollapse();
        } else if (this.towerMode) {
          this._updateGhostTransform();
        }
        resolver({ collapsed, height });
      }
    }

    // 6. 處理碳塔倒塌散落物理
    for (let i = this.fallingBlocks.length - 1; i >= 0; i--) {
      const fb = this.fallingBlocks[i];
      fb.vy -= 14 * dt;
      fb.mesh.position.x += fb.vx * dt;
      fb.mesh.position.y += fb.vy * dt;
      fb.mesh.position.z += fb.vz * dt;
      fb.mesh.rotation.x += fb.rx * dt;
      fb.mesh.rotation.y += fb.ry * dt;
      fb.mesh.rotation.z += fb.rz * dt;

      if (fb.mesh.position.y < 0.18) {
        fb.mesh.position.y = 0.18;
        fb.vy *= -0.35;
        fb.vx *= 0.75;
        fb.vz *= 0.75;
      }
      fb.life -= dt;
      if (fb.life <= 0) {
        this.towerGroup.remove(fb.mesh);
        fb.mesh.geometry.dispose();
        fb.mesh.material.dispose();
        this.fallingBlocks.splice(i, 1);
      }
    }

    // 7. 處理能量粒子
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy -= 5.2 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.life -= dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life));
      if (p.life <= 0) {
        this.fxGroup.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
