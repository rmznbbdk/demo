const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIO(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.json());
// Gizli dosyalar tarayıcıdan indirilemesin (şifreler data.json içinde)
app.use((req, res, next) => {
  let p;
  try { p = decodeURIComponent(req.path).toLowerCase(); } catch (e) { return res.status(400).end(); }
  if (/data\.json|server\.js|admin\.js|klan\.js|package(-lock)?\.json|node_modules|\.env|~/.test(p)) return res.status(404).end();
  next();
});
// Tarayıcıya içerik (CONTENT) + game.js birlikte gider (game.html'e dokunmaya gerek yok)
app.get('/game.js', (req, res) => {
  const fsx = require('fs');
  const read = f => fsx.readFileSync(__dirname + '/' + f, 'utf8');
  res.set('Cache-Control', 'no-store').type('application/javascript').send('var CONTENT = ' + JSON.stringify(CONTENT) + ';\n' + read('game.js'));
});
app.use(express.static(__dirname));

// RedCaos görselleri: server.js ile aynı klasörde değilse (alt klasörde duruyorsa) bile bulup gönderir.
const REDCAOS_FILES = ['rc1.png', 'rc2.png', 'rc3.png', 'rc4.png', 'rcw1.png', 'rcw2.png'];
function findFileDeep(name, dir, depth) {
  const fsx = require('fs');
  let entries = [];
  try { entries = fsx.readdirSync(dir, { withFileTypes: true }); } catch (e) { return null; }
  for (const en of entries) {
    if (en.isFile() && en.name.toLowerCase() === name) return path.join(dir, en.name);
  }
  if (depth <= 0) return null;
  for (const en of entries) {
    if (en.isDirectory() && en.name !== 'node_modules' && !en.name.startsWith('.')) {
      const hit = findFileDeep(name, path.join(dir, en.name), depth - 1);
      if (hit) return hit;
    }
  }
  return null;
}
app.get(/^\/(rc[1-4]|rcw[12])\.png$/i, (req, res) => {
  const hit = findFileDeep(req.path.slice(1).toLowerCase(), __dirname, 3);
  if (hit) return res.sendFile(hit);
  res.status(404).end();
});
REDCAOS_FILES.forEach(f => {
  if (!findFileDeep(f, __dirname, 3)) {
    console.log(`[UYARI] ${f} bulunamadı! RedCaos görsellerini şu klasöre koy: ${__dirname}`);
  }
});

const players = {};
const JWT_SECRET = process.env.JWT_SECRET || 'gizli-anahtar';
const DATA_FILE = path.join(__dirname, 'data.json');

function loadUsersFromDisk() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('data.json okunamadı, boş listeyle başlanıyor:', err.message);
  }
  return [];
}

let users = loadUsersFromDisk();
// =====================================================================
//  OYUN İÇERİĞİ: yeni harita, boss, silah, zırh, görev buradan eklenir.
//  Bu bölümü düzenle, kaydet -> sunucuyu yeniden başlat -> Ctrl+F5.  PNG'ler server.js'in yanına.
// =====================================================================
const CONTENT = {

  // HARİTALAR + BOSSLAR
  // id benzersiz olsun (boss6, boss7...). open: false olan haritada görünmez.
  // attackFrames: boss saldırı animasyonu kareleri (sırayla oynar, son iki kare = savurma + vuruş sonrası)
  // fx: saldırı efekt teması ('fire' | 'ice')
  // drops: boss'u son vuran oyuncuya şansla düşer. chance 0.05 = %5
  //        örnek -> drops: [{ item: 'alev_zirhi', chance: 0.05 }]
  bosses: [
    { id: 'boss1', name: 'Red Moglin',  mapImage: 'boss_map.png',  bossImage: 'boss.png',  attackFrames: ['rm1.png','rm2.png','rm3.png'], fx: 'fire', color: 0xff4444, health: 250, attack: 5,  gold: 5,  xp: 25, open: true,  drops: [] },
    { id: 'boss2', name: 'Christmas',    mapImage: 'boss_map2.png', bossImage: 'boss2.png', attackFrames: ['sm1.png','sm2.png','sm3.png','sm4.png'], fx: 'ice', color: 0x44c8ff, health: 350, attack: 7,  gold: 8,  xp: 40, open: true,  drops: [] },
    { id: 'boss3', name: 'Kayıp Tapınak',   mapImage: 'boss_map3.png', bossImage: 'boss3.png', color: 0xddbb55, health: 450, attack: 9,  gold: 12, xp: 60, open: false, drops: [] },
    { id: 'boss4', name: 'Karanlık Orman',  mapImage: 'boss_map4.png', bossImage: 'boss4.png', color: 0x44aa55, health: 550, attack: 11, gold: 16, xp: 85, open: false, drops: [] },
    { id: 'boss5', name: 'Gölgeler Kalesi', mapImage: 'boss_map5.png', bossImage: 'boss5.png', color: 0xaa55ff, health: 700, attack: 14, gold: 22, xp: 120, open: false, drops: [] },
    // MoonGhost: en zor boss. chance 0.2 = ortalama 5 kesimde 1 karakter düşer.
    // scale = boyut, x/y = boss yeri, spawnX/spawnY = oyuncunun haritaya geliş yeri
    // hitRange = karşılık verme mesafesi (okçu uzaktan bedava vuramasın)
    { id: 'boss6', name: 'MoonGhost', mapImage: 'gmp.png', bossImage: 'gbs1.png', attackFrames: ['gbs2.png','gbs3.png','gbs4.png'], fx: 'soul', color: 0x9d6bff,
      health: 5000, attack: 14, gold: 150, xp: 600, open: true,
      scale: 0.5, x: 930, y: 450, spawnX: 300, spawnY: 560, hitRange: 420, aoeDamage: 28, aoeRadius: 95,
      drops: [{ item: 'moonghostcaos', chance: 0.2 }] }
  ],

  // EŞYALAR.  type: 'weapon' | 'armor' | 'accessory'
  // shop: true ise mağazada satılır (price 0'dan büyük olmalı).
  // örnek:
  //  alev_zirhi: { name: 'Alev Zırhı', type: 'armor', rarity: 'common', attack: 0, defense: 3, price: 100, shop: true, image: 'alev_zirhi.png', desc: 'Sıcak tutar' },
  items: {
    redcaos: { name: 'RedCaos', type: 'character', rarity: 'legendary', attack: 0, defense: 0, price: 0, shop: true, image: 'rc1.png', desc: 'Neon okçu - uzun menzilli oklar ve özel skiller' },
    lightcaos: { name: 'LightCaos', type: 'character', rarity: 'legendary', attack: 0, defense: 0, price: 0, shop: true, image: 'lcs1.png', desc: 'Işık savaşçısı - kutsal büyüler ve göksel fırtına' },
    moonghostcaos: { name: 'MoonGhostCaos', type: 'character', rarity: 'legendary', attack: 0, defense: 0, price: 0, shop: false, image: 'gbc.png', desc: 'Ruh avcısı - sadece MoonGhost bossundan düşer' }
  },

  // GÖREVLER: target = kesilecek boss sayısı, reward = altın
  quests: [
    { id: 'q1', name: 'Çırak Avcı',     target: 3,  reward: 15 },
    { id: 'q2', name: 'Canavar Avcısı', target: 10, reward: 40 },
    { id: 'q3', name: 'Şampiyon',       target: 25, reward: 100 },
    { id: 'q4', name: 'Efsane Savaşçı', target: 50, reward: 250 }
  ]
};

