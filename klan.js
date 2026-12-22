// Klan ve ticaret sistemi (sunucu tarafı)
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'clan-data.json');
const CREATE_COST = 100;
const MAX_MEMBERS = 50;
const RANK = { member: 1, officer: 2, leader: 3 };

module.exports = ({ io, players, persistPlayer, ITEM_CATALOG }) => {
  let clans = {};
  try { clans = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
  const save = () => fs.writeFileSync(FILE, JSON.stringify(clans));
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const socketOf = name => [...io.sockets.sockets.values()].find(s => s.username === name);
  const idOf = name => Object.keys(players).find(k => players[k].username === name);
  const tell = (name, event, data) => { const s = socketOf(name); if (s) s.emit(event, data); };
  const note = (name, text) => tell(name, 'notice', text);
  const clanOf = name => Object.keys(clans).find(k => has(clans[k].members, name));

  // ---- Engelleme ayarları ----
  const PREF_FILE = path.join(__dirname, 'prefs-data.json');
  let prefs = {};
  try { prefs = JSON.parse(fs.readFileSync(PREF_FILE, 'utf8')); } catch (e) {}
  const prefOf = n => has(prefs, n) ? prefs[n] : { friend: false, trade: false, clan: false, pm: false, blocked: [] };
  // "to" oyuncusu "from" oyuncusundan bu türü engelliyor mu?
  const blocks = (to, from, type) => prefOf(to)[type] || prefOf(to).blocked.includes(from);
  function setPref(me, { key, value }) {
    const p = prefOf(me);
    if (['friend', 'trade', 'clan', 'pm'].includes(key)) p[key] = !!value;
    else if (key === 'block' && value && value !== me) {
      p.blocked = p.blocked.includes(value) ? p.blocked.filter(n => n !== value) : [...p.blocked, String(value)].slice(-100);
      note(me, p.blocked.includes(value) ? value + ' engellendi.' : value + ' engeli kaldırıldı.');
    } else return;
    prefs[me] = p;
    fs.writeFileSync(PREF_FILE, JSON.stringify(prefs));
    tell(me, 'prefsState', p);
  }

  // Oyuncu isimlerinin üstündeki klan etiketleri
  const tags = () => {
    const out = {};
    Object.values(clans).forEach(c => Object.keys(c.members).forEach(n => { out[n] = c.name; }));
    return out;
  };
  setInterval(() => io.emit('clanTags', tags()), 2000);
  const invites = new Map(), asks = new Map(), trades = new Map(), lastClanChat = new Map();

  function sendClan(name) {
    const key = clanOf(name);
    const c = key && clans[key];
    tell(name, 'clanState', {
      me: name,
      clan: c ? { name: c.name, open: c.open, motd: c.motd,
        members: Object.keys(c.members).map(n => ({ name: n, role: c.members[n], online: !!socketOf(n) })) } : null,
      openClans: Object.values(clans).filter(x => x.open).map(x => x.name),
      cost: CREATE_COST
    });
  }
  const refresh = c => Object.keys(c.members).forEach(sendClan);

  async function clanAction(me, { action, value }) {
    let key = clanOf(me);
    let c = key && clans[key];
    const role = c ? c.members[me] : null;
    const v = String(value || '').trim();

    if (action === 'create') {
      const id = idOf(me), p = players[id];
      if (c) return note(me, 'Zaten bir klandasın.');
      if (!p || !/^[a-zA-Z0-9çğıöşüÇĞİÖŞÜ ]{3,16}$/.test(v)) return note(me, 'Klan adı 3-16 harf/rakam olmalı.');
      if (has(clans, v.toLowerCase())) return note(me, 'Bu isim alınmış.');
      if (p.gold < CREATE_COST) return note(me, `Klan kurmak ${CREATE_COST} altın.`);
      p.gold -= CREATE_COST;
      c = clans[v.toLowerCase()] = { name: v, open: false, motd: '', members: { [me]: 'leader' } };
      tell(me, 'goldUpdate', { id, gold: p.gold });
      await persistPlayer(id);
    } else if (action === 'join' || action === 'accept') {
      const want = action === 'accept' ? invites.get(me) : v.toLowerCase();
      if (c) return note(me, 'Zaten bir klandasın.');
      if (!want || !has(clans, want)) return note(me, 'Klan bulunamadı.');
      c = clans[want];
      if (action === 'join' && !c.open) return note(me, 'Bu klan davetle üye alıyor.');
      if (Object.keys(c.members).length >= MAX_MEMBERS) return note(me, 'Klan dolu.');
      c.members[me] = 'member';
      invites.delete(me);
    } else {
      if (!c) return note(me, 'Bir klanda değilsin.');
      const target = has(c.members, v) ? v : null;
      if (action === 'invite') {
        if (RANK[role] < 2) return note(me, 'Davet için yetkin yok.');
        if (!socketOf(v) || clanOf(v)) return note(me, 'Oyuncu çevrimdışı ya da bir klanda.');
        if (blocks(v, me, 'clan')) return note(me, 'Bu oyuncu klan davetlerini engelliyor.');
        invites.set(v, key);
        tell(v, 'clanInvite', { clan: c.name, from: me });
        return note(me, 'Davet gönderildi.');
      }
      if (action === 'leave') {
        if (role === 'leader' && Object.keys(c.members).length > 1) return note(me, 'Önce liderliği devret ya da klanı dağıt.');
        delete c.members[me];
        if (!Object.keys(c.members).length) delete clans[key];
      } else if (action === 'kick') {
        if (!target || RANK[role] < 2 || RANK[c.members[target]] >= RANK[role]) return note(me, 'Bunu yapamazsın.');
        delete c.members[target];
        note(target, 'Klandan çıkarıldın.');
        sendClan(target);
      } else if (['promote', 'demote', 'transfer'].includes(action)) {
        if (role !== 'leader' || !target || target === me) return note(me, 'Sadece lider yapabilir.');
        c.members[target] = action === 'promote' ? 'officer' : action === 'demote' ? 'member' : 'leader';
        if (action === 'transfer') c.members[me] = 'officer';
      } else if (action === 'toggle' || action === 'disband') {
        if (role !== 'leader') return note(me, 'Sadece lider yapabilir.');
        if (action === 'toggle') c.open = !c.open;
        else { delete clans[key]; save(); return Object.keys(c.members).forEach(sendClan); }
      } else if (action === 'motd') {
        if (RANK[role] < 2) return note(me, 'Yetkin yok.');
        c.motd = v.slice(0, 120);
      } else return;
    }
    save();
    refresh(c);
    sendClan(me);
  }

  // ---- Ticaret ----
  const tradable = p => (p.inventory || []).filter(i => i.type !== 'character' &&
    !Object.values(p.equipped || {}).includes(i.id))
    .map(i => ({ id: i.id, name: (ITEM_CATALOG[i.id] || {}).name || i.id, quantity: i.quantity || 1 }));

  function sendTrade(t) {
    t.names.forEach((name, i) => {
      const p = players[idOf(name)];
      tell(name, 'tradeState', { other: t.names[1 - i], mine: t.offers[i], theirs: t.offers[1 - i],
        items: p ? tradable(p) : [] });
    });
  }
  function endTrade(name, message) {
    const t = trades.get(name);
    if (!t) return;
    t.names.forEach(n => { trades.delete(n); tell(n, 'tradeEnd'); note(n, message); });
  }
  const valid = (p, o) => p && p.gold >= o.gold && o.items.every(id => tradable(p).some(i => i.id === id));

  function give(from, to, offer) {
    from.gold -= offer.gold;
    to.gold += offer.gold;
    offer.items.forEach(id => {
      const i = from.inventory.findIndex(x => x.id === id);
      const item = from.inventory[i];
      if ((item.quantity || 1) > 1) item.quantity -= 1;
      else from.inventory.splice(i, 1);
      const own = to.inventory.find(x => x.id === id);
      if (own) own.quantity = (own.quantity || 1) + 1;
      else to.inventory.push({ ...item, quantity: 1 });
    });
  }

  async function finishTrade(t) {
    const ids = t.names.map(idOf);
    const [a, b] = ids.map(id => players[id]);
    if (!valid(a, t.offers[0]) || !valid(b, t.offers[1]) || a.serverRoom !== b.serverRoom || a.currentMap !== b.currentMap) {
      return endTrade(t.names[0], 'Ticaret iptal: teklif artık geçerli değil.');
    }
    give(a, b, t.offers[0]);
    give(b, a, t.offers[1]);
    t.names.forEach((n, i) => {
      tell(n, 'goldUpdate', { id: ids[i], gold: players[ids[i]].gold });
      tell(n, 'inventoryUpdate', players[ids[i]].inventory);
    });
    endTrade(t.names[0], 'Ticaret tamamlandı.');
    for (const id of ids) await persistPlayer(id);
  }

  io.on('connection', socket => {
    const on = (event, fn) => socket.on(event, data => {
      if (socket.username) Promise.resolve(fn(socket.username, data || {})).catch(e => console.error(event, e.message));
    });
    on('clanGet', sendClan);
    on('clanAction', clanAction);
    on('clanChat', (me, data) => {
      const key = clanOf(me), text = String(data.text || '').trim().slice(0, 150);
      if (!key || !text) return;
      if (Date.now() - (lastClanChat.get(me) || 0) < 5000) return note(me, 'Klan sohbetinde 5 saniyede bir yazabilirsin.');
      lastClanChat.set(me, Date.now());
      Object.keys(clans[key].members).forEach(n => tell(n, 'clanChat', { from: me, text }));
    });
    on('tradeRequest', (me, { name }) => {
      const a = players[idOf(me)], b = players[idOf(name)];
      if (!a || !b || name === me || a.serverRoom !== b.serverRoom || a.currentMap !== b.currentMap) return note(me, 'Oyuncu aynı haritada değil.');
      if (trades.has(me) || trades.has(name)) return note(me, 'Oyunculardan biri zaten ticarette.');
      if (blocks(name, me, 'trade')) return note(me, 'Bu oyuncu ticaret isteklerini engelliyor.');
      asks.set(name, me);
      tell(name, 'tradeAsk', { from: me });
      note(me, 'Ticaret isteği gönderildi.');
    });
    on('tradeAccept', (me) => {
      const other = asks.get(me);
      asks.delete(me);
      if (!other || !socketOf(other) || trades.has(me) || trades.has(other)) return note(me, 'İstek artık geçerli değil.');
      const t = { names: [other, me], offers: [0, 1].map(() => ({ gold: 0, items: [], ready: false })) };
      trades.set(me, t);
      trades.set(other, t);
      sendTrade(t);
    });
    on('tradeOffer', (me, data) => {
      const t = trades.get(me), p = players[idOf(me)];
      if (!t || !p) return;
      const offer = { gold: Math.max(0, Math.floor(Number(data.gold)) || 0),
        items: [...new Set(Array.isArray(data.items) ? data.items : [])].slice(0, 20), ready: false };
      if (!valid(p, offer)) return tell(me, 'tradeMsg', `Gönderilemedi: ${p.gold} altının var ya da seçtiğin eşya artık sende yok.`);
      const i = t.names.indexOf(me), old = t.offers[i], theirs = t.offers[1 - i];
      const key = o => o.gold + '|' + [...o.items].sort().join();
      if (key(old) !== key(offer)) t.offers.forEach(o => { o.ready = false; }); // teklif değişirse onaylar sıfırlanır
      else offer.ready = old.ready;
      t.offers[i] = offer;
      // Karşının teklifini ekranda gördüğün hali buysa onayla
      if (data.seen === key(t.offers[1 - i])) offer.ready = true;
      else tell(me, 'tradeMsg', 'Karşı taraf teklifini değiştirdi, kontrol edip tekrar onayla.');
      if (t.offers.every(o => o.ready)) return finishTrade(t);
      sendTrade(t);
    });
    on('prefsGet', me => tell(me, 'prefsState', prefOf(me)));
    on('prefsSet', setPref);
    // Arkadaşlık isteği ve özel mesaj engeli
    socket.use(([event, data], next) => {
      const me = socket.username;
      if (me && event === 'friendAdd' && blocks(data, me, 'friend')) return socket.emit('notice', 'Bu oyuncu arkadaşlık isteklerini engelliyor.');
      if (me && event === 'privateMessage' && data && blocks(data.to, me, 'pm')) return socket.emit('notice', 'Bu oyuncu mesajları engelliyor.');
      next();
    });
    on('tradeCancel', me => endTrade(me, 'Ticaret iptal edildi.'));
    socket.on('disconnect', () => { if (socket.username) endTrade(socket.username, 'Ticaret iptal edildi.'); });
  });
};
