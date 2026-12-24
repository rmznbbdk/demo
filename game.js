// ---- Sabit oyun çözünürlüğü (siteye gömülü pencere için) ----
// Önceden oyun tüm ekranı kaplıyordu (RESIZE modu); artık game.html'deki
// #game-frame (1280x720 oranlı, ortalanmış, etrafı siyah + altında footer
// olan) kutunun içine tam oturuyor. Phaser bu sabit çözünürlüğü o kutuya
// göre otomatik ölçekliyor (Scale.FIT) — oranı bozmadan büyütüp küçültür.
const GAME_WIDTH = 1280;
const GAME_HEIGHT = 720;

let config = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    autoRound: true
  },
  input: { activePointers: 3 },
  scene: {
    preload: preload,
    create: create,
    update: update
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { y: 0 } }
  }
};

// ---- Yükleme ekranı (AQW tarzı) ----
// Siyah zemin, ortada oyun adı, etrafında dönen kırmızı halkalar ve altta
// "Yükleniyor %XX" yazısı. Üç durumda otomatik açılır:
//   1) Sunucu seçilip oyuna girilirken (varlıklar + sunucuya bağlanma)
//   2) Haritalar arası ışınlanırken (teleportTo)
//   3) Bağlantı koptuğunda / yeniden bağlanırken
// Oyun adını değiştirmek için aşağıdaki iki sabiti düzenle.
const LOADING_TITLE_SMALL = 'Macera';
const LOADING_TITLE_BIG = 'DÜNYASI';

let loadingEl = null;
let loadingPct = 0;
let loadingLabel = 'Yükleniyor';
let loadingIndeterminate = false;
let loadingTickTimer = null;
let loadingHideTimer = null;
let loadingInitialDone = false;

function ensureLoadingScreen() {
  if (loadingEl && document.body.contains(loadingEl)) return loadingEl;

  if (!document.getElementById('loading-screen-style')) {
    const st = document.createElement('style');
    st.id = 'loading-screen-style';
    st.textContent = `
      #loading-screen { position:absolute; inset:0; z-index:99999; background:#000;
        display:none; align-items:center; justify-content:center; opacity:1;
        transition:opacity .35s ease; user-select:none; }
      #loading-screen.ls-fixed { position:fixed; }
      #loading-screen.ls-show { display:flex; }
      #loading-screen.ls-fade { opacity:0; }
      #loading-screen .ls-box { position:relative; width:min(46vmin,420px); height:min(46vmin,420px);
        display:flex; align-items:center; justify-content:center; }
      #loading-screen svg { position:absolute; inset:0; width:100%; height:100%; }
      #loading-screen .ls-ring-a { transform-origin:50% 50%; animation:ls-spin-a 2.6s linear infinite; }
      #loading-screen .ls-ring-b { transform-origin:50% 50%; animation:ls-spin-b 1.8s linear infinite; }
      #loading-screen .ls-ring-c { transform-origin:50% 50%; animation:ls-spin-a 1.2s linear infinite; }
      @keyframes ls-spin-a { to { transform:rotate(360deg); } }
      @keyframes ls-spin-b { to { transform:rotate(-360deg); } }
      #loading-screen .ls-center { position:relative; text-align:center; z-index:2; }
      #loading-screen .ls-small { font:italic 700 clamp(16px,3.4vmin,30px) Georgia,'Times New Roman',serif;
        color:#e9d9a6; letter-spacing:1px; text-shadow:0 2px 3px #000; line-height:1; }
      #loading-screen .ls-big { font:900 clamp(26px,6.2vmin,54px) Georgia,'Times New Roman',serif;
        letter-spacing:2px; line-height:1.05;
        background:linear-gradient(#fff3b8,#d9a93a 55%,#8a5f14);
        -webkit-background-clip:text; background-clip:text; color:transparent;
        filter:drop-shadow(0 2px 2px #000); }
      #loading-screen .ls-line { height:1px; margin:6px auto 8px; width:100%;
        background:linear-gradient(90deg,transparent,#8a7a4a,transparent); }
      #loading-screen .ls-text { font:700 clamp(11px,1.8vmin,15px) Arial,Helvetica,sans-serif;
        color:#fff; letter-spacing:.5px; }
      #loading-screen.ls-indet .ls-text { animation:ls-pulse 1.1s ease-in-out infinite; }
      @keyframes ls-pulse { 0%,100%{opacity:1} 50%{opacity:.35} }
    `;
    document.head.appendChild(st);
  }

  const el = document.createElement('div');
  el.id = 'loading-screen';
  el.innerHTML = `
    <div class="ls-box">
      <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" fill="none">
        <g class="ls-ring-a"><circle cx="100" cy="100" r="92" stroke="#a60f0a" stroke-width="18"
          stroke-dasharray="330 248" stroke-linecap="butt"/></g>
        <g class="ls-ring-b"><circle cx="100" cy="100" r="66" stroke="#8c0d09" stroke-width="10"
          stroke-dasharray="230 185" stroke-linecap="butt"/></g>
        <g class="ls-ring-c"><circle cx="100" cy="100" r="44" stroke="#6f0a07" stroke-width="6"
          stroke-dasharray="110 167" stroke-linecap="butt"/></g>
      </svg>
      <div class="ls-center">
        <div class="ls-small"></div>
        <div class="ls-big"></div>
        <div class="ls-line"></div>
        <div class="ls-text"></div>
      </div>
    </div>`;
  el.querySelector('.ls-small').textContent = LOADING_TITLE_SMALL;
  el.querySelector('.ls-big').textContent = LOADING_TITLE_BIG;

  // Oyun çerçevesinin içine koy (yoksa tüm sayfayı kapla).
  const parent = document.getElementById('game-frame') || document.getElementById('game-container');
  if (parent) {
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    parent.appendChild(el);
  } else {
    el.classList.add('ls-fixed');
    document.body.appendChild(el);
  }
  loadingEl = el;
  return el;
}

function renderLoadingText() {
  if (!loadingEl) return;
  const t = loadingEl.querySelector('.ls-text');
  if (!t) return;
  t.textContent = loadingIndeterminate ? `${loadingLabel}...` : `${loadingLabel} %${Math.round(loadingPct)}`;
  loadingEl.classList.toggle('ls-indet', loadingIndeterminate);
}

function clearLoadingTimers() {
  if (loadingTickTimer) { clearInterval(loadingTickTimer); loadingTickTimer = null; }
  if (loadingHideTimer) { clearTimeout(loadingHideTimer); loadingHideTimer = null; }
}

// opts: { pct: başlangıç yüzdesi, indeterminate: yüzde göstermeden "..." göster }
function showLoadingScreen(label, opts) {
  opts = opts || {};
  const el = ensureLoadingScreen();
  clearLoadingTimers();
  loadingLabel = label || 'Yükleniyor';
  loadingPct = opts.pct || 0;
  loadingIndeterminate = !!opts.indeterminate;
  el.classList.remove('ls-fade');
  el.classList.add('ls-show');
  renderLoadingText();
}

function setLoadingProgress(p) {
  if (!loadingEl || !loadingEl.classList.contains('ls-show')) return;
  loadingPct = Math.max(loadingPct, Math.min(100, p));
  renderLoadingText();
}

function hideLoadingScreen() {
  if (!loadingEl) return;
  clearLoadingTimers();
  loadingEl.classList.add('ls-fade');
  const el = loadingEl;
  loadingHideTimer = setTimeout(() => {
    el.classList.remove('ls-show');
    el.classList.remove('ls-fade');
    loadingHideTimer = null;
  }, 360);
}

// Işınlanma gibi süresi belli geçişler: yüzde 0'dan 100'e akar, sonra kapanır.
function playLoadingTransition(label, ms) {
  showLoadingScreen(label || 'Işınlanıyor', { pct: 0 });
  const total = ms || 900;
  const step = 40;
  let elapsed = 0;
  loadingTickTimer = setInterval(() => {
    elapsed += step;
    setLoadingProgress((elapsed / total) * 100);
    if (elapsed >= total) {
      clearInterval(loadingTickTimer);
      loadingTickTimer = null;
      setLoadingProgress(100);
      loadingHideTimer = setTimeout(hideLoadingScreen, 150);
    }
  }, step);
}

// İlk giriş tamamlandı (sunucudan oyuncu verisi geldi) → ekranı kapat.
function finishInitialLoading() {
  if (loadingInitialDone) return;
  loadingInitialDone = true;
  clearLoadingTimers();
  setLoadingProgress(100);
  loadingHideTimer = setTimeout(hideLoadingScreen, 250);
}

let game;
let SELECTED_SERVER_ID = null;

// ---- Sunucu seçim ekranı ----
// Oyun artık hemen başlamıyor; önce oyuncuya "hangi sunucu" seçimi
// gösteriliyor (AQW tarzı oda listesi). Seçim yapılınca gerçek Phaser
// oyunu (startGame) başlıyor. Not: bu sadece görsel bir seçim — arka
// planda tüm oyuncular hâlâ aynı paylaşımlı oyun dünyasında oynuyor,
// seçilen sunucu sadece sayaç/etiket olarak socket bağlantısına ekleniyor.
function startGame() {
  if (game) return; // zaten başlamışsa tekrar başlatma
  game = new Phaser.Game(config);
}

function renderServerRoomsUI(data) {
  const grid = document.getElementById('ss-grid');
  const subtitle = document.getElementById('ss-subtitle');
  if (!grid || !data || !Array.isArray(data.rooms)) return;

  if (subtitle) {
    subtitle.textContent = data.totalOnline > 0
      ? `${data.totalOnline.toLocaleString('tr-TR')} oyuncu şu an çevrimiçi`
      : 'Şu an çevrimiçi oyuncu yok, ilk sen gir!';
  }

  grid.innerHTML = '';
  data.rooms.forEach(room => {
    const row = document.createElement('div');
    row.className = 'ss-row' + (room.full ? ' full' : '');

    const nameEl = document.createElement('div');
    nameEl.className = 'ss-name';
    nameEl.innerHTML = `<span>⚔️</span> ${room.name}`;

    const countEl = document.createElement('div');
    countEl.className = 'ss-count';
    countEl.innerHTML = room.full
      ? `<b>DOLU</b>Başka oda dene`
      : `<b>${room.count.toLocaleString('tr-TR')}</b>Oyuncu Çevrimiçi`;

    row.appendChild(nameEl);
    row.appendChild(countEl);

    if (!room.full) {
      row.addEventListener('click', () => chooseServer(room.id));
    }
    grid.appendChild(row);
  });
}

let serverRoomsPollTimer = null;

function chooseServer(roomId) {
  SELECTED_SERVER_ID = roomId;
  if (serverRoomsPollTimer) { clearInterval(serverRoomsPollTimer); serverRoomsPollTimer = null; }
  const overlay = document.getElementById('server-select-overlay');
  if (overlay) overlay.classList.add('hidden');
  const chatContainer = document.getElementById('chat-container');
  if (chatContainer) chatContainer.style.display = '';
  loadingInitialDone = false;
  showLoadingScreen('Yükleniyor', { pct: 0 });
  // Güvenlik: ne olursa olsun 25 sn sonra ekran takılı kalmasın.
  setTimeout(() => { if (!loadingInitialDone) finishInitialLoading(); }, 25000);
  startGame();
}

function fetchServerRooms() {
  fetch('/api/server-rooms')
    .then(res => res.json())
    .then(data => renderServerRoomsUI(data))
    .catch(() => {
      // Sunucudan yanıt alınamazsa (ör. eski server.js hâlâ ayaktaysa) yine de
      // seçim ekranı kilitli kalmasın diye basit bir yedek liste gösteriyoruz.
      renderServerRoomsUI({
        totalOnline: 0,
        rooms: [
          { id: 'oda1', name: 'Anka', count: 0, full: false },
          { id: 'oda2', name: 'Kaan', count: 0, full: false },
          { id: 'oda3', name: 'Zümrüt', count: 0, full: false }
        ]
      });
    });
}

function initServerSelectScreen() {
  // ESC menüsünden sunucu değiştirildiyse seçim ekranını atlayıp doğrudan o sunucuya gir
  const pending = sessionStorage.getItem('pendingServer');
  if (pending) {
    sessionStorage.removeItem('pendingServer');
    chooseServer(pending);
    return;
  }
  fetchServerRooms();
  serverRoomsPollTimer = setInterval(fetchServerRooms, 5000);
}
let socket;
let player;
let playerNameText;
let otherPlayers = {};
let otherPlayersNames = {};
let otherPlayersHealthBars = {}; // id -> { bar, label }
let chatMessages = {}; // id -> bubble container
let lastChatAt = 0; // istemci tarafı 5 sn sohbet cooldown
let cursors;
let token;
let target = null;
let healthText;
let health = 100;
let healthBar;
let countdownText;
let restartButton;
let isDead = false;
let attackEffects = {};
let pvpIds = []; // PvP'si açık oyuncular (sunucudan gelir)
let bossGlow;
let gold = 0;
let playerLevel = 1;
let playerXp = 0;
let playerXpMax = 100;
let maxLevel = 100;
let bottomHud;
let bossKills = 0;
let playerProfile;
let inventoryOpen = false;
let inventoryContainer;
let inventoryItems = [];
let swordSprite;
let equippedItems = { weapon: null, armor: null, accessory: null, character: 'redcaos' };
let isAttacking = false; // csa1/csa2/csa3 vuruş animasyonu oynarken true
let isChatFocused = false;
let pvpEnabled = false;
let totalBossKills = 0;
let claimedQuests = [];
let sideMenuContainer;
let shopContainer;
let questsContainer;
let infoContainer;
let activeInventoryTab = 'all';
let pvpButtonText = null;
let shopScene = null;
let questsScene = null;
let playerDefense = 0;
let playerDirection = 'right';
let mapContainer;
let boss;
let bossNameText;
let bossHealthText;
let bossHealthBar;
let bossHealthBarBg;
let bossHealthBarBorder;
let currentMap = 'main';
let mainMap;

// ------- Skill Sistemi (AQW tarzı 5 skilllik savaş çubuğu) -------
// Görsel eklemene gerek yok; ikonlar Phaser çizimleriyle oluşturuluyor.
// dmgMult: temel saldırı gücünün çarpanı. type 'heal' olan skill kendi canını yeniler.
const SKILLS = [
  { id: 1, keyName: 'ONE',   digit: '1', name: 'Kılıç Vuruşu',  color: 0xff5555, cooldown: 800,   range: 100, type: 'attack', dmgMult: 1,   desc: 'Hızlı temel saldırı' },
  { id: 2, keyName: 'TWO',   digit: '2', name: 'Ateş Topu',     color: 0xff9900, cooldown: 3000,  range: 220, type: 'attack', dmgMult: 1.8, desc: 'Yanan hasar' },
  { id: 3, keyName: 'THREE', digit: '3', name: 'Buz Zinciri',   color: 0x33ccff, cooldown: 5000,  range: 220, type: 'attack', dmgMult: 1.4, desc: 'Dondurucu hasar' },
  { id: 4, keyName: 'FOUR',  digit: '4', name: 'Şifa Dalgası',  color: 0x33ff77, cooldown: 8000,  range: 0,   type: 'heal',   healAmount: 30, desc: 'Kendini iyileştirir' },
  { id: 5, keyName: 'FIVE',  digit: '5', name: 'Yıkım Darbesi', color: 0xaa33ff, cooldown: 12000, range: 260, type: 'attack', dmgMult: 3,   desc: 'Güçlü nihai saldırı' }
];
// Kaelen'e özel skiller (server.js SKILLS 11-15 ile aynı değerler)
const KAELEN_SKILLS = [
  { id: 11, keyName: 'ONE',   digit: '1', name: 'Gölge Kesiği',    color: 0xff2255, cooldown: 700,   range: 110, type: 'attack', dmgMult: 1.3 },
  { id: 12, keyName: 'TWO',   digit: '2', name: 'Yıldırım Mızrağı', color: 0xffe633, cooldown: 2800,  range: 240, type: 'attack', dmgMult: 2.4 },
  { id: 13, keyName: 'THREE', digit: '3', name: 'Kan Girdabı',     color: 0xd4002a, cooldown: 4500,  range: 220, type: 'attack', dmgMult: 2.0 },
  { id: 14, keyName: 'FOUR',  digit: '4', name: 'Anka Nefesi',     color: 0x2aa8ff, cooldown: 8000,  range: 0,   type: 'heal',   healAmount: 45 },
  { id: 15, keyName: 'FIVE',  digit: '5', name: 'Kılıç Yağmuru',   color: 0x22e6ff, cooldown: 12000, range: 260, type: 'attack', dmgMult: 3.8 }
];
// RedCaos'a özel skiller (server.js SKILLS 21-25 ile aynı değerler). Okçu: uzun menzil.
const REDCAOS_SKILLS = [
  { id: 21, keyName: 'ONE',   digit: '1', name: 'Neon Ok',          color: 0x39ff9a, cooldown: 600,   range: 330, type: 'attack', dmgMult: 1.5 },
  { id: 22, keyName: 'TWO',   digit: '2', name: 'Üçlü Ok',          color: 0xb8ff4a, cooldown: 2600,  range: 330, type: 'attack', dmgMult: 2.6 },
  { id: 23, keyName: 'THREE', digit: '3', name: 'Delici Ok',        color: 0x1fffc8, cooldown: 4200,  range: 380, type: 'attack', dmgMult: 2.4 },
  { id: 24, keyName: 'FOUR',  digit: '4', name: 'Kaos Ruhu',        color: 0x7dffb0, cooldown: 8000,  range: 0,   type: 'heal',   healAmount: 40 },
  { id: 25, keyName: 'FIVE',  digit: '5', name: 'Kaos Ok Yağmuru',  color: 0x39ff9a, cooldown: 12000, range: 380, type: 'attack', dmgMult: 4.2 }
];
// MoonGhostCaos skilleri (server.js SKILLS 31-35 ile aynı değerler)
const MOONGHOST_SKILLS = [
  { id: 31, keyName: 'ONE',   digit: '1', name: 'Ruh Oku',       color: 0x9d6bff, cooldown: 600,   range: 330, type: 'attack', dmgMult: 1.6 },
  { id: 32, keyName: 'TWO',   digit: '2', name: 'Üçlü Hayalet',  color: 0x66e0ff, cooldown: 2600,  range: 330, type: 'attack', dmgMult: 2.8 },
  { id: 33, keyName: 'THREE', digit: '3', name: 'Ruh Emme',      color: 0xc04bff, cooldown: 4200,  range: 380, type: 'attack', dmgMult: 2.8 },
  { id: 34, keyName: 'FOUR',  digit: '4', name: 'Ruh Kalkanı',   color: 0x8ff4ff, cooldown: 8000,  range: 0,   type: 'heal',   healAmount: 50 },
  { id: 35, keyName: 'FIVE',  digit: '5', name: 'Ay Kıyameti',   color: 0xd9ccff, cooldown: 12000, range: 380, type: 'attack', dmgMult: 4.8 }
];
function getSkills() {
  if (equippedItems && equippedItems.character === 'lightcaos') return LIGHTCAOS_SKILLS;
  if (equippedItems && equippedItems.character === 'moonghostcaos') return MOONGHOST_SKILLS;
  if (equippedItems && equippedItems.character === 'redcaos') return REDCAOS_SKILLS;
  return (equippedItems && equippedItems.character === 'kaelen') ? KAELEN_SKILLS : SKILLS;
}
let skillBarSet = null; // çubukta şu an hangi skill seti çizili
let skillBarContainer;
let skillSlots = []; // { root, cooldownOverlay, cooldownText }
let skillReadyAt = [0, 0, 0, 0, 0]; // scene.time.now zaman damgaları

// ------- Eşya Sistemi (rarity/nadirlik) - server.js ITEM_CATALOG ile birebir eşleşmeli -------
// textureKey: mevcut .png dosyalarından biri (yeni görsel gerekmez).
// icon: procedural (kod içinde çizilen) ikon anahtarı, generateIconTextures() içinde üretilir.
// tint: aynı görseli farklı nadirlik renginde göstermek için (yeni dosya gerektirmez).
// Oyun artık tek eşyalı: sadece kılıç (sw1.png). Diğer tüm eşyalar
// (zırh, iksir, yüzük, tılsım, ekstra kılıçlar) kaldırıldı.
const ITEM_VISUALS = {};
for (const [id, it] of Object.entries(CONTENT.items)) {
  if (it.image) ITEM_VISUALS[id] = { textureKey: 'item_' + id };
}
const ITEM_NAMES = {};
for (const [id, it] of Object.entries(CONTENT.items)) ITEM_NAMES[id] = it.name;
const RARITY_COLORS = { common: 0x999999, rare: 0x3399ff, epic: 0xaa33ff, legendary: 0xffaa00 };
const RARITY_LABELS = { common: 'Sıradan', rare: 'Nadir', epic: 'Destansı', legendary: 'Efsanevi' };

// ---------------- AQW TARZI SÜSLÜ ÇERÇEVE YARDIMCILARI ----------------
// Bu üç fonksiyon envanter/mağaza/skill barındaki tüm kutuların ortak görsel
// dilini oluşturuyor: koyu metalik taban + nadirlik renginde çift kontur
// (bevel hissi) + köşelerde küçük elmas aksanlar. Sadece görsel katman
// ekliyorlar; hiçbir tıklama/oyun mantığını değiştirmiyorlar.
function drawDiamond(g, cx, cy, r, color) {
  g.fillStyle(color, 1);
  g.beginPath();
  g.moveTo(cx, cy - r);
  g.lineTo(cx + r, cy);
  g.lineTo(cx, cy + r);
  g.lineTo(cx - r, cy);
  g.closePath();
  g.fillPath();
}

// Küçük/orta kutular için (envanter yuvası, mağaza kartı, skill ikonu).
// size = genişlik; opts.height verilirse dikdörtgen (kare değil) kutu çizer.
function drawFancyFrame(scene, container, cx, cy, size, rarityColor, opts) {
  opts = opts || {};
  const r = opts.radius != null ? opts.radius : 8;
  const w = size;
  const h = opts.height != null ? opts.height : size;
  const frame = scene.add.graphics();

  // Koyu metalik taban + üstte hafif parlama şeridi (ışık yansıması hissi)
  frame.fillStyle(0x0d0d12, 0.95);
  frame.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, r);
  frame.fillStyle(0xffffff, 0.06);
  frame.fillRoundedRect(cx - w / 2 + 2, cy - h / 2 + 2, w - 4, h * 0.32, Math.max(2, r * 0.6));

  // Nadirlik rengi: dış parlak kontur + iç ince koyu kontur (bevel/gömme hissi)
  frame.lineStyle(2.5, rarityColor, 1);
  frame.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, r);
  frame.lineStyle(1, 0x000000, 0.65);
  frame.strokeRoundedRect(cx - w / 2 + 3, cy - h / 2 + 3, w - 6, h - 6, Math.max(2, r - 3));

  container.add(frame);

  if (!opts.noCorners && w >= 40 && h >= 40) {
    const accents = scene.add.graphics();
    const cs = w >= 56 ? 4 : 3;
    [
      [cx - w / 2 + 4, cy - h / 2 + 4],
      [cx + w / 2 - 4, cy - h / 2 + 4],
      [cx - w / 2 + 4, cy + h / 2 - 4],
      [cx + w / 2 - 4, cy + h / 2 - 4]
    ].forEach(([px, py]) => drawDiamond(accents, px, py, cs, rarityColor));
    container.add(accents);
  }

  return frame;
}

// Büyük paneller için (tüm pencereler): AQW tarzı koyu pencere, altın çift
// çerçeve, üstte kırmızı başlık şeridi ve köşelerde elmas süsler.
const AQW_FONT = 'Georgia, serif';

function drawPanelFrame(scene, container, w, h, borderColor) {
  const x = -w / 2, y = -h / 2;
  const bg = scene.add.graphics();
  // gölge + gövde
  bg.fillStyle(0x000000, 0.45);
  bg.fillRoundedRect(x + 5, y + 7, w, h, 12);
  bg.fillStyle(0x1a120d, 0.97);
  bg.fillRoundedRect(x, y, w, h, 12);
  // başlık şeridi
  bg.fillStyle(0x6e0d0d, 1);
  bg.fillRoundedRect(x + 6, y + 6, w - 12, 32, 7);
  bg.fillStyle(0xffffff, 0.12);
  bg.fillRoundedRect(x + 8, y + 8, w - 16, 12, 5);
  bg.lineStyle(1.5, borderColor, 0.8);
  bg.lineBetween(x + 8, y + 39, x + w - 8, y + 39);
  // metal çerçeve: koyu - altın - koyu
  bg.lineStyle(6, 0x3a2408, 1);
  bg.strokeRoundedRect(x, y, w, h, 12);
  bg.lineStyle(3, 0xb8862b, 1);
  bg.strokeRoundedRect(x, y, w, h, 12);
  bg.lineStyle(1, 0xffe9a0, 0.9);
  bg.strokeRoundedRect(x - 1, y - 1, w + 2, h + 2, 13);
  bg.lineStyle(1, 0x8a6a2f, 0.6);
  bg.strokeRoundedRect(x + 6, y + 6, w - 12, h - 12, 7);
  container.add(bg);

  // Pencereye tıklayınca arkadaki karakter/menü tepki vermesin
  container.addAt(scene.add.rectangle(0, 0, w, h, 0x000000, 0.001).setInteractive(), 0);

  const accents = scene.add.graphics();
  [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([px, py]) => {
    drawDiamond(accents, px, py, 10, 0x3a2408);
    drawDiamond(accents, px, py, 7, borderColor);
    drawDiamond(accents, px, py, 3, 0x9c1414);
  });
  container.add(accents);

  return bg;
}

function addPanelTitle(scene, container, h, text) {
  const title = scene.add.text(0, -h / 2 + 22, text, {
    fontFamily: AQW_FONT, fontSize: '21px', color: '#ffe9a8', fontStyle: 'bold', stroke: '#1c0400', strokeThickness: 4
  }).setOrigin(0.5);
  container.add(title);
  return title;
}

// Kırmızı "KAPAT" düğmesi
function addCloseButton(scene, container, h, onClose) {
  const y = h / 2 - 21;
  const g = scene.add.graphics();
  const draw = (on) => {
    g.clear();
    g.fillStyle(on ? 0xb01c1c : 0x7a0f0f, 1);
    g.fillRoundedRect(-55, y - 13, 110, 26, 6);
    g.fillStyle(0xffffff, 0.13);
    g.fillRoundedRect(-53, y - 11, 106, 10, 4);
    g.lineStyle(2, on ? 0xffe9a0 : 0xb8862b, 1);
    g.strokeRoundedRect(-55, y - 13, 110, 26, 6);
  };
  draw(false);
  const label = scene.add.text(0, y, 'KAPAT', {
    fontFamily: AQW_FONT, fontSize: '15px', color: '#ffffff', fontStyle: 'bold', stroke: '#1c0400', strokeThickness: 3
  }).setOrigin(0.5);
  const hit = scene.add.rectangle(0, y, 110, 26, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  hit.on('pointerover', () => draw(true));
  hit.on('pointerout', () => draw(false));
  hit.on('pointerdown', onClose);
  container.add([g, label, hit]);
}

// Skill fırlatma efekti için texture key. Şimdilik procedural (koddan çizilen)
// bir görsel kullanıyoruz; ileride kendi PNG'ini eklersen preload() içine
// this.load.image('skill_projectile', 'senin-dosyan.png') satırını ekleyip
// bu texture'ı otomatik override edebilirsin, başka hiçbir yeri değiştirmene
// gerek kalmaz.
const SKILL_PROJECTILE_TEXTURE = 'skill_projectile';

function itemDisplayName(id) { return ITEM_NAMES[id] || id; }
function getItemVisual(id) { return ITEM_VISUALS[id] || { icon: 'icon_potion' }; }

// Mağazada satılan eşyalar (server.js SHOP_ITEM_IDS + ITEM_CATALOG ile aynı değerler).
// Artık tek ürün var: bedava kılıç (sw1.png).
const SHOP_CATALOG = Object.entries(CONTENT.items)
  .filter(([, it]) => it.shop)
  .map(([id, it]) => ({ id, type: it.type, rarity: it.rarity, price: it.price, attackPower: it.attack, defense: it.defense, desc: it.desc }));

// Görevler (server.js QUESTS ile aynı id/target/reward).
const QUESTS = CONTENT.quests;

// 5 Boss Haritası ayarları (server.js ile aynı id/isimler).
// Görselleri değiştirmek için sadece bu dosya adlarındaki .png'leri
// kendi resimlerinle değiştir, kod tarafına dokunmana gerek yok:
//   boss_map1.png / boss1.png ... boss_map5.png / boss5.png
const BOSS_MAPS = CONTENT.bosses.filter(b => b.open).map(b => ({
  id: b.id, name: b.name, mapImageKey: 'map_' + b.id, bossImageKey: 'img_' + b.id, spawnX: b.spawnX || 1000, spawnY: b.spawnY || 500, color: b.color, scale: b.scale
}));
const BOSS_MAP_IDS = BOSS_MAPS.map(m => m.id);

// ---------------- YÜRÜNEBİLİR ALAN (sadece yollar) ----------------
// Bir haritaya kısıt eklemek için WALK_AREAS içine o haritanın id'sini
// yazman yeterli. Koordinatlar ORİJİNAL harita resminin piksel değerleridir
// (boss_map2.png = 1429x736). Oyun ekranına oranlanarak otomatik çevrilir,
// yani ekran boyutu değişse de doğru çalışır.
//   area    = karakterin ayaklarının basabileceği yol/zemin poligonu
//   blocked = yol içindeki engeller (çalı, kaya, fener, şeker bastonu)
// WALK_AREAS'ta olmayan haritalarda hiçbir kısıt yoktur.
// refW/refH = o haritanın orijinal resim boyutu.
// 'main' = lobi (maps.png), 'boss1' = boss_map.png, 'boss2' = boss_map2.png
const WALK_AREAS = {
  main: {
    refW: 1373, refH: 691,
    area: [
      [0,691],[0,540],[200,515],[240,475],[612,470],[612,425],[700,418],
      [735,430],[800,405],[880,402],[1000,412],[1090,445],[1090,548],
      [1373,548],[1373,691]
    ],
    blocked: []
  },
  boss1: {
    refW: 1439, refH: 720,
    area: [
      [0,720],[0,455],[180,448],[350,440],[650,432],[700,445],[760,500],
      [850,500],[940,492],[1130,492],[1200,472],[1439,472],[1439,720]
    ],
    blocked: []
  },
  boss2: {
    refW: 1429, refH: 736,
    area: [
      [0,736],[0,376],[230,398],[305,390],[305,290],[332,266],[420,244],
      [500,228],[545,222],[565,238],[690,240],[700,268],[800,272],[830,270],
      [830,332],[930,340],[958,366],[1210,366],[1290,372],[1429,372],[1429,736]
    ],
    blocked: [
      [[75,310],[185,310],[185,405],[80,405]],                                   // sol çalı
      [[605,395],[725,395],[730,490],[700,522],[630,520],[605,480]],             // orta çalı
      [[500,510],[615,510],[615,545],[500,545]],                                 // büyük kaya
      [[175,522],[252,522],[252,546],[175,546]],                                 // sol kaya
      [[1085,330],[1160,330],[1160,392],[1085,392]],                             // fener
      [[1145,300],[1195,300],[1195,432],[1148,432]],                             // şeker bastonu
      [[1175,340],[1290,340],[1295,466],[1175,470]]                              // sağ çalı
    ]
  },
  boss6: {
    refW: 1370, refH: 705,
    area: [
      [0,705],[0,530],[140,520],[185,490],[230,450],[330,450],[390,480],
      [470,490],[600,510],[680,530],[930,530],[960,520],[1180,525],
      [1250,560],[1310,600],[1370,600],[1370,705]
    ],
    blocked: [
      [[412,465],[442,465],[442,492],[412,492]],                                 // tabela
      [[920,578],[996,578],[996,614],[920,614]],                                 // büyük sivri kaya
      [[1030,572],[1098,572],[1098,600],[1030,600]],                             // küçük sivri kaya
      [[1245,615],[1320,585],[1370,545],[1370,668],[1245,668]]                   // sağ kayalar
    ]
  }
};

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function getWalkMapImage(mapId) {
  return mapId === 'main' ? mainMap : bossMapImages[mapId];
}

function hasWalkLimit(mapId) {
  return !!(WALK_AREAS[mapId] && getWalkMapImage(mapId));
}

// Oyun koordinatındaki (gx, gy) noktası yol üzerinde mi?
function isWalkableAt(mapId, gx, gy) {
  const cfg = WALK_AREAS[mapId];
  const img = getWalkMapImage(mapId);
  if (!cfg || !img) return true; // kısıt yoksa her yer serbest
  const left = img.x - img.displayWidth / 2;
  const top = img.y - img.displayHeight / 2;
  const ix = ((gx - left) / img.displayWidth) * cfg.refW;
  const iy = ((gy - top) / img.displayHeight) * cfg.refH;
  if (!pointInPolygon(ix, iy, cfg.area)) return false;
  for (const b of cfg.blocked) {
    if (pointInPolygon(ix, iy, b)) return false;
  }
  return true;
}

// Karakterin "ayak" noktası (sprite merkezinin biraz altı).
function getPlayerFeet(px, py) {
  const h = player ? player.displayHeight : 0;
  return { x: px, y: py + h / 2 - 4 };
}

function canPlayerStandAt(px, py) {
  const f = getPlayerFeet(px, py);
  return isWalkableAt(currentMap, f.x, f.y);
}

// Karakter yasak bölgedeyse (ışınlanma/yeniden doğma vb.) en yakın yola taşır.
function snapPlayerToWalkable() {
  if (canPlayerStandAt(player.x, player.y)) return false;
  for (let r = 6; r <= 700; r += 6) {
    for (let a = 0; a < 360; a += 15) {
      const nx = player.x + Math.cos(Phaser.Math.DegToRad(a)) * r;
      const ny = player.y + Math.sin(Phaser.Math.DegToRad(a)) * r;
      if (canPlayerStandAt(nx, ny)) {
        player.x = nx;
        player.y = ny;
        return true;
      }
    }
  }
  return false;
}

// Hedefe doğru yürütür ama yol dışına çıkacaksa engeller. Önüne engel çıkarsa
// durmak yerine kenar boyunca kayar (önce hedefe en yakın açıları dener), böylece
// karakter yol kenarlarında/engellerde "takılıp" kalmaz.
let slideSign = 1; // kenarda hangi yöne kaydığını hatırlar (sağ-sol titremeyi önler)
const SLIDE_ANGLES = [0.35, 0.7, 1.0, 1.3];
function movePlayerToward(scene, speed) {
  if (!hasWalkLimit(currentMap)) {
    scene.physics.moveTo(player, target.x, target.y, speed);
    return;
  }
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const base = Math.atan2(dy, dx);
  const L = 10; // ileriye bakma mesafesi (px)

  if (canPlayerStandAt(player.x + Math.cos(base) * L, player.y + Math.sin(base) * L)) {
    scene.physics.moveTo(player, target.x, target.y, speed);
    return;
  }
  for (let i = 0; i < SLIDE_ANGLES.length; i++) {
    for (let k = 0; k < 2; k++) {
      const sign = k === 0 ? slideSign : -slideSign;
      const ang = base + sign * SLIDE_ANGLES[i];
      const vx = Math.cos(ang), vy = Math.sin(ang);
      if (canPlayerStandAt(player.x + vx * L, player.y + vy * L)) {
        slideSign = sign;
        player.setVelocity(vx * speed, vy * speed);
        return;
      }
    }
  }
  player.setVelocity(0);
  target = null;
}

// Konum paketlerini saniyede ~20 kez gönderir (her karede göndermek sunucuyu
// yorup gecikme/geri sekme yaratıyordu). force=true: durma anı gibi kesin gönderimler.
let lastMoveEmitAt = 0;
function emitPlayerMove(force) {
  if (!socket || !player) return;
  const now = performance.now();
  if (!force && now - lastMoveEmitAt < 50) return;
  lastMoveEmitAt = now;
  socket.emit('move', { x: player.x, y: player.y });
}
let bossMapImages = {};   // mapId -> Phaser Image (harita görseli)
let bossDataMap = {};     // mapId -> son alınan boss verisi (health, vs.)

function preload() {
  // Yükleme ekranındaki yüzde: varlıklar %90'a kadar, kalan sunucu bağlantısı.
  this.load.on('progress', (v) => setLoadingProgress(Math.round(v * 90)));
  this.load.image('main_map', 'maps.png');
  // server.js'teki CONTENT içindeki harita, boss ve eşya görselleri
  CONTENT.bosses.forEach(b => {
    this.load.image('map_' + b.id, b.mapImage);
    this.load.image('img_' + b.id, b.bossImage);
    // Boss saldırı animasyonu kareleri (varsa)
    getBossAttackFrames(b).forEach((f, i) => this.load.image('batk_' + b.id + '_' + i, f));
  });
  for (const [id, it] of Object.entries(CONTENT.items)) {
    if (it.image) this.load.image('item_' + id, it.image);
  }

  // Tek karakter: c1/c2/c3 = kılıçsız yürüme efekti kareleri (c1 = duruş/idle).
  this.load.image('c1', 'c1.png');
  this.load.image('c2', 'c2.png');
  this.load.image('c3', 'c3.png');
  // csw1/csw2/csw3 = kılıç kuşanınca yürüme efekti kareleri (csw1 = duruş/idle).
  this.load.image('csw1', 'csw1.png');
  this.load.image('csw2', 'csw2.png');
  this.load.image('csw3', 'csw3.png');
  // csa1/csa2/csa3 = kılıçla vuruş (saldırı) efekti kareleri.
  this.load.image('csa1', 'csa1.png');
  this.load.image('csa2', 'csa2.png');
  this.load.image('csa3', 'csa3.png');
  // sw1 = mağaza/envanterdeki kılıç ikonu. 'sword' anahtarı da aynı görsele
  // bağlanır (eski kod bazı yerlerde hâlâ bu anahtarı kullanıyor).
  this.load.image('sw1', 'sw1.png');
  this.load.image('sword', 'sw1.png');

  // 2. karakter Kaelen: k = kılıçsız, ksw = kılıçlı yürüme, ksa = vuruş.
  ['k', 'ksw', 'ksa'].forEach(p => [1, 2, 3].forEach(i => this.load.image(p + i, p + i + '.png')));

  // 3. karakter RedCaos (okçu): rc1-rc4 = yürüme (rc1 duruş), rcw1 = yay hazırlığı, rcw2 = ok atış pozu.
  [1, 2, 3, 4].forEach(i => this.load.image('rc' + i, 'rc' + i + '.png'));
  [1, 2].forEach(i => this.load.image('rcw' + i, 'rcw' + i + '.png'));

  // MoonGhostCaos karakteri
  ['gbc', 'gbc1', 'gbc2', 'gbc3', 'gbca1', 'gbca2', 'gbca3'].forEach(k => this.load.image(k, k + '.png'));

  ['lcs1', 'lcs2', 'lcs3', 'lcsa1', 'lcsa2', 'lcsa3', 'lcsau', 'lcsau1'].forEach(k => this.load.image(k, k + '.png'));

  this.load.image('inventory_bg', 'inventory_bg.png');
  this.load.image('attackEffect', 'attack_effect.png');
  this.load.image('map_ui', 'map_ui.png');

  // 5 boss haritası + boss görseli. boss1/boss_map1 eski tek boss ile
  // aynı dosya adlarını kullanıyor (boss.png, boss_map.png) yani hiçbir
  // dosya kaybı olmuyor; boss2-5 için 4 yeni görsel çifti eklemen yeterli.
}

// Yeni görsel dosyası eklemeden (potion/yüzük/tılsım gibi) eşyalar için basit
// ikonlar üretir. Sadece bir kere çalışır (texture zaten varsa atlar).
function generateIconTextures(scene) {
  const make = (key, size, drawFn) => {
    if (scene.textures.exists(key)) return;
    const g = scene.add.graphics();
    drawFn(g, size);
    g.generateTexture(key, size, size);
    g.destroy();
  };
  make('icon_potion', 32, (g, s) => {
    g.fillStyle(0xffffff, 1);
    g.fillRoundedRect(s * 0.32, s * 0.12, s * 0.36, s * 0.22, 3);
    g.fillStyle(0xff4444, 1);
    g.fillRoundedRect(s * 0.18, s * 0.38, s * 0.64, s * 0.5, 6);
    g.lineStyle(2, 0x220000, 1);
    g.strokeRoundedRect(s * 0.18, s * 0.38, s * 0.64, s * 0.5, 6);
    // Cam parlaması: sol üstte hafif beyaz şerit
    g.fillStyle(0xffffff, 0.35);
    g.fillRoundedRect(s * 0.24, s * 0.44, s * 0.1, s * 0.3, 3);
  });
  make('icon_ring', 32, (g, s) => {
    g.lineStyle(4, 0xffd700, 1);
    g.strokeCircle(s / 2, s * 0.58, s * 0.28);
    g.lineStyle(1.5, 0xfff2a8, 0.8);
    g.strokeCircle(s / 2, s * 0.58, s * 0.2);
    g.fillStyle(0x66ccff, 1);
    g.fillCircle(s / 2, s * 0.24, s * 0.1);
    g.fillStyle(0xffffff, 0.6);
    g.fillCircle(s / 2 - s * 0.03, s * 0.21, s * 0.03);
  });
  make('icon_amulet', 32, (g, s) => {
    g.lineStyle(3, 0xcccccc, 1);
    g.strokeCircle(s / 2, s * 0.26, s * 0.12);
    g.fillStyle(0x66ccff, 1);
    g.fillTriangle(s * 0.5, s * 0.32, s * 0.28, s * 0.86, s * 0.72, s * 0.86);
    g.lineStyle(1.5, 0x224466, 1);
    g.strokeTriangle(s * 0.5, s * 0.32, s * 0.28, s * 0.86, s * 0.72, s * 0.86);
    g.fillStyle(0xffffff, 0.5);
    g.fillTriangle(s * 0.5, s * 0.4, s * 0.42, s * 0.66, s * 0.5, s * 0.66);
  });
  // Skill "fırlatma" (projectile) için GEÇİCİ görsel — parlayan bir top.
  // Gerçek PNG'lerini eklediğinde SKILL_PROJECTILE_TEXTURE sabitini kendi
  // texture key'inle değiştirmen yeterli, geri kalan sistem aynı kalır.
  make(SKILL_PROJECTILE_TEXTURE, 24, (g, s) => {
    g.fillStyle(0xffffff, 0.35);
    g.fillCircle(s / 2, s / 2, s / 2);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(s / 2, s / 2, s * 0.28);
  });
}

function isAnyPanelOpen() {
  return inventoryOpen || !!mapContainer || !!shopContainer || !!questsContainer || !!infoContainer || !!escMenuContainer;
}

function closeAllPanels() {
  closeEscMenu();
  closeInventory();
  closeMap();
  closeShop();
  closeQuests();
  closeInfoPopup();
}

function create() {
  generateIconTextures(this);
  token = localStorage.getItem('token');
  const x = parseInt(localStorage.getItem('x')) || GAME_WIDTH / 2;
  const y = parseInt(localStorage.getItem('y')) || GAME_HEIGHT / 2;
  gold = parseInt(localStorage.getItem('gold')) || 0;
  playerLevel = parseInt(localStorage.getItem('level')) || 1;
  bossKills = parseInt(localStorage.getItem('bossKills')) || 0;
  try { equippedItems = Object.assign({ weapon: null, armor: null, accessory: null }, JSON.parse(localStorage.getItem('equipped')) || {}); } catch (e) { equippedItems = { weapon: null, armor: null, accessory: null }; }
  if (equippedItems.character !== 'moonghostcaos') equippedItems.character = 'redcaos'; // varsayılan karakter RedCaos

  if (!token) {
    window.location.href = '/';
    return;
  }

  socket = io({ query: { server: SELECTED_SERVER_ID || 'oda1' } });

  // Bağlantı durumu: kopunca / yeniden bağlanırken yükleme ekranı göster.
  let wasDisconnected = false;
  socket.on('connect', () => {
    if (!loadingInitialDone) setLoadingProgress(95); // ilk giriş: oyuncu verisi bekleniyor
    if (wasDisconnected) { wasDisconnected = false; hideLoadingScreen(); }
  });
  socket.on('disconnect', () => {
    if (leavingGame) return;
    wasDisconnected = true;
    showLoadingScreen('Bağlantı koptu, yeniden bağlanılıyor', { indeterminate: true });
  });
  // Hesap başka yerde açıksa sunucu girişi reddeder
  socket.on('alreadyLoggedIn', () => {
    leavingGame = true;
    alert('Bu hesap şu anda başka bir yerde açık. Önce oradan çıkış yap.');
    window.location.href = '/';
  });
  socket.on('connect_error', () => {
    if (loadingInitialDone) showLoadingScreen('Sunucuya bağlanılıyor', { indeterminate: true });
  });

  mainMap = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'main_map').setVisible(true);
  coverImage(mainMap, GAME_WIDTH, GAME_HEIGHT);
  BOSS_MAPS.forEach(cfg => {
    bossMapImages[cfg.id] = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, cfg.mapImageKey).setVisible(false);
    coverImage(bossMapImages[cfg.id], GAME_WIDTH, GAME_HEIGHT);
  });

  checkRedCaosTextures(this); // RedCaos görselleri var mı? (karakter sprite'ından ÖNCE bilinmeli)
  buildMoonGhostTextures(this);
  buildLightCaos(this);
  player = this.physics.add.sprite(x, y, getCharacterTexture(equippedItems));
  player.setCollideWorldBounds(true);
  player.setScale(1);

  // Karakter animasyonları: kılıçsız yürüme (c1/c2/c3), kılıçlı yürüme
  // (csw1/csw2/csw3) ve kılıçla vuruş (csa1/csa2/csa3, bir kere oynar).
  createCharacterAnims(this);

  // Eski "yüzen kılıç" sprite'ı artık görsel olarak kullanılmıyor (kılıç
  // artık karakterin kendi animasyon karelerinde gösteriliyor), ama diğer
  // kodun bu değişkene referans veren yerlerinin bozulmaması için nesne
  // olarak tutuluyor — applyWeaponVisual() onu her zaman gizli tutar.
  swordSprite = this.add.sprite(x + (playerDirection === 'right' ? 20 : -20), y, 'sword').setVisible(false);
  swordSprite.setScale(playerDirection === 'right' ? 1 : -1);
  swordSprite.setDepth(2);
  applyWeaponVisual(swordSprite, equippedItems);

  const playerHeight = player.displayHeight;
  playerNameText = this.add.text(x, y - playerHeight / 2 - 28, '', {
    fontSize: '14px', color: '#FFD700', fontStyle: 'bold',
    stroke: '#000000', strokeThickness: 3
  }).setOrigin(0.5).setDepth(3);
  healthBar = this.add.rectangle(x, y - playerHeight / 2 - 12, 52, 7, 0xff0000).setDepth(3);
  player.setDepth(1);

  playerProfile = createPlayerProfile(this, GAME_WIDTH - PROFILE_W / 2 - 14, PROFILE_H / 2 + 14, '');
  playerProfile.setVisible(false);
  positionProfileTopLeft();

  bottomHud = createBottomHud(this);
  bottomHud.setVisible(false);

  sideMenuContainer = createSideMenu(this);
  positionSideMenu(GAME_WIDTH);
  sideMenuContainer.setVisible(false);

  healthText = this.add.text(10, 10, `Can: ${health}`, { fontSize: '20px', color: '#ffffff' }).setVisible(false);

  skillBarContainer = createSkillBar(this);

  cursors = this.input.keyboard.createCursorKeys();
  wasdKeys = this.input.keyboard.addKeys('W,A,S,D', false);
  // createCursorKeys() SPACE tuşunu da otomatik olarak "capture" eder — yani
  // Phaser tarayıcının varsayılan davranışını (input kutusuna boşluk yazmak
  // dahil) SESSİZCE engeller, chat kutusu odakta olsa bile. cursors zaten
  // hareket için kullanılmıyor (tıklayarak hareket sistemi var), o yüzden bu
  // capture'ı kaldırıyoruz — asıl "chat'te boşluk çalışmıyor" sorununun kök
  // nedeni buydu.
  this.input.keyboard.removeCapture('SPACE');

  // M tuşuna basınca harita açılması
  this.input.keyboard.on('keydown-M', () => {
    if (!isDead && !isChatFocused) {
      if (mapContainer) {
        closeMap();
      } else if (!isAnyPanelOpen()) {
        openMap(this);
      }
    }
  });

  // ESC: menü (profil, sunucular, güvenli çıkış). Açık panel varsa önce onu kapatır.
  this.input.keyboard.on('keydown-ESC', () => {
    if (isChatFocused || escBusy) return;
    if (escMenuContainer) { closeEscMenu(); return; }
    if (isAnyPanelOpen()) { closeAllPanels(); return; }
    openEscMenu(this);
  });

  this.input.keyboard.on('keydown-E', () => {
    if (!isDead && !isChatFocused) {
      if (inventoryOpen) {
        closeInventory();
      } else if (!isAnyPanelOpen()) {
        openInventory(this, inventoryItems, equippedItems);
      }
    }
  });

  // 1-5 tuşları: skill çubuğundaki 5 skilli kullan (AQW tarzı savaş)
  SKILLS.forEach((skill, index) => {
    this.input.keyboard.on(`keydown-${skill.keyName}`, () => {
      useSkill(this, index);
    });
  });

  // Ekran boyutu değiştiğinde (döndürme, tarayıcı yeniden boyutlandırma vb.)
  // arayüzü ve haritayı yeniden konumlandırarak görüntünün bozulmasını engeller.
  this.scale.on('resize', (gameSize) => {
    handleResize(this, gameSize.width, gameSize.height);
  });
  handleResize(this, GAME_WIDTH, GAME_HEIGHT); // ilk açılışta dünya sınırlarını/kamerayı garantiye al

  this.input.on('pointerdown', (pointer, currentlyOver) => {
    if (currentlyOver.length) return; // arayüz butonuna tıklandı
    closeSocial();
    if (player && !isDead) {
      if (!isAnyPanelOpen()) {
        // Başka oyuncuya tıklandıysa yürüme, menüyü aç
        if (openBossAt(pointer)) return;
        if (openPlayerMenuAt(pointer)) return;
        if (window.JOYSTICK_ON) return; // joystick modunda hareket joystick'ten
        target = { x: pointer.x, y: pointer.y };
        if (target.x > player.x) {
          playerDirection = 'right';
          player.scaleX = 1;
          swordSprite.x = player.x + 20;
          swordSprite.scaleX = 1;
        } else if (target.x < player.x) {
          playerDirection = 'left';
          player.scaleX = -1;
          swordSprite.x = player.x - 20;
          swordSprite.scaleX = -1;
        }
      }
    }
  });

  // Boşluk tuşu ile kılıç saldırısı SADECE sohbet kutusu boşta iken çalışır.
  // Phaser varsayılan olarak SPACE tuşunu "capture" edip tarayıcının kendi
  // davranışını (input kutusuna boşluk yazma dahil) engeller; bu yüzden
  // sohbete odaklanınca bu capture'ı geçici olarak kapatıyoruz (aşağıda).
  this.input.keyboard.on('keydown-SIX', () => useSkill(this, 5)); // sadece 6 skilli karakterde çalışır

  this.input.keyboard.on('keydown-SPACE', () => {
    if (isChatFocused) return;
    useSkill(this, 0);
  });

  const chatInput = document.getElementById('chat-input');
  const chatMessagesPanel = document.getElementById('chat-messages');
  if (chatMessagesPanel) chatMessagesPanel.innerHTML = '';

  if (chatInput) {
    // EN ÖNEMLİSİ: keydown olayını input kutusunun kendisinde durdurup
    // (stopPropagation) Phaser'ın window'a bağlı global klavye dinleyicisine
    // hiç ulaşmasını engelliyoruz. Böylece Phaser'ın SPACE tuşu için yaptığı
    // "capture" (tarayıcı varsayılanını engelleme) hiç devreye girmiyor ve
    // boşluk tuşu input kutusuna her zaman normal şekilde yazılabiliyor.
    // Bu, sadece keyboard.enabled'ı kapatmaktan daha güvenilir bir çözüm.
    chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') chatInput.blur(); // ESC ile de sohbetten çıkılır
    });
    chatInput.addEventListener('focus', () => {
      isChatFocused = true;
      if (this.input && this.input.keyboard) this.input.keyboard.enabled = false;
    });
    chatInput.addEventListener('blur', () => {
      isChatFocused = false;
      if (this.input && this.input.keyboard) this.input.keyboard.enabled = true;
    });
    chatInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        let msg = chatInput.value.trim();
        if (!msg) return;
        if (msg.length > 150) msg = msg.slice(0, 150);
        const now = Date.now();
        if (now - lastChatAt < 5000) {
          showToast(this, '5 saniyede bir mesaj gönderebilirsin.');
          return;
        }
        lastChatAt = now;
        socket.emit('chatMessage', msg);
        chatInput.value = '';
        chatInput.blur(); // Mesaj gidince imleç sohbetten çıksın, karakter hemen kontrol edilebilsin
      }
    });
  }

  socket.emit('join', { token });
  initSocial(this);
  initChatDock(this);
  initDropAndSound(this);

  socket.on('currentPlayers', (players) => {
    finishInitialLoading();
    Object.keys(otherPlayers).forEach(id => removeOtherPlayer(id));
    Object.keys(players).forEach((id) => {
      if (id === socket.id) {
        playerNameText.setText(players[id].username);
        gold = players[id].gold;
        playerLevel = players[id].level;
        playerXp = players[id].xp || 0;
        playerXpMax = players[id].xpMax || 100;
        maxLevel = players[id].maxLevel || 100;
        bossKills = players[id].bossKills;
        totalBossKills = players[id].totalBossKills || 0;
        claimedQuests = players[id].claimedQuests || [];
        pvpEnabled = players[id].pvpEnabled || false;
        inventoryItems = players[id].inventory;
        equippedItems = players[id].equipped;
        applyWeaponVisual(swordSprite, equippedItems);
        updatePlayerCharacter();
        updatePlayerDefense();
        updatePlayerProfile(playerProfile, players[id].username, players[id].health, players[id].gold, equippedItems, playerLevel, bossKills);
        playerProfile.setVisible(true);
        updateXpBar();
        bottomHud.setVisible(true);
        sideMenuContainer.setVisible(true);
        updatePvpButtonLabel();
        playerDirection = players[id].direction;
        player.scaleX = playerDirection === 'right' ? 1 : -1;
        swordSprite.x = player.x + (playerDirection === 'right' ? 20 : -20);
        swordSprite.scaleX = playerDirection === 'right' ? 1 : -1;
        currentMap = players[id].currentMap;
      } else if (players[id].currentMap === currentMap) {
        addOtherPlayer(this, id, players[id]);
      }
    });
  });

  socket.on('newPlayer', (data) => {
    if (data.id !== socket.id && data.currentMap === currentMap) {
      addOtherPlayer(this, data.id, data);
    }
  });

  socket.on('playerMoved', (data) => {
    if (otherPlayers[data.id] && data.currentMap === currentMap) {
      const otherPlayer = otherPlayers[data.id];
      otherPlayer.setPosition(data.x, data.y);
      const playerHeight = otherPlayer.displayHeight;
      if (otherPlayersNames[data.id]) {
        otherPlayersNames[data.id].setPosition(data.x, data.y - playerHeight / 2 - 28);
      }
      if (otherPlayersHealthBars[data.id]) {
        const hb = otherPlayersHealthBars[data.id];
        const hy = data.y - playerHeight / 2 - 12;
        if (hb.barBg) hb.barBg.setPosition(data.x, hy);
        if (hb.barFill) hb.barFill.setPosition(data.x - 26, hy);
        if (hb.hpText) hb.hpText.setPosition(data.x, hy);
      }
      if (chatMessages[data.id]) {
        chatMessages[data.id].setPosition(data.x, data.y - playerHeight / 2 - 56);
      }
      otherPlayer.scaleX = data.direction === 'right' ? 1 : -1;
      otherPlayer.direction = data.direction;

      // Bir hareket paketi geldiğinde kısa süreliğine yürüme animasyonunu
      // oynat; ardı arkasına paket gelmezse (durduysa) duruş karesine dön.
      const walkKey = getWalkAnimKey(otherPlayer.equipped);
      if (!otherPlayer.anims.isPlaying || !otherPlayer.anims.currentAnim || otherPlayer.anims.currentAnim.key !== walkKey) {
        otherPlayer.anims.play(walkKey, true);
      }
      if (otherPlayer.idleTimer) otherPlayer.idleTimer.remove(false);
      otherPlayer.idleTimer = this.time.delayedCall(220, () => {
        if (otherPlayer && otherPlayer.anims) {
          otherPlayer.anims.stop();
          otherPlayer.setTexture(getCharacterTexture(otherPlayer.equipped));
        }
      });
    }
  });

  socket.on('playerHealthUpdate', (data) => {
    if (data.id === socket.id) {
      health = data.health;
      healthText.setText(`Can: ${health}`);
      healthBar.width = 50 * (health / 100);
      setProfileHealth(playerProfile, health);
    } else if (otherPlayers[data.id]) {
      otherPlayers[data.id].health = data.health;
      const hb = otherPlayersHealthBars[data.id];
      if (hb) {
        const hp = Math.max(0, data.health);
        if (hb.barFill) hb.barFill.width = 52 * (hp / 100);
        if (hb.hpText) hb.hpText.setText(`${Math.round(hp)}`);
      }
    }
  });

  socket.on('goldUpdate', (data) => {
    if (data.id === socket.id) {
      gold = data.gold;
      setHudGold(gold);
      localStorage.setItem('gold', gold);
      if (shopContainer) refreshShopPanel();
    }
  });

  socket.on('levelUp', (data) => {
    if (otherPlayers[data.id]) otherPlayers[data.id].level = data.level;
    if (data.id === socket.id) {
      playerLevel = data.level;
      playerProfile.getByName('levelBadgeText').setText(`${playerLevel}`);
      localStorage.setItem('level', playerLevel);
      showToast(this, `Seviye atladın! Lv ${playerLevel}`);
      if (player && !isDead) {
        fxRing(this, player.x, player.y, 0xffd700, 70, 600);
        fxBurst(this, player.x, player.y, 0xffd700, 24, 90, 8);
      }
    }
  });

  socket.on('xpUpdate', (data) => {
    playerLevel = data.level;
    playerXp = data.xp;
    playerXpMax = data.xpMax;
    maxLevel = data.maxLevel || maxLevel;
    playerProfile.getByName('levelBadgeText').setText(`${playerLevel}`);
    localStorage.setItem('level', playerLevel);
    updateXpBar();
    if (data.gained > 0) showXpGain(this, data.gained);
  });

  socket.on('bossKillsUpdate', (data) => {
    if (data.id === socket.id) {
      bossKills = data.bossKills;
      setProfileBossKills(playerProfile, bossKills);
      localStorage.setItem('bossKills', bossKills);
    }
  });

  socket.on('itemEquipped', (data) => {
    if (data.id === socket.id) {
      equippedItems = data.equipped;
      updatePlayerCharacter();
      updatePlayerDefense();
      updatePlayerProfile(playerProfile, playerNameText.text, health, gold, equippedItems, playerLevel, bossKills);
      applyWeaponVisual(swordSprite, equippedItems);
      localStorage.setItem('equipped', JSON.stringify(equippedItems));
      if (inventoryOpen) refreshInventoryPanel();
    } else if (otherPlayers[data.id] && otherPlayers[data.id].currentMap === currentMap) {
      otherPlayers[data.id].equipped = data.equipped;
      otherPlayers[data.id].setTexture(getCharacterTexture(data.equipped));
      if (otherPlayers[data.id].swordSprite) {
        applyWeaponVisual(otherPlayers[data.id].swordSprite, data.equipped);
        otherPlayers[data.id].swordSprite.setPosition(
          otherPlayers[data.id].x + (otherPlayers[data.id].direction === 'right' ? 20 : -20),
          otherPlayers[data.id].y
        );
        otherPlayers[data.id].swordSprite.setScale(otherPlayers[data.id].direction === 'right' ? 1 : -1);
      }
    }
  });

  socket.on('itemUnequipped', (data) => {
    if (data.id === socket.id) {
      equippedItems = data.equipped;
      updatePlayerCharacter();
      updatePlayerDefense();
      updatePlayerProfile(playerProfile, playerNameText.text, health, gold, equippedItems, playerLevel, bossKills);
      applyWeaponVisual(swordSprite, equippedItems);
      localStorage.setItem('equipped', JSON.stringify(equippedItems));
      if (inventoryOpen) refreshInventoryPanel();
    } else if (otherPlayers[data.id] && otherPlayers[data.id].currentMap === currentMap) {
      otherPlayers[data.id].equipped = data.equipped;
      otherPlayers[data.id].setTexture(getCharacterTexture(data.equipped));
      if (otherPlayers[data.id].swordSprite) {
        applyWeaponVisual(otherPlayers[data.id].swordSprite, data.equipped);
        otherPlayers[data.id].swordSprite.setPosition(
          otherPlayers[data.id].x + (otherPlayers[data.id].direction === 'right' ? 20 : -20),
          otherPlayers[data.id].y
        );
        otherPlayers[data.id].swordSprite.setScale(otherPlayers[data.id].direction === 'right' ? 1 : -1);
      }
    }
  });

  socket.on('inventoryUpdate', (inventory) => {
    inventoryItems = inventory;
    if (inventoryOpen) refreshInventoryPanel();
    if (shopContainer) refreshShopPanel();
  });

  socket.on('questsUpdate', (data) => {
    totalBossKills = data.totalBossKills;
    claimedQuests = data.claimedQuests;
    if (questsContainer) refreshQuestsPanel();
  });

  socket.on('pvpUpdate', (enabled) => {
    pvpEnabled = enabled;
    updatePvpButtonLabel();
  });

  // Yönetici duyurusu: ekranın üstünde 8 saniye kalır
  socket.on('announcement', (text) => {
    const box = document.createElement('div');
    box.textContent = '📢 ' + text;
    box.style.cssText = 'position:fixed;top:12%;left:50%;transform:translateX(-50%);z-index:99999;max-width:80%;' +
      'padding:12px 22px;background:#3a0a10ee;color:#ffe9a8;border:2px solid #ffc857;border-radius:8px;font:bold 18px sans-serif;text-align:center';
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 8000);
  });

  socket.on('kicked', (reason) => {
    leavingGame = true;
    alert(reason);
    window.location.href = '/';
  });

  setupClanTrade(this);
  socket.on('notice', (message) => {
    showToast(this, message);
  });

  socket.on('attackDamage', (data) => {
    showDamageText(this, data.targetId, data.damage, data.x, data.y);
    if (otherPlayers[data.targetId]) {
      const targetPlayer = otherPlayers[data.targetId];
      if (targetPlayer.swordSprite && targetPlayer.swordSprite.visible) {
        playSwordSwingTween(this, targetPlayer.swordSprite);
      }
    }
  });

  // Başka bir oyuncunun saldırı animasyonu — hedefine isabet etsin etmesin,
  // hatta boşa sallamış bile olsa gelir. Sadece görsel; can/hasar zaten
  // 'attackDamage', 'bossHealthUpdate', 'playerHealthUpdate' gibi mevcut
  // event'lerle ayrıca yönetiliyor, buraya hiç dokunulmadı.
  socket.on('playerAttacked', (data) => {
    if (data.id === socket.id) return;
    const otherPlayer = otherPlayers[data.id];
    if (otherPlayer && data.currentMap === currentMap) {
      playOtherPlayerSwing(this, otherPlayer, data.skillId);
      fxCast(this, data.skillId, otherPlayer.x, otherPlayer.y);
      if (data.skillId > 40) castLightCaosRemote(this, otherPlayer, data);
      else if (data.skillId > 20) castRedCaosRemote(this, otherPlayer, data);
      if (data.skillId > 30 && data.skillId < 40) castMoonGhostRemote(this, otherPlayer, data);
    }
  });

  socket.on('bossHealthUpdate', (data) => {
    if (boss && currentMap === data.mapId) {
      boss.health = data.health;
      if (bossHealthText) bossHealthText.setText(`${boss.health} / ${boss.maxHealth}`);
      if (bossHealthBar) {
        const ratio = Math.max(0, boss.health / boss.maxHealth);
        bossHealthBar.width = bossHealthBar.__barW * ratio;
      }
      showDamageText(this, 'boss', data.damage, data.x, data.y);
      boss.lastDamagedAt = this.time.now;
      boss.setTint(0xff9999);
      this.time.delayedCall(110, () => { if (boss && boss.active) boss.clearTint(); });
    }
    bossDataMap[data.mapId] = { ...(bossDataMap[data.mapId] || {}), health: data.health };
  });

  // Sunucu hareketi kabul etmezse karakteri doğru yere geri al
  socket.on('moveRejected', (pos) => {
    if (!player) return;
    // Küçük sapmalarda (paket gecikmesi) karakteri geri çekme: takılma hissi yaratıyordu.
    if (Phaser.Math.Distance.Between(player.x, player.y, pos.x, pos.y) < 140) return;
    target = null;
    player.setVelocity(0);
    player.setPosition(pos.x, pos.y);
    const h = player.displayHeight;
    healthBar.setPosition(pos.x, pos.y - h / 2 - 12);
    playerNameText.setPosition(pos.x, pos.y - h / 2 - 28);
  });

  socket.on('pvpList', (ids) => { pvpIds = ids; });

  // Sunucu listesi sayıları değişince (biri girdi/çıktı) ESC menüsü canlı güncellenir
  socket.on('serverRoomCounts', (data) => {
    escRooms = data;
    if (escMenuContainer) updateEscMenu();
  });

  socket.on('bossWarning', (zone) => {
    if (currentMap !== zone.mapId) return;
    showBossWarning(this, zone);
    playBossAttackAnim(this, zone.x, zone.y, zone.ms);
  });

  socket.on('bossAttack', (data) => {
    if (data.targetId === socket.id) {
      showDamageText(this, socket.id, data.damage, data.x, data.y);
      showAttackEffect(this, data.x, data.y);
    }
    // Tek hedefe yakın vuruş: boss kısa saldırı animasyonunu oynar
    if (data.melee && (!data.mapId || data.mapId === currentMap)) playBossAttackAnim(this, data.x, data.y, 450);
  });

  socket.on('bossSpawned', (data) => {
    // data = { mapId, boss: { x, y, health, maxHealth, alive, ... } }
    bossDataMap[data.mapId] = data.boss;
    if (currentMap === data.mapId) {
      destroyBossSprite();
      createBossSprite(this, data.mapId, data.boss);
    }
  });

  socket.on('bossDied', (data) => {
    if (currentMap === data.mapId) {
      destroyBossSprite();
    }
  });

  socket.on('playerDied', (id) => {
    removeOtherPlayer(id);
  });

  socket.on('updateHealth', (newHealth) => {
    health = newHealth;
    healthText.setText(`Can: ${health}`);
    healthBar.width = 50 * (health / 100);
    setProfileHealth(playerProfile, health);
  });

  socket.on('dead', () => {
    handlePlayerDeath(this, token);
  });

  socket.on('playerDisconnected', (id) => {
    removeOtherPlayer(id);
  });

  socket.on('chatMessage', (data) => {
    // Sadece aynı haritadaki oyuncuların mesajlarını göster (başka haritadakiler görünmesin).
    if (data && data.id && data.id !== socket.id) {
      const sameMap = (data.currentMap !== undefined && data.currentMap !== null)
        ? data.currentMap === currentMap
        : !!otherPlayers[data.id];
      if (!sameMap) return;
    }
    const chatMessagesPanel = document.getElementById('chat-messages');
    if (chatMessagesPanel) {
      const messageDiv = document.createElement('div');
      messageDiv.className = 'chat-line';
      const userSpan = document.createElement('span');
      userSpan.className = 'chat-user';
      userSpan.textContent = data.username + ':';
      const textSpan = document.createElement('span');
      textSpan.className = 'chat-text';
      textSpan.textContent = ' ' + data.message;
      messageDiv.appendChild(userSpan);
      messageDiv.appendChild(textSpan);
      chatMessagesPanel.appendChild(messageDiv);
      chatMessagesPanel.scrollTop = chatMessagesPanel.scrollHeight;
    }
    showChatMessage(this, data.id, data.message, data.x, data.y);
  });
}

// Kılıç kuşanılıp kuşanılmadığına göre karakterin duruş (idle) texture'ı.
// Karakter önekleri: varsayılan 'c' (c1, csw1, csa1), Kaelen 'k' (k1, ksw1, ksa1).
function getCharacterPrefix(equipped) {
  if (isLightCaos(equipped)) return 'lc';
  if (isMoonGhost(equipped)) return 'mg';
  if (isRedCaos(equipped)) return 'rc';
  return (equipped && equipped.character === 'kaelen') ? 'k' : 'c';
}

function getCharacterTexture(equipped) {
  if (isLightCaos(equipped)) return 'lc_lcs1';
  if (isMoonGhost(equipped)) return 'mg_idle';
  // RedCaos'un yayı görselin içinde: silah kuşanmaya gerek yok, hep rc1.
  if (isRedCaos(equipped)) return 'rc1';
  return getCharacterPrefix(equipped) + ((equipped && equipped.weapon) ? 'sw1' : '1');
}

// Kılıç kuşanılıp kuşanılmadığına göre hangi yürüme animasyonunun
// oynatılacağını döndürür.
function getWalkAnimKey(equipped) {
  if (isLightCaos(equipped)) return 'lc_walk';
  if (isMoonGhost(equipped)) return 'mg_walk';
  if (isRedCaos(equipped)) return 'rc_walk';
  const p = getCharacterPrefix(equipped);
  return p + ((equipped && equipped.weapon) ? '_walk_sword' : '_walk_plain');
}

function getAttackAnimKey(equipped, skillId) {
  if (isLightCaos(equipped)) return skillId >= 45 ? 'lc_ulti' : 'lc_attack';
  if (isMoonGhost(equipped)) return 'mg_attack';
  if (isRedCaos(equipped)) return 'rc_attack';
  return getCharacterPrefix(equipped) + '_attack_sword';
}

// RedCaos PNG'leri yüklendi mi kontrol eder; eksikse oyun donmasın diye eski karaktere düşer.
function checkRedCaosTextures(scene) {
  const rcNeeded = ['rc1', 'rc2', 'rc3', 'rc4', 'rcw1', 'rcw2'];
  const rcMissing = rcNeeded.filter(k => !scene.textures.exists(k) || scene.textures.get(k).key === '__MISSING');
  rcTexturesReady = rcMissing.length === 0;
  if (!rcTexturesReady) {
    console.warn('RedCaos görselleri yüklenemedi (server.js ile aynı klasörde olmalı): ' + rcMissing.join(', '));
    if (equippedItems && equippedItems.character === 'redcaos') {
      scene.time.delayedCall(1500, () => showToast(scene, 'RedCaos görselleri bulunamadı: ' + rcMissing.join(', ')));
    }
  }
}

// İki karakterin yürüme ve vuruş animasyonlarını bir kere oluşturur.
function createCharacterAnims(scene) {
  ['c', 'k'].forEach(p => {
    if (scene.anims.exists(p + '_walk_plain')) return;
    const frames = (base, order) => order.map(i => ({ key: base + i }));
    scene.anims.create({ key: p + '_walk_plain', frames: frames(p, [1, 2, 3, 2]), frameRate: 6, repeat: -1 });
    scene.anims.create({ key: p + '_walk_sword', frames: frames(p + 'sw', [1, 2, 3, 2]), frameRate: 6, repeat: -1 });
    scene.anims.create({ key: p + '_attack_sword', frames: frames(p + 'sa', [1, 2, 3]), frameRate: 10, repeat: 0 });
  });
  // RedCaos: yürüme (rc1-rc4) + okçu saldırısı (rcw1 = hazırlık, rcw2 = yayı çek/bırak)
  checkRedCaosTextures(scene);
  if (rcTexturesReady && !scene.anims.exists('rc_walk')) {
    scene.anims.create({ key: 'rc_walk', frames: [1, 2, 3, 4].map(i => ({ key: 'rc' + i })), frameRate: 7, repeat: -1 });
    scene.anims.create({
      key: 'rc_attack',
      frames: [{ key: 'rcw1', duration: 60 }, { key: 'rcw2', duration: 230 }],
      frameRate: 9, repeat: 0
    });
  }
}

// Eski "yüzen kılıç" sprite sistemi artık kullanılmıyor — kılıç görseli
// karakterin kendi animasyon karelerinde (csw1-3 / csa1-3) gösteriliyor.
// Bu fonksiyon geriye dönük uyumluluk için duruyor ama sprite'ı her zaman
// gizli tutuyor.
function applyWeaponVisual(sprite) {
  if (!sprite) return;
  sprite.setVisible(false);
}

// Hangi boss haritasında olursak olalım (boss1..boss5) doğru görseli ve
// can barını oluşturan genel fonksiyon. mapId = 'boss1'..'boss5'.
function createBossSprite(scene, mapId, data) {
  const cfg = BOSS_MAPS.find(m => m.id === mapId);
  if (!cfg || !data) return;
  boss = scene.physics.add.sprite(data.x, data.y, cfg.bossImageKey).setScale(cfg.scale || 1.5);
  boss.setCollideWorldBounds(true);
  boss.health = data.health;
  boss.maxHealth = data.maxHealth || data.health;
  boss.alive = data.alive;
  boss.setDepth(1);
  boss.info = data;                 // seviye, saldırı gücü, ödül vs. (profil için)
  boss.idleKey = cfg.bossImageKey;  // saldırı bitince dönülecek kare
  boss.baseScale = cfg.scale || 1.5;
  boss.atkSeq = 0;
  // Boss arka planda kaybolmasın diye arkasında ışık
  bossGlow = fxDot(scene, data.x, data.y, cfg.scale ? cfg.color : 0xffeebb, cfg.scale ? 330 : 210, 0.9).setAlpha(0.4);
  scene.tweens.add({ targets: bossGlow, alpha: 0.65, duration: 900, yoyo: true, repeat: -1 });

  // Boss can barı: isim + arkaplan çubuğu + dolu çubuk + sayısal can, hepsi
  // belirgin renk/kontur ile (oyuncu can çubuklarıyla aynı okunabilir stil).
  const barW = 140, barH = 10;
  const barY = cfg.scale ? data.y - boss.displayHeight / 2 - 4 : data.y - 56;
  // Hayalet bosslar havada süzülür (sadece görsel, konum değişmez)
  if (cfg.scale) {
    const ghost = boss;
    const bob = scene.tweens.addCounter({
      from: 0, to: Math.PI * 2, duration: 2600, repeat: -1,
      onUpdate: tw => {
        if (!ghost.active) { bob.remove(); return; }
        ghost.displayOriginY = ghost.height / 2 + Math.sin(tw.getValue()) * 9 / ghost.scaleY;
      }
    });
  }
  bossNameText = scene.add.text(data.x, barY - 16, cfg.name, {
    fontSize: '16px', color: '#FFD700', fontStyle: 'bold',
    stroke: '#000000', strokeThickness: 4
  }).setOrigin(0.5).setDepth(2);
  bossHealthBarBg = scene.add.rectangle(data.x, barY, barW + 4, barH + 4, 0x000000, 0.75).setOrigin(0.5).setDepth(2);
  bossHealthBarBorder = scene.add.graphics().setDepth(2);
  bossHealthBarBorder.lineStyle(2, 0xff5555, 1);
  bossHealthBarBorder.strokeRect(data.x - barW / 2 - 2, barY - barH / 2 - 2, barW + 4, barH + 4);
  bossHealthBar = scene.add.rectangle(data.x - barW / 2, barY, barW * (boss.health / boss.maxHealth), barH, 0xff2222).setOrigin(0, 0.5).setDepth(3);
  bossHealthBar.__barW = barW;
  bossHealthBar.__barX = data.x - barW / 2;
  bossHealthText = scene.add.text(data.x, barY, `${boss.health} / ${boss.maxHealth}`, {
    fontSize: '11px', color: '#ffffff', fontStyle: 'bold',
    stroke: '#000000', strokeThickness: 3
  }).setOrigin(0.5).setDepth(4);
  createLootBadge(scene, mapId, data.x, Math.min(data.y + boss.displayHeight / 2 + 20, GAME_HEIGHT - 96));
}

function destroyBossSprite() {
  if (bossLootBadge) { bossLootBadge.destroy(); bossLootBadge = null; }
  if (boss) { boss.destroy(); boss = null; }
  if (bossGlow) { bossGlow.destroy(); bossGlow = null; }
  if (bossNameText) { bossNameText.destroy(); bossNameText = null; }
  if (bossHealthText) { bossHealthText.destroy(); bossHealthText = null; }
  if (bossHealthBar) { bossHealthBar.destroy(); bossHealthBar = null; }
  if (bossHealthBarBg) { bossHealthBarBg.destroy(); bossHealthBarBg = null; }
  if (bossHealthBarBorder) { bossHealthBarBorder.destroy(); bossHealthBarBorder = null; }
}

// Tüm harita gösterimini (lobi + 5 boss haritası) tek yerden yöneten
// ışınlanma fonksiyonu. Lobi için 'main', boss haritaları için 'boss1'..'boss5'.
function teleportTo(scene, destId) {
  playLoadingTransition('Işınlanıyor', 900);
  currentMap = destId;
  const isBoss = BOSS_MAP_IDS.includes(destId);

  mainMap.setVisible(destId === 'main');
  BOSS_MAPS.forEach(m => bossMapImages[m.id].setVisible(destId === m.id));

  if (isBoss) {
    const cfg = BOSS_MAPS.find(m => m.id === destId);
    player.x = cfg.spawnX;
    player.y = cfg.spawnY;
  } else {
    player.x = GAME_WIDTH / 2;
    player.y = GAME_HEIGHT / 2;
  }
  socket.emit('changeMap', destId); // önce harita: sunucu ışınlanmaya izin versin
  socket.emit('move', { x: player.x, y: player.y });

  Object.keys(otherPlayers).forEach(id => removeOtherPlayer(id));

  destroyBossSprite();
  if (isBoss && bossDataMap[destId]) {
    createBossSprite(scene, destId, bossDataMap[destId]);
  }

  scene.cameras.main.flash(400, 255, 255, 255);
}

// Karakterin o anki durumuna (hareket ediyor mu, kılıç kuşanık mı, vuruş
// animasyonu oynuyor mu) göre doğru animasyon/kareyi uygular. Hem hareket
// hem kılıç kuşanma/çıkarma anlarında çağrılır.
function updatePlayerCharacter() {
  if (!player) return;
  if (isAttacking) return; // vuruş animasyonu bitene kadar dokunma
  if (target) {
    const key = getWalkAnimKey(equippedItems);
    if (!player.anims.isPlaying || !player.anims.currentAnim || player.anims.currentAnim.key !== key) {
      player.anims.play(key, true);
    }
  } else {
    player.anims.stop();
    player.setTexture(getCharacterTexture(equippedItems));
  }
}

// Zırh/aksesuar sistemi kaldırıldığı için savunma artık her zaman 0;
// gerçek hasar hesabı zaten sunucuda yapılıyor.
function updatePlayerDefense() {
  playerDefense = 0;
}

// Profil kartı boyutları (sabit tutulur ki can/boss çubukları her yerden
// aynı genişlikle hesaplansın).
const PROFILE_W = 262;
const PROFILE_H = 90;
const PROFILE_BAR_W = 168;

// Sol üst köşede AQW tarzı oyuncu profili: yuvarlak portre + seviye rozeti,
// yanında isim, silah ve üst üste binen can/boss çubukları.
// x,y kartın MERKEZİDİR; positionProfileTopLeft() her zaman doğru köşeye taşır.
function createPlayerProfile(scene, x, y, username) {
  const w = PROFILE_W, h = PROFILE_H;
  const container = scene.add.container(x, y);
  const left = -w / 2, top = -h / 2;

  // İsim ve çubukların arkasındaki koyu plaka (portrenin altından başlar)
  const panel = scene.add.graphics();
  panel.fillStyle(0x15100d, 0.92);
  panel.fillRoundedRect(left + 40, top + 4, w - 40, h - 8, { tl: 0, tr: 10, bl: 0, br: 24 });
  panel.lineStyle(2, 0x8a6a2f, 1);
  panel.strokeRoundedRect(left + 40, top + 4, w - 40, h - 8, { tl: 0, tr: 10, bl: 0, br: 24 });

  // Portre
  const avatarCx = left + 40;
  const avatarCy = 0;
  const avatarRing = scene.add.circle(avatarCx, avatarCy, 38, 0x2a1d14).setStrokeStyle(4, 0xc9a24a, 1);
  const avatarInner = scene.add.circle(avatarCx, avatarCy, 32, 0x4a1a12).setStrokeStyle(1, 0x000000, 1);
  const avatarImage = scene.add.image(avatarCx, avatarCy, 'c1').setDisplaySize(56, 56).setName('avatarImage');
  const levelBadgeBg = scene.add.circle(avatarCx + 28, avatarCy + 28, 14, 0x1a1a1a).setStrokeStyle(2, 0xc9a24a, 1);
  const levelBadgeText = scene.add.text(avatarCx + 28, avatarCy + 28, `${playerLevel}`, { fontSize: '13px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5).setName('levelBadgeText');

  const barX = left + 84;
  const nameText = scene.add.text(barX, top + 20, username, { fontSize: '14px', color: '#ffffff', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 }).setOrigin(0, 0.5).setName('nameText');

  const makeBar = (cy, track, fill, fillW, fillName) => [
    scene.add.rectangle(barX, cy, PROFILE_BAR_W, 15, track).setOrigin(0, 0.5).setStrokeStyle(2, 0x000000, 1),
    scene.add.rectangle(barX, cy, fillW, 15, fill).setOrigin(0, 0.5).setName(fillName),
    scene.add.rectangle(barX, cy - 4, PROFILE_BAR_W, 5, 0xffffff, 0.14).setOrigin(0, 0.5)
  ];
  const barTextStyle = { fontSize: '10px', color: '#ffffff', fontStyle: 'bold', stroke: '#000000', strokeThickness: 2 };
  const hpBar = makeBar(top + 46, 0x330000, 0xc8202a, PROFILE_BAR_W, 'healthBarFill');
  const healthText = scene.add.text(barX + PROFILE_BAR_W / 2, top + 46, '100/100', barTextStyle).setOrigin(0.5).setName('healthText');
  const bossBar = makeBar(top + 68, 0x220033, 0x7b2fbf, 0, 'bossKillsBarFill');
  const bossKillsText = scene.add.text(barX + PROFILE_BAR_W / 2, top + 68, `Boss ${bossKills}/100`, barTextStyle).setOrigin(0.5).setName('bossKillsText');

  const goldText = scene.add.text(left + 84, top + h + 9, `Altın: ${gold}`, { fontSize: '15px', color: '#ffd700', fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 }).setOrigin(0, 0.5).setName('goldText');

  container.add([
    goldText, panel, avatarRing, avatarInner, avatarImage, levelBadgeBg, levelBadgeText, nameText,
    ...hpBar, healthText, ...bossBar, bossKillsText
  ]);
  container.setDepth(5);
  return container;
}

// ---------------- ALT XP ÇUBUĞU + ALTIN (AQW tarzı) ----------------
const XP_BAR_W = GAME_WIDTH - 12;

// Alt çubuk: sohbet (sol) + skiller (orta) + kısayol ikonları (sağ) + en altta XP
function createBottomHud(scene) {
  const container = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT);
  const left = -XP_BAR_W / 2;
  const barY = -9;

  const back = scene.add.graphics();
  back.fillStyle(0x10141c, 0.95);
  back.fillRect(-GAME_WIDTH / 2, -64, GAME_WIDTH, 64);
  back.lineStyle(3, 0x9a7b3f, 1);
  back.lineBetween(-GAME_WIDTH / 2, -64, GAME_WIDTH / 2, -64);
  // Çubuğa tıklayınca karakter yürümesin
  const blocker = scene.add.rectangle(0, -32, GAME_WIDTH, 64, 0x000000, 0.001).setInteractive();

  const track = scene.add.rectangle(left, barY, XP_BAR_W, 12, 0x241c14).setOrigin(0, 0.5).setStrokeStyle(1, 0x9a7b3f, 1);
  const fill = scene.add.rectangle(left, barY, XP_BAR_W, 12, 0x7b3fbf).setOrigin(0, 0.5).setName('xpFill');
  const ticks = scene.add.graphics();
  ticks.lineStyle(2, 0x000000, 0.8);
  for (let i = 1; i < 20; i++) {
    const tx = left + (XP_BAR_W / 20) * i;
    ticks.lineBetween(tx, barY - 6, tx, barY + 6);
  }
  const xpText = scene.add.text(0, barY, '', { fontSize: '11px', color: '#ffffff', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5).setName('xpText');
  container.add([back, blocker, track, fill, ticks, xpText]);

  const tip = scene.add.text(0, -78, '', { fontSize: '12px', color: '#ffffff', backgroundColor: '#000000dd', padding: { x: 8, y: 4 } }).setOrigin(0.5).setVisible(false);
  const toggle = (isOpen, close, open) => () => {
    if (isOpen()) return close();
    closeAllPanels();
    open();
  };
  const icons = [
    ['❤️', 'Arkadaşlar', () => { closeAllPanels(); openFriends(); }],
    ['🎒', 'Envanter (E)', toggle(() => inventoryOpen, closeInventory, () => openInventory(scene, inventoryItems, equippedItems))],
    ['❗', 'Görevler', toggle(() => !!questsContainer, closeQuests, () => openQuests(scene))],
    ['🗺️', 'Harita (M)', toggle(() => !!mapContainer, closeMap, () => openMap(scene))],
    ['💰', 'Mağaza', toggle(() => !!shopContainer, closeShop, () => openShop(scene))],
    ['☰', 'Menü (ESC)', toggle(() => !!escMenuContainer, closeEscMenu, () => openEscMenu(scene))]
  ];
  icons.forEach(([symbol, label, onClick], i) => {
    const x = GAME_WIDTH / 2 - 34 - (icons.length - 1 - i) * 52;
    const bg = scene.add.circle(x, -40, 22, 0x2b3345).setStrokeStyle(3, 0x9a7b3f, 1).setInteractive({ useHandCursor: true });
    const icon = scene.add.text(x, -40, symbol, { fontSize: '21px', padding: { x: 2, y: 4 } }).setOrigin(0.5);
    bg.on('pointerover', () => { bg.setFillStyle(0x4a5878); tip.setText(label).setPosition(Math.min(x, GAME_WIDTH / 2 - 60), -78).setVisible(true); });
    bg.on('pointerout', () => { bg.setFillStyle(0x2b3345); tip.setVisible(false); });
    bg.on('pointerdown', () => { if (!isDead) onClick(); });
    container.add([bg, icon]);
  });
  container.add(tip);
  container.setDepth(4);
  return container;
}

function updateXpBar() {
  if (!bottomHud) return;
  const maxed = playerLevel >= maxLevel;
  const ratio = maxed ? 1 : Phaser.Math.Clamp(playerXp / playerXpMax, 0, 1);
  bottomHud.getByName('xpFill').width = XP_BAR_W * ratio;
  bottomHud.getByName('xpText').setText(maxed
    ? `Seviye ${playerLevel} (MAKS)`
    : `Seviye ${playerLevel}   ${playerXp} / ${playerXpMax} XP   (%${Math.floor(ratio * 100)})`);
}

function setHudGold(value) {
  if (playerProfile) playerProfile.getByName('goldText').setText(`Altın: ${value}`);
}

function showXpGain(scene, amount) {
  if (!player || isDead) return;
  showFloatingText(scene, player.x, player.y - 75, `+${amount} XP`, { size: 26, color: '#d68bff', stroke: '#2a0645', delay: 250, hold: 700 });
}

function setProfileHealth(profile, hp) {
  const clamped = Phaser.Math.Clamp(hp, 0, 100);
  const label = profile.getByName('healthText');
  if (label) label.setText(`${clamped}/100`);
  const fill = profile.getByName('healthBarFill');
  if (fill) fill.width = PROFILE_BAR_W * (clamped / 100);
}

function setProfileBossKills(profile, kills) {
  const clamped = Phaser.Math.Clamp(kills, 0, 100);
  const label = profile.getByName('bossKillsText');
  if (label) label.setText(`Boss ${clamped}/100`);
  const fill = profile.getByName('bossKillsBarFill');
  if (fill) fill.width = PROFILE_BAR_W * (clamped / 100);
}

function updatePlayerProfile(profile, username, health, gold, equipped, level, bossKills) {
  const nameLabel = profile.getByName('nameText');
  if (nameLabel && username) nameLabel.setText(username);
  setProfileHealth(profile, health);
  profile.getByName('levelBadgeText').setText(`${level}`);
  setProfileBossKills(profile, bossKills);
  setHudGold(gold);
  const avatarImage = profile.getByName('avatarImage');
  if (avatarImage) avatarImage.setTexture(getCharacterTexture(equipped)).setDisplaySize(56, 56);
}

// Kart her zaman ekranın sol üst köşesinde kalsın diye ayrı bir konumlandırma
// fonksiyonu: hem create() içinde hem de resize sırasında kullanılır.
function positionProfileTopLeft() {
  if (!playerProfile) return;
  const margin = 12;
  playerProfile.setPosition(PROFILE_W / 2 + margin, PROFILE_H / 2 + margin);
}

// ---------------- SKILL ÇUBUĞU (5 skill, AQW tarzı savaş) ----------------

// Skill ikonlarını canvas ile bir kere çizer, texture adını döndürür
function makeSkillIcon(scene, skill) {
  const key = 'skillIcon' + skill.id;
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, 80, 80);
  const g = tex.getContext();
  const col = '#' + skill.color.toString(16).padStart(6, '0');
  const poly = (pts, fill) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath(); g.fillStyle = fill; g.fill();
  };
  const circle = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  const line = (x1, y1, x2, y2, w, c) => {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
    g.lineWidth = w; g.lineCap = 'round'; g.strokeStyle = c; g.stroke();
  };
  g.shadowColor = col; g.shadowBlur = 12;

  if (skill.id > 40) { // LightCaos
    const n = skill.id - 40;
    if (n === 6) { circle(28, 24, 13, col); circle(44, 19, 15, col); circle(56, 27, 11, col); poly([[44, 30], [24, 54], [38, 54], [30, 76], [60, 44], [45, 44], [54, 30]], '#ffd34d'); }
    else if (n === 4) { poly([[40, 8], [68, 22], [60, 60], [40, 74], [20, 60], [12, 22]], col); line(40, 22, 40, 58, 6, '#ffb800'); line(26, 36, 54, 36, 6, '#ffb800'); }
    else { for (let i = 0; i < n; i++) { const a = -1.57 + i * 6.283 / n; line(40, 40, 40 + Math.cos(a) * 30, 40 + Math.sin(a) * 30, 5, col); } circle(40, 40, 11, '#ffffff'); }
  } else if (skill.id > 30) { // MoonGhostCaos: ay + ruh ikonları
    const wisp = (x, y, r) => {
      poly([[x - r, y], [x + r, y], [x + r * 0.6, y + r * 2.2], [x, y + r * 1.3], [x - r * 0.6, y + r * 2.2]], col);
      circle(x, y, r, col); circle(x - r * 0.35, y - r * 0.1, r * 0.2, '#1a0033'); circle(x + r * 0.35, y - r * 0.1, r * 0.2, '#1a0033');
    };
    if (skill.id === 31) { wisp(46, 26, 17); line(8, 72, 28, 50, 5, '#ffffff'); }
    else if (skill.id === 32) { wisp(20, 30, 11); wisp(40, 16, 12); wisp(60, 30, 11); }
    else if (skill.id === 33) {
      g.beginPath();
      for (let t = 0; t <= 1; t += 0.02) {
        const a = t * 14, r = 34 * (1 - t);
        if (t) g.lineTo(40 + Math.cos(a) * r, 40 + Math.sin(a) * r); else g.moveTo(40 + r, 40);
      }
      g.lineWidth = 6; g.strokeStyle = col; g.stroke(); circle(40, 40, 7, '#ffffff');
    } else if (skill.id === 34) { wisp(40, 26, 20); line(40, 44, 40, 68, 8, '#ffffff'); line(28, 56, 52, 56, 8, '#ffffff'); }
    else { circle(40, 34, 27, col); circle(31, 27, 6, '#ffffff'); circle(50, 40, 8, '#ffffff'); wisp(14, 56, 7); wisp(66, 56, 7); }
  } else if (skill.id === 21) { // neon ok
    line(8, 72, 60, 20, 6, col); line(10, 70, 58, 22, 2, '#ffffff');
    poly([[72, 8], [46, 14], [66, 34]], '#eafff3');
    poly([[8, 72], [20, 60], [10, 52]], '#b8ff4a'); poly([[8, 72], [20, 60], [28, 70]], '#b8ff4a');
  } else if (skill.id === 22) { // üç ok
    [[10, 56, 52, 14], [14, 66, 62, 26], [6, 44, 44, 4]].forEach(([x1, y1, x2, y2], i) => {
      line(x1, y1, x2, y2, 5, i === 0 ? '#ffffff' : col);
      poly([[x2 + 14, y2 - 4], [x2 - 6, y2 - 6], [x2 + 2, y2 + 12]], '#eafff3');
    });
  } else if (skill.id === 23) { // delici ok + ışın
    line(4, 40, 76, 40, 12, col); line(4, 40, 76, 40, 4, '#ffffff');
    poly([[78, 40], [54, 24], [54, 56]], '#eafff3');
    poly([[4, 40], [18, 26], [26, 40]], '#b8ff4a'); poly([[4, 40], [18, 54], [26, 40]], '#b8ff4a');
    circle(40, 40, 8, '#ffffff');
  } else if (skill.id === 24) { // neon kalp + artı
    g.beginPath(); g.moveTo(40, 70);
    g.bezierCurveTo(-8, 38, 14, -4, 40, 24);
    g.bezierCurveTo(66, -4, 88, 38, 40, 70);
    g.fillStyle = col; g.fill();
    line(40, 28, 40, 52, 9, '#ffffff'); line(28, 40, 52, 40, 9, '#ffffff');
    poly([[40, 2], [46, 14], [34, 14]], '#b8ff4a');
  } else if (skill.id === 25) { // ok yağmuru
    [[16, 6], [36, 0], [56, 10], [26, 28], [48, 30]].forEach(([x, y]) => {
      line(x + 8, y, x - 4, y + 36, 4, col);
      poly([[x - 4, y + 48], [x - 11, y + 34], [x + 3, y + 34]], '#eafff3');
    });
    g.beginPath(); g.ellipse(40, 70, 30, 7, 0, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = '#b8ff4a'; g.stroke();
  } else if (skill.id === 11) { // çift kesik
    line(12, 62, 66, 12, 9, col); line(16, 58, 62, 16, 3, '#ffffff');
    line(14, 16, 66, 66, 9, col); line(20, 22, 60, 60, 3, '#ffffff');
  } else if (skill.id === 12) { // yıldırım
    poly([[48, 4], [16, 46], [36, 46], [26, 76], [66, 30], [44, 30], [62, 4]], col);
  } else if (skill.id === 13) { // girdap
    [30, 21, 12].forEach((r, i) => {
      g.beginPath(); g.arc(40, 40, r, i * 2, i * 2 + 4.6);
      g.lineWidth = 7; g.lineCap = 'round'; g.strokeStyle = col; g.stroke();
    });
    circle(40, 40, 5, '#ffffff');
  } else if (skill.id === 14) { // anka kanatları
    poly([[40, 30], [6, 10], [14, 44], [34, 52]], col);
    poly([[40, 30], [74, 10], [66, 44], [46, 52]], col);
    poly([[40, 18], [50, 46], [40, 74], [30, 46]], '#cdf1ff');
  } else if (skill.id === 15) { // üç kılıç
    [18, 40, 62].forEach((x, i) => {
      const y = i === 1 ? 74 : 62;
      poly([[x - 7, y - 44], [x + 7, y - 44], [x, y]], '#eaffff');
      line(x - 11, y - 46, x + 11, y - 46, 5, col); line(x, y - 58, x, y - 46, 5, col);
    });
  } else if (skill.id === 1) { // kılıç
    line(14, 40, 40, 12, 4, col);
    poly([[68, 10], [64, 28], [34, 56], [24, 46], [52, 16]], '#f4f6ff');
    line(62, 16, 32, 48, 2, '#9aa4c0');
    line(18, 42, 40, 64, 7, col);
    line(28, 53, 15, 66, 7, '#a0652a');
    circle(13, 68, 6, '#ffd54a');
  } else if (skill.id === 2) { // ateş topu
    poly([[8, 8], [34, 18], [28, 4], [52, 22], [68, 38], [40, 68], [20, 48], [4, 40], [22, 34]], '#ff3b00');
    circle(46, 48, 24, '#ff7a00');
    circle(49, 51, 16, '#ffc400');
    circle(52, 54, 8, '#fff6c0');
  } else if (skill.id === 3) { // kar tanesi
    for (let i = 0; i < 6; i++) {
      g.save(); g.translate(40, 40); g.rotate(i * Math.PI / 3);
      line(0, 0, 0, -32, 5, col);
      line(0, -20, -9, -29, 4, '#bfefff');
      line(0, -20, 9, -29, 4, '#bfefff');
      g.restore();
    }
    poly([[40, 28], [52, 40], [40, 52], [28, 40]], '#ffffff');
  } else if (skill.id === 4) { // kalp + artı
    g.beginPath(); g.moveTo(40, 70);
    g.bezierCurveTo(-8, 38, 14, -4, 40, 24);
    g.bezierCurveTo(66, -4, 88, 38, 40, 70);
    g.fillStyle = col; g.fill();
    line(40, 28, 40, 52, 9, '#ffffff');
    line(28, 40, 52, 40, 9, '#ffffff');
  } else { // meteor
    line(8, 8, 38, 38, 10, col);
    line(30, 6, 48, 30, 5, '#e0a8ff');
    line(6, 30, 30, 48, 5, '#e0a8ff');
    poly([[50, 28], [58, 42], [74, 46], [62, 56], [64, 72], [50, 64], [34, 70], [38, 54], [28, 42], [44, 42]], col);
    circle(51, 52, 12, '#f3d9ff');
    circle(51, 52, 6, '#ffffff');
  }
  tex.refresh();
  return key;
}

function createSkillBar(scene) {
  const container = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT - 40);
  container.setDepth(5);
  skillSlots = [];

  const slotSize = 44;
  const gap = 8;
  const count = getSkills().length;
  const totalWidth = count * slotSize + (count - 1) * gap;
  const startX = -totalWidth / 2 + slotSize / 2;

  skillBarSet = getSkills();
  skillBarSet.forEach((skill, index) => {
    const sx = startX + index * (slotSize + gap);

    // AQW tarzı süslü çerçeve (koyu taban + skill rengi çift kontur + köşe aksanları)
    // Çerçevenin arkasında nefes alan ışık
    const glow = fxDot(scene, sx, 0, skill.color, slotSize * 1.7).setAlpha(0.45);
    container.add(glow);
    scene.tweens.add({ targets: glow, scaleX: glow.scaleX * 1.18, scaleY: glow.scaleY * 1.18, duration: 800, delay: index * 160, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    drawFancyFrame(scene, container, sx, 0, slotSize, skill.color, { radius: 10 });

    // Skill ikonu: koddan çizilen detaylı ikon
    const icon = scene.add.image(sx, -6, makeSkillIcon(scene, skill)).setDisplaySize(32, 32);
    const cooldownOverlay = scene.add.rectangle(sx, -slotSize / 2, slotSize - 4, 0, 0x000000, 0.65).setOrigin(0.5, 0);
    const cooldownText = scene.add.text(sx, 2, '', { fontSize: '16px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5).setVisible(false);
    const keyBg = scene.add.graphics();
    keyBg.fillStyle(0x000000, 0.8);
    keyBg.fillCircle(sx, slotSize / 2 - 10, 9);
    keyBg.lineStyle(1, skill.color, 1);
    keyBg.strokeCircle(sx, slotSize / 2 - 10, 9);
    const keyLabel = scene.add.text(sx, slotSize / 2 - 10, skill.digit, { fontSize: '12px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    const nameLabel = scene.add.text(sx, -slotSize / 2 - 16, skill.name, { fontSize: '12px', color: '#ffffff', backgroundColor: '#000000dd', padding: { x: 6, y: 3 } }).setOrigin(0.5).setVisible(false);

    const hitZone = scene.add.rectangle(sx, 0, slotSize, slotSize, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hitZone.on('pointerdown', () => useSkill(scene, index));
    hitZone.on('pointerover', () => {
      icon.setDisplaySize(36, 36);
      if (!window.JOYSTICK_ON) showSkillTip(scene, skill, container.x + sx, container.y - slotSize / 2 - 10);
    });
    hitZone.on('pointerout', () => { hideSkillTip(); icon.setDisplaySize(32, 32); });

    container.add([icon, cooldownOverlay, keyBg, keyLabel, cooldownText, nameLabel, hitZone]);
    skillSlots.push({ cooldownOverlay, cooldownText, slotSize, glow, x: sx, wasCooling: false });
  });

  return container;
}

function positionSkillBarBottomCenter(width, height) {
  if (!skillBarContainer) return;
  skillBarContainer.setPosition(width / 2, height - 40);
}

// Hedef arama + hasar/heal uygulama: SPACE ve 1-5 tuşları buraya bağlanır.
function useSkill(scene, index) {
  const skill = getSkills()[index];
  if (!skill || !player || isDead || isAnyPanelOpen() || isChatFocused) return;

  const now = scene.time.now;
  if (now < skillReadyAt[index]) return; // hâlâ bekleme süresinde

  if (skill.type === 'heal') {
    socket.emit('useSkillHeal', { skillId: skill.id });
    skillReadyAt[index] = now + skill.cooldown;
    if (skill.id === 44) {
      fxLightShield(scene, player);
    } else if (skill.id === 34) { // MoonGhostCaos: Ruh Kalkanı (heal + güç)
      fxSoulHeal(scene, player);
      const label = scene.add.text(player.x, player.y - player.displayHeight / 2 - 55, '+25 GÜÇ (6 sn)',
        { fontSize: '16px', color: '#bff6ff', fontStyle: 'bold', stroke: '#23004a', strokeThickness: 4 }).setOrigin(0.5).setDepth(7);
      fxFade(scene, label, { y: label.y - 30, delay: 700 }, 800);
    } else if (skill.id === 24) { // RedCaos: Kaos Ruhu (heal + güç)
      fxChaosSoul(scene, player);
      const label = scene.add.text(player.x, player.y - player.displayHeight / 2 - 55, '+22 GÜÇ (6 sn)',
        { fontSize: '16px', color: '#7dffb0', fontStyle: 'bold', stroke: '#003a1c', strokeThickness: 4 }).setOrigin(0.5).setDepth(7);
      fxFade(scene, label, { y: label.y - 30, delay: 700 }, 800);
    } else if (skill.id === 14) {
      fxPhoenix(scene, player, skill.color);
      const label = scene.add.text(player.x, player.y - player.displayHeight / 2 - 55, '+30 GÜÇ (5 sn)',
        { fontSize: '16px', color: '#7fe4ff', fontStyle: 'bold', stroke: '#001a40', strokeThickness: 4 }).setOrigin(0.5).setDepth(7);
      fxFade(scene, label, { y: label.y - 30, delay: 700 }, 800);
    }
    else fxHeal(scene, player, skill.color);
    return;
  }

  // Vuruş animasyonu ve cooldown HER DURUMDA uygulanır — hedef bulunsun ya
  // da bulunmasın (boşa saldırı dahil). Böylece hem kendi ekranında hem de
  // diğer oyuncuların ekranında saldırı görünür. Hedef bulma / hasar verme
  // mantığı aşağıda AYNEN eskisi gibi korunuyor, sadece bu iki satır yukarı
  // taşındı ve "boşa saldırı" durumu için de çalışır hale getirildi.
  skillReadyAt[index] = now + skill.cooldown;

  // RedCaos (okçu): önce nişan noktasını bul, o yöne dön; hedef yoksa ok ileri uçar.
  let redAim = null;
  if (skill.id > 20) {
    redAim = findRedCaosAim(skill);
    const dir = redAim.x >= player.x ? 1 : -1;
    player.scaleX = dir;
    playerDirection = dir > 0 ? 'right' : 'left';
  }
  swingWeapon(scene, skill.id);
  socket.emit('playerAttack', redAim ? { skillId: skill.id, tx: redAim.x, ty: redAim.y } : { skillId: skill.id });

  // En yakın oyuncuyu ara
  for (let id in otherPlayers) {
    // PvP kapalıysa oyuncuları hedefleme, boss'a geç
    if (!pvpEnabled || !pvpIds.includes(id)) continue;
    const otherPlayer = otherPlayers[id];
    const distance = Phaser.Math.Distance.Between(player.x, player.y, otherPlayer.x, otherPlayer.y);
    if (distance < skill.range) {
      const targetX = otherPlayer.x, targetY = otherPlayer.y; // mermi uçarken hedef yok olsa bile bu sabit kalır
      socket.emit('attack', { targetId: id, skillId: skill.id });
      castSkillFx(scene, skill.id, player.x, player.y, targetX, targetY, skill.color);
      return;
    }
  }

  // Yoksa boss'a dene
  if (boss && boss.alive && BOSS_MAP_IDS.includes(currentMap)) {
    const distance = Phaser.Math.Distance.Between(player.x, player.y, boss.x, boss.y);
    if (distance < skill.range) {
      const targetX = boss.x, targetY = boss.y; // mermi uçarken boss ölüp 'null' olsa bile bu sabit kalır
      socket.emit('attackBoss', { mapId: currentMap, skillId: skill.id });
      castSkillFx(scene, skill.id, player.x, player.y, targetX, targetY, skill.color);
      return;
    }
  }

  // Hedef yoksa RedCaos oku yine de ileri atar (boşa atış, sadece görsel).
  if (redAim && redAim.miss && skill.id > 40) {
    castLightCaosFx(scene, skill.id, player.x, player.y, redAim.x, redAim.y, 'me');
  } else if (redAim && redAim.miss && skill.id > 30) {
    castMoonGhostFx(scene, skill.id, player.x, player.y, redAim.x, redAim.y, () => {}, { miss: true });
    fxCast(scene, skill.id, player.x, player.y);
  } else if (redAim && redAim.miss) {
    castRedCaosFx(scene, skill.id, player.x, player.y, redAim.x, redAim.y, skill.color, () => {}, { miss: true });
    fxCast(scene, skill.id, player.x, player.y);
  }
}

// RedCaos nişan noktası: menzildeki ilk oyuncu, yoksa boss, yoksa bakılan yönde boş atış.
function findRedCaosAim(skill) {
  for (let id in otherPlayers) {
    if (!pvpEnabled || !pvpIds.includes(id)) continue;
    const o = otherPlayers[id];
    if (Phaser.Math.Distance.Between(player.x, player.y, o.x, o.y) < skill.range) return { x: o.x, y: o.y, miss: false };
  }
  if (boss && boss.alive && BOSS_MAP_IDS.includes(currentMap)) {
    if (Phaser.Math.Distance.Between(player.x, player.y, boss.x, boss.y) < skill.range) return { x: boss.x, y: boss.y, miss: false };
  }
  const facing = playerDirection === 'right' ? 1 : -1;
  return { x: player.x + facing * skill.range * 0.75, y: player.y - 10, miss: true };
}

// Kılıç sallama animasyonu: düz yukarı-aşağı zıplama yerine gerçek bir
// "kesme" hareketi — kısa bir açısal sallanış + hafif ileri-aşağı hamle,
// sonra kılıç otomatik olarak eski (dinlenme) konum/açısına dönüyor.
function playSwordSwingTween(scene, sprite) {
  if (!sprite) return;
  scene.tweens.killTweensOf(sprite);
  const baseX = sprite.x, baseY = sprite.y;
  sprite.angle = 0;

  const facing = sprite.scaleX >= 0 ? 1 : -1;

  scene.tweens.add({
    targets: sprite,
    angle: { from: -18 * facing, to: 55 * facing },
    x: baseX + 9 * facing,
    y: baseY + 7,
    duration: 110,
    ease: 'Cubic.easeOut',
    yoyo: true,
    onComplete: () => {
      sprite.angle = 0;
      sprite.setPosition(baseX, baseY);
    }
  });
}

// Kılıç kuşanıksa csa1/csa2/csa3 vuruş animasyonunu bir kere oynatır,
// bitince kaldığı yere (yürüme ya da duruş karesine) geri döner.
function swingWeapon(scene, skillId) {
  const redcaos = isRedCaos(equippedItems) || isMoonGhost(equippedItems) || isLightCaos(equippedItems); // silahsız saldıran karakterler
  if (!player || (!equippedItems.weapon && !redcaos)) return;
  if (!redcaos) showSlashCrescent(scene, player.x, player.y, playerDirection === 'right' ? 1 : -1);
  isAttacking = true;
  const attackKey = getAttackAnimKey(equippedItems, skillId);
  player.anims.play(attackKey, true);
  player.once('animationcomplete-' + attackKey, () => {
    isAttacking = false;
    updatePlayerCharacter();
  });
}

// swingWeapon'ın karşılığı: yerel oyuncu değil, BAŞKA bir oyuncunun sprite'ında
// kılıç vuruş animasyonunu oynatır (playerAttacked event'i geldiğinde çağrılır).
// Hiçbir can/hasar mantığına dokunmaz, sadece görsel.
function playOtherPlayerSwing(scene, otherPlayer, skillId) {
  if (!otherPlayer || !otherPlayer.equipped) return;
  const redcaos = isRedCaos(otherPlayer.equipped) || isMoonGhost(otherPlayer.equipped) || isLightCaos(otherPlayer.equipped);
  if (!otherPlayer.equipped.weapon && !redcaos) return;
  const attackKey = getAttackAnimKey(otherPlayer.equipped, skillId);
  if (!scene.anims.exists(attackKey)) return;
  if (!redcaos) showSlashCrescent(scene, otherPlayer.x, otherPlayer.y, otherPlayer.scaleX < 0 ? -1 : 1);
  otherPlayer.anims.play(attackKey, true);
  otherPlayer.once('animationcomplete-' + attackKey, () => {
    if (!otherPlayer.anims) return;
    const walkKey = getWalkAnimKey(otherPlayer.equipped);
    if (!otherPlayer.anims.currentAnim || otherPlayer.anims.currentAnim.key !== walkKey) {
      otherPlayer.anims.stop();
      otherPlayer.setTexture(getCharacterTexture(otherPlayer.equipped));
    }
  });
  if (otherPlayer.swordSprite && otherPlayer.swordSprite.visible) {
    playSwordSwingTween(scene, otherPlayer.swordSprite);
  }
}

// Her karede skill çubuğundaki bekleme süresi (cooldown) örtüsünü günceller.
function updateSkillCooldownsUI(scene) {
  if (!skillBarContainer || skillSlots.length === 0) return;
  if (skillBarSet !== getSkills()) { // karakter değişti: çubuğu yeniden çiz
    skillSlots.forEach(s => scene.tweens.killTweensOf(s.glow));
    hideSkillTip();
    skillBarContainer.destroy();
    skillBarContainer = createSkillBar(scene);
    positionSkillBarBottomCenter(scene.scale.width, scene.scale.height);
  }
  const now = scene.time.now;
  skillBarSet.forEach((skill, index) => {
    const slot = skillSlots[index];
    if (!slot) return;
    const remaining = skillReadyAt[index] - now;
    if (remaining > 0) {
      const ratio = Phaser.Math.Clamp(remaining / skill.cooldown, 0, 1);
      slot.cooldownOverlay.height = slot.slotSize * ratio;
      slot.cooldownText.setText(Math.ceil(remaining / 1000).toString());
      slot.cooldownText.setVisible(true);
      slot.glow.setVisible(false);
      slot.wasCooling = true;
    } else {
      slot.cooldownOverlay.height = 0;
      slot.cooldownText.setVisible(false);
      slot.glow.setVisible(true);
      if (slot.wasCooling) { // skill hazır olunca parlama
        slot.wasCooling = false;
        const flash = fxDot(scene, slot.x, 0, 0xffffff, slot.slotSize);
        skillBarContainer.add(flash);
        fxFade(scene, flash, { scaleX: flash.scaleX * 2, scaleY: flash.scaleY * 2 }, 350);
      }
    }
  });
}

// Bir resmi, oranını BOZMADAN (tek bir ölçek/scale ile) ekranın tamamını
// kaplayacak şekilde büyütür — CSS'teki "background-size: cover" ile aynı
// mantık. Telefon/tablet/PC hangi ekran oranında olursa olsun kenarlarda
// siyah boşluk kalmaz, resim sadece taşan kısımlardan kırpılır (esner/uzamaz).
function coverImage(img, width, height) {
  if (!img || !img.texture) return;
  const src = img.texture.getSourceImage();
  const texW = src && src.width;
  const texH = src && src.height;
  if (!texW || !texH) return;
  const scale = Math.max(width / texW, height / texH);
  img.setDisplaySize(texW * scale, texH * scale);
  img.setPosition(width / 2, height / 2);
}

// ---------------- EKRAN YENİDEN BOYUTLANDIRMA (cihazdan cihaza stabil) ----------------
// Telefon döndürme, tarayıcı penceresi yeniden boyutlandırma vb. durumlarda
// harita, profil kartı ve skill çubuğunu doğru yere taşıyıp fizik/kamera
// sınırlarını günceller; böylece görüntü hiçbir cihazda bozulmaz ve kenarlarda
// siyah boşluk kalmaz.
function handleResize(scene, width, height) {
  if (mainMap) coverImage(mainMap, width, height);
  BOSS_MAPS.forEach(cfg => {
    if (bossMapImages[cfg.id]) coverImage(bossMapImages[cfg.id], width, height);
  });

  positionProfileTopLeft();
  if (bottomHud) bottomHud.setPosition(width / 2, height);
  positionSkillBarBottomCenter(width, height);
  positionSideMenu(width);

  if (scene.physics && scene.physics.world) {
    scene.physics.world.setBounds(0, 0, width, height);
  }
  if (scene.cameras && scene.cameras.main) {
    scene.cameras.main.setSize(width, height);
  }
}

// Tek bir ışınlanma kapısı kartı çizer: yuvarlak köşeli çerçeve + harita
// küçük görseli + isim + üzerine gelince büyüme efekti.
function createPortalCard(scene, container, x, y, title, textureKey, accentColor, onClick) {
  const w = 130, h = 95;

  const g = scene.add.graphics();
  function drawFrame(alpha, lineWidth) {
    g.clear();
    g.fillStyle(0x000000, alpha);
    g.fillRoundedRect(x - w / 2, y - h / 2, w, h, 10);
    g.lineStyle(lineWidth, accentColor, 1);
    g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 10);
  }
  drawFrame(0.55, 2);

  const thumb = scene.add.image(x, y - 12, textureKey).setDisplaySize(90, 48);
  const label = scene.add.text(x, y + 28, title, { fontSize: '13px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);

  const hitZone = scene.add.rectangle(x, y, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });

  container.add([g, thumb, label, hitZone]);

  hitZone.on('pointerover', () => {
    drawFrame(0.75, 3);
    scene.tweens.add({ targets: [thumb, label], scale: 1.08, duration: 120 });
  });
  hitZone.on('pointerout', () => {
    drawFrame(0.55, 2);
    scene.tweens.add({ targets: [thumb, label], scale: 1, duration: 120 });
  });
  hitZone.on('pointerdown', onClick);
}

function openMap(scene) {
  mapContainer = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);

  // AQW tarzı dünya haritası: deniz + kıtalar (kodla çizilir, görsel dosyası gerekmez)
  const panelW = 860, panelH = 560;
  drawPanelFrame(scene, mapContainer, panelW, panelH, 0xFFD700);
  addPanelTitle(scene, mapContainer, panelH, 'Dünya Haritası');

  // Harita alanı: referans çizim 753x491 -> panelde 828x456
  const MW = 828, MH = 456, ox = -MW / 2, oy = -panelH / 2 + 44;
  const T = (x, y) => ({ x: ox + x * MW / 753, y: oy + y * MH / 491 });

  // Köşeleri yumuşatan eğri (Catmull-Rom) -> kıyı çizgileri doğal görünür
  const smooth = (pts) => {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (let t = 0; t < 1; t += 0.2) {
        const t2 = t * t, t3 = t2 * t;
        out.push({
          x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        });
      }
    }
    return out.map(p => T(p.x, p.y));
  };
  const clampPt = (p) => [Math.max(2, Math.min(751, p[0])), Math.max(2, Math.min(489, p[1]))];

  const g = scene.add.graphics();
  mapContainer.add(g);
  const land = (pts, fill, alpha, line, lw) => {
    const sp = smooth(pts.map(clampPt));
    g.fillStyle(fill, alpha);
    g.fillPoints(sp, true, true);
    if (line != null) { g.lineStyle(lw || 2, line, 0.95); g.strokePoints(sp, true, true); }
  };

  // Deniz
  const sea = T(0, 0);
  g.fillStyle(0x9fc6da, 1);
  g.fillRoundedRect(sea.x, sea.y, MW, MH, 6);
  g.fillStyle(0xb6d6e6, 0.55);
  g.fillCircle(ox + MW * 0.38, oy + MH * 0.58, 150);
  g.fillStyle(0xc8e0ec, 0.45);
  g.fillCircle(ox + MW * 0.38, oy + MH * 0.58, 90);

  // Kıtalar
  land([[95,85],[135,62],[112,102],[150,117],[200,95],[250,105],[310,95],[380,95],[430,110],[470,130],[520,130],[560,150],[600,175],[650,215],[672,255],[692,292],[668,300],[640,272],[600,266],[570,262],[540,268],[525,302],[500,326],[470,332],[440,322],[415,346],[430,380],[420,420],[380,402],[340,396],[310,386],[290,402],[270,432],[250,446],[232,430],[250,400],[230,380],[200,370],[150,392],[110,386],[150,366],[220,330],[240,292],[180,266],[150,266],[170,240],[240,246],[250,216],[215,170],[160,150],[110,140],[90,115]], 0xe8c39a, 1, 0x8a5a2b, 2.5);
  land([[420,430],[470,380],[540,362],[610,382],[700,352],[750,380],[750,489],[430,489]], 0xe8c39a, 1, 0x8a5a2b, 2.5);   // güneydoğu kıtası
  land([[322,72],[385,60],[452,46],[520,55],[540,82],[500,92],[440,102],[380,92],[332,86]], 0xf7f7f7, 1, 0x9a9a9a, 2);       // kuzey buzulu
  land([[20,188],[62,176],[100,200],[136,230],[100,246],[56,236],[30,216]], 0xe7692a, 1, 0x8a3a10, 2.5);                    // ateş adası
  land([[50,200],[80,194],[105,215],[85,228],[60,222]], 0xf6b04a, 0.9);
  land([[338,436],[380,416],[422,436],[406,470],[360,466]], 0xa9aa2c, 1, 0x6b6a14, 2);                                      // yeşil adalar
  land([[395,376],[420,368],[426,390],[400,396]], 0xa9aa2c, 1, 0x6b6a14, 2);
  land([[540,250],[568,243],[576,280],[552,296]], 0xa9aa2c, 1, 0x6b6a14, 2);

  // Keşfedilebilir bölgeler (farklı tonlarda yeşil)
  land([[248,262],[272,232],[300,205],[330,200],[340,240],[310,270],[290,300]], 0x4f7a2e, 0.95, 0x34531c, 1.5);
  land([[330,200],[372,186],[410,196],[400,235],[370,262],[340,242]], 0x84901f, 0.95, 0x5b6615, 1.5);
  land([[372,186],[430,200],[474,226],[462,262],[420,262],[400,235],[410,196]], 0x3f6a26, 0.95, 0x2b4a18, 1.5);
  land([[300,300],[310,270],[340,242],[370,262],[420,262],[440,296],[430,326],[380,318],[330,304]], 0xb6b02c, 0.95, 0x7b7616, 1.5);
  land([[440,296],[462,262],[474,226],[500,200],[512,244],[490,300],[470,330],[440,322]], 0xc2a229, 0.95, 0x7f6914, 1.5);
  land([[332,304],[372,292],[402,322],[374,342]], 0xe88a2c, 0.95, 0x9a5410, 1.5);
  land([[268,336],[300,302],[336,306],[366,344],[340,372],[290,366]], 0xf0d98c, 0.9, 0xb59a50, 1.5);

  // Körfez + kuru kafa
  const bay = T(343, 156);
  g.fillStyle(0x9fc6da, 1);
  g.fillEllipse(bay.x, bay.y, 62, 52);
  g.lineStyle(2, 0x8a5a2b, 0.9);
  g.strokeEllipse(bay.x, bay.y, 62, 52);
  mapContainer.add(scene.add.text(bay.x, bay.y - 2, '💀', { fontSize: '26px', padding: { x: 2, y: 4 } }).setOrigin(0.5));

  // Nehirler
  g.lineStyle(1.5, 0x4a86b8, 0.9);
  [[[205,105],[230,150],[236,180],[250,200]], [[500,190],[480,215],[470,238]], [[318,285],[326,292],[318,300]]].forEach(r => {
    const p = r.map(q => T(q[0], q[1]));
    g.beginPath(); g.moveTo(p[0].x, p[0].y);
    for (let i = 1; i < p.length; i++) g.lineTo(p[i].x, p[i].y);
    g.strokePath();
  });

  // Dağ işaretleri
  g.lineStyle(1.5, 0x5a3b1c, 0.55);
  [[330,215],[345,222],[420,222],[435,230],[290,240],[455,250],[270,262],[360,205]].forEach(m => {
    const a = T(m[0], m[1]);
    g.beginPath(); g.moveTo(a.x - 6, a.y + 4); g.lineTo(a.x, a.y - 5); g.lineTo(a.x + 6, a.y + 4); g.strokePath();
  });

  // Harita çerçevesi
  g.lineStyle(3, 0xb8862b, 1);
  g.strokeRoundedRect(sea.x, sea.y, MW, MH, 6);

  // Açıklama (sağ üst)
  const legend = [[0xb6b02c, 'Keşfedilebilir'], [0xe8c39a, 'Bilinmeyen']];
  legend.forEach(([col, txt], i) => {
    const lx = ox + MW - 150, ly = oy + 16 + i * 26;
    const lg = scene.add.graphics();
    lg.fillStyle(col, 1); lg.fillRect(lx, ly - 10, 24, 20);
    lg.lineStyle(2, 0x6b4a1c, 1); lg.strokeRect(lx, ly - 10, 24, 20);
    mapContainer.add(lg);
    mapContainer.add(scene.add.text(lx + 32, ly, txt, { fontFamily: AQW_FONT, fontSize: '13px', color: '#2a1a08', fontStyle: 'bold' }).setOrigin(0, 0.5));
  });

  // Pusula (sol alt)
  const cp = T(70, 430);
  const cg = scene.add.graphics();
  cg.fillStyle(0x2a1d14, 1); cg.fillCircle(cp.x, cp.y, 30);
  cg.lineStyle(3, 0xd7a62e, 1); cg.strokeCircle(cp.x, cp.y, 30);
  cg.fillStyle(0xd7a62e, 1);
  [[0, -44], [44, 0], [0, 44], [-44, 0]].forEach(([dx, dy]) => {
    cg.beginPath(); cg.moveTo(cp.x + dx, cp.y + dy);
    cg.lineTo(cp.x + (dy ? 7 : 0), cp.y + (dx ? 7 : 0)); cg.lineTo(cp.x + (dy ? -7 : 0), cp.y + (dx ? -7 : 0));
    cg.closePath(); cg.fillPath();
  });
  mapContainer.add(cg);

  // Hedefler: Lobi + açık boss haritaları (her biri haritada bir yıldız rozeti)
  const destinations = [
    { id: 'main', name: 'Lobi', color: 0x2ecc71 },
    ...BOSS_MAPS.map(m => ({ id: m.id, name: m.name, color: m.color }))
  ];
  const pinSpots = [[370,258],[263,250],[472,216],[468,272],[556,262],[300,330],[410,200]];

  const tip = scene.add.container(0, 0).setVisible(false).setDepth(30);
  const tipBg = scene.add.graphics();
  const tipTxt = scene.add.text(0, 0, '', { fontFamily: AQW_FONT, fontSize: '14px', color: '#ffe9a8', fontStyle: 'bold' }).setOrigin(0.5);
  tip.add([tipBg, tipTxt]);

  destinations.forEach((dest, i) => {
    const sp = pinSpots[i % pinSpots.length];
    const pt = T(sp[0], sp[1]);
    const isCurrent = currentMap === dest.id;

    if (isCurrent) {
      const ring = scene.add.circle(pt.x, pt.y, 17, 0xffffff, 0).setStrokeStyle(3, 0xffffff, 1);
      mapContainer.add(ring);
      scene.tweens.add({ targets: ring, scale: 1.7, alpha: 0, duration: 1100, repeat: -1 });
    }
    const badge = scene.add.circle(pt.x, pt.y, 13, dest.color).setStrokeStyle(2.5, 0x2a1604);
    const ring2 = scene.add.circle(pt.x, pt.y, 13, 0x000000, 0).setStrokeStyle(1.5, 0xfff1b0, 0.9);
    const star = scene.add.star(pt.x, pt.y, 5, 3.6, 8.5, 0xffffff).setStrokeStyle(1, 0x222222);
    mapContainer.add([badge, ring2, star]);

    const hit = scene.add.circle(pt.x, pt.y, 18, 0xffffff, 0.001).setInteractive({ useHandCursor: !isCurrent });
    hit.on('pointerover', () => {
      const loot = getBossDrops(dest.id).map(d => `\n🎁 ${CONTENT.items[d.item].name} ${dropPercent(d.chance)}`).join('');
      const txt = (isCurrent ? `${dest.name} (buradasın)` : dest.name) + loot;
      tipTxt.setText(txt);
      const w = tipTxt.width + 20;
      tipBg.clear();
      const th = Math.max(28, tipTxt.height + 10);
      tipBg.fillStyle(0x140d08, 0.95); tipBg.fillRoundedRect(-w / 2, -th / 2, w, th, 6);
      tipBg.lineStyle(2, 0xb8862b, 1); tipBg.strokeRoundedRect(-w / 2, -th / 2, w, th, 6);
      tip.setPosition(pt.x, pt.y - 16 - th / 2);
      tip.setVisible(true);
      scene.tweens.add({ targets: star, scale: 1.3, duration: 100 });
    });
    hit.on('pointerout', () => { tip.setVisible(false); scene.tweens.add({ targets: star, scale: 1, duration: 100 }); });
    if (!isCurrent) hit.on('pointerdown', () => { teleportTo(scene, dest.id); closeMap(); });
    mapContainer.add(hit);
  });

  // Sağ alttaki kırmızı hedef düğmeleri (Battleon / Chaos Saga gibi)
  const bw = 150, bh = 26, gap = 6;
  destinations.slice().reverse().forEach((dest, i) => {
    const isCurrent = currentMap === dest.id;
    const bx = ox + MW - 12 - bw / 2;
    const by = oy + MH - 14 - bh / 2 - i * (bh + gap);
    const item = scene.add.container(bx, by);
    const bg = scene.add.image(0, 0, makeMenuButtonTexture(scene, bw, bh, false, false));
    const label = scene.add.text(0, 0, isCurrent ? `• ${dest.name}` : dest.name, {
      fontFamily: AQW_FONT, fontSize: '14px', color: isCurrent ? '#9dffb4' : '#fff6dc', fontStyle: 'bold', stroke: '#2a0500', strokeThickness: 3
    }).setOrigin(0.5);
    item.add([bg, label]);
    if (isCurrent) item.setAlpha(0.75);
    else {
      const z = scene.add.rectangle(0, 0, bw, bh, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      z.on('pointerover', () => bg.setTexture(makeMenuButtonTexture(scene, bw, bh, false, true)));
      z.on('pointerout', () => bg.setTexture(makeMenuButtonTexture(scene, bw, bh, false, false)));
      z.on('pointerdown', () => { teleportTo(scene, dest.id); closeMap(); });
      item.add(z);
    }
    mapContainer.add(item);
  });

  mapContainer.add(tip); // ipucu her şeyin üstünde dursun
  addCloseButton(scene, mapContainer, panelH, () => closeMap());

  mapContainer.setDepth(3);
}

function closeMap() {
  if (mapContainer) {
    mapContainer.destroy();
    mapContainer = null;
  }
}

// ---------------- SAĞ MENÜ (Mağaza / PvP / Maceralar / Görevler vb.) ----------------
const SIDE_BIG_W = 180, SIDE_SMALL_W = 136;

function createSideMenu(scene) {
  const container = scene.add.container(0, 0);
  container.setDepth(5);

  const buttons = [
    { key: 'shop', label: 'Mağaza', onClick: () => { closeAllPanels(); openShop(scene); } },
    { key: 'pvp', label: pvpEnabled ? 'PvP: AÇIK' : 'PvP: KAPALI', onClick: () => socket.emit('togglePvp') },
    { key: 'adventures', label: 'Maceralar', onClick: () => { if (mapContainer) { closeMap(); } else { closeAllPanels(); openMap(scene); } } },
    { key: 'quests', label: 'Görevler', onClick: () => { closeAllPanels(); openQuests(scene); } },
    { key: 'news', label: 'Duyurular', onClick: () => {
        closeAllPanels();
        openInfoPopup(scene, 'Duyurular', [
          'BetaGame test sürümüne hoş geldin!',
          'Yeni: Mağaza, PvP modu, Görevler ve nadirlik sistemi eklendi.',
          'Yakında: Yeni haritalar ve daha fazla eşya.'
        ]);
      }
    },
    { key: 'calendar', label: 'Takvim', onClick: () => {
        closeAllPanels();
        openInfoPopup(scene, 'Etkinlik Takvimi', [
          'Şu an aktif özel bir etkinlik yok.',
          'Boss haritalarını keşfet, seviye atla ve\ngörev ödüllerini topla!'
        ]);
      }
    }
    ,{ key: 'friends', label: 'Arkadaşlar', onClick: () => { closeAllPanels(); openFriends(); } }
    ,{ key: 'clan', label: 'Klan', onClick: () => { closeAllPanels(); openClan(); } }
  ];

  // AQW sağ menüsü: üstte süslü büyük plakalar (etkinlik tarzı),
  // altında küçük kırmızı düğmeler. Sıralama sadece görseldir.
  const big = { adventures: '🧭', dailygift: '🎁', calendar: '📅' };
  const small = ['news', 'quests', 'shop', 'friends', 'clan', 'pvp'];
  const order = Object.keys(big).concat(small);
  let y = 0;

  order.forEach((key) => {
    const btn = buttons.find(b => b.key === key);
    if (!btn) return;
    const isBig = key in big;
    const w = isBig ? SIDE_BIG_W : SIDE_SMALL_W;
    const h = isBig ? 48 : 30;
    const item = scene.add.container(0, y + h / 2);
    y += h + (isBig ? 8 : 7);

    const bg = scene.add.image(0, 0, makeMenuButtonTexture(scene, w, h, isBig, false));
    const label = scene.add.text(isBig ? 14 : 0, 0, btn.label, {
      fontFamily: AQW_FONT, fontSize: isBig ? '19px' : '15px', color: '#fff6dc', fontStyle: 'bold',
      stroke: '#2a0500', strokeThickness: 4
    }).setOrigin(0.5);
    item.add([bg, label]);
    if (isBig) {
      item.add(scene.add.text(-w / 2 + 6, 0, big[key], { fontSize: '26px', padding: { x: 2, y: 5 } }).setOrigin(0.5));
    } else if (key === 'pvp') {
      item.add(scene.add.text(-w / 2 - 12, 0, '⚔️', { fontSize: '22px', padding: { x: 2, y: 5 } }).setOrigin(0.5));
      pvpButtonText = label;
    }

    const hitZone = scene.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    const hover = (on) => {
      bg.setTexture(makeMenuButtonTexture(scene, w, h, isBig, on));
      scene.tweens.add({ targets: item, x: on ? -6 : 0, duration: 120, ease: 'Sine.easeOut' });
    };
    hitZone.on('pointerover', () => hover(true));
    hitZone.on('pointerout', () => hover(false));
    hitZone.on('pointerdown', btn.onClick);
    item.add(hitZone);
    container.add(item);
  });

  // "Gizle / Göster": AQW'deki Hide düğmesi
  const toggle = scene.add.container(0, y + 11);
  const toggleBg = scene.add.image(0, 0, makeMenuButtonTexture(scene, 80, 22, false, false));
  const toggleText = scene.add.text(0, 0, 'Gizle', {
    fontFamily: AQW_FONT, fontSize: '13px', color: '#fff6dc', fontStyle: 'bold', stroke: '#2a0500', strokeThickness: 3
  }).setOrigin(0.5);
  const toggleHit = scene.add.rectangle(0, 0, 80, 22, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  toggle.add([toggleBg, toggleText, toggleHit]);
  let hidden = false;
  toggleHit.on('pointerdown', () => {
    hidden = !hidden;
    const others = container.list.filter(o => o !== toggle);
    others.forEach(o => o.setVisible(!hidden));
    toggle.y = hidden ? 11 : y + 11;
    toggleText.setText(hidden ? 'Göster' : 'Gizle');
  });
  container.add(toggle);

  return container;
}

// Menü düğmesi görseli: kırmızı plaka + altın çerçeve. Büyük olanlarda uçlar
// sivri ve kıvrım süslü. Her boyut/durum için bir kere çizilir.
function makeMenuButtonTexture(scene, w, h, ornate, hover) {
  const key = 'aqwBtn_' + w + 'x' + h + (ornate ? '_o' : '') + (hover ? '_h' : '');
  if (scene.textures.exists(key)) return key;
  const pad = 12;
  const W = w + pad * 2, H = h + pad * 2;
  const tex = scene.textures.createCanvas(key, W, H);
  const g = tex.getContext();
  const x = pad, y = pad, cy = H / 2;

  const shape = (i) => {
    g.beginPath();
    if (ornate) {
      const t = 14; // sivri uç
      g.moveTo(x + i, cy);
      g.quadraticCurveTo(x + t * 0.3 + i, y + h * 0.3, x + t + i, y + i);
      g.quadraticCurveTo(W / 2, y - 5 + i, x + w - t - i, y + i);
      g.quadraticCurveTo(x + w - t * 0.3 - i, y + h * 0.3, x + w - i, cy);
      g.quadraticCurveTo(x + w - t * 0.3 - i, y + h * 0.7, x + w - t - i, y + h - i);
      g.quadraticCurveTo(W / 2, y + h + 5 - i, x + t + i, y + h - i);
      g.quadraticCurveTo(x + t * 0.3 + i, y + h * 0.7, x + i, cy);
    } else {
      const r = Math.max(2, 5 - i * 0.5);
      g.moveTo(x + i + r, y + i);
      g.arcTo(x + w - i, y + i, x + w - i, y + h - i, r);
      g.arcTo(x + w - i, y + h - i, x + i, y + h - i, r);
      g.arcTo(x + i, y + h - i, x + i, y + i, r);
      g.arcTo(x + i, y + i, x + w - i, y + i, r);
    }
    g.closePath();
  };
  const gradient = (stops) => {
    const gr = g.createLinearGradient(0, y, 0, y + h);
    stops.forEach(([p, c]) => gr.addColorStop(p, c));
    return gr;
  };

  // gölge + koyu dış hat
  g.save();
  g.shadowColor = hover ? '#ffc94a' : 'rgba(0,0,0,0.75)';
  g.shadowBlur = hover ? 11 : 6;
  g.shadowOffsetY = hover ? 0 : 3;
  shape(0);
  g.fillStyle = '#2a1604';
  g.fill();
  g.restore();
  // altın çerçeve
  shape(1.5);
  g.fillStyle = gradient([[0, '#fff1a8'], [0.45, '#d79a2b'], [1, '#7a4a0c']]);
  g.fill();
  // kırmızı gövde
  shape(ornate ? 5 : 4);
  g.fillStyle = gradient(hover
    ? [[0, '#f0503c'], [0.5, '#b81a12'], [1, '#6c0804']]
    : [[0, '#c8362a'], [0.5, '#8c0f0a'], [1, '#470403']]);
  g.fill();
  // üst parlama
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.fillRect(x, y, w, h * 0.42);
  g.restore();

  if (ornate) {
    // üst ve alt ortada altın kıvrımlar
    g.strokeStyle = '#ffd867';
    g.lineWidth = 2;
    [[y, -1], [y + h, 1]].forEach(([ey, d]) => {
      [-1, 1].forEach(side => {
        g.beginPath();
        g.moveTo(W / 2, ey);
        g.bezierCurveTo(W / 2 + side * 12, ey + d * 9, W / 2 + side * 30, ey - d * 2, W / 2 + side * 18, ey - d * 3);
        g.stroke();
      });
    });
  }

  tex.refresh();
  return key;
}

function positionSideMenu(width) {
  if (!sideMenuContainer) return;
  sideMenuContainer.setPosition(width - 16 - SIDE_BIG_W / 2, 12);
}

function updatePvpButtonLabel() {
  if (pvpButtonText) pvpButtonText.setText(pvpEnabled ? 'PvP: AÇIK' : 'PvP: KAPALI');
}

// ---------------- MAĞAZA ----------------

// ---------------- AQW TARZI SATIR LİSTESİ + BÜYÜK ÖNİZLEME (envanter ve mağaza ortak) ----------------
// Sol tarafta eşyalar alt alta satırlar halinde listelenir (fare tekeri / ok düğmeleri ile kayar).
// Bir satırın üstüne gelince ya da dokununca sağda eşyanın büyük görüntüsü, bilgileri ve
// işlem düğmesi (Kuşan / Çıkar / Satın Al) görünür.
const ITEM_TYPE_LABELS = { weapon: 'Silah', armor: 'Zırh', accessory: 'Aksesuar', character: 'Karakter', potion: 'İksir' };
const ITEM_LIST = { w: 352, rowH: 42, visible: 7 };

function rarityHex(c) { return '#' + c.toString(16).padStart(6, '0'); }

function fitImageInBox(img, maxW, maxH) {
  const fw = (img.frame && img.frame.realWidth) || img.width || 64;
  const fh = (img.frame && img.frame.realHeight) || img.height || 64;
  img.setScale(Math.min(maxW / fw, maxH / fh, 4));
}

function itemStatLine(item) {
  const p = [];
  if (item.attackPower) p.push(`Saldırı +${item.attackPower}`);
  if (item.defense) p.push(`Savunma +${item.defense}`);
  if (item.heal) p.push(`İyileşme +${item.heal}`);
  if (!p.length && item.type === 'character') return 'Özel skiller ve görünüm';
  return p.join('    ');
}

// mode: 'go' (yeşil) | 'warn' (kırmızı) | 'off' (pasif)
function makeActionButton(scene, container, x, y, w, h, label, mode, onClick) {
  const pal = {
    go:   { fill: 0x2e6b1d, hover: 0x3f8f28, text: '#eaffd8' },
    warn: { fill: 0x8a1717, hover: 0xb32424, text: '#ffe3e3' },
    off:  { fill: 0x33302c, hover: 0x33302c, text: '#8a8478' }
  }[mode] || { fill: 0x33302c, hover: 0x33302c, text: '#8a8478' };
  const g = scene.add.graphics();
  const draw = (on) => {
    g.clear();
    g.fillStyle(on ? pal.hover : pal.fill, 1);
    g.fillRoundedRect(x - w / 2, y - h / 2, w, h, 7);
    g.fillStyle(0xffffff, 0.12);
    g.fillRoundedRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, h * 0.4, 5);
    g.lineStyle(2, mode === 'off' ? 0x5a5246 : (on ? 0xffe9a0 : 0xb8862b), 1);
    g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 7);
  };
  draw(false);
  const t = scene.add.text(x, y, label, {
    fontFamily: AQW_FONT, fontSize: '14px', color: pal.text, fontStyle: 'bold', stroke: '#0a0a0a', strokeThickness: 3
  }).setOrigin(0.5);
  container.add([g, t]);
  if (mode !== 'off' && onClick) {
    const hit = scene.add.rectangle(x, y, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => draw(true));
    hit.on('pointerout', () => draw(false));
    hit.on('pointerdown', onClick);
    container.add(hit);
  }
}

// Sağdaki büyük önizleme: büyük görsel + isim + nadirlik + açıklama + değerler + işlem düğmesi
function renderItemPreview(scene, c, cx, top, item, action) {
  c.removeAll(true);
  const frameCy = top + 98;
  if (!item) {
    drawFancyFrame(scene, c, cx, frameCy, 196, 0x6a5a3a, { radius: 10, height: 190 });
    c.add(scene.add.text(cx, frameCy, 'Bir eşyanın\nüstüne gel', { fontFamily: AQW_FONT, fontSize: '14px', color: '#8a7c5a', align: 'center' }).setOrigin(0.5));
    return;
  }
  const rc = RARITY_COLORS[item.rarity] || 0x999999;
  const glow = scene.add.graphics();
  glow.fillStyle(rc, item.rarity === 'legendary' ? 0.2 : (item.rarity === 'epic' ? 0.15 : 0.08));
  glow.fillRoundedRect(cx - 98, frameCy - 95, 196, 190, 10);
  c.add(glow);
  drawFancyFrame(scene, c, cx, frameCy, 196, rc, { radius: 10, height: 190 });

  const visual = getItemVisual(item.id);
  const img = scene.add.image(cx, frameCy, visual.textureKey || visual.icon || 'icon_potion');
  fitImageInBox(img, 168, 168);
  if (visual.tint) img.setTint(visual.tint);
  c.add(img);

  c.add(scene.add.text(cx, top + 210, itemDisplayName(item.id), {
    fontFamily: AQW_FONT, fontSize: '18px', color: rarityHex(rc), fontStyle: 'bold', stroke: '#000000', strokeThickness: 3
  }).setOrigin(0.5));
  c.add(scene.add.text(cx, top + 232, `${RARITY_LABELS[item.rarity] || ''}  •  ${ITEM_TYPE_LABELS[item.type] || ''}`, {
    fontSize: '11px', color: '#bbbbbb'
  }).setOrigin(0.5));
  if (item.desc) {
    c.add(scene.add.text(cx, top + 248, item.desc, {
      fontSize: '11px', color: '#d8c9a8', align: 'center', wordWrap: { width: 230 }
    }).setOrigin(0.5, 0));
  }
  const stat = itemStatLine(item);
  if (stat) c.add(scene.add.text(cx, top + 302, stat, { fontSize: '12px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5));
  if (action) makeActionButton(scene, c, cx, top + 334, 176, 30, action.label, action.mode, action.onClick);
}

// Envanter ve mağazanın ortak gövdesi (satır listesi + önizleme + kaydırma).
// cfg: { panelW, panelH, state, getItems(), rightText(item), tag(item) -> {text,color}, equipped(item), actionFor(item) -> {label,mode,onClick}, footer() }
function buildItemBrowser(scene, root, cfg) {
  const L = { x: -cfg.panelW / 2 + 22, top: -cfg.panelH / 2 + 84, w: ITEM_LIST.w, rowH: ITEM_LIST.rowH, visible: ITEM_LIST.visible };
  const paneCx = cfg.panelW / 2 - 22 - 125;
  const state = cfg.state;
  const rowsC = scene.add.container(0, 0);
  const previewC = scene.add.container(0, 0);
  const footer = scene.add.text(L.x + 4, L.top + L.rowH * L.visible + 16, '', { fontFamily: AQW_FONT, fontSize: '13px', color: '#d8b56a' }).setOrigin(0, 0.5);
  root.add([rowsC, previewC, footer]);

  const findItem = (id) => cfg.getItems().find(i => i.id === id) || null;
  const showPreview = () => {
    const it = findItem(state.hoverId) || findItem(state.selectedId);
    renderItemPreview(scene, previewC, paneCx, L.top, it, it ? cfg.actionFor(it) : null);
  };

  function renderRows() {
    rowsC.removeAll(true);
    state.hoverId = null;
    const items = cfg.getItems();
    const maxScroll = Math.max(0, items.length - L.visible);
    state.scroll = Phaser.Math.Clamp(state.scroll || 0, 0, maxScroll);
    if (!items.length) {
      rowsC.add(scene.add.text(L.x + L.w / 2, L.top + 60, 'Burada eşya yok.', { fontFamily: AQW_FONT, fontSize: '14px', color: '#8a7c5a' }).setOrigin(0.5));
    }
    items.slice(state.scroll, state.scroll + L.visible).forEach((item, i) => {
      const cy = L.top + i * L.rowH + L.rowH / 2;
      const rc = RARITY_COLORS[item.rarity] || 0x999999;
      const selected = item.id === state.selectedId;
      const g = scene.add.graphics();
      g.fillStyle(selected ? 0x3a2260 : 0x1c1410, 0.96);
      g.fillRoundedRect(L.x, cy - L.rowH / 2 + 2, L.w, L.rowH - 4, 6);
      g.fillStyle(0xffffff, selected ? 0.1 : 0.05);
      g.fillRoundedRect(L.x + 2, cy - L.rowH / 2 + 4, L.w - 4, (L.rowH - 8) * 0.4, 4);
      g.lineStyle(selected ? 2 : 1.5, selected ? 0xffe9a0 : rc, selected ? 1 : 0.65);
      g.strokeRoundedRect(L.x, cy - L.rowH / 2 + 2, L.w, L.rowH - 4, 6);
      rowsC.add(g);

      drawFancyFrame(scene, rowsC, L.x + 24, cy, 32, rc, { radius: 5, noCorners: true });
      const visual = getItemVisual(item.id);
      const icon = scene.add.image(L.x + 24, cy, visual.textureKey || visual.icon || 'icon_potion');
      fitImageInBox(icon, 24, 24);
      if (visual.tint) icon.setTint(visual.tint);
      rowsC.add(icon);

      rowsC.add(scene.add.text(L.x + 48, cy - 7, itemDisplayName(item.id) + (item.quantity > 1 ? `  x${item.quantity}` : ''), {
        fontFamily: AQW_FONT, fontSize: '14px', color: rarityHex(rc), fontStyle: 'bold', stroke: '#000000', strokeThickness: 2
      }).setOrigin(0, 0.5));
      const tg = cfg.tag(item);
      rowsC.add(scene.add.text(L.x + 48, cy + 10, tg.text, { fontSize: '10px', color: tg.color }).setOrigin(0, 0.5));
      rowsC.add(scene.add.text(L.x + L.w - 12, cy, cfg.rightText(item), {
        fontFamily: AQW_FONT, fontSize: '13px', color: '#e8d9a8', fontStyle: 'bold', stroke: '#000000', strokeThickness: 2
      }).setOrigin(1, 0.5));

      const hit = scene.add.rectangle(L.x + L.w / 2, cy, L.w, L.rowH - 4, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => { state.hoverId = item.id; showPreview(); });
      hit.on('pointerout', () => { state.hoverId = null; showPreview(); });
      hit.on('pointerdown', () => {
        state.selectedId = item.id;
        state.hoverId = item.id;
        scene.time.delayedCall(0, () => { if (rowsC.scene) { renderRows(); showPreview(); } });
      });
      rowsC.add(hit);
    });

    // Kaydırma çubuğu + ▲ ▼ düğmeleri (liste sığmıyorsa)
    if (items.length > L.visible) {
      const trackX = L.x + L.w + 12, trackTop = L.top + 22, trackH = L.rowH * L.visible - 44;
      const tg = scene.add.graphics();
      tg.fillStyle(0x000000, 0.5);
      tg.fillRoundedRect(trackX - 3, trackTop, 6, trackH, 3);
      const thumbH = Math.max(18, trackH * (L.visible / items.length));
      const thumbY = trackTop + (trackH - thumbH) * (state.scroll / maxScroll);
      tg.fillStyle(0xb8862b, 1);
      tg.fillRoundedRect(trackX - 3, thumbY, 6, thumbH, 3);
      rowsC.add(tg);
      [['▲', L.top + 10, -1], ['▼', L.top + L.rowH * L.visible - 10, 1]].forEach(([ch, by, dir]) => {
        const b = scene.add.text(trackX, by, ch, { fontSize: '14px', color: '#ffd867' }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        b.on('pointerdown', () => { state.scroll += dir; scene.time.delayedCall(0, () => { if (rowsC.scene) { renderRows(); showPreview(); } }); });
        rowsC.add(b);
      });
    }
    footer.setText(cfg.footer());
  }

  function renderAll() {
    const items = cfg.getItems();
    if (!items.find(i => i.id === state.selectedId)) state.selectedId = items.length ? items[0].id : null;
    state.hoverId = null;
    renderRows();
    showPreview();
  }

  // Fare tekeri ile kaydırma (sadece liste alanının üstündeyken)
  const wheelFn = (pointer, over, dx, dy) => {
    const px = pointer.x - root.x, py = pointer.y - root.y;
    if (px < L.x || px > L.x + L.w + 30 || py < L.top || py > L.top + L.rowH * L.visible) return;
    state.scroll += dy > 0 ? 1 : -1;
    renderRows();
    showPreview();
  };
  scene.input.on('wheel', wheelFn);

  // Dokunmatik ekran: listeyi parmakla sürükleyerek kaydır
  let dragY = null, dragScroll = 0;
  const inList = (pointer) => {
    const px = pointer.x - root.x, py = pointer.y - root.y;
    return px >= L.x && px <= L.x + L.w + 30 && py >= L.top && py <= L.top + L.rowH * L.visible;
  };
  const downFn = (pointer) => {
    if (inList(pointer)) { dragY = pointer.y; dragScroll = state.scroll || 0; } else dragY = null;
  };
  const moveFn = (pointer) => {
    if (dragY === null || !pointer.isDown) return;
    const maxScroll = Math.max(0, cfg.getItems().length - L.visible);
    const ns = Phaser.Math.Clamp(dragScroll - Math.round((pointer.y - dragY) / L.rowH), 0, maxScroll);
    if (ns === state.scroll) return;
    state.scroll = ns;
    scene.time.delayedCall(0, () => { if (rowsC.scene) { renderRows(); showPreview(); } });
  };
  const upFn = () => { dragY = null; };
  scene.input.on('pointerdown', downFn);
  scene.input.on('pointermove', moveFn);
  scene.input.on('pointerup', upFn);
  scene.input.on('pointerupoutside', upFn);

  renderAll();
  return {
    renderAll,
    destroy: () => {
      scene.input.off('wheel', wheelFn);
      scene.input.off('pointerdown', downFn);
      scene.input.off('pointermove', moveFn);
      scene.input.off('pointerup', upFn);
      scene.input.off('pointerupoutside', upFn);
    }
  };
}

// ---------------- MAĞAZA (envanterle aynı satır listesi + büyük önizleme) ----------------

let shopState = { scroll: 0, selectedId: null, hoverId: null };
let shopBrowser = null;

function getShopListItems() {
  return SHOP_CATALOG.map(def => ({
    id: def.id, type: def.type, rarity: def.rarity, price: def.price,
    attackPower: def.attackPower, defense: def.defense, desc: def.desc, quantity: 1
  }));
}

function isShopItemOwned(item) {
  return item.type !== 'potion' && inventoryItems.some(i => i.id === item.id);
}

function shopActionFor(item) {
  if (isShopItemOwned(item)) return { label: 'SAHİPSİN', mode: 'off' };
  if (gold < item.price) return { label: 'YETERSİZ ALTIN', mode: 'off' };
  return {
    label: item.price ? `SATIN AL  •  ${item.price} Altın` : 'ÜCRETSİZ AL',
    mode: 'go',
    onClick: () => socket.emit('buyItem', item.id)
  };
}

function openShop(scene) {
  shopScene = scene;
  shopContainer = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);

  const panelW = 660, panelH = 480;
  drawPanelFrame(scene, shopContainer, panelW, panelH, 0xFFD700);
  addPanelTitle(scene, shopContainer, panelH, 'Mağaza');

  const goldLabel = scene.add.text(-panelW / 2 + 26, -panelH / 2 + 62, `Altının: ${gold}`, {
    fontFamily: AQW_FONT, fontSize: '15px', color: '#ffd700', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3
  }).setOrigin(0, 0.5).setName('shopGoldLabel');
  shopContainer.add(goldLabel);

  shopBrowser = buildItemBrowser(scene, shopContainer, {
    panelW, panelH, state: shopState,
    getItems: getShopListItems,
    rightText: (it) => it.price ? `${it.price} Altın` : 'Ücretsiz',
    tag: (it) => isShopItemOwned(it)
      ? { text: '✔ Sahipsin', color: '#7dff9a' }
      : { text: ITEM_TYPE_LABELS[it.type] || '', color: '#9a8f78' },
    actionFor: shopActionFor,
    footer: () => `${SHOP_CATALOG.length} ürün`
  });

  addCloseButton(scene, shopContainer, panelH, () => closeShop());

  shopContainer.setDepth(3);
}

function refreshShopPanel() {
  if (!shopContainer || !shopScene) return;
  const scene = shopScene;
  closeShop();
  openShop(scene);
}

function closeShop() {
  if (shopBrowser) {
    shopBrowser.destroy();
    shopBrowser = null;
  }
  if (shopContainer) {
    shopContainer.destroy();
    shopContainer = null;
  }
}

// ---------------- ESC MENÜSÜ (profil + sunucular + güvenli çıkış) ----------------
// ESC: menüyü açar/kapatır (açık bir panel varsa önce onu kapatır).
// Sol: AQW tarzı canlı profil kartı (seviye, XP, altın, boss, ekipman) + başarımlar.
// Sağ: sunucu listesi (gerçek oyuncu sayıları, tıklayınca sunucu değiştirir) + Oyuna Dön / Güvenli Çıkış.
let escMenuContainer = null;
let escMenuScene = null;
let escMenuTimer = null;
let escRefs = null;
let escRooms = null;      // sunucudan gelen son oda listesi (gerçek sayılar)
let escRoomsPollAt = 0;
let escBusy = false;      // çıkış / sunucu değiştirme sırasında true
let leavingGame = false;  // bilinçli ayrılırken "bağlantı koptu" ekranı çıkmasın
const SERVER_NAME_FALLBACK = { oda1: 'Anka', oda2: 'Kaan', oda3: 'Zümrüt' };
const ACHIEVEMENT_ICONS = ['🏹', '⚔️', '🏆', '👑'];

function currentServerId() { return SELECTED_SERVER_ID || 'oda1'; }
function currentServerName() {
  const r = escRooms && escRooms.rooms && escRooms.rooms.find(x => x.id === currentServerId());
  return r ? r.name : (SERVER_NAME_FALLBACK[currentServerId()] || '-');
}

function fetchEscRooms() {
  escRoomsPollAt = Date.now();
  fetch('/api/server-rooms').then(r => r.json()).then(d => {
    escRooms = d;
    if (escMenuContainer) updateEscMenu();
  }).catch(() => {});
}

// Kaydedip ayrılma: konum sunucuya gider, bağlantı kapanınca sunucu oyuncuyu kaydeder.
function escSaveAndLeave(scene, text, after) {
  if (escBusy) return;
  escBusy = true;
  leavingGame = true;
  scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.8).setDepth(60).setInteractive();
  scene.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2, text, {
    fontFamily: AQW_FONT, fontSize: '26px', color: '#ffe9a8', fontStyle: 'bold', stroke: '#000000', strokeThickness: 5
  }).setOrigin(0.5).setDepth(61);
  try { if (socket && player && !isDead) socket.emit('move', { x: player.x, y: player.y }); } catch (e) { /* önemli değil */ }
  setTimeout(() => {
    try { socket.disconnect(); } catch (e) { /* önemli değil */ }
    after();
  }, 700);
}

function escSafeLogout(scene) {
  escSaveAndLeave(scene, 'Kaydediliyor... Güvenli çıkış yapılıyor', () => {
    localStorage.removeItem('token');
    window.location.href = '/';
  });
}

function escSwitchServer(scene, roomId) {
  if (roomId === currentServerId()) return;
  escSaveAndLeave(scene, 'Sunucu değiştiriliyor...', () => {
    sessionStorage.setItem('pendingServer', roomId); // sayfa yenilenince sunucu seçmeden girer
    window.location.reload();
  });
}

// ESC menüsü profil kartının arka planı: gece gökyüzü + perspektifli neon zemin + cilalı altın çerçeve.
// Bir kere canvas ile çizilir (2x çözünürlük), sonra görsel olarak kullanılır.
function makeEscCardTexture(scene, W, H, vpx) {
  const key = 'escCardBg3d';
  if (scene.textures.exists(key)) return key;
  const S = 2;
  const tex = scene.textures.createCanvas(key, W * S, H * S);
  const g = tex.getContext();
  g.scale(S, S);
  const rr = (x, y, w, h, r) => {
    g.beginPath(); g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  g.save();
  rr(0, 0, W, H, 12); g.clip();
  // gökyüzü
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0f3144'); gr.addColorStop(0.55, '#07151f'); gr.addColorStop(1, '#020608');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // yıldızlar
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    g.fillStyle = 'rgba(200,255,230,' + (0.15 + rnd() * 0.5) + ')';
    const sz = rnd() < 0.2 ? 1.6 : 1;
    g.fillRect(rnd() * W, rnd() * H * 0.6, sz, sz);
  }
  // ufuk parıltısı
  const hz = Math.round(H * 0.64);
  gr = g.createRadialGradient(vpx, hz, 4, vpx, hz, 190);
  gr.addColorStop(0, 'rgba(57,255,154,0.38)'); gr.addColorStop(1, 'rgba(57,255,154,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // zemin
  gr = g.createLinearGradient(0, hz, 0, H);
  gr.addColorStop(0, '#0a3a2a'); gr.addColorStop(1, '#010605');
  g.fillStyle = gr; g.fillRect(0, hz, W, H - hz);
  // perspektif ızgara
  g.lineWidth = 1;
  for (let i = -14; i <= 14; i++) {
    g.strokeStyle = 'rgba(57,255,154,' + Math.max(0.05, 0.30 - Math.abs(i) * 0.012) + ')';
    g.beginPath(); g.moveTo(vpx + i * 6, hz); g.lineTo(vpx + i * 70, H); g.stroke();
  }
  for (let j = 1; j <= 8; j++) {
    const t = j / 8, y = hz + (H - hz) * t * t;
    g.strokeStyle = 'rgba(57,255,154,' + (0.12 + 0.3 * t) + ')';
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
  }
  g.strokeStyle = 'rgba(180,255,220,0.8)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(0, hz); g.lineTo(W, hz); g.stroke();
  // sol taraf okunurluk gölgesi
  gr = g.createLinearGradient(0, 0, W * 0.62, 0);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // üst cam parlaması
  gr = g.createLinearGradient(0, 0, 0, 70);
  gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, 70);
  g.restore();
  // bevel'li altın çerçeve
  gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#fff1a8'); gr.addColorStop(0.5, '#c8902a'); gr.addColorStop(1, '#5a3a0a');
  rr(1.5, 1.5, W - 3, H - 3, 11); g.lineWidth = 3; g.strokeStyle = gr; g.stroke();
  rr(4, 4, W - 8, H - 8, 9); g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.stroke();
  tex.refresh();
  return key;
}

function openEscMenu(scene) {
  closeAllPanels();
  escMenuScene = scene;
  escMenuContainer = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);
  const c = escMenuContainer;
  const panelW = 800, panelH = 540;
  drawPanelFrame(scene, c, panelW, panelH, 0xFFD700);
  addPanelTitle(scene, c, panelH, 'Menü');

  const L = -panelW / 2 + 24, T0 = -panelH / 2 + 54;
  const cardW = 424, cardH = 262;
  const refs = escRefs = { sig: {}, fx: [], ach: scene.add.container(0, 0), rooms: scene.add.container(0, 0) };

  // ---- Profil kartı: 3D neon sahne (perspektif zemin + kaide + parlayan okçu) ----
  const chx = L + cardW - 100;   // karakterin yatay merkezi
  const py = T0 + cardH - 34;    // kaidenin üst yüzü
  const cardShadow = scene.add.graphics();
  cardShadow.fillStyle(0x000000, 0.5);
  cardShadow.fillRoundedRect(L + 4, T0 + 7, cardW, cardH, 12);
  c.add(cardShadow);
  c.add(scene.add.image(L + cardW / 2, T0 + cardH / 2, makeEscCardTexture(scene, cardW, cardH, cardW - 100)).setDisplaySize(cardW, cardH));

  // Kaide (silindir): alt elips + yan yüzey + üst elips + neon halka
  const gp = scene.add.graphics();
  gp.fillStyle(0x000000, 0.45); gp.fillEllipse(chx, py + 14, 190, 40);
  gp.fillStyle(0x06110d, 1);    gp.fillEllipse(chx, py + 9, 156, 34);
  gp.fillStyle(0x0b211a, 1);    gp.fillRect(chx - 78, py, 156, 9);
  gp.fillStyle(0x17402f, 1);    gp.fillEllipse(chx, py, 156, 34);
  gp.fillStyle(0x0d2a20, 1);    gp.fillEllipse(chx, py, 124, 26);
  gp.lineStyle(2.5, 0x39ff9a, 0.95); gp.strokeEllipse(chx, py, 156, 34);
  gp.lineStyle(1, 0xeafff3, 0.55);   gp.strokeEllipse(chx, py, 124, 26);
  gp.lineStyle(2, 0x39ff9a, 0.4);
  gp.lineBetween(chx - 78, py, chx - 78, py + 9);
  gp.lineBetween(chx + 78, py, chx + 78, py + 9);
  c.add(gp);

  // Kaide altında nefes alan neon ışık
  const glow = fxDot(scene, chx, py, RC_COLOR, 100).setDisplaySize(230, 70).setAlpha(0.5);
  c.add(glow);
  refs.fx.push(glow);
  scene.tweens.add({ targets: glow, alpha: 0.28, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

  // Karakter: arkasında neon kenar ışığı, havada hafifçe süzülür
  const portraitKey = getCharacterTexture(equippedItems);
  const portrait = scene.add.image(chx, py - 3, portraitKey).setOrigin(0.5, 1);
  fitImageInBox(portrait, 170, 205);
  const rim = scene.add.image(chx, py - 3, portraitKey).setOrigin(0.5, 1).setTint(RC_COLOR).setAlpha(0.3).setBlendMode(Phaser.BlendModes.ADD);
  rim.setScale(portrait.scaleX * 1.05, portrait.scaleY * 1.05);
  c.add([rim, portrait]);
  refs.fx.push(rim, portrait);
  scene.tweens.add({ targets: [rim, portrait], y: py - 9, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

  // Kaideden yükselen neon kıvılcımlar
  for (let i = 0; i < 9; i++) {
    const dot = fxDot(scene, chx + Phaser.Math.Between(-60, 60), py - 6, i % 2 ? RC_ALT : RC_COLOR, 7).setAlpha(0);
    c.add(dot);
    refs.fx.push(dot);
    scene.tweens.add({ targets: dot, y: py - 150 - Phaser.Math.Between(0, 40), alpha: { from: 0.9, to: 0 }, duration: 2200 + i * 160, delay: i * 330, repeat: -1 });
  }

  // Seviye rozeti (madalyon)
  const bx = L + 38, by = T0 + 42;
  const bd = scene.add.graphics();
  bd.fillStyle(0x000000, 0.55); bd.fillCircle(bx + 2, by + 4, 30);
  bd.fillStyle(0x3a2408, 1);    bd.fillCircle(bx, by, 30);
  bd.fillStyle(0xe8b53a, 1);    bd.fillCircle(bx, by, 27.5);
  bd.fillStyle(0x7a4e0c, 1);    bd.fillCircle(bx + 1, by + 1.5, 24);
  bd.fillStyle(0x120f0b, 1);    bd.fillCircle(bx, by, 22.5);
  bd.fillStyle(0x39ff9a, 0.18); bd.fillCircle(bx, by, 22.5);
  bd.fillStyle(0xffffff, 0.2);  bd.fillEllipse(bx, by - 11, 34, 14);
  bd.lineStyle(1.5, 0xfff1a8, 0.9); bd.strokeCircle(bx, by, 27.5);
  c.add(bd);
  refs.lvl = scene.add.text(bx, by + 1, '', { fontFamily: AQW_FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffffff', stroke: '#003a1c', strokeThickness: 4 }).setOrigin(0.5);
  const lvlLabel = scene.add.text(bx, by + 37, 'SEVİYE', { fontFamily: AQW_FONT, fontSize: '9px', fontStyle: 'bold', color: '#9ad9b8', stroke: '#02130b', strokeThickness: 2 }).setOrigin(0.5);

  refs.name = scene.add.text(L + 78, T0 + 14, '', { fontFamily: AQW_FONT, fontSize: '26px', fontStyle: 'italic bold', color: '#fff3b0', stroke: '#3a2408', strokeThickness: 5 });
  refs.name.setShadow(0, 3, '#000000', 4, true, true);
  refs.cls = scene.add.text(L + 80, T0 + 50, '', { fontFamily: AQW_FONT, fontSize: '12px', fontStyle: 'bold', color: '#7dffb0', stroke: '#02130b', strokeThickness: 3 });
  refs.xpPos = { x: L + 16, y: T0 + 92 };
  refs.xpG = scene.add.graphics();
  refs.xpT = scene.add.text(refs.xpPos.x + 111, refs.xpPos.y, '', { fontFamily: AQW_FONT, fontSize: '11px', fontStyle: 'bold', color: '#ffffff', stroke: '#02130b', strokeThickness: 3 }).setOrigin(0.5);
  c.add([refs.name, refs.cls, refs.lvl, lvlLabel, refs.xpG, refs.xpT]);

  // Bilgi plakaları (bevel'li, solda renkli şerit)
  const rowDefs = [
    ['💰', 'Altın', 0xd7a62e], ['👹', 'Boss', 0xc8202a], ['⚔️', 'PvP', 0xff7a2a],
    ['🌐', 'Sunucu', 0x2aa8ff], ['🗡️', 'Silah', 0xaaaaaa]
  ];
  const rowX = L + 16, rowW = 222, rowH = 23;
  refs.rows = rowDefs.map(([icon, label, accent], i) => {
    const ry = T0 + 112 + i * 27;
    const rc = scene.add.container(0, 0);
    const pg = scene.add.graphics();
    pg.fillStyle(0x000000, 0.45);  pg.fillRoundedRect(rowX + 1, ry + 2, rowW, rowH, 6);
    pg.fillStyle(0x0c1a16, 0.92);  pg.fillRoundedRect(rowX, ry, rowW, rowH, 6);
    pg.fillStyle(0xffffff, 0.07);  pg.fillRoundedRect(rowX + 2, ry + 2, rowW - 4, rowH * 0.42, 4);
    pg.fillStyle(accent, 1);       pg.fillRoundedRect(rowX, ry, 4, rowH, { tl: 6, bl: 6, tr: 0, br: 0 });
    pg.lineStyle(1.2, 0x2a6a50, 0.9); pg.strokeRoundedRect(rowX, ry, rowW, rowH, 6);
    const lb = scene.add.text(rowX + 12, ry + rowH / 2, `${icon} ${label}`, { fontFamily: AQW_FONT, fontSize: '12px', fontStyle: 'bold', color: '#bfe9d4', stroke: '#02130b', strokeThickness: 2, padding: { x: 0, y: 3 } }).setOrigin(0, 0.5);
    const val = scene.add.text(rowX + rowW - 10, ry + rowH / 2, '', { fontFamily: AQW_FONT, fontSize: '13px', fontStyle: 'bold', color: '#ffffff', stroke: '#02130b', strokeThickness: 3, padding: { x: 0, y: 2 } }).setOrigin(1, 0.5);
    rc.add([pg, lb, val]);
    c.add(rc);
    return { c: rc, value: val };
  });

  // ---- Başarımlar ----
  c.add(scene.add.text(L + 4, T0 + cardH + 24, 'Başarımlar', { fontFamily: AQW_FONT, fontSize: '20px', color: '#ffe9a8', fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 }).setOrigin(0, 0.5));
  refs.achPos = { x: L, y: T0 + cardH + 52 };
  c.add([refs.ach, refs.rooms]);

  // ---- Sağ sütun: sunucular + düğmeler ----
  const rx = L + cardW + 24, rw = panelW / 2 - 24 - rx;
  refs.rx = rx; refs.rw = rw; refs.roomsTop = T0 + 38;
  c.add(scene.add.text(rx, T0 + 12, 'Sunucular', { fontFamily: AQW_FONT, fontSize: '20px', color: '#ffe9a8', fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 }).setOrigin(0, 0.5));
  c.add(scene.add.text(rx + rw, T0 + 14, 'canlı oyuncu sayısı', { fontSize: '10px', color: '#9a8f78' }).setOrigin(1, 0.5));

  const makeBtn = (label, y, onClick) => {
    const bw = rw, bh = 40;
    const item = scene.add.container(rx + rw / 2, y);
    const bg = scene.add.image(0, 0, makeMenuButtonTexture(scene, bw, bh, true, false));
    const txt = scene.add.text(0, 0, label, { fontFamily: AQW_FONT, fontSize: '17px', color: '#fff6dc', fontStyle: 'bold', stroke: '#2a0500', strokeThickness: 4 }).setOrigin(0.5);
    const hit = scene.add.rectangle(0, 0, bw, bh, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => bg.setTexture(makeMenuButtonTexture(scene, bw, bh, true, true)));
    hit.on('pointerout', () => bg.setTexture(makeMenuButtonTexture(scene, bw, bh, true, false)));
    hit.on('pointerdown', onClick);
    item.add([bg, txt, hit]);
    c.add(item);
    return txt;
  };
  makeBtn('OYUNA DÖN', T0 + 232, () => closeEscMenu());
  let logoutArmed = 0;
  const logoutTxt = makeBtn('GÜVENLİ ÇIKIŞ', T0 + 286, () => {
    if (Date.now() - logoutArmed < 3000) { escSafeLogout(scene); return; }
    logoutArmed = Date.now();
    logoutTxt.setText('EMİN MİSİN? TEKRAR TIKLA');
    logoutTxt.setFontSize(14);
    scene.time.delayedCall(3000, () => { if (logoutTxt.scene) { logoutTxt.setText('GÜVENLİ ÇIKIŞ'); logoutTxt.setFontSize(17); } });
  });
  c.add(scene.add.text(rx + rw / 2, T0 + 330, (window.IS_MOBILE_PAGE ? 'Çıkışta ilerlemen otomatik kaydedilir' : 'ESC: menüyü kapat\nÇıkışta ilerlemen otomatik kaydedilir'), { fontSize: '11px', color: '#9a8f78', align: 'center' }).setOrigin(0.5, 0));

  // Engelleme ayarları: menünün içinde, diğer düğmelerle aynı stilde
  makeBtn('🚫 ENGELLEME AYARLARI', T0 + 392, () => {
    uiBox('prefs', 'Engelleme ayarları ');
    socket.emit('prefsGet');
  });

  c.setDepth(5);
  updateEscMenu();
  fetchEscRooms();
  escMenuTimer = scene.time.addEvent({
    delay: 400, loop: true,
    callback: () => {
      updateEscMenu();
      if (Date.now() - escRoomsPollAt > 3000) fetchEscRooms();
    }
  });
}

// Profil değerlerini canlı günceller; başarım ve sunucu satırları sadece değiştiğinde yeniden çizilir.
function updateEscMenu() {
  if (!escMenuContainer || !escRefs) return;
  const scene = escMenuScene, r = escRefs;
  const uname = (playerNameText && playerNameText.text) || 'Oyuncu';
  const eq = equippedItems || {};
  r.name.setText(uname);
  r.name.setFontSize(uname.length > 14 ? 17 : (uname.length > 10 ? 21 : 26));
  r.cls.setText(`${eq.character ? itemDisplayName(eq.character) : 'Karakter yok'}  •  ${eq.character === 'lightcaos' ? 'Işık Savaşçısı' : eq.character === 'moonghostcaos' ? 'Ruh Avcısı' : 'Neon Okçu'}`);
  r.lvl.setText(`${playerLevel}`);
  r.lvl.setFontSize(playerLevel >= 100 ? 16 : (playerLevel >= 10 ? 21 : 26));

  // Parlak, cilalı XP çubuğu
  const maxed = playerLevel >= maxLevel;
  const ratio = maxed ? 1 : Phaser.Math.Clamp(playerXp / Math.max(1, playerXpMax), 0, 1);
  const xbx = r.xpPos.x, xby = r.xpPos.y, xbw = 222, xbh = 16, xtop = xby - xbh / 2;
  const xg = r.xpG;
  xg.clear();
  xg.fillStyle(0x000000, 0.55); xg.fillRoundedRect(xbx + 1, xtop + 2, xbw, xbh, 6);
  xg.fillStyle(0x04100b, 1);    xg.fillRoundedRect(xbx, xtop, xbw, xbh, 6);
  if (ratio > 0) {
    const fw = Math.max(12, xbw * ratio);
    xg.fillStyle(0x16a870, 1);    xg.fillRoundedRect(xbx, xtop, fw, xbh, 6);
    xg.fillStyle(0x39ff9a, 0.55); xg.fillRoundedRect(xbx + 1, xtop + 1, Math.max(0, fw - 2), xbh * 0.5, 5);
    xg.fillStyle(0xffffff, 0.22); xg.fillRoundedRect(xbx + 3, xtop + 2, Math.max(0, fw - 6), 3, 2);
    xg.fillStyle(0x000000, 0.25); xg.fillRect(xbx + 2, xtop + xbh - 5, Math.max(0, fw - 4), 3);
  }
  xg.lineStyle(1, 0x000000, 0.55);
  for (let i = 1; i < 4; i++) xg.lineBetween(xbx + xbw * i / 4, xtop + 2, xbx + xbw * i / 4, xtop + xbh - 2);
  xg.lineStyle(2, 0xb8862b, 1);   xg.strokeRoundedRect(xbx, xtop, xbw, xbh, 6);
  xg.lineStyle(1, 0xffffff, 0.18); xg.strokeRoundedRect(xbx + 1.5, xtop + 1.5, xbw - 3, xbh - 3, 5);
  r.xpT.setText(maxed ? 'MAKS' : `${playerXp} / ${playerXpMax} XP`);

  // Bilgi plakaları ("Silah" sadece kuşanılmışsa görünür)
  const rw0 = r.rows;
  rw0[0].value.setText(`${gold}`).setColor('#ffd700');
  rw0[1].value.setText(`${bossKills}  (toplam ${totalBossKills})`).setColor('#ff9a9a');
  rw0[2].value.setText(pvpEnabled ? 'AÇIK' : 'KAPALI').setColor(pvpEnabled ? '#7dff9a' : '#ff8a7a');
  rw0[3].value.setText(currentServerName()).setColor('#8de0ff');
  rw0[4].c.setVisible(!!eq.weapon);
  if (eq.weapon) rw0[4].value.setText(itemDisplayName(eq.weapon)).setColor('#ffffff');

  // Başarımlar (görev hedeflerine göre gerçek durum)
  const achSig = QUESTS.map(q => (claimedQuests.includes(q.id) || totalBossKills >= q.target) ? 1 : 0).join('');
  if (r.sig.ach !== achSig) {
    r.sig.ach = achSig;
    r.ach.removeAll(true);
    QUESTS.forEach((q, i) => {
      const done = achSig[i] === '1';
      const cx = r.achPos.x + 44 + i * 100, cy = r.achPos.y + 36;
      const gg = scene.add.graphics();
      gg.fillStyle(done ? 0x7a0f0f : 0x2a2622, 1); gg.fillRoundedRect(cx - 40, cy - 34, 80, 68, 8);
      gg.fillStyle(0xffffff, done ? 0.14 : 0.05); gg.fillRoundedRect(cx - 38, cy - 32, 76, 24, 6);
      gg.lineStyle(2.5, done ? 0xd7a62e : 0x5a5246, 1); gg.strokeRoundedRect(cx - 40, cy - 34, 80, 68, 8);
      const ic = scene.add.text(cx, cy - 2, ACHIEVEMENT_ICONS[i % ACHIEVEMENT_ICONS.length], { fontSize: '32px', padding: { x: 2, y: 6 } }).setOrigin(0.5);
      if (!done) ic.setAlpha(0.3);
      const lb = scene.add.text(cx, cy + 46, q.name, { fontFamily: AQW_FONT, fontSize: '11px', color: done ? '#ffe9a8' : '#7a7266', fontStyle: 'bold', align: 'center', wordWrap: { width: 92 } }).setOrigin(0.5, 0);
      r.ach.add([gg, ic, lb]);
    });
  }

  // Sunucu satırları (gerçek canlı sayılar)
  const rooms = (escRooms && escRooms.rooms) || [];
  const roomSig = currentServerId() + '|' + rooms.map(x => `${x.id}:${x.count}:${x.full ? 1 : 0}`).join(',');
  if (r.sig.rooms !== roomSig) {
    r.sig.rooms = roomSig;
    r.rooms.removeAll(true);
    if (!rooms.length) {
      r.rooms.add(scene.add.text(r.rx + r.rw / 2, r.roomsTop + 40, 'Sunucu listesi alınıyor...', { fontSize: '12px', color: '#9a8f78' }).setOrigin(0.5));
    }
    rooms.forEach((room, i) => {
      const y = r.roomsTop + i * 48 + 21;
      const isCur = room.id === currentServerId();
      const bg = scene.add.graphics();
      const draw = (hover) => {
        bg.clear();
        bg.fillStyle(isCur ? 0x1a2a1a : (hover ? 0x2a2418 : 0x151515), 0.96);
        bg.fillRoundedRect(r.rx, y - 21, r.rw, 42, 8);
        bg.lineStyle(isCur ? 2 : 1.5, isCur ? 0x55ff88 : (hover ? 0xffd700 : 0x8a6a2f), 0.95);
        bg.strokeRoundedRect(r.rx, y - 21, r.rw, 42, 8);
      };
      draw(false);
      r.rooms.add(bg);
      r.rooms.add(scene.add.text(r.rx + 14, y - 6, `⚔️ ${room.name}`, { fontFamily: AQW_FONT, fontSize: '16px', color: isCur ? '#8dffb0' : '#ffffff', fontStyle: 'bold', stroke: '#000000', strokeThickness: 2, padding: { x: 0, y: 2 } }).setOrigin(0, 0.5));
      const stat = isCur ? 'BURADASIN' : (room.full ? 'DOLU' : 'GEÇ →');
      r.rooms.add(scene.add.text(r.rx + 14, y + 11, stat, { fontSize: '10px', color: isCur ? '#55ff88' : (room.full ? '#ff6a6a' : '#ffd700'), fontStyle: 'bold' }).setOrigin(0, 0.5));
      r.rooms.add(scene.add.text(r.rx + r.rw - 14, y, `${room.count}`, { fontFamily: AQW_FONT, fontSize: '22px', color: '#ffe9a8', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 }).setOrigin(1, 0.5));
      r.rooms.add(scene.add.text(r.rx + r.rw - 14 - String(room.count).length * 13 - 8, y + 2, 'oyuncu', { fontSize: '10px', color: '#9a8f78' }).setOrigin(1, 0.5));
      if (!isCur && !room.full) {
        const hit = scene.add.rectangle(r.rx + r.rw / 2, y, r.rw, 42, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
        hit.on('pointerover', () => draw(true));
        hit.on('pointerout', () => draw(false));
        hit.on('pointerdown', () => escSwitchServer(scene, room.id));
        r.rooms.add(hit);
      }
    });
  }
}

function closeEscMenu() {
  if (escMenuTimer) { escMenuTimer.remove(false); escMenuTimer = null; }
  if (escRefs && escRefs.fx && escMenuScene && escMenuScene.tweens) escMenuScene.tweens.killTweensOf(escRefs.fx);
  if (escMenuContainer) {
    escMenuContainer.destroy();
    escMenuContainer = null;
  }
  escRefs = null;
}

// ---------------- GÖREVLER ----------------

const QUEST_ROW_H = Math.min(84, Math.floor(560 / Math.max(1, QUESTS.length)));

function renderQuestList(scene, container) {
  container.removeAll(true);
  const cw = 456, ch = QUEST_ROW_H - 8, left = -cw / 2;
  const doneCount = QUESTS.filter(q => claimedQuests.includes(q.id)).length;
  container.add(scene.add.text(0, -20, `Toplam boss: ${totalBossKills}   •   Alınan ödül: ${doneCount}/${QUESTS.length}`, {
    fontFamily: AQW_FONT, fontSize: '13px', color: '#d8b56a', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3
  }).setOrigin(0.5));

  QUESTS.forEach((q, i) => {
    const cy = i * QUEST_ROW_H + ch / 2;
    const claimed = claimedQuests.includes(q.id);
    const progress = Math.min(totalBossKills, q.target);
    const ratio = Phaser.Math.Clamp(progress / q.target, 0, 1);
    const canClaim = !claimed && progress >= q.target;
    const accent = claimed ? 0x55ff88 : (canClaim ? 0xffd700 : 0x8a6a2f);

    // Kart: gölge + koyu gövde + cam parlaması + (alınabilirse) altın ışıltı + çift kontur
    const card = scene.add.graphics();
    card.fillStyle(0x000000, 0.45);   card.fillRoundedRect(left + 2, cy - ch / 2 + 4, cw, ch, 10);
    card.fillStyle(claimed ? 0x10231a : 0x1c1410, 0.97); card.fillRoundedRect(left, cy - ch / 2, cw, ch, 10);
    if (canClaim) { card.fillStyle(0xffd700, 0.1); card.fillRoundedRect(left, cy - ch / 2, cw, ch, 10); }
    card.fillStyle(0xffffff, 0.06);   card.fillRoundedRect(left + 3, cy - ch / 2 + 3, cw - 6, ch * 0.36, 7);
    card.lineStyle(canClaim ? 3 : 2, accent, 1); card.strokeRoundedRect(left, cy - ch / 2, cw, ch, 10);
    card.lineStyle(1, 0x000000, 0.6); card.strokeRoundedRect(left + 3, cy - ch / 2 + 3, cw - 6, ch - 6, 7);
    container.add(card);

    // Sol: madalyon (ikon). Alınmışsa yeşil tik rozeti.
    const mx = left + 40;
    const med = scene.add.graphics();
    med.fillStyle(0x000000, 0.5);      med.fillCircle(mx + 1, cy + 3, 27);
    med.fillStyle(0x3a2408, 1);        med.fillCircle(mx, cy, 27);
    med.fillStyle(claimed ? 0x2fbf62 : (canClaim ? 0xf0c040 : 0x9a7b3f), 1); med.fillCircle(mx, cy, 24.5);
    med.fillStyle(0x15100c, 1);        med.fillCircle(mx, cy, 20.5);
    med.fillStyle(0xffffff, 0.14);     med.fillEllipse(mx, cy - 10, 30, 12);
    container.add(med);
    const ic = scene.add.text(mx, cy, ACHIEVEMENT_ICONS[i % ACHIEVEMENT_ICONS.length], { fontSize: '26px', padding: { x: 2, y: 6 } }).setOrigin(0.5);
    if (!claimed && !canClaim) ic.setAlpha(0.45);
    container.add(ic);
    if (claimed) {
      const tick = scene.add.graphics();
      tick.fillStyle(0x000000, 1);  tick.fillCircle(mx + 19, cy + 19, 10);
      tick.fillStyle(0x2fbf62, 1);  tick.fillCircle(mx + 19, cy + 19, 8.5);
      tick.lineStyle(2.5, 0xffffff, 1);
      tick.beginPath(); tick.moveTo(mx + 15, cy + 19); tick.lineTo(mx + 18, cy + 22); tick.lineTo(mx + 24, cy + 15); tick.strokePath();
      container.add(tick);
    }

    // Orta: görev adı + ilerleme çubuğu (parlak, bevel'li)
    const tx = left + 80, bw = 232, bh = 16, by = cy + 13;
    container.add(scene.add.text(tx, cy - 14, q.name, {
      fontFamily: AQW_FONT, fontSize: '16px', fontStyle: 'bold', color: claimed ? '#9dffb4' : '#ffe9a8', stroke: '#000000', strokeThickness: 3
    }).setOrigin(0, 0.5));
    const bar = scene.add.graphics();
    bar.fillStyle(0x000000, 0.55);  bar.fillRoundedRect(tx + 1, by - bh / 2 + 2, bw, bh, 6);
    bar.fillStyle(0x0a0706, 1);     bar.fillRoundedRect(tx, by - bh / 2, bw, bh, 6);
    if (ratio > 0) {
      const fw = Math.max(12, bw * ratio);
      const base = claimed ? 0x1fa85a : (canClaim ? 0xd9a21b : 0x8b5cf6);
      const lite = claimed ? 0x7dffb0 : (canClaim ? 0xfff1a8 : 0xc4a8ff);
      bar.fillStyle(base, 1);       bar.fillRoundedRect(tx, by - bh / 2, fw, bh, 6);
      bar.fillStyle(lite, 0.5);     bar.fillRoundedRect(tx + 1, by - bh / 2 + 1, Math.max(0, fw - 2), bh * 0.48, 5);
      bar.fillStyle(0x000000, 0.22); bar.fillRect(tx + 2, by + bh / 2 - 5, Math.max(0, fw - 4), 3);
    }
    bar.lineStyle(1, 0x000000, 0.5);
    for (let k = 1; k < 4; k++) bar.lineBetween(tx + bw * k / 4, by - bh / 2 + 2, tx + bw * k / 4, by + bh / 2 - 2);
    bar.lineStyle(1.5, 0xb8862b, 1); bar.strokeRoundedRect(tx, by - bh / 2, bw, bh, 6);
    container.add(bar);
    container.add(scene.add.text(tx + bw / 2, by, `${progress} / ${q.target} boss`, {
      fontFamily: AQW_FONT, fontSize: '11px', fontStyle: 'bold', color: '#ffffff', stroke: '#000000', strokeThickness: 3
    }).setOrigin(0.5));

    // Sağ: ödül / al düğmesi
    const bx = left + cw - 74;
    if (claimed) makeActionButton(scene, container, bx, cy, 118, 36, 'ALINDI ✔', 'off');
    else if (canClaim) makeActionButton(scene, container, bx, cy, 118, 36, `AL  •  +${q.reward}`, 'go', () => socket.emit('claimQuest', q.id));
    else makeActionButton(scene, container, bx, cy, 118, 36, `Ödül: ${q.reward}`, 'off');
  });
}

function openQuests(scene) {
  questsScene = scene;
  questsContainer = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);

  const panelW = 520, panelH = 74 + QUESTS.length * QUEST_ROW_H + 46;
  drawPanelFrame(scene, questsContainer, panelW, panelH, 0xFFD700);
  addPanelTitle(scene, questsContainer, panelH, 'Görevler');

  const listContainer = scene.add.container(0, -panelH / 2 + 74).setName('questList');
  questsContainer.add(listContainer);
  renderQuestList(scene, listContainer);

  addCloseButton(scene, questsContainer, panelH, () => closeQuests());

  questsContainer.setDepth(3);
}

function refreshQuestsPanel() {
  if (!questsContainer || !questsScene) return;
  const listContainer = questsContainer.getByName('questList');
  if (listContainer) renderQuestList(questsScene, listContainer);
}

function closeQuests() {
  if (questsContainer) {
    questsContainer.destroy();
    questsContainer = null;
  }
}

// ---------------- BİLGİ PENCERESİ (Duyurular / Takvim gibi tanıtım amaçlı) ----------------

function openInfoPopup(scene, title, lines) {
  infoContainer = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);

  const panelW = 380, panelH = 280;
  drawPanelFrame(scene, infoContainer, panelW, panelH, 0xFFD700);
  addPanelTitle(scene, infoContainer, panelH, title);

  const bodyText = scene.add.text(0, -10, lines.join('\n\n'), {
    fontSize: '13px', color: '#ffffff', align: 'center', wordWrap: { width: panelW - 40 }
  }).setOrigin(0.5, 0.3);
  infoContainer.add(bodyText);

  addCloseButton(scene, infoContainer, panelH, () => closeInfoPopup());

  infoContainer.setDepth(3);
}

function closeInfoPopup() {
  if (infoContainer) {
    infoContainer.destroy();
    infoContainer = null;
  }
}

// ---------------- BİLDİRİM (TOAST) ----------------

function showToast(scene, message) {
  const toastText = scene.add.text(GAME_WIDTH / 2, 90, message, {
    fontSize: '16px', color: '#ffd700', fontStyle: 'bold',
    backgroundColor: '#000000cc', padding: { x: 12, y: 6 }
  }).setOrigin(0.5).setDepth(10);

  scene.tweens.add({
    targets: toastText,
    y: 60,
    alpha: 0,
    duration: 2200,
    delay: 800,
    ease: 'Power1',
    onComplete: () => toastText.destroy()
  });
}

// ---------------- AQW TARZI ENVANTER (grid + nadirlik renkleri + tooltip) ----------------

let inventoryScene = null;
let inventoryTooltip = null;

function drawItemSlotIcon(scene, container, cx, cy, size, item) {
  const rarityColor = RARITY_COLORS[item.rarity] || 0x999999;

  // Destansı/Efsanevi eşyalar ikonun arkasında yumuşak bir parlama alır.
  if (item.rarity === 'epic' || item.rarity === 'legendary') {
    const glow = scene.add.graphics();
    glow.fillStyle(rarityColor, item.rarity === 'legendary' ? 0.22 : 0.16);
    glow.fillCircle(cx, cy, size * 0.42);
    container.add(glow);
  }

  const frame = drawFancyFrame(scene, container, cx, cy, size, rarityColor);

  const visual = getItemVisual(item.id);
  const textureKey = visual.textureKey || visual.icon || 'icon_potion';
  const icon = scene.add.image(cx, cy, textureKey).setDisplaySize(size * 0.62, size * 0.62);
  if (visual.tint) icon.setTint(visual.tint);
  container.add(icon);

  if (item.quantity > 1) {
    const qtyBg = scene.add.graphics();
    qtyBg.fillStyle(0x000000, 0.75);
    qtyBg.fillRoundedRect(cx + size / 2 - 22, cy + size / 2 - 15, 20, 14, 3);
    container.add(qtyBg);
    const qty = scene.add.text(cx + size / 2 - 4, cy + size / 2 - 8, `x${item.quantity}`, { fontSize: '10px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(1, 0.5);
    container.add(qty);
  }

  return frame;
}

function isItemEquipped(item, equipped) {
  if (item.type === 'weapon') return equipped.weapon === item.id;
  if (item.type === 'armor') return equipped.armor === item.id;
  if (item.type === 'accessory') return equipped.accessory === item.id;
  if (item.type === 'character') return equipped.character === item.id;
  return false;
}

function showItemTooltip(scene, container, x, y, item) {
  hideItemTooltip();
  const rarityColor = RARITY_COLORS[item.rarity] || 0x999999;
  const nameLine = itemDisplayName(item.id);
  const statLines = [];
  if (item.attackPower) statLines.push(`Saldırı: +${item.attackPower}`);
  if (item.defense) statLines.push(`Savunma: +${item.defense}`);
  if (item.heal) statLines.push(`İyileşme: +${item.heal} can`);

  const tt = scene.add.container(x, y);
  const w = 150, h = 40 + statLines.length * 15;
  const bg = scene.add.graphics();
  bg.fillStyle(0x0a0a0a, 0.95);
  bg.fillRoundedRect(-w / 2, 0, w, h, 6);
  bg.lineStyle(1.5, rarityColor, 1);
  bg.strokeRoundedRect(-w / 2, 0, w, h, 6);
  bg.lineStyle(1, 0x000000, 0.6);
  bg.strokeRoundedRect(-w / 2 + 2, 2, w - 4, h - 4, 4);
  tt.add(bg);

  const nameText = scene.add.text(0, 8, nameLine, { fontSize: '12px', color: `#${rarityColor.toString(16).padStart(6, '0')}`, fontStyle: 'bold', align: 'center' }).setOrigin(0.5, 0);
  const rarityText = scene.add.text(0, 22, RARITY_LABELS[item.rarity] || '', { fontSize: '10px', color: '#aaaaaa', align: 'center' }).setOrigin(0.5, 0);
  tt.add([nameText, rarityText]);

  statLines.forEach((line, i) => {
    const statText = scene.add.text(0, 36 + i * 15, line, { fontSize: '11px', color: '#ffffff', align: 'center' }).setOrigin(0.5, 0);
    tt.add(statText);
  });

  tt.setDepth(20);
  container.add(tt);
  inventoryTooltip = tt;
}

function hideItemTooltip() {
  if (inventoryTooltip) {
    inventoryTooltip.destroy();
    inventoryTooltip = null;
  }
}

// ---------------- ENVANTER (AQW tarzı: alt alta satırlar + büyük önizleme) ----------------
const INVENTORY_TABS = [
  { id: 'all', label: 'Tümü' }, { id: 'character', label: 'Karakter' }
];
let invState = { scroll: 0, selectedId: null, hoverId: null };
let inventoryBrowser = null;

function getInventoryListItems() {
  const eq = equippedItems || {};
  // Katalogda olmayan (kaldırılmış) eşyalar listelenmez
  let list = (inventoryItems || []).filter(i => i && CONTENT.items[i.id]).map(i => ({ ...i, desc: CONTENT.items[i.id].desc || '' }));
  if (activeInventoryTab !== 'all') list = list.filter(i => i.type === activeInventoryTab);
  list.sort((a, b) => (isItemEquipped(b, eq) ? 1 : 0) - (isItemEquipped(a, eq) ? 1 : 0));
  return list;
}

function inventoryActionFor(item) {
  if (item.type === 'potion') {
    return { label: 'KULLAN', mode: 'go', onClick: () => socket.emit('usePotion', item.id) };
  }
  const equipped = isItemEquipped(item, equippedItems || {});
  if (item.type === 'character') {
    // Tek karakter var: çıkarılamaz
    return equipped ? { label: '★ KUŞANIK', mode: 'off' } : { label: 'KUŞAN', mode: 'go', onClick: () => socket.emit('equipItem', item.id) };
  }
  return equipped
    ? { label: 'ÇIKAR', mode: 'warn', onClick: () => socket.emit('unequipItem', item.type) }
    : { label: 'KUŞAN', mode: 'go', onClick: () => socket.emit('equipItem', item.id) };
}

function refreshInventoryPanel() {
  if (!inventoryContainer || !inventoryScene) return;
  closeInventory();
  openInventory(inventoryScene, inventoryItems, equippedItems);
}

function openInventory(scene, inventory, equipped) {
  inventoryScene = scene;
  inventoryItems = inventory || inventoryItems || [];
  inventoryContainer = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);

  const panelW = 660, panelH = 480;
  drawPanelFrame(scene, inventoryContainer, panelW, panelH, 0xFFD700);
  addPanelTitle(scene, inventoryContainer, panelH, 'Envanter');

  // Sekmeler (liste alanının üstünde)
  const tabsY = -panelH / 2 + 62;
  const listLeft = -panelW / 2 + 22;
  const tabW = ITEM_LIST.w / INVENTORY_TABS.length;
  const tabTexts = [];
  INVENTORY_TABS.forEach((tab, i) => {
    const tx = listLeft + tabW * (i + 0.5);
    const active = tab.id === activeInventoryTab;
    const label = scene.add.text(tx, tabsY, tab.label, {
      fontFamily: AQW_FONT, fontSize: '15px', color: active ? '#ffd700' : '#aaaaaa', fontStyle: active ? 'bold' : 'normal'
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    label.on('pointerdown', () => {
      activeInventoryTab = tab.id;
      invState.scroll = 0;
      tabTexts.forEach(t => t.text.setStyle({ color: t.id === tab.id ? '#ffd700' : '#aaaaaa', fontStyle: t.id === tab.id ? 'bold' : 'normal' }));
      if (inventoryBrowser) inventoryBrowser.renderAll();
    });
    tabTexts.push({ id: tab.id, text: label });
    inventoryContainer.add(label);
  });

  inventoryBrowser = buildItemBrowser(scene, inventoryContainer, {
    panelW, panelH, state: invState,
    getItems: getInventoryListItems,
    rightText: (it) => it.type === 'weapon' ? `ATK ${it.attackPower || 0}` : (it.type === 'character' ? 'Karakter' : ''),
    tag: (it) => isItemEquipped(it, equippedItems || {})
      ? { text: '★ KUŞANIK', color: '#ffd700' }
      : { text: ITEM_TYPE_LABELS[it.type] || '', color: '#9a8f78' },
    actionFor: inventoryActionFor,
    footer: () => `${getInventoryListItems().length} eşya`
  });

  addCloseButton(scene, inventoryContainer, panelH, () => closeInventory());

  inventoryContainer.setDepth(3);
  inventoryOpen = true;
}

function closeInventory() {
  if (inventoryBrowser) {
    inventoryBrowser.destroy();
    inventoryBrowser = null;
  }
  hideItemTooltip();
  if (inventoryContainer) {
    inventoryContainer.destroy();
    inventoryContainer = null;
  }
  inventoryOpen = false;
}

// Skill kullanıldığında karakterden hedefe (boss ya da oyuncu) doğru uçan
// GEÇİCİ bir "mermi" efekti. Şimdilik procedural bir top kullanıyor;
// SKILL_PROJECTILE_TEXTURE sabiti üzerinden ileride gerçek PNG'yle
// değiştirilebilir (bkz. o sabitin tanımlandığı yerdeki not).
function fireSkillProjectile(scene, fromX, fromY, toX, toY, tintColor, onArrive) {
  const projectile = scene.add.sprite(fromX, fromY, SKILL_PROJECTILE_TEXTURE).setDepth(4);
  if (tintColor !== undefined) projectile.setTint(tintColor);

  const distance = Phaser.Math.Distance.Between(fromX, fromY, toX, toY);
  const duration = Phaser.Math.Clamp(distance * 1.1, 120, 380);

  scene.tweens.add({
    targets: projectile,
    x: toX,
    y: toY,
    duration,
    ease: 'Linear',
    onComplete: () => {
      projectile.destroy();
      if (onArrive) onArrive();
    }
  });
}

// ---- Saldırı efektleri: ay şeklinde kılıç izi + vuruş dumanı ----
// Harici resim gerektirmez; dokular ilk kullanımda canvas ile çizilir.
// Sadece görsel: hasar, cooldown, hedef seçimi gibi hiçbir mantığa dokunmaz.
function ensureSlashTextures(scene) {
  if (!scene.textures.exists('slashCrescent')) {
    const S = 128;
    const mk = (r, cx, cutR, cutX) => {
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const g = c.getContext('2d');
      g.beginPath(); g.arc(cx, S / 2, r, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(cutX, S / 2, cutR, 0, Math.PI * 2); g.fill();
      return c;
    };
    const tex = scene.textures.createCanvas('slashCrescent', S, S);
    const ctx = tex.getContext();
    // dış parlama + camgöbeği kenar
    ctx.shadowColor = '#33ddff'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#22ccff';
    ctx.drawImage(mk(60, 60, 54, 40), 0, 0);
    // içi beyaz
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.globalCompositeOperation = 'source-over';
    const white = mk(56, 60, 57, 40);
    const wg = white.getContext('2d');
    wg.globalCompositeOperation = 'source-in';
    wg.fillStyle = '#ffffff'; wg.fillRect(0, 0, S, S);
    ctx.drawImage(white, 0, 0);
    tex.refresh();
  }
  if (!scene.textures.exists('hitPuff')) {
    const S = 128;
    const tex = scene.textures.createCanvas('hitPuff', S, S);
    const ctx = tex.getContext();
    const blobs = [
      [64, 70, 34, '#fff4f0'], [40, 62, 24, '#ffffff'], [88, 60, 26, '#fff0ee'],
      [58, 42, 24, '#ffffff'], [80, 40, 20, '#ffe6e6'], [30, 84, 16, '#f6dede'], [96, 84, 16, '#f6dede']
    ];
    blobs.forEach(([x, y, r, col]) => {
      const gr = ctx.createRadialGradient(x, y, r * 0.3, x, y, r);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    });
    tex.refresh();
  }
}

// facing: 1 = sağa, -1 = sola
function showSlashCrescent(scene, x, y, facing) {
  if (!scene || !scene.textures) return;
  ensureSlashTextures(scene);
  const f = facing < 0 ? -1 : 1;
  const slash = scene.add.image(x + f * 34, y - 4, 'slashCrescent');
  slash.setDepth(6).setScale(0.8 * f, 0.8).setAlpha(1).setAngle(-35 * f);
  scene.tweens.add({
    targets: slash,
    scaleX: 1.4 * f, scaleY: 1.4,
    angle: 25 * f,
    alpha: { value: 0, ease: 'Cubic.easeIn' },  // önce parlak kalır, sonra söner
    duration: 340,
    ease: 'Cubic.easeOut',
    onComplete: () => slash.destroy()
  });
}

function showHitPuff(scene, x, y) {
  if (!scene || !scene.textures) return;
  ensureSlashTextures(scene);
  const puff = scene.add.image(x, y - 6, 'hitPuff');
  puff.setDepth(5).setScale(0.4).setAlpha(0.95);
  scene.tweens.add({
    targets: puff,
    scale: 1.1,
    y: y - 22,
    alpha: 0,
    duration: 420,
    ease: 'Quad.easeOut',
    onComplete: () => puff.destroy()
  });
}

// ---- Skill efektleri (SADECE GÖRSEL: hasar, cooldown, menzil mantığına dokunmaz) ----
function fxDot(scene, x, y, color, size, depth = 6) {
  if (!scene.textures.exists('fxDot')) {
    const tex = scene.textures.createCanvas('fxDot', 64, 64);
    const ctx = tex.getContext();
    const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.7)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 64, 64);
    tex.refresh();
  }
  return scene.add.image(x, y, 'fxDot').setTint(color).setDisplaySize(size, size)
    .setDepth(depth).setBlendMode(Phaser.BlendModes.ADD);
}

function fxFade(scene, obj, props, duration) {
  scene.tweens.add({ targets: obj, alpha: 0, ease: 'Cubic.easeOut', duration, ...props, onComplete: () => obj.destroy() });
}

function fxBurst(scene, x, y, color, count, radius, size) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const r = radius * (0.5 + Math.random() * 0.5);
    fxFade(scene, fxDot(scene, x, y, color, size), {
      x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, scale: 0
    }, 300 + Math.random() * 250);
  }
}

function fxRing(scene, x, y, color, radius, duration) {
  const ring = scene.add.circle(x, y, radius).setStrokeStyle(4, color, 1).setScale(0.15).setDepth(5);
  fxFade(scene, ring, { scale: 1 }, duration);
}

// Kuyruklu mermi
function fxBolt(scene, fromX, fromY, toX, toY, color, size, duration, onArrive) {
  const head = fxDot(scene, fromX, fromY, color, size);
  const core = fxDot(scene, fromX, fromY, 0xffffff, size * 0.45, 7);
  let lastTrail = 0;
  scene.tweens.add({
    targets: [head, core], x: toX, y: toY, duration, ease: 'Quad.easeIn',
    onUpdate: () => {
      if (scene.time.now - lastTrail < 20) return;
      lastTrail = scene.time.now;
      fxFade(scene, fxDot(scene, head.x + Phaser.Math.Between(-5, 5), head.y + Phaser.Math.Between(-5, 5), color, size * 0.7, 5), { scale: 0 }, 260);
    },
    onComplete: () => {
      if (!head.active) return;
      head.destroy(); core.destroy();
      onArrive();
    }
  });
}

// Skill başlarken karakterin ayağında parlama
function fxCast(scene, skillId, x, y) {
  const skill = SKILLS.concat(KAELEN_SKILLS, REDCAOS_SKILLS, MOONGHOST_SKILLS, LIGHTCAOS_SKILLS).find(s => s.id === skillId);
  if (!skill || skillId === 1) return;
  if (skillId > 40) { fxRing(scene, x, y, LC_GOLD, 45, 350); return; }
  if (skillId > 30) { fxCastMoonGhost(scene, skillId, x, y); return; }
  if (skillId > 20) { fxCastRedCaos(scene, skillId, x, y); return; } // RedCaos: neon aura
  if (skillId > 10) { // Kaelen: çift aura
    fxRing(scene, x, y + 20, 0xffffff, 26, 260);
    fxRing(scene, x, y + 20, skill.color, 55, 450);
    fxBurst(scene, x, y, skill.color, skillId === 11 ? 5 : 16, 55, 14);
    return;
  }
  fxRing(scene, x, y + 20, skill.color, 34, 350);
  fxBurst(scene, x, y, skill.color, 8, 35, 12);
}

function castSkillFx(scene, skillId, fromX, fromY, toX, toY, color) {
  if (skillId > 40) { castLightCaosFx(scene, skillId, fromX, fromY, toX, toY, 'me'); return; }
  fxCast(scene, skillId, fromX, fromY);
  const hit = () => {
    showAttackEffect(scene, toX, toY, color);
    showHitPuff(scene, toX, toY);
    const light = fxDot(scene, toX, toY, color, 170, 4).setAlpha(0.8);
    fxFade(scene, light, {}, 450);
  };

  if (skillId > 30) {
    castMoonGhostFx(scene, skillId, fromX, fromY, toX, toY, hit);
  } else if (skillId > 20) {
    castRedCaosFx(scene, skillId, fromX, fromY, toX, toY, color, hit, { miss: false });
  } else if (skillId > 10) {
    castKaelenFx(scene, skillId, fromX, fromY, toX, toY, color, hit);
  } else if (skillId === 2) { // Ateş Topu
    fxBolt(scene, fromX, fromY, toX, toY, color, 40, 300, () => {
      hit();
      fxFade(scene, fxDot(scene, toX, toY, 0xffdd55, 60), { scale: 3 }, 250);
      fxBurst(scene, toX, toY, 0xff3300, 16, 70, 22);
      fxBurst(scene, toX, toY, 0xffcc00, 10, 45, 14);
      fxRing(scene, toX, toY, color, 60, 350);
    });
  } else if (skillId === 3) { // Buz Zinciri
    const links = 12;
    for (let i = 1; i <= links; i++) {
      scene.time.delayedCall(i * 18, () => {
        const t = i / links;
        const link = scene.add.ellipse(Phaser.Math.Linear(fromX, toX, t), Phaser.Math.Linear(fromY, toY, t), 18, 10)
          .setStrokeStyle(3, color, 1).setDepth(6)
          .setRotation(Math.atan2(toY - fromY, toX - fromX) + (i % 2) * 0.7);
        fxFade(scene, link, {}, 450);
      });
    }
    scene.time.delayedCall(links * 18, () => {
      hit();
      for (let i = 0; i < 7; i++) {
        const spike = scene.add.triangle(toX - 36 + i * 12, toY + 26, 0, 30, 6, 0, 12, 30, 0xbbeeff, 0.9)
          .setStrokeStyle(1, color).setOrigin(0.5, 1).setDepth(5).setScale(1, 0);
        scene.tweens.add({
          targets: spike, scaleY: 0.8 + Math.random() * 0.7, duration: 140, ease: 'Back.easeOut',
          onComplete: () => fxFade(scene, spike, { delay: 300 }, 300)
        });
      }
      fxRing(scene, toX, toY, color, 55, 400);
      fxBurst(scene, toX, toY, 0xddffff, 12, 55, 10);
    });
  } else if (skillId === 5) { // Yıkım Darbesi
    fxBolt(scene, toX - 90, toY - 230, toX, toY, color, 72, 380, () => {
      hit();
      fxRing(scene, toX, toY, color, 110, 500);
      fxRing(scene, toX, toY, 0xffffff, 70, 350);
      fxBurst(scene, toX, toY, color, 24, 110, 26);
      fxBurst(scene, toX, toY, 0xffffff, 10, 60, 14);
      fxFade(scene, fxDot(scene, toX, toY, color, 120, 4), { scale: 4 }, 400);
      scene.cameras.main.shake(220, 0.008);
    });
  } else { // Kılıç Vuruşu: eski mermi + kıvılcım
    fireSkillProjectile(scene, fromX, fromY, toX, toY, color, () => {
      hit();
      fxBurst(scene, toX, toY, 0xffee99, 8, 40, 9);
    });
  }
}

// Şifa Dalgası: karakteri takip eden halkalar ve yükselen artılar
function fxHeal(scene, target, color) {
  fxFade(scene, fxDot(scene, target.x, target.y, color, 90, 4), { scale: 2.2 }, 500);
  for (let i = 0; i < 3; i++) {
    scene.time.delayedCall(i * 140, () => { if (target.active) fxRing(scene, target.x, target.y + 16, color, 55, 450); });
  }
  for (let i = 0; i < 10; i++) {
    scene.time.delayedCall(i * 60, () => {
      if (!target.active) return;
      const plus = scene.add.text(target.x + Phaser.Math.Between(-28, 28), target.y + Phaser.Math.Between(-5, 28), '+',
        { fontSize: '20px', color: '#66ff99', fontStyle: 'bold' }).setOrigin(0.5).setDepth(7);
      fxFade(scene, plus, { y: plus.y - 50 }, 700);
    });
  }
}

// ---------------- KAELEN SKILL EFEKTLERİ ----------------
// İki nokta arasında titrek yıldırım çizer
function fxLightning(scene, x1, y1, x2, y2, color) {
  const g = scene.add.graphics().setDepth(7);
  const pts = [{ x: x1, y: y1 }];
  for (let i = 1; i < 8; i++) {
    pts.push({ x: Phaser.Math.Linear(x1, x2, i / 8) + Phaser.Math.Between(-18, 18), y: Phaser.Math.Linear(y1, y2, i / 8) + Phaser.Math.Between(-18, 18) });
  }
  pts.push({ x: x2, y: y2 });
  [[12, color, 0.35], [5, color, 1], [2, 0xffffff, 1]].forEach(([w, c, a]) => {
    g.lineStyle(w, c, a);
    g.strokePoints(pts);
  });
  fxFade(scene, g, {}, 320);
}

function fxSlash(scene, x, y, angle, color, length) {
  const outer = scene.add.ellipse(x, y, length, 14, color, 0.9).setRotation(angle).setDepth(6).setScale(0.1, 1);
  const inner = scene.add.ellipse(x, y, length * 0.8, 4, 0xffffff, 1).setRotation(angle).setDepth(7).setScale(0.1, 1);
  [outer, inner].forEach(o => scene.tweens.add({
    targets: o, scaleX: 1, duration: 110, ease: 'Cubic.easeOut',
    onComplete: () => fxFade(scene, o, { scaleY: 0.1 }, 220)
  }));
}

function castKaelenFx(scene, skillId, fromX, fromY, toX, toY, color, hit) {
  if (skillId === 11) { // Gölge Kesiği: X şeklinde çift kesik
    hit();
    fxSlash(scene, toX, toY, -0.75, color, 110);
    scene.time.delayedCall(90, () => fxSlash(scene, toX, toY, 0.75, color, 110));
    fxBurst(scene, toX, toY, color, 10, 55, 10);
  } else if (skillId === 12) { // Yıldırım Mızrağı
    for (let i = 0; i < 3; i++) {
      scene.time.delayedCall(i * 80, () => {
        fxLightning(scene, fromX, fromY, toX, toY, color);
        fxLightning(scene, toX + Phaser.Math.Between(-60, 60), toY - 220, toX, toY, color);
      });
    }
    hit();
    fxRing(scene, toX, toY, color, 75, 400);
    fxBurst(scene, toX, toY, 0xffffff, 18, 85, 14);
    scene.cameras.main.shake(160, 0.005);
  } else if (skillId === 13) { // Kan Girdabı: dönerek daralan küreler
    for (let i = 0; i < 24; i++) {
      const start = (Math.PI * 2 * i) / 12;
      const orb = fxDot(scene, toX, toY, i % 2 ? color : 0xff5577, 20);
      scene.tweens.addCounter({
        from: 0, to: 1, duration: 550, delay: i * 14,
        onUpdate: t => {
          const v = t.getValue(), r = 90 * (1 - v), a = start + v * 7;
          orb.setPosition(toX + Math.cos(a) * r, toY + Math.sin(a) * r * 0.6);
        },
        onComplete: () => orb.destroy()
      });
    }
    scene.time.delayedCall(850, () => {
      hit();
      fxRing(scene, toX, toY, color, 90, 450);
      fxBurst(scene, toX, toY, color, 22, 90, 18);
    });
  } else { // Kılıç Yağmuru
    for (let i = 0; i < 9; i++) {
      scene.time.delayedCall(i * 70, () => {
        const x = toX + (i === 8 ? 0 : Phaser.Math.Between(-75, 75));
        const y = toY + (i === 8 ? 0 : Phaser.Math.Between(-30, 30));
        const size = i === 8 ? 2.2 : 1;
        const sword = scene.add.container(x, y - 260, [
          scene.add.triangle(0, 0, 0, 0, 14, 0, 7, 46, 0xeaffff),
          scene.add.rectangle(0, -24, 24, 5, color),
          scene.add.rectangle(0, -34, 5, 16, color)
        ]).setDepth(7).setScale(size);
        scene.tweens.add({
          targets: sword, y, duration: 220, ease: 'Quad.easeIn',
          onComplete: () => {
            fxRing(scene, x, y + 16, color, 40 * size, 300);
            fxBurst(scene, x, y + 16, color, 7, 40 * size, 10);
            fxFade(scene, sword, { delay: 150 }, 250);
            if (i === 8) {
              hit();
              fxRing(scene, x, y, 0xffffff, 130, 550);
              scene.cameras.main.shake(300, 0.012);
            }
          }
        });
      });
    }
  }
}

// Anka Nefesi: açılan kanatlar ve yükselen alevler
function fxPhoenix(scene, target, color) {
  const x = target.x, y = target.y;
  [-1, 1].forEach(side => {
    for (let i = 0; i < 5; i++) {
      const feather = scene.add.ellipse(x, y, 58 - i * 6, 11, i % 2 ? 0x9feaff : color, 0.95)
        .setDepth(6).setOrigin(side > 0 ? 0 : 1, 0.5).setRotation(side * (0.5 - i * 0.28)).setScale(0.1, 1);
      scene.tweens.add({ targets: feather, scaleX: 1.3, duration: 260, delay: i * 35, ease: 'Back.easeOut',
        onComplete: () => fxFade(scene, feather, { y: y - 30, delay: 200 }, 350) });
    }
  });
  for (let i = 0; i < 18; i++) {
    scene.time.delayedCall(i * 40, () => {
      const flame = fxDot(scene, x + Phaser.Math.Between(-30, 30), y + 28, i % 2 ? 0x9feaff : color, 22);
      fxFade(scene, flame, { y: y - 60, scale: 0 }, 650);
    });
  }
  fxRing(scene, x, y + 16, color, 75, 550);
  fxHolyCircle(scene, target);
}

// Ayak altında dönen beyazımsı büyü çemberi (karakteri takip eder)
function fxHolyCircle(scene, target) {
  const footY = () => target.y + target.displayHeight * 0.4;
  const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setDepth(0.97);
  scene.tweens.addCounter({
    from: 0, to: 1, duration: 1600,
    onUpdate: tween => {
      if (!target.active) return;
      const v = tween.getValue();
      const grow = Math.min(1, v * 4);              // hızlıca açılır
      const alpha = v < 0.7 ? 1 : (1 - v) / 0.3;    // sonda söner
      const rx = 68 * grow, ry = rx * 0.42;
      g.clear().setPosition(target.x, footY());
      [[1.2, 0.08], [1, 0.14], [0.65, 0.2], [0.35, 0.3]].forEach(([m, a]) => {
        g.fillStyle(0xeaf6ff, a * alpha);
        g.fillEllipse(0, 0, rx * 2 * m, ry * 2 * m);
      });
      g.lineStyle(3, 0xffffff, alpha);
      g.strokeEllipse(0, 0, rx * 2, ry * 2);
      g.lineStyle(1.5, 0xbfe6ff, 0.9 * alpha);
      g.strokeEllipse(0, 0, rx * 1.5, ry * 1.5);
      // dönen ışık noktaları
      for (let i = 0; i < 8; i++) {
        const a = v * 6 + (Math.PI * 2 * i) / 8;
        g.fillStyle(0xffffff, alpha);
        g.fillCircle(Math.cos(a) * rx * 0.87, Math.sin(a) * ry * 0.87, 3);
      }
    },
    onComplete: () => g.destroy()
  });
  // yerden yükselen beyaz ışıltılar
  for (let i = 0; i < 16; i++) {
    scene.time.delayedCall(i * 70, () => {
      if (!target.active) return;
      const dot = fxDot(scene, target.x + Phaser.Math.Between(-55, 55), footY() + Phaser.Math.Between(-12, 12), 0xffffff, 10);
      fxFade(scene, dot, { y: dot.y - 55, scale: 0 }, 700);
    });
  }
}

// ---------------- KAELEN: ZIRH ELEKTRİĞİ + MAVİ ANKA PETİ ----------------
const kaelenAuras = new Map(); // oyuncu -> { sparks, pet, ... }

function createKaelenAura(scene, sprite) {
  const pet = scene.add.container(sprite.x, sprite.y);
  const add = o => { o.setBlendMode(Phaser.BlendModes.ADD); pet.add(o); return o; };
  // Yuvarlak parıltı
  add(scene.add.circle(0, 0, 24, 0x1e78ff, 0.16));
  add(scene.add.circle(0, 0, 15, 0x33bbff, 0.22));
  const halo = add(scene.add.circle(0, 0, 21).setStrokeStyle(2, 0x66ddff, 0.7));
  // Kanatlar
  const wings = [-1, 1].map(side => {
    const g = scene.add.graphics();
    [[0x1466ff, 30, -20], [0x25a8ff, 27, -10], [0x7fe4ff, 21, -1]].forEach(([color, len, dy]) => {
      g.fillStyle(color, 0.85);
      g.fillTriangle(side * 4, -3, side * len, dy, side * 8, 7);
    });
    return add(g);
  });
  // Kuyruk tüyleri, gövde, baş
  const body = scene.add.graphics();
  body.fillStyle(0x1e90ff, 0.8);
  [-7, 0, 7].forEach((dx, i) => body.fillTriangle(-3, 6, 3, 6, dx, i === 1 ? 30 : 23));
  body.fillStyle(0x9feaff, 1);
  body.fillEllipse(0, 2, 11, 16);
  body.fillCircle(0, -9, 5);
  body.fillStyle(0xffffff, 1);
  body.fillTriangle(-2, -13, 2, -13, 0, -21);
  body.fillCircle(0, -9, 2);
  add(body);
  const sparks = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  return { pet, wings, halo, sparks, nextSpark: 0, nextTrail: 0, sparkAt: { x: sprite.x, y: sprite.y } };
}

// Kılıcın resimdeki yeri (karakter sağa bakarken, merkeze göre oran).
// Elektrik kılıca tam oturmazsa sadece bu sayıları değiştir.
const KAELEN_SWORD = { x1: 0.12, y1: 0.08, x2: 0.45, y2: -0.22 };

function drawSwordSparks(g, sprite) {
  const facing = sprite.scaleX < 0 ? -1 : 1;
  const w = sprite.displayWidth, h = sprite.displayHeight;
  const s = KAELEN_SWORD;
  // Zırhtakiyle aynı: kılıç boyunca rastgele noktalarda küçük, ince kıvılcımlar
  const count = Phaser.Math.Between(1, 3);
  for (let n = 0; n < count; n++) {
    const t = Math.random();
    let x = sprite.x + facing * w * Phaser.Math.Linear(s.x1, s.x2, t);
    let y = sprite.y + h * Phaser.Math.Linear(s.y1, s.y2, t);
    const pts = [{ x, y }];
    for (let j = 0; j < 3; j++) {
      x += Phaser.Math.Between(-7, 7);
      y += Phaser.Math.Between(-7, 7);
      pts.push({ x, y });
    }
    g.lineStyle(3, 0x1e90ff, 0.45);
    g.strokePoints(pts);
    g.lineStyle(1, 0xd8f6ff, 1);
    g.strokePoints(pts);
  }
}

function drawArmorSparks(g, sprite) {
  g.clear();
  const w = sprite.displayWidth * 0.22, h = sprite.displayHeight * 0.3;
  const count = Phaser.Math.Between(1, 3);
  for (let i = 0; i < count; i++) {
    let x = sprite.x + Phaser.Math.FloatBetween(-w, w);
    let y = sprite.y + Phaser.Math.FloatBetween(-h, h);
    const pts = [{ x, y }];
    for (let j = 0; j < 3; j++) {
      x += Phaser.Math.Between(-7, 7);
      y += Phaser.Math.Between(-7, 7);
      pts.push({ x, y });
    }
    g.lineStyle(3, 0x1e90ff, 0.45);
    g.strokePoints(pts);
    g.lineStyle(1, 0xd8f6ff, 1);
    g.strokePoints(pts);
  }
}

function updateKaelenAuras(scene) {
  const wanted = new Map();
  if (player && player.active && !isDead && equippedItems.character === 'kaelen') wanted.set('me', player);
  for (const id in otherPlayers) {
    const o = otherPlayers[id];
    if (o.active && o.equipped && o.equipped.character === 'kaelen') wanted.set(id, o);
  }
  kaelenAuras.forEach((aura, key) => {
    if (wanted.has(key)) return;
    aura.pet.destroy();
    aura.sparks.destroy();
    kaelenAuras.delete(key);
  });
  const now = scene.time.now;
  wanted.forEach((sprite, key) => {
    let aura = kaelenAuras.get(key);
    if (!aura) {
      aura = createKaelenAura(scene, sprite);
      kaelenAuras.set(key, aura);
    }
    // Pet karakterin arkasında süzülür
    const facing = sprite.scaleX < 0 ? -1 : 1;
    const tx = sprite.x - facing * 50;
    const ty = sprite.y - 18 + Math.sin(now / 350) * 6;
    aura.pet.x = Phaser.Math.Linear(aura.pet.x, tx, 0.08);
    aura.pet.y = Phaser.Math.Linear(aura.pet.y, ty, 0.08);
    aura.pet.setDepth(sprite.depth - 0.02);
    const flap = 0.75 + Math.sin(now / 130) * 0.25;
    aura.wings.forEach(wing => { wing.scaleX = flap; });
    aura.halo.setScale(1 + Math.sin(now / 250) * 0.1);
    aura.sparks.setDepth(sprite.depth + 0.01);
    if (now >= aura.nextSpark) {
      if (Math.random() < 0.6) drawArmorSparks(aura.sparks, sprite);
      else aura.sparks.clear();
      if (sprite.equipped ? sprite.equipped.weapon : equippedItems.weapon) drawSwordSparks(aura.sparks, sprite);
      aura.nextSpark = now + 110;
      aura.sparkAt = { x: sprite.x, y: sprite.y };
    }
    // Yürürken kıvılcımlar karakterle birlikte hareket etsin
    aura.sparks.setPosition(sprite.x - aura.sparkAt.x, sprite.y - aura.sparkAt.y);
    if (now >= aura.nextTrail) {
      aura.nextTrail = now + 120;
      const dot = fxDot(scene, aura.pet.x + Phaser.Math.Between(-6, 6), aura.pet.y + 18, 0x33aaff, 9, sprite.depth - 0.03);
      fxFade(scene, dot, { y: dot.y + 16, scale: 0 }, 450);
    }
  });
}

// ======================================================================
// ======================================================================
// ---------------- MOONGHOSTCAOS KARAKTERİ + RUH EFEKTLERİ -------------
// PNG'ler (server.js yanına): gbc = duruş, gbc1-gbc3 = yürüme,
// gbca1-gbca3 = saldırı.
// ======================================================================
const MG_CHAR = {
  id: 'moonghostcaos',
  height: 1.0,       // karakter boyu (RedCaos'a göre). Büyük/küçük gelirse değiştir: 0.8, 1.2 ...
  facesRight: true   // PNG'deki karakter SOLA bakıyorsa false yap
};
const MG_COLOR = 0x9d6bff;  // mor ruh
const MG_SOUL = 0x66e0ff;   // buz mavisi ruh
const MG_DARK = 0x2a0a4a;
let mgTexturesReady = false;

function isMoonGhost(equipped) {
  return !!(equipped && equipped.character === MG_CHAR.id && mgTexturesReady);
}

// PNG'ler hangi boyutta olursa olsun RedCaos boyuna küçültülmüş kopyalarını üretir.
function buildMoonGhostTextures(scene) {
  const map = {
    mg_idle: 'gbc', mg_w1: 'gbc1', mg_w2: 'gbc2', mg_w3: 'gbc3',
    mg_a1: 'gbca1', mg_a2: 'gbca2', mg_a3: 'gbca3'
  };
  const missing = Object.values(map).filter(k => !scene.textures.exists(k));
  mgTexturesReady = missing.length === 0;
  if (!mgTexturesReady) {
    console.warn('MoonGhostCaos görselleri eksik (server.js ile aynı klasöre koy): ' + missing.join(', '));
    if (equippedItems && equippedItems.character === MG_CHAR.id) {
      scene.time.delayedCall(1500, () => showToast(scene, 'MoonGhostCaos görselleri bulunamadı: ' + missing.join(', ')));
    }
    return;
  }
  const baseH = (scene.textures.exists('rc1') ? scene.textures.get('rc1').getSourceImage().height : 150) * MG_CHAR.height;
  Object.entries(map).forEach(([key, srcKey]) => {
    if (scene.textures.exists(key)) return;
    const img = scene.textures.get(srcKey).getSourceImage();
    const k = baseH / img.height;
    const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const tex = scene.textures.createCanvas(key, w, h);
    const ctx = tex.getContext();
    ctx.imageSmoothingQuality = 'high';
    if (!MG_CHAR.facesRight) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(img, 0, 0, w, h);
    tex.refresh();
  });
  if (!scene.anims.exists('mg_walk')) {
    scene.anims.create({ key: 'mg_walk', frames: ['mg_w1', 'mg_w2', 'mg_w3', 'mg_w2'].map(key => ({ key })), frameRate: 7, repeat: -1 });
    scene.anims.create({ key: 'mg_attack', frames: [{ key: 'mg_a1', duration: 40 }, { key: 'mg_a2', duration: 60 }, { key: 'mg_a3', duration: 120 }], frameRate: 12, repeat: 0 });
  }
}

// Kıvrılarak uçan ruh parçası (kuyruklu). o: { dur, bend, color, size, delay, ease }
function fxSoulWisp(scene, x1, y1, x2, y2, o, onArrive) {
  o = o || {};
  const color = o.color || MG_SOUL, size = o.size || 26;
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const bend = o.bend !== undefined ? o.bend : Phaser.Math.Between(-90, 90);
  const cx = (x1 + x2) / 2 - (dy / len) * bend, cy = (y1 + y2) / 2 + (dx / len) * bend;
  scene.time.delayedCall(o.delay || 0, () => {
    const glow = fxDot(scene, x1, y1, color, size * 1.8, 7).setAlpha(0.85);
    const core = fxDot(scene, x1, y1, 0xffffff, size * 0.6, 7.2);
    let last = 0;
    scene.tweens.addCounter({
      from: 0, to: 1, duration: o.dur || 450, ease: o.ease || 'Sine.easeIn',
      onUpdate: tw => {
        const t = tw.getValue(), u = 1 - t;
        const x = u * u * x1 + 2 * u * t * cx + t * t * x2;
        const y = u * u * y1 + 2 * u * t * cy + t * t * y2;
        glow.setPosition(x, y);
        core.setPosition(x, y);
        if (scene.time.now - last < 24) return;
        last = scene.time.now;
        fxFade(scene, fxDot(scene, x, y, color, size, 6.8).setAlpha(0.75), { scale: 0, y: y - 12 }, 320);
      },
      onComplete: () => {
        glow.destroy();
        core.destroy();
        if (onArrive) onArrive();
      }
    });
  });
}

// Dalgalanan ruh bağı: (x1,y1) ile (x2,y2) arasında
function fxSoulTether(scene, x1, y1, x2, y2, duration) {
  const g = scene.add.graphics().setDepth(6.5).setBlendMode(Phaser.BlendModes.ADD);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  scene.tweens.addCounter({
    from: 0, to: 1, duration,
    onUpdate: tw => {
      const v = tw.getValue();
      const reach = Math.min(1, v * 4);
      const a = v > 0.8 ? (1 - v) / 0.2 : 1;
      g.clear();
      [[MG_DARK, 14, 0.55], [MG_COLOR, 6, 0.8], [MG_SOUL, 3, 1], [0xffffff, 1.2, 0.9]].forEach(([col, w, al], s) => {
        g.lineStyle(w, col, al * a);
        g.beginPath();
        for (let i = 0; i <= 26; i++) {
          const t = (i / 26) * reach;
          const wave = Math.sin(t * 14 - v * 30 + s * 1.7) * 18 * Math.sin(Math.PI * (i / 26));
          const px = x1 + dx * t + nx * wave, py = y1 + dy * t + ny * wave;
          if (i) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.strokePath();
      });
    },
    onComplete: () => g.destroy()
  });
}

// Yerde dönen ruh girdabı
function fxSoulVortex(scene, x, y, radius, duration) {
  const g = scene.add.graphics({ x, y }).setDepth(0.98).setBlendMode(Phaser.BlendModes.ADD);
  scene.tweens.addCounter({
    from: 0, to: 1, duration,
    onUpdate: tw => {
      const v = tw.getValue();
      const grow = Math.min(1, v * 4);
      const a = v > 0.85 ? (1 - v) / 0.15 : 1;
      g.clear();
      g.fillStyle(MG_DARK, 0.5 * a);
      g.fillEllipse(0, 0, radius * 2 * grow, radius * grow);
      for (let arm = 0; arm < 5; arm++) {
        g.lineStyle(3, arm % 2 ? MG_SOUL : MG_COLOR, 0.95 * a);
        g.beginPath();
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const ang = v * 11 + (Math.PI * 2 * arm) / 5 + t * 3.4;
          const r = radius * grow * (1 - t * 0.92);
          const px = Math.cos(ang) * r, py = Math.sin(ang) * r * 0.5;
          if (i) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.strokePath();
      }
      g.lineStyle(2, 0xffffff, 0.8 * a);
      g.strokeEllipse(0, 0, radius * 2 * grow, radius * grow);
    },
    onComplete: () => g.destroy()
  });
}

// Kurbanın ruhu (karakterinin hayaleti) bedeninden çekilip boss'un ağzına gider
function fxRipSoul(scene, victim, mx, my) {
  const ghost = scene.add.image(victim.x, victim.y, victim.texture.key)
    .setDepth(6.9).setTint(MG_SOUL).setAlpha(0.85).setBlendMode(Phaser.BlendModes.ADD);
  ghost.setFlipX(victim.scaleX < 0);
  scene.tweens.add({
    targets: ghost, y: victim.y - 45, duration: 180, ease: 'Cubic.easeOut',
    onComplete: () => scene.tweens.add({
      targets: ghost, x: mx, y: my, scaleX: 0.08, scaleY: 0.5, alpha: 0.2,
      angle: victim.x > mx ? -70 : 70, duration: 430, ease: 'Cubic.easeIn',
      onComplete: () => ghost.destroy()
    })
  });
}

// MoonGhost boss saldırısı: girdap -> ruh bağı -> ruh emme. totalMs = vuruş anı.
function fxBossSoulDrain(scene, b, tx, ty, totalMs) {
  const idleH = scene.textures.get(b.idleKey).getSourceImage().height * b.baseScale;
  const mx = b.x, my = b.y - idleH * 0.22;      // boss'un ağzı
  const big = totalMs > 800;                   // alan saldırısı mı, hızlı vuruş mu
  const still = () => boss === b && b.active;

  fxSoulVortex(scene, tx, ty + 30, big ? 100 : 55, totalMs + 500);
  // Şarj: etraftaki ruhlar boss'a toplanır
  const n = big ? 12 : 4;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    fxSoulWisp(scene, mx + Math.cos(a) * 170, my + Math.sin(a) * 110, mx, my,
      { dur: Math.max(200, totalMs * 0.7), delay: i * (big ? 35 : 10), color: i % 2 ? MG_COLOR : MG_SOUL, size: big ? 18 : 12, bend: 70 });
  }

  scene.time.delayedCall(Math.max(0, totalMs - 220), () => {
    if (!still()) return;
    fxSoulTether(scene, mx, my, tx, ty, big ? 1000 : 750);
  });

  scene.time.delayedCall(totalMs, () => {
    if (!still()) return;
    fxRing(scene, tx, ty, MG_COLOR, big ? 120 : 70, 450);
    fxRing(scene, tx, ty, MG_SOUL, big ? 70 : 40, 300);
    fxBurst(scene, tx, ty, MG_COLOR, big ? 20 : 8, big ? 100 : 60, 18);
    // Alanda / hedefte kalan oyuncuların ruhu çekilir
    const all = [player].concat(Object.values(otherPlayers));
    all.forEach(v => {
      if (!v || !v.active) return;
      const dx = (v.x - tx) / 90, dy = (v.y - ty) / 60;
      if (dx * dx + dy * dy > 1) return;
      fxRipSoul(scene, v, mx, my);
      if (v === player) {
        const veil = scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x3a0a6a, 0.32).setDepth(2.9);
        fxFade(scene, veil, {}, 500);
      }
    });
    const count = big ? 14 : 6;
    for (let i = 0; i < count; i++) {
      fxSoulWisp(scene, tx + Phaser.Math.Between(-35, 35), ty + Phaser.Math.Between(-25, 35), mx, my,
        { dur: 500, delay: i * 30, color: i % 3 ? MG_SOUL : MG_COLOR, size: 20, bend: Phaser.Math.Between(-130, 130) });
    }
    // Ruhları yutan boss parlar
    scene.time.delayedCall(560, () => {
      if (!still()) return;
      fxFade(scene, fxDot(scene, mx, my, MG_SOUL, 90, 7).setAlpha(0.9), { scale: 3 }, 350);
      fxRing(scene, mx, my, MG_COLOR, 95, 420);
      b.setTint(0xc9a6ff);
      scene.time.delayedCall(160, () => { if (still()) b.clearTint(); });
    });
    if (big) scene.cameras.main.shake(260, 0.008);
  });
}

// ---- MoonGhostCaos görselleri (koddan çizilir, PNG gerekmez) ----
function mgEnsureArt(scene) {
  if (scene.textures.exists('mgCrescent')) return;
  // Hilal
  let tex = scene.textures.createCanvas('mgCrescent', 96, 96);
  let g = tex.getContext();
  g.shadowColor = '#bfe9ff'; g.shadowBlur = 12; g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(48, 48, 34, 0, Math.PI * 2); g.fill();
  g.shadowBlur = 0; g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.arc(63, 40, 31, 0, Math.PI * 2); g.fill();
  tex.refresh();
  // Hayalet
  tex = scene.textures.createCanvas('mgGhost', 72, 96);
  g = tex.getContext();
  const grad = g.createLinearGradient(0, 8, 0, 92);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(225,240,255,0.85)');
  grad.addColorStop(1, 'rgba(200,220,255,0)');
  g.shadowColor = '#cfe8ff'; g.shadowBlur = 10; g.fillStyle = grad;
  g.beginPath();
  g.moveTo(10, 40);
  g.bezierCurveTo(10, 0, 62, 0, 62, 40);
  g.bezierCurveTo(64, 62, 70, 74, 62, 90);
  g.quadraticCurveTo(52, 70, 46, 86);
  g.quadraticCurveTo(38, 66, 30, 92);
  g.quadraticCurveTo(24, 70, 10, 88);
  g.bezierCurveTo(2, 72, 8, 60, 10, 40);
  g.fill();
  g.shadowBlur = 0; g.fillStyle = '#14002e';
  [[26, 34], [46, 34]].forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y, 5, 8, 0, 0, Math.PI * 2); g.fill(); });
  g.beginPath(); g.ellipse(36, 52, 6, 9, 0, 0, Math.PI * 2); g.fill();
  tex.refresh();
  // Dolunay
  tex = scene.textures.createCanvas('mgMoon', 256, 256);
  g = tex.getContext();
  const halo = g.createRadialGradient(128, 128, 70, 128, 128, 127);
  halo.addColorStop(0, 'rgba(190,170,255,0.9)');
  halo.addColorStop(1, 'rgba(120,90,255,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 256, 256);
  const face = g.createRadialGradient(105, 100, 10, 128, 128, 82);
  face.addColorStop(0, '#ffffff'); face.addColorStop(1, '#cfc6f5');
  g.fillStyle = face; g.beginPath(); g.arc(128, 128, 80, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(130,115,180,0.35)';
  [[100, 95, 17], [155, 120, 23], [115, 160, 13], [165, 172, 9], [140, 78, 8], [82, 135, 10]].forEach(([x, y, r]) => {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  });
  tex.refresh();
}

function mgImg(scene, x, y, key, tint, size, depth) {
  mgEnsureArt(scene);
  const img = scene.add.image(x, y, key).setTint(tint).setDepth(depth === undefined ? 7 : depth).setBlendMode(Phaser.BlendModes.ADD);
  img.setScale(size / img.height);
  return img;
}

// (x1,y1) -> (x2,y2) uçan hilal ya da hayalet. o: { key, dur, size, bend, delay, spin, color }
function mgFly(scene, x1, y1, x2, y2, o, onArrive) {
  scene.time.delayedCall(o.delay || 0, () => {
    const ghost = o.key === 'mgGhost';
    const body = mgImg(scene, x1, y1, o.key, o.color, o.size, 7.3);
    const glow = fxDot(scene, x1, y1, o.color, o.size * 1.3, 7.1).setAlpha(0.55);
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const bend = o.bend || 0;
    const cx = (x1 + x2) / 2 - (dy / len) * bend, cy = (y1 + y2) / 2 + (dx / len) * bend;
    let last = 0;
    scene.tweens.addCounter({
      from: 0, to: 1, duration: o.dur || 400, ease: 'Sine.easeIn',
      onUpdate: tw => {
        const t = tw.getValue(), u = 1 - t;
        const x = u * u * x1 + 2 * u * t * cx + t * t * x2;
        const y = u * u * y1 + 2 * u * t * cy + t * t * y2 + (ghost ? Math.sin(t * 18) * 9 : 0);
        body.setPosition(x, y);
        glow.setPosition(x, y);
        if (ghost) body.setRotation(Math.sin(t * 14) * 0.25).setFlipX(dx < 0);
        else body.rotation += (o.spin || 0.45);
        if (scene.time.now - last < 28) return;
        last = scene.time.now;
        const trail = mgImg(scene, x, y, o.key, o.color, o.size * 0.9, 6.9).setAlpha(0.5).setRotation(body.rotation);
        fxFade(scene, trail, { scale: trail.scale * 0.35 }, 280);
        fxFade(scene, fxDot(scene, x + Phaser.Math.Between(-9, 9), y + Phaser.Math.Between(-9, 9), 0xffffff, 6, 7), { scale: 0, y: y - 14 }, 330);
      },
      onComplete: () => {
        body.destroy();
        glow.destroy();
        if (onArrive) onArrive();
      }
    });
  });
}

// İsabet: çapraz hilal kesikleri + şok halkaları + dağılan ay tozu
function fxSoulHit(scene, x, y, s) {
  fxFade(scene, fxDot(scene, x, y, 0xffffff, 60 * s, 7).setAlpha(0.95), { scale: 2.4 }, 220);
  fxRing(scene, x, y, MG_COLOR, 70 * s, 420);
  fxRing(scene, x, y, MG_SOUL, 45 * s, 320);
  fxRing(scene, x, y, 0xffffff, 26 * s, 220);
  [-1, 1].forEach(side => {
    const slash = mgImg(scene, x, y, 'mgCrescent', side > 0 ? MG_SOUL : 0xd9ccff, 60 * s, 7.4).setRotation(side * 0.9);
    fxFade(scene, slash, { scale: slash.scale * 2.4, rotation: side * 3.4 }, 340);
  });
  fxBurst(scene, x, y, MG_SOUL, Math.round(10 * s), 75 * s, 13);
  fxBurst(scene, x, y, MG_COLOR, Math.round(8 * s), 55 * s, 16);
}

// Vurulan hedefin (boss/oyuncu) hayaleti bedeninden kopup sana çekilir
function mgPullSoul(scene, x, y, toX, toY) {
  const cands = [boss].concat(Object.values(otherPlayers));
  const v = cands.find(o => o && o.active && Math.hypot(o.x - x, o.y - y) < 70);
  if (!v) return;
  const soul = scene.add.image(v.x, v.y, v.texture.key, v.frame.name)
    .setDepth(6.9).setTint(MG_SOUL).setAlpha(0.75).setBlendMode(Phaser.BlendModes.ADD)
    .setScale(Math.abs(v.scaleX), v.scaleY).setFlipX(v.flipX || v.scaleX < 0);
  scene.tweens.add({
    targets: soul, y: v.y - 35, duration: 220, ease: 'Cubic.easeOut',
    onComplete: () => scene.tweens.add({
      targets: soul, x: toX, y: toY, scaleX: 0.05, scaleY: 0.1, alpha: 0.15, duration: 520, ease: 'Cubic.easeIn',
      onComplete: () => soul.destroy()
    })
  });
}

// Skill başlarken: ayakta ay girdabı + etrafa açılan hilaller
function fxCastMoonGhost(scene, skillId, x, y) {
  const strong = skillId === 33 || skillId === 35;
  fxSoulVortex(scene, x, y + 40, strong ? 80 : 48, strong ? 900 : 480);
  const n = strong ? 6 : 3;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    const c = mgImg(scene, x, y, 'mgCrescent', i % 2 ? MG_SOUL : 0xd9ccff, strong ? 34 : 24, 7).setRotation(a);
    fxFade(scene, c, { x: x + Math.cos(a) * (strong ? 85 : 52), y: y + Math.sin(a) * (strong ? 70 : 42), rotation: a + 4 }, 420);
  }
}

// Ana skill efektleri
function castMoonGhostFx(scene, skillId, fromX, fromY, toX, toY, hit, opts) {
  opts = opts || {};
  mgEnsureArt(scene);
  const miss = !!opts.miss;
  const sy = fromY - 20;
  const land = (s) => {
    if (miss) { fxBurst(scene, toX, toY, MG_COLOR, 6, 32, 9); return; }
    hit();
    fxSoulHit(scene, toX, toY, s);
  };
  const drain = (count) => {
    if (miss) return;
    for (let i = 0; i < count; i++) {
      fxSoulWisp(scene, toX, toY, fromX, sy, { dur: 450, delay: 90 + i * 60, color: i % 2 ? MG_COLOR : MG_SOUL, size: 13 });
    }
  };

  if (skillId === 31) {            // Ruh Oku: dönen ay bıçağı
    mgFly(scene, fromX, sy, toX, toY, { key: 'mgCrescent', color: 0xd9ccff, size: 58, dur: 280, spin: 0.55 }, () => { land(0.9); drain(2); });
    [-45, 45].forEach(bend => fxSoulWisp(scene, fromX, sy, toX, toY, { dur: 300, bend, size: 14, color: MG_SOUL }));
  } else if (skillId === 32) {     // Üçlü Hayalet
    [-130, 0, 130].forEach((bend, i) => mgFly(scene, fromX, sy, toX, toY,
      { key: 'mgGhost', color: i === 1 ? 0xffffff : (i ? MG_SOUL : 0xc9a6ff), size: 68, bend, dur: 460, delay: i * 90 },
      () => { land(i === 2 ? 1.2 : 0.7); if (i === 2) drain(5); }));
  } else if (skillId === 33) {     // Ruh Emme
    fxSoulVortex(scene, toX, toY + 30, 95, 1300);
    fxSoulTether(scene, fromX, sy, toX, toY, 1200);
    scene.time.delayedCall(160, () => fxSoulTether(scene, fromX, sy, toX, toY - 30, 950));
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10;
      mgFly(scene, toX + Math.cos(a) * 110, toY + Math.sin(a) * 80, toX, toY,
        { key: 'mgCrescent', color: i % 2 ? MG_SOUL : MG_COLOR, size: 26, bend: 60, dur: 330, delay: i * 25 });
    }
    scene.time.delayedCall(380, () => {
      land(1.5);
      if (!miss) mgPullSoul(scene, toX, toY, fromX, sy);
      drain(12);
    });
  } else {                         // 35: Ay Kıyameti
    const night = scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH * 2, GAME_HEIGHT * 2, 0x0a0220, 1).setDepth(0.4).setAlpha(0);
    scene.tweens.add({ targets: night, alpha: 0.6, duration: 300, yoyo: true, hold: 1100, onComplete: () => night.destroy() });
    const moon = scene.add.image(toX, toY - 290, 'mgMoon').setDepth(6.4).setAlpha(0).setScale(0.2);
    scene.tweens.add({ targets: moon, alpha: 1, scale: 0.95, y: toY - 235, duration: 520, ease: 'Back.easeOut' });
    fxSoulVortex(scene, toX, toY + 30, 165, 1800);
    for (let i = 0; i < 14; i++) {   // hilal yağmuru
      const gx = toX + Phaser.Math.Between(-110, 110), gy = toY + Phaser.Math.Between(-15, 40);
      mgFly(scene, toX + Phaser.Math.Between(-50, 50), toY - 235, gx, gy,
        { key: 'mgCrescent', color: i % 2 ? MG_SOUL : 0xd9ccff, size: 40, bend: Phaser.Math.Between(-90, 90), dur: 300, delay: 450 + i * 55, spin: 0.6 },
        () => { fxRing(scene, gx, gy, MG_COLOR, 34, 260); fxBurst(scene, gx, gy, MG_SOUL, 4, 30, 10); });
    }
    scene.time.delayedCall(1300, () => {  // son darbe
      const beam = scene.add.rectangle(toX, toY - 90, 70, 330, 0xd9ccff, 0.85).setDepth(6.6).setBlendMode(Phaser.BlendModes.ADD);
      fxFade(scene, beam, { scaleX: 0.05 }, 450);
      land(2.3);
      [140, 200].forEach((r, i) => scene.time.delayedCall(i * 110, () => fxRing(scene, toX, toY + 20, i ? MG_SOUL : 0xffffff, r, 550)));
      for (let i = 0; i < 7; i++) {     // yükselen hayaletler
        const gh = mgImg(scene, toX + (i - 3) * 34, toY + 30, 'mgGhost', i % 2 ? MG_SOUL : 0xc9a6ff, 70, 6.8);
        fxFade(scene, gh, { y: toY - 110 - Phaser.Math.Between(0, 60), x: gh.x + (i - 3) * 18 }, 900);
      }
      fxFade(scene, moon, { scale: 1.5 }, 420);
      if (!miss) scene.cameras.main.shake(380, 0.011);
      drain(10);
    });
  }
}

// Ruh Kalkanı: 6 saniyelik ay kalkanı (güç bonusu süresi kadar)
function fxSoulHeal(scene, target) {
  mgEnsureArt(scene);
  fxSoulVortex(scene, target.x, target.y + 40, 95, 1400);
  for (let i = 0; i < 14; i++) {
    const a = (Math.PI * 2 * i) / 14;
    fxSoulWisp(scene, target.x + Math.cos(a) * 140, target.y + Math.sin(a) * 100, target.x, target.y,
      { dur: 550, delay: i * 40, color: i % 2 ? MG_SOUL : MG_COLOR, size: 16, bend: 90 });
  }
  const dome = scene.add.graphics().setDepth(2.5).setBlendMode(Phaser.BlendModes.ADD);
  const moons = [0, 1, 2, 3, 4].map(() => mgImg(scene, target.x, target.y, 'mgCrescent', 0xe4dcff, 30, 2.6));
  const clean = () => { dome.destroy(); moons.forEach(m => m.destroy()); };
  scene.tweens.addCounter({
    from: 0, to: 6000, duration: 6000,
    onUpdate: tw => {
      if (!target.active) { dome.clear(); moons.forEach(m => m.setVisible(false)); return; }
      const t = tw.getValue();
      const a = Math.min(1, t / 300) * (t > 5200 ? (6000 - t) / 800 : 1);
      const r = Math.abs(target.displayHeight) * 0.66 * (1 + Math.sin(t / 180) * 0.03);
      dome.clear();
      dome.fillStyle(MG_COLOR, 0.13 * a); dome.fillCircle(target.x, target.y, r);
      dome.lineStyle(3, MG_SOUL, 0.85 * a); dome.strokeCircle(target.x, target.y, r);
      dome.lineStyle(1, 0xffffff, 0.6 * a); dome.strokeCircle(target.x, target.y, r * 0.9);
      moons.forEach((m, i) => {
        const ang = t / 420 + (Math.PI * 2 * i) / 5;
        m.setPosition(target.x + Math.cos(ang) * r, target.y + Math.sin(ang) * r).setRotation(ang).setAlpha(a);
      });
    },
    onComplete: clean
  });
}

function castMoonGhostRemote(scene, other, data) {
  if (!other || !other.active || !(data.skillId > 30)) return;
  const hasT = Number.isFinite(data.tx) && Number.isFinite(data.ty);
  const facing = hasT ? (data.tx >= other.x ? 1 : -1) : (other.scaleX < 0 ? -1 : 1);
  other.scaleX = facing;
  const tx = hasT ? data.tx : other.x + facing * 250;
  const ty = hasT ? data.ty : other.y - 10;
  castMoonGhostFx(scene, data.skillId, other.x, other.y, tx, ty, () => {}, {});
}

// ---- Hayalet Ay Zırhı (karakter kuşanıkken sürekli) ----
const mgAuras = new Map();

function mgCreateArmor(scene, sprite) {
  mgEnsureArt(scene);
  const x = sprite.x, y = sprite.y;
  const a = {
    glow: fxDot(scene, x, y, MG_COLOR, 100, 0.55),
    back: scene.add.image(x, y, 'mgMoon').setBlendMode(Phaser.BlendModes.ADD),          // sırtta dolunay
    halo: mgImg(scene, x, y, 'mgCrescent', 0xe4dcff, 60, 1),                            // baş üstü hilal
    shell: scene.add.image(x, y, sprite.texture.key).setTint(MG_SOUL).setBlendMode(Phaser.BlendModes.ADD), // hayalet zırh kabuğu
    plates: [0, 1, 2, 3].map(() => mgImg(scene, x, y, 'mgCrescent', 0xc9a6ff, 30, 1)),  // dönen ay plakaları
    rune: scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setDepth(0.96),
    next: 0, nextGhost: 0, lastX: x, lastY: y
  };
  a.parts = [a.glow, a.back, a.halo, a.shell, a.rune].concat(a.plates);
  return a;
}

function mgUpdateArmor(scene, a, sprite, now) {
  const w = Math.abs(sprite.displayWidth), h = Math.abs(sprite.displayHeight);
  const x = sprite.x, y = sprite.y, d = sprite.depth, flip = sprite.scaleX < 0;
  const pulse = 1 + Math.sin(now / 420) * 0.06;
  a.parts.forEach(p => p.setVisible(sprite.visible));

  a.glow.setDisplaySize(w * 1.1, w * 0.36).setPosition(x, y + h / 2 - 2).setAlpha(0.45 + Math.sin(now / 300) * 0.12);
  a.back.setPosition(x, y - h * 0.18).setDisplaySize(h * 1.15 * pulse, h * 1.15 * pulse).setAlpha(0.3).setDepth(d - 0.03);
  a.halo.setPosition(x, y - h * 0.56 + Math.sin(now / 350) * 3).setDepth(d - 0.015)
    .setRotation(-0.9 + Math.sin(now / 900) * 0.2).setScale((h * 0.34 / a.halo.height) * pulse);

  a.shell.setTexture(sprite.texture.key, sprite.frame.name).setPosition(x, y - 3).setFlipX(flip)
    .setScale(1.1 * pulse, 1.08 * pulse).setAlpha(0.3 + Math.sin(now / 260) * 0.1).setDepth(d - 0.01);

  a.plates.forEach((p, i) => {
    const ang = now / 700 + (Math.PI * 2 * i) / a.plates.length;
    const front = Math.sin(ang) > 0;
    p.setPosition(x + Math.cos(ang) * w * 0.55, y - h * 0.04 + Math.sin(ang) * h * 0.12)
      .setRotation(Math.cos(ang) >= 0 ? 0.15 : Math.PI - 0.15)
      .setScale((h * (front ? 0.22 : 0.17)) / p.height)
      .setAlpha(front ? 0.95 : 0.5).setDepth(d + (front ? 0.012 : -0.012));
  });

  // Yerde dönen ay mührü
  const fy = y + h / 2 - 3, rx = w * 0.62, ry = rx * 0.34;
  a.rune.clear();
  a.rune.lineStyle(2, MG_SOUL, 0.75); a.rune.strokeEllipse(x, fy, rx * 2, ry * 2);
  a.rune.lineStyle(1, 0xd9ccff, 0.7); a.rune.strokeEllipse(x, fy, rx * 1.45, ry * 1.45);
  for (let i = 0; i < 8; i++) {
    const ang = -now / 800 + (Math.PI * 2 * i) / 8;
    a.rune.fillStyle(0xffffff, 0.9);
    a.rune.fillCircle(x + Math.cos(ang) * rx * 0.86, fy + Math.sin(ang) * ry * 0.86, i % 2 ? 1.5 : 2.8);
  }

  // Yürürken hayalet izleri
  if (sprite.visible && now >= a.nextGhost && Math.hypot(x - a.lastX, y - a.lastY) > 4) {
    a.nextGhost = now + 110;
    const after = scene.add.image(x, y, sprite.texture.key, sprite.frame.name)
      .setFlipX(flip).setTint(MG_COLOR).setAlpha(0.45).setBlendMode(Phaser.BlendModes.ADD).setDepth(d - 0.02);
    fxFade(scene, after, { y: y - 10 }, 420);
  }
  a.lastX = x; a.lastY = y;

  // Yükselen minik hayaletler ve ay tozu
  if (sprite.visible && now >= a.next) {
    a.next = now + 260;
    const px = x + Phaser.Math.Between(-w / 2, w / 2), py = y + Phaser.Math.Between(0, h / 2);
    if (Math.random() < 0.35) {
      const gh = mgImg(scene, px, py, 'mgGhost', MG_SOUL, 22, d + 0.02).setAlpha(0.7);
      fxFade(scene, gh, { y: py - 75, x: px + Phaser.Math.Between(-20, 20) }, 1100);
    } else {
      fxFade(scene, fxDot(scene, px, py, 0xe4dcff, 9, d + 0.02), { y: py - 55, scale: 0 }, 900);
    }
  }
}

function updateMoonGhostAuras(scene) {
  const wanted = new Map();
  if (player && player.active && !isDead && isMoonGhost(equippedItems)) wanted.set('me', player);
  for (const id in otherPlayers) {
    const o = otherPlayers[id];
    if (o.active && isMoonGhost(o.equipped)) wanted.set(id, o);
  }
  mgAuras.forEach((a, key) => {
    if (wanted.has(key) && a.glow.active) return;
    a.parts.forEach(p => p.destroy());
    mgAuras.delete(key);
  });
  wanted.forEach((sprite, key) => {
    let a = mgAuras.get(key);
    if (!a) { a = mgCreateArmor(scene, sprite); mgAuras.set(key, a); }
    mgUpdateArmor(scene, a, sprite, scene.time.now);
  });
}

// ---------------- SKILL AÇIKLAMA KUTUSU (mouse üstüne gelince) ----------------
const SKILL_HELP = {
  21: 'Hızlı neon ok. Temel saldırın.',
  22: 'Üç oku birden atar.',
  23: 'Hedefi delen güçlü ok.',
  24: 'Canını yeniler ve 6 sn boyunca saldırını 22 artırır.',
  25: 'Hedefe ok yağmuru indirir. En güçlü saldırın.',
  31: 'Dönen ay bıçağı fırlatır. Temel saldırın.',
  32: 'Üç hayalet farklı yönlerden hedefe saldırır.',
  33: 'Ruh bağı kurar, hedefin hayaletini söküp sana çeker.',
  34: 'Canını yeniler, 6 sn ay kalkanı açar ve saldırını 25 artırır.',
  35: 'Gökten dev ay indirir, hilal yağmuruyla ezer. En güçlü saldırın.'
};
const SKILL_BASE_ATTACK = { 2: 14, 3: 20, 4: 22 }; // skill id'nin onlar basamağı -> karakterin temel saldırısı

function skillHelpLines(sk) {
  const base = SKILL_BASE_ATTACK[Math.floor(sk.id / 10)];
  const lines = [];
  if (sk.type === 'heal') lines.push(`İyileştirme: +${sk.healAmount} can`);
  else if (base) lines.push(`Hasar: ${Math.round(base * sk.dmgMult)}`);
  lines.push(`Bekleme: ${sk.cooldown / 1000} sn` + (sk.range ? `   Menzil: ${sk.range}` : ''));
  return lines;
}

let skillTip = null;
function hideSkillTip() {
  if (skillTip) { skillTip.destroy(); skillTip = null; }
}

// x = kutunun yatay ortası, bottomY = kutunun alt kenarı (oyun koordinatı)
function showSkillTip(scene, sk, x, bottomY) {
  hideSkillTip();
  const W = 250, pad = 10;
  const color = '#' + sk.color.toString(16).padStart(6, '0');
  const title = scene.add.text(pad, pad, `${sk.digit}. ${sk.name}`, { fontFamily: 'Georgia, serif', fontSize: '16px', color, fontStyle: 'bold' });
  const stats = scene.add.text(pad, title.y + title.height + 5, skillHelpLines(sk).join('\n'), { fontSize: '12px', color: '#7dffb0', lineSpacing: 3 });
  const desc = scene.add.text(pad, stats.y + stats.height + 6, SKILL_HELP[sk.id] || (sk.type === 'heal' ? 'Canını yeniler.' : 'Hedefe saldırır.'),
    { fontSize: '12px', color: '#ffffff', wordWrap: { width: W - pad * 2 }, lineSpacing: 2 });
  const H = desc.y + desc.height + pad;
  const bg = scene.add.graphics();
  bg.fillStyle(0x100a18, 0.96); bg.fillRoundedRect(0, 0, W, H, 8);
  bg.lineStyle(2, sk.color, 1); bg.strokeRoundedRect(0, 0, W, H, 8);
  const left = Phaser.Math.Clamp(x - W / 2, 8, scene.scale.width - W - 8);
  skillTip = scene.add.container(left, bottomY - H, [bg, title, stats, desc]).setDepth(30);
}

// ---------------- REDCAOS (3. KARAKTER): NEON OKÇU ----------------
// PNG'ler: rc1-rc4 = yürüme (rc1 = duruş), rcw1 = yay hazırlığı,
// rcw2 = yayı çekmiş/atış pozu. Silah görselin içinde olduğu için ayrıca
// silah kuşanmaya gerek yok. Tüm efektler koddan çizilir (yeni görsel yok).
// ======================================================================
const RC_COLOR = 0x39ff9a;      // ana neon yeşil
const RC_ALT = 0xb8ff4a;        // limon-yeşil vurgu
const RC_CORE = 0xeafff3;       // ok çekirdeği (neredeyse beyaz)
const RC_RELEASE_MS = 230;      // saldırı başladıktan kaç ms sonra ok yaydan çıkar (rcw2 karesi)
// Yayın resimdeki yeri (karakter sağa bakarken, sprite merkezine göre px).
// Ok yayın tam yerinden çıkmazsa sadece bu iki sayıyı değiştir.
const RC_BOW = { x: 58, y: -30 };

let rcTexturesReady = false; // rc1-rc4, rcw1, rcw2 yüklendiyse true (createCharacterAnims içinde kontrol edilir)
function isRedCaos(equipped) {
  return !!(equipped && equipped.character === 'redcaos' && rcTexturesReady);
}

function rcBowOrigin(x, y, facing) {
  return { x: x + facing * RC_BOW.x, y: y + RC_BOW.y };
}

// Neon yeşil, parlayan ok (container). angle: radyan, scale: büyüklük.
function rcMakeArrow(scene, x, y, angle, scale) {
  const c = scene.add.container(x, y).setDepth(7).setRotation(angle).setScale(scale || 1);
  const glow = fxDot(scene, 0, 0, RC_COLOR, 58);
  const g = scene.add.graphics();
  g.lineStyle(8, RC_COLOR, 0.28); g.lineBetween(-32, 0, 18, 0);
  g.lineStyle(3.5, RC_COLOR, 1);  g.lineBetween(-32, 0, 18, 0);
  g.lineStyle(1.5, 0xffffff, 1);  g.lineBetween(-30, 0, 20, 0);
  g.fillStyle(RC_COLOR, 1);  g.fillTriangle(15, -7, 34, 0, 15, 7);
  g.fillStyle(RC_CORE, 1);   g.fillTriangle(18, -3.5, 29, 0, 18, 3.5);
  g.fillStyle(RC_ALT, 0.95);
  g.fillTriangle(-32, 0, -23, -7, -17, 0);
  g.fillTriangle(-32, 0, -23, 7, -17, 0);
  g.fillStyle(RC_COLOR, 0.9); g.fillCircle(-8, 0, 2.2); g.fillCircle(2, 0, 2.2);
  g.setBlendMode(Phaser.BlendModes.ADD);
  c.add([glow, g]);
  return c;
}

// Oku (x1,y1)'den (x2,y2)'ye uçurur: kuyruk izi + kıvılcım. Varınca onArrive.
function rcFlyArrow(scene, x1, y1, x2, y2, opts, onArrive) {
  opts = opts || {};
  const scale = opts.scale || 1;
  const dist = Phaser.Math.Distance.Between(x1, y1, x2, y2);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const arrow = rcMakeArrow(scene, x1, y1, ang, scale);
  const dur = Math.max(110, dist / (opts.speed || 1.6));
  const cos = Math.cos(ang), sin = Math.sin(ang);
  let last = 0;
  scene.tweens.add({
    targets: arrow, x: x2, y: y2, duration: dur, ease: 'Linear',
    onUpdate: () => {
      if (scene.time.now - last < 16) return;
      last = scene.time.now;
      const tx = arrow.x - cos * 22 * scale, ty = arrow.y - sin * 22 * scale;
      fxFade(scene, fxDot(scene, tx, ty, RC_COLOR, 20 * scale, 5), { scale: 0 }, 300);
      fxFade(scene, fxDot(scene, tx, ty, 0xffffff, 7 * scale, 6), { scale: 0 }, 180);
      if (Math.random() < 0.4) {
        fxFade(scene, fxDot(scene, tx + Phaser.Math.Between(-8, 8), ty + Phaser.Math.Between(-8, 8), RC_ALT, 6, 5),
          { y: ty + Phaser.Math.Between(-18, 18), scale: 0 }, 380);
      }
    },
    onComplete: () => {
      if (!arrow.active) return;
      arrow.destroy();
      if (onArrive) onArrive();
    }
  });
  return arrow;
}

// Yay hazırlanırken oka doğru toplanan enerji
function rcCharge(scene, bx, by, strong) {
  const n = strong ? 14 : 7;
  const r = strong ? 62 : 38;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
    const dot = fxDot(scene, bx + Math.cos(a) * r, by + Math.sin(a) * r, i % 2 ? RC_ALT : RC_COLOR, strong ? 14 : 9);
    scene.tweens.add({
      targets: dot, x: bx, y: by, scale: 0.15, alpha: 0.2,
      duration: RC_RELEASE_MS + (strong ? 90 : 0), delay: i * 8, ease: 'Cubic.easeIn',
      onComplete: () => dot.destroy()
    });
  }
  const ring = scene.add.circle(bx, by, strong ? 44 : 26).setStrokeStyle(3, RC_COLOR, 1).setDepth(7);
  ring.setScale(1.6).setAlpha(0.2);
  scene.tweens.add({ targets: ring, scale: 0.25, alpha: 1, duration: RC_RELEASE_MS, ease: 'Cubic.easeIn', onComplete: () => ring.destroy() });
}

// Ok yaydan çıkarken parlama
function rcMuzzle(scene, bx, by, facing, size) {
  size = size || 1;
  fxFade(scene, fxDot(scene, bx, by, RC_CORE, 70 * size, 8), { scale: 2 }, 220);
  fxRing(scene, bx, by, RC_COLOR, 34 * size, 280);
  for (let i = 0; i < 7; i++) {
    const a = (facing > 0 ? 0 : Math.PI) + Phaser.Math.FloatBetween(-0.7, 0.7);
    const d = Phaser.Math.Between(25, 60) * size;
    fxFade(scene, fxDot(scene, bx, by, i % 2 ? RC_ALT : RC_COLOR, 9),
      { x: bx + Math.cos(a) * d, y: by + Math.sin(a) * d, scale: 0 }, 320);
  }
}

// Okun hedefe isabeti: halka + parıltı + yıldız çizgileri
function rcImpact(scene, x, y, s) {
  s = s || 1;
  fxRing(scene, x, y, RC_COLOR, 44 * s, 340);
  fxRing(scene, x, y, 0xffffff, 24 * s, 230);
  fxFade(scene, fxDot(scene, x, y, RC_COLOR, 100 * s, 4), { scale: 1.8 }, 320);
  fxBurst(scene, x, y, RC_COLOR, Math.round(10 * s) + 4, 55 * s, 10);
  fxBurst(scene, x, y, RC_ALT, Math.round(5 * s) + 2, 38 * s, 7);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * i) / 6 + 0.3;
    const spike = scene.add.ellipse(x, y, 46 * s, 3.5, i % 2 ? RC_ALT : RC_COLOR, 0.95)
      .setRotation(a).setDepth(7).setScale(0.2, 1).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: spike, scaleX: 1.5, duration: 140, ease: 'Cubic.easeOut',
      onComplete: () => fxFade(scene, spike, { scaleY: 0.1 }, 200) });
  }
}

// Zeminde dönen neon rün çemberi. follow=true ise anchor sprite'ını takip eder.
function rcRuneCircle(scene, anchor, duration, radius, follow, spin) {
  const sx = anchor.x, sy = anchor.y;
  const footY = () => follow ? anchor.y + anchor.displayHeight * 0.4 : sy + 22;
  const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setDepth(0.97);
  scene.tweens.addCounter({
    from: 0, to: 1, duration,
    onUpdate: tw => {
      if (follow && !anchor.active) return;
      const v = tw.getValue();
      const grow = Math.min(1, v * 5);
      const alpha = v < 0.7 ? 1 : (1 - v) / 0.3;
      const rx = radius * grow, ry = rx * 0.42;
      g.clear().setPosition(follow ? anchor.x : sx, footY());
      [[1.15, 0.07], [0.85, 0.12], [0.5, 0.2]].forEach(([m, a]) => {
        g.fillStyle(RC_COLOR, a * alpha);
        g.fillEllipse(0, 0, rx * 2 * m, ry * 2 * m);
      });
      g.lineStyle(3, RC_COLOR, alpha);        g.strokeEllipse(0, 0, rx * 2, ry * 2);
      g.lineStyle(1.5, RC_CORE, 0.9 * alpha); g.strokeEllipse(0, 0, rx * 1.45, ry * 1.45);
      for (let i = 0; i < 6; i++) {
        const a = v * (spin || 5) + (Math.PI * 2 * i) / 6;
        g.lineStyle(2, RC_ALT, 0.9 * alpha);
        g.lineBetween(Math.cos(a) * rx * 0.45, Math.sin(a) * ry * 0.45, Math.cos(a) * rx * 0.95, Math.sin(a) * ry * 0.95);
      }
      for (let i = 0; i < 8; i++) {
        const a = -v * 6 + (Math.PI * 2 * i) / 8;
        g.fillStyle(0xffffff, alpha);
        g.fillCircle(Math.cos(a) * rx * 0.87, Math.sin(a) * ry * 0.87, 2.8);
      }
    },
    onComplete: () => g.destroy()
  });
}

// Skill başlarken: ayakta neon halka (fxCast içinden çağrılır)
function fxCastRedCaos(scene, skillId, x, y) {
  const strong = skillId === 23 || skillId === 25;
  fxRing(scene, x, y + 20, 0xffffff, 24, 240);
  fxRing(scene, x, y + 20, RC_COLOR, strong ? 78 : 50, 420);
  fxBurst(scene, x, y + 10, RC_COLOR, strong ? 14 : 6, strong ? 60 : 38, 10);
  if (strong) fxBurst(scene, x, y + 10, RC_ALT, 8, 45, 8);
}

// Ana efekt dağıtıcı. hit(): isabet efekti. opts: { facing, miss, remote }
function castRedCaosFx(scene, skillId, fromX, fromY, toX, toY, color, hit, opts) {
  opts = opts || {};
  const facing = opts.facing || (toX >= fromX ? 1 : -1);
  const bow = rcBowOrigin(fromX, fromY, facing);
  const miss = !!opts.miss;
  const landed = miss ? (() => { fxBurst(scene, toX, toY, RC_COLOR, 5, 28, 7); }) : hit;
  const strong = skillId === 23 || skillId === 25;
  rcCharge(scene, bow.x, bow.y, strong);

  if (skillId === 21) { // Neon Ok
    scene.time.delayedCall(RC_RELEASE_MS, () => {
      rcMuzzle(scene, bow.x, bow.y, facing, 1);
      rcFlyArrow(scene, bow.x, bow.y, toX, toY, { scale: 1, speed: 1.8 }, () => {
        landed();
        if (!miss) rcImpact(scene, toX, toY, 1);
      });
    });
  } else if (skillId === 22) { // Üçlü Ok: yelpaze
    scene.time.delayedCall(RC_RELEASE_MS, () => {
      rcMuzzle(scene, bow.x, bow.y, facing, 1.3);
      [-1, 0, 1].forEach((k, i) => {
        scene.time.delayedCall(i * 70, () => {
          const ty = toY + k * 38, tx = toX + (k !== 0 ? -facing * 8 : 0);
          rcFlyArrow(scene, bow.x, bow.y, tx, ty, { scale: 0.9, speed: 1.7 }, () => {
            if (!miss) rcImpact(scene, tx, ty, 0.7);
            if (i === 2) landed();
          });
        });
      });
    });
  } else if (skillId === 23) { // Delici Ok: nişan çizgisi + dev ok + ışın
    const aim = scene.add.graphics().setDepth(6).setBlendMode(Phaser.BlendModes.ADD);
    aim.lineStyle(1.5, RC_COLOR, 0.9); aim.lineBetween(bow.x, bow.y, toX + facing * 90, toY);
    scene.tweens.add({ targets: aim, alpha: { from: 1, to: 0.15 }, duration: 90, yoyo: true, repeat: 3, onComplete: () => aim.destroy() });
    scene.time.delayedCall(RC_RELEASE_MS + 220, () => {
      rcMuzzle(scene, bow.x, bow.y, facing, 1.8);
      scene.cameras.main.shake(90, 0.003);
      const endX = toX + facing * 150, endY = toY + (toY - bow.y) * 0.4;
      const beam = scene.add.graphics().setDepth(6).setBlendMode(Phaser.BlendModes.ADD);
      [[16, 0.22], [8, 0.5], [3, 1]].forEach(([w, a], i) => {
        beam.lineStyle(w, i === 2 ? 0xffffff : RC_COLOR, a);
        beam.lineBetween(bow.x, bow.y, endX, endY);
      });
      fxFade(scene, beam, {}, 420);
      rcFlyArrow(scene, bow.x, bow.y, toX, toY, { scale: 1.9, speed: 2.6 }, () => {
        landed();
        if (miss) return;
        rcImpact(scene, toX, toY, 1.9);
        fxRing(scene, toX, toY + 18, RC_ALT, 110, 520);
        scene.cameras.main.shake(160, 0.006);
        // Zehirli yeşil sis: yukarı süzülen parıltılar
        for (let i = 0; i < 16; i++) {
          scene.time.delayedCall(i * 60, () => {
            const mist = fxDot(scene, toX + Phaser.Math.Between(-40, 40), toY + Phaser.Math.Between(0, 26),
              i % 2 ? RC_COLOR : RC_ALT, Phaser.Math.Between(26, 44), 5).setAlpha(0.5);
            fxFade(scene, mist, { y: mist.y - Phaser.Math.Between(30, 70), scale: 1.6 }, 800);
          });
        }
      });
    });
  } else { // 25 - Kaos Ok Yağmuru
    rcRuneCircle(scene, { x: toX, y: toY }, 1900, 120, false, 4);
    scene.time.delayedCall(RC_RELEASE_MS, () => {
      rcMuzzle(scene, bow.x, bow.y, facing, 1.6);
      // Gökyüzüne giden işaret oku
      const skyX = bow.x + facing * 20, skyY = bow.y - 330;
      rcFlyArrow(scene, bow.x, bow.y, skyX, skyY, { scale: 1.3, speed: 2.2 }, () => {
        fxFade(scene, fxDot(scene, skyX, skyY, RC_CORE, 120, 8), { scale: 3 }, 380);
        fxRing(scene, skyX, skyY, RC_COLOR, 90, 450);
        // Yağmur
        const total = 18;
        for (let i = 0; i < total; i++) {
          scene.time.delayedCall(80 + i * 62, () => {
            const last = i === total - 1;
            const lx = last ? toX : toX + Phaser.Math.Between(-115, 115);
            const ly = last ? toY : toY + Phaser.Math.Between(-42, 42);
            const sx = lx + 70, sy = ly - 340;
            rcFlyArrow(scene, sx, sy, lx, ly, { scale: last ? 2.4 : 0.95, speed: last ? 1.5 : 1.9 }, () => {
              rcImpact(scene, lx, ly, last ? 2.2 : 0.6);
              if (!last) return;
              landed();
              if (miss) return;
              // Işık sütunu + büyük şok dalgası
              const pillar = scene.add.rectangle(lx, ly - 150, 60, 330, RC_COLOR, 0.5)
                .setDepth(6).setBlendMode(Phaser.BlendModes.ADD);
              const core = scene.add.rectangle(lx, ly - 150, 18, 330, 0xffffff, 0.9)
                .setDepth(7).setBlendMode(Phaser.BlendModes.ADD);
              [pillar, core].forEach(o => scene.tweens.add({
                targets: o, scaleX: 0.1, alpha: 0, duration: 520, ease: 'Cubic.easeIn', onComplete: () => o.destroy()
              }));
              fxRing(scene, lx, ly + 18, RC_COLOR, 170, 620);
              fxRing(scene, lx, ly + 18, RC_ALT, 120, 500);
              fxRing(scene, lx, ly + 18, 0xffffff, 70, 380);
              fxBurst(scene, lx, ly, RC_COLOR, 30, 130, 20);
              fxBurst(scene, lx, ly, 0xffffff, 12, 70, 12);
              scene.cameras.main.shake(320, 0.013);
            });
          });
        }
      });
    });
  }
}

// Kaos Ruhu (heal + güç): ayakta rün çemberi, etrafında dönen neon oklar
function fxChaosSoul(scene, target) {
  fxFade(scene, fxDot(scene, target.x, target.y, RC_COLOR, 130, 4), { scale: 2.2 }, 520);
  for (let i = 0; i < 3; i++) {
    scene.time.delayedCall(i * 140, () => { if (target.active) fxRing(scene, target.x, target.y + 16, RC_COLOR, 60, 450); });
  }
  rcRuneCircle(scene, target, 1600, 74, true, 6);
  const arrows = [];
  for (let i = 0; i < 6; i++) arrows.push(rcMakeArrow(scene, target.x, target.y, 0, 0.55));
  scene.tweens.addCounter({
    from: 0, to: 1, duration: 1400,
    onUpdate: tw => {
      if (!target.active) return;
      const v = tw.getValue();
      arrows.forEach((a, i) => {
        const ang = v * 8 + (Math.PI * 2 * i) / 6;
        const r = 58 * (1 - 0.35 * v);
        a.setPosition(target.x + Math.cos(ang) * r, target.y + 26 - v * 76 + Math.sin(ang) * r * 0.4);
        a.setRotation(ang + Math.PI / 2);
        a.setAlpha(v < 0.8 ? 1 : (1 - v) / 0.2);
      });
    },
    onComplete: () => arrows.forEach(a => a.destroy())
  });
  for (let i = 0; i < 12; i++) {
    scene.time.delayedCall(i * 70, () => {
      if (!target.active) return;
      const plus = scene.add.text(target.x + Phaser.Math.Between(-32, 32), target.y + Phaser.Math.Between(-5, 30), '+',
        { fontSize: '20px', color: '#7dffb0', fontStyle: 'bold', stroke: '#003a1c', strokeThickness: 3 }).setOrigin(0.5).setDepth(7);
      fxFade(scene, plus, { y: plus.y - 55 }, 750);
    });
  }
}

// Başka oyuncunun RedCaos atışını bizim ekranda gösterir (sadece görsel)
function castRedCaosRemote(scene, other, data) {
  if (!other || !other.active || !(data.skillId > 20)) return;
  const skill = REDCAOS_SKILLS.find(s => s.id === data.skillId);
  if (!skill) return;
  const hasT = Number.isFinite(data.tx) && Number.isFinite(data.ty);
  const facing = hasT ? (data.tx >= other.x ? 1 : -1) : (other.scaleX < 0 ? -1 : 1);
  other.scaleX = facing;
  const tx = hasT ? data.tx : other.x + facing * skill.range * 0.75;
  const ty = hasT ? data.ty : other.y - 10;
  const light = () => { rcImpact(scene, tx, ty, 0.8); };
  castRedCaosFx(scene, data.skillId, other.x, other.y, tx, ty, skill.color, light, { facing, miss: false, remote: true });
}

// ---------------- REDCAOS: SÜREKLİ NEON AURA ----------------
// Ayak altında nefes alan neon yeşil ışık + vücuttan yükselen kıvılcımlar.
// ---------------- REDCAOS: BUZ KANATLARI + KIZIL ENERJİ ----------------
// Boyut/konum ayarı: size = kanat büyüklüğü, y = omuz yüksekliği (negatif = yukarı), gap = sırttan açıklık
const RC_WING = { size: 0.62, y: -0.12, gap: 0.04 };

// Tek kanat: omuz (0,0) noktasından side yönüne açılan katmanlı tüyler
function rcDrawWing(scene, side, L) {
  const g = scene.add.graphics();
  const P = (x, y) => ({ x: side * x * L, y: y * L });
  const feather = (bx, by, deg, len, wid, color, alpha) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const pts = [[0, 0], [0.25, -1], [0.7, -0.8], [1, 0], [0.7, 0.6], [0.25, 0.8]]
      .map(([t, w]) => P(bx + c * len * t - s * wid * w, by + s * len * t + c * wid * w));
    g.fillStyle(color, alpha);
    g.fillPoints(pts, true);
    g.lineStyle(1, 0xffc8cc, alpha * 1.2);
    const tip = P(bx + c * len * 0.9, by + s * len * 0.9), base = P(bx, by);
    g.lineBetween(base.x, base.y, tip.x, tip.y);
    // ince renk damarları: çoğu kırmızı, arada hafif turkuaz ve yeşil
    const tint = [0xff2038, 0xff2038, 0x20ffd0, 0xff2038, 0xff2038, 0x5dff7a][veins++ % 6];
    const soft = tint === 0xff2038 ? 0.9 : 0.4;
    const v1 = P(bx + c * len * 0.3 - s * wid * 0.45, by + s * len * 0.3 + c * wid * 0.45);
    const v2 = P(bx + c * len * 0.97, by + s * len * 0.97);
    g.lineStyle(1, tint, soft);
    g.lineBetween(v1.x, v1.y, v2.x, v2.y);
  };
  let veins = 0;
  // [sayı, açı başlangıç/bitiş, uzunluk, renk, saydamlık]: uzun dış tüylerden kısa iç tüylere
  [[11, -38, 68, 1.0, 0xb80018, 0.48], [9, -34, 55, 0.7, 0xf01830, 0.5], [7, -30, 40, 0.45, 0xff6a70, 0.52]]
    .forEach(([n, from, to, len, color, alpha]) => {
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        // tüy kökleri kanat kemiği boyunca dizilir (üstte yay çizer)
        const bx = 0.48 * (1 - t), by = -0.26 * Math.sin((1 - t) * Math.PI * 0.6);
        feather(bx, by, from + (to - from) * t, len * (0.78 - t * 0.38), 0.045, color, alpha);
      }
    });
  return g;
}

function rcCreateWingAura(scene, sprite) {
  const L = Math.abs(sprite.displayHeight) * RC_WING.size;
  const wings = [-1, 1].map(side => ({ side, g: rcDrawWing(scene, side, L) }));
  const halo = [-1, 1].map(side => fxDot(scene, sprite.x, sprite.y, 0xff1830, L * 1.1, 0.5).setAlpha(0.28));
  const back = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  const front = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  return { wings, halo, back, front, L, nextSpark: 0, nextFeather: 0 };
}

function rcDestroyWingAura(w) {
  w.wings.forEach(o => o.g.destroy());
  w.halo.forEach(o => o.destroy());
  w.back.destroy();
  w.front.destroy();
}

// Karakterin etrafında dönen kızıl enerji şeritleri (arka yarısı arkada, ön yarısı önde)
function rcDrawSwirls(w, sprite, now) {
  const h = Math.abs(sprite.displayHeight);
  w.back.clear();
  w.front.clear();
  for (let r = 0; r < 3; r++) {
    let prev = null;
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      const a = now / 420 + r * 2.1 + t * 7;
      const rad = h * (0.2 + 0.08 * Math.sin(t * 5 + r));
      const pt = { x: sprite.x + Math.cos(a) * rad, y: sprite.y + h * (0.46 - t * 0.75) + Math.sin(a) * h * 0.06 };
      if (prev) {
        const g = Math.sin(a) > 0 ? w.front : w.back;
        const fade = Math.sin(t * Math.PI);
        g.lineStyle(7 * fade + 1, 0xff1030, 0.22 * fade);
        g.lineBetween(prev.x, prev.y, pt.x, pt.y);
        g.lineStyle(2 * fade + 0.5, 0xff4a5a, 0.9 * fade);
        g.lineBetween(prev.x, prev.y, pt.x, pt.y);
      }
      prev = pt;
    }
  }
}

function rcUpdateWingAura(scene, w, sprite, now) {
  const h = Math.abs(sprite.displayHeight);
  const flap = Math.sin(now / 380);
  const y = sprite.y + h * RC_WING.y + flap * 3;
  w.wings.forEach(({ side, g }, i) => {
    const x = sprite.x + side * h * RC_WING.gap;
    g.setPosition(x, y).setRotation(side * flap * 0.12).setScale(0.95 + flap * 0.05, 1);
    g.setDepth(sprite.depth - 0.01).setVisible(sprite.visible);
    w.halo[i].setPosition(x + side * w.L * 0.45, y).setDepth(sprite.depth - 0.02).setVisible(sprite.visible);
  });
  w.back.setDepth(sprite.depth - 0.005).setVisible(sprite.visible);
  w.front.setDepth(sprite.depth + 0.005).setVisible(sprite.visible);
  if (!sprite.visible) return;
  rcDrawSwirls(w, sprite, now);

  if (now >= w.nextSpark) {
    w.nextSpark = now + 55;
    const colors = [0xff2038, 0xff2038, 0xff4050, 0xff4050, 0xff6a70, 0xffffff, 0x20ffd0, 0x7dff8a];
    for (let n = 0; n < 2; n++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const color = colors[Phaser.Math.Between(0, colors.length - 1)];
      const x = sprite.x + side * Phaser.Math.FloatBetween(0.1, 1.05) * w.L;
      const sy = y + Phaser.Math.FloatBetween(-0.45, 0.5) * w.L;
      const dot = fxDot(scene, x, sy, color, Phaser.Math.Between(4, 10), sprite.depth + 0.008);
      fxFade(scene, dot, { y: dot.y - 18, scale: 0 }, 650);
      // ara sıra yanıp sönen dört köşeli yıldız
      if (n === 0 && Math.random() < 0.5) {
        const star = scene.add.star(x, sy, 4, 1.2, Phaser.Math.Between(5, 9), color, 1)
          .setDepth(sprite.depth + 0.009).setBlendMode(Phaser.BlendModes.ADD).setScale(0.2);
        scene.tweens.add({ targets: star, scale: 1.2, angle: 90, duration: 280, yoyo: true, onComplete: () => star.destroy() });
      }
    }
  }
  if (now >= w.nextFeather) {
    w.nextFeather = now + 420;
    const side = Math.random() < 0.5 ? -1 : 1;
    const f = scene.add.ellipse(sprite.x + side * Phaser.Math.FloatBetween(0.3, 0.95) * w.L, y + Phaser.Math.Between(0, 30), 17, 4, 0xff3a48, 0.9)
      .setDepth(sprite.depth - 0.008).setAngle(Phaser.Math.Between(-60, 60));
    fxFade(scene, f, { y: f.y + 75, x: f.x + Phaser.Math.Between(-25, 25), angle: f.angle + side * 120 }, 1600);
  }
}

const redcaosAuras = new Map();

function updateRedCaosAuras(scene) {
  const wanted = new Map();
  if (player && player.active && !isDead && isRedCaos(equippedItems)) wanted.set('me', player);
  for (const id in otherPlayers) {
    const o = otherPlayers[id];
    if (o.active && isRedCaos(o.equipped)) wanted.set(id, o);
  }
  redcaosAuras.forEach((aura, key) => {
    const sp = wanted.get(key);
    if (sp && aura.glow.active) return;
    aura.glow.destroy();
    rcDestroyWingAura(aura.wing);
    redcaosAuras.delete(key);
  });
  const now = scene.time.now;
  wanted.forEach((sprite, key) => {
    let aura = redcaosAuras.get(key);
    if (!aura) {
      const glow = fxDot(scene, sprite.x, sprite.y, RC_COLOR, 100, 0.55);
      aura = { glow, nextSpark: 0, wing: rcCreateWingAura(scene, sprite) };
      redcaosAuras.set(key, aura);
    }
    const w = Math.abs(sprite.displayWidth) * 0.62;
    const pulse = 1 + Math.sin(now / 320) * 0.08;
    aura.glow.setDisplaySize(w * 1.25 * pulse, w * 0.4 * pulse);
    aura.glow.setPosition(sprite.x, sprite.y + sprite.displayHeight / 2 - 2);
    aura.glow.setAlpha(0.42 + Math.sin(now / 320) * 0.1);
    aura.glow.setVisible(sprite.visible);
    rcUpdateWingAura(scene, aura.wing, sprite, now);
    if (now >= aura.nextSpark) {
      aura.nextSpark = now + 150;
      const dx = Phaser.Math.Between(-34, 34);
      const dot = fxDot(scene, sprite.x + dx, sprite.y + Phaser.Math.Between(-10, 70), Math.random() < 0.5 ? RC_COLOR : RC_ALT, 7, sprite.depth + 0.01);
      fxFade(scene, dot, { y: dot.y - Phaser.Math.Between(35, 80), x: dot.x + Phaser.Math.Between(-10, 10), scale: 0 }, 900);
    }
  });
}

// Boss alan saldırısı uyarısı (hasarı sunucu hesaplar)
function showBossWarning(scene, zone) {
  const y = zone.y + 30; // ayak hizası
  const edge = scene.add.ellipse(zone.x, y, zone.r * 2, zone.r, 0xff0000, 0.2).setStrokeStyle(3, 0xffffff).setDepth(0.95);
  const fill = scene.add.ellipse(zone.x, y, zone.r * 2, zone.r, 0xff2222, 0.55).setScale(0.05).setDepth(0.96);
  scene.tweens.add({
    targets: fill, scale: 1, duration: zone.ms,
    onComplete: () => {
      edge.destroy(); fill.destroy();
      if (currentMap !== zone.mapId) return;
      fxRing(scene, zone.x, y, 0xffaa00, zone.r, 350);
      fxBurst(scene, zone.x, y, 0xff5500, 18, zone.r, 26);
      scene.cameras.main.shake(150, 0.006);
    }
  });
}

function showAttackEffect(scene, x, y, tintColor) {
  const effect = scene.add.sprite(x, y, 'attackEffect').setScale(0.5);
  effect.setDepth(2);
  if (tintColor !== undefined) effect.setTint(tintColor);

  scene.tweens.add({
    targets: effect,
    scale: 1,
    alpha: 0,
    duration: 300,
    ease: 'Power1',
    onComplete: () => {
      effect.destroy();
    }
  });
}

// ---- Uçan yazılar (AQW tarzı): büyük, kalın konturlu, "pat" diye çıkıp yukarı süzülür ----
const BIG_HIT = 60; // bu değer ve üstü hasar turuncu ve daha büyük görünür

function showFloatingText(scene, x, y, value, o) {
  if (isAnyPanelOpen()) return; // açık pencerelerin önüne çıkmasın
  const text = scene.add.text(x + Phaser.Math.Between(-22, 22), y + Phaser.Math.Between(-10, 10), value, {
    fontFamily: '"Arial Black", Impact, sans-serif', fontSize: o.size + 'px', fontStyle: 'bold',
    color: o.color, stroke: o.stroke, strokeThickness: Math.round(o.size / 5), padding: { x: 4, y: 4 }
  }).setOrigin(0.5).setDepth(8).setScale(0.3);
  text.setShadow(0, 3, '#000000', 2, true, true);
  scene.tweens.add({ targets: text, scale: 1, duration: 220, delay: o.delay || 0, ease: 'Back.easeOut' });
  scene.tweens.add({
    targets: text, y: text.y - 55, alpha: 0, duration: 600, delay: (o.delay || 0) + (o.hold || 550),
    ease: 'Quad.easeIn', onComplete: () => text.destroy()
  });
}

function showDamageText(scene, targetId, damage, x, y) {
  let style;
  if (targetId === socket.id) style = { size: 30, color: '#ff3b30', stroke: '#2b0000' };     // sen vuruldun
  else if (damage >= BIG_HIT) style = { size: 40, color: '#ff9a1f', stroke: '#3a1400' };     // güçlü vuruş
  else style = { size: 28, color: '#ffffff', stroke: '#111111' };                            // normal vuruş
  showFloatingText(scene, x, y - 45, targetId === socket.id ? `-${damage}` : `${damage}`, style);
}

function showChatMessage(scene, playerId, message, x, y) {
  if (chatMessages[playerId]) {
    chatMessages[playerId].destroy();
    delete chatMessages[playerId];
  }

  let targetSprite = null;
  if (playerId === socket.id && player) targetSprite = player;
  else if (otherPlayers[playerId]) targetSprite = otherPlayers[playerId];
  if (!targetSprite) return;

  const playerHeight = targetSprite.displayHeight || 64;
  // Sohbet balonu: yuvarlak köşeli arka plan + metin (karakterin üstünde)
  const bubble = scene.add.container(x, y - playerHeight / 2 - 56);
  const maxW = 180;
  const padX = 10, padY = 6;
  const label = scene.add.text(0, 0, message, {
    fontSize: '13px',
    color: '#111111',
    fontStyle: 'bold',
    align: 'center',
    // useAdvancedWrap: boşluksuz uzun kelimeleri de satır sonunda kırar,
    // böylece metin balonun dışına taşmaz (varsayılan wordWrap sadece
    // boşluklardan kırar, tek uzun bir kelimede taşma olurdu).
    wordWrap: { width: maxW - padX * 2, useAdvancedWrap: true }
  }).setOrigin(0.5);

  const bw = Math.min(maxW, Math.max(40, label.width + padX * 2));
  const bh = label.height + padY * 2;

  const bg = scene.add.graphics();
  bg.fillStyle(0xffffff, 0.95);
  bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);
  bg.lineStyle(2, 0x222222, 0.9);
  bg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);
  // Küçük üçgen uç (balonun altı)
  bg.fillStyle(0xffffff, 0.95);
  bg.fillTriangle(-6, bh / 2 - 1, 6, bh / 2 - 1, 0, bh / 2 + 8);
  bg.lineStyle(2, 0x222222, 0.9);
  bg.lineBetween(-6, bh / 2 - 1, 0, bh / 2 + 8);
  bg.lineBetween(6, bh / 2 - 1, 0, bh / 2 + 8);

  bubble.add([bg, label]);
  bubble.setDepth(6);
  chatMessages[playerId] = bubble;

  scene.time.delayedCall(3500, () => {
    if (chatMessages[playerId] === bubble) {
      bubble.destroy();
      delete chatMessages[playerId];
    }
  });
}

function addOtherPlayer(scene, id, data) {
  if (!otherPlayers[id] && data.currentMap === currentMap) {
    otherPlayers[id] = scene.physics.add.sprite(data.x, data.y, getCharacterTexture(data.equipped));
    otherPlayers[id].setScale(1);
    otherPlayers[id].equipped = data.equipped;
    otherPlayers[id].level = data.level || 1;
    otherPlayers[id].direction = data.direction;
    otherPlayers[id].currentMap = data.currentMap;
    otherPlayers[id].health = typeof data.health === 'number' ? data.health : 100;
    otherPlayers[id].swordSprite = scene.add.sprite(
      data.x + (data.direction === 'right' ? 20 : -20),
      data.y,
      'sword'
    ).setVisible(false).setScale(data.direction === 'right' ? 1 : -1);
    applyWeaponVisual(otherPlayers[id].swordSprite, data.equipped);
    otherPlayers[id].swordSprite.setDepth(2);
    const playerHeight = otherPlayers[id].displayHeight;
    // İsim + can: belirgin isim ve can çubuğu
    const nameLabel = scene.add.text(data.x, data.y - playerHeight / 2 - 28, data.username, {
      fontSize: '14px', color: '#FFD700', fontStyle: 'bold',
      stroke: '#000000', strokeThickness: 3
    }).setOrigin(0.5).setDepth(3);
    otherPlayersNames[id] = nameLabel;

    const hp = otherPlayers[id].health;
    const barBg = scene.add.rectangle(data.x, data.y - playerHeight / 2 - 12, 52, 7, 0x330000).setOrigin(0.5).setDepth(3);
    const barFill = scene.add.rectangle(data.x - 26, data.y - playerHeight / 2 - 12, 52 * (hp / 100), 7, 0xff3333).setOrigin(0, 0.5).setDepth(3);
    const hpText = scene.add.text(data.x, data.y - playerHeight / 2 - 12, `${Math.round(hp)}`, {
      fontSize: '10px', color: '#ffffff', fontStyle: 'bold',
      stroke: '#000000', strokeThickness: 2
    }).setOrigin(0.5).setDepth(4);
    otherPlayersHealthBars[id] = { barBg, barFill, hpText };
    otherPlayers[id].setDepth(1);
    otherPlayers[id].scaleX = data.direction === 'right' ? 1 : -1;
  }
}

function removeOtherPlayer(id) {
  if (otherPlayers[id]) {
    if (otherPlayers[id].idleTimer) otherPlayers[id].idleTimer.remove(false);
    otherPlayers[id].destroy();
    if (otherPlayers[id].swordSprite) otherPlayers[id].swordSprite.destroy();
    if (otherPlayersNames[id]) otherPlayersNames[id].destroy();
    if (otherPlayersHealthBars[id]) {
      const hb = otherPlayersHealthBars[id];
      if (hb.barBg) hb.barBg.destroy();
      if (hb.barFill) hb.barFill.destroy();
      if (hb.hpText) hb.hpText.destroy();
      delete otherPlayersHealthBars[id];
    }
    if (chatMessages[id]) {
      chatMessages[id].destroy();
      delete chatMessages[id];
    }
    delete otherPlayers[id];
    delete otherPlayersNames[id];
  }
}

function handlePlayerDeath(scene, token) {
  isDead = true;
  isAttacking = false;
  if (player) player.destroy();
  if (swordSprite) swordSprite.destroy();
  if (healthText) healthText.destroy();
  if (healthBar) healthBar.destroy();
  if (playerNameText) playerNameText.destroy();
  if (inventoryContainer) inventoryContainer.destroy();
  if (mapContainer) mapContainer.destroy();
  if (chatMessages[socket.id]) {
    chatMessages[socket.id].destroy();
    delete chatMessages[socket.id];
  }

  destroyDeathUI();
  deathUI = scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2).setDepth(70);

  // Karartma + kırmızı vinyet (arkadaki oyuna tıklanmasın)
  const veil = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x140000, 0.8).setInteractive();
  const vg = scene.add.graphics();
  [[360, 0.10], [270, 0.12], [180, 0.14]].forEach(([r, a]) => { vg.fillStyle(0x9c1414, a); vg.fillCircle(0, 0, r); });
  deathUI.add([veil, vg]);

  // Başlık + süs çizgisi
  const title = scene.add.text(0, -150, 'ÖLDÜN', {
    fontFamily: AQW_FONT, fontSize: '72px', fontStyle: 'bold', color: '#ff4333', stroke: '#2a0000', strokeThickness: 10
  }).setOrigin(0.5);
  title.setShadow(0, 5, '#000000', 8, true, true);
  const orn = scene.add.graphics();
  orn.lineStyle(2, 0xb8862b, 0.9);
  orn.lineBetween(-190, -98, -14, -98);
  orn.lineBetween(14, -98, 190, -98);
  drawDiamond(orn, 0, -98, 9, 0x3a2408);
  drawDiamond(orn, 0, -98, 6, 0xe8b53a);
  drawDiamond(orn, 0, -98, 2.5, 0x9c1414);
  drawDiamond(orn, -194, -98, 4, 0xe8b53a);
  drawDiamond(orn, 194, -98, 4, 0xe8b53a);
  deathUI.add([title, orn]);
  deathFx.push(title);
  title.setScale(0.6).setAlpha(0);
  scene.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 450, ease: 'Back.easeOut' });

  // Geri sayım halkası
  let countdown = 5;
  const ringC = scene.add.container(0, 20);
  const ringG = scene.add.graphics();
  const num = scene.add.text(0, 0, `${countdown}`, {
    fontFamily: AQW_FONT, fontSize: '56px', fontStyle: 'bold', color: '#fff3b0', stroke: '#2a0000', strokeThickness: 7
  }).setOrigin(0.5);
  const sub = scene.add.text(0, 104, 'Yeniden doğuluyorsun...', {
    fontFamily: AQW_FONT, fontSize: '16px', fontStyle: 'bold', color: '#d8b56a', stroke: '#000000', strokeThickness: 4
  }).setOrigin(0.5);
  ringC.add([ringG, num, sub]);
  deathUI.add(ringC);
  const drawRing = (v) => {
    ringG.clear();
    ringG.fillStyle(0x000000, 0.5); ringG.fillCircle(0, 0, 76);
    ringG.lineStyle(12, 0x2a0a0a, 1); ringG.strokeCircle(0, 0, 64);
    ringG.lineStyle(2, 0xb8862b, 1);  ringG.strokeCircle(0, 0, 73); ringG.strokeCircle(0, 0, 55);
    if (v > 0.001) {
      ringG.lineStyle(10, 0xe8b53a, 1);
      ringG.beginPath();
      ringG.arc(0, 0, 64, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v, false);
      ringG.strokePath();
      ringG.lineStyle(3, 0xfff1a8, 0.9);
      ringG.beginPath();
      ringG.arc(0, 0, 66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v, false);
      ringG.strokePath();
    }
  };
  drawRing(1);
  deathRingTween = scene.tweens.addCounter({ from: 1, to: 0, duration: 5000, onUpdate: (t) => { if (ringG.active) drawRing(t.getValue()); } });

  const showRestartButton = () => {
    if (!deathUI) return;
    if (deathRingTween) { deathRingTween.stop(); deathRingTween = null; }
    ringC.destroy();

    const bw = 300, bh = 66;
    const btn = scene.add.container(0, 20);
    const glow = fxDot(scene, 0, 0, 0xff4a2a, 100).setDisplaySize(bw + 120, bh + 70).setAlpha(0.45);
    const bg = scene.add.image(0, 0, makeMenuButtonTexture(scene, bw, bh, true, false));
    const lbl = scene.add.text(0, 0, '⚔  YENİDEN BAŞLA', {
      fontFamily: AQW_FONT, fontSize: '25px', fontStyle: 'bold', color: '#fff6dc', stroke: '#2a0500', strokeThickness: 5, padding: { x: 2, y: 4 }
    }).setOrigin(0.5);
    const hit = scene.add.rectangle(0, 0, bw, bh, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => bg.setTexture(makeMenuButtonTexture(scene, bw, bh, true, true)));
    hit.on('pointerout', () => bg.setTexture(makeMenuButtonTexture(scene, bw, bh, true, false)));
    hit.on('pointerdown', () => respawnPlayer(scene, token));
    btn.add([glow, bg, lbl, hit]);
    const hint = scene.add.text(0, 92, 'Tıkla veya dokun', {
      fontFamily: AQW_FONT, fontSize: '14px', color: '#d8b56a', stroke: '#000000', strokeThickness: 3
    }).setOrigin(0.5);
    deathUI.add([btn, hint]);
    deathFx.push(btn, glow);
    btn.setScale(0.7).setAlpha(0);
    scene.tweens.add({
      targets: btn, scale: 1, alpha: 1, duration: 320, ease: 'Back.easeOut',
      onComplete: () => { if (btn.active) scene.tweens.add({ targets: btn, scale: 1.05, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }); }
    });
    scene.tweens.add({ targets: glow, alpha: 0.2, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  };

  scene.time.addEvent({
    delay: 1000,
    callback: () => {
      countdown--;
      if (num && num.active) num.setText(`${Math.max(0, countdown)}`);
      if (countdown <= 0) showRestartButton();
    },
    repeat: 4
  });
}

// Yeniden doğma: önceki mantık birebir aynı, sadece butondan ayrı bir fonksiyona taşındı.
function respawnPlayer(scene, token) {
            const isBossMap = BOSS_MAP_IDS.includes(currentMap);
            const bossCfg = isBossMap ? BOSS_MAPS.find(m => m.id === currentMap) : null;
            const spawnX = isBossMap ? bossCfg.spawnX : GAME_WIDTH / 2;
            const spawnY = isBossMap ? bossCfg.spawnY : GAME_HEIGHT / 2;

            mainMap.setVisible(currentMap === 'main');
            BOSS_MAPS.forEach(m => bossMapImages[m.id].setVisible(currentMap === m.id));
            if (!isBossMap) {
              destroyBossSprite();
            }

            player = scene.physics.add.sprite(spawnX, spawnY, getCharacterTexture(equippedItems));
            player.setCollideWorldBounds(true);
            player.setScale(1);
            playerDirection = 'right';
            player.scaleX = 1;
            swordSprite = scene.add.sprite(spawnX + 20, spawnY, 'sword').setVisible(false).setScale(1);
            applyWeaponVisual(swordSprite, equippedItems);
            swordSprite.setDepth(2);
            const playerHeight = player.displayHeight;
            playerNameText = scene.add.text(spawnX, spawnY - playerHeight / 2 - 28, '', {
              fontSize: '14px', color: '#FFD700', fontStyle: 'bold',
              stroke: '#000000', strokeThickness: 3
            }).setOrigin(0.5).setDepth(3);
            health = 100;
            healthText = scene.add.text(10, 10, `Can: ${health}`, { fontSize: '20px', color: '#ffffff' }).setVisible(false);
            healthBar = scene.add.rectangle(spawnX, spawnY - playerHeight / 2 - 12, 52, 7, 0xff0000).setDepth(3);
            player.setDepth(1);

            socket.emit('respawn', { 
              token, 
              x: spawnX, 
              y: spawnY, 
              currentMap: currentMap, 
              direction: playerDirection,
              equipped: equippedItems
            });

            destroyDeathUI();
            isDead = false;
            isAttacking = false;

            if (isBossMap && bossDataMap[currentMap]) {
              destroyBossSprite();
              createBossSprite(scene, currentMap, bossDataMap[currentMap]);
            }
}

let deathUI = null;
let deathRingTween = null;
let deathFx = [];
function destroyDeathUI() {
  if (deathRingTween) { deathRingTween.stop(); deathRingTween = null; }
  if (deathUI) {
    if (deathUI.scene && deathUI.scene.tweens) deathUI.scene.tweens.killTweensOf(deathFx);
    deathUI.destroy();
    deathUI = null;
  }
  deathFx = [];
}

// ---------------- ZIRH PARILTISI (yıldız + baloncuk) ----------------
// Sadece görsel: sunucuya veri göndermez, oyun mantığına dokunmaz.
const SPARKLE_COLOR = null;   // null = rengi zırhtan al; sabit renk için örn. 0x55ccff
const SPARKLE_EVERY = 160;    // ms; küçüldükçe daha çok parıltı
const sparkleColorCache = {};

// Karakter görselindeki en baskın canlı rengi bulur.
function getArmorColor(scene, textureKey) {
  if (SPARKLE_COLOR !== null) return SPARKLE_COLOR;
  if (sparkleColorCache[textureKey] !== undefined) return sparkleColorCache[textureKey];
  let color = 0x55ccff;
  try {
    const img = scene.textures.get(textureKey).getSourceImage();
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data;
    const buckets = {};
    let best = null;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
      if (d[i + 3] < 200 || max < 110 || (max - min) / max < 0.45) continue;
      const key = (r >> 6) + ',' + (gr >> 6) + ',' + (b >> 6);
      const k = buckets[key] || (buckets[key] = { n: 0, r: 0, g: 0, b: 0 });
      k.n++; k.r += r; k.g += gr; k.b += b;
      if (!best || k.n > best.n) best = k;
    }
    if (best) {
      color = (Math.round(best.r / best.n) << 16) | (Math.round(best.g / best.n) << 8) | Math.round(best.b / best.n);
    }
  } catch (e) { /* okunamazsa buz mavisi kalır */ }
  sparkleColorCache[textureKey] = color;
  return color;
}

function spawnSparkle(scene, sprite) {
  if (!sprite || !sprite.active || !sprite.visible) return;
  if (isRedCaos(sprite === player ? equippedItems : sprite.equipped)) return; // RedCaos'un kendi aurası var
  if (isMoonGhost(sprite === player ? equippedItems : sprite.equipped)) return;
  if (isLightCaos(sprite === player ? equippedItems : sprite.equipped)) return;
  const now = scene.time.now;
  if (now < (sprite.nextSparkleAt || 0)) return;
  sprite.nextSparkleAt = now + SPARKLE_EVERY;

  const color = getArmorColor(scene, 'c1');
  const x = sprite.x + Phaser.Math.Between(-22, 22);
  const y = sprite.y + Phaser.Math.FloatBetween(-0.3, 0.45) * sprite.displayHeight;
  const size = Phaser.Math.Between(3, 6);

  const fx = Math.random() < 0.6
    ? scene.add.star(x, y, 4, size * 0.35, size, color)
    : scene.add.circle(x, y, size * 0.6, color, 0.2).setStrokeStyle(1, color, 0.9);
  fx.setDepth(2).setBlendMode(Phaser.BlendModes.ADD).setScale(0.4);

  scene.tweens.add({
    targets: fx,
    y: y - Phaser.Math.Between(18, 40),
    x: x + Phaser.Math.Between(-8, 8),
    scale: 1.2,
    angle: 90,
    alpha: 0,
    duration: Phaser.Math.Between(600, 1000),
    onComplete: () => fx.destroy()
  });
}

function updateSparkles(scene) {
  if (!isDead) spawnSparkle(scene, player);
  Object.values(otherPlayers).forEach(p => spawnSparkle(scene, p));
}

// ---- Zemin gölgeleri (karakterler havada durmasın) ----
// Oyuncu, diğer oyuncular ve boss'un ayak hizasına yumuşak bir yer gölgesi
// çizer. Sprite'lar nerede oluşturulursa oluşturulsun otomatik çalışır;
// sprite yok olunca gölgesi de temizlenir.
const SHADOW_FEET_OFFSET = 2;   // gölge ayaktan kaç px aşağıda dursun (+ aşağı, - yukarı)
const SHADOW_WIDTH_RATIO = 0.62; // gölge genişliği = sprite genişliği * bu değer
const SHADOW_FLATNESS = 0.32;    // gölge yüksekliği = genişlik * bu değer (küçük = daha yassı)
const SHADOW_ALPHA = 0.55;       // gölge koyuluğu (0-1)
const groundShadows = new Map(); // sprite -> gölge görseli

function ensureShadowTexture(scene) {
  if (scene.textures.exists('groundShadow')) return;
  const w = 128, h = 64;
  const tex = scene.textures.createCanvas('groundShadow', w, h);
  const ctx = tex.getContext();
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1, h / w); // daireyi elipse çevir
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.95)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.6)');
  grad.addColorStop(0.8, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  tex.refresh();
}

function syncGroundShadow(scene, sprite) {
  if (!sprite || !sprite.active) return;
  let sh = groundShadows.get(sprite);
  if (!sh || !sh.active) {
    sh = scene.add.image(sprite.x, sprite.y, 'groundShadow').setDepth(0.5);
    groundShadows.set(sprite, sh);
  }
  const w = Math.abs(sprite.displayWidth) * SHADOW_WIDTH_RATIO * (String(sprite.texture && sprite.texture.key).startsWith('lc_') ? 0.5 : 1);
  sh.setDisplaySize(w, w * SHADOW_FLATNESS);
  sh.setPosition(sprite.x, sprite.y + sprite.displayHeight / 2 + SHADOW_FEET_OFFSET);
  sh.setAlpha(SHADOW_ALPHA);
  sh.setVisible(sprite.visible);
}

function updateGroundShadows(scene) {
  ensureShadowTexture(scene);
  if (player && !isDead) syncGroundShadow(scene, player);
  for (const id in otherPlayers) syncGroundShadow(scene, otherPlayers[id]);
  if (boss && boss.alive !== false) syncGroundShadow(scene, boss);
  // Sprite'ı yok olmuş / gizlenmiş gölgeleri temizle
  for (const [sprite, sh] of groundShadows) {
    if (!sprite.active || !sprite.scene || (sprite === boss && boss.alive === false)) {
      sh.destroy();
      groundShadows.delete(sprite);
    }
  }
}

// ---- Kafa üstü can çubukları (oyunun temasına uyumlu) ----
// Eski düz kırmızı dikdörtgenler gizlenir; yerine tek bir Graphics üzerinde
// çerçeveli, parlaklık efektli, çeyrek çentikli çubuk çizilir. Mevcut can
// mantığına (healthBar, otherPlayersHealthBars, boss) dokunmaz, sadece okur.
const OVERHEAD_BAR = {
  selfColor: 0x3fcf5a,   // kendi çubuğun (yeşil) — kırmızı yapmak istersen 0xd8262f
  otherColor: 0xd8262f,  // diğer oyuncular
  bossColor: 0xd8262f,   // boss
  frameColor: 0xb8862b,  // altın çerçeve (oyun arayüzüyle aynı ton)
  trackColor: 0x1b0808,  // boş kısım
  playerW: 50, playerH: 6, // oyuncu çubuk boyutu (ince)
  playerLift: 0,           // çubuk konumu: + yukarı, - aşağı (0 = isminin 16 px altı)
  bossW: 0, bossH: 9,      // bossW 0 = boss çubuğunun kendi genişliği
  bossLift: -5             // boss çubuğu: + yukarı, - aşağı (isminin altında)
};
let overheadBarGfx = null;
let overheadHiddenByPanel = false;

function drawOverheadBar(g, cx, cy, w, h, ratio, color) {
  ratio = Math.max(0, Math.min(1, ratio));
  const x = cx - w / 2, y = cy - h / 2;
  // yumuşak gölge + siyah dış hat
  g.fillStyle(0x000000, 0.35);
  g.fillRoundedRect(x - 1, y + 1, w + 4, h + 4, 5);
  g.fillStyle(0x000000, 0.95);
  g.fillRoundedRect(x - 2, y - 2, w + 4, h + 4, 5);
  // altın ince çerçeve
  g.lineStyle(1, OVERHEAD_BAR.frameColor, 0.95);
  g.strokeRoundedRect(x - 1.5, y - 1.5, w + 3, h + 3, 4);
  // boş kısım
  g.fillStyle(OVERHEAD_BAR.trackColor, 1);
  g.fillRoundedRect(x, y, w, h, 3);
  // dolu kısım
  const fw = w * ratio;
  if (fw > 0.5) {
    const r = Math.min(3, fw / 2);
    g.fillStyle(color, 1);
    g.fillRoundedRect(x, y, fw, h, r);
    // üst parlama
    g.fillStyle(0xffffff, 0.3);
    g.fillRoundedRect(x + 1, y + 1, Math.max(0, fw - 2), Math.max(1, h * 0.38), Math.min(2, r));
    // alt gölge
    g.fillStyle(0x000000, 0.22);
    g.fillRect(x + 1, y + h * 0.68, Math.max(0, fw - 2), h * 0.28);
  }
  // çeyrek çentikleri
  g.lineStyle(1, 0x000000, 0.45);
  for (let i = 1; i < 4; i++) {
    const tx = x + (w * i) / 4;
    g.lineBetween(tx, y + 1, tx, y + h - 1);
  }
}

function styleOverheadName(t) {
  if (!t || t.__styled) return;
  t.__styled = true;
  t.setFontFamily('Georgia, serif');
  t.setFontSize(13);
  t.setStroke('#000000', 4);
  t.setShadow(0, 2, '#000000', 3, true, true);
}

function updateOverheadBars(scene) {
  if (!overheadBarGfx || !overheadBarGfx.active) {
    overheadBarGfx = scene.add.graphics().setDepth(3.5);
  }
  const g = overheadBarGfx;
  g.clear();

  // Harita / envanter / mağaza gibi bir panel açıkken kafa üstü çubukları ve
  // isimler panelin önüne çıkmasın: gizle, panel kapanınca geri getir.
  const panelOpen = isAnyPanelOpen();
  const overheadTexts = () => [playerNameText, bossNameText, bossHealthText]
    .concat(Object.values(otherPlayersNames || {}));
  if (panelOpen) {
    overheadTexts().forEach(t => { if (t && t.active) t.setVisible(false); });
    overheadHiddenByPanel = true;
    return;
  }
  if (overheadHiddenByPanel) {
    overheadTexts().forEach(t => { if (t && t.active) t.setVisible(true); });
    overheadHiddenByPanel = false;
  }

  // Kendi çubuğun
  if (healthBar && healthBar.active) {
    healthBar.setVisible(false);
    styleOverheadName(playerNameText);
    if (player && !isDead && player.active) {
      drawOverheadBar(g, healthBar.x, healthBar.y - OVERHEAD_BAR.playerLift, OVERHEAD_BAR.playerW, OVERHEAD_BAR.playerH, health / 100, OVERHEAD_BAR.selfColor);
    }
  }

  // Diğer oyuncular
  for (const id in otherPlayersHealthBars) {
    const hb = otherPlayersHealthBars[id];
    const op = otherPlayers[id];
    if (!hb || !hb.barBg || !hb.barBg.active) continue;
    hb.barBg.setVisible(false);
    if (hb.barFill) hb.barFill.setVisible(false);
    if (hb.hpText) hb.hpText.setVisible(false);
    styleOverheadName(otherPlayersNames[id]);
    if (op && op.active) {
      drawOverheadBar(g, hb.barBg.x, hb.barBg.y - OVERHEAD_BAR.playerLift, OVERHEAD_BAR.playerW, OVERHEAD_BAR.playerH, (op.health ?? 100) / 100, OVERHEAD_BAR.otherColor);
    }
  }

  // Boss
  if (bossHealthBarBg && bossHealthBarBg.active) {
    bossHealthBarBg.setVisible(false);
    if (bossHealthBar) bossHealthBar.setVisible(false);
    if (bossHealthBarBorder) bossHealthBarBorder.setVisible(false);
    if (boss && boss.alive !== false) {
      const bw = OVERHEAD_BAR.bossW || (bossHealthBarBg.width - 4);
      const by = bossHealthBarBg.y - OVERHEAD_BAR.bossLift;
      drawOverheadBar(g, bossHealthBarBg.x, by, bw, OVERHEAD_BAR.bossH, boss.health / (boss.maxHealth || 1), OVERHEAD_BAR.bossColor);
      if (bossHealthText) {
        if (!bossHealthText.__styled) { bossHealthText.__styled = true; bossHealthText.setFontSize(10); }
        bossHealthText.setPosition(bossHealthBarBg.x, by);
      }
    }
  }
}

// ---- WASD ile yürüme: joystick gibi karakterin biraz önüne hedef koyar ----
let wasdKeys = null;
let keyDriving = false; // karakteri şu an klavye mi yürütüyor

function updateKeyboardMove() {
  if (!wasdKeys || !player || !player.active || isDead) { keyDriving = false; return; }
  if (isChatFocused) Object.values(wasdKeys).forEach(k => k.reset()); // yazarken tuş takılı kalmasın

  const x = (wasdKeys.D.isDown ? 1 : 0) - (wasdKeys.A.isDown ? 1 : 0);
  const y = (wasdKeys.S.isDown ? 1 : 0) - (wasdKeys.W.isDown ? 1 : 0);

  if ((!x && !y) || isAnyPanelOpen()) {
    if (keyDriving) { // tuş bırakıldı: hemen dur
      keyDriving = false;
      target = null;
      player.setVelocity(0);
      emitPlayerMove(true);
    }
    return;
  }

  keyDriving = true;
  const len = Math.hypot(x, y); // çaprazda hızlanmasın
  target = { x: player.x + (x / len) * 60, y: player.y + (y / len) * 60 };
  if (x > 0) { playerDirection = 'right'; player.scaleX = 1; }
  else if (x < 0) { playerDirection = 'left'; player.scaleX = -1; }
}

function update(time, delta) {
  updateSkillCooldownsUI(this);
  updateTargetFrame();
  positionSocialBox(socialBox);
  updateKaelenAuras(this);
  updateRedCaosAuras(this);
  updateMoonGhostAuras(this);
  updateLightCaos(this);
  if (bossLootBadge) bossLootBadge.setVisible(!isAnyPanelOpen());
  updateSparkles(this);
  updateMobileControls(this);
  updateKeyboardMove();

  // Yol dışında kalmışsa (ışınlanma, yeniden doğma vb.) en yakın yola al.
  if (player && !isDead && hasWalkLimit(currentMap)) {
    if (snapPlayerToWalkable()) {
      socket.emit('move', { x: player.x, y: player.y });
    }
  }

  if (player && target && !isDead && !isAnyPanelOpen()) {
    const speed = 200;
    const step = speed * (Math.min(delta || 16, 50) / 1000); // bu karede alınacak yol
    const distance = Phaser.Math.Distance.Between(player.x, player.y, target.x, target.y);

    // Düşük FPS'te hedefi aşıp ileri-geri titremesin diye eşik adıma göre ayarlanır
    if (distance > Math.max(3, step * 1.15)) {
      movePlayerToward(this, speed);
      emitPlayerMove(false);
      const playerHeight = player.displayHeight;
      healthBar.setPosition(player.x, player.y - playerHeight / 2 - 12);
      playerNameText.setPosition(player.x, player.y - playerHeight / 2 - 28);
      if (chatMessages[socket.id]) {
        chatMessages[socket.id].setPosition(player.x, player.y - playerHeight / 2 - 56);
      }
    } else {
      player.setVelocity(0);
      target = null;
      emitPlayerMove(true);
    }
  } else if (player && player.body && !isDead && isAnyPanelOpen() && (player.body.velocity.x || player.body.velocity.y)) {
    // Panel açılırken yürüyorsa karakter kaymaya devam etmesin
    player.setVelocity(0);
    target = null;
  }

  // Yürüme/duruş animasyonunu her karede senkron tutar (hareket başlayınca
  // yürüme, durunca duruş karesine döner; vuruş animasyonu oynarken dokunmaz).
  if (player && !isDead) {
    updatePlayerCharacter();
  }

  updateGroundShadows(this);
  updateOverheadBars(this);
}
// ---- Başlangıç ----
// Token yoksa (giriş yapılmamışsa) sunucu seçim ekranını bile göstermeden
// login sayfasına yönlendir — mevcut giriş akışıyla birebir aynı davranış.
// Token varsa önce sunucu seçim ekranı gösterilir; Phaser oyunu (startGame)
// ancak oyuncu bir oda seçtikten sonra başlar.
token = localStorage.getItem('token');
if (!token) {
  window.location.href = '/';
} else {
  initServerSelectScreen();
}


// =====================================================================
//  SOSYAL: oyuncu menüsü, arkadaşlar, özel mesaj
// =====================================================================
let social = { friends: [], requests: [] };
const pmHistory = {}; // kullanıcı adı -> satırlar
let socialBox = null;
let socialView = null; // { type: 'player' | 'friends' | 'chat', name }
let socialScene = null;

function initSocial(scene) {
  socialScene = scene;
  closeSocial();

  socket.on('connect', () => setTimeout(() => socket.emit('socialGet'), 1000));
  setTimeout(() => socket.emit('socialGet'), 1000);

  socket.on('socialState', (state) => {
    social = state;
    if (socialView && socialView.type === 'friends') openFriends(false);
    if (socialView && socialView.type === 'player') openPlayerMenu(socialView.name);
  });

  socket.on('privateMessage', (msg) => {
    const mine = msg.from === socialMyName();
    const name = mine ? msg.to : msg.from;
    const line = (mine ? 'Sen' : msg.from) + ': ' + msg.text;
    (pmHistory[name] = pmHistory[name] || []).push(line);
    if (pmHistory[name].length > 50) pmHistory[name].shift();
    if (socialView && socialView.type === 'chat' && socialView.name === name) addPmLine(line);
    else if (!mine) showToast(socialScene, msg.from + ' sana mesaj attı (Arkadaşlar menüsü)');
  });
}

function socialMyName() {
  return playerNameText ? playerNameText.text : '';
}

function openPlayerMenuAt(pointer) {
  for (const id in otherPlayers) {
    if (otherPlayers[id].getBounds().contains(pointer.worldX, pointer.worldY) && otherPlayersNames[id]) {
      closeSocial();
      setTarget(id);
      socket.emit('socialGet');
      return true;
    }
  }
  return false;
}

function socialEl(tag, text, css, parent) {
  const el = document.createElement(tag);
  if (text) el.textContent = text; // textContent: kullanıcı adı/mesajla HTML enjekte edilemez
  if (css) el.style.cssText = css;
  if (parent) parent.appendChild(el);
  return el;
}

function socialButton(text, onClick, parent) {
  const b = socialEl('button', text, 'margin:3px;padding:7px 12px;background:linear-gradient(#c8362a,#8c0f0a 50%,#470403);color:#fff6dc;border:2px solid #b8862b;border-radius:5px;cursor:pointer;font-weight:bold;font-family:Georgia,serif;text-shadow:1px 1px 2px #000;box-shadow:0 2px 4px #000a', parent);
  b.onclick = onClick;
  return b;
}

function closeSocial() {
  if (!socialBox) return;
  socialBox.remove();
  socialBox = null;
  socialView = null;
  // Yazı kutusu kapanırken klavye kilitli kalmasın
  isChatFocused = false;
  if (socialScene && socialScene.input && socialScene.input.keyboard) socialScene.input.keyboard.enabled = true;
}

function createSocialBox(title, type, name) {
  closeSocial();
  socialView = { type, name };
  socialBox = socialEl('div', '', 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:300px;max-width:92vw;max-height:80vh;overflow-y:auto;background:#1a120df7;color:#fff;border:3px solid #b8862b;outline:2px solid #3a2408;box-shadow:0 8px 24px #000a,inset 0 0 0 1px #8a6a2f99;border-radius:12px;padding:12px;z-index:9000;font-family:Georgia,serif;font-size:14px;text-align:center', document.body);
  positionSocialBox(socialBox);
  socialEl('div', title, 'font-weight:bold;color:#ffe9a8;font-size:17px;margin-bottom:8px;padding:6px;background:linear-gradient(#8c1a12,#5a0805);border-bottom:1px solid #FFD700;border-radius:7px;text-shadow:1px 1px 2px #000', socialBox);
  return socialBox;
}

// Pencereyi oyun ekranının ortasında tutar ve oyunla birlikte büyütüp küçültür
function positionSocialBox(box) {
  if (!box || !socialScene) return;
  if (box.dataset.anchored && targetFrame) { positionTargetMenu(box); return; }
  const r = socialScene.game.canvas.getBoundingClientRect();
  const zoom = Phaser.Math.Clamp(r.width / socialScene.scale.width, 0.65, 1.4);
  box.style.left = (r.left + r.width / 2) + 'px';
  box.style.top = (r.top + r.height / 2) + 'px';
  box.style.transform = `translate(-50%,-50%) scale(${zoom})`;
  box.style.maxHeight = Math.max(140, r.height * 0.82 / zoom) + 'px';
}

function openPlayerMenu(name) {
  const box = createSocialBox(name, 'player', name);
  placeUnderTargetFrame(box);
  if (social.friends.some(f => f.username === name)) {
    socialButton('Arkadaşlıktan Çıkar', () => socket.emit('friendRemove', name), box);
  } else {
    const incoming = social.requests.includes(name);
    socialButton(incoming ? 'İsteği Kabul Et' : 'Arkadaş Ekle', () => socket.emit('friendAdd', name), box);
  }
  socialButton('Mesaj At', () => openPm(name), box);
  socialButton('Ticaret Yap', () => { closeSocial(); socket.emit('tradeRequest', { name }); }, box);
  socialButton('Klana Davet Et', () => socket.emit('clanAction', { action: 'invite', value: name }), box);
  socialButton('Engelle / Engeli Aç', () => socket.emit('prefsSet', { key: 'block', value: name }), box);
  socialButton('Profili Gör', () => showTargetProfile(name), box);
  socialButton('Hedefi Bırak', () => { closeSocial(); clearTarget(); }, box);
  socialButton('Kapat', closeSocial, box);
  box.querySelectorAll('button').forEach(b => { b.style.display = 'block'; b.style.width = '100%'; b.style.margin = '4px 0'; });
}

// ---------------- HEDEF ÇUBUĞU (AQW tarzı) ----------------
const TARGET_W = 230;
let targetId = null;
let targetFrame = null;

function setTarget(id) {
  clearTarget();
  const scene = socialScene;
  const other = otherPlayers[id];
  if (!scene || !other) return;
  targetId = id;
  const left = -TARGET_W / 2;
  // Kendi profil kartının hemen sağında durur
  const c = scene.add.container(12 + PROFILE_W + 20 + TARGET_W / 2, 12 + PROFILE_H / 2);
  const panel = scene.add.rectangle(0, 0, TARGET_W, 70, 0x15100d, 0.94).setStrokeStyle(2, 0x8a6a2f, 1).setInteractive({ useHandCursor: true });
  const ring = scene.add.circle(left + 35, 0, 28, 0x4a1a12).setStrokeStyle(3, 0xc9a24a, 1);
  const avatar = scene.add.image(left + 35, 0, getCharacterTexture(other.equipped)).setDisplaySize(46, 46).setName('avatar');
  const style = { fontSize: '13px', color: '#ffffff', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 };
  const name = scene.add.text(left + 72, -20, otherPlayersNames[id].text, style).setOrigin(0, 0.5);
  const info = scene.add.text(left + 72, -2, '', { fontSize: '11px', color: '#d8b56a' }).setOrigin(0, 0.5).setName('info');
  const track = scene.add.rectangle(left + 72, 18, 145, 13, 0x330000).setOrigin(0, 0.5);
  const fill = scene.add.rectangle(left + 72, 18, 145, 13, 0xc8202a).setOrigin(0, 0.5).setName('fill');
  const hpText = scene.add.text(left + 144, 18, '', { fontSize: '10px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5).setName('hp');
  c.add([panel, ring, avatar, name, info, track, fill, hpText]);
  c.setDepth(5);
  panel.on('pointerdown', () => {
    if (socialView && socialView.type === 'player') closeSocial();
    else { openPlayerMenu(name.text); socket.emit('socialGet'); }
  });
  targetFrame = c;
  updateTargetFrame();
}

function updateTargetFrame() {
  if (!targetFrame) return;
  if (bossTargetMap) { updateBossFrame(); return; }
  const other = otherPlayers[targetId];
  if (!other) { // oyuncu ayrıldı ya da harita değişti
    if (socialView && socialView.type === 'player') closeSocial();
    clearTarget();
    return;
  }
  const hp = Phaser.Math.Clamp(other.health, 0, 100);
  targetFrame.getByName('fill').width = 145 * (hp / 100);
  targetFrame.getByName('hp').setText(`${Math.round(hp)}/100`);
  targetFrame.getByName('info').setText(`Lv ${other.level || 1}`);
  const key = getCharacterTexture(other.equipped);
  const avatar = targetFrame.getByName('avatar');
  if (avatar.texture.key !== key) avatar.setTexture(key).setDisplaySize(46, 46);
}


// =====================================================================
//  BOSS: SALDIRI ANİMASYONU + EFEKT + TIKLAYINCA HEDEF/PROFİL
// =====================================================================
// server.js'teki CONTENT'te attackFrames/fx yazmıyorsa bu varsayılanlar kullanılır
const BOSS_ATTACK_DEFAULTS = {
  boss1: { frames: ['rm1.png', 'rm2.png', 'rm3.png'], fx: 'fire' },
  boss2: { frames: ['sm1.png', 'sm2.png', 'sm3.png', 'sm4.png'], fx: 'ice' }
};
function getBossAttackFrames(def) {
  return (def.attackFrames && def.attackFrames.length) ? def.attackFrames
    : ((BOSS_ATTACK_DEFAULTS[def.id] || {}).frames || []);
}
function getBossFxKind(def) {
  return def.fx || (BOSS_ATTACK_DEFAULTS[def.id] || {}).fx || 'fire';
}
const BOSS_FX_THEMES = {
  fire: { main: 0xff4422, light: 0xffd9a0, spark: 0xffaa33 },
  ice:  { main: 0x55d8ff, light: 0xffffff, spark: 0xaaf0ff },
  soul: { main: 0x9d6bff, light: 0xeaffff, spark: 0x66e0ff }
};

// Boss saldırı kareleri sırayla oynar: ... -> savurma -> vuruş sonrası -> bekleme.
// totalMs = vuruşun hedefe isabet edeceği an (sunucudaki uyarı süresiyle aynı).
function playBossAttackAnim(scene, tx, ty, totalMs) {
  const b = boss;
  if (!b || !b.active || b.alive === false) return;
  const def = CONTENT.bosses.find(x => x.id === currentMap);
  if (!def) return;
  const fxKind = getBossFxKind(def);
  const theme = BOSS_FX_THEMES[fxKind] || BOSS_FX_THEMES.fire;
  const allKeys = getBossAttackFrames(def).map((_, i) => 'batk_' + def.id + '_' + i);
  const frames = allKeys.filter(k => scene.textures.exists(k));
  if (frames.length < allKeys.length) console.warn('[BOSS ANIM] yüklenemeyen kare var (PNG server.js yanında mı?):', allKeys.filter(k => !scene.textures.exists(k)));
  if (!frames.length) console.warn('[BOSS ANIM] ' + def.id + ' için saldırı karesi yok, sadece efekt oynuyor');
  const seq = ++b.atkSeq;
  const alive = () => boss === b && b.active && b.atkSeq === seq;
  const idleH = scene.textures.get(b.idleKey).getSourceImage().height;
  const swingAt = Math.max(0, totalMs - 220);

  // Oyuncunun yürüme/vuruş animasyonu gibi: kareler Phaser animasyonu olarak akıcı oynar.
  // Hazırlık kareleri swingAt'e kadar yayılır, sondan bir önceki kare = savurma, son kare = vuruş sonrası.
  const n = frames.length;
  if (n > 0) {
    const animKey = 'batk_anim_' + def.id + '_' + totalMs;
    if (!scene.anims.exists(animKey)) {
      const prep = Math.max(0, n - 2);
      const list = frames.map((key, i) => {
        let hold;
        if (i < prep) hold = swingAt / prep;
        else if (i === n - 2 || n === 1) hold = 220 + (n === 1 ? 450 : 0);
        else hold = 450;
        if (n === 2 && i === 0) hold = totalMs;   // 2 karede: bekle, sonra vur
        return { key, duration: Math.max(30, Math.round(hold)) };
      });
      scene.anims.create({ key: animKey, frames: list, frameRate: 60, repeat: 0 });
    }
    // Önceki saldırının dinleyicilerini temizle
    if (b.__atkOff) b.__atkOff();
    const onUpdate = (anim, frame) => {
      if (!alive()) return;
      const src = scene.textures.get(frame.textureKey).getSourceImage();
      // Karakter boyu bekleme karesiyle aynı kalsın; kareler sola bakıyor, hedefe doğru çevrilir
      b.setScale(b.baseScale * (idleH / src.height) * (def.attackScale || 1));
      b.setFlipX(tx > b.x);
    };
    const toIdle = () => {
      if (b.__atkOff) b.__atkOff();
      if (!alive()) return;
      b.setTexture(b.idleKey);
      b.setScale(b.baseScale);
      b.setFlipX(false);
    };
    b.__atkOff = () => {
      b.off('animationupdate', onUpdate);
      b.off('animationcomplete', toIdle);
      b.__atkOff = null;
    };
    b.on('animationupdate', onUpdate);
    b.once('animationcomplete', toIdle);
    b.anims.play(animKey, true);
    scene.time.delayedCall(totalMs + 900, () => { if (boss === b && b.active && b.atkSeq === seq && b.texture.key !== b.idleKey) { if (b.__atkOff) b.__atkOff(); b.setTexture(b.idleKey); b.setScale(b.baseScale); b.setFlipX(false); } });
    onUpdate(null, { textureKey: frames[0] }); // ilk kare için ölçek/yön hemen uygulansın
  }

  // MoonGhost: ruh emme efekti
  if (fxKind === 'soul') { fxBossSoulDrain(scene, b, tx, ty, totalMs); return; }

  // Savurma anında kesik efekti, vuruş anında yer efekti
  scene.time.delayedCall(swingAt, () => { if (alive() || boss === b) fxBossSlash(scene, b, tx, ty, theme); });
  scene.time.delayedCall(totalMs, () => { if (boss === b && b.active) fxBossImpact(scene, tx, ty + 30, theme, fxKind); });
}

// Boss'tan hedefe doğru savrulan parlak kesik yayı
function fxBossSlash(scene, b, tx, ty, theme) {
  const ang = Math.atan2(ty - b.y, tx - b.x);
  const g = scene.add.graphics({ x: b.x, y: b.y }).setDepth(6).setBlendMode(Phaser.BlendModes.ADD);
  const R = 130;
  g.lineStyle(18, theme.main, 0.9);
  g.beginPath(); g.arc(0, 0, R, -0.9, 0.9, false); g.strokePath();
  g.lineStyle(7, theme.light, 1);
  g.beginPath(); g.arc(0, 0, R, -0.8, 0.8, false); g.strokePath();
  g.setRotation(ang - 0.9).setScale(0.7);
  scene.tweens.add({
    targets: g, rotation: ang + 0.9, scaleX: 1.3, scaleY: 1.3, alpha: 0,
    duration: 320, ease: 'Cubic.easeOut', onComplete: () => g.destroy()
  });
  fxBurst(scene, b.x, b.y, theme.spark, 10, 90, 16);
}

// Vuruşun yere indiği an: halka, parlama, parçacık ve (buz için) kırılan kristaller
function fxBossImpact(scene, x, y, theme, kind) {
  fxRing(scene, x, y, theme.main, 95, 450);
  fxRing(scene, x, y, theme.light, 55, 300);
  fxFade(scene, fxDot(scene, x, y, theme.main, 210, 4).setAlpha(0.75), {}, 420);
  fxBurst(scene, x, y, theme.main, 22, 105, 24);
  fxBurst(scene, x, y, theme.spark, 14, 70, 14);
  for (let i = 0; i < 10; i++) {
    const ox = Phaser.Math.Between(-60, 60);
    if (kind === 'ice') {
      const shard = scene.add.triangle(x + ox, y, 0, 14, 5, 0, 10, 14, theme.light, 0.95).setDepth(6).setRotation(Phaser.Math.FloatBetween(-0.6, 0.6));
      fxFade(scene, shard, { y: y - Phaser.Math.Between(40, 100), x: x + ox * 1.6, rotation: Phaser.Math.FloatBetween(-3, 3) }, Phaser.Math.Between(500, 800));
    } else {
      fxFade(scene, fxDot(scene, x + ox, y, theme.spark, Phaser.Math.Between(8, 16)), { y: y - Phaser.Math.Between(40, 110), scale: 0 }, Phaser.Math.Between(500, 850));
    }
  }
  scene.cameras.main.shake(140, 0.005);
}

// ---- Boss ganimeti (server.js CONTENT -> drops) ----
function getBossDrops(mapId) {
  const def = CONTENT.bosses.find(b => b.id === mapId);
  return ((def && def.drops) || []).filter(d => CONTENT.items[d.item]);
}

// 0.2 -> "%20"
function dropPercent(chance) {
  return '%' + Math.round(Math.min(1, chance) * 1000) / 10;
}

// Düşen karakterin skilleri: ikon, hasar ve bekleme süresi.
// base = server.js'teki MOONGHOST_BASE_ATTACK ile aynı olmalı.
const LOOT_SKILL_INFO = {
  moonghostcaos: {
    base: 20,
    skills: () => MOONGHOST_SKILLS,
    text: {
      31: 'Hedefe ruh fırlatır',
      32: 'Üç hayalet birden saldırır',
      33: 'Ruh bağı kurup ruhu çeker',
      34: '6 sn güç verir',
      35: 'Gökten ay ve ruh yağmuru'
    }
  }
};

function addSkillList(parent, itemId) {
  const info = LOOT_SKILL_INFO[itemId];
  if (!info) return;
  socialEl('div', '⚔️ Karakterin Skilleri', 'margin:4px 0 6px;font-weight:bold;color:#ffe9a8;font-size:13px', parent);
  info.skills().forEach(sk => {
    const color = '#' + sk.color.toString(16).padStart(6, '0');
    const row = socialEl('div', '', `display:flex;gap:7px;align-items:center;text-align:left;background:#0d0906;border:1px solid ${color};border-radius:7px;padding:4px 6px;margin-bottom:4px`, parent);
    const icon = socialEl('img', '', 'width:34px;height:34px;flex:none', row);
    icon.src = socialScene.textures.get(makeSkillIcon(socialScene, sk)).getSourceImage().toDataURL();
    icon.alt = sk.name;
    const col = socialEl('div', '', 'flex:1;min-width:0', row);
    socialEl('div', `${sk.digit}. ${sk.name}`, `font-weight:bold;font-size:12px;color:${color}`, col);
    const power = sk.type === 'heal' ? `+${sk.healAmount} can` : `${Math.round(info.base * sk.dmgMult)} hasar`;
    socialEl('div', `${power} • ${sk.cooldown / 1000} sn bekleme`, 'font-size:11px;color:#fff', col);
    socialEl('div', info.text[sk.id] || '', 'font-size:11px;color:#bbb', col);
  });
}

// Boss profil kutusunun içine "Ganimet" bölümü
function addLootSection(box, mapId) {
  const drops = getBossDrops(mapId);
  socialEl('div', '🎁 Ganimet', 'margin:10px 0 6px;font-weight:bold;color:#ffe9a8;border-top:1px solid #8a6a2f;padding-top:8px', box);
  if (!drops.length) {
    socialEl('div', 'Bu boss eşya düşürmüyor.', 'color:#aaa;font-size:12px', box);
    return;
  }
  drops.forEach(d => {
    const it = CONTENT.items[d.item];
    const color = '#' + (RARITY_COLORS[it.rarity] || 0x999999).toString(16).padStart(6, '0');
    const card = socialEl('div', '', `display:flex;gap:8px;align-items:center;text-align:left;background:#0d0906;border:2px solid ${color};border-radius:8px;padding:6px;margin-bottom:6px`, box);
    if (it.image) {
      const img = socialEl('img', '', 'width:64px;height:80px;object-fit:contain;flex:none', card);
      img.src = it.image;
      img.alt = it.name;
    }
    const info = socialEl('div', '', 'flex:1;min-width:0', card);
    socialEl('div', it.name, `font-weight:bold;color:${color}`, info);
    socialEl('div', `${RARITY_LABELS[it.rarity] || ''} ${ITEM_TYPE_LABELS[it.type] || ''}`, 'font-size:11px;color:#bbb', info);
    socialEl('div', `Düşme şansı: ${dropPercent(d.chance)}`, 'font-size:13px;color:#7dffb0;font-weight:bold', info);
    if (it.desc) socialEl('div', it.desc, 'font-size:11px;color:#ddd', info);
    if (inventoryItems.some(i => i.id === d.item)) socialEl('div', '✔ Sende var', 'font-size:11px;color:#ffd700', info);
    addSkillList(box, d.item);
  });
  socialEl('div', 'Şans sadece son vuruşu yapan oyuncu için geçerli.', 'font-size:11px;color:#999', box);
}

// Boss'un altındaki tıklanabilir "Ganimet" rozeti (sadece eşya düşüren bosslarda)
let bossLootBadge = null;
function createLootBadge(scene, mapId, x, y) {
  const drops = getBossDrops(mapId);
  if (!drops.length) return;
  const first = drops[0];
  const w = 150, h = 44;
  const c = scene.add.container(x, y).setDepth(4);
  const bg = scene.add.rectangle(0, 0, w, h, 0x15100d, 0.92).setStrokeStyle(2, 0xffaa00, 1).setInteractive({ useHandCursor: true });
  c.add(bg);
  const key = 'item_' + first.item;
  if (scene.textures.exists(key)) {
    const icon = scene.add.image(-w / 2 + 24, 0, key);
    icon.setScale(Math.min(36 / icon.width, 40 / icon.height));
    c.add(icon);
  }
  const more = drops.length > 1 ? ` +${drops.length - 1}` : '';
  c.add(scene.add.text(18, -9, '🎁 Ganimet' + more, { fontSize: '13px', color: '#ffe9a8', fontStyle: 'bold' }).setOrigin(0.5));
  c.add(scene.add.text(18, 10, `Şans ${dropPercent(first.chance)}`, { fontSize: '12px', color: '#7dffb0', fontStyle: 'bold' }).setOrigin(0.5));
  bg.on('pointerdown', () => {
    if (isDead || isAnyPanelOpen()) return;
    setBossTarget();
    openBossProfile();
  });
  bossLootBadge = c;
}

// ---- Boss'a tıklayınca hedef çubuğu + profil ----
let bossTargetMap = null;

function openBossAt(pointer) {
  if (!boss || boss.alive === false || !BOSS_MAP_IDS.includes(currentMap)) return false;
  const tight = (BOSS_MAPS.find(m => m.id === currentMap) || {}).scale ? 0.45 : 1;
  if (!boss.getBounds().contains(boss.x + (pointer.worldX - boss.x) / tight, pointer.worldY)) return false;
  closeSocial();
  setBossTarget();
  return !!bossTargetMap;
}

function setBossTarget() {
  const scene = socialScene;
  const cfg = BOSS_MAPS.find(m => m.id === currentMap);
  if (!scene || !boss || !cfg) return;
  clearTarget();
  bossTargetMap = currentMap;
  const left = -TARGET_W / 2;
  const c = scene.add.container(12 + PROFILE_W + 20 + TARGET_W / 2, 12 + PROFILE_H / 2);
  const panel = scene.add.rectangle(0, 0, TARGET_W, 70, 0x15100d, 0.94).setStrokeStyle(2, 0xb83a3a, 1).setInteractive({ useHandCursor: true });
  const ring = scene.add.circle(left + 35, 0, 28, 0x3a1212).setStrokeStyle(3, 0xff5555, 1);
  const av = scene.add.image(left + 35, 0, cfg.bossImageKey).setName('avatar');
  const src = scene.textures.get(cfg.bossImageKey).getSourceImage();
  av.setScale(46 / Math.max(src.width, src.height));
  const name = scene.add.text(left + 72, -20, cfg.name, { fontSize: '13px', color: '#FFD700', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 }).setOrigin(0, 0.5);
  const info = scene.add.text(left + 72, -2, 'BOSS', { fontSize: '11px', color: '#ff8a8a' }).setOrigin(0, 0.5).setName('info');
  const track = scene.add.rectangle(left + 72, 18, 145, 13, 0x330000).setOrigin(0, 0.5);
  const fill = scene.add.rectangle(left + 72, 18, 145, 13, 0xe02020).setOrigin(0, 0.5).setName('fill');
  const hpText = scene.add.text(left + 144, 18, '', { fontSize: '10px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5).setName('hp');
  c.add([panel, ring, av, name, info, track, fill, hpText]);
  c.setDepth(5);
  panel.on('pointerdown', () => {
    if (socialView && socialView.type === 'bossprofile') closeSocial();
    else openBossProfile();
  });
  targetFrame = c;
  updateBossFrame();
}

function updateBossFrame() {
  if (!targetFrame) return;
  if (!boss || boss.alive === false || currentMap !== bossTargetMap) { // boss öldü ya da harita değişti
    if (socialView && socialView.type === 'bossprofile') closeSocial();
    clearTarget();
    return;
  }
  const max = boss.maxHealth || 1;
  const ratio = Phaser.Math.Clamp(boss.health / max, 0, 1);
  targetFrame.getByName('fill').width = 145 * ratio;
  targetFrame.getByName('hp').setText(`${Math.max(0, Math.round(boss.health))}/${max}`);
  const lv = boss.info && boss.info.level;
  targetFrame.getByName('info').setText(lv ? `BOSS  Lv ${lv}` : 'BOSS');
}

function openBossProfile() {
  const cfg = BOSS_MAPS.find(m => m.id === bossTargetMap);
  const def = CONTENT.bosses.find(b => b.id === bossTargetMap);
  if (!cfg || !def || !boss) return;
  const info = boss.info || {};
  const box = createSocialBox(cfg.name, 'bossprofile', cfg.name);
  placeUnderTargetFrame(box);
  const img = socialEl('img', '', 'display:block;margin:6px auto;max-width:100%;max-height:120px;filter:drop-shadow(0 2px 4px #000)', box);
  img.src = def.bossImage;
  const engaged = boss.lastDamagedAt && (socialScene.time.now - boss.lastDamagedAt) < 8000;
  [`Seviye: ${info.level || '?'}`,
   `Can: ${Math.max(0, Math.round(boss.health))} / ${boss.maxHealth}`,
   `Saldırı Gücü: ${info.attackPower != null ? info.attackPower : '?'}`,
   `Ödül: ${info.goldReward != null ? info.goldReward : '?'} Altın, ${info.xpReward != null ? info.xpReward : '?'} XP`,
   `Durum: ${engaged ? 'Savaşta ⚔️' : 'Sakin (vurmazsan saldırmaz)'}`
  ].forEach(t => socialEl('div', t, 'margin:4px', box));
  addLootSection(box, bossTargetMap);
  socialButton('Hedefi Bırak', () => { closeSocial(); clearTarget(); }, box);
  socialButton('Kapat', closeSocial, box);
  box.querySelectorAll('button').forEach(b => { b.style.display = 'block'; b.style.width = '100%'; b.style.margin = '4px 0'; });
}

function clearTarget() {
  if (targetFrame) targetFrame.destroy();
  targetFrame = null;
  targetId = null;
  bossTargetMap = null;
}

// Menüyü hedef çubuğunun altında açar ve orada tutar
function placeUnderTargetFrame(box) {
  if (!targetFrame) return;
  box.dataset.anchored = '1';
  box.style.width = '200px';
  box.style.transformOrigin = '0 0';
  positionTargetMenu(box);
}

// Her karede çağrılır: sayfa büyüse, küçülse ya da kaysa da menü çubuğa yapışık kalır
function positionTargetMenu(box) {
  if (!box || !box.dataset.anchored || !targetFrame || !socialScene) return;
  const r = socialScene.game.canvas.getBoundingClientRect();
  const k = r.width / socialScene.scale.width;
  const zoom = Phaser.Math.Clamp(k, 0.65, 1.4); // menü de oyunla birlikte büyür/küçülür
  const x = r.left + (targetFrame.x - TARGET_W / 2) * k;
  const y = r.top + (targetFrame.y + 40) * k;
  box.style.transform = `scale(${zoom})`;
  box.style.left = Math.max(4, Math.min(x, window.innerWidth - box.offsetWidth * zoom - 4)) + 'px';
  box.style.top = y + 'px';
  box.style.maxHeight = Math.max(140, (window.innerHeight - y - 8) / zoom) + 'px';
}

function showTargetProfile(name) {
  const other = otherPlayers[targetId];
  if (!other) return;
  const e = other.equipped || {};
  const box = createSocialBox(name, 'profile', name);
  placeUnderTargetFrame(box);
  [`Seviye: ${other.level || 1}`,
   `Karakter: ${e.character ? itemDisplayName(e.character) : 'Varsayılan'}`,
   e.weapon ? `Silah: ${itemDisplayName(e.weapon)}` : null].filter(Boolean).forEach(t => socialEl('div', t, 'margin:4px', box));
  socialButton('Geri', () => openPlayerMenu(name), box);
}

function openFriends(refresh = true) {
  const box = createSocialBox('Arkadaşlar', 'friends');
  if (refresh) socket.emit('socialGet');
  const row = (text) => {
    const r = socialEl('div', '', 'border-top:1px solid #553;padding:6px 0', box);
    socialEl('div', text, '', r);
    return r;
  };

  social.requests.forEach(name => {
    const r = row(name + ' arkadaş olmak istiyor');
    socialButton('Kabul', () => socket.emit('friendAdd', name), r);
    socialButton('Reddet', () => socket.emit('friendRemove', name), r);
  });
  social.friends.forEach(f => {
    const r = row((f.online ? '🟢 ' : '⚪ ') + f.username + ' (Lv ' + f.level + ')');
    socialButton('Mesaj', () => openPm(f.username), r);
    socialButton('Çıkar', () => socket.emit('friendRemove', f.username), r);
  });
  if (!social.friends.length) row('Henüz arkadaşın yok. Bir oyuncuya tıkla.');

  // Arkadaş olmayanlardan gelen mesajlar
  Object.keys(pmHistory)
    .filter(n => !social.friends.some(f => f.username === n))
    .forEach(n => socialButton('Mesajlar: ' + n, () => openPm(n), row('')));

  socialButton('Kapat', closeSocial, box);
}

function addPmLine(line) {
  const log = socialBox && socialBox.querySelector('.pm-log');
  if (!log) return;
  socialEl('div', line, 'margin:2px 0;word-break:break-word', log);
  log.scrollTop = log.scrollHeight;
}

function openPm(name) {
  const box = createSocialBox('Mesaj: ' + name, 'chat', name);
  const log = socialEl('div', '', 'height:180px;overflow-y:auto;text-align:left;background:#000a;border-radius:6px;padding:6px', box);
  log.className = 'pm-log';
  (pmHistory[name] || []).forEach(addPmLine);

  const input = socialEl('input', '', 'width:100%;box-sizing:border-box;margin:8px 0 4px;padding:7px;border-radius:6px;border:1px solid #FFD700', box);
  input.maxLength = 150;
  input.placeholder = 'Mesaj yaz...';
  const send = () => {
    const text = input.value.trim();
    if (!text) return;
    socket.emit('privateMessage', { to: name, text });
    input.value = '';
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // oyun tuşları tetiklenmesin
    if (e.key === 'Enter') send();
    if (e.key === 'Escape') closeSocial();
  });
  input.addEventListener('focus', () => {
    isChatFocused = true;
    if (socialScene.input.keyboard) socialScene.input.keyboard.enabled = false;
  });
  input.addEventListener('blur', () => {
    isChatFocused = false;
    if (socialScene.input.keyboard) socialScene.input.keyboard.enabled = true;
  });
  socialButton('Gönder', send, box);
  socialButton('Kapat', closeSocial, box);
}

// ---------------- SOHBET: sol alta, alt çubuğun içine yerleştirilir ----------------
let chatDockReady = false;

function initChatDock(scene) {
  const box = document.getElementById('chat-container');
  const log = document.getElementById('chat-messages');
  const input = document.getElementById('chat-input');
  if (!box || !log || !input) return;
  const css = (el, styles) => Object.entries(styles).forEach(([k, v]) => el.style.setProperty(k, v, 'important'));

  if (box.parentElement !== document.body) document.body.appendChild(box);
  let send = document.getElementById('chat-send');
  if (!send) {
    send = document.createElement('button');
    send.id = 'chat-send';
    send.textContent = 'Gönder';
    input.insertAdjacentElement('afterend', send);
    send.onclick = () => input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter' }));
  }
  css(box, { position: 'fixed', top: 'auto', right: 'auto', width: '420px', height: 'auto', margin: '0', padding: '0', background: 'transparent', border: 'none', 'box-shadow': 'none', 'z-index': '5', 'transform-origin': 'left bottom' });
  css(log, { height: '130px', 'max-height': '130px', 'overflow-y': 'auto', background: 'transparent', border: 'none', margin: '0 0 16px 0', padding: '0', color: '#ffffff', 'font-size': '13px', 'text-align': 'left', 'text-shadow': '1px 1px 2px #000, -1px -1px 2px #000' });
  css(input, { width: '330px', height: '30px', 'box-sizing': 'border-box', display: 'inline-block', margin: '0', padding: '0 12px', background: '#05070b', color: '#ffffff', border: '2px solid #9a7b3f', 'border-radius': '15px' });
  css(send, { width: '74px', height: '30px', 'margin-left': '6px', background: '#2b3345', color: '#ffffff', border: '2px solid #9a7b3f', 'border-radius': '15px', 'font-weight': 'bold', cursor: 'pointer', 'vertical-align': 'top' });

  // ---- MOBİL: sohbet varsayılan kapalı, 💬 düğmesiyle açılır ----
  const isMobilePage = !!window.IS_MOBILE_PAGE;
  let chatBtn = document.getElementById('mobile-chat-toggle');
  let chatOpen = false;
  if (isMobilePage) {
    if (!chatBtn) {
      chatBtn = document.createElement('button');
      chatBtn.id = 'mobile-chat-toggle';
      chatBtn.textContent = '💬';
      document.body.appendChild(chatBtn);
      chatBtn.addEventListener('click', () => {
        chatOpen = !chatOpen;
        css(box, { display: chatOpen ? 'block' : 'none' });
        if (!chatOpen) input.blur();
      });
    }
    css(chatBtn, { position: 'fixed', 'z-index': '6', width: '28px', height: '28px', 'border-radius': '50%', background: '#2b3345', border: '2px solid #9a7b3f', color: '#fff', 'font-size': '13px', padding: '0', cursor: 'pointer', 'touch-action': 'manipulation' });
    css(box, { display: 'none' });
  }

  const place = () => {
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_WIDTH;
    if (isMobilePage) {
      // Sohbet kutusu alt çubuğun üstünde, 💬 düğmesi sol altta (can/skill çubuğuna çarpmasın)
      css(box, { left: (r.left + 56 * k) + 'px', bottom: (window.innerHeight - r.bottom + 78 * k) + 'px', transform: 'scale(' + Math.max(k, 0.8) + ')' });
      css(chatBtn, { left: (r.left + 8) + 'px', bottom: (window.innerHeight - r.bottom + 70 * k) + 'px' });
      return;
    }
    css(box, { left: (r.left + 8 * k) + 'px', bottom: (window.innerHeight - r.bottom + 24 * k) + 'px', transform: 'scale(' + k + ')' });
  };
  place();
  if (!chatDockReady) {
    chatDockReady = true;
    window.addEventListener('resize', () => setTimeout(place, 100));
    window.addEventListener('scroll', place);
    scene.scale.on('resize', place);
  }
}


// =====================================================================
//  MOBİL KONTROLLER: joystick + büyük skill düğmeleri (sadece mobile.html)
//  PC sayfasında (game.html) hiçbir şey yapmaz. Mod: localStorage 'ctrlMode'
//  ('joy' = joystick, 'tap' = dokunarak yürü). Oyun içinde 🕹️ ile değişir.
// =====================================================================
let mobileJoyOn = false;
let mobileJoyInit = false;
let joyVec = null;          // joystick yönü {x,y} (normalize), bırakılınca null
let joyDriving = false;     // karakteri şu an joystick yürütüyor mu
let joyPointerId = null;
let mcEls = null;           // { joy, knob, skills }
let mcSkillSet = null;
let mcButtons = [];
let mcHoldTimer = null;
let mcPlacedAt = 0;

function mcCss(el, styles) {
  Object.entries(styles).forEach(([k, v]) => el.style.setProperty(k, v, 'important'));
}

function ensureMobileControls(scene) {
  if (mobileJoyInit) return;
  mobileJoyInit = true;
  let saved = null;
  try { saved = localStorage.getItem('ctrlMode'); } catch (e) {}
  mobileJoyOn = saved !== 'tap'; // ilk açılışta joystick
  window.JOYSTICK_ON = mobileJoyOn;
  document.body.classList.toggle('joy-on', mobileJoyOn);

  const joy = document.createElement('div');
  joy.id = 'mc-joy';
  const knob = document.createElement('div');
  knob.id = 'mc-knob';
  joy.appendChild(knob);
  const skills = document.createElement('div');
  skills.id = 'mc-skills';
  document.body.appendChild(joy);
  document.body.appendChild(skills);
  mcEls = { joy, knob, skills };

  mcCss(joy, { position: 'fixed', display: 'none', 'z-index': '7', 'border-radius': '50%', 'box-sizing': 'border-box',
    background: 'radial-gradient(circle, rgba(255,255,255,.10) 0%, rgba(0,0,0,.45) 70%)',
    border: '3px solid rgba(247,201,95,.55)', 'box-shadow': '0 0 14px rgba(0,0,0,.6) inset', 'touch-action': 'none' });
  mcCss(knob, { position: 'absolute', left: '50%', top: '50%', 'border-radius': '50%', 'pointer-events': 'none',
    background: 'radial-gradient(circle at 35% 30%, #fff3b8, #d9a93a 55%, #8a5f14)',
    border: '2px solid #3a2408', 'box-shadow': '0 2px 8px #000a' });
  mcCss(skills, { position: 'fixed', display: 'none', 'z-index': '7', width: '165px', height: '165px',
    'transform-origin': 'right bottom', 'touch-action': 'none' });

  const setKnob = (dx, dy) => { knob.style.transform = 'translate(-50%,-50%) translate(' + dx + 'px,' + dy + 'px)'; };
  setKnob(0, 0);
  const handle = (e) => {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const maxR = r.width * 0.36;
    const len = Math.hypot(dx, dy);
    if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
    setKnob(dx, dy);
    const m = Math.min(len, maxR) / maxR;
    const l2 = Math.hypot(dx, dy) || 1;
    joyVec = m > 0.18 ? { x: dx / l2, y: dy / l2 } : null; // ölü bölge
  };
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joyPointerId = e.pointerId;
    try { joy.setPointerCapture(e.pointerId); } catch (_) {}
    handle(e);
  });
  joy.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    handle(e);
  });
  const end = (e) => {
    if (e.pointerId !== joyPointerId) return;
    joyPointerId = null; joyVec = null; setKnob(0, 0);
  };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => joy.addEventListener(ev, end));

  window.addEventListener('resize', () => { mcPlacedAt = 0; });
  window.addEventListener('orientationchange', () => { mcPlacedAt = 0; });
}

// Skill düğmelerini (karaktere göre 5 adet) yeniden kurar
function buildMobileSkillButtons(scene) {
  const box = mcEls.skills;
  box.innerHTML = '';
  mcButtons = [];
  mcSkillSet = getSkills();
  // 0 = büyük saldırı düğmesi, 1-4 = etrafında yay şeklinde skiller
  const layout = [
    { s: 76, r: 0,   b: 0 },
    { s: 50, r: 109, b: 13 },
    { s: 50, r: 96,  b: 61 },
    { s: 50, r: 61,  b: 96 },
    { s: 50, r: 13,  b: 109 },
    { s: 50, r: 158, b: 4 }
  ];
  mcSkillSet.forEach((sk, i) => {
    const L = layout[i];
    let img = '';
    try { img = scene.textures.get(makeSkillIcon(scene, sk)).getSourceImage().toDataURL(); } catch (e) {}
    const col = '#' + sk.color.toString(16).padStart(6, '0');
    const b = document.createElement('div');
    mcCss(b, { position: 'absolute', right: L.r + 'px', bottom: L.b + 'px', width: L.s + 'px', height: L.s + 'px',
      'border-radius': '50%', 'box-sizing': 'border-box', overflow: 'hidden', 'touch-action': 'none',
      background: (img ? 'url(' + img + ') center/62% no-repeat, ' : '') + 'radial-gradient(circle at 35% 30%, #2b2f3a, #0d0d12)',
      border: '3px solid ' + col, 'box-shadow': '0 0 10px ' + col + '99, 0 3px 8px #000a' });
    const cd = document.createElement('div');
    mcCss(cd, { position: 'absolute', left: '0', right: '0', bottom: '0', height: '0%', background: 'rgba(0,0,0,.65)', 'pointer-events': 'none' });
    const tx = document.createElement('div');
    mcCss(tx, { position: 'absolute', inset: '0', display: 'flex', 'align-items': 'center', 'justify-content': 'center',
      color: '#fff', font: 'bold 18px Georgia,serif', 'text-shadow': '0 0 4px #000', 'pointer-events': 'none' });
    b.appendChild(cd);
    b.appendChild(tx);

    const stopHold = () => { if (i === 0 && mcHoldTimer) { clearInterval(mcHoldTimer); mcHoldTimer = null; } };
    let tipTimer = null;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.style.setProperty('transform', 'scale(.92)', 'important');
      useSkill(scene, i);
      if (i > 0) tipTimer = setTimeout(() => showSkillTip(scene, sk, scene.scale.width / 2, scene.scale.height * 0.6), 450);
      if (i === 0) { // basılı tut = otomatik vur (bekleme süresi zaten korur)
        stopHold();
        mcHoldTimer = setInterval(() => useSkill(scene, 0), 120);
      }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => b.addEventListener(ev, () => {
      b.style.removeProperty('transform');
      clearTimeout(tipTimer);
      hideSkillTip();
      stopHold();
    }));
    box.appendChild(b);
    mcButtons.push({ cd, tx });
  });
}

function updateMobileSkillCooldowns(scene) {
  const now = scene.time.now;
  mcSkillSet.forEach((sk, i) => {
    const bt = mcButtons[i];
    if (!bt) return;
    const rem = skillReadyAt[i] - now;
    if (rem > 0) {
      bt.cd.style.setProperty('height', Math.min(100, rem / sk.cooldown * 100) + '%', 'important');
      bt.tx.textContent = Math.ceil(rem / 1000);
    } else {
      bt.cd.style.setProperty('height', '0%', 'important');
      bt.tx.textContent = '';
    }
  });
}

// Joystick ve düğmeleri oyun çerçevesinin alt çubuğunun hemen üstüne yerleştirir
function placeMobileControls(scene) {
  const r = scene.game.canvas.getBoundingClientRect();
  const k = r.width / GAME_WIDTH;
  const s = Math.min(1.35, Math.max(0.85, k * 1.35));
  const bottom = (window.innerHeight - r.bottom) + 64 * k + 10;
  const joySize = 130 * s;
  mcCss(mcEls.joy, { width: joySize + 'px', height: joySize + 'px', left: (r.left + 58) + 'px', bottom: bottom + 'px' });
  mcCss(mcEls.knob, { width: (52 * s) + 'px', height: (52 * s) + 'px' });
  mcCss(mcEls.skills, { right: ((window.innerWidth - r.right) + 10) + 'px', bottom: bottom + 'px', transform: 'scale(' + s + ')' });
}

function stopJoyDrive() {
  if (!joyDriving) return;
  joyDriving = false;
  target = null;
  if (player && player.body) player.setVelocity(0);
  if (socket && player) socket.emit('move', { x: player.x, y: player.y });
}

// Her karede çağrılır (update içinden)
function updateMobileControls(scene) {
  if (!window.IS_MOBILE_PAGE || !scene) return;
  ensureMobileControls(scene);

  const inGame = !!(bottomHud && bottomHud.visible) && !isDead;
  const show = mobileJoyOn && inGame && !isAnyPanelOpen();
  mcEls.joy.style.setProperty('display', show ? 'block' : 'none', 'important');
  mcEls.skills.style.setProperty('display', show ? 'block' : 'none', 'important');
  // Joystick modunda küçük Phaser skill çubuğu gizlenir (yerine büyük düğmeler var)
  if (skillBarContainer) skillBarContainer.setVisible(!mobileJoyOn);

  if (!show) {
    joyVec = null; stopJoyDrive();
    if (mcHoldTimer) { clearInterval(mcHoldTimer); mcHoldTimer = null; } // gizlenirken otomatik vuruş takılı kalmasın
    return;
  }

  if (mcSkillSet !== getSkills()) buildMobileSkillButtons(scene);
  updateMobileSkillCooldowns(scene);
  if (scene.time.now - mcPlacedAt > 500) { mcPlacedAt = scene.time.now; placeMobileControls(scene); }

  if (!player || !player.active || isAnyPanelOpen() || isChatFocused) { stopJoyDrive(); return; }

  if (joyVec) {
    joyDriving = true;
    target = { x: player.x + joyVec.x * 60, y: player.y + joyVec.y * 60 };
    if (joyVec.x > 0.25) { playerDirection = 'right'; player.scaleX = 1; }
    else if (joyVec.x < -0.25) { playerDirection = 'left'; player.scaleX = -1; }
  } else {
    stopJoyDrive();
  }
}

// mobile.html'deki 🕹️ düğmesi bunu çağırır: joystick <-> dokunarak yürü
window.toggleJoystickMode = function () {
  if (!mobileJoyInit) return;
  mobileJoyOn = !mobileJoyOn;
  window.JOYSTICK_ON = mobileJoyOn;
  document.body.classList.toggle('joy-on', mobileJoyOn);
  try { localStorage.setItem('ctrlMode', mobileJoyOn ? 'joy' : 'tap'); } catch (e) {}
  joyVec = null;
  stopJoyDrive();
  if (!mobileJoyOn) target = null;
  if (socialScene) showToast(socialScene, mobileJoyOn ? '🕹️ Joystick modu' : '👆 Dokunarak hareket modu');
};

// ================= KLAN VE TİCARET (ARAYÜZ) =================
const uiBoxes = {};
function uiBox(id, title, onClose) {
  const scroll = uiBoxes[id] ? uiBoxes[id].scrollTop : 0;
  if (uiBoxes[id]) uiBoxes[id].remove();
  setTimeout(() => { if (uiBoxes[id]) uiBoxes[id].scrollTop = scroll; }, 0);
  const box = uiBoxes[id] = document.createElement('div');
  box.style.cssText = 'position:fixed;top:max(8px, env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:99990;width:340px;max-width:94vw;max-height:calc(100% - 20px);touch-action:pan-y;' +
    'overflow:auto;box-sizing:border-box;padding:14px;background:#1d1216f5;color:#ffe9c4;border:2px solid #a8323e;border-radius:10px;font:14px sans-serif';
  box.addEventListener('keydown', e => e.stopPropagation());
  uiEl(box, 'b', title);
  uiBtn(box, 'Kapat', () => { box.remove(); delete uiBoxes[id]; if (onClose) onClose(); });
  document.body.appendChild(box);
  return box;
}
function uiClose(id) { if (uiBoxes[id]) { uiBoxes[id].remove(); delete uiBoxes[id]; } }
function uiEl(parent, tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
}
function uiBtn(parent, text, onClick) {
  const b = uiEl(parent, 'button', text);
  b.style.cssText = 'margin:3px;padding:5px 9px;background:#7d1420;color:#fff;border:1px solid #d9a441;border-radius:5px;cursor:pointer';
  b.onclick = onClick;
  return b;
}
function uiInput(parent, placeholder, type) {
  const i = uiEl(parent, 'input');
  i.placeholder = placeholder;
  i.type = type || 'text';
  i.style.cssText = 'padding:5px;margin:3px;width:60%';
  return i;
}

let clanData = null;
const clanLog = [];
let clanDraft = ''; // yeni mesaj gelince yazdığın silinmesin
function openClan() { uiBox('clan', 'Klan '); socket.emit('clanGet'); }

function renderClan() {
  if (!uiBoxes.clan || !clanData) return;
  const box = uiBox('clan', 'Klan ');
  const act = (action, value) => socket.emit('clanAction', { action, value });
  const c = clanData.clan;
  if (!c) {
    uiEl(box, 'p', `Klan kur (${clanData.cost} altın)`);
    const name = uiInput(box, 'Klan adı');
    uiBtn(box, 'Kur', () => act('create', name.value));
    uiEl(box, 'p', clanData.openClans.length ? 'Açık klanlar:' : 'Şu an açık klan yok.');
    clanData.openClans.forEach(n => uiBtn(box, n + ' klanına katıl', () => act('join', n)));
    return;
  }
  const mine = (c.members.find(m => m.name === clanData.me) || {}).role;
  const titles = { leader: '👑 Lider', officer: '⭐ Yetkili', member: 'Üye' };
  uiEl(box, 'h3', `${c.name} (${c.open ? 'herkese açık' : 'davetle'})`);
  if (c.motd) uiEl(box, 'p', '📜 ' + c.motd);
  c.members.forEach(m => {
    const row = uiEl(box, 'div', `${m.online ? '🟢' : '⚪'} ${m.name} · ${titles[m.role]} `);
    if (m.name === clanData.me) return;
    if (mine === 'leader') {
      uiBtn(row, m.role === 'officer' ? 'Yetkiyi al' : 'Yetki ver', () => act(m.role === 'officer' ? 'demote' : 'promote', m.name));
      uiBtn(row, 'Lider yap', () => act('transfer', m.name));
    }
    if (mine === 'leader' || (mine === 'officer' && m.role === 'member')) uiBtn(row, 'At', () => act('kick', m.name));
  });
  if (mine !== 'member') {
    const text = uiInput(box, 'Klan duyurusu / oyuncu adı');
    uiBtn(box, 'Duyuru yaz', () => act('motd', text.value));
    uiBtn(box, 'Davet et', () => act('invite', text.value));
  }
  if (mine === 'leader') {
    uiBtn(box, c.open ? 'Alımı kapat' : 'Alımı aç', () => act('toggle'));
    const d = uiBtn(box, 'Klanı dağıt', () => { if (d.dataset.sure) act('disband'); else { d.dataset.sure = '1'; d.textContent = 'Emin misin? Tekrar bas'; } });
  }
  uiBtn(box, 'Klandan ayrıl', () => act('leave'));
  uiEl(box, 'p', 'Klan sohbeti');
  const logBox = uiEl(box, 'div');
  logBox.id = 'clan-log';
  logBox.style.cssText = 'max-height:120px;overflow:auto;background:#0006;border-radius:8px;padding:6px;word-break:break-word';
  clanLog.slice(-30).forEach(line => uiEl(logBox, 'div', line));
  setTimeout(() => { logBox.scrollTop = logBox.scrollHeight; }, 0);
  const msg = uiInput(box, 'Mesaj yaz');
  msg.value = clanDraft;
  msg.oninput = () => { clanDraft = msg.value; };
  msg.maxLength = 150;
  const send = () => {
    if (!msg.value.trim() || Date.now() < clanWaitUntil) return;
    socket.emit('clanChat', { text: msg.value });
    msg.value = clanDraft = '';
    clanWaitUntil = Date.now() + 5000;
    paintWait();
  };
  msg.onkeydown = e => { if (e.key === 'Enter') send(); };
  const sendButton = uiBtn(box, 'Gönder', send);
  sendButton.id = 'clan-send';
  const counter = uiEl(box, 'small', msg.value.length + '/150');
  msg.oninput = () => { clanDraft = msg.value; counter.textContent = msg.value.length + '/150'; };
  paintWait();
}
let clanWaitUntil = 0;
function paintWait() {
  const b = document.getElementById('clan-send');
  if (!b) return;
  const left = Math.ceil((clanWaitUntil - Date.now()) / 1000);
  b.disabled = left > 0;
  b.style.opacity = left > 0 ? '.5' : '1';
  b.textContent = left > 0 ? `Bekle (${left})` : 'Gönder';
  if (left > 0) setTimeout(paintWait, 300);
}

let tradeDraft = null;
function renderTrade(t) {
  const box = uiBox('trade', 'Ticaret: ' + t.other + ' ', () => socket.emit('tradeCancel'));
  if (!tradeDraft) tradeDraft = { gold: t.mine.gold, items: new Set(t.mine.items) };
  const show = (label, o) => uiEl(box, 'p', `${label}: ${o.gold} altın, ${o.items.join(', ') || 'eşya yok'} ${o.ready ? '✅' : ''}`);
  show('Senin teklifin', t.mine);
  show('Onun teklifi', t.theirs);
  const gold = uiInput(box, 'Altın', 'number');
  gold.value = tradeDraft.gold;
  gold.inputMode = 'numeric';
  gold.oninput = () => { tradeDraft.gold = gold.value; };
  const setGold = v => { gold.value = tradeDraft.gold = Math.max(0, Math.min(gold_(), v)); };
  const quick = uiEl(box, 'div');
  [10, 100, 1000].forEach(n => uiBtn(quick, '+' + n, () => setGold((Number(tradeDraft.gold) || 0) + n)));
  uiBtn(quick, 'Tümü', () => setGold(gold_()));
  uiBtn(quick, 'Sıfırla', () => setGold(0));
  t.items.forEach(item => {
    const row = uiEl(box, 'label');
    row.style.display = 'block';
    const check = uiEl(row, 'input');
    check.type = 'checkbox';
    check.checked = tradeDraft.items.has(item.id);
    check.onchange = () => tradeDraft.items[check.checked ? 'add' : 'delete'](item.id);
    row.append(` ${item.name} (${item.quantity})`);
  });
  uiEl(box, 'p', 'Sendeki altın: ' + gold_());
  const seen = t.theirs.gold + '|' + [...t.theirs.items].sort().join();
  const info = uiEl(box, 'div', t.mine.ready ? '⏳ Karşı tarafın onayı bekleniyor...' : '');
  info.id = 'trade-info';
  info.style.color = '#ffc857';
  uiBtn(box, 'Teklifimi gönder ve onayla', () => socket.emit('tradeOffer', { gold: tradeDraft.gold, items: [...tradeDraft.items], seen }));
}

function uiAsk(title, onYes) {
  const box = uiBox('ask', title + ' ');
  uiBtn(box, 'Kabul et', () => { uiClose('ask'); onYes(); });
}

const gold_ = () => gold;

let prefsData = null;
function renderPrefs() {
  if (!uiBoxes.prefs || !prefsData) return;
  const box = uiBox('prefs', 'Engelleme ayarları ');
  [['friend', 'Arkadaşlık istekleri'], ['trade', 'Ticaret istekleri'], ['clan', 'Klan davetleri'], ['pm', 'Özel mesajlar']].forEach(([key, label]) => {
    const row = uiEl(box, 'div', label + ': ');
    uiBtn(row, prefsData[key] ? '⛔ Engelli (aç)' : '✅ Açık (engelle)', () => socket.emit('prefsSet', { key, value: !prefsData[key] }));
  });
  uiEl(box, 'p', prefsData.blocked.length ? 'Engellediğin oyuncular:' : 'Engellediğin oyuncu yok.');
  prefsData.blocked.forEach(n => uiBtn(box, n + ' engelini kaldır', () => socket.emit('prefsSet', { key: 'block', value: n })));
}

let clanTags = {};
const tagTexts = new Map(); // isim yazısı -> klan etiketi
function drawClanTags(scene) {
  const labels = [playerNameText, ...Object.values(otherPlayersNames)].filter(l => l && l.active);
  tagTexts.forEach((tag, label) => {
    if (labels.includes(label) && clanTags[label.text]) return;
    tag.destroy();
    tagTexts.delete(label);
  });
  labels.forEach(label => {
    const clan = clanTags[label.text];
    if (!clan) return;
    let tag = tagTexts.get(label);
    if (!tag || !tag.active) {
      tag = scene.add.text(0, 0, '', { fontSize: '12px', color: '#7ff6ff', fontStyle: 'bold', stroke: '#4a0010', strokeThickness: 4 }).setOrigin(0.5).setDepth(3);
      tagTexts.set(label, tag);
    }
    tag.setText('⚔ ' + clan + ' ⚔').setPosition(label.x, label.y - 17).setVisible(label.visible);
  });
}

// Sohbet aç/kapat düğmesi
function updateExtraButtons() {
  const chat = document.getElementById('chat-container');
  const log = document.getElementById('chat-messages');
  if (!chat || !log || document.getElementById('chat-hide')) return;
  let hidden = false;
  try { hidden = localStorage.getItem('chatHidden') === '1'; } catch (e) {}
  const btn = uiBtn(chat, '', () => { hidden = !hidden; apply(); });
  btn.id = 'chat-hide';
  Object.assign(btn.style, { position: 'absolute', right: '0', bottom: '36px', margin: '0', padding: '0', width: '24px', height: '24px',
    lineHeight: '20px', fontSize: '12px', background: '#1a2030cc', border: '1px solid #9a7b3f', borderRadius: '50%', touchAction: 'manipulation' });
  function apply() {
    log.style.setProperty('visibility', hidden ? 'hidden' : 'visible', 'important');
    btn.textContent = hidden ? '💬' : '✕';
    btn.title = hidden ? 'Yazışmaları aç' : 'Yazışmaları gizle';
    try { localStorage.setItem('chatHidden', hidden ? '1' : '0'); } catch (e) {}
  }
  apply();
}

function setupClanTrade(scene) {
  socket.on('prefsState', data => { prefsData = data; renderPrefs(); });
  socket.on('clanTags', data => { clanTags = data; });
  scene.events.on('postupdate', () => { drawClanTags(scene); updateExtraButtons(); });
  socket.on('clanState', data => { clanData = data; renderClan(); });
  socket.on('clanInvite', d => uiAsk(`${d.from} seni "${d.clan}" klanına davet ediyor.`, () => socket.emit('clanAction', { action: 'accept' })));
  socket.on('clanChat', d => {
    clanLog.push(`${d.from}: ${d.text}`);
    if (clanLog.length > 30) clanLog.shift();
    const logBox = document.getElementById('clan-log');
    if (logBox) { uiEl(logBox, 'div', `${d.from}: ${d.text}`); logBox.scrollTop = logBox.scrollHeight; }
  });
  socket.on('tradeAsk', d => uiAsk(`${d.from} seninle ticaret yapmak istiyor.`, () => socket.emit('tradeAccept')));
  socket.on('tradeState', renderTrade);
  socket.on('tradeMsg', text => { const info = document.getElementById('trade-info'); if (info) info.textContent = text; });
  socket.on('tradeEnd', () => { tradeDraft = null; uiClose('trade'); });
}

// ================= LightCaos (ışık savaşçısı) =================
const LC_HEIGHT = 1.15; // karakter boyu: büyük/küçük gelirse değiştir
const LC_GOLD = 0xffd966, LC_CREAM = 0xfff3c4, LC_WHITE = 0xffffff;
const LIGHTCAOS_SKILLS = [
  [41, 'ONE', 'Işık Mızrağı', LC_CREAM, 600, 330, 1.7],
  [42, 'TWO', 'Kutsal Hilal', LC_GOLD, 2600, 330, 3.0],
  [43, 'THREE', 'Altın Rünler', 0xffc933, 4200, 380, 3.0],
  [44, 'FOUR', 'Işık Kalkanı', LC_WHITE, 8000, 0, 0],
  [45, 'FIVE', 'Göksel Kıyamet', 0xffe680, 12000, 380, 5.0],
  [46, 'SIX', 'Göksel Fırtına', 0xffe27a, 20000, 380, 8.0]
].map(([id, keyName, name, color, cooldown, range, dmgMult]) => ({
  id, keyName, digit: String(id - 40), name, color, cooldown, range, dmgMult,
  type: id === 44 ? 'heal' : 'attack', healAmount: id === 44 ? 55 : undefined
}));
Object.assign(SKILL_HELP, {
  41: 'Işıktan mızrak fırlatır. Temel saldırın.', 42: 'Üç kutsal hilalle keser.',
  43: 'Hedefin altında rün çemberi patlatır.', 44: 'Canını yeniler, 6 sn saldırını 28 artırır.',
  45: 'Mızrağı yere saplar, gökten ışık indirir.', 46: 'Gökte fırtına oluşturur, hedefe dev yıldırım indirir. En güçlü saldırın.'
});

let lcReady = false;
function isLightCaos(eq) { return !!(eq && eq.character === 'lightcaos' && lcReady); }

// Kareler farklı boyutta: gövde merkezini ve ayakları hizalayıp aynı tuvale çizer (zıplama olmaz).
function buildLightCaos(scene) {
  const anchors = { lcs1: 147, lcs2: 148, lcs3: 146, lcsa1: 170, lcsa2: 171, lcsa3: 147, lcsau: 182, lcsau1: 112 };
  const bottoms = { lcs1: 339, lcs2: 322, lcs3: 321, lcsa1: 298, lcsa2: 297, lcsa3: 290, lcsau: 278, lcsau1: 240 };
  const missing = Object.keys(anchors).filter(k => !scene.textures.exists(k));
  lcReady = !missing.length;
  if (!lcReady) { console.warn('LightCaos görselleri eksik: ' + missing.join(', ')); return; }
  const base = scene.textures.exists('rc1') ? scene.textures.get('rc1').getSourceImage().height : 150;
  const s = base * LC_HEIGHT / 345;
  Object.keys(anchors).forEach(k => {
    if (scene.textures.exists('lc_' + k)) return;
    const img = scene.textures.get(k).getSourceImage();
    const tex = scene.textures.createCanvas('lc_' + k, Math.round(450 * s), Math.round(345 * s));
    const c = tex.getContext();
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, (225 - anchors[k]) * s, (340 - bottoms[k]) * s, img.width * s, img.height * s);
    tex.refresh();
  });
  if (!scene.anims.exists('lc_walk')) {
    const f = (k, duration) => ({ key: 'lc_' + k, duration });
    const steps = [['lcs1', 0, 0], ['lcs2', 5, 0.025], ['lcs2', 9, 0.045], ['lcs3', 0, 0.02], ['lcs2', 5, 0.03], ['lcs2', 9, 0.045]];
    steps.forEach(([k, lift, lean], i) => {
      const src = scene.textures.get('lc_' + k).getSourceImage();
      const tex = scene.textures.createCanvas('lc_step' + i, src.width, src.height);
      const c = tex.getContext();
      c.translate(src.width / 2, 340 * s); c.rotate(lean); c.translate(-src.width / 2, -340 * s - lift * s);
      c.drawImage(src, 0, 0); tex.refresh();
    });
    scene.anims.create({ key: 'lc_walk', frames: steps.map((_, i) => ({ key: 'lc_step' + i })), frameRate: 11, repeat: -1 });
    scene.anims.create({ key: 'lc_attack', frames: [f('lcsa1', 30), f('lcsa2', 50), f('lcsa3', 140)], frameRate: 20 });
    scene.anims.create({ key: 'lc_ulti', frames: [f('lcsau', 320), f('lcsau1', 420)], frameRate: 20 });
  }
}

const lcPets = new Map(); // oyuncu -> aura
function lcDestroyPet(p) { [p.back, p.front].forEach(o => o.destroy()); }

// LightCaos'a özel aura: dönen güneş mührü, yörüngede ışık kılıçları, zırhta şimşek
function lcDrawAura(p, o, now, face) {
  const h = o.displayHeight, x = o.x, feet = o.y + h * 0.47, t = now / 1000, b = p.back, f = p.front;
  b.clear().setDepth(o.depth - 0.1); f.clear().setDepth(o.depth + 0.1);
  const pulse = 0.5 + Math.sin(t * 4) * 0.5;
  // yerde çift yönlü dönen mühür
  [[0.46, LC_GOLD, 1], [0.34, LC_CREAM, -1.6], [0.56, 0xffb300, 0.5]].forEach(([r, c, sp], k) => {
    b.lineStyle(k === 2 ? 1 : 2.5, c, 0.85); b.strokeEllipse(x, feet, h * r * 2, h * r * 0.55);
    for (let i = 0; i < 8; i++) {
      const a = t * sp + i * Math.PI / 4;
      b.fillStyle(c, 0.95); b.fillCircle(x + Math.cos(a) * h * r, feet + Math.sin(a) * h * r * 0.275, 3);
    }
  });
  // yükselen ışık sütunları
  for (let i = 0; i < 7; i++) {
    const u = (t * 0.7 + i / 7) % 1, a = i * 2.4, px = x + Math.cos(a) * h * 0.4;
    b.fillStyle(i % 2 ? LC_GOLD : LC_WHITE, (1 - u) * 0.55);
    b.fillRect(px, feet + Math.sin(a) * h * 0.1 - u * h * 0.9, 3, h * 0.22 * (1 - u));
  }
  // sırtta güneş ışınları
  const cy = o.y - h * 0.18;
  for (let i = 0; i < 16; i++) {
    const a = t * 0.35 + i * Math.PI / 8, len = h * (i % 2 ? 0.5 : 0.66 + pulse * 0.08);
    b.fillStyle(i % 2 ? LC_CREAM : LC_GOLD, 0.2);
    b.fillTriangle(x + Math.cos(a - 0.05) * h * 0.2, cy + Math.sin(a - 0.05) * h * 0.2,
      x + Math.cos(a + 0.05) * h * 0.2, cy + Math.sin(a + 0.05) * h * 0.2, x + Math.cos(a) * len, cy + Math.sin(a) * len);
  }
  // yörüngede 6 ışık kılıcı (arkadan öne döner)
  for (let i = 0; i < 6; i++) {
    const a = t * 1.7 + i * Math.PI / 3, g = Math.sin(a) > 0 ? f : b;
    const sx = x + Math.cos(a) * h * 0.56, sy = o.y + Math.sin(a) * h * 0.14 + Math.sin(t * 3 + i) * 5, L = h * 0.17;
    g.fillStyle(LC_GOLD, 0.35); g.fillEllipse(sx, sy, 14, L * 2.3);
    g.fillStyle(LC_CREAM, 0.95); g.fillTriangle(sx - 5, sy, sx + 5, sy, sx, sy + L); g.fillTriangle(sx - 3, sy, sx + 3, sy, sx, sy - L * 0.45);
    g.fillStyle(LC_GOLD, 1); g.fillRect(sx - 10, sy - 3, 20, 4);
  }
  // mızrak ucunda parlayan yıldız
  const tx = x + face * h * 0.22, ty = o.y + h * 0.21, r = 10 + pulse * 10;
  f.fillStyle(0x9ff4ff, 0.35); f.fillCircle(tx, ty, r * 0.8);
  f.lineStyle(2, LC_WHITE, 0.95); f.lineBetween(tx - r, ty, tx + r, ty); f.lineBetween(tx, ty - r, tx, ty + r);
  // zırhta kısa şimşekler
  if (Math.floor(now / 90) % 4 === 0) {
    let lx = x + (Math.random() - 0.5) * h * 0.3, ly = o.y - h * 0.1 + Math.random() * h * 0.25;
    f.lineStyle(2, LC_CREAM, 1);
    for (let i = 0; i < 4; i++) {
      const nx = lx + (Math.random() - 0.5) * 26, ny = ly + Math.random() * 16 - 4;
      f.lineBetween(lx, ly, nx, ny); lx = nx; ly = ny;
    }
  }
}

// Yürürken: altın ayak mührü, ışık hayaletleri, rüzgar çizgileri
function lcWalkFx(scene, p, o, now, face) {
  const h = o.displayHeight, feet = o.y + h * 0.47;
  if (now - p.step > 190) {
    p.step = now;
    const ring = scene.add.ellipse(o.x - face * 12, feet, 34, 12).setStrokeStyle(3, LC_GOLD, 1).setDepth(o.depth - 0.2);
    fxFade(scene, ring, { scaleX: 2.6, scaleY: 2.6 }, 550);
    for (let i = 0; i < 6; i++) {
      const d = fxDot(scene, o.x + Phaser.Math.Between(-20, 20), feet, i % 2 ? LC_GOLD : LC_WHITE, 9);
      fxFade(scene, d, { x: d.x - face * Phaser.Math.Between(20, 60), y: d.y - Phaser.Math.Between(10, 45) }, 500);
    }
  }
  if (now - p.ghost > 85) {
    p.ghost = now;
    const g = scene.add.image(o.x, o.y, o.texture.key).setScale(o.scaleX, o.scaleY).setTint(LC_GOLD).setAlpha(0.35).setDepth(o.depth - 0.15).setBlendMode('ADD');
    fxFade(scene, g, { x: o.x - face * 24 }, 330);
    const line = scene.add.rectangle(o.x - face * 40, o.y + Phaser.Math.Between(-h * 0.25, h * 0.35), 46, 2, LC_CREAM, 0.9).setDepth(o.depth - 0.1);
    fxFade(scene, line, { x: line.x - face * 50, scaleX: 0.2 }, 300);
  }
}

function updateLightCaos(scene) {
  const wanted = new Map();
  if (player && player.active && !isDead && isLightCaos(equippedItems)) wanted.set('me', player);
  for (const id in otherPlayers) {
    const o = otherPlayers[id];
    if (o.active && isLightCaos(o.equipped)) wanted.set(id, o);
  }
  lcPets.forEach((p, k) => { if (wanted.get(k) !== p.owner) { lcDestroyPet(p); lcPets.delete(k); } });
  const now = scene.time.now;
  wanted.forEach((owner, k) => {
    const face = owner.scaleX < 0 ? -1 : 1, h = owner.displayHeight;
    let p = lcPets.get(k);
    if (!p) {
      p = { owner, step: 0, ghost: 0, last: 0, moveUntil: 0, x: owner.x, y: owner.y,
        back: scene.add.graphics().setBlendMode('ADD'), front: scene.add.graphics().setBlendMode('ADD') };
      lcPets.set(k, p);
    }
    if (Math.hypot(owner.x - p.x, owner.y - p.y) > 0.4) p.moveUntil = now + 140;
    p.x = owner.x; p.y = owner.y;
    lcDrawAura(p, owner, now, face);
    if (now < p.moveUntil) lcWalkFx(scene, p, owner, now, face);
    if (now - p.last > 200) { // karakterden süzülen ışık tüyü
      p.last = now;
      const fe = scene.add.ellipse(owner.x + Phaser.Math.Between(-60, 60), owner.y - h * 0.4, 4, 13, LC_CREAM, 0.95).setRotation(0.6).setDepth(owner.depth + 0.1);
      fxFade(scene, fe, { x: fe.x + Phaser.Math.Between(-30, 30), y: fe.y + h * 0.7, angle: 200 }, 1300);
    }
  });
}

// Gökten inen ışık sütunu
function lcPillar(scene, x, y, width) {
  [[width, LC_GOLD, 0.45], [width * 0.45, LC_WHITE, 0.9]].forEach(([w, color, alpha]) => {
    const r = scene.add.rectangle(x, y + 30, w, 420, color, alpha).setOrigin(0.5, 1).setDepth(6).setBlendMode('ADD');
    fxFade(scene, r, { scaleX: 0.05 }, 550);
  });
}

function lcRunes(scene, x, y, radius, duration) {
  const g = scene.add.graphics().setPosition(x, y).setDepth(6).setScale(0.3);
  g.lineStyle(3, LC_GOLD, 1); g.strokeCircle(0, 0, radius); g.lineStyle(1.5, LC_CREAM, 1); g.strokeCircle(0, 0, radius * 0.72);
  for (let k = 0; k < 2; k++) {
    const pts = [0, 1, 2].map(i => { const a = i * 2.094 + k * Math.PI; return new Phaser.Math.Vector2(Math.cos(a) * radius * 0.72, Math.sin(a) * radius * 0.72); });
    g.strokePoints(pts, true);
  }
  for (let i = 0; i < 8; i++) g.strokeCircle(Math.cos(i * 0.785) * radius * 0.86, Math.sin(i * 0.785) * radius * 0.86, radius * 0.09);
  scene.tweens.add({ targets: g, scale: 1, angle: 160, duration: duration * 0.6, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: g, alpha: 0, delay: duration * 0.6, duration: duration * 0.4, onComplete: () => g.destroy() });
}

function lcImpact(scene, x, y, s) {
  fxRing(scene, x, y, LC_GOLD, 45 * s, 400);
  fxRing(scene, x, y, LC_WHITE, 28 * s, 300);
  fxBurst(scene, x, y, LC_CREAM, Math.round(12 * s), 55 * s, 9);
}

// Kırık çizgili, dallanan kalın yıldırım
function lcThunder(scene, x1, y1, x2, y2, width) {
  const g = scene.add.graphics().setDepth(8).setBlendMode('ADD');
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10, j = i === 0 || i === 10 ? 0 : Phaser.Math.Between(-22, 22);
    pts.push(new Phaser.Math.Vector2(x1 + (x2 - x1) * u + j, y1 + (y2 - y1) * u));
  }
  [[width * 3.5, LC_GOLD, 0.25], [width * 1.6, 0xffe27a, 0.8], [width * 0.6, LC_WHITE, 1]].forEach(([w, c, a]) => {
    g.lineStyle(w, c, a); g.strokePoints(pts, false);
  });
  [3, 5, 7].forEach(i => { // yan dallar
    let x = pts[i].x, y = pts[i].y;
    const side = Math.random() < 0.5 ? -1 : 1;
    g.lineStyle(Math.max(1.5, width * 0.35), LC_CREAM, 0.9);
    for (let k = 0; k < 3; k++) {
      const nx = x + side * Phaser.Math.Between(12, 32), ny = y + Phaser.Math.Between(8, 30);
      g.lineBetween(x, y, nx, ny); x = nx; y = ny;
    }
  });
  scene.tweens.add({ targets: g, alpha: 0, duration: 260, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
}

// 6. skill: Göksel Fırtına. Bulut oluşur -> enerji toplanır -> yıldırımlar -> dev son vuruş
function lcStorm(scene, tx, ty, mine) {
  const later = (ms, fn) => scene.time.delayedCall(ms, fn);
  const cy = Math.max(60, ty - 250);
  const cloud = scene.add.container(tx, cy).setDepth(7).setScale(0.2).setAlpha(0);
  for (let i = 0; i < 34; i++) {
    const x = Phaser.Math.Between(-120, 120), y = Phaser.Math.Between(-22, 22) * (1 - Math.abs(x) / 200);
    const r = Phaser.Math.Between(22, 46);
    cloud.add(scene.add.ellipse(x, y, r * 2, r * 1.3, i % 3 ? 0x2b2a3d : 0x4a4560, 0.75));
  }
  for (let i = 0; i < 12; i++) cloud.add(fxDot(scene, Phaser.Math.Between(-100, 100), Phaser.Math.Between(0, 25), LC_GOLD, 40).setAlpha(0.4));
  scene.tweens.add({ targets: cloud, scale: 1, alpha: 1, duration: 600, ease: 'Back.easeOut' });
  lcRunes(scene, tx, cy, 135, 2100); // gökte dev mühür
  lcRunes(scene, tx, ty, 110, 2100); // yerde hedef mührü
  for (let i = 0; i < 28; i++) later(i * 20, () => { // havadan buluta enerji akışı
    const a = Math.random() * 6.283;
    const d = fxDot(scene, tx + Math.cos(a) * 220, cy + Math.sin(a) * 140, i % 2 ? LC_GOLD : LC_WHITE, 12);
    fxFade(scene, d, { x: tx, y: cy, alpha: 0.3 }, 420);
  });
  [-95, 80, -45, 110, -120, 40].forEach((off, i) => later(700 + i * 110, () => {
    const x = tx + off, y = ty + Phaser.Math.Between(-15, 30);
    lcThunder(scene, x * 0.4 + tx * 0.6, cy + 20, x, y, 4);
    lcImpact(scene, x, y, 1.1);
  }));
  later(1450, () => { // ışık küresi şişer
    const orb = fxDot(scene, tx, cy + 20, LC_WHITE, 30).setDepth(8);
    scene.tweens.add({ targets: orb, scaleX: orb.scaleX * 6, scaleY: orb.scaleY * 6, duration: 300, onComplete: () => orb.destroy() });
  });
  later(1750, () => { // DEV YILDIRIM
    [-28, 0, 28].forEach(off => lcThunder(scene, tx + off, cy, tx, ty, off ? 7 : 16));
    lcPillar(scene, tx, ty, 150);
    lcImpact(scene, tx, ty, 4);
    [90, 150, 220].forEach((r, i) => later(i * 90, () => fxRing(scene, tx, ty, i % 2 ? LC_WHITE : LC_GOLD, r, 550)));
    const crack = scene.add.graphics().setPosition(tx, ty + 15).setDepth(1).setScale(1, 0.45);
    crack.lineStyle(4, 0xffc933, 1);
    for (let i = 0; i < 9; i++) {
      let x = 0, y = 0;
      for (let k = 1; k <= 4; k++) {
        const a = i * 0.7 + (Math.random() - 0.5) * 0.7, nx = Math.cos(a) * k * 36, ny = Math.sin(a) * k * 36;
        crack.lineBetween(x, y, nx, ny); x = nx; y = ny;
      }
    }
    fxFade(scene, crack, { delay: 500 }, 900);
    if (mine) { scene.cameras.main.shake(450, 0.018); scene.cameras.main.flash(180, 255, 240, 180); }
  });
  later(1950, () => { lcThunder(scene, tx - 40, cy, tx + 30, ty, 8); lcImpact(scene, tx, ty, 2); });
  scene.tweens.add({ targets: cloud, alpha: 0, scale: 1.3, delay: 2100, duration: 500, onComplete: () => cloud.destroy() });
}

function castLightCaosFx(scene, skillId, fromX, fromY, tx, ty, key) {
  const dir = tx >= fromX ? 1 : -1, sx = fromX + dir * 55;
  if (skillId === 41) {
    fxBolt(scene, sx, fromY, tx, ty, LC_CREAM, 16, 200, () => lcImpact(scene, tx, ty, 1));
  } else if (skillId === 42) {
    [-45, 0, 45].forEach((off, i) => scene.time.delayedCall(i * 80, () =>
      fxBolt(scene, sx, fromY + off, tx, ty, LC_GOLD, 13, 220, () => {
        fxSlash(scene, tx, ty, off / 60, LC_CREAM, 100); lcImpact(scene, tx, ty, 1);
      })));
  } else if (skillId === 43) {
    lcRunes(scene, tx, ty, 85, 900);
    scene.time.delayedCall(420, () => { lcPillar(scene, tx, ty, 50); lcImpact(scene, tx, ty, 2); });
  } else if (skillId === 45) {
    lcRunes(scene, fromX, fromY - 20, 90, 800);
    scene.time.delayedCall(320, () => {
      fxRing(scene, sx, fromY + 40, LC_GOLD, 90, 500);
      lcRunes(scene, tx, ty, 120, 1000);
      [0, -75, 75, -35, 35].forEach((off, i) => scene.time.delayedCall(i * 90, () => {
        lcPillar(scene, tx + off, ty, i ? 40 : 100); lcImpact(scene, tx + off, ty, i ? 1.2 : 2.5);
      }));
      scene.cameras.main.shake(300, 0.008);
    });
  } else if (skillId === 46) {
    lcStorm(scene, tx, ty, key === 'me');
  }
}

function fxLightShield(scene, who) {
  lcRunes(scene, who.x, who.y, 75, 1200);
  lcPillar(scene, who.x, who.y, 60);
  fxBurst(scene, who.x, who.y, LC_CREAM, 20, 80, 10);
}

function castLightCaosRemote(scene, other, data) {
  const facing = other.scaleX < 0 ? -1 : 1;
  const tx = data.tx !== undefined ? data.tx : other.x + facing * 250;
  const ty = data.ty !== undefined ? data.ty : other.y;
  castLightCaosFx(scene, data.skillId, other.x, other.y, tx, ty, data.id);
}


// ---- Alttaki ganimet çantası + "Eşyayı al?" penceresi ----
let dropQueue = [];
let dropOpen = false;
let dropEls = null;
let dropReady = false;

function initDropAndSound(scene) {
  if (dropReady) return;
  dropReady = true;

  const make = (tag, css, text, parent) => {
    const el = document.createElement(tag);
    el.style.cssText = css;
    if (text) el.textContent = text;
    (parent || document.body).appendChild(el);
    return el;
  };
  const wrap = make('div', 'position:fixed;z-index:8;display:none;flex-direction:column;align-items:center;gap:6px;transform-origin:center bottom;font-family:sans-serif;color:#fff');
  const box = make('div', 'width:250px;background:#111c;border:2px solid #777;border-radius:12px;overflow:hidden;text-align:center', '', wrap);
  make('div', 'font-size:12px;padding:4px;background:#000a', 'Eşyayı almak ister misin?', box);
  const row = make('div', 'display:flex;align-items:center;gap:10px;padding:8px 12px;text-align:left', '', box);
  make('div', 'font-size:28px', '💰', row);
  const info = make('div', '', '', row);
  const name = make('div', 'font-size:17px;font-weight:bold', '', info);
  make('div', 'font-size:11px;color:#bbb', 'Eşya', info);
  const btns = make('div', 'display:flex;border-top:1px solid #555', '', box);
  const btnCss = 'flex:1;background:#000b;color:#fff;border:0;padding:8px;font-size:15px;cursor:pointer';
  const yes = make('button', btnCss, 'Evet', btns);
  const no = make('button', btnCss + ';border-left:1px solid #555', 'Hayır', btns);
  const bag = make('button', 'width:36px;height:36px;border-radius:50%;background:#2b3345;border:2px solid #9a7b3f;color:#fff;font-size:17px;padding:0;cursor:pointer', '', wrap);

  const render = () => {
    wrap.style.display = dropQueue.length ? 'flex' : 'none';
    if (!dropQueue.length) return;
    box.style.display = dropOpen ? 'block' : 'none';
    name.textContent = dropQueue[0].name + ' x1';
    bag.textContent = '👜' + (dropQueue.length > 1 ? dropQueue.length : '');
    const r = scene.game.canvas.getBoundingClientRect();
    const k = r.width / GAME_WIDTH;
    wrap.style.left = (r.left + r.width / 2) + 'px';
    wrap.style.bottom = (window.innerHeight - r.bottom + 70 * k) + 'px';
    wrap.style.transform = 'translateX(-50%) scale(' + Math.max(0.8, Math.min(k, 1.2)) + ')';
  };
  const decide = (keep) => {
    const item = dropQueue.shift();
    if (!item) return;
    socket.emit('dropDecision', { id: item.id, keep });
    render();
  };
  yes.onclick = () => decide(true);
  no.onclick = () => decide(false);
  bag.onclick = () => { dropOpen = !dropOpen; render(); };
  window.addEventListener('resize', () => setTimeout(render, 120));
  dropEls = { wrap };

  socket.on('itemDrop', (item) => {
    if (dropQueue.some(d => d.id === item.id)) return;
    dropQueue.push(item);
    dropOpen = true;
    render();
  });
  setTimeout(() => socket.emit('dropSync'), 1500);

}