const BOSS_RESPAWN_TIME = 10000;

// ---- Seviye / XP Sistemi ----
const MAX_LEVEL = 100;
const PVP_KILL_XP = 40;                  // PvP'de oyuncu kesince gelen XP
const PVP_XP_REPEAT_MS = 5 * 60 * 1000;  // aynı kişiden tekrar XP alma süresi (XP kasmayı engeller)
const pvpXpHistory = {};
// Sonraki seviye için gereken XP: Lv1=100, Lv2=150, Lv3=200 ...
const xpNeeded = level => 100 + (level - 1) * 50;
const BOSS_ATTACK_INTERVAL = 1500;
// Boss bu mesafeden karşılık verir (okçu uzaktan vursa da)
const BOSS_HIT_RANGE = 300;
// Boss, kendisine en son vurulduktan sonra bu süre boyunca saldırır; kimse vurmazsa saldırmaz
const BOSS_AGGRO_MS = 8000;

// ---- 5 Boss Haritası ----
const BOSS_MAPS = CONTENT.bosses.map(b => ({
  id: b.id, name: b.name, x: b.x || 1000, y: b.y || 500,
  hitRange: b.hitRange, aoeDamage: b.aoeDamage, aoeRadius: b.aoeRadius,
  maxHealth: b.health, attackPower: b.attack, goldReward: b.gold, xpReward: b.xp || 20, drops: b.drops || []
}));
const BOSS_MAP_IDS = BOSS_MAPS.map(m => m.id);

// Artık her oda kendi boss'larına sahip: bosses[roomId][mapId]
const bosses = {};

// ---- Skill Sistemi ----
const SKILLS = {
  // LightCaos (41-46) - game.js LIGHTCAOS_SKILLS ile aynı değerler
  41: { dmgMult: 1.7, cooldown: 600, type: 'attack', char: 'lightcaos', range: 330 },
  42: { dmgMult: 3.0, cooldown: 2600, type: 'attack', char: 'lightcaos', range: 330 },
  43: { dmgMult: 3.0, cooldown: 4200, type: 'attack', char: 'lightcaos', range: 380 },
  45: { dmgMult: 5.0, cooldown: 12000, type: 'attack', char: 'lightcaos', range: 380 },
  46: { dmgMult: 8.0, cooldown: 20000, type: 'attack', char: 'lightcaos', range: 380 },
  44: { cooldown: 8000, type: 'heal', healAmount: 55, buffPower: 28, buffMs: 6000, char: 'lightcaos' },
  1: { dmgMult: 1,   cooldown: 800,   type: 'attack' },
  2: { dmgMult: 1.8, cooldown: 3000,  type: 'attack' },
  3: { dmgMult: 1.4, cooldown: 5000,  type: 'attack' },
  4: { cooldown: 8000, type: 'heal', healAmount: 30 },
  5: { dmgMult: 3,   cooldown: 12000, type: 'attack' },
  // Kaelen'e özel skiller (11-15)
  11: { dmgMult: 1.3, cooldown: 700,   type: 'attack', char: 'kaelen' },
  12: { dmgMult: 2.4, cooldown: 2800,  type: 'attack', char: 'kaelen' },
  13: { dmgMult: 2.0, cooldown: 4500,  type: 'attack', char: 'kaelen' },
  14: { cooldown: 8000, type: 'heal', healAmount: 45, buffPower: 30, buffMs: 5000, char: 'kaelen' },
  15: { dmgMult: 3.8, cooldown: 12000, type: 'attack', char: 'kaelen' },
  // RedCaos'a özel skiller (21-25) - neon okçu, uzun menzil (game.js REDCAOS_SKILLS ile aynı değerler)
  21: { dmgMult: 1.5, cooldown: 600,   type: 'attack', char: 'redcaos', range: 330 },
  22: { dmgMult: 2.6, cooldown: 2600,  type: 'attack', char: 'redcaos', range: 330 },
  23: { dmgMult: 2.4, cooldown: 4200,  type: 'attack', char: 'redcaos', range: 380 },
  24: { cooldown: 8000, type: 'heal', healAmount: 40, buffPower: 22, buffMs: 6000, char: 'redcaos' },
  25: { dmgMult: 4.2, cooldown: 12000, type: 'attack', char: 'redcaos', range: 380 },
  // MoonGhostCaos skilleri (31-35) - game.js MOONGHOST_SKILLS ile aynı değerler
  31: { dmgMult: 1.6, cooldown: 600,   type: 'attack', char: 'moonghostcaos', range: 330 },
  32: { dmgMult: 2.8, cooldown: 2600,  type: 'attack', char: 'moonghostcaos', range: 330 },
  33: { dmgMult: 2.8, cooldown: 4200,  type: 'attack', char: 'moonghostcaos', range: 380 },
  34: { cooldown: 8000, type: 'heal', healAmount: 50, buffPower: 25, buffMs: 6000, char: 'moonghostcaos' },
  35: { dmgMult: 4.8, cooldown: 12000, type: 'attack', char: 'moonghostcaos', range: 380 }
};
const REDCAOS_BASE_ATTACK = 14; // yayı görselin içinde: ayrıca silah gerekmez
const MOONGHOST_BASE_ATTACK = 20;
const LIGHTCAOS_BASE_ATTACK = 22;
const skillLastUsed = {};

// ---- Eşya Kataloğu ----
// Oyun artık tek eşyalı: sadece kılıç var (mağazada bedava, envanterde
// başlangıçtan itibaren hazır). Diğer tüm eşyalar (zırh, iksir, yüzük,
// tılsım, ekstra kılıçlar) kaldırıldı.
const ITEM_CATALOG = {};
for (const [id, it] of Object.entries(CONTENT.items)) {
  ITEM_CATALOG[id] = { ...it, attackPower: it.attack || 0 };
}
const SHOP_ITEM_IDS = Object.keys(CONTENT.items).filter(id => CONTENT.items[id].shop);

// Karar bekleyen ganimetler: kullanıcı adı -> Set(itemId)
const pendingDrops = new Map();

const DEFAULT_INVENTORY = () => ([
  { id: 'redcaos', name: 'redcaos', type: 'character', rarity: 'legendary', quantity: 1, attackPower: 0, defense: 0 }
]);
// Şimdilik tek karakter var: herkes RedCaos ile başlar.
const DEFAULT_EQUIPPED = () => ({ weapon: null, armor: null, accessory: null, character: 'redcaos' });

