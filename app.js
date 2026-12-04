/* ============================================================
   夜の小箱 · Local Kōbō
   呼吸 / 白噪音 / 倒计时 / 笔记  ← 本地，零依赖
   对话（WebLLM·WebGPU）        ← 可选，失败不影响上面
   ============================================================ */

const $ = (id) => document.getElementById(id);
const LS = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } },
};
const pad = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s).replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));

/* ============================================================
   0. 顶栏时钟
   ============================================================ */
function tickClock(){
  const d = new Date();
  $('clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
}
tickClock();
setInterval(tickClock, 15000);

/* ============================================================
   1. 呼吸 4-7-8
   ============================================================ */
const orb = $('orb');
const breathBtn = $('breathBtn');
const breathCount = $('breathCount');
let breathing = false, breathTimer = null, rounds = 0, phase = 0;

// 多种呼吸节奏，每种是一串阶段（吸气/屏息/呼气/停顿）
const BREATH_MODES = {
  '478': {
    label: '4-7-8',
    hint: '吸 4 秒 · 屏 7 秒 · 呼 8 秒，适合睡前放松',
    phases: [
      { label: '吸气', dur: 4, inflate: true },
      { label: '屏住', dur: 7, inflate: true },
      { label: '呼气', dur: 8, inflate: false },
    ],
  },
  box: {
    label: '箱式 4-4-4-4',
    hint: '吸 4 · 屏 4 · 呼 4 · 停 4，节奏均匀，帮专注',
    phases: [
      { label: '吸气', dur: 4, inflate: true },
      { label: '屏住', dur: 4, inflate: true },
      { label: '呼气', dur: 4, inflate: false },
      { label: '停顿', dur: 4, inflate: false },
    ],
  },
  simple: {
    label: '自然 4-6',
    hint: '吸 4 秒 · 呼 6 秒，不屏息，最容易上手',
    phases: [
      { label: '吸气', dur: 4, inflate: true },
      { label: '呼气', dur: 6, inflate: false },
    ],
  },
  calm: {
    label: '深缓 6-2-8',
    hint: '吸 6 · 屏 2 · 呼 8，呼气拉长，心率降得最快',
    phases: [
      { label: '吸气', dur: 6, inflate: true },
      { label: '屏住', dur: 2, inflate: true },
      { label: '呼气', dur: 8, inflate: false },
    ],
  },
};

let breathMode = LS.get('lk-breath-mode', '478');
if (!BREATH_MODES[breathMode]) breathMode = '478';

function currentPhases(){ return BREATH_MODES[breathMode].phases; }

function runPhase(){
  const phases = currentPhases();
  const p = phases[phase % phases.length];
  // 让 transition 的时长与实际阶段时长一致
  orb.style.transitionDuration = p.dur + 's, ' + p.dur + 's';
  orb.textContent = p.label;
  orb.classList.toggle('in', p.inflate);

  breathTimer = setTimeout(() => {
    phase++;
    if (phase % phases.length === 0){
      rounds++;
      breathCount.textContent = rounds + ' 轮';
    }
    if (breathing) runPhase();
  }, p.dur * 1000);
}

function setBreathMode(mode){
  if (!BREATH_MODES[mode]) return;
  breathMode = mode;
  LS.set('lk-breath-mode', mode);
  clearTimeout(breathTimer);
  breathing = false;
  rounds = 0; phase = 0;
  breathCount.textContent = '0 轮';
  breathBtn.textContent = '开始';
  orb.classList.remove('in');
  orb.style.transitionDuration = '0.4s, 0.4s';
  orb.textContent = '准备';
  document.querySelectorAll('[data-breath]').forEach(b =>
    b.classList.toggle('active', b.dataset.breath === mode));
  $('breathHint').textContent = BREATH_MODES[mode].hint;
}

document.querySelectorAll('[data-breath]').forEach(b => {
  b.addEventListener('click', () => setBreathMode(b.dataset.breath));
});

breathBtn.addEventListener('click', () => {
  breathing = !breathing;
  if (breathing){
    breathBtn.textContent = '停下';
    runPhase();
  } else {
    clearTimeout(breathTimer);
    orb.textContent = '停';
    orb.classList.remove('in');
    breathBtn.textContent = '继续';
  }
});

// 启动时应用上次选的节奏（并高亮按钮）
setBreathMode(breathMode);

/* ============================================================
   2. 白噪音（WebAudio 实时合成）
   ============================================================ */
let audioCtx = null, masterGain = null;
let rainGain = null, hissGain = null, windGain = null, waveGain = null, fireGain = null;
let noisePlaying = false;
let noiseStopTimer = null, noiseStopAt = 0, noiseStopMin = 0;
let windLfo = null, waveLfo = null;

function makeNoise(ctx, seconds, brown){
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++){
    const white = Math.random() * 2 - 1;
    if (brown){
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.5;
    } else {
      d[i] = white;
    }
  }
  return buf;
}

function buildNoise(){
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = 0;   // 从静音渐入，避免爆音
  masterGain.connect(audioCtx.destination);

  // 雨：带通白噪音
  const rainSrc = audioCtx.createBufferSource();
  rainSrc.buffer = makeNoise(audioCtx, 4, false);
  rainSrc.loop = true;
  const rainFilter = audioCtx.createBiquadFilter();
  rainFilter.type = 'bandpass';
  rainFilter.frequency.value = 1400;
  rainFilter.Q.value = 0.7;
  rainGain = audioCtx.createGain();
  rainGain.gain.value = $('rainOn').checked ? 0.055 : 0;
  rainSrc.connect(rainFilter).connect(rainGain).connect(masterGain);
  rainSrc.start();

  // 空气声：低通褐噪音
  const hissSrc = audioCtx.createBufferSource();
  hissSrc.buffer = makeNoise(audioCtx, 4, true);
  hissSrc.loop = true;
  const hissFilter = audioCtx.createBiquadFilter();
  hissFilter.type = 'lowpass';
  hissFilter.frequency.value = 700;
  hissGain = audioCtx.createGain();
  hissGain.gain.value = $('hissOn').checked ? 0.12 : 0;
  hissSrc.connect(hissFilter).connect(hissGain).connect(masterGain);
  hissSrc.start();

  // 风声：窄带噪音 + 缓慢起伏的带通频率
  const windSrc = audioCtx.createBufferSource();
  windSrc.buffer = makeNoise(audioCtx, 6, true);
  windSrc.loop = true;
  const windFilter = audioCtx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 480;
  windFilter.Q.value = 1.1;
  windGain = audioCtx.createGain();
  windGain.gain.value = $('windOn').checked ? 0.09 : 0;
  windSrc.connect(windFilter).connect(windGain).connect(masterGain);
  windSrc.start();
  // 让风的“呼啸”有强弱变化
  windLfo = audioCtx.createOscillator();
  const windDepth = audioCtx.createGain();
  windLfo.frequency.value = 0.07;
  windDepth.gain.value = 220;
  windLfo.connect(windDepth).connect(windFilter.frequency);
  windLfo.start();

  // 海浪：低频起伏的褐噪音
  const waveSrc = audioCtx.createBufferSource();
  waveSrc.buffer = makeNoise(audioCtx, 6, true);
  waveSrc.loop = true;
  const waveFilter = audioCtx.createBiquadFilter();
  waveFilter.type = 'lowpass';
  waveFilter.frequency.value = 420;
  waveGain = audioCtx.createGain();
  waveGain.gain.value = $('waveOn').checked ? 0.16 : 0;
  waveSrc.connect(waveFilter).connect(waveGain).connect(masterGain);
  waveSrc.start();
  // 8 秒一个潮汐周期
  waveLfo = audioCtx.createOscillator();
  const waveDepth = audioCtx.createGain();
  waveLfo.frequency.value = 0.125;
  waveDepth.gain.value = 0.09;
  waveLfo.connect(waveDepth).connect(waveGain.gain);
  waveLfo.start();

  // 炉火：褐噪音 + 偶发爆裂声
  const fireSrc = audioCtx.createBufferSource();
  fireSrc.buffer = makeNoise(audioCtx, 5, true);
  fireSrc.loop = true;
  const fireFilter = audioCtx.createBiquadFilter();
  fireFilter.type = 'lowpass';
  fireFilter.frequency.value = 1100;
  fireGain = audioCtx.createGain();
  fireGain.gain.value = $('fireOn').checked ? 0.1 : 0;
  fireSrc.connect(fireFilter).connect(fireGain).connect(masterGain);
  fireSrc.start();
  scheduleCrackle();
}

// 炉火的噼啪声：不定时插入短促脉冲
function scheduleCrackle(){
  if (!audioCtx || !fireGain) return;
  const next = 400 + Math.random() * 1800;
  setTimeout(() => {
    if (!audioCtx) return;
    if ($('fireOn').checked && noisePlaying){
      try{
        const t = audioCtx.currentTime;
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.frequency.value = 380 + Math.random() * 900;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.03 + Math.random() * 0.04, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        o.connect(g).connect(fireGain);
        o.start(t); o.stop(t + 0.07);
      }catch(e){}
    }
    scheduleCrackle();
  }, next);
}

function ensureAudio(){
  if (!audioCtx) buildNoise();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function updateNoiseLabel(){
  const on = ['rainOn', 'hissOn', 'windOn', 'waveOn', 'fireOn']
    .filter(id => $(id) && $(id).checked).length;
  $('noiseOnLabel').textContent = on ? on + ' 轨' : '全关';
}

$('noiseBtn').addEventListener('click', (e) => {
  const ctx = ensureAudio();
  noisePlaying = !noisePlaying;
  const target = noisePlaying ? ($('vol').value / 100) : 0;
  masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.18);
  e.target.textContent = noisePlaying ? '暂停' : '播放';
  if (noisePlaying) startNoiseStopTimer();
  else clearNoiseStopTimer();
  renderNoiseTimer();
});

/* --- 定时停止 --- */
function clearNoiseStopTimer(){
  clearInterval(noiseStopTimer);
  noiseStopTimer = null;
  noiseStopAt = 0;
}

function startNoiseStopTimer(){
  clearNoiseStopTimer();
  if (!noiseStopMin) return;
  noiseStopAt = Date.now() + noiseStopMin * 60000;
  noiseStopTimer = setInterval(() => {
    const left = noiseStopAt - Date.now();
    if (left <= 0){
      clearNoiseStopTimer();
      if (noisePlaying){
        // 慢慢淡出，不突然断掉
        masterGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.8);
        noisePlaying = false;
        $('noiseBtn').textContent = '播放';
        setTimeout(() => { if (!noisePlaying) masterGain.gain.value = 0; }, 3000);
      }
      renderNoiseTimer();
      return;
    }
    renderNoiseTimer(left);
  }, 1000);
}

