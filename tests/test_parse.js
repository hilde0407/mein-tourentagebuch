global.fflate=require(__dirname + '/../android/app/src/main/assets/www/vendor/fflate.js');
const {Parse,Sports}=require(__dirname + '/../android/app/src/main/assets/www/js/parse.js');
const Geo=require(__dirname + '/../android/app/src/main/assets/www/js/geo.js');
const gpx=Geo.gpx('Test','hike',[{lat:47,lon:11,ele:500,t:1e12},{lat:47.001,lon:11,ele:520,t:1e12+60000},{lat:47.002,lon:11.001,ele:540,t:1e12+120000}]);
(async()=>{
 const r=await Parse.any('a.gpx',new TextEncoder().encode(gpx));
 const A=require('assert');A.strictEqual(r[0].name,'Test');A.strictEqual(r[0].sport,'hike');A.strictEqual(r[0].pts.length,3);A.ok(Geo.stats(r[0].pts).dist>200);
 const z=fflate.zipSync({'activities/1.gpx.gz':fflate.gzipSync(new TextEncoder().encode(gpx))});
 const r2=await Parse.any('x.zip',z); A.strictEqual(r2.length,1);
 for (const [s,e] of [['Run','run'],['MountainBikeRide','mtb'],['e_touringbicycle','ebike'],['hike','hike'],['touringbicycle','bike'],['racebike','racebike'],['Walk','walk'],['EBikeRide','ebike'],['Hiking','hike'],['jogging','run'],
   ['nordicwalking','nordicwalking'],['Nordic Walking','nordicwalking'],['nordic','nordic'],['skitour','skitour'],['skialpin','skialpin'],['snowshoe','snowshoe'],['e_mtb','emtb'],['mtb','mtb'],['mountaineering','mountaineering'],['other','other'],['kitesurfen','other'],['Billard','other'],['mtb_easy','gravel'],['skaten','inline'],['climbing','climbing'],['trailrun','trailrun'],['bikepacking','bikepacking'],['paraglide','paraglide'],['rafting','rafting'],['dragonboat','dragonboat'],['boat','boat']]) A.strictEqual(Sports.norm(s),e,s);      // letzte Zeile: Sportarten aus „Meine Touren“ (2.1.0)
 // 2.2.0: Wintersportarten getrennt; 2.19.0: Schneeschuh wieder eigene Sportart (mit Schlagwort)
 for (const [s,e] of [['Skifahren','skialpin'],['ski','skialpin'],['Snow','skialpin'],['AlpineSki','skialpin'],['BackcountrySki','skitour'],['NordicSki','nordic'],['Snowshoe','snowshoe'],['Snowboard','snowboard'],['downhill_skiing','skialpin'],
   ['resort_skiing','skialpin'],['backcountry_skiing','skitour'],['cross_country_skiing','nordic'],['Skitouren','skitour'],['ski_mountaineering','skitour'],['Langlauf','nordic'],['Schneeschuhwandern','snowshoe'],
   ['snow_shoe','snowshoe'],['skate skiing','nordic'],['Nordic Walking','nordicwalking'],['nordicwalking','nordicwalking'],['Mountaineering','mountaineering'],['Kitesurf','other'],['Yoga','other']]) A.strictEqual(Sports.norm(s),e,s);
 // 2.19.0: Sportarten-Katalog (endgültige Auswahl, 29) – Zuordnungen aus Strava, Garmin, Komoot, Meine Touren; was die App nicht führt, bekommt den Rückfall der Auswahl
 for (const [s,e] of [['TrailRun','trailrun'],['GravelRide','gravel'],['EMountainBikeRide','emtb'],['InlineSkate','inline'],['Kayaking','kayak'],['Canoeing','kayak'],['Rowing','rowing'],
   ['RockClimbing','climbing'],['Klettersteig','climbing'],['Reiten','horse'],['Dragonboat','dragonboat'],['Skateboard','skateboard'],['Ride','bike'],['e_touringbicycle','ebike'],
   ['Bikepacking','bikepacking'],['bike_packing','bikepacking'],['Paragliding','paraglide'],['Gleitschirmfliegen','paraglide'],['Rafting','rafting'],['Whitewater rafting','rafting'],['Boating','boat'],['Motorboot','boat'],['Bergtour','mountaineering'],
   // Rückfall (aktivitaeten-final.md): Gassigehen→Spazieren, Orientierungslauf→Laufen, Pilgern→Wandern, Radpendeln→Radtour, Cyclocross→Rennrad, BMX→Sonstiges, Splitboard→Skitour,
   // Schneemobil/Rodeln/Eislaufen→Sonstiges, SUP→Kajak, Segeln/Freiwasser/Schnorcheln/Tauchen/Surfen/Wasserski→Sonstiges, alles andere→Sonstiges
   ['dog_walking','walk'],['dogwalk','walk'],['Orienteering','run'],['orienteering','run'],['Pilgern','hike'],['bike_commute','bike'],['commute','bike'],['Cyclocross','racebike'],['cyclocross','racebike'],['BMX','other'],['bmx','other'],
   ['Splitboard','skitour'],['splitboard','skitour'],['Snowmobile','other'],['Rodeln','other'],['sled','other'],['IceSkate','other'],['iceskate','other'],['StandUpPaddling','kayak'],['sup','kayak'],
   ['Sail','other'],['sailing','other'],['Swim','other'],['swim','other'],['Snorkeling','other'],['Scuba diving','other'],['Tauchen','other'],['Surfing','other'],['Wakesurf','other'],['WaterSki','other'],['waterski','other'],
   ['Golf','other'],['Fishing','other'],['Archery','other'],['quad','other'],['atv','other'],['Motorcycle','other'],['motorbike','other'],['Workout','other']]) A.strictEqual(Sports.norm(s),e,s);
 for (const s of ['dogwalk','commute','sup','golf','x','',null,'ski','Snow','Rodeln']) A.ok(Sports.katalog.some(x=>x[0]===Sports.norm(s)),'norm liefert immer eine Katalog-Sportart: '+s);
 A.ok(Sports.KAT.flatMap(k=>k[2]).sort().join()===Sports.katalog.map(x=>x[0]).sort().join(),'jede Sportart des Katalogs in genau einer Kategorie');
 A.ok(!Sports.kategorien().flatMap(k=>k[2]).some(x=>x[0]==='ski') && Sports.kategorien('ski').flatMap(k=>k[2]).some(x=>x[0]==='ski'),'„Ski (allgemein)“ nur, wenn gewählt');
 A.strictEqual(Sports.label('bike'),'Radtour');A.strictEqual(Sports.katalog.length,29);A.strictEqual(Sports.list.length,30);A.deepStrictEqual(Sports.KAT.map(k=>k[1]),['Zu Fuß','Rad','Winter','Wasser','Outdoor und Sonstige']);A.strictEqual(Sports.label('mountaineering'),'Bergsteigen');A.strictEqual(Sports.label('snowshoe'),'Schneeschuhwandern');
 // 2.19.0: genau die endgültige Auswahl (Reihenfolge je Kategorie wie in aktivitaeten-final.md)
 A.deepStrictEqual(Sports.KAT.map(k=>k[2]),[['hike','walk','mountaineering','climbing','nordicwalking','run','trailrun'],['bike','racebike','mtb','gravel','ebike','emtb','bikepacking'],['skialpin','skitour','nordic','snowboard','snowshoe'],['kayak','rowing','dragonboat','rafting','boat'],['skateboard','inline','horse','paraglide','other']]);
 A.deepStrictEqual(['walk','climbing','mtb','snowshoe','inline','paraglide','bikepacking','rafting','boat','dragonboat'].map(Sports.label),['Spazieren / Gehen','Klettern / Klettersteig','Mountainbike','Schneeschuhwandern','Inlineskaten / Rollschuh','Gleitschirm','Bikepacking','Rafting','Bootfahren','Drachenboot']);
 {const f=Sports.farben();for(const [k] of Sports.list)A.ok(/^#[0-9a-f]{6}$/.test(f[k]),'Farbe '+k);
  const ICO=require('fs').readFileSync(__dirname+'/../android/app/src/main/assets/www/js/icons.js','utf8');for(const [k,,z] of Sports.list)A.ok(ICO.includes("'"+z.replace(/\ufe0f/g,'')+"':"),'Symbol für '+k+' '+z);}
 // 2.19.1: Kartenfarben deutlich unterscheidbar (ΔE CIE76 innerhalb einer Kategorie ≥ 20, insgesamt ≥ 12) und auf der hellen Karte mit Kontrast ≥ 3:1
 {const lin=c=>(c/=255)<=0.04045?c/12.92:((c+0.055)/1.055)**2.4,rgb=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),Y=x=>{const [r,g,b]=rgb(x).map(lin);return 0.2126*r+0.7152*g+0.0722*b;};
  const lab=x=>{const [r,g,b]=rgb(x).map(lin),f=t=>t>0.008856?Math.cbrt(t):7.787*t+16/116,X=(0.4124*r+0.3576*g+0.1805*b)/0.95047,YY=0.2126*r+0.7152*g+0.0722*b,Z=(0.0193*r+0.1192*g+0.9505*b)/1.08883;return [116*f(YY)-16,500*(f(X)-f(YY)),200*(f(YY)-f(Z))];};
  const de=(a,b)=>Math.hypot(...lab(a).map((v,i)=>v-lab(b)[i])),f=Sports.farben(),kat=k=>Sports.KAT.find(x=>x[2].includes(k))[0],ks=Sports.katalog.map(x=>x[0]);
  for(const k of ks){const c=(Math.max(Y(f[k]),Y('#f2efe9'))+0.05)/(Math.min(Y(f[k]),Y('#f2efe9'))+0.05);A.ok(c>=3,'Kontrast auf der Karte: '+k+' '+c.toFixed(2));}
  for(let i=0;i<ks.length;i++)for(let j=i+1;j<ks.length;j++){const d=de(f[ks[i]],f[ks[j]]);A.ok(d>=(kat(ks[i])===kat(ks[j])?20:12),'Farben unterscheidbar: '+ks[i]+'/'+ks[j]+' '+d.toFixed(1));}}
 // Altdaten: entfernte Schlüssel bleiben an der Tour, zählen aber als ihr Rückfall (sonst Sonstiges)
 A.deepStrictEqual(['dogwalk','orienteering','commute','cyclocross','sup','splitboard','bmx','golf','sailing','gibtsnicht',undefined,'ski','hike'].map(Sports.anzeige),['walk','run','bike','racebike','kayak','skitour','other','other','other','other','other','ski','hike']);
 A.strictEqual(Sports.label('dogwalk'),'Spazieren / Gehen');A.strictEqual(Sports.label('sup'),'Kajak / Kanu');A.strictEqual(Sports.label('golf'),'Sonstiges');A.strictEqual(Sports.icon('commute'),Sports.icon('bike'));
 A.strictEqual(Sports.farben().dogwalk,Sports.farben().walk);A.ok(!Sports.bekannt('dogwalk')&&Sports.bekannt('ski')&&Sports.bekannt('paraglide'));
 for (const k of Object.keys(Sports.RUECKFALL)) A.ok(Sports.katalog.some(x=>x[0]===Sports.RUECKFALL[k])&&!Sports.bekannt(k),'Rückfall '+k);
 A.ok(Sports.passt('walk','dogwalk',[])&&Sports.passt('dogwalk','walk',[])&&Sports.passt('other','golf',[])&&!Sports.passt('hike','dogwalk',[])&&Sports.passt('grp:bike','commute',[])&&Sports.passt('grp:run','orienteering',[]),'Filter mit Altschlüsseln');
 A.deepStrictEqual(Sports.tags('snowshoe'),['Schneeschuh']);A.deepStrictEqual(Sports.tags('Snowshoe'),['Schneeschuh']);A.deepStrictEqual(Sports.tags('Schneeschuhwandern'),['Schneeschuh']);A.deepStrictEqual(Sports.tags('hike'),[]);A.deepStrictEqual(Sports.tags('skitour'),[]);A.deepStrictEqual(Sports.tags(''),[]);
 A.strictEqual(Sports.label('skitour'),'Skitour');A.strictEqual(Sports.label('skialpin'),'Ski alpin');A.strictEqual(Sports.label('nordic'),'Langlauf');A.strictEqual(Sports.label('ski'),'Ski (allgemein)');A.strictEqual(Sports.label('gibtsnicht'),'Sonstiges');A.strictEqual(Sports.label(undefined),'Sonstiges');A.strictEqual(Sports.icon('gibtsnicht'),'📍');
 A.ok(Sports.passt('', 'hike') && Sports.passt('grp:ski', 'nordic') && Sports.passt('grp:ski', 'ski') && !Sports.passt('grp:ski', 'hike') && Sports.passt('hike', 'hike') && !Sports.passt('hike', 'skitour'));
 A.deepStrictEqual(Sports.list.map(x=>x[0]).filter(x=>Sports.SKI.includes(x)).sort(),Sports.SKI.slice().sort(),'alle Skiarten stehen in der Liste');
 {const gx=t=>Geo.gpx('T',t,[{lat:47,lon:11,ele:500,t:1e12},{lat:47.001,lon:11,ele:520,t:1e12+60000}]).replace('<type>'+t+'</type>','<type>'+t+'</type>');
  for(const [t,sp,tg] of [['snowshoe','snowshoe',['Schneeschuh']],['skitour','skitour',[]],['skialpin','skialpin',[]],['nordic','nordic',[]],['hike','hike',[]]]){const q=await Parse.any('a.gpx',new TextEncoder().encode(gx(t)));A.strictEqual(q[0].sport,sp,t);A.deepStrictEqual(q[0].tags,tg,t);}}
 // Zepp-Token aus der Zwischenablage
 const T='a1B2c3D4e5F6g7H8i9J0kLmN',Z=Parse.zeppToken;
 A.strictEqual(Z(T),T);A.strictEqual(Z('  "'+T+'"\n'),T);A.strictEqual(Z('apptoken='+T+'; Path=/'),T);A.strictEqual(Z('Bearer '+T),T);
 A.strictEqual(Z('abc+def%3D%3D'+T),'abc+def=='+T);A.strictEqual(Z('zu kurz'),null);A.strictEqual(Z(''),null);A.strictEqual(Z(null),null);A.strictEqual(Z('hallo welt das ist kein token!'),null);
 // FIT: build minimal file
 const rec=[];const def=[0x40,0,0,20,0,4,253,4,0x86,0,4,0x85,1,4,0x85,2,2,0x84];
 const b=[];b.push(...def);
 function rcd(ts,la,lo,alt){const d=new DataView(new ArrayBuffer(1+4+4+4+2));d.setUint8(0,0);d.setUint32(1,ts,true);d.setInt32(5,Math.round(la*2147483648/180),true);d.setInt32(9,Math.round(lo*2147483648/180),true);d.setUint16(13,(alt+500)*5,true);return [...new Uint8Array(d.buffer)];}
 b.push(...rcd(1000000000,47.5,11.5,800),...rcd(1000000010,47.501,11.501,805));
 const hdr=[14,0x10,0,0,b.length&255,b.length>>8,0,0,0x2e,0x46,0x49,0x54,0,0];
 const fit=new Uint8Array([...hdr,...b,0,0]);
 const r3=Parse.fit(fit);A.strictEqual(r3[0].pts.length,2);A.strictEqual(r3[0].pts[0].ele,800);A.ok(Math.abs(r3[0].pts[0].lat-47.5)<1e-6);
 // 2.2.0: FIT-Sportnummern: 12 Langlauf, 13 Ski alpin (Untersportart 37: Skitour); 2.19.0: 14 Snowboard, 35 Schneeschuh (mit Schlagwort), 19/41/37 Kajak, 31 Klettern, 1/3 Trail, 42 Rafting, 23 Boot, 26 Gleitschirm; Schwimmen, Segeln, Golf, Eislaufen → Sonstiges
 for (const [sp,sub,e,tg] of [[12,0,'nordic',[]],[13,0,'skialpin',[]],[13,37,'skitour',[]],[14,0,'snowboard',[]],[35,0,'snowshoe',['Schneeschuh']],[17,0,'hike',[]],[1,0,'run',[]],[1,3,'trailrun',[]],[19,0,'kayak',[]],[5,0,'other',[]],[31,0,'climbing',[]],[16,0,'mountaineering',[]],[4,0,'other',[]],[37,0,'kayak',[]],[42,0,'rafting',[]],[23,0,'boat',[]],[26,0,'paraglide',[]],[27,0,'horse',[]],[32,0,'other',[]],[25,0,'other',[]],[33,0,'other',[]],[2,46,'gravel',[]],[21,0,'ebike',[]],[21,8,'emtb',[]]]) {
   const bs=[...b,0x41,0,0,18,0,2,5,1,0,6,1,0,0x01,sp,sub];
   const fs=new Uint8Array([14,0x10,0,0,bs.length&255,bs.length>>8,0,0,0x2e,0x46,0x49,0x54,0,0,...bs,0,0]);
   const q=Parse.fit(fs);A.strictEqual(q[0].sport,e,'FIT '+sp+'/'+sub);A.deepStrictEqual(q[0].tags,tg,'FIT-Schlagwort '+sp);
 }
 // 2.0.2: westliche Länge / südliche Breite (sint32 mit Vorzeichen) und „kein Wert“ (0x7FFFFFFF) – Punkte ohne Position entfallen
 {const bw=[...def,...rcd(1000000000,28.1038,-15.5657,520),...rcd(1000000001,180,180,521),...rcd(1000000002,-33.9,-70.6,522)];
  const dvx=new DataView(new Uint8Array(bw).buffer);dvx.setInt32(def.length+15+5,0x7FFFFFFF,true);dvx.setInt32(def.length+15+9,0x7FFFFFFF,true);
  const fw=new Uint8Array([14,0x10,0,0,bw.length&255,bw.length>>8,0,0,0x2e,0x46,0x49,0x54,0,0,...new Uint8Array(dvx.buffer),0,0]);
  const rw=Parse.fit(fw);A.strictEqual(rw[0].pts.length,2,'Punkt ohne Position entfällt');
  A.ok(Math.abs(rw[0].pts[0].lon+15.5657)<1e-5,'westliche Länge negativ: '+rw[0].pts[0].lon);A.ok(Math.abs(rw[0].pts[0].lat-28.1038)<1e-5);
  A.ok(Math.abs(rw[0].pts[1].lat+33.9)<1e-5&&Math.abs(rw[0].pts[1].lon+70.6)<1e-5,'Südhalbkugel');
  A.ok(Geo.stats(rw[0].pts).dist<2e7);}

 // Puls aus GPX (Garmin-Erweiterung), TCX und FIT – und wieder hinaus ins GPX
 const ghr='<gpx><trk><trkseg><trkpt lat="47" lon="11"><ele>500</ele><time>2026-01-01T10:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>131</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>'
   +'<trkpt lat="47.001" lon="11"><ele>510</ele><time>2026-01-01T10:00:10Z</time><extensions><ns3:hr>300</ns3:hr></extensions></trkpt></trkseg></trk></gpx>';
 const h1=Parse.gpx(ghr)[0].pts; A.strictEqual(h1[0].hr,131); A.strictEqual(h1[1].hr,null);   // 300 bpm ist unglaubwürdig
 const tcx='<TrainingCenterDatabase><Activity Sport="Biking"><Trackpoint><Time>2026-01-01T10:00:00Z</Time><Position><LatitudeDegrees>47</LatitudeDegrees><LongitudeDegrees>11</LongitudeDegrees></Position><HeartRateBpm xsi:type="t"><Value>118</Value></HeartRateBpm></Trackpoint></Activity></TrainingCenterDatabase>';
 A.strictEqual(Parse.tcx(tcx)[0].pts[0].hr,118);
 A.ok(Geo.gpx('P','hike',h1).includes('<gpxtpx:hr>131</gpxtpx:hr>'));
 A.ok(Geo.gpx('P','hike',h1).includes('xmlns:gpxtpx='));

 // FIT mit Pulsfeld (Nummer 3, ein Byte)
 const def2=[0x40,0,0,20,0,5,253,4,0x86,0,4,0x85,1,4,0x85,2,2,0x84,3,1,2];
 function rcd2(ts,la,lo,alt,hr){const d=new DataView(new ArrayBuffer(1+4+4+4+2+1));d.setUint8(0,0);d.setUint32(1,ts,true);d.setInt32(5,Math.round(la*2147483648/180),true);d.setInt32(9,Math.round(lo*2147483648/180),true);d.setUint16(13,(alt+500)*5,true);d.setUint8(15,hr);return [...new Uint8Array(d.buffer)];}
 const b2=[...def2,...rcd2(1000000000,47.5,11.5,800,122),...rcd2(1000000010,47.501,11.501,805,255)];
 const fit2=new Uint8Array([14,0x10,0,0,b2.length&255,b2.length>>8,0,0,0x2e,0x46,0x49,0x54,0,0,...b2,0,0]);
 const r4=Parse.fit(fit2); A.strictEqual(r4[0].pts[0].hr,122); A.strictEqual(r4[0].pts[1].hr,null);   // 255 = kein Messwert

 // Zepp liefert Puls als Folge von Änderungen – Spalte 1 muss aufsummiert werden
 const col=(s,idx,defOne)=>(s||'').split(';').filter(Boolean).map(v=>{if(idx!=null)v=v.split(',')[idx];return parseInt(v||(defOne?1:0),10)||0});
 const cum=a=>{let s=0;return a.map(v=>s+=v)};
 A.deepStrictEqual(cum(col('1,108;0,1;,0;,-2',1)),[108,109,109,107]);

 // Höhe aus Uhr: Absolutniveau der Tour, Verlauf vom Barometer
 const T0=1e12, tp=Array.from({length:20},(_,k)=>({t:T0+k*60000,ele:500+(k%2?6:-6)+(k%3?2:-2)}));
 const zs=(f)=>Array.from({length:30},(_,k)=>({t:T0+k*(19*60000/29),alt:f(k)}));
 const zl=zs(k=>480+80*k/29), al=Geo.alignAlt(tp,zl);
 const med=a=>{const s=a.slice().sort((x,y)=>x-y);return s.length%2?s[s.length>>1]:(s[s.length/2-1]+s[s.length/2])/2};
 A.strictEqual(al.length,20); A.ok(Math.abs(med(al.map((v,i)=>v-tp[i].ele)))<=0.1,'Niveau');A.ok(Math.abs(med(al)-500)<=5,'Niveau '+med(al));   // Differenz zum Original im Median 0
 A.ok(Math.abs(al[19]-al[0]-80)<=1,'Anstieg '+(al[19]-al[0]));
 A.ok(Geo.alignAlt(tp,zs(k=>k%4?480+k:-20000))!==null);                       // Platzhalter werden ignoriert, Rest reicht
 A.strictEqual(Geo.alignAlt(tp,zs(k=>k<5?500+k:-20000)),null);                // weniger als 6 gültige Werte
 A.strictEqual(Geo.alignAlt(tp,zl.filter(p=>p.t<T0+10*60000)),null);          // Abdeckung unter 80 %
 A.strictEqual(Geo.alignAlt(tp.map(p=>({t:p.t,ele:null})),zl)[0],480);        // ohne Originalhöhen: Zepp unverändert
 // 2.52.1: Importgrenzen und lineare Laufzeit
 {const enc=x=>new TextEncoder().encode(x), zeit=async f=>{const t0=Date.now();let r,err=null;try{r=await f();}catch(e){err=e;}return {ms:Date.now()-t0,r,err};};
  // normale GPX: gleiche Ergebnisse (Punkte, Namen, Segmente, Selbstschluss-Punkte, Routenpunkte, CDATA)
  const g1='<gpx><trk><name><![CDATA[A &amp; B]]></name><type>hiking</type><trkseg><trkpt lat="47.1" lon="11.2"><ele>500</ele><time>2020-01-01T10:00:00Z</time><extensions><gpxtpx:hr>120</gpxtpx:hr></extensions></trkpt><trkpt lat="47.2" lon="11.3"/><trkpt lat="47.3" lon="11.4"></trkpt></trkseg><trkseg><trkpt lat="1" lon="2"/></trkseg></trk><trk><name>B</name><trkseg><trkpt lat="5" lon="6"/></trkseg></trk></gpx>';
  const p1=Parse.gpx(g1);A.strictEqual(p1.length,2);A.strictEqual(p1[0].name,'A & B');A.strictEqual(p1[0].pts.length,4);A.strictEqual(p1[0].pts[0].hr,120);A.strictEqual(p1[0].pts[0].ele,500);A.strictEqual(p1[0].pts[3].newSeg,true);A.strictEqual(p1[1].name,'B');
  const p2=Parse.gpx('<gpx><rte><name>R</name><rtept lat="1" lon="2"/><rtept lat="3" lon="4"><ele>7</ele></rtept></rte></gpx>');A.strictEqual(p2[0].pts.length,2);A.strictEqual(p2[0].pts[1].ele,7);
  // präparierte Dateien (≈ 2,3 MB, früher 20–40 s): unzählige nicht geschlossene Anfänge
  const bom={trkpt:'<gpx><trk><trkseg>'+'<trkpt lat="1" lon="2">'.repeat(100000)+'</trkseg></trk></gpx>', rtept:'<gpx><rte>'+'<rtept lat="1" lon="2">'.repeat(100000)+'</rte></gpx>',
    name:'<gpx><trk>'+'<name>'.repeat(300000)+'</trk></gpx>', type:'<gpx><trk>'+'<type>'.repeat(300000)+'</trk></gpx>', trkseg:'<gpx><trk>'+'<trkseg>'.repeat(250000)+'</trk></gpx>',
    trk:'<gpx>'+'<trk>'.repeat(400000)+'</gpx>', rte:'<gpx>'+'<rte>'.repeat(400000)+'</gpx>', lt:'<gpx><trk><trkseg>'+'<trkpt '.repeat(300000)+'</trkseg></trk></gpx>'};
  for(const [k,t] of Object.entries(bom)){const z=await zeit(()=>Parse.any('x.gpx',enc(t)));A.ok(!z.err&&z.ms<3000,'GPX '+k+' unzählig nicht geschlossen: '+z.ms+' ms '+(z.err&&z.err.message));}
  const tcx='<TrainingCenterDatabase>'+'<Activity Sport="Running">'.repeat(100000)+'<Activity Sport="Running"><Trackpoint>'.repeat(100000)+'</TrainingCenterDatabase>';
  {const z=await zeit(()=>Parse.any('x.tcx',enc(tcx)));A.ok(!z.err&&z.ms<3000,'TCX '+z.ms);}
  {const z=await zeit(()=>Parse.any('x.kml',enc('<kml>'+'<coordinates>'.repeat(200000)+'</kml>')));A.ok(!z.err&&z.ms<3000,'KML '+z.ms);}
  // TCX/KML normal
  A.strictEqual(Parse.tcx('<TrainingCenterDatabase><Activities><Activity Sport="Biking"><Lap><Track><Trackpoint><Time>2020-01-01T10:00:00Z</Time><Position><LatitudeDegrees>47</LatitudeDegrees><LongitudeDegrees>11</LongitudeDegrees></Position><AltitudeMeters>500</AltitudeMeters></Trackpoint><Trackpoint><Position><LatitudeDegrees>47.1</LatitudeDegrees><LongitudeDegrees>11.1</LongitudeDegrees></Position></Trackpoint></Track></Lap></Activity></Activities></TrainingCenterDatabase>')[0].pts.length,2);
  A.strictEqual(Parse.kml('<kml><coordinates>11,47,500 12,48,600</coordinates></kml>')[0].pts.length,2);
  // Text über der Grenze wird vor dem Regex abgelehnt (Standard 50 MB; Grenze per Parameter)
  A.strictEqual(Parse.LIMIT.text,50*1024*1024);A.strictEqual(Parse.LIMIT.entpackt,200*1024*1024);
  {const gross=new Uint8Array(50*1024*1024+1).fill(32);const z=await zeit(()=>Parse.any('gross.gpx',gross));A.ok(z.err&&z.err.grenze&&/größer als 50 MB/.test(z.err.message)&&z.ms<2000,'Text > 50 MB: '+(z.err&&z.err.message)+' '+z.ms);}
  {const z=await zeit(()=>Parse.any('x.gpx',enc(g1),{text:100}));A.ok(z.err&&z.err.grenze&&/größer als 100 Byte/.test(z.err.message),'kleine Grenze '+(z.err&&z.err.message));}
  {const z=await zeit(()=>Parse.any('x.gpx',enc(g1),{text:100000}));A.ok(!z.err&&z.r.length===2);}
  A.throws(()=>Parse.gpx(g1,100),e=>e.grenze===true);A.throws(()=>Parse.tcx(tcx,100),e=>e.grenze===true);A.throws(()=>Parse.kml('<kml>'+'x'.repeat(200)+'</kml>',100),e=>e.grenze===true);
  // entpackt: GZ – normale Datei unverändert, Bombe (kleine Grenze und echte 210 MB bei Standardgrenze) mit deutscher Meldung abgelehnt
  const gz=fflate.gzipSync(enc(g1));A.deepStrictEqual(Array.from(Parse.gunzip(gz)),Array.from(fflate.gunzipSync(gz)));A.strictEqual((await Parse.any('a.gpx.gz',gz)).length,2);
  A.deepStrictEqual(Array.from(Parse.gunzip(fflate.gzipSync(new Uint8Array(100000).map((_,i)=>(i*7919)%251)))),Array.from(new Uint8Array(100000).map((_,i)=>(i*7919)%251)));
  {const z=await zeit(()=>Parse.any('a.gpx.gz',fflate.gzipSync(new Uint8Array(3000000)),{entpackt:1048576}));A.ok(z.err&&z.err.grenze&&/entpackt größer als 1 MB/.test(z.err.message),'GZ-Bombe klein: '+(z.err&&z.err.message));}
  {const bombe=fflate.gzipSync(new Uint8Array(210*1024*1024));const z=await zeit(()=>Parse.any('b.gpx.gz',bombe));A.ok(z.err&&z.err.grenze&&/entpackt größer als 200 MB/.test(z.err.message),'GZ-Bombe 210 MB: '+(z.err&&z.err.message));console.log('GZ-Bombe 210 MB abgelehnt nach',z.ms,'ms, gz',bombe.length,'Byte');}
  // entpackt: ZIP – Summe aller Dateien zählt, auch verschachtelt; falsche (zu kleine) Größenangabe in der Datei umgeht die Grenze nicht
  const gz60=fflate.gzipSync(enc(g1+' '.repeat(60000)));
  {const zip=fflate.zipSync({'a.gpx':enc(g1+' '.repeat(60000)),'b.gpx':enc(g1+' '.repeat(60000)),'c.gpx':enc(g1+' '.repeat(60000))});
   const ok=await Parse.any('x.zip',zip,{entpackt:300000});A.strictEqual(ok.length,6);
   const z=await zeit(()=>Parse.any('x.zip',zip,{entpackt:100000}));A.ok(z.err&&z.err.grenze&&/entpackt größer als 98 KB/.test(z.err.message),'ZIP-Summe: '+(z.err&&z.err.message));}
  {const zip=fflate.zipSync({'a.gpx.gz':gz60,'b.gpx.gz':gz60,'c.gpx.gz':gz60});A.strictEqual((await Parse.any('x.zip',zip,{entpackt:300000})).length,6);
   const z=await zeit(()=>Parse.any('x.zip',zip,{entpackt:100000}));A.ok(z.err&&z.err.grenze,'GZ in ZIP: Summe zählt');}
  {const inner=fflate.zipSync({'i.gpx':enc(g1+' '.repeat(60000))}),zip=fflate.zipSync({'1.zip':inner});   // ZIP in ZIP wird nicht ausgepackt (nur .gpx/.tcx/.fit), also harmlos
   A.strictEqual((await Parse.any('x.zip',zip,{entpackt:100000})).length,0);}
  {const zip=fflate.zipSync({'a.gpx':new Uint8Array(5000000)}),v=new DataView(zip.buffer,zip.byteOffset,zip.byteLength);let i=zip.length-22;while(v.getUint32(i,true)!==0x06054b50)i--;
   v.setUint32(v.getUint32(i+16,true)+24,10,true);   // Zentralverzeichnis behauptet 10 Byte
   const r=fflate.unzipSync(zip);A.ok(r['a.gpx'].length<=10,'fflate schneidet bei zu kleiner Angabe ab ('+r['a.gpx'].length+')');}
  {const bombe=fflate.zipSync({'b.gpx':new Uint8Array(210*1024*1024)});const z=await zeit(()=>Parse.any('b.zip',bombe));A.ok(z.err&&z.err.grenze&&/entpackt größer als 200 MB/.test(z.err.message),'ZIP-Bombe 210 MB: '+(z.err&&z.err.message));console.log('ZIP-Bombe 210 MB abgelehnt nach',z.ms,'ms, zip',bombe.length,'Byte');}
  // normale ZIP unverändert (wie oben, nur mit .tcx und Unterordner)
  A.strictEqual((await Parse.any('x.zip',fflate.zipSync({'o/a.gpx':enc(g1),'o/b.txt':enc('x')}))).length,2);

 // 2.57.2 (Sicherheitsprüfung TD): Parser-Härtung – NaN/Unendlich/Bereich, Punkte-Grenze, lineare Laufzeit aller GPX-Leser (auch calc-*), strenge Wanderführer-Datei
 {
  const J=__dirname+'/../android/app/src/main/assets/www/js/';
  const Gs=require(J+'calc-gleitschirm.js'),Sk=require(J+'calc-ski.js'),Wa=require(J+'calc-wander.js'),Fu=require(J+'calc-fuehrer.js'),FD=require(J+'calc-fuehrer-datei.js');
  const gp=x=>'<gpx><trk><trkseg>'+x+'</trkseg></trk></gpx>';
  // Parse.num: nur endliche Zahlen
  A.strictEqual(Parse.num('Infinity'),null);A.strictEqual(Parse.num('-Infinity'),null);A.strictEqual(Parse.num('1e999'),null);A.strictEqual(Parse.num('nan'),null);A.strictEqual(Parse.num(undefined),null);A.strictEqual(Parse.num('12.5'),12.5);
  A.ok(Parse.koord(48,11)&&Parse.koord(-90,180)&&!Parse.koord(91,0)&&!Parse.koord(0,181)&&!Parse.koord(NaN,0)&&!Parse.koord(Infinity,0)&&!Parse.koord(null,0)&&!Parse.koord('48','11'));
  A.strictEqual(Parse.hoehe(1200),1200);A.strictEqual(Parse.hoehe(-500),-500);A.strictEqual(Parse.hoehe(1e9),null);A.strictEqual(Parse.hoehe(Infinity),null);A.strictEqual(Parse.hoehe(NaN),null);A.strictEqual(Parse.hoehe(null),null);
  A.strictEqual(Parse.zeit(1714903200000),1714903200000);A.strictEqual(Parse.zeit(8.64e15),null);A.strictEqual(Parse.zeit(-1),null);A.strictEqual(Parse.zeit(NaN),null);A.strictEqual(Parse.zeit(null),null);
  // GPX: ungültige Koordinaten werden verworfen, Höhe/Zeit nur plausibel
  {const r=Parse.gpx(gp('<trkpt lat="Infinity" lon="1"/><trkpt lat="nan" lon="2"></trkpt><trkpt lat="48" lon="1e999"/><trkpt lat="95" lon="2"/><trkpt lat="48" lon="11"><ele>Infinity</ele><time>+275760-09-13T00:00:00Z</time></trkpt><trkpt lat="48.5" lon="11"><ele>9999999</ele></trkpt><trkpt lat="48.6" lon="11.1"><ele>1200.5</ele><time>2024-05-05T10:00:00Z</time></trkpt>'))[0].pts;
   A.strictEqual(r.length,3);A.ok(r.every(p=>isFinite(p.lat)&&isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180));A.strictEqual(r[0].ele,null);A.strictEqual(r[0].t,null);A.strictEqual(r[1].ele,null);A.strictEqual(r[2].ele,1200.5);A.strictEqual(r[2].t,1714903200000);}
  // TCX und KML ebenso
  {const t=Parse.tcx('<TrainingCenterDatabase><Activities><Activity Sport="Biking"><Lap><Track><Trackpoint><Time>2024-05-05T10:00:00Z</Time><Position><LatitudeDegrees>Infinity</LatitudeDegrees><LongitudeDegrees>11</LongitudeDegrees></Position></Trackpoint><Trackpoint><Time>2024-05-05T10:00:01Z</Time><Position><LatitudeDegrees>48</LatitudeDegrees><LongitudeDegrees>11</LongitudeDegrees></Position><AltitudeMeters>1e999</AltitudeMeters></Trackpoint></Track></Lap></Activity></Activities></TrainingCenterDatabase>');
   A.strictEqual(t[0].pts.length,1);A.strictEqual(t[0].pts[0].ele,null);}
  {const k=Parse.kml('<kml><coordinates>11,48,1e999 nan,48 11,Infinity 12,49,300 13,95</coordinates></kml>')[0].pts;A.strictEqual(k.length,2);A.strictEqual(k[0].ele,null);A.strictEqual(k[1].ele,300);}
  // Punkte-Grenze (Parse.LIMIT.punkte): Abbruch mit deutscher Meldung
  {const alt=Parse.LIMIT.punkte;Parse.LIMIT.punkte=5;const viele=gp('<trkpt lat="48" lon="11"/>'.repeat(20));
   A.throws(()=>Parse.gpx(viele),e=>e.grenze===true&&/Punkte/.test(e.message));A.strictEqual(Parse.gpx(gp('<trkpt lat="48" lon="11"/>'.repeat(5)))[0].pts.length,5);Parse.LIMIT.punkte=alt;A.strictEqual(alt,1000000);}
  // Laufzeit: viele „<trkpt“ ohne Schluss-Tag (früher quadratisch, 1,8 MB ≈ 44 s) – jeder Leser unter 1,5 s, alle liefern ohne Absturz
  {const bad='<gpx><trk><trkseg>'+'<trkpt lat="1" lon="2">'.repeat(80000)+'</trkseg></trk></gpx>',bad2='<gpx>'+'<trk '.repeat(60000)+'<metadata '.repeat(60000)+'<wpt '.repeat(60000)+'</gpx>';
   const zeitMs=f=>{const t0=Date.now();let e=null;try{f();}catch(x){e=x;}return [Date.now()-t0,e];};
   for (const [n,f] of [['Parse.gpx',()=>Parse.gpx(bad)],['GsRechnung.parseGpx',()=>Gs.parseGpx(bad)],['SkiRechnung.parseGpx',()=>Sk.parseGpx(bad)],['WanderRechnung.parseGpx',()=>Wa.parseGpx(bad)],['Fuehrer.lies',()=>Fu.lies(bad,'a.gpx')],['Fuehrer.lies (viele <trk/<metadata/<wpt)',()=>Fu.lies(bad2,'a.gpx')]]) {
     const [ms,e]=zeitMs(f);A.ok(ms<1500,n+' braucht '+ms+' ms (Eingabe '+(bad.length>>10)+' KB)');if (e&&!/keine Streckenpunkte/.test(e.message)) throw e; }}
  // calc-Leser: gleiche Treffer wie früher bei normalen Dateien, NaN/Unendlich/Bereich verworfen
  {const ok=gp('<trkpt lat="47" lon="11"><ele>500</ele><time>2024-05-05T10:00:00Z</time></trkpt><trkpt lat="47.001" lon="11"/><trkpt lat="47.002" lon="11.001"><ele>1e999</ele><time>2024-05-05T10:00:10Z</time></trkpt><trkpt lat="1e999" lon="1"><time>2024-05-05T10:00:20Z</time></trkpt><trkpt lat="95" lon="1"><time>2024-05-05T10:00:30Z</time></trkpt><trkpt lat="47.003" lon="11.002"><ele>510</ele><time>2024-05-05T10:00:40Z</time></trkpt>');
   for (const [n,P] of [['Gs',Gs],['Sk',Sk],['Wa',Wa]]) {const r=P.parseGpx(ok);A.strictEqual(r.punkte,6,n+' punkte');A.strictEqual(r.ohneZeit,1,n+' ohneZeit');A.ok(r.fixes.every(f=>Number.isFinite(f.lat)&&Number.isFinite(f.lon)&&Math.abs(f.lat)<=90&&(f.alt==null||Number.isFinite(f.alt))),n+' endlich');A.strictEqual(r.fixes.length,3,n+' Fixes');A.strictEqual(r.fixes[1].alt,500,n+' Höhe 1e999 zählt als fehlend (letzte bekannte)');}}
  // Fuehrer.lies: normale Datei, Titel aus Metadaten, Routenpunkte, Höhe nur plausibel
  {const g='<gpx><metadata><name>Mein Weg</name></metadata><trk><name>T</name><trkseg><trkpt lat="48" lon="11"><ele>500</ele></trkpt><rtept lat="48.1" lon="11.1"/><trkpt lat="48.2" lon="11.2"><ele>1e999</ele></trkpt><trkpt lat="91" lon="1"/></trkseg></trk></gpx>';
   const r=Fu.lies(g,'x.gpx');A.strictEqual(r.titel,'Mein Weg');A.strictEqual(r.pts.length,3);A.strictEqual(r.pts[0].ele,500);A.strictEqual(r.pts[2].ele,null);}
  // Wanderführer-Datei von außen: Texte/NaN/Unendlich in der gepackten Strecke ergeben keine Punkte; zu viele Punkte werden abgelehnt
  A.deepStrictEqual(Fu.entpacke({la:[1,'a'],lo:[1,2]}),[]);A.deepStrictEqual(Fu.entpacke({la:[1,null],lo:[1,2]}),[]);A.deepStrictEqual(Fu.entpacke({la:[1,Infinity],lo:[1,2]}),[]);A.deepStrictEqual(Fu.entpacke({la:[1,2],lo:[1]}),[]);
  A.strictEqual(Fu.entpacke({la:[4800000,10,10],lo:[1100000,10,10]}).length,3);A.strictEqual(Fu.entpacke({la:[4800000,10],lo:[1100000,10],e:['x',1]})[0].ele,null);A.strictEqual(Fu.entpacke({la:[4800000,10],lo:[1100000,10],e:[500,1]})[0].ele,500);
  {const gross=new Array(2000001).fill(1);A.deepStrictEqual(Fu.entpacke({la:gross,lo:gross}),[]);}
  {const pk=Fu.packe([{lat:48,lon:11,ele:500},{lat:48.001,lon:11.001,ele:510},{lat:48.002,lon:11.002,ele:520}]);
   const dat=JSON.stringify({format:'tourentagebuch-wanderfuehrer',version:1,buecher:[{id:'b1',name:'Buch',touren:[{title:'Gut',km:1,pts:pk},{title:'Text-Punkte',km:1,pts:{la:['x','y','z'],lo:[1,2,3]}},{title:'NaN',km:1,pts:{la:[4800000,null,1],lo:[1100000,1,1]}}]}]});
   const r=FD.lies(dat);A.strictEqual(r.buecher[0].touren.length,1);A.strictEqual(r.buecher[0].touren[0].title,'Gut');A.strictEqual(r.defekt,2);}
 }
 }
 console.log('OK');
})();