// Eski hesapları yeni düzene getirir: kaldırılan eşyalar (Kaelen vb.) silinir,
// RedCaos envantere eklenir; sahip olunan başka karakter kuşanıksa korunur.
function migrateUser(u) {
  if (!u) return u;
  let inv = Array.isArray(u.inventory) ? u.inventory.filter(i => i && ITEM_CATALOG[i.id]) : DEFAULT_INVENTORY();
  if (!inv.some(i => i.id === 'redcaos')) {
    inv.push({ id: 'redcaos', name: 'redcaos', type: 'character', rarity: 'legendary', quantity: 1, attackPower: 0, defense: 0 });
  }
  const eq = u.equipped || {};
  u.inventory = inv;
  u.equipped = {
    weapon: (eq.weapon && ITEM_CATALOG[eq.weapon]) ? eq.weapon : null,
    armor: (eq.armor && ITEM_CATALOG[eq.armor]) ? eq.armor : null,
    accessory: (eq.accessory && ITEM_CATALOG[eq.accessory]) ? eq.accessory : null,
    character: (eq.character && inv.some(i => i.id === eq.character)) ? eq.character : 'redcaos'
  };
  return u;
}
users.forEach(migrateUser);

const QUESTS = CONTENT.quests;

// Anka Nefesi güç bonusu: süre dolmadıysa ve hâlâ Kaelen ise geçerli
function buffBonus(p) {
  return (['kaelen', 'redcaos', 'moonghostcaos', 'lightcaos'].includes(p.equipped.character) && Date.now() < (p.buffUntil || 0)) ? p.buffPower : 0;
}

function computeStats(player) {
  let attackPower = 5;
  let defense = 0;
  const weapon = player.equipped.weapon ? ITEM_CATALOG[player.equipped.weapon] : null;
  if (weapon) attackPower = weapon.attackPower;
  if (player.equipped.character === 'redcaos') attackPower = Math.max(attackPower, REDCAOS_BASE_ATTACK);
  if (player.equipped.character === 'moonghostcaos') attackPower = Math.max(attackPower, MOONGHOST_BASE_ATTACK);
  if (player.equipped.character === 'lightcaos') attackPower = Math.max(attackPower, LIGHTCAOS_BASE_ATTACK);
  return { attackPower, defense };
}

async function persistPlayer(socketId) {
  const p = players[socketId];
  if (!p) return;
  const existingUsers = await readUsers();
  const idx = existingUsers.findIndex(u => u.username === p.username);
  if (idx === -1) return;
  existingUsers[idx].x = p.x;
  existingUsers[idx].y = p.y;
  existingUsers[idx].gold = p.gold;
  existingUsers[idx].level = p.level;
  existingUsers[idx].xp = p.xp;
  existingUsers[idx].bossKills = p.bossKills;
  existingUsers[idx].totalBossKills = p.totalBossKills;
  existingUsers[idx].inventory = p.inventory;
  existingUsers[idx].equipped = p.equipped;
  existingUsers[idx].pvpEnabled = p.pvpEnabled;
  existingUsers[idx].claimedQuests = p.claimedQuests;
  await writeUsers(existingUsers);
}

// XP ekler, gerekiyorsa seviye atlatır ve oyuncuya bildirir
function addXp(socketId, amount) {
  const p = players[socketId];
  if (!p) return;
  let leveled = false;
  if (p.level < MAX_LEVEL) {
    p.xp = (p.xp || 0) + amount;
    while (p.level < MAX_LEVEL && p.xp >= xpNeeded(p.level)) {
      p.xp -= xpNeeded(p.level);
      p.level += 1;
      leveled = true;
    }
    if (p.level >= MAX_LEVEL) p.xp = 0;
  } else {
    amount = 0;
  }
  p.xpMax = xpNeeded(p.level);
  io.to(socketId).emit('xpUpdate', { level: p.level, xp: p.xp || 0, xpMax: p.xpMax, gained: amount, maxLevel: MAX_LEVEL });
  if (leveled) emitToRoom(p.serverRoom, 'levelUp', { id: socketId, level: p.level });
}

function canUseSkill(socketId, skillId) {
  const skill = SKILLS[skillId];
  if (!skill) return null;
  // Her karakter yalnızca kendi skillerini kullanabilir
  const p = players[socketId];
  if (!p || (p.equipped.character || null) !== (skill.char || null)) return null;
  // Bekleme süresi tuş yuvasına göre tutulur: karakter değiştirip sıfırlanamaz
  const slot = skillId % 10;
  const now = Date.now();
  if (!skillLastUsed[socketId]) skillLastUsed[socketId] = {};
  const last = skillLastUsed[socketId][slot] || 0;
  if (now - last < skill.cooldown) return null;
  skillLastUsed[socketId][slot] = now;
  return skill;
}

async function readUsers() {
  return users;
}

let writeQueue = Promise.resolve();

// ---- Hareket kontrolü (ışınlanma / hız hilesine karşı) ----
const MOVE_PER_SEC = 420; // oyundaki hız 200, gecikme/paket birikmesi için bol pay bırakıldı
const MOVE_BURST = 450;
const FREE_MOVE_MS = 1500; // giriş, doğma ve harita değişiminde serbest süre

function isMoveAllowed(p, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const now = Date.now();
  p.moveBudget = Math.min(MOVE_BURST, (p.moveBudget ?? MOVE_BURST) + (now - (p.lastMoveAt || now)) / 1000 * MOVE_PER_SEC);
  p.lastMoveAt = now;
  if (now < (p.freeUntil || 0)) return true;
  const dist = Math.hypot(x - p.x, y - p.y);
  if (dist > p.moveBudget) return false;
  p.moveBudget -= dist;
  return true;
}

let writePending = null;
async function writeUsers(newUsers) {
  users = newUsers;
  // Sıradaki bir yazma zaten bekliyorsa onu paylaş: arka arkaya gelen kayıtlar tek yazmada birleşir
  if (writePending) return writePending;
  writePending = writeQueue.then(async () => {
    writePending = null;
    const json = JSON.stringify(users);
    try {
      await fs.promises.writeFile(DATA_FILE + '.tmp', json, 'utf8');
      await fs.promises.rename(DATA_FILE + '.tmp', DATA_FILE);
    } catch (err) {
      try { await fs.promises.writeFile(DATA_FILE, json, 'utf8'); }
      catch (e) { console.error('data.json kaydedilemedi:', e.message); }
    }
  });
  writeQueue = writePending;
  return writePending;
}

app.post('/register', async (req, res) => {
  const { username, password } = req.body;
  const existingUsers = await readUsers();
  if (existingUsers.find(u => u.username === username)) {
    return res.status(400).send('Kullanıcı adı zaten alınmış');
  }
  const hashedPassword = await bcrypt.hash(password, 10);
  const newUser = {
    username,
    password: hashedPassword,
    x: 400,
    y: 300,
    gold: 0,
    level: 1,
    xp: 0,
    bossKills: 0,
    totalBossKills: 0,
    pvpEnabled: false,
    claimedQuests: [],
    inventory: DEFAULT_INVENTORY(),
    equipped: DEFAULT_EQUIPPED()
  };
  existingUsers.push(newUser);
  await writeUsers(existingUsers);
  res.status(201).send('Kayıt başarılı');
});