function renderNoiseTimer(left){
  const el = $('noiseTimer');
  if (!noisePlaying || !noiseStopMin){ el.textContent = ''; return; }
  const ms = left != null ? left : (noiseStopAt - Date.now());
  const m = Math.max(0, Math.floor(ms / 60000));
  const sec = Math.max(0, Math.floor(ms % 60000 / 1000));
  el.textContent = '还剩 ' + m + ':' + pad(sec) + ' 自动停止';
}

document.querySelectorAll('[data-noise-min]').forEach(b => {
  b.addEventListener('click', () => {
    noiseStopMin = parseInt(b.dataset.noiseMin, 10);
    document.querySelectorAll('[data-noise-min]').forEach(x => x.classList.toggle('active', x === b));
    if (noisePlaying) startNoiseStopTimer();
    renderNoiseTimer();
  });
});
// 默认选中「不限」
document.querySelector('[data-noise-min="0"]').classList.add('active');

$('vol').addEventListener('input', (e) => {
  $('volLabel').textContent = e.target.value;
  if (masterGain && noisePlaying){
    masterGain.gain.setTargetAtTime(e.target.value / 100, audioCtx.currentTime, 0.05);
  }
});

const TRACKS = {
  rainOn: { gain: () => rainGain, level: 0.055 },
  hissOn: { gain: () => hissGain, level: 0.12 },
  windOn: { gain: () => windGain, level: 0.09 },
  waveOn: { gain: () => waveGain, level: 0.16 },
  fireOn: { gain: () => fireGain, level: 0.1 },
};
Object.entries(TRACKS).forEach(([id, cfg]) => {
  const el = $(id);
  if (!el) return;
  el.addEventListener('change', (e) => {
    const g = cfg.gain();
    if (g) g.gain.setTargetAtTime(e.target.checked ? cfg.level : 0,
                                  audioCtx ? audioCtx.currentTime : 0, 0.12);
    updateNoiseLabel();
  });
});
updateNoiseLabel();

/* ============================================================
   3. 倒计时
   ============================================================ */
const timerDisplay = $('timerDisplay');
const timerToggle = $('timerToggle');
let remain = 0, timerId = null, running = false, timerEnd = 0;
let timerTotal = 0;   // 本轮总时长（秒），0 表示还没设定

const TIMER_PRESET_KEY = 'night-box-timer-presets-v1';

function fmtDur(sec){
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
}

function renderTimer(){
  timerDisplay.textContent = fmtDur(Math.max(0, remain));
  timerDisplay.classList.toggle('low', remain > 0 && remain <= 30);
  // 用总时长做进度条，锁屏时也能看出还剩多少
  const pct = timerTotal > 0 ? Math.round((1 - remain / timerTotal) * 100) : 0;
  $('timerLabel').textContent = timerTotal > 0 ? fmtDur(timerTotal) + ' · ' + pct + '%' : '';
  // 浏览器标签页也显示剩余时间
  if (running) document.title = fmtDur(remain) + ' · 夜の小箱';
  else document.title = '夜の小箱 · Local Kōbō';
}

function stopTimer(toStart){
  clearInterval(timerId); timerId = null; running = false;
  timerToggle.textContent = toStart ? '开始' : '继续';
}

function setDuration(sec){
  clearInterval(timerId); timerId = null; running = false;
  timerToggle.textContent = '开始';
  timerTotal = sec;
  remain = sec;
  renderTimer();
}

document.querySelectorAll('[data-min]').forEach(b => {
  b.addEventListener('click', () => {
    setDuration(parseInt(b.dataset.min, 10) * 60);
    $('timerMsg').textContent = '';
  });
});

document.querySelectorAll('[data-set]').forEach(b => {
  b.addEventListener('click', () => {
    const sec = parseInt(b.dataset.set, 10);
    $('tHour').value = Math.floor(sec / 3600);
    $('tMin').value  = Math.floor(sec % 3600 / 60);
    $('tSec').value  = sec % 60;
    $('timerMsg').textContent = '';
  });
});

/* --- 自定义时长 --- */
$('timerCustomToggle').addEventListener('click', () => {
  const box = $('timerCustomBox');
  const open = box.style.display === 'none';
  box.style.display = open ? '' : 'none';
  if (open){
    // 打开时用当前剩余时间回填，方便微调
    const base = remain > 0 ? remain : 25 * 60;
    $('tHour').value = Math.floor(base / 3600);
    $('tMin').value  = Math.floor(base % 3600 / 60);
    $('tSec').value  = base % 60;
  }
});

// 返回 { sec, warn }；warn 非空表示用户填了超出范围的值，已按上限处理
function readCustomDuration(){
  const parse = (id) => {
    const n = parseInt($(id).value, 10);
    return Number.isFinite(n) ? n : 0;
  };
  const raw = [parse('tHour'), parse('tMin'), parse('tSec')];
  const h = Math.min(23, Math.max(0, raw[0]));
  const m = Math.min(59, Math.max(0, raw[1]));
  const sec = Math.min(59, Math.max(0, raw[2]));
  // 把修正后的值写回输入框，避免显示 99 却按 23 计算
  $('tHour').value = h; $('tMin').value = m; $('tSec').value = sec;
  const warn = (raw[0] !== h || raw[1] !== m || raw[2] !== sec)
    ? '填的值超出范围，已按上限处理（时 0–23，分/秒 0–59）。' : '';
  return { sec: h * 3600 + m * 60 + sec, warn };
}

$('timerApply').addEventListener('click', () => {
  const { sec, warn } = readCustomDuration();
  const msg = $('timerMsg');
  if (sec <= 0){ msg.innerHTML = '<span class="err">时长要大于 0。</span>'; return; }
  setDuration(sec);
  msg.innerHTML = '<span class="ok">✓ 已设为 ' + fmtDur(sec) + '</span>'
    + (warn ? '<br><span class="hint">' + warn + '</span>' : '');
});

/* --- 自定义常用时长（存本地） --- */
function loadPresets(){
  const p = LS.get(TIMER_PRESET_KEY, []);
  return Array.isArray(p) ? p.filter(s => Number.isFinite(s) && s > 0) : [];
}

function renderPresets(){
  const row = $('timerPresetRow');
  const list = loadPresets();
  // 只显示用户自己存的，和上面固定按钮区分开
  row.innerHTML = list.map((sec, i) =>
    '<button data-preset-idx="' + i + '" style="padding:5px 9px;font-size:11px">'
    + fmtDur(sec) + '</button>').join('') +
    (list.length ? '<button data-preset-del="1" style="padding:5px 9px;font-size:11px;opacity:.6">×</button>' : '');
  document.querySelectorAll('[data-preset-idx]').forEach(b => {
    b.addEventListener('click', () => setDuration(list[parseInt(b.dataset.presetIdx, 10)]));
  });
  const del = row.querySelector('[data-preset-del]');
  if (del) del.addEventListener('click', () => {
    if (!confirm('清空所有自定义时长？')) return;
    LS.set(TIMER_PRESET_KEY, []);
    renderPresets();
  });
}

$('timerSavePreset').addEventListener('click', () => {
  const { sec, warn } = readCustomDuration();
  const msg = $('timerMsg');
  if (sec <= 0){ msg.innerHTML = '<span class="err">时长要大于 0。</span>'; return; }
  const list = loadPresets();
  if (list.includes(sec)){ msg.innerHTML = '<span class="hint">这个时长已经存过了。</span>'; return; }
  list.push(sec);
  list.sort((a, b) => a - b);
  LS.set(TIMER_PRESET_KEY, list.slice(0, 8));
  renderPresets();
  msg.innerHTML = '<span class="ok">✓ 已存为常用：' + fmtDur(sec) + '</span>'
    + (warn ? '<br><span class="hint">' + warn + '</span>' : '');
});

function chime(){
  try{
    const ctx = ensureAudio();
    const t = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t + i * 0.22);
      o.connect(g).connect(ctx.destination);
      g.gain.exponentialRampToValueAtTime(0.16, t + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 1.1);
      o.start(t + i * 0.22); o.stop(t + i * 0.22 + 1.2);
    });
  }catch(e){}
}

function finishTimer(){
  clearInterval(timerId); timerId = null; running = false;
  timerToggle.textContent = '开始';
  remain = 0;
  renderTimer();
  chime();
  // 装成应用 / 后台运行时也尽量提醒一下
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted'){
    try{ new Notification('时间到了', { body: '夜の小箱 · 倒计时结束', silent: true }); }catch(e){}
  }
  if (navigator.vibrate) try{ navigator.vibrate([120, 80, 120]); }catch(e){}
}

function tickTimer(){
  // 用结束时间戳计算，切后台 / 锁屏回来也不会走慢
  const leftMs = timerEnd - Date.now();
  // 向上取整：还剩 0.4 秒时显示 1，真正到点才归零
  remain = Math.max(0, Math.ceil(leftMs / 1000));
  if (leftMs <= 0){ finishTimer(); return; }
  renderTimer();
}

timerToggle.addEventListener('click', () => {
  if (remain <= 0) return;
  running = !running;
  if (running){
    // 请求通知权限（用户点开始说明确实要提醒），拒绝了也不影响计时
    if ('Notification' in window && Notification.permission === 'default'){
      Notification.requestPermission().catch(() => {});
    }
    timerToggle.textContent = '暂停';
    timerEnd = Date.now() + remain * 1000;
    clearInterval(timerId);
    timerId = setInterval(tickTimer, 250);
  } else {
    // 暂停：按毫秒精确记住剩余时间，继续时不丢不多
    const leftMs = Math.max(0, timerEnd - Date.now());
    stopTimer(false);
    remain = Math.ceil(leftMs / 1000);
    renderTimer();
  }
});

// 从后台切回来立刻校正一次，不等下一个 tick
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && running) tickTimer();
});

$('timerReset').addEventListener('click', () => {
  clearInterval(timerId); timerId = null; running = false; remain = 0; timerTotal = 0;
  timerToggle.textContent = '开始';
  $('timerMsg').textContent = '';
  renderTimer();
});

renderPresets();
renderTimer();

/* ============================================================
   4. 笔记
   ============================================================ */
const NOTE_KEY = 'night-box-notes-v1';
const notesEl = $('notes');

function loadNotes(){ return LS.get(NOTE_KEY, []); }
function saveNotes(arr){ return LS.set(NOTE_KEY, arr); }

