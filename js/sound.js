/**
 * Web Audio API 程式合成音效引擎
 * 提供抽牌、出牌、發電啟動、碳積木落磚、碳塔倒塌、城市點亮等真實聽覺回饋
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone({ freq = 440, endFreq = null, duration = 0.14, type = 'sine', gain = 0.12, delay = 0 }) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  // 拿牌 / 抽牌音效
  playCardDraw() {
    this.playTone({ freq: 320, endFreq: 540, duration: 0.1, type: 'triangle', gain: 0.11 });
  }

  // 興建發電廠 / 打出功能卡
  playCardPlay() {
    this.playTone({ freq: 260, endFreq: 390, duration: 0.12, type: 'sine', gain: 0.13 });
    this.playTone({ freq: 520, endFreq: 660, duration: 0.14, type: 'triangle', gain: 0.1, delay: 0.06 });
  }

  // 堆疊碳積木碰撞木塊聲
  playBlockDrop() {
    this.playTone({ freq: 185, endFreq: 90, duration: 0.09, type: 'square', gain: 0.12 });
    this.playTone({ freq: 310, endFreq: 140, duration: 0.06, type: 'triangle', gain: 0.09, delay: 0.02 });
  }

  // 碳塔倒塌音效
  playTowerCollapse() {
    const freqs = [240, 190, 150, 110, 85, 70];
    freqs.forEach((f, idx) => {
      this.playTone({
        freq: f + Math.random() * 40,
        endFreq: 40,
        duration: 0.18,
        type: 'sawtooth',
        gain: 0.11,
        delay: idx * 0.055,
      });
    });
  }

  // 發電成功充能音效
  playPowerUp() {
    this.playTone({ freq: 330, endFreq: 440, duration: 0.14, type: 'sine', gain: 0.12, delay: 0 });
    this.playTone({ freq: 440, endFreq: 660, duration: 0.18, type: 'triangle', gain: 0.12, delay: 0.09 });
    this.playTone({ freq: 660, endFreq: 880, duration: 0.24, type: 'sine', gain: 0.1, delay: 0.18 });
  }

  // 點亮城市獲得分數音效
  playCityClaim() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone({ freq: n, duration: 0.22, type: 'triangle', gain: 0.13, delay: idx * 0.075 });
    });
  }

  // 錯誤 / 警告音效
  playError() {
    this.playTone({ freq: 200, endFreq: 130, duration: 0.16, type: 'sawtooth', gain: 0.1 });
  }
}

export const sound = new SoundEngine();
