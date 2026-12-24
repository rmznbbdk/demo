// Oyuncu paneli + destek talebi (ticket). server.js en altında require edilir.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = ({ app, jwt, JWT_SECRET, players, readUsers, ITEM_CATALOG, adminAuth }) => {
  // Dosya adı "data.json" ile bitmeli: server.js bunu tarayıcıdan indirmeye kapatıyor.
  const FILE = path.join(__dirname, 'tickets-data.json');
  let tickets = [];
  if (fs.existsSync(FILE)) tickets = JSON.parse(fs.readFileSync(FILE, 'utf8')); // bozuksa sunucu durur, üstüne yazılmaz
  const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(tickets)); fs.renameSync(FILE + '.tmp', FILE); };

  const clean = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const msg = (from, text) => ({ from, text, at: Date.now() });

  async function profile(username) {
    const saved = (await readUsers()).find(u => u.username === username);
    if (!saved) return null;
    const live = Object.values(players).find(p => p.username === username);
    const u = Object.assign({}, saved, live || {});
    const eq = u.equipped || {};
    const id = ['moonghostcaos', 'lightcaos'].includes(eq.character) ? eq.character : 'redcaos';
    const itemName = x => x ? ((ITEM_CATALOG[x] || {}).name || x) : '-';
    return { // şifre asla gönderilmez
      character: { // en son kuşanılan karakter
        name: id === 'redcaos' ? 'RedCaos' : itemName(id),
        className: id === 'lightcaos' ? 'Işık Savaşçısı' : id === 'moonghostcaos' ? 'Ruh Avcısı' : 'Neon Okçu',
        image: { redcaos: 'rc1.png', moonghostcaos: 'gbc.png', lightcaos: 'lcs1.png' }[id]
      },
      weapon: itemName(eq.weapon), armor: itemName(eq.armor), accessory: itemName(eq.accessory),
      username, online: !!live, level: u.level || 1, xp: u.xp || 0, gold: u.gold || 0,
      bossKills: u.bossKills || 0, totalBossKills: u.totalBossKills || 0,
      pvp: !!u.pvpEnabled, quests: (u.claimedQuests || []).length,
      items: (u.inventory || []).map(i => ({
        name: (ITEM_CATALOG[i.id] || {}).name || i.id, qty: i.quantity || 1,
        equipped: Object.values(eq).includes(i.id)
      }))
    };
  }

  const player = (req, res, next) => {
    try { req.username = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET).username; next(); }
    catch (e) { res.status(401).send('Tekrar giriş yap'); }
  };
  const route = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).send('Sunucu hatası'); });

  app.get('/api/panel', player, route(async (req, res) => {
    const me = await profile(req.username);
    if (!me) return res.status(404).send('Hesap bulunamadı');
    res.json({ me, tickets: tickets.filter(t => t.username === req.username) });
  }));

  // id varsa mevcut talebe mesaj, yoksa yeni talep
  app.post('/api/tickets', player, route(async (req, res) => {
    const text = clean(req.body.text, 1000), subject = clean(req.body.subject, 80);
    if (!text) return res.status(400).send('Mesaj boş olamaz');
    const mine = tickets.filter(t => t.username === req.username);
    if (mine.some(t => t.messages.some(m => m.from === 'oyuncu' && Date.now() - m.at < 15000)))
      return res.status(429).send('15 saniye bekle');
    if (req.body.id) {
      const t = mine.find(x => x.id === req.body.id);
      if (!t || t.closed || t.messages.length >= 50) return res.status(400).send('Bu talebe yazılamaz');
      t.messages.push(msg('oyuncu', text));
    } else {
      if (!subject) return res.status(400).send('Konu yaz');
      if (mine.filter(t => !t.closed).length >= 5) return res.status(400).send('En fazla 5 açık talebin olabilir');
      tickets.push({ id: crypto.randomUUID(), username: req.username, subject, closed: false, messages: [msg('oyuncu', text)] });
    }
    save();
    res.json({ ok: true });
  }));

  // Yönetici tarafı: admin.js oturumuyla korunur
  app.get('/api/admin/tickets', adminAuth, route(async (req, res) => res.json({ tickets })));
  app.get('/api/admin/profile/:name', adminAuth, route(async (req, res) => {
    const p = await profile(req.params.name);
    if (!p) return res.status(404).json({ error: 'Hesap bulunamadı.' });
    res.json(p);
  }));
  app.post('/api/admin/tickets', adminAuth, route(async (req, res) => {
    const t = tickets.find(x => x.id === req.body.id);
    if (!t) return res.status(404).json({ error: 'Talep yok.' });
    const text = clean(req.body.text, 1000);
    if (text) t.messages.push(msg('yönetici', text));
    if (typeof req.body.closed === 'boolean') t.closed = req.body.closed;
    save();
    res.json({ ok: true });
  }));
};