function fmtTs(ts){
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderNotes(){
  const arr = loadNotes();
  if (!arr.length){
    notesEl.innerHTML = '<div class="hint">还什么都没写。</div>';
    return;
  }
  notesEl.innerHTML = arr.map((n, i) => `
    <div class="note">
      <span class="t">${fmtTs(n.ts)}</span>${esc(n.text)}
      <div class="acts">
        <button data-ask="${i}">问模型</button>
        <button data-del="${i}">删</button>
      </div>
    </div>`).join('');

  notesEl.querySelectorAll('[data-ask]').forEach(b => {
    b.addEventListener('click', () => {
      const n = loadNotes()[+b.dataset.ask];
      if (!n) return;
      if (!engine && !apiReady){
        addMsg('sys', '模型还没连接 —— 点右上角胶囊去配置一个。');
        openSheet('modelSheet');
        return;
      }
      convo.push({
        role: 'user',
        content: `我写下了这么一段，你读一下，不用点评，顺着往下说或问一句就行：\n\n"${n.text}"`,
        images: [],
      });
      renderConvo();
      runGenerate();
    });
  });

  notesEl.querySelectorAll('[data-del]').forEach(b => {
    b.addEventListener('click', () => {
      const arr = loadNotes();
      arr.splice(+b.dataset.del, 1);
      saveNotes(arr);
      renderNotes();
    });
  });
}

$('noteSave').addEventListener('click', () => {
  const text = $('noteInput').value.trim();
  if (!text) return;
  const arr = loadNotes();
  arr.unshift({ ts: Date.now(), text });
  if (saveNotes(arr)){
    $('noteInput').value = '';
    $('noteHint').textContent = '已存 ' + arr.length + ' 条';
    renderNotes();
  } else {
    $('noteHint').textContent = '存不进去（浏览器禁止本地存储）';
  }
});
renderNotes();

/* ============================================================
   5. 抽屉控制
   ============================================================ */
function openSheet(id){ $(id).classList.add('show'); }
function closeSheet(id){ $(id).classList.remove('show'); }

document.querySelectorAll('[data-close]').forEach(b => {
  b.addEventListener('click', () => closeSheet(b.dataset.close));
});
document.querySelectorAll('.overlay').forEach(ov => {
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.classList.remove('show'); });
});
$('openModel').addEventListener('click', () => openSheet('modelSheet'));
$('openPrompt').addEventListener('click', () => openSheet('promptSheet'));
$('modelPill').addEventListener('click', () => openSheet('modelSheet'));

/* ============================================================
   6. 提示词
   ============================================================ */
const PRESETS = {
  default: {
    label: '默认陪伴',
    text: `你现在是一个安静、有点温度的对话对象。
说话自然，不要用列表和标题，不要"首先/其次/总之"这种结构。
不要刻意讨好，也不要说教。对方说什么就接什么，可以短。
遇到情绪不好的人，先陪着，不要急着给建议。`,
  },
  terse: {
    label: '简洁回答',
    text: `只回答被问到的内容。能一句话说清就一句话。
不要开场白，不要总结，不要客套。不知道就说不知道。`,
  },
  trans: {
    label: '翻译/润色',
    text: `你是一个翻译和润色助手。
把用户给的内容在日文和中文之间转换，保持语气和细微差别。
只输出结果，不要解释。如果原文有歧义，先给出最自然的一版。`,
  },
  note: {
    label: '陪着写笔记',
    text: `你在陪一个人整理深夜写下的零碎句子。
他写的东西通常不完整、没头没尾。你不要总结、不要列点、不要给建议。
读出那句话里没说出口的部分，然后只问一句，把话往下引。
最多三句。`,
  },
};

const sysEl = $('sysPrompt');
let currentPreset = LS.get('lk-preset', 'default');

/* 提示词面板：预设按钮只切换内容，不展示文本；
   只有点「自定义」才展开输入框。 */
function showCustomBox(show){
  $('customPromptBox').style.display = show ? '' : 'none';
  if (show) setTimeout(() => sysEl.focus(), 60);
}

function syncPresetUI(){
  document.querySelectorAll('[data-preset]').forEach(b => {
    b.classList.toggle('active', b.dataset.preset === currentPreset);
  });
  const p = PRESETS[currentPreset];
  $('presetNow').textContent = p
    ? '当前：' + p.label
    : (sysEl.value.trim() ? '当前：自定义内容' : '当前：没有提示词');
  // 自定义模式下给个提示：清空就是没有提示词
  if (currentPreset === 'custom'){
    $('sysSaved').textContent = sysEl.value.trim() ? '' : '留空 = 不使用提示词';
  }
}

function applyPreset(key){
  if (key === 'custom'){
    // 从预设切到自定义：给一个空白编辑区，
    // 不把预设正文倒进输入框，避免内容被直接展示出来
    if (currentPreset !== 'custom'){
      sysEl.value = '';
    }
    currentPreset = 'custom';
    persistPrompt();
    showCustomBox(true);
    syncPresetUI();
    return;
  }
  showCustomBox(false);
  sysEl.value = PRESETS[key].text;
  currentPreset = key;
  persistPrompt();
  syncPresetUI();
}

function persistPrompt(){
  LS.set('lk-sys', sysEl.value);
  LS.set('lk-preset', currentPreset);
}

// 「提示词：默认陪伴」这行文字已按需求移除，只更新按钮高亮
function syncSysShort(){
  syncPresetUI();
}

// 初始化
const savedSys = LS.get('lk-sys', null);
sysEl.value = savedSys === null ? PRESETS.default.text : savedSys;
// 存过自定义内容就默认展开输入框
if (currentPreset === 'custom') showCustomBox(true);

sysEl.addEventListener('input', () => {
  currentPreset = 'custom';
  persistPrompt();
  syncPresetUI();
  $('sysSaved').textContent = '已保存';
  clearTimeout(sysEl._t);
  sysEl._t = setTimeout(() => $('sysSaved').textContent = '', 1200);
});
document.querySelectorAll('[data-preset]').forEach(b => {
  b.addEventListener('click', () => applyPreset(b.dataset.preset));
});
syncPresetUI();

syncSysShort();

/* ============================================================
   7. 模型
   ============================================================ */
/* ------------------------------------------------------------
   1) API 模式（默认）—— 用用户自己的 key，直连服务商
   2) 本地模型模式 —— WebLLM + WebGPU，需要设备支持
   ------------------------------------------------------------ */

const PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    base: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    note: '国内可直连，不用翻墙。约 1 元 / 百万 token。',
  },
  openai: {
    label: 'OpenAI',
    base: 'https://api.openai.com',
    model: 'gpt-4o-mini',
    keyUrl: 'https://platform.openai.com/api-keys',
    note: '需要能访问 openai.com。',
  },
  gemini: {
    label: 'Gemini',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.0-flash',
    keyUrl: 'https://aistudio.google.com/apikey',
    note: '有免费额度。地址是 OpenAI 兼容层。',
    // OpenAI 兼容层没有 /models，改用原生接口并走 ?key=
    modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
    modelsAuth: 'query',
  },
  moonshot: {
    label: 'Moonshot / Kimi',
    base: 'https://api.moonshot.cn',
    model: 'moonshot-v1-8k',
    keyUrl: 'https://platform.moonshot.cn/console/api-keys',
    note: '国内可直连。',
  },
  custom: {
    label: '自定义（OpenAI 兼容）',
    base: '',
    model: '',
    keyUrl: '',
    note: '填入任何兼容 /chat/completions 的地址。',
  },
};

/* ------------------------------------------------------------
   本地模型：只支持「离线导入」，不提供任何在线下载
   用户用手选文件夹的方式把 MLC 模型文件（含 .wasm 推理库）
   导入本机 IndexedDB，推理时直接从 IndexedDB 读 Blob。
   ------------------------------------------------------------ */
const LOCAL_DB = 'yoru-local-models';
const LOCAL_DB_VER = 1;
const LOCAL_MODEL_ORIGIN = 'https://local-model.invalid/';
/* WebLLM 内部用这三个 Cache Storage 作用域取文件；
   我们在导入时就把文件写进去，运行时直接命中缓存 —— 一个请求都不发。 */
const CACHE_SCOPE = {
  model:  'webllm/model',
  config: 'webllm/config',
  wasm:   'webllm/wasm',
};

let localModels = [];   // [{ id, name, totalSize, fileCount, hasLib, libName, addedAt, paths }]
/* 本次会话导入的文件引用（只是引用，不复制内容）。
   拦截发往虚拟域名的请求：缓存没命中时用它兜底，保证一个请求都不出网。 */
let localBlobs = new Map();

function modelBaseUrl(id){
  // WebLLM 会把 model 规范化成 <url>/resolve/main/，这里保持一致
  return LOCAL_MODEL_ORIGIN + encodeURIComponent(id) + '/resolve/main/';
}

const rawFetch = window.fetch.bind(window);
window.fetch = function(input, init){
  const url = typeof input === 'string' ? input : (input && input.url) || '';
  if (url.startsWith(LOCAL_MODEL_ORIGIN)){
    const blob = localBlobs.get(url);
    if (blob){
      return Promise.resolve(new Response(blob, {
        status: 200,
        headers: { 'Content-Type': mediaType(url), 'Content-Length': String(blob.size) },
      }));
    }
  }
  return rawFetch(input, init);
};

function cacheScopeOf(path){
  const name = path.split('/').pop().toLowerCase();
  if (name === 'mlc-chat-config.json' || /\.weights\.manifest$/.test(name)) return CACHE_SCOPE.config;
  if (/\.wasm$/.test(name)) return CACHE_SCOPE.wasm;
  return CACHE_SCOPE.model;
}

let localDbPromise = null;
function openLocalDB(){
  if (localDbPromise) return localDbPromise;
  localDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(LOCAL_DB, LOCAL_DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('models')) db.createObjectStore('models', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return localDbPromise;
}

function idbOp(store, mode, fn){
  return openLocalDB().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    let out;
    try{ out = fn(tx.objectStore(store)); }catch(e){ reject(e); return; }
    tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('写入被中止'));
  }));
}

async function loadLocalModels(){
  const all = await idbOp('models', 'readonly', s => s.getAll());
  localModels = (Array.isArray(all) ? all : []).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  return localModels;
}

async function deleteLocalModel(id){
  const meta = localModels.find(m => m.id === id);
  const paths = (meta && meta.paths) || [];
  const opened = {};
  for (const p of paths){
    const scope = cacheScopeOf(p);
    opened[scope] = opened[scope] || await caches.open(scope);
    await opened[scope].delete(modelBaseUrl(id) + p);
  }
  await idbOp('models', 'readwrite', s => s.delete(id));
  await loadLocalModels();
}

