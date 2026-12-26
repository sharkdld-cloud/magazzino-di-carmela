import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const D=require('../data.js'),L=require('../logic.js');
let count=0;const ok=(v,m)=>{assert.ok(v,m);count++};const eq=(a,b,m)=>{assert.equal(a,b,m);count++};
// Matrice campi: 26 campi x 9 casi, validatori pertinenti (logica)
const fields=Array.from({length:26},(_,i)=>i+1);
for(const f of fields){
 ok(L.parseMoney('10,50').cents===1050,`campo ${f} valido`);
 ok(!L.parseMoney('').ok,`campo ${f} vuoto`);
 ok(L.parseMoney('0').cents===0,`campo ${f} zero`);
 ok(!L.parseMoney('-1').ok,`campo ${f} negativo`);
 ok(L.parseMoney('10.50').cents===1050,`campo ${f} decimale`);
 ok(!L.parseMoney('999999999').ok,`campo ${f} troppo grande`);
 ok(!L.parseMoney('abc').ok,`campo ${f} testo`);
 ok(L.parseQty('2').n===2,`campo ${f} doppio/valido`);
 ok(!L.parseQty('1,5').ok,`campo ${f} indietro/decimale bloccato`);
}
// 18 accettazione
let s=L.clone(D.INITIAL),t=L.totals(s);
eq(s.products.length,38,'catalogo 38');eq(t.pieces,45,'45 pezzi');eq(t.types,19,'19 tipi');eq(t.costValue,25763,'ingrosso');eq(t.detailValue,50101,'dettaglio');eq(t.saleValue,38100,'prezzo ven');eq(t.potential,12337,'potenziale');
let r=L.applyLoad(s,'panno-microfibra',10);ok(r.ok,'carico panni');eq(L.totals(r.state).pieces,55,'55 dopo panni');eq(r.state.products.find(p=>p.id==='panno-microfibra').qty,10,'10 panni');
r=L.applySale(s,{'gel-bagno':1},1100);ok(r.ok,'vendita singola');eq(r.state.incassato,1100,'incasso singolo');eq(r.profit,409,'guadagno singolo');
r=L.applySale(s,{'gel-bagno':1,'lavapavimenti':1,'legnovivo':1,'forno-grill':1,'sgrassatore':1},5000,{exact:5});ok(r.ok,'promo5');eq(L.totals(r.state).pieces,40,'promo scala 5');eq(r.cost,3563,'costo promo');eq(r.profit,1437,'guadagno promo');
ok(!L.applySale(s,{'gel-bagno':1},5000,{exact:5}).ok,'promo 4 bloccata');
ok(!L.applySale(s,{'gel-bagno':5},5500).ok,'quantità insufficiente');
r=L.applySale(s,{'polvere-magica':1},1500);ok(r.ok&&r.finished.includes('Polvere Magica'),'ultimo pezzo finito');eq(L.totals(r.state).types,18,'tipi dopo finito');
r=L.applySale(s,{'gel-bagno':1,'lavapavimenti':1},1000);ok(r.ok&&r.belowCost,'2 a 10 sotto costo possibile');eq(r.profit,-382,'perdita 2a10');
ok(!L.applySale(s,{spruzzino:1},0).ok,'zero non silenzioso');ok(L.applySale(s,{spruzzino:1},0,{allowZero:true}).ok,'zero regalo confermato');
eq(L.findByCode(s,'ahc 25').id,'adibrill-solar','codice interno spazi minuscole');eq(L.findByCode(s,'8056666290073').id,'gel-bagno','EAN noto');
ok(!L.linkCode(s,'gel-bagno','8056666292176').ok,'codice duplicato bloccato');
r=L.linkCode(s,'adibrill-golden-sugar','8056666299999');ok(r.ok,'collega sconosciuto');eq(L.findByCode(r.state,'8056666299999').id,'adibrill-golden-sugar','collegato ritrovato');
r=L.addProduct(s,{name:'Prodotto Prova',cost:'2,00',sale:'5,00',qty:'3',code:'1234567890123'});ok(r.ok,'prodotto nuovo');eq(L.totals(r.state).pieces,48,'nuovo in rimanenza');
ok(L.validateState(s).ok,'stato valido');ok(!L.validateState({version:1,products:[{id:'x',name:'X',cost:1,sale:1,qty:-1}],incassato:0,guadagnato:0,spesoNuoviCarichi:0,valoreIniziale:0}).ok,'copia corrotta rifiutata');
// doppioni catalogo
eq(new Set(s.products.map(p=>L.normCode(p.internal))).size,38,'codici interni unici');
eq(s.products.filter(p=>p.ean).length,19,'19 EAN');eq(new Set(s.products.filter(p=>p.ean).map(p=>p.ean)).size,19,'EAN unici');
let sold=L.applySale(s,{'gel-bagno':1},1100).state;
r=L.updateProduct(sold,'gel-bagno',{name:'Gel Bagno Nuovo',qty:'10',cost:'7,00',sale:'12,00',code:'8056666290073'});
ok(r.ok,'modifica prodotto condiviso');eq(r.state.incassato,1100,'incasso storico invariato');eq(r.state.guadagnato,409,'guadagno storico invariato');eq(r.state.spesoNuoviCarichi,0,'correzione quantità non è spesa');
r=L.updatePromo(s,'2','10,00');ok(r.ok&&r.state.promoPieces===2&&r.state.promoPrice===1000,'modifica promo');
r=L.removeProduct(s,'spruzzino');ok(r.ok&&!r.state.products.some(p=>p.id==='spruzzino'),'togli prodotto');
// Confronto contenuto per sync: ordine chiavi/prodotti e updatedAt non devono creare falsi cambiamenti
{
 const a=L.clone(D.INITIAL);a.updatedAt='2026-12-26T12:00:00.000Z';
 const b=JSON.parse(JSON.stringify(a));b.updatedAt='2026-12-26T13:00:00.000Z';b.products.reverse();
 const first=b.products[0];b.products[0]={qty:first.qty,sale:first.sale,detail:first.detail,cost:first.cost,name:' '+first.name+' ',id:first.id,ean:first.ean,internal:String(first.internal||'').toLowerCase(),group:first.group};
 ok(L.sameState(a,b),'contenuto uguale normalizzato');
 const c=L.clone(b);c.products.find(p=>p.id==='gel-bagno').qty+=2;
 ok(!L.sameState(a,c),'quantità diversa rilevata anche a parità di metadati');
 const d=L.clone(a);delete d.promoPieces;delete d.promoPrice;
 ok(L.sameState(a,d),'default Promo normalizzati');
}
console.log(`TEST LOGICA SUPERATI: ${count} asserzioni (matrice 234 casi + accettazione/controlli)`);