app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const existingUsers = await readUsers();
  const user = existingUsers.find(u => u.username === username);
  if (user && await bcrypt.compare(password, user.password)) {
    const token = jwt.sign({ username }, JWT_SECRET);
    res.json({
      token,
      x: user.x,
      y: user.y,
      gold: user.gold || 0,
      level: user.level || 1,
      xp: user.xp || 0,
      bossKills: user.bossKills || 0,
      totalBossKills: user.totalBossKills || 0,
      pvpEnabled: user.pvpEnabled || false,
      claimedQuests: user.claimedQuests || [],
      inventory: user.inventory || DEFAULT_INVENTORY(),
      equipped: user.equipped || DEFAULT_EQUIPPED()
    });
  } else {
    res.status(401).send('Geçersiz kimlik bilgileri');
  }
});

// ---- Sunucu Odaları (gerçek izolasyon) ----
const SERVER_ROOMS = [
  { id: 'oda1', name: 'Anka' },
  { id: 'oda2', name: 'Kaan' },
  { id: 'oda3', name: 'Zümrüt' }
];
const ROOM_FULL_AT = 500; // bir odada aynı anda en fazla oyuncu
const roomLiveCounts = {}; // (eski sayaç, artık sayılar players listesinden hesaplanıyor)
SERVER_ROOMS.forEach(r => { roomLiveCounts[r.id] = 0; });

// GERÇEK sayılar: sadece oyuna girmiş (giriş yapmış) oyuncular sayılır, sahte taban sayı yok.
function getServerRoomsPayload() {
  const counts = {};
  SERVER_ROOMS.forEach(r => { counts[r.id] = 0; });
  Object.keys(players).forEach(id => {
    const room = players[id].serverRoom;
    if (counts[room] != null) counts[room] += 1;
  });
  const rooms = SERVER_ROOMS.map(r => ({ id: r.id, name: r.name, count: counts[r.id], full: counts[r.id] >= ROOM_FULL_AT }));
  return { rooms, totalOnline: rooms.reduce((sum, r) => sum + r.count, 0) };
}

// Sayılar değişince tüm bağlı oyunculara bildir (giriş/çıkış anları dahil)
let lastRoomCountsSig = '';
setInterval(() => {
  const payload = getServerRoomsPayload();
  const sig = JSON.stringify(payload);
  if (sig !== lastRoomCountsSig) {
    lastRoomCountsSig = sig;
    io.emit('serverRoomCounts', payload);
  }
}, 2000);

app.get('/api/server-rooms', (req, res) => {
  res.json(getServerRoomsPayload());
});

// Sadece aynı odaya yayın
function emitToRoom(roomId, event, data) {
  if (!roomId) return;
  io.to(roomId).emit(event, data);
}

function getRoomBoss(roomId, mapId) {
  if (!bosses[roomId]) bosses[roomId] = {};
  return bosses[roomId][mapId];
}

function spawnBoss(roomId, mapId) {
  const config = BOSS_MAPS.find(m => m.id === mapId);
  if (!config) return;
  if (!bosses[roomId]) bosses[roomId] = {};
  bosses[roomId][mapId] = {
    x: config.x,
    y: config.y,
    health: config.maxHealth,
    maxHealth: config.maxHealth,
    level: 5,
    attackPower: config.attackPower,
    goldReward: config.goldReward,
    xpReward: config.xpReward,
    hitRange: config.hitRange,
    aoeDamage: config.aoeDamage,
    aoeRadius: config.aoeRadius,
    alive: true,
    lastHitAt: 0
  };
  emitToRoom(roomId, 'bossSpawned', { mapId, boss: bosses[roomId][mapId] });
}

function spawnAllBossesForRoom(roomId) {
  BOSS_MAPS.forEach(m => spawnBoss(roomId, m.id));
}

function spawnAllBosses() {
  SERVER_ROOMS.forEach(r => spawnAllBossesForRoom(r.id));
}

// ---- Boss alan saldırısı: yerde uyarı çıkar, süre dolunca içinde kalan hasar alır ----
const AOE_RADIUS = 75;
const AOE_DELAY = 1300;
const AOE_DAMAGE = 20;

setInterval(() => {
  for (const roomId in bosses) {
    for (const mapId in bosses[roomId]) {
      const boss = bosses[roomId][mapId];
      if (!boss || !boss.alive) continue;
      // Oyuncu saldırmadan boss saldırmaz
      if (Date.now() - (boss.lastHitAt || 0) > BOSS_AGGRO_MS) continue;
      const here = () => Object.keys(players).filter(id =>
        String(players[id].serverRoom) === roomId && players[id].currentMap === mapId);
      const near = here().filter(id => Math.hypot(players[id].x - boss.x, players[id].y - boss.y) < (boss.hitRange || 300));
      if (!near.length) continue;

      const target = players[near[Math.floor(Math.random() * near.length)]];
      const zone = { mapId, x: target.x, y: target.y, r: boss.aoeRadius || AOE_RADIUS, ms: AOE_DELAY };
      here().forEach(id => io.to(id).emit('bossWarning', zone));

      setTimeout(() => {
        if (bosses[roomId][mapId] !== boss || !boss.alive) return;
        here().forEach(id => {
          const p = players[id];
          const dx = (p.x - zone.x) / zone.r;
          const dy = (p.y - zone.y) / (zone.r / 2);
          if (dx * dx + dy * dy > 1) return;
          const damage = Math.max(1, (boss.aoeDamage || AOE_DAMAGE) - (p.defense || 0));
          p.health -= damage;
          emitToRoom(p.serverRoom, 'bossAttack', { targetId: id, damage, x: p.x, y: p.y, mapId });
          if (p.health <= 0) {
            io.to(id).emit('dead');
            emitToRoom(p.serverRoom, 'playerDied', id);
            persistPlayer(id);
            delete players[id];
          } else {
            io.to(id).emit('updateHealth', p.health);
            emitToRoom(p.serverRoom, 'playerHealthUpdate', { id, health: p.health });
          }
        });
      }, AOE_DELAY);
    }
  }
}, 6000);

// İstemciler kimin PvP'si açık bilsin diye (skill hedefi seçimi için)
setInterval(() => {
  for (const id in players) {
    const room = players[id].serverRoom;
    io.to(id).emit('pvpList', Object.keys(players).filter(o => players[o].serverRoom === room && players[o].pvpEnabled));
  }
}, 1000);