/* 把用户选中的文件写进 Cache Storage（离线可用，不联网、不重复占空间） */
async function importLocalModel(fileList, onProgress){
  const list = Array.from(fileList || []);
  if (!list.length) throw new Error('没有选中任何文件');

  const withRel = list.filter(f => f.webkitRelativePath);
  const base = withRel.length ? withRel[0].webkitRelativePath.split('/')[0] : '';
  const entries = list.map(f => {
    let p = f.webkitRelativePath || f.name;
    if (base && p.startsWith(base + '/')) p = p.slice(base.length + 1);
    return { path: p.replace(/^\/+/, ''), blob: f, name: f.name };
  });

  if (!entries.some(e => e.path === 'mlc-chat-config.json')){
    throw new Error('文件夹里找不到 mlc-chat-config.json，不像 MLC 模型目录');
  }

  const libEntry = entries.find(e => /\.wasm$/i.test(e.path));
  // 有目录名就用目录名；直接多选文件时给个可读的名字
  const rawName = base || ('本地模型-' + new Date().toISOString().slice(5, 16).replace(/[T:]/g, ''));
  const id = (rawName.replace(/[^\w.\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)) || 'local-model';
  const name = rawName;

  if (localModels.some(m => m.id === id)) await deleteLocalModel(id);

  const opened = {};
  const paths = [];
  let total = 0;
  for (let i = 0; i < entries.length; i++){
    const e = entries[i];
    const scope = cacheScopeOf(e.path);
    opened[scope] = opened[scope] || await caches.open(scope);
    const url = modelBaseUrl(id) + e.path;
    localBlobs.set(url, e.blob);
    try{
      await opened[scope].put(new Request(url), new Response(e.blob, {
        status: 200,
        headers: { 'Content-Type': mediaType(e.path), 'Content-Length': String(e.blob.size) },
      }));
    }catch(err){
      if (/quota|quotaexceeded/i.test(String(err && err.name) + String(err && err.message))){
        throw new Error('本机存储空间不够了（已写入 ' + fmtSize(total) + '）。先删掉别的模型再试。');
      }
      throw err;
    }
    paths.push(e.path);
    total += e.blob.size;
    if (onProgress) onProgress(i + 1, entries.length, e.name);
  }

  const meta = {
    id,
    name,
    totalSize: total,
    fileCount: paths.length,
    hasLib: !!libEntry,
    libName: libEntry ? libEntry.path.split('/').pop() : '',
    addedAt: Date.now(),
    paths,
  };
  await idbOp('models', 'readwrite', s => { s.put(meta); return null; });
  await loadLocalModels();
  return meta;
}

/* 确认模型文件真的在缓存里，缺什么直接说清楚 */
async function verifyLocalModel(id){
  const meta = localModels.find(m => m.id === id);
  if (!meta) throw new Error('还没导入这个模型');
  if (!meta.hasLib) throw new Error('缺少 .wasm 推理库');
  const missing = [];
  for (const p of (meta.paths || [])){
    const scope = cacheScopeOf(p);
    const c = await caches.open(scope);
    const hit = await c.match(new Request(modelBaseUrl(id) + p));
    if (!hit) missing.push(p);
  }
  if (missing.length) throw new Error('本地缓存里缺文件：' + missing.slice(0, 3).join('、') + '（重新导入一次）');
  return meta;
}

let selectedModel = LS.get('lk-model', 'api');
let gpuLimits = null;

/* --- API 配置（只存在本机 localStorage） --- */
let apiCfg = LS.get('lk-api', {
  provider: 'deepseek',
  base: PROVIDERS.deepseek.base,
  model: PROVIDERS.deepseek.model,
  key: '',
});

/* --- 环境探测 --- */
async function probeEnv(){
  const box = $('envBox');
  if (!navigator.gpu){
    box.innerHTML = '<span class="err">✗ 这个浏览器没有 WebGPU，本地模型跑不了。</span><br>'
      + '<span class="hint">呼吸、白噪音、倒计时、笔记仍然全部可用。</span>';
    return false;
  }
  let ad;
  try{ ad = await navigator.gpu.requestAdapter(); }catch(e){ ad = null; }
  if (!ad){
    box.innerHTML = '<span class="err">✗ 拿不到 GPU 适配器。</span>';
    return false;
  }
  const info = ad.info || {};
  gpuLimits = {
    buf: ad.limits.maxStorageBufferBindingSize,
    maxBuf: ad.limits.maxBufferSize,
    f16: ad.features.has('shader-f16'),
    vendor: (info.vendor || '?') + ' / ' + (info.architecture || info.description || '?'),
  };
  box.innerHTML = [
    '<span class="ok">✓ WebGPU 可用</span>',
    '适配器 <code>' + esc(gpuLimits.vendor) + '</code> · shader-f16 <code>' + (gpuLimits.f16 ? '支持' : '不支持') + '</code>',
    'storage buffer 上限 <code>' + (gpuLimits.buf / 1048576).toFixed(0) + ' MB</code>',
  ].join('<br>');
  return true;
}

/* --- 渲染模型列表 --- */
function fmtSize(bytes){
  if (!bytes) return '0 MB';
  if (bytes < 1048576) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / 1048576).toFixed(bytes > 104857600 ? 0 : 1) + ' MB';
}

function renderModelList(){
  const list = $('modelList');
  const apiRow = (() => {
    const sel = selectedModel === 'api';
    const flag = apiCfg.key
      ? '<span class="flag ok">✓ 已配置 · ' + esc(PROVIDERS[apiCfg.provider]?.label || apiCfg.provider) + ' / ' + esc(apiCfg.model) + '</span>'
      : '<span class="flag warn">⚠ 还没填 key —— 点下面「配置 API」</span>';
    return `
      <div class="model-row ${sel ? 'sel' : ''}" data-model="api">
        <div class="name">API 连接（推荐）</div>
        <div class="desc">用你自己的 key 直连服务商 · 不占流量</div>
        ${flag}
      </div>`;
  })();

  const rows = localModels.map(m => {
    const sel = m.id === selectedModel;
    const flag = m.hasLib
      ? '<span class="flag ok">✓ 已导入 · ' + fmtSize(m.totalSize) + ' · ' + m.fileCount + ' 个文件</span>'
      : '<span class="flag warn">⚠ 缺 .wasm 推理库，加载不了</span>';
    return `
      <div class="model-row ${sel ? 'sel' : ''}" data-model="${esc(m.id)}">
        <div class="name">${esc(m.name)}<button class="del-model" data-del="${esc(m.id)}" title="移除">×</button></div>
        <div class="desc">本地导入 · 不进网络</div>
        ${flag}
      </div>`;
  }).join('');

  // 本地模型入口：永远存在，点它就把下面的区域换成「导入 / 管理」
  const localEntry = (() => {
    const sel = selectedModel === 'local' || (selectedModel !== 'api' && !localModels.some(m => m.id === selectedModel));
    const flag = localModels.length
      ? '<span class="flag ok">✓ 已导入 ' + localModels.length + ' 个</span>'
      : '<span class="flag warn">⚠ 还没有导入任何模型</span>';
    return `
      <div class="model-row ${sel ? 'sel' : ''}" data-model="local">
        <div class="name">离线模型（本地导入）</div>
        <div class="desc">自己准备 MLC 模型文件，导入后完全离线运行</div>
        ${flag}
      </div>`;
  })();

  list.innerHTML = apiRow + localEntry + rows;

  list.querySelectorAll('[data-model]').forEach(el => {
    el.addEventListener('click', () => {
      selectedModel = el.dataset.model;
      LS.set('lk-model', selectedModel);
      renderModelList();
      syncSheetForMode();
      if (selectedModel !== 'api') probeEnv();
    });
  });

  list.querySelectorAll('[data-del]').forEach(el => {
    el.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const id = el.dataset.del;
      const meta = localModels.find(m => m.id === id);
      if (!meta) return;
      if (!confirm('移除「' + meta.name + '」？文件会从本机存储删掉。')) return;
      if (selectedModel === id){
        engine = null;
        setReady(false);
        setPill(null, '未连接');
      }
      await deleteLocalModel(id);
      if (!localModels.some(m => m.id === selectedModel)){
        selectedModel = 'local';
        LS.set('lk-model', 'local');
      }
      renderModelList();
      syncSheetForMode();
    });
  });
}

/* --- 导入：选文件夹 / 补 .wasm --- */
async function doImport(fileList, input){
  const msg = $('importMsg');
  try{
    msg.innerHTML = '<span class="hint">正在导入…</span>';
    const meta = await importLocalModel(fileList, (i, n, name) => {
      msg.innerHTML = '<span class="hint">' + i + ' / ' + n + ' · ' + esc(name) + '</span>';
    });
    selectedModel = meta.id;
    LS.set('lk-model', meta.id);
    $('cacheMsg').textContent = '';
    renderModelList();
    syncSheetForMode();
    msg.innerHTML = '<span class="ok">✓ 已导入「' + esc(meta.name) + '」</span>'
      + (meta.hasLib ? '' : '<br><span class="err">还没带 .wasm 推理库</span><span class="hint"> —— 用下面那个按钮补上</span>');
    probeEnv();
  }catch(e){
    msg.innerHTML = '<span class="err">导入失败：' + esc(String(e?.message || e)) + '</span>';
  }finally{
    if (input) input.value = '';
  }
}

$('importFolderBtn').addEventListener('click', () => $('importFolder').click());
$('importFolder').addEventListener('change', (e) => doImport(e.target.files, e.target));

$('importLibBtn').addEventListener('click', () => $('importLib').click());
$('importLib').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  const msg = $('importMsg');
  try{
    if (!f) return;
    if (!/\.wasm$/i.test(f.name)) throw new Error('请选 .wasm 文件');
    const target = localModels.find(m => m.id === selectedModel) || localModels[0];
    if (!target) throw new Error('先导入模型文件夹，再补 .wasm');
    const scope = await caches.open(CACHE_SCOPE.wasm);
    const libUrl = modelBaseUrl(target.id) + f.name;
    localBlobs.set(libUrl, f);
    await scope.put(new Request(libUrl), new Response(f, {
      status: 200,
      headers: { 'Content-Type': 'application/wasm', 'Content-Length': String(f.size) },
    }));
    target.hasLib = true;
    target.libName = f.name;
    if (!(target.paths || []).includes(f.name)) target.paths = (target.paths || []).concat(f.name);
    target.totalSize = (target.totalSize || 0) + f.size;
    target.fileCount = (target.fileCount || 0) + 1;
    await idbOp('models', 'readwrite', s => { s.put(target); return null; });
    await loadLocalModels();
    renderModelList();
    msg.innerHTML = '<span class="ok">✓ 推理库已补上 · ' + esc(f.name) + '</span>';
  }catch(err){
    msg.innerHTML = '<span class="err">失败：' + esc(String(err?.message || err)) + '</span>';
  }finally{
    e.target.value = '';
  }
});

/* --- 根据当前模式切换抽屉里的控件 --- */
function syncSheetForMode(){
  const isApi = selectedModel === 'api';
  const picked = localModels.find(m => m.id === selectedModel) || null;

  // 选「API 连接」只显示 API 表单；选本地（入口或某个模型）只显示导入/管理
  $('apiBox').style.display     = isApi ? '' : 'none';
  $('localBox').style.display   = isApi ? 'none' : '';
  $('envBox').style.display     = isApi ? 'none' : '';
  $('connectBtn').style.display = isApi ? '' : 'none';
  $('loadBtn').style.display    = (!isApi && picked) ? '' : 'none';
  $('ejectBtn').style.display   =
    (!isApi && engine && picked) ? '' : (isApi && apiReady) ? '' : 'none';

  // 选中某个已导入的模型时，展示它的信息与编辑按钮
  const info = $('localInfo');
  if (info){
    if (picked){
      info.style.display = '';
      info.innerHTML = [
        '<div style="font-weight:500;margin-bottom:4px">' + esc(picked.name) + '</div>',
        '<div class="hint">' + fmtSize(picked.totalSize) + ' · ' + picked.fileCount + ' 个文件 · '
          + (picked.hasLib ? '推理库 ' + esc(picked.libName) : '<span class="err">缺少 .wasm 推理库</span>') + '</div>',
      ].join('');
      $('renameModelBtn').style.display = '';
      $('removeModelBtn').style.display = '';
    } else {
      info.style.display = localModels.length ? 'none' : '';
      info.innerHTML = '<div class="hint">还没有导入任何模型。点下面的「导入模型文件夹」开始。</div>';
      $('renameModelBtn').style.display = 'none';
      $('removeModelBtn').style.display = 'none';
    }
  }
}

