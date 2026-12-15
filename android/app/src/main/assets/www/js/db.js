'use strict';
/* Lokale Datenbank (IndexedDB): Touren, Spuren, Fotos, Einstellungen. Alles bleibt auf dem Gerät. */
const DB = {
  db: null,
  open() {
    return new Promise((ok, fail) => {
      const r = indexedDB.open('tourentagebuch', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        const t = d.createObjectStore('tours', { keyPath: 'id' });
        t.createIndex('start', 'start'); t.createIndex('srcId', 'srcId');
        d.createObjectStore('tracks', { keyPath: 'id' });
        const p = d.createObjectStore('photos', { keyPath: 'id' });
        p.createIndex('ts', 'ts'); p.createIndex('tour', 'tour');
        d.createObjectStore('kv', { keyPath: 'k' });
      };
      r.onsuccess = () => { DB.db = r.result; ok(); };
      r.onerror = () => fail(r.error);
    });
  },
  _tx(store, mode, fn) {
    return new Promise((ok, fail) => {
      const tx = DB.db.transaction(store, mode);
      let res;
      tx.oncomplete = () => ok(res);
      tx.onerror = tx.onabort = () => fail(tx.error);
      res = fn(tx.objectStore(store), tx);
    }).then(x => x);
  },
  _req(r) { return new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); }); },
  get: (s, k) => DB._req(DB.db.transaction(s).objectStore(s).get(k)),
  all: s => DB._req(DB.db.transaction(s).objectStore(s).getAll()),
  count: s => DB._req(DB.db.transaction(s).objectStore(s).count()),
  byIndex: (s, i, v) => DB._req(DB.db.transaction(s).objectStore(s).index(i).getAll(v)),
  range: (s, i, a, b) => DB._req(DB.db.transaction(s).objectStore(s).index(i).getAll(IDBKeyRange.bound(a, b))),
  put(s, v) { return DB._tx(s, 'readwrite', st => { st.put(v); }); },
  putMany(s, arr) { return DB._tx(s, 'readwrite', st => { arr.forEach(v => st.put(v)); }); },
  del(s, k) { return DB._tx(s, 'readwrite', st => { st.delete(k); }); },
  clear(s) { return DB._tx(s, 'readwrite', st => { st.clear(); }); },
  async kvGet(k, def) { const r = await DB.get('kv', k); return r ? r.v : def; },
  kvSet(k, v) { return DB.put('kv', { k, v }); },
};
const Set_ = {   // Einstellungen mit Vorgabewerten (im Speicher gespiegelt)
  v: {},
  defaults: {
    tiles: 'osm', tileUrl: '', tileKey: '', routeUrl: 'https://brouter.de/brouter', routeProfile: '',
    photoMargin: 20, camOffset: '', guide: true, units: 'km', komootEmail: '', stravaId: '', homeLat: '', homeLon: '', homeName: '', hrMax: '',
    backupDays: 14, birthYear: '', homeShow: {}, bestN: 1,
    mtZahlen: true, zeppEle: true, autoAbgleich: false, mtAuto: false, komootPlanned: false,      // 2.1.0: Zahlen aus Meine Touren übernehmen; Höhen der Uhr beim Zepp-Import übernehmen
    panoHinweisAus: false,      // 2.8.0: Hinweis vor „Panorama“ (Modus in der Kamera wählen) nicht mehr zeigen
    videoLimit: '120', videoGallery: true, videoAuto: false,      // 2.9.0: längste Video-Aufnahme (Sekunden, '0' = unbegrenzt), Kopie in die Galerie, HEVC automatisch umwandeln
    backupAuto: false,      // 2.10.0: beim Start höchstens einmal am Tag eine .mtl in den Sicherungsordner (SAF)
    offlineWifi: true, tileMerken: true, offlineStufe: 'normal',      // 2.11.0: Offline-Karten nur über WLAN laden; gesehene Kacheln merken; Detailstufe (bis Zoom 15)
    fotoSkipDup: true,      // 2.14.0: beim Foto-Import schon vorhandene Fotos überspringen (gleicher Abdruck, gleicher Name + Zeit + Größe)
    mtAktiv: false, mtWahl: '', mtFotoAuto: true, mtFotoAutoOk: false,      // 2.42.0: Fotos und Kommentare automatisch abgleichen (nur bei Zusammenarbeit; erster Lauf mit Rückfrage);      // 2.15.0: mit „Meine Touren“ zusammenarbeiten (Vorgabe aus); mtWahl: '' noch nicht geprüft, 'offen' Frage zeigen, 'auto' Bestand, 'ja'/'nein' entschieden (js/calc-mt.js)
    flugVideo: {},      // 2.17.0: letzte Wahl in „Video erzeugen“ (Auflösung, Format, Länge, Bildrate, Darstellung, Einblendungen; js/v-flugvideo.js)
    flugStufe: '',      // 2.16.0: Darstellung des 3D-Flugs ('fluessig' | 'normal' | 'schoen'; leer = Vorgabe, auf Handys „Flüssig“, js/calc-flug.js)
    pdfKarte: true,      // 2.6.0: Karte (OpenStreetMap-Kacheln) im Tour-PDF; aus = Streckenskizze wie in 2.5.0
    statGruppen: [],      // 2.19.0: Statistik-Gruppen [{id, name, sports}] – selbst angelegte Zusammenfassungen; leer = jede Sportart für sich (js/calc-statgruppen.js)
    favAkt: ['hike', 'run', 'bike', 'skitour', 'mtb'],      // 2.19.0: Favoriten-Sportarten für „Tour aufnehmen“ (geordnet, höchstens 12; js/calc-aktivitaeten.js)
    updateCheck: true,      // 2.21.0: beim Start höchstens alle 12 Stunden bei GitHub nach einer neuen Version fragen (js/update.js)
    tourBuendeln: true,      // 2.31.0: Tourenliste: Touren derselben Strecke als ein aufklappbares Bündel zeigen (Filter → „Wiederholungen bündeln“)
    skiFarbe: 'tempo',      // 2.54.0, ab 2.56.0: Ski-Ansicht: Färben nach ('tempo' = Geschwindigkeit | 'gefaelle' | 'zeit'; js/v-ski.js)
    entwickler: false, // 2.57.0: Entwicklermodus (Einstellungen › Über die App): schaltet den Gerätecheck frei (js/v-geraetecheck.js)
    skiOsm: true,      // 2.57.0: Ski-Ansicht: Pistennamen und Pistenfarben aus OpenStreetMap laden (js/v-ski.js)
    skiExFormat: 'hoch',      // 2.57.0: Ski-Ansicht: Format des Bildes zum Teilen ('hoch' | 'quadrat'; js/v-ski-export.js)
    waFarbe: 'tempo',      // 2.57.0: Tagesübersicht Wandern/Rad: Färben nach ('tempo' | 'steigung' | 'hoehe' | 'zeit'; js/v-wander.js)
    waLook: '',      // 2.57.0: Tagesübersicht Wandern/Rad: Darstellung des Geländes ('sommer' | 'schnee' | 'karte'; leer = nach Jahreszeit)
    skiLook: 'schnee',      // 2.56.0: Ski-Ansicht: Darstellung des Geländes ('schnee' | 'karte'; js/v-ski.js)
    gsTempo: 60, gsKamera: 'orbit', gsStil: 'map',      // 2.51.0: Flug-Ansicht: Tempo (1–480), Kamera (orbit | chase | pilot), Kartenbild (map | sat; js/v-gleitschirm.js)
    recSport: '',      // 2.19.0: zuletzt beim Aufnehmen gewählte Sportart (bleibt vorgewählt)
  },
  async load() {
    this.v = Object.assign({}, this.defaults, await DB.kvGet('settings', {}));
    this.v.statGruppen = StatGruppen.sauber(this.v.statGruppen);      // 2.19.0: beim Laden bereinigen (Grenzen, unbekannte Sportarten)
    this.v.favAkt = Aktiv.favoriten(this.v.favAkt);
  },
  get(k) { return this.v[k]; },
  async set(k, val) { this.v[k] = val; await DB.kvSet('settings', this.v); },
};
