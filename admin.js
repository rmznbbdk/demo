// BetaGame yönetici sistemi (sunucu tarafı)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// >>> BURAYA KENDİ ŞİFRENİ YAZ (en az 8 karakter). Boşsa panel kapalıdır.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'A1111a1111';

const FILE = path.join(__dirname, 'admin-data.json'); // IP banları

module.exports = ({ app, io, jwt, JWT_SECRET, players, readUsers, writeUsers, persistPlayer, ITEM_CATALOG, DEFAULT_INVENTORY }) => {
  let data = { ips: [] };
  try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
  const save = () => fs.writeFileSync(FILE, JSON.stringify(data));
  const sessions = new Map(), tries = new Map();
  const hash = s => crypto.createHash('sha256').update(String(s)).digest();
  // Proxy arkasındaysan (Render, Nginx vb.) TRUST_PROXY=1 ayarla
  const ipOf = (headers, direct) => String((process.env.TRUST_PROXY && headers['x-forwarded-for'])
    ? headers['x-forwarded-for'].split(',').pop().trim() : direct).replace('::ffff:', '');
  const socketIp = s => ipOf(s.handshake.headers, s.handshake.address);
  const socketsOf = name => [...io.sockets.sockets.values()].filter(s => s.username === name);
  const throwOut = (s, reason) => { s.emit('kicked', reason); s.disconnect(true); };

  io.use((s, next) => data.ips.includes(socketIp(s)) ? next(new Error('ipban')) : next());
  io.on('connection', socket => {
    socket.use(async ([event, payload], next) => {
      const users = await readUsers();
      if (event === 'join' || event === 'respawn') {
        try {
          const { username } = jwt.verify(payload.token, JWT_SECRET);
          const u = users.find(x => x.username === username);
          if (u && u.banned) return throwOut(socket, 'Hesabın yasaklandı.');
        } catch (e) {}
      }
      if (['chatMessage', 'privateMessage', 'clanChat'].includes(event)) {
        const u = users.find(x => x.username === socket.username);
        if (u && u.muted) return socket.emit('notice', 'Susturuldun, mesaj gönderemezsin.');
      }
      next();
    });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = ipOf(req.headers, req.socket.remoteAddress);
    const t = tries.get(ip) || { n: 0, at: Date.now() };
    if (Date.now() - t.at > 600000) { t.n = 0; t.at = Date.now(); }
    if (++t.n > 5) return res.status(429).json({ error: 'Çok fazla deneme, 10 dakika bekle.' });
    tries.set(ip, t);
    if (ADMIN_PASSWORD.length < 8) return res.status(403).json({ error: 'admin.js içinde şifre ayarlanmamış.' });
    if (!crypto.timingSafeEqual(hash(req.body.password), hash(ADMIN_PASSWORD))) return res.status(401).json({ error: 'Şifre yanlış.' });
    tries.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + 2 * 3600000);
    res.json({ token });
  });

  const auth = (req, res, next) => (sessions.get(req.headers['x-admin']) > Date.now())
    ? next() : res.status(401).json({ error: 'Oturum bitti, tekrar gir.' });

  app.get('/api/admin/state', auth, async (req, res) => {
    const users = await readUsers();
    res.json({
      items: Object.keys(ITEM_CATALOG).map(id => ({ id, name: ITEM_CATALOG[id].name || id })),
      ips: data.ips,
      users: users.map(u => {
        const id = Object.keys(players).find(k => players[k].username === u.username);
        const p = id ? players[id] : u;
        const s = socketsOf(u.username)[0];
        if (s) u.lastIp = socketIp(s);
        return { name: u.username, online: !!s, ip: u.lastIp || '-', map: s && id ? p.currentMap : '-',
          gold: p.gold || 0, level: p.level || 1, banned: !!u.banned, muted: !!u.muted };
      })
    });
  });

  app.post('/api/admin/action', auth, async (req, res) => {
    const { action, name, value } = req.body;
    const fail = error => res.status(400).json({ error });
    const ok = () => res.json({ ok: true });
    if (action === 'announce') {
      const text = String(value || '').trim().slice(0, 200);
      if (!text) return fail('Duyuru boş.');
      io.emit('announcement', text);
      return ok();
    }
    if (action === 'unbanip') { data.ips = data.ips.filter(i => i !== value); save(); return ok(); }

    const users = await readUsers();
    const user = users.find(u => u.username === name);
    if (!user) return fail('Oyuncu bulunamadı.');
    const id = Object.keys(players).find(k => players[k].username === name);
    const target = id ? players[id] : user; // çevrimiçiyse canlı veriyi değiştir
    const socks = socketsOf(name);
    if (socks[0]) user.lastIp = socketIp(socks[0]);
    const tell = (event, payload) => socks.forEach(s => s.emit(event, payload));
    const num = Math.floor(Number(value));

    if (action === 'kick') socks.forEach(s => throwOut(s, 'Yönetici seni oyundan attı.'));
    else if (action === 'ban') { user.banned = true; socks.forEach(s => throwOut(s, 'Hesabın yasaklandı.')); }
    else if (action === 'unban') user.banned = false;
    else if (action === 'mute') user.muted = true;
    else if (action === 'unmute') user.muted = false;
    else if (action === 'banip') {
      if (!user.lastIp) return fail('Bu oyuncunun IP kaydı yok.');
      if (!data.ips.includes(user.lastIp)) data.ips.push(user.lastIp);
      save();
      [...io.sockets.sockets.values()].filter(s => socketIp(s) === user.lastIp).forEach(s => throwOut(s, 'IP adresin yasaklandı.'));
    } else if (action === 'gold') {
      if (!Number.isFinite(num)) return fail('Sayı yaz (eksi yazarsan altın alınır).');
      target.gold = Math.max(0, (target.gold || 0) + num);
      tell('goldUpdate', { id, gold: target.gold });
    } else if (action === 'level') {
      if (!(num >= 1 && num <= 1000)) return fail('Seviye 1-1000 arası olmalı.');
      target.level = num; target.xp = 0;
      tell('levelUp', { id, level: num });
    } else if (action === 'item' || action === 'removeitem') {
      const def = ITEM_CATALOG[value];
      if (!def) return fail('Eşya seç.');
      const inv = target.inventory || (target.inventory = DEFAULT_INVENTORY());
      const i = inv.findIndex(x => x.id === value);
      if (action === 'removeitem') {
        if (i === -1) return fail('Oyuncuda bu eşya yok.');
        inv.splice(i, 1);
        for (const slot in target.equipped || {}) {
          if (target.equipped[slot] === value) target.equipped[slot] = null;
        }
      } else if (i !== -1) inv[i].quantity = (inv[i].quantity || 1) + 1;
      else inv.push({ id: value, name: value, type: def.type, rarity: def.rarity, quantity: 1,
        attackPower: def.attackPower, defense: def.defense || 0 });
      tell('inventoryUpdate', inv);
      tell('notice', 'Yönetici envanterini güncelledi.');
    } else return fail('Bilinmeyen işlem.');

    if (id && players[id]) await persistPlayer(id);
    await writeUsers(users);
    ok();
  });

  // Oyuncu paneli + destek talepleri
  require('./tickets')({ app, jwt, JWT_SECRET, players, readUsers, ITEM_CATALOG, adminAuth: auth });
};