/* --- API 表单 --- */
let apiReady = false;

// 填充服务商下拉
$('provSel').innerHTML = Object.entries(PROVIDERS)
  .map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('');

/* --- 自定义端点：自动列出 /models 里能调用的模型 --- */
const listState = { base: '', sig: '', models: [], loading: false };

// 端点规范化：末尾去斜杠；用户若已写到 /v1 或 /chat/completions 也都能接
function normBase(raw){
  let b = (raw || '').trim().replace(/\/+$/, '');
  b = b.replace(/\/chat\/completions$/i, '').replace(/\/completions$/i, '');
  return b;
}

function modelListUrl(base){
  return /\/v\d+[a-z]*$/i.test(base) ? base + '/models' : base + '/v1/models';
}

function errText(e){
  const raw = String(e?.message || e);
  if (raw === 'TIMEOUT') return '等太久了（15 秒）：这个地址连不通，检查网址或网络。';
  // 明确区分「被浏览器拦住」与「服务端拒绝」，避免用户误以为 key 错了
  if (e?.name === 'TypeError' || /Failed to fetch|NetworkError|Load failed/i.test(raw)){
    return '连不上这个地址：可能是网址写错、服务商不允许浏览器直接访问（CORS），或需要代理。';
  }
  if (/HTTP 401/.test(raw)) return '认证失败（401）：key 不对或已失效。';
  if (/HTTP 403/.test(raw)) return '无权限（403）：这个 key 可能没有列出模型的权限。';
  if (/HTTP 404/.test(raw)) return '找不到模型列表接口（404）：这个服务可能不支持 /models，请手填模型名。';
  return raw;
}