io.on('connection', (socket) => {
  console.log('Yeni oyuncu bağlandı:', socket.id);

  const requestedRoom = socket.handshake.query && socket.handshake.query.server;
  socket.serverRoom = SERVER_ROOMS.some(r => r.id === requestedRoom) ? requestedRoom : SERVER_ROOMS[0].id;

  // Gerçek Socket.IO odasına katıl
  socket.join(socket.serverRoom);
  roomLiveCounts[socket.serverRoom] = (roomLiveCounts[socket.serverRoom] || 0) + 1;
  io.emit('serverRoomCounts', getServerRoomsPayload());

  // Bu odanın mevcut boss'larını sadece bu oyuncuya gönder
  const roomBosses = bosses[socket.serverRoom] || {};
  Object.keys(roomBosses).forEach(mapId => {
    socket.emit('bossSpawned', { mapId, boss: roomBosses[mapId] });
  });

  socket.on('join', async (data) => {
    try {
      const { token } = data;
      const decoded = jwt.verify(token, JWT_SECRET);
      const existingUsers = await readUsers();
      const user = existingUsers.find(u => u.username === decoded.username);

      if (user) {
        // Bu hesap başka bir bağlantıda açıksa yeni girişi reddet
        const alreadyOnline = [...io.sockets.sockets.values()]
          .some(s => s.id !== socket.id && s.connected && s.username === user.username);
        if (alreadyOnline) {
          socket.emit('alreadyLoggedIn');
          socket.disconnect();
          return;
        }
        socket.username = user.username; // sosyal sistem için
        // Aynı kullanıcı başka yerdeyse temizle
        for (let id in players) {
          if (players[id].username === user.username && id !== socket.id) {
            emitToRoom(players[id].serverRoom, 'playerDisconnected', id);
            delete players[id];
          }
        }

        players[socket.id] = {
          username: user.username,
          x: user.x,
          y: user.y,
          character: 'player',
          rotation: 0,
          health: 100,
          gold: user.gold || 0,
          level: user.level || 1,
          xp: user.xp || 0,
          xpMax: xpNeeded(user.level || 1),
          maxLevel: MAX_LEVEL,
          bossKills: user.bossKills || 0,
          totalBossKills: user.totalBossKills || 0,
          pvpEnabled: user.pvpEnabled || false,
          claimedQuests: user.claimedQuests || [],
          dailyGiftClaimed: false,
          inventory: user.inventory || DEFAULT_INVENTORY(),
          equipped: user.equipped || DEFAULT_EQUIPPED(),
          attackPower: 5,
          defense: 0,
          direction: 'right',
          currentMap: 'main',
          serverRoom: socket.serverRoom,
          freeUntil: Date.now() + FREE_MOVE_MS
        };

        const stats = computeStats(players[socket.id]);
        players[socket.id].attackPower = stats.attackPower;
        players[socket.id].defense = stats.defense;

        // Sadece aynı oda + aynı haritadaki oyuncuları gönder
        const playersInSameMap = Object.keys(players)
          .filter(id => players[id].serverRoom === socket.serverRoom && players[id].currentMap === players[socket.id].currentMap)
          .reduce((obj, id) => {
            obj[id] = players[id];
            return obj;
          }, {});
        socket.emit('currentPlayers', playersInSameMap);

        // Sadece kendi odasına "yeni oyuncu" bildir
        socket.to(socket.serverRoom).emit('newPlayer', {
          id: socket.id,
          username: user.username,
          x: user.x,
          y: user.y,
          health: 100,
          character: players[socket.id].character,
          gold: players[socket.id].gold,
          level: players[socket.id].level,
          equipped: players[socket.id].equipped,
          direction: players[socket.id].direction,
          currentMap: players[socket.id].currentMap
        });

        console.log('Oyuncu katıldı:', user.username, 'Oda:', socket.serverRoom, 'Harita:', players[socket.id].currentMap);
      }
    } catch (error) {
      console.log('Join hatası:', error.message);
      socket.disconnect();
    }
  });

  socket.on('respawn', async (data) => {
    try {
      const { token, x, y, currentMap, direction, equipped } = data;
      const decoded = jwt.verify(token, JWT_SECRET);
      const existingUsers = await readUsers();
      const user = existingUsers.find(u => u.username === decoded.username);

      if (user) {
        socket.username = user.username;
        players[socket.id] = {
          username: user.username,
          x: x,
          y: y,
          character: 'player',
          rotation: 0,
          health: 100,
          gold: user.gold || 0,
          level: user.level || 1,
          xp: user.xp || 0,
          xpMax: xpNeeded(user.level || 1),
          maxLevel: MAX_LEVEL,
          bossKills: user.bossKills || 0,
          totalBossKills: user.totalBossKills || 0,
          pvpEnabled: user.pvpEnabled || false,
          claimedQuests: user.claimedQuests || [],
          dailyGiftClaimed: false,
          inventory: user.inventory || DEFAULT_INVENTORY(),
          equipped: user.equipped || DEFAULT_EQUIPPED(),
          attackPower: 5,
          defense: 0,
          direction: direction,
          currentMap: currentMap,
          serverRoom: socket.serverRoom,
          freeUntil: Date.now() + FREE_MOVE_MS
        };

        const stats = computeStats(players[socket.id]);
        players[socket.id].attackPower = stats.attackPower;
        players[socket.id].defense = stats.defense;

        const playersInSameMap = Object.keys(players)
          .filter(id => players[id].serverRoom === socket.serverRoom && players[id].currentMap === currentMap)
          .reduce((obj, id) => {
            obj[id] = players[id];
            return obj;
          }, {});
        socket.emit('currentPlayers', playersInSameMap);

        socket.to(socket.serverRoom).emit('newPlayer', {
          id: socket.id,
          username: user.username,
          x: x,
          y: y,
          health: 100,
          character: players[socket.id].character,
          gold: players[socket.id].gold,
          level: players[socket.id].level,
          equipped: players[socket.id].equipped,
          direction: players[socket.id].direction,
          currentMap: players[socket.id].currentMap
        });

        console.log('Oyuncu yeniden doğdu:', user.username, 'Oda:', socket.serverRoom);
      }
    } catch (error) {
      console.log('Respawn hatası:', error.message);
      socket.disconnect();
    }
  });

  socket.on('move', async (data) => {
    if (players[socket.id]) {
      const p = players[socket.id];
      if (!data || !isMoveAllowed(p, data.x, data.y)) {
        socket.emit('moveRejected', { x: p.x, y: p.y });
        return;
      }
      const oldX = p.x;
      players[socket.id].x = data.x;
      players[socket.id].y = data.y;
      players[socket.id].rotation = data.rotation;
      if (data.x > oldX) {
        players[socket.id].direction = 'right';
      } else if (data.x < oldX) {
        players[socket.id].direction = 'left';
      }

      emitToRoom(socket.serverRoom, 'playerMoved', {
        id: socket.id,
        username: players[socket.id].username,
        x: data.x,
        y: data.y,
        rotation: data.rotation,
        health: players[socket.id].health,
        character: players[socket.id].character,
        gold: players[socket.id].gold,
        level: players[socket.id].level,
        equipped: players[socket.id].equipped,
        direction: players[socket.id].direction,
        currentMap: players[socket.id].currentMap
      });
      // Her adımda değil, en fazla 5 saniyede bir kaydet
      if (Date.now() - (p.savedAt || 0) > 5000) {
        p.savedAt = Date.now();
        await persistPlayer(socket.id);
      }
    }
  });

  socket.on('changeMap', (newMap) => {
    if (players[socket.id]) {
      const p = players[socket.id];
      // Serbest süre sadece gerçekten harita değişince ve art arda değilse
      if (newMap !== p.currentMap && Date.now() - (p.mapChangedAt || 0) > 2000) {
        p.mapChangedAt = Date.now();
        p.freeUntil = Date.now() + FREE_MOVE_MS;
      }
      players[socket.id].currentMap = newMap;

      // Eski haritadakilere "çıktı" bildir
      emitToRoom(socket.serverRoom, 'playerDisconnected', socket.id);

      // Yeni haritadakilere "girdi" bildir
      socket.to(socket.serverRoom).emit('newPlayer', {
        id: socket.id,
        username: players[socket.id].username,
        x: players[socket.id].x,
        y: players[socket.id].y,
        health: players[socket.id].health,
        character: players[socket.id].character,
        gold: players[socket.id].gold,
        level: players[socket.id].level,
        equipped: players[socket.id].equipped,
        direction: players[socket.id].direction,
        currentMap: players[socket.id].currentMap
      });

      // Kendisine yeni haritadaki oyuncuları gönder
      const playersInNewMap = Object.keys(players)
        .filter(id => players[id].serverRoom === socket.serverRoom && players[id].currentMap === newMap && id !== socket.id)
        .reduce((obj, id) => {
          obj[id] = players[id];
          return obj;
        }, {});
      socket.emit('currentPlayers', playersInNewMap);
    }
  });

  socket.on('equipItem', async (itemId) => {
    const p = players[socket.id];
    if (!p) return;
    const def = ITEM_CATALOG[itemId];
    const owned = p.inventory.some(i => i.id === itemId);
    if (!def || !owned) return;
    if (def.type === 'weapon') p.equipped.weapon = itemId;
    else if (def.type === 'armor') p.equipped.armor = itemId;
    else if (def.type === 'accessory') p.equipped.accessory = itemId;
    else if (def.type === 'character') p.equipped.character = itemId;
    else return;

    const stats = computeStats(p);
    p.attackPower = stats.attackPower;
    p.defense = stats.defense;
    await persistPlayer(socket.id);
    emitToRoom(socket.serverRoom, 'itemEquipped', { id: socket.id, equipped: p.equipped });
  });

  socket.on('unequipItem', async (slot) => {
    const p = players[socket.id];
    if (!p || !['weapon', 'armor', 'accessory'].includes(slot) || !p.equipped[slot]) return; // karakter çıkarılamaz
    p.equipped[slot] = null;
    const stats = computeStats(p);
    p.attackPower = stats.attackPower;
    p.defense = stats.defense;
    await persistPlayer(socket.id);
    emitToRoom(socket.serverRoom, 'itemUnequipped', { id: socket.id, equipped: p.equipped });
  });

  socket.on('buyItem', async (itemId) => {
    const p = players[socket.id];
    const def = ITEM_CATALOG[itemId];
    if (!p || !def || !SHOP_ITEM_IDS.includes(itemId) || typeof def.price !== 'number') return;
    if (p.gold < def.price) {
      socket.emit('notice', 'Yetersiz altın!');
      return;
    }
    const existing = p.inventory.find(i => i.id === itemId);
    if (existing && def.stackable) {
      existing.quantity += 1;
    } else if (!existing) {
      p.inventory.push({
        id: itemId, name: itemId, type: def.type, rarity: def.rarity,
        quantity: 1, attackPower: def.attackPower || 0, defense: def.defense || 0, heal: def.heal || 0
      });
    } else {
      socket.emit('notice', 'Bu eşyaya zaten sahipsin!');
      return;
    }
    p.gold -= def.price;
    await persistPlayer(socket.id);
    socket.emit('goldUpdate', { id: socket.id, gold: p.gold });
    socket.emit('inventoryUpdate', p.inventory);
    socket.emit('notice', `${def.name} satın alındı!`);
  });

  // Ganimet kararı: Evet -> envantere, Hayır -> silinir
  socket.on('dropDecision', (data) => {
    const p = players[socket.id];
    const mine = pendingDrops.get(socket.username);
    if (!p || !data || !mine || !mine.has(data.id)) return;
    mine.delete(data.id);
    const def = ITEM_CATALOG[data.id];
    if (!data.keep || !def || p.inventory.some(i => i.id === data.id)) return;
    p.inventory.push({ id: data.id, name: data.id, type: def.type, rarity: def.rarity,
      quantity: 1, attackPower: def.attackPower, defense: def.defense || 0 });
    socket.emit('inventoryUpdate', p.inventory);
    socket.emit('notice', `${def.name} çantana eklendi!`);
    persistPlayer(socket.id);
  });

  socket.on('dropSync', () => {
    (pendingDrops.get(socket.username) || []).forEach(id => {
      if (ITEM_CATALOG[id]) socket.emit('itemDrop', { id, name: ITEM_CATALOG[id].name });
    });
  });

  socket.on('usePotion', async (itemId) => {
    const p = players[socket.id];
    if (!p) return;
    const item = p.inventory.find(i => i.id === itemId && i.type === 'potion');
    if (!item || item.quantity <= 0) return;
    if (p.health >= 100) {
      socket.emit('notice', 'Canın zaten dolu!');
      return;
    }
    item.quantity -= 1;
    p.health = Math.min(100, p.health + (item.heal || 30));
    if (item.quantity <= 0) {
      p.inventory = p.inventory.filter(i => i !== item);
    }
    await persistPlayer(socket.id);
    io.to(socket.id).emit('updateHealth', p.health);
    emitToRoom(socket.serverRoom, 'playerHealthUpdate', { id: socket.id, health: p.health });
    socket.emit('inventoryUpdate', p.inventory);
  });

  socket.on('togglePvp', async () => {
    const p = players[socket.id];
    if (!p) return;
    p.pvpEnabled = !p.pvpEnabled;
    await persistPlayer(socket.id);
    socket.emit('pvpUpdate', p.pvpEnabled);
    socket.emit('notice', p.pvpEnabled ? 'PvP açıldı!' : 'PvP kapatıldı.');
  });

  // Günlük hediye kapalı
  socket.on('claimDailyGift', () => {
    socket.emit('notice', 'Günlük hediye şu an kapalı.');
  });

  socket.on('claimQuest', async (questId) => {
    const p = players[socket.id];
    const quest = QUESTS.find(q => q.id === questId);
    if (!p || !quest) return;
    if (p.claimedQuests.includes(questId)) {
      socket.emit('notice', 'Bu ödülü zaten aldın!');
      return;
    }
    if ((p.totalBossKills || 0) < quest.target) {
      socket.emit('notice', 'Görev henüz tamamlanmadı.');
      return;
    }
    p.claimedQuests.push(questId);
    p.gold += quest.reward;
    await persistPlayer(socket.id);
    socket.emit('goldUpdate', { id: socket.id, gold: p.gold });
    socket.emit('questsUpdate', { totalBossKills: p.totalBossKills, claimedQuests: p.claimedQuests });
    socket.emit('notice', `${quest.name} ödülü alındı: +${quest.reward} altın!`);
  });

  socket.on('attack', (data) => {
    const targetId = data && data.targetId;
    const skillId = (data && data.skillId) || 1;
    if (!players[socket.id] || !players[targetId]) return;
    // Farklı odadaysa hiç dokunma
    if (players[socket.id].serverRoom !== players[targetId].serverRoom) return;
    if (players[socket.id].currentMap !== players[targetId].currentMap) return;

    const attacker = players[socket.id];
    const target = players[targetId];
    const distance = Math.sqrt((attacker.x - target.x) ** 2 + (attacker.y - target.y) ** 2);

    const skill = canUseSkill(socket.id, skillId);
    if (skill && distance < (skill.range || 260) && skill.type === 'attack') {
      if (!attacker.pvpEnabled || !target.pvpEnabled) {
        socket.emit('notice', 'PvP kapalı - bu oyuncuya saldıramazsın.');
        return;
      }
      let damage = ((attacker.attackPower || 5) + buffBonus(attacker)) * skill.dmgMult;
      damage = Math.max(1, Math.round(damage) - target.defense);
      target.health -= damage;

      emitToRoom(socket.serverRoom, 'attackDamage', { targetId, damage, x: target.x, y: target.y });

      if (target.health <= 0) {
        io.to(targetId).emit('dead');
        emitToRoom(socket.serverRoom, 'playerDied', targetId);
        attacker.gold += 1;
        const xpKey = attacker.username + '>' + target.username;
        if (Date.now() - (pvpXpHistory[xpKey] || 0) > PVP_XP_REPEAT_MS) {
          pvpXpHistory[xpKey] = Date.now();
          addXp(socket.id, PVP_KILL_XP);
        }
        emitToRoom(socket.serverRoom, 'goldUpdate', { id: socket.id, gold: attacker.gold });
        persistPlayer(socket.id);
        persistPlayer(targetId);
        delete players[targetId];
      } else {
        io.to(targetId).emit('updateHealth', target.health);
        emitToRoom(socket.serverRoom, 'playerHealthUpdate', { id: targetId, health: target.health });
      }
    }
  });

  // Saldırı animasyonunu odadaki (ve aynı haritadaki) diğer oyunculara
  // yayınlar — hedefe isabet etsin etmesin, hatta hiç hedef olmasa bile
  // (boşa saldırı) tetiklenir. SADECE görsel bilgi taşır; can/hasar
  // hesaplaması yukarıdaki 'attack' ve aşağıdaki 'attackBoss' event'lerinde
  // AYNEN eskisi gibi devam ediyor, buraya hiç dokunulmadı.
  socket.on('playerAttack', (data) => {
    const p = players[socket.id];
    if (!p) return;
    const aimX = Number(data && data.tx), aimY = Number(data && data.ty);
    socket.to(p.serverRoom).emit('playerAttacked', {
      id: socket.id,
      skillId: (data && data.skillId) || 1,
      x: p.x,
      y: p.y,
      tx: Number.isFinite(aimX) ? aimX : undefined,
      ty: Number.isFinite(aimY) ? aimY : undefined,
      direction: p.direction,
      currentMap: p.currentMap
    });
  });

  const attackTimers = {};

  socket.on('attackBoss', (data) => {
    const mapId = typeof data === 'string' ? data : data && data.mapId;
    const skillId = (data && data.skillId) || 1;
    const roomId = socket.serverRoom;
    const boss = getRoomBoss(roomId, mapId);

    if (players[socket.id] && boss && boss.alive && players[socket.id].currentMap === mapId) {
      const attacker = players[socket.id];
      const distance = Math.sqrt((attacker.x - boss.x) ** 2 + (attacker.y - boss.y) ** 2);

      const skill = canUseSkill(socket.id, skillId);
      if (skill && distance < (skill.range || 260) && skill.type === 'attack') {
        let damage = ((attacker.attackPower || 5) + buffBonus(attacker)) * skill.dmgMult;
        damage = Math.max(1, Math.round(damage));
        boss.health -= damage;
        boss.lastHitAt = Date.now(); // boss artık kızdı

        emitToRoom(roomId, 'bossHealthUpdate', { mapId, health: boss.health, damage, x: boss.x, y: boss.y });

        if (boss.health <= 0) {
          boss.alive = false;
          emitToRoom(roomId, 'bossDied', { mapId });
          attacker.gold += boss.goldReward || 5;
          attacker.bossKills += 1;
          attacker.totalBossKills = (attacker.totalBossKills || 0) + 1;
          if (attacker.bossKills >= 100) {
            attacker.level += 1;
            attacker.bossKills = 0;
            attacker.xpMax = xpNeeded(attacker.level);
            emitToRoom(roomId, 'levelUp', { id: socket.id, level: attacker.level });
          }
          addXp(socket.id, boss.xpReward || 20);
          // Eşya düşürme (CONTENT -> drops)
          const cfg = BOSS_MAPS.find(m => m.id === mapId);
          (cfg ? cfg.drops : []).forEach(drop => {
            const def = ITEM_CATALOG[drop.item];
            if (!def || Math.random() >= drop.chance) return;
            if (attacker.inventory.some(i => i.id === drop.item)) return;
            const mine = pendingDrops.get(socket.username) || new Set();
            if (mine.has(drop.item)) return;
            mine.add(drop.item);
            pendingDrops.set(socket.username, mine);
            socket.emit('itemDrop', { id: drop.item, name: def.name });
          });
          emitToRoom(roomId, 'goldUpdate', { id: socket.id, gold: attacker.gold });
          emitToRoom(roomId, 'bossKillsUpdate', { id: socket.id, bossKills: attacker.bossKills });
          io.to(socket.id).emit('questsUpdate', { totalBossKills: attacker.totalBossKills, claimedQuests: attacker.claimedQuests });
          persistPlayer(socket.id);

          for (let id in attackTimers) {
            clearInterval(attackTimers[id]);
            delete attackTimers[id];
          }

          setTimeout(() => {
            spawnBoss(roomId, mapId);
          }, BOSS_RESPAWN_TIME);
        } else if (!attackTimers[socket.id]) {
          // Boss ilk vuruşu hemen yapar, sonra BOSS_ATTACK_INTERVAL'de bir devam eder
          const stopHitting = () => {
            clearInterval(attackTimers[socket.id]);
            delete attackTimers[socket.id];
          };
          const bossHit = () => {
            const currentBoss = getRoomBoss(roomId, mapId);
            const p = players[socket.id];
            if (!currentBoss || !currentBoss.alive || !p || p.currentMap !== mapId ||
                Math.hypot(p.x - currentBoss.x, p.y - currentBoss.y) >= (currentBoss.hitRange || BOSS_HIT_RANGE)) {
              stopHitting();
              return;
            }
            const bossDamage = Math.max(1, currentBoss.attackPower - (p.defense || 0));
            p.health -= bossDamage;
            emitToRoom(roomId, 'bossAttack', { targetId: socket.id, damage: bossDamage, x: p.x, y: p.y, mapId, melee: true });

            if (p.health <= 0) {
              io.to(socket.id).emit('dead');
              emitToRoom(roomId, 'playerDied', socket.id);
              persistPlayer(socket.id);
              delete players[socket.id];
              stopHitting();
            } else {
              io.to(socket.id).emit('updateHealth', p.health);
              emitToRoom(roomId, 'playerHealthUpdate', { id: socket.id, health: p.health });
            }
          };
          attackTimers[socket.id] = setInterval(bossHit, BOSS_ATTACK_INTERVAL);
          bossHit();
        }
      }
    }
  });

  socket.on('useSkillHeal', (data) => {
    const skillId = data && data.skillId;
    const player = players[socket.id];
    if (!player) return;
    const skill = canUseSkill(socket.id, skillId);
    if (!skill || skill.type !== 'heal') return;
    if (player.health <= 0) return;

    player.health = Math.min(100, player.health + skill.healAmount);
    if (skill.buffPower) {
      player.buffPower = skill.buffPower;
      player.buffUntil = Date.now() + skill.buffMs;
    }
    io.to(socket.id).emit('updateHealth', player.health);
    emitToRoom(socket.serverRoom, 'playerHealthUpdate', { id: socket.id, health: player.health });
  });

  const chatLastSent = {};
  socket.on('chatMessage', (message) => {
    if (!players[socket.id]) return;
    if (typeof message !== 'string') return;
    let text = message.trim();
    if (!text) return;
    if (text.length > 150) text = text.slice(0, 150);
    const now = Date.now();
    const last = chatLastSent[socket.id] || 0;
    if (now - last < 5000) {
      socket.emit('notice', '5 saniyede bir mesaj gönderebilirsin.');
      return;
    }
    chatLastSent[socket.id] = now;
    // Sadece kendi odasındaki VE aynı haritadaki oyunculara sohbet
    const chatPayload = {
      id: socket.id,
      username: players[socket.id].username,
      message: text,
      x: players[socket.id].x,
      y: players[socket.id].y,
      currentMap: players[socket.id].currentMap
    };
    Object.keys(players).forEach(pid => {
      const other = players[pid];
      if (other.serverRoom === socket.serverRoom && other.currentMap === players[socket.id].currentMap) {
        io.to(pid).emit('chatMessage', chatPayload);
      }
    });
  });

  // ---- Sosyal: arkadaşlık + özel mesaj ----
  const findUser = name => users.find(u => u.username === name);

  socket.on('socialGet', () => sendSocialState(socket.username));

  socket.on('friendAdd', async (name) => {
    const me = findUser(socket.username);
    const other = findUser(name);
    if (!me || !other || me === other) return;
    me.friends = me.friends || [];
    me.friendRequests = me.friendRequests || [];
    other.friendRequests = other.friendRequests || [];
    if (me.friends.includes(name)) return socket.emit('notice', 'Zaten arkadaşsınız.');

    if (me.friendRequests.includes(name)) {
      // Karşı taraf zaten istek atmış: kabul et
      if (me.friends.length >= MAX_FRIENDS || (other.friends || []).length >= MAX_FRIENDS) {
        return socket.emit('notice', 'Arkadaş listesi dolu.');
      }
      other.friends = other.friends || [];
      me.friends.push(name);
      other.friends.push(me.username);
      me.friendRequests = me.friendRequests.filter(n => n !== name);
      other.friendRequests = other.friendRequests.filter(n => n !== me.username);
      socket.emit('notice', `${name} artık arkadaşın!`);
      emitToUser(name, 'notice', `${me.username} isteğini kabul etti!`);
    } else {
      if (other.friendRequests.includes(me.username)) return socket.emit('notice', 'İstek zaten gönderildi.');
      if (other.friendRequests.length >= MAX_FRIENDS) return socket.emit('notice', 'Bu oyuncunun istek kutusu dolu.');
      other.friendRequests.push(me.username);
      socket.emit('notice', 'Arkadaşlık isteği gönderildi.');
      emitToUser(name, 'notice', `${me.username} arkadaşlık isteği gönderdi!`);
    }
    sendSocialState(me.username);
    sendSocialState(name);
    await writeUsers(users);
  });

  // Arkadaşı siler veya gelen isteği reddeder
  socket.on('friendRemove', async (name) => {
    const me = findUser(socket.username);
    const other = findUser(name);
    if (!me || !other) return;
    me.friends = (me.friends || []).filter(n => n !== name);
    me.friendRequests = (me.friendRequests || []).filter(n => n !== name);
    other.friends = (other.friends || []).filter(n => n !== me.username);
    sendSocialState(me.username);
    sendSocialState(name);
    await writeUsers(users);
  });

  let lastPmAt = 0;
  socket.on('privateMessage', (data) => {
    const from = socket.username;
    if (!from || !data || typeof data.text !== 'string') return;
    const text = data.text.trim().slice(0, 150);
    if (!text || data.to === from) return;
    if (Date.now() - lastPmAt < 1000) return socket.emit('notice', 'Çok hızlı mesaj atıyorsun.');
    if (!socketsOf(data.to).length) return socket.emit('notice', 'Oyuncu çevrimdışı.');
    lastPmAt = Date.now();
    const msg = { from, to: data.to, text };
    emitToUser(data.to, 'privateMessage', msg);
    socket.emit('privateMessage', msg);
  });

  socket.on('disconnect', () => {
    if (socket.username) setTimeout(() => notifyFriends(socket.username), 100);
    if (socket.serverRoom && roomLiveCounts[socket.serverRoom] != null) {
      roomLiveCounts[socket.serverRoom] = Math.max(0, roomLiveCounts[socket.serverRoom] - 1);
      io.emit('serverRoomCounts', getServerRoomsPayload());
    }
    if (players[socket.id]) {
      emitToRoom(socket.serverRoom, 'playerDisconnected', socket.id);
      console.log('Oyuncu ayrıldı:', socket.id, 'Oda:', socket.serverRoom);
      if (attackTimers[socket.id]) {
        clearInterval(attackTimers[socket.id]);
        delete attackTimers[socket.id];
      }
      delete skillLastUsed[socket.id];
      delete chatLastSent[socket.id];
      persistPlayer(socket.id);
      delete players[socket.id];
    }
  });
});