function pickModelNames(json){
  const arr = Array.isArray(json?.data) ? json.data
            : Array.isArray(json?.models) ? json.models
            : Array.isArray(json) ? json : [];
  const out = [];
  for (const it of arr){
    let id = typeof it === 'string' ? it : (it?.id || it?.name || it?.model);
    if (!id) continue;
    id = String(id);
    // Gemini 原生接口返回 "models/gemini-2.0-flash"，OpenAI 兼容层要短名
    if (id.startsWith('models/')) id = id.slice(7);
    // 部分服务商会返回带 "tunedModels/" 之类的路径前缀
    if (id.includes('/') && /^[a-z]+Models\//i.test(id)) id = id.split('/').slice(1).join('/');
    if (!out.includes(id)) out.push(id);
  }
  // 聊天场景优先把 embedding / 语音 / 图像类模型排到后面
  const rank = (id) => /embed|rerank|whisper|tts|audio|dall|image|moderation|vision-only/i.test(id) ? 1 : 0;
  return out.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

// 当前服务商配置里若指定了 modelsUrl 就用它（如 Gemini 的 OpenAI 兼容层无 /models）
function currentProviderDef(){
  return PROVIDERS[$('provSel').value] || PROVIDERS.custom;
}

async function fetchModels(force){
  const base = normBase($('apiBase').value);
  const key = $('apiKey').value.trim();
  const msg = $('fetchModelsMsg');
  const sel = $('apiModelSel');

  if (!base){ msg.innerHTML = '<span class="err">先填 Base URL。</span>'; return; }
  if (!key){ msg.innerHTML = '<span class="err">先填 API Key。</span>'; return; }

  const sig = base + '|' + key;
  if (!force && listState.sig === sig && listState.models.length){
    renderModelOptions();
    if (listState.models.includes(apiCfg.model)){
      sel.value = apiCfg.model;
      $('apiModel').value = apiCfg.model;
    }
    msg.innerHTML = '<span class="ok">✓ 已载入 ' + listState.models.length + ' 个模型</span>';
    return;
  }

  listState.loading = true;
  $('fetchModelsBtn').disabled = true;
  msg.innerHTML = '<span class="hint">正在读取模型列表…</span>';

  const def = currentProviderDef();
  const url = def.modelsUrl || modelListUrl(base);
  const useQueryAuth = def.modelsAuth === 'query';
  // 自定义端点额外探测「地址已含 /v1」的情况，避免多看一个 404
  const urls = useQueryAuth ? [url] : [url];
  if (!def.modelsUrl && !/\/v\d+[a-z]*$/i.test(base) && /custom/.test($('provSel').value)){
    urls.push(base + '/models');
  }

  try{
    let res = null, lastErr = null;
    for (const u of urls){
      const sep = u.includes('?') ? '&' : '?';
      const full = useQueryAuth ? u + sep + 'key=' + encodeURIComponent(key) : u;
      // 加超时，避免网络不通时一直转圈
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try{
        const r = await fetch(full, {
          signal: ctrl.signal,
          headers: useQueryAuth
            ? { 'Accept': 'application/json' }
            : { 'Authorization': 'Bearer ' + key, 'Accept': 'application/json' },
        });
        if (r.status === 404 && urls.length > 1){ lastErr = r; continue; }
        res = r; break;
      }catch(err){
        if (err?.name === 'AbortError') throw new Error('TIMEOUT');
        throw err;
      }finally{ clearTimeout(timer); }
    }
    if (!res) res = lastErr;
    if (!res.ok){
      let detail = '';
      try{ detail = (await res.text()).slice(0, 160); }catch(e){}
      throw new Error('HTTP ' + res.status + (detail ? ' · ' + detail : ''));
    }
    const names = pickModelNames(await res.json());
    if (!names.length) throw new Error('接口返回了空列表，可能没有可用模型。');

    listState.base = base;
    listState.sig = sig;
    listState.models = names;
    renderModelOptions();

    // 已有选中的模型还在列表里就保持，否则默认选第一个
    const keep = names.includes(apiCfg.model) ? apiCfg.model : names[0];
    sel.value = keep;
    $('apiModel').value = keep;
    // 列表到手后统一用下拉选择，收起手填框（自定义端点本来就隐藏）
    syncProviderFields($('provSel').value === 'custom');
    msg.innerHTML = '<span class="ok">✓ 找到 ' + names.length + ' 个模型，选一个就行</span>' + (force ? '' : '<br><span class="hint">已自动填入第一个，你可以改选。</span>');
  }catch(e){
    msg.innerHTML = '<span class="err">✗ ' + esc(errText(e)) + '</span><br><span class="hint">也可以直接手填模型名。</span>';
  }finally{
    listState.loading = false;
    $('fetchModelsBtn').disabled = false;
  }
}

function renderModelOptions(){
  const sel = $('apiModelSel');
  sel.innerHTML = listState.models
    .map(m => '<option value="' + esc(m) + '">' + esc(m) + '</option>').join('');
  sel.style.display = listState.models.length ? '' : 'none';
  $('modelCount').textContent = listState.models.length ? '· ' + listState.models.length + ' 个可选' : '';
}

$('apiModelSel').addEventListener('change', (e) => {
  $('apiModel').value = e.target.value;
});

// key 或端点改了，列表就作废，避免显示上一个端点的模型
['apiBase', 'apiKey'].forEach(id => $(id).addEventListener('input', () => {
  if (listState.sig && listState.sig !== normBase($('apiBase').value) + '|' + $('apiKey').value.trim()){
    listState.models = []; listState.sig = '';
    $('apiModelSel').style.display = 'none';
    $('apiModelSel').innerHTML = '';
    $('modelCount').textContent = '';
    $('fetchModelsMsg').textContent = '';
  }
}));

$('fetchModelsBtn').addEventListener('click', () => fetchModels(true));

/* --- 表单同步 --- */
function syncProviderFields(isCustom){
  $('apiModel').disabled = !isCustom;
  // 获取列表之后，模型统一由下拉框选择，手填框就收起来
  $('apiModel').style.display = (isCustom || listState.models.length) ? 'none' : '';
  $('customModelBox').style.display = '';
  $('apiBase').disabled = !isCustom;
}

function fillApiForm(){
  $('provSel').value = apiCfg.provider;
  $('apiBase').value = apiCfg.base;
  $('apiModel').value = apiCfg.model;
  $('apiKey').value = apiCfg.key;
  const p = PROVIDERS[apiCfg.provider] || PROVIDERS.custom;
  $('provNote').innerHTML = esc(p.note)
    + (p.keyUrl ? '<br>申请 key：<a href="' + p.keyUrl + '" target="_blank" rel="noopener" style="color:#7aa2f7">' + esc(p.keyUrl) + '</a>' : '');
  syncProviderFields(apiCfg.provider === 'custom');

  // 已存过 key：进抽屉就自动读一次模型列表，不用再点
  if (apiCfg.base && apiCfg.key){
    fetchModels(false);
  } else {
    $('fetchModelsMsg').textContent = '';
    $('modelCount').textContent = '';
  }
}

$('provSel').addEventListener('change', (e) => {
  const p = PROVIDERS[e.target.value];
  $('apiBase').value = p.base;
  $('apiModel').value = p.model;
  syncProviderFields(e.target.value === 'custom');
  listState.models = []; listState.sig = '';
  $('apiModelSel').style.display = 'none';
  $('apiModelSel').innerHTML = '';
  $('fetchModelsMsg').textContent = '';
  $('modelCount').textContent = '';
  $('provNote').innerHTML = esc(p.note)
    + (p.keyUrl ? '<br>申请 key：<a href="' + p.keyUrl + '" target="_blank" rel="noopener" style="color:#7aa2f7">' + esc(p.keyUrl) + '</a>' : '');
  // 切换服务商后，如果 key 已填就顺手拉一次该服务商的模型列表
  if ($('apiKey').value.trim()) fetchModels(false);
  else syncProviderFields(e.target.value === 'custom');
});

$('connectBtn').addEventListener('click', () => {
  apiCfg = {
    provider: $('provSel').value,
    base: normBase($('apiBase').value),
    model: $('apiModel').value.trim(),
    key: $('apiKey').value.trim(),
  };
  const showErr = (m) => { $('provNote').innerHTML += '<br><span class="err">' + m + '</span>'; };
  if (!apiCfg.key){ showErr('还没填 API key。'); return; }
  if (!apiCfg.base){ showErr('Base URL 要填。'); return; }
  if (!apiCfg.model){
    showErr(apiCfg.provider === 'custom'
      ? '还没选模型 —— 点「获取模型列表」选一个，或者手填模型名。'
      : '模型名为空。');
    return;
  }

  LS.set('lk-api', apiCfg);
  apiReady = true;
  setPill('on', 'API · ' + (PROVIDERS[apiCfg.provider]?.label || 'custom'));
  setReady(true);
  renderModelList();
  syncSheetForMode();
  addMsg('sys', '已连上 ' + apiCfg.model + '。');
  closeSheet('modelSheet');
});

/* --- WebLLM 运行时（只用站点自带的副本，不访问任何 CDN） --- */
async function importWebLLM(){
  const mod = await import(/* @vite-ignore */ './vendor/web-llm/index.js');
  if (!mod || !mod.CreateMLCEngine) throw new Error('自带的 WebLLM 运行时不可用（缺少 CreateMLCEngine）');
  return mod;
}

/* ------------------------------------------------------------
   WebLLM 取文件时会先查 Cache Storage，命中就不再发请求。
   导入时文件已经写进它用的那几个作用域，所以推理全程离线。
   ------------------------------------------------------------ */
function mediaType(path){
  if (/\.json$/i.test(path)) return 'application/json';
  if (/\.wasm$/i.test(path)) return 'application/wasm';
  if (/\.txt$/i.test(path)) return 'text/plain;charset=utf-8';
  return 'application/octet-stream';
}

/* --- 引擎状态 --- */
let engine = null;
let loading = false;
const pill = $('modelPill');
const pillText = $('pillText');
const loadBtn = $('loadBtn');
const barFill = $('barFill');
const loadMsg = $('loadMsg');
const chatInput = $('chatInput');
const sendBtn = $('sendBtn');
const chatEl = $('chat');

function setPill(state, text){
  pill.classList.remove('on', 'load');
  if (state) pill.classList.add(state);
  pillText.textContent = text;
}

function setReady(on){
  chatInput.disabled = !on;
  sendBtn.disabled = !on;
  const ib = $('imgBtn');
  if (ib) ib.disabled = !on;
  $('ejectBtn').style.display = on ? '' : 'none';
  loadBtn.disabled = on;
}

loadBtn.addEventListener('click', async () => {
  if (loading) return;
  const ok = await probeEnv();
  renderModelList();
  if (!ok){
    loadMsg.innerHTML = '<span class="err">环境不支持 WebGPU，无法加载本地模型。</span><br>'
      + '<span class="hint">改用上面那个「API 连接」就行。</span>';
    return;
  }

  const meta = localModels.find(m => m.id === selectedModel);
  if (!meta){
    loadMsg.innerHTML = '<span class="err">先导入一个本地模型：上面点「导入模型文件夹」。</span>';
    return;
  }
  if (!meta.hasLib){
    loadMsg.innerHTML = '<span class="err">这个模型缺少 .wasm 推理库。</span><br>'
      + '<span class="hint">导入时请把对应的 webgpu .wasm 一起放进文件夹，' 
      + '或者用下面的「补一个 .wasm 推理库」单独导入。</span>';
    return;
  }

  loading = true;
  loadBtn.disabled = true;
  setPill('load', '加载中…');
  barFill.style.width = '0%';

  try{
    loadMsg.innerHTML = '<span class="hint">检查本地文件 <b>' + esc(meta.name) + '</b>…</span>';
    await verifyLocalModel(meta.id);
    const webllm = await importWebLLM();

    const base = modelBaseUrl(meta.id);
    const appConfig = {
      model_list: [{
        model_id: meta.id,
        model: base,
        model_lib: base + meta.libName,
        vram_required_MB: meta.vramMB || 2048,
        low_resource_required: false,
        overrides: {},
      }],
    };

    loadMsg.innerHTML = '<span class="hint">本地文件就绪 · 来源 <code>本机存储</code>（不走网络）</span>';

    engine = await webllm.CreateMLCEngine(meta.id, {
      appConfig,
      initProgressCallback: (r) => {
        const pct = Math.round((r.progress || 0) * 100);
        barFill.style.width = Math.max(2, pct) + '%';
        loadMsg.innerHTML = '<span class="hint">' + esc(r.text || '加载中…') + '</span>';
      },
      logLevel: 'WARN',
    });

    barFill.style.width = '100%';
    setPill('on', meta.name);
    loadMsg.innerHTML = '<span class="ok">✓ 已加载</span> <span class="hint">完全离线，对话不出本机。</span>';
    setReady(true);
    addMsg('sys', '本地模型「' + meta.name + '」起来了。');
    closeSheet('modelSheet');
  }catch(e){
    console.error(e);
    setPill(null, '未加载');
    barFill.style.width = '0%';
    const msg = String(e?.message || e);
    let hint = '检查一下导入的文件夹是不是完整的 MLC 模型目录。';
    if (/buffer|StorageBuffer|binding size|limit/i.test(msg)){
      hint = '缓冲区上限不足。这台设备给不出来，换个更小的模型，或者直接用 API 连接。';
    } else if (/memory|OOM|alloc|out of/i.test(msg)){
      hint = '显存不够。';
    } else if (/缺少文件|Cannot fetch|not found|Failed to load/i.test(msg)){
      hint = '导入的文件不全，重新导入时请包含 mlc-chat-config.json、tokenizer、权重和 .wasm。';
    }
    loadMsg.innerHTML = '<span class="err">加载失败：' + esc(msg) + '</span><br><span class="hint">' + hint + '</span>';
  }finally{
    loading = false;
    loadBtn.disabled = false;
  }
});

$('ejectBtn').addEventListener('click', () => {
  engine = null;
  apiReady = false;
  setReady(false);
  setPill(null, '未连接');
  loadBtn.disabled = false;
  loadMsg.innerHTML = '<span class="hint">已断开。</span>';
  syncSheetForMode();
});

/* --- 移除 / 重命名已导入的模型 --- */
$('removeModelBtn').addEventListener('click', async () => {
  const msg = $('cacheMsg');
  const meta = localModels.find(m => m.id === selectedModel);
  try{
    if (!meta){ msg.textContent = '当前没选中已导入的模型'; return; }
    if (!confirm('确定移除「' + meta.name + '」？文件会从本机存储里删掉。')) return;
    engine = null;
    setReady(false);
    setPill(null, '未加载');
    await deleteLocalModel(meta.id);
    selectedModel = 'local';
    LS.set('lk-model', 'local');
    renderModelList();
    syncSheetForMode();
    msg.textContent = '已移除';
  }catch(e){ msg.textContent = '失败：' + e.message; }
});

$('renameModelBtn').addEventListener('click', async () => {
  const meta = localModels.find(m => m.id === selectedModel);
  if (!meta) return;
  const name = prompt('给这个模型起个名字', meta.name);
  if (name === null) return;
  const trimmed = name.trim();
  if (!trimmed) return;
  try{
    meta.name = trimmed;
    await idbOp('models', 'readwrite', s => { s.put(meta); return null; });
    await loadLocalModels();
    renderModelList();
    syncSheetForMode();
  }catch(e){ $('cacheMsg').textContent = '重命名失败：' + e.message; }
});

/* ============================================================
   8. 对话
   ============================================================ */
/* ------------------------------------------------------------
   多会话存储
   sessions = [{ id, title, updatedAt, convo:[...] }]
   每个会话独立保存，只存在本机 localStorage
   ------------------------------------------------------------ */
const SESS_KEY = 'lk-sessions-v2';
const CUR_KEY = 'lk-current-session';
const MAX_SESSIONS = 60;

let sessions = [];
let sessionId = null;

function uuid(){
  return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function loadSessions(){
  const arr = LS.get(SESS_KEY, null);
  if (Array.isArray(arr) && arr.length){
    sessions = arr.filter(x => x && x.id && Array.isArray(x.convo));
  } else {
    sessions = [];
  }
  if (!sessions.length){
    sessions = [{ id: uuid(), title: '新的对话', updatedAt: Date.now(), convo: [] }];
  }
  const saved = LS.get(CUR_KEY, null);
  sessionId = sessions.some(x => x.id === saved) ? saved : sessions[0].id;
}

function currentSession(){
  let s = sessions.find(x => x.id === sessionId);
  if (!s){
    s = { id: uuid(), title: '新的对话', updatedAt: Date.now(), convo: [] };
    sessions.unshift(s);
    sessionId = s.id;
  }
  return s;
}

// 用当前会话的首条用户消息做标题
function autoTitle(conv){
  const firstUser = conv.find(m => m.role === 'user' && m.content);
  if (!firstUser) return '新的对话';
  const t = firstUser.content.replace(/\s+/g, ' ').trim();
  return t.length > 18 ? t.slice(0, 18) + '…' : (t || '新的对话');
}

function persistSessions(){
  try{
    LS.set(SESS_KEY, sessions);
    LS.set(CUR_KEY, sessionId);
    return { ok: true };
  }catch(e){
    return { ok: false, error: e };
  }
}

// 把当前 convo 存回会话（含图片，可能较大，失败要能降级）
function saveConvo(){
  const s = currentSession();
  if (convo.length) s.title = autoTitle(convo);
  s.convo = convo;
  s.updatedAt = Date.now();

  const r = persistSessions();
  if (!r.ok){
    // 存储不够：先去掉最旧会话里的图片再试一次
    let freed = false;
    for (let i = sessions.length - 1; i >= 0 && !freed; i--){
      const c = sessions[i];
      if (c.id === sessionId) continue;
      for (const m of c.convo){
        if (m.images && m.images.length){ m.images = []; freed = true; break; }
      }
    }
    if (!freed){
      // 还不行就丢最旧的非当前会话
      const idx = sessions.findIndex(x => x.id !== sessionId);
      if (idx >= 0 && sessions.length > 1){ sessions.splice(idx, 1); freed = true; }
    }
    const r2 = freed ? persistSessions() : { ok: false };
    if (!r2.ok){
      addMsg('sys', '这台设备的本地存储满了，这次对话可能存不下来。可以删掉一些旧会话或图片。');
      return false;
    }
  }
  renderSessionCount();
  return true;
}

function renderSessionCount(){
  const el = $('sessCount');
  if (el) el.textContent = sessions.length > 1 ? String(sessions.length) : '';
}

function openSession(id){
  if (id === sessionId) { closeSheet('sessionSheet'); return; }
  saveConvo();
  sessionId = id;
  LS.set(CUR_KEY, sessionId);
  const s = currentSession();
  convo = Array.isArray(s.convo) ? s.convo : [];
  pendingImages = [];
  editingIndex = -1;
  renderPendingImages();
  $('editBanner').style.display = 'none';
  renderConvo();
  renderSessionList();
  renderSessionCount();
  closeSheet('sessionSheet');
}

function newSession(){
  saveConvo();
  const s = { id: uuid(), title: '新的对话', updatedAt: Date.now(), convo: [] };
  sessions.unshift(s);
  if (sessions.length > MAX_SESSIONS) sessions = sessions.slice(0, MAX_SESSIONS);
  sessionId = s.id;
  convo = [];
  pendingImages = [];
  editingIndex = -1;
  persistSessions();
  renderConvo();
  renderSessionList();
  renderSessionCount();
  closeSheet('sessionSheet');
}

function deleteSession(id){
  if (!confirm('删掉这个会话？对话内容找不回来。')) return;
  sessions = sessions.filter(x => x.id !== id);
  if (!sessions.length){
    sessions = [{ id: uuid(), title: '新的对话', updatedAt: Date.now(), convo: [] }];
  }
  if (id === sessionId){
    sessionId = sessions[0].id;
    convo = sessions[0].convo || [];
    renderConvo();
  }
  persistSessions();
  renderSessionList();
  renderSessionCount();
}

function fmtWhen(ts){
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return pad(d.getHours()) + ':' + pad(d.getMinutes());
  const diff = (now - d) / 86400000;
  if (diff < 7) return Math.floor(diff) + ' 天前';
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

function renderSessionList(){
  const box = $('sessionList');
  if (!box) return;
  box.innerHTML = '';
  const sorted = [...sessions].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  sorted.forEach(s => {
    const row = document.createElement('div');
    row.className = 'session-row' + (s.id === sessionId ? ' sel' : '');

    const main = document.createElement('div');
    main.className = 'session-main';
    const t = document.createElement('div');
    t.className = 'session-title';
    t.textContent = s.title || '新的对话';
    const meta = document.createElement('div');
    meta.className = 'session-meta';
    const n = (s.convo || []).filter(m => m.role === 'user').length;
    meta.textContent = n + ' 条提问 · ' + fmtWhen(s.updatedAt || Date.now());
    main.appendChild(t);
    main.appendChild(meta);
    main.addEventListener('click', () => openSession(s.id));

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'session-del';
    del.title = '删除';
    del.setAttribute('aria-label', '删除会话');
    del.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>';
    del.addEventListener('click', (e) => { e.stopPropagation(); deleteSession(s.id); });

    row.appendChild(main);
    row.appendChild(del);
    box.appendChild(row);
  });
}

$('openSessions').addEventListener('click', () => {
  renderSessionList();
  openSheet('sessionSheet');
});
$('newSessionBtn').addEventListener('click', newSession);
$('clearAllSessions').addEventListener('click', () => {
  if (!confirm('删掉所有会话？所有对话都会清空，找不回来。')) return;
  sessions = [{ id: uuid(), title: '新的对话', updatedAt: Date.now(), convo: [] }];
  sessionId = sessions[0].id;
  convo = [];
  persistSessions();
  renderConvo();
  renderSessionList();
  renderSessionCount();
});

/* 对话数据结构：单一真相源
   convo = [{ role:'user'|'assistant', content, images:[dataUrl], meta, failed }] */
let convo = [];
let pendingImages = [];      // 待发送的图片 dataURL
let editingIndex = -1;       // 正在编辑的用户消息在 convo 中的下标

function addMsg(role, text){
  const d = document.createElement('div');
  d.className = 'msg ' + (role === 'user' ? 'user' : role === 'system' ? 'sys' : 'bot');
  d.textContent = text;
  chatEl.appendChild(d);
  chatEl.scrollTop = chatEl.scrollHeight;
  return d;
}

function syncInputHeight(){
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(120, chatInput.scrollHeight) + 'px';
}

function scrollChat(){ chatEl.scrollTop = chatEl.scrollHeight; }

/* 消息操作图标：只用图形，不放文字 */
const ICON_REGEN = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-.7 4"/><path d="M20 4v7h-7"/></svg>';
const ICON_EDIT = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4.5L20 8.5a2.1 2.1 0 0 0-3-3L5.5 17 4 20z"/><path d="M14.5 6.5l3 3"/></svg>';

/* --- 渲染单条消息（含操作按钮） --- */
function buildMsgEl(m, idx){
  const d = document.createElement('div');
  d.className = 'msg ' + (m.role === 'user' ? 'user' : 'bot');
  d.dataset.idx = idx;

  if (m.images && m.images.length){
    const wrap = document.createElement('div');
    wrap.className = 'msg-imgs';
    m.images.forEach(src => {
      const im = document.createElement('img');
      im.src = src;
      im.alt = '图片';
      im.loading = 'lazy';
      im.addEventListener('click', () => window.open(src, '_blank'));
      wrap.appendChild(im);
    });
    d.appendChild(wrap);
  }
  if (m.content){
    const txt = document.createElement('div');
    txt.className = 'msg-text';
    txt.textContent = m.content;
    d.appendChild(txt);
  }
  if (m.failed) d.classList.add('failed');

  // 操作按钮：AI 消息接在 meta 后面一行，用户消息挂在气泡右下角
  const acts = document.createElement('div');
  acts.className = 'msg-acts';

  if (m.role === 'assistant'){
    const foot = document.createElement('div');
    foot.className = 'msg-foot';
    if (m.meta){
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = m.meta;
      foot.appendChild(meta);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn act-btn';
    b.title = '重新生成';
    b.setAttribute('aria-label', '重新生成');
    b.innerHTML = ICON_REGEN;
    b.addEventListener('click', () => regenerate());
    acts.appendChild(b);
    foot.appendChild(acts);
    d.appendChild(foot);
  } else {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn act-btn';
    b.title = '修改';
    b.setAttribute('aria-label', '修改这条消息');
    b.innerHTML = ICON_EDIT;
    b.addEventListener('click', () => startEdit(idx));
    acts.appendChild(b);
    d.appendChild(acts);
  }
  return d;
}

function renderConvo(){
  chatEl.innerHTML = '';
  if (!convo.length){
    const d = document.createElement('div');
    d.className = 'msg sys';
    d.textContent = '还没连接。去「模型」标签选一个 —— 推荐 API 连接。';
    chatEl.appendChild(d);
    return;
  }
  convo.forEach((m, i) => chatEl.appendChild(buildMsgEl(m, i)));
  scrollChat();
}

/* --- 图片选择 / 粘贴 --- */
const MAX_IMG = 4;
const MAX_IMG_BYTES = 4 * 1024 * 1024;

function fileToDataUrl(file){
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('读取图片失败'));
    r.readAsDataURL(file);
  });
}

function renderPendingImages(){
  const box = $('imgPreview');
  if (!pendingImages.length){ box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = '';
  box.innerHTML = '';
  pendingImages.forEach((src, i) => {
    const item = document.createElement('div');
    item.className = 'thumb';
    const im = document.createElement('img');
    im.src = src;
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'thumb-x';
    x.textContent = '×';
    x.title = '移除这张图';
    x.addEventListener('click', () => { pendingImages.splice(i, 1); renderPendingImages(); });
    item.appendChild(im);
    item.appendChild(x);
    box.appendChild(item);
  });
}

async function addImages(files){
  for (const f of files){
    if (pendingImages.length >= MAX_IMG){ addMsg('sys', '最多一次发 ' + MAX_IMG + ' 张图。'); break; }
    if (!/^image\//.test(f.type)) continue;
    if (f.size > MAX_IMG_BYTES){ addMsg('sys', '「' + f.name + '」超过 4 MB，先压缩一下。'); continue; }
    try{ pendingImages.push(await fileToDataUrl(f)); }catch(e){ addMsg('sys', e.message); }
  }
  renderPendingImages();
}

/* --- 编辑用户消息 --- */
function startEdit(idx){
  if (idx < 0 || idx >= convo.length) return;
  const m = convo[idx];
  if (m.role !== 'user') return;
  editingIndex = idx;
  chatInput.value = m.content || '';
  pendingImages = [...(m.images || [])];
  renderPendingImages();
  syncInputHeight();
  $('editBanner').style.display = '';
  $('editBanner').innerHTML = '正在修改这条消息，<b>发送后会清掉它下面的所有对话</b>并重新生成。'
    + '<button type="button" id="cancelEdit" style="margin-left:8px;padding:4px 9px;font-size:11px">取消</button>';
  $('cancelEdit').addEventListener('click', cancelEdit);
  chatInput.focus();
}

function cancelEdit(){
  editingIndex = -1;
  chatInput.value = '';
  pendingImages = [];
  renderPendingImages();
  $('editBanner').style.display = 'none';
  $('editBanner').innerHTML = '';
  syncInputHeight();
}

chatInput.addEventListener('input', syncInputHeight);

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing){
    e.preventDefault();
    sendCurrent();
  }
});
sendBtn.addEventListener('click', sendCurrent);

$('imgBtn').addEventListener('click', () => $('imgInput').click());
$('imgInput').addEventListener('change', async (e) => {
  await addImages([...e.target.files]);
  e.target.value = '';
});

chatInput.addEventListener('paste', async (e) => {
  const items = [...(e.clipboardData?.items || [])].filter(it => it.type.startsWith('image/'));
  if (!items.length) return;
  e.preventDefault();
  await addImages(items.map(it => it.getAsFile()).filter(Boolean));
});

function sendCurrent(){
  if (!engine && !apiReady) return;
  const text = chatInput.value.trim();
  if (!text && !pendingImages.length) return;

  if (editingIndex >= 0){
    // 截断到被编辑消息之前，再用新内容替换它
    convo = convo.slice(0, editingIndex);
    editingIndex = -1;
    $('editBanner').style.display = 'none';
    $('editBanner').innerHTML = '';
  }
  convo.push({ role: 'user', content: text, images: pendingImages });

  pendingImages = [];
  renderPendingImages();
  chatInput.value = '';
  syncInputHeight();
  renderConvo();
  saveConvo();
  runGenerate();
}

/* ------------------------------------------------------------
   两条通路：
   - engine 存在        → WebLLM，本地推理
   - apiReady 为真      → 走服务商 API，流式 SSE
   ------------------------------------------------------------ */
// 是否使用流式输出（默认开启，用户可在「生成参数」里关掉）
const STREAM_KEY = 'lk-stream';
function initStreamToggle(){
  const el = $('streamOn');
  if (!el) return;
  el.checked = LS.get(STREAM_KEY, true) !== false;
  el.addEventListener('change', () => {
    LS.set(STREAM_KEY, el.checked);
    $('streamHint').textContent = el.checked
      ? '关掉后等整段生成完再一次性显示，适合网络不稳或服务商不支持 SSE 时。'
      : '已关闭流式：等整段生成完再显示。如果服务商不支持流式，这样更稳。';
  });
  $('streamHint').textContent = el.checked
    ? '关掉后等整段生成完再一次性显示，适合网络不稳或服务商不支持 SSE 时。'
    : '已关闭流式：等整段生成完再显示。如果服务商不支持流式，这样更稳。';
}
initStreamToggle();

function streamEnabled(){
  const el = $('streamOn');
  return el ? el.checked : true;
}

async function askApi(msgs, onUpdate, onFirst){
  const wantStream = streamEnabled();
  const res = await fetch(apiCfg.base + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiCfg.key,
    },
    body: JSON.stringify({
      model: apiCfg.model,
      messages: msgs,
      temperature: parseFloat($('temp').value || '0.8'),
      max_tokens: parseInt($('maxTok').value || '1000', 10),
      stream: wantStream,
    }),
  });

  if (!res.ok){
    let detail = '';
    try{ detail = (await res.text()).slice(0, 300); }catch(e){}
    throw new Error('HTTP ' + res.status + (detail ? ' · ' + detail : ''));
  }

  // 非流式：整段返回，一次显示
  if (!wantStream){
    const j = await res.json().catch(() => null);
    if (!j) throw new Error('返回的不是合法 JSON（这个服务可能只支持流式）。');
    if (j.error) throw new Error(j.error.message || JSON.stringify(j.error).slice(0, 200));
    const text = j.choices?.[0]?.message?.content
      ?? j.choices?.[0]?.text
      ?? '';
    if (!text) throw new Error('没有取到回复内容，试试打开流式输出。');
    onFirst && onFirst();
    onUpdate && onUpdate(text);
    chatEl.scrollTop = chatEl.scrollHeight;
    return text;
  }

  // 服务端可能忽略 stream 参数，直接回一整段 JSON，这里兜一下
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  if (ctype.includes('application/json')){
    const j = await res.json().catch(() => null);
    const text = j?.choices?.[0]?.message?.content || j?.choices?.[0]?.text || '';
    if (!text) throw new Error('这个服务没有返回流式数据，试试关掉流式输出。');
    onFirst && onFirst();
    onUpdate && onUpdate(text);
    return text;
  }

  if (!res.body) throw new Error('这个浏览器不支持流式读取');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let full = '';

  while (true){
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });

    const lines = buf.split('\n');
    buf = lines.pop() || '';

    for (const line of lines){
      const t = line.trim();
      if (!t || !t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (payload === '[DONE]') continue;
      try{
        const j = JSON.parse(payload);
        const delta = j.choices?.[0]?.delta?.content || '';
        if (delta){
          if (!full) onFirst && onFirst();
          full += delta;
          onUpdate && onUpdate(full);
          chatEl.scrollTop = chatEl.scrollHeight;
        }
      }catch(e){ /* 跳过不完整的分片 */ }
    }
  }
  return full;
}

/* ------------------------------------------------------------
   生成参数：温度 / 最大 token / 上下文条数
   默认值 0.8 / 1000 / 60，改过就存本机，刷新后保持
   ------------------------------------------------------------ */
const GEN_KEY = 'lk-gen';
const GEN_DEFAULTS = { temp: 0.8, maxTok: 1000, histN: 60 };

function loadGenParams(){
  const saved = LS.get(GEN_KEY, {}) || {};
  const num = (v, def, min, max) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  $('temp').value  = num(saved.temp,  GEN_DEFAULTS.temp,  0, 2);
  $('maxTok').value = num(saved.maxTok, GEN_DEFAULTS.maxTok, 32, 8192);
  $('histN').value  = num(saved.histN,  GEN_DEFAULTS.histN,  0, 200);
}

function saveGenParams(){
  LS.set(GEN_KEY, {
    temp: parseFloat($('temp').value) || GEN_DEFAULTS.temp,
    maxTok: parseInt($('maxTok').value, 10) || GEN_DEFAULTS.maxTok,
    histN: parseInt($('histN').value, 10) || GEN_DEFAULTS.histN,
  });
}

function initGenParams(){
  loadGenParams();
  ['temp', 'maxTok', 'histN'].forEach(id => {
    $(id).addEventListener('change', saveGenParams);
    $(id).addEventListener('input', () => {
      clearTimeout($(id)._t);
      $(id)._t = setTimeout(saveGenParams, 600);
    });
  });
}