// ---- Sosyal yardımcıları ----
const MAX_FRIENDS = 100;

function socketsOf(username) {
  return [...io.sockets.sockets.values()].filter(s => s.username === username);
}

function emitToUser(username, event, data) {
  socketsOf(username).forEach(s => s.emit(event, data));
}

function sendSocialState(username) {
  const me = users.find(u => u.username === username);
  if (!me) return;
  emitToUser(username, 'socialState', {
    friends: (me.friends || []).map(name => {
      const f = users.find(u => u.username === name);
      return { username: name, level: (f && f.level) || 1, online: socketsOf(name).length > 0 };
    }),
    requests: me.friendRequests || []
  });
}

// Biri çıkınca açık listelerdeki çevrimiçi durumu güncellensin
function notifyFriends(username) {
  const me = users.find(u => u.username === username);
  if (me) (me.friends || []).forEach(sendSocialState);
}

spawnAllBosses();

const port = process.env.PORT || 3000;
// Yönetici paneli (admin.js + admin.html)
require('./admin')({ app, io, jwt, JWT_SECRET, players, readUsers, writeUsers, persistPlayer, ITEM_CATALOG, DEFAULT_INVENTORY });

// Klan ve ticaret
require('./klan')({ io, players, persistPlayer, ITEM_CATALOG });

server.listen(port, () => console.log(`Sunucu ${port} portunda çalışıyor`));