/* ------------------------------------------------------------
   内置能力：当前时间
   每次请求时现算，注入成一条 system 上下文。
   不依赖各家 tools/function-calling 支持度，任何 OpenAI 兼容端点都能用。
   ------------------------------------------------------------ */
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function timeContext(){
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const ymd = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  const hm = p(d.getHours()) + ':' + p(d.getMinutes());
  const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone) || '本地时区';
  const dayOfYear = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  return [
    '【当前时间，由系统提供，请直接采信，不要说自己不知道现在几点】',
    '现在是 ' + ymd + ' ' + WEEKDAYS[d.getDay()] + ' ' + hm + '（' + tz + '）。',
    '今年的第 ' + dayOfYear + ' 天。',
    '如果对方问时间、日期、星期、是否深夜，就用上面这个回答；',
    '需要计算「还有多久到某个时间点」时也以它为基准。',
  ].join('');
}

/* --- 组合请求消息（时间上下文 + 历史 + 多模态图片） --- */
function buildApiMessages(){
  const n = Math.max(0, parseInt($('histN').value || '60', 10));
  const sys = sysEl.value.trim();
  const msgs = [];
  const sysMerged = (sys ? sys + '\n\n' : '') + timeContext();
  msgs.push({ role: 'system', content: sysMerged });

  convo.slice(-n * 2).forEach(m => {
    // 图片按 OpenAI 多模态格式打包；不支持的模型会忽略或报错，届时不发图即可
    if (m.role === 'user' && m.images && m.images.length){
      const parts = [];
      if (m.content) parts.push({ type: 'text', text: m.content });
      m.images.forEach(src => parts.push({ type: 'image_url', image_url: { url: src } }));
      msgs.push({ role: 'user', content: parts });
    } else {
      msgs.push({ role: m.role, content: m.content || '' });
    }
  });
  return msgs;
}

/* --- 重新生成最后一条回复 --- */
async function regenerate(){
  if (!engine && !apiReady){ addMsg('sys', '还没连接模型。'); return; }
  let lastUser = -1;
  for (let i = convo.length - 1; i >= 0; i--){
    if (convo[i].role === 'user'){ lastUser = i; break; }
  }
  if (lastUser < 0){ addMsg('sys', '还没有可以重新生成的消息。'); return; }
  convo = convo.slice(0, lastUser + 1);
  renderConvo();
  await runGenerate();
}

/* --- 调用模型，把结果追加到 convo --- */
async function runGenerate(){
  if (!engine && !apiReady) return;
  const msgs = buildApiMessages();

  // 占位气泡
  const bubble = document.createElement('div');
  bubble.className = 'msg bot';
  const thinking = document.createElement('span');
  thinking.className = 'thinking';
  thinking.textContent = '· · ·';
  bubble.appendChild(thinking);
  chatEl.appendChild(bubble);
  scrollChat();

  sendBtn.disabled = true;
  chatInput.disabled = true;
  $('imgBtn').disabled = true;
  $('genMsg').textContent = streamEnabled() ? '生成中…' : '生成中（非流式，等整段完成）…';

  let full = '';
  const t0 = performance.now();
  let firstTokenAt = 0;
  const onFirst = () => { if (!firstTokenAt) firstTokenAt = performance.now(); };

  const textBox = document.createElement('div');
  textBox.className = 'msg-text';
  let mounted = false;
  const onUpdate = (t) => {
    if (!mounted){ bubble.innerHTML = ''; bubble.appendChild(textBox); mounted = true; }
    textBox.textContent = t;
    scrollChat();
  };

  try{
    if (engine){
      const useStream = streamEnabled();
      const ret = await engine.chat.completions.create({
        messages: msgs,
        temperature: parseFloat($('temp').value || '0.8'),
        max_tokens: parseInt($('maxTok').value || '1000', 10),
        stream: useStream,
      });
      if (useStream){
        for await (const chunk of ret){
          const delta = chunk.choices?.[0]?.delta?.content || '';
          if (delta){
            if (!full) onFirst();
            full += delta;
            onUpdate(full);
          }
        }
      } else {
        full = ret.choices?.[0]?.message?.content || '';
        onFirst();
      }
    } else {
      full = await askApi(msgs, onUpdate, onFirst);
    }

    const dt = (performance.now() - t0) / 1000;
    const ttft = firstTokenAt ? ((firstTokenAt - t0) / 1000).toFixed(1) : '—';
    const meta = full ? (full.length + ' 字 · ' + dt.toFixed(1) + 's · 首字 ' + ttft + 's') : '';

    convo.push({ role: 'assistant', content: full || '［没有取到内容］', meta, failed: !full });
    $('genMsg').textContent = '';
  }catch(e){
    convo.push({ role: 'assistant', content: '［出错了：' + (e?.message || e) + '］', failed: true });
    $('genMsg').textContent = '';
  }finally{
    sendBtn.disabled = false;
    chatInput.disabled = false;
    $('imgBtn').disabled = false;
    renderConvo();
    saveConvo();
  }
}

$('resetChat').addEventListener('click', () => {
  convo = [];
  pendingImages = [];
  editingIndex = -1;
  // 清空后标题也回到初始
  currentSession().title = '新的对话';
  saveConvo();
  renderSessionList();
  renderPendingImages();
  $('editBanner').style.display = 'none';
  $('editBanner').innerHTML = '';
  chatEl.innerHTML = '<div class="msg sys">对话已清空，提示词还在。</div>';
});

// 注册 service worker：满足可安装条件，同时让离线也能打开
if ('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* 本地 file:// 打开时会失败，忽略 */ });
  });
}

// 从桌面快捷方式进来（?focus=timer / ?focus=breath）直接滚到对应卡片
{
  const focus = new URLSearchParams(location.search).get('focus');
  if (focus){
    const target = focus === 'timer' ? timerDisplay : $('orb');
    const card = target.closest('.card');
    setTimeout(() => {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      // 从桌面快捷方式进来时，让对应卡片闪一下，明确「这次是来用这个的」
      if (card){
        card.classList.add('focus-flash');
        setTimeout(() => card.classList.remove('focus-flash'), 2200);
      }
    }, 300);
  }
}

/* ============================================================
   9. 启动
   ============================================================ */
(async () => {
  initGenParams();

  // 恢复上次的会话
  loadSessions();
  convo = Array.isArray(currentSession().convo) ? currentSession().convo : [];
  renderConvo();
  renderSessionCount();
  renderSessionList();

  const ok = await probeEnv().catch(() => false);
  fillApiForm();
  // 恢复本地已导入的模型清单；上次选中的模型若已被删掉，退回 API 模式
  await loadLocalModels().catch(() => {});
  // 选中的模型被删掉了就退回「离线模型」入口，别把人甩回 API 表单
  if (selectedModel !== 'api' && selectedModel !== 'local' && !localModels.some(m => m.id === selectedModel)){
    selectedModel = 'local';
    LS.set('lk-model', 'local');
  }
  renderModelList();
  syncSheetForMode();

  // 之前存过 key，就直接进可用状态
  if (apiCfg.key && selectedModel === 'api'){
    apiReady = true;
    setPill('on', 'API · ' + (PROVIDERS[apiCfg.provider]?.label || 'custom'));
    setReady(true);
  } else {
    setPill(null, '未连接');
    setReady(false);
  }
})();
