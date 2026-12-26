(function(root){
const clone=x=>JSON.parse(JSON.stringify(x));
const normCode=s=>String(s||'').toUpperCase().replace(/[\s-]+/g,'');
const normName=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
function parseMoney(v){
 if(v===null||v===undefined)return{ok:false,error:'Scrivi il prezzo.'};
 const s=String(v).trim().replace(/\s/g,'').replace('€','');
 if(!s)return{ok:false,error:'Scrivi il prezzo.'};
 if(s.startsWith('-'))return{ok:false,error:'Il prezzo non può essere sotto zero.'};
 if(!/^\d+(?:[,.]\d{1,2})?$/.test(s))return{ok:false,error:'Scrivi un prezzo come 10,50.'};
 const cents=Math.round(parseFloat(s.replace(',','.'))*100);
 if(!Number.isSafeInteger(cents)||cents>99999999)return{ok:false,error:'Prezzo troppo grande: controllalo.'};
 return{ok:true,cents,warning:cents>50000?'Prezzo molto alto: controllalo prima di confermare.':''};
}
function parseQty(v,max){
 const s=String(v??'').trim();
 if(!/^\d+$/.test(s))return{ok:false,error:'Scrivi quanti pezzi, senza virgola.'};
 const n=Number(s);
 if(n<1)return{ok:false,error:'Deve esserci almeno 1 pezzo.'};
 if(n>9999)return{ok:false,error:'Quantità troppo grande: controllala.'};
 if(max!==undefined&&n>max)return{ok:false,error:`Ce ne sono solo ${max}.`};
 return{ok:true,n,warning:n>500?'Quantità molto grande: controllala prima di confermare.':''};
}
function totals(state){
 const ps=state.products;
 return{
  pieces:ps.reduce((a,p)=>a+p.qty,0),
  types:ps.filter(p=>p.qty>0).length,
  costValue:ps.reduce((a,p)=>a+p.cost*p.qty,0),
  detailValue:ps.reduce((a,p)=>a+(p.detail||0)*p.qty,0),
  saleValue:ps.reduce((a,p)=>a+(p.sale||0)*p.qty,0),
  potential:ps.reduce((a,p)=>a+((p.sale||0)-p.cost)*p.qty,0)
 };
}
function findByCode(state,code){
 const c=normCode(code); if(!c)return null;
 return state.products.find(p=>normCode(p.ean)===c||normCode(p.internal)===c)||null;
}
function selectionCost(state,sel){
 return Object.entries(sel).reduce((a,[id,q])=>{const p=state.products.find(x=>x.id===id);return a+(p?p.cost*q:0)},0);
}
function validateSelection(state,sel,exact){
 if(!sel||typeof sel!=='object'||Array.isArray(sel))return{ok:false,error:'Scegli almeno un prodotto.'};
 for(const[id,q]of Object.entries(sel)){if(!Number.isInteger(q)||q<0)return{ok:false,error:'Quantità non giusta.'};if(q>0&&!state.products.find(x=>x.id===id))return{ok:false,error:'Prodotto non trovato.'}}
 const entries=Object.entries(sel).filter(([,q])=>q>0);
 if(!entries.length)return{ok:false,error:'Scegli almeno un prodotto.'};
 let pieces=0;
 for(const[id,q]of entries){
  const p=state.products.find(x=>x.id===id);
  if(!p)return{ok:false,error:'Prodotto non trovato.'};
  if(!Number.isInteger(q)||q<1)return{ok:false,error:'Quantità non giusta.'};
  if(q>p.qty)return{ok:false,error:`Hai solo ${p.qty} ${p.name}. Non posso venderne ${q}.`};
  pieces+=q;
 }
 if(exact&&pieces!==exact)return{ok:false,error:pieces<exact?`Scegli ancora ${exact-pieces} ${exact-pieces===1?'prodotto':'prodotti'}.`:`Sono ${pieces}: per la Promo devono essere ${exact}.`,pieces};
 return{ok:true,pieces,cost:selectionCost(state,sel)};
}
function applyLoad(state,id,qty,salePrice,opts={}){
 const next=clone(state),p=next.products.find(x=>x.id===id);
 if(!p)return{ok:false,error:'Prodotto non trovato.'};
 const v=parseQty(qty);if(!v.ok)return v;
 if(salePrice!==undefined&&salePrice!==null){const m=parseMoney(salePrice);if(!m.ok)return m;if(m.cents===0&&!opts.allowZero)return{ok:false,error:'Prezzo di vendita zero: è un regalo?',needsZeroConfirm:true};p.sale=m.cents;if(p.detail===null||p.detail===undefined)p.detail=m.cents;}
 p.qty+=v.n;next.spesoNuoviCarichi+=p.cost*v.n;
 return{ok:true,state:next,product:p};
}
function entriesGift(state,sel){const entries=Object.entries(sel||{}).filter(([,q])=>q>0);return entries.length>0&&entries.every(([id])=>{const p=state.products.find(x=>x.id===id);return p&&p.sale===0})}
function ensureCatalog(state,catalog){
 if(!state||!Array.isArray(state.products)||!Array.isArray(catalog))return state;
 const next=clone(state);
 for(const item of catalog){
  const existing=next.products.find(p=>p.id===item.id);
  if(existing){if(item.group==='Accessori'&&(!existing.group||existing.group==='Prodotti'))existing.group='Accessori';continue}
  if(!['misurino-50-ml','tappo-salvagoccia'].includes(item.id))continue;
  if(item.internal&&findByCode(next,item.internal))continue;
  next.products.push(clone(item));
 }
 return next;
}
function applySale(state,sel,totalCents,opts={}){
 const v=validateSelection(state,sel,opts.exact);if(!v.ok)return v;
 if(!Number.isInteger(totalCents)||totalCents<0)return{ok:false,error:'Prezzo non giusto.'};
 const gift=totalCents===0&&entriesGift(state,sel);
 if(totalCents===0&&!opts.allowZero&&!gift)return{ok:false,error:'Prezzo zero: lo stai regalando?',needsZeroConfirm:true};
 const next=clone(state),finished=[];
 for(const[id,q]of Object.entries(sel)){
  if(!q)continue;const p=next.products.find(x=>x.id===id);p.qty-=q;if(p.qty===0)finished.push(p.name);
 }
 next.incassato+=totalCents;next.guadagnato+=totalCents-v.cost;
 return{ok:true,state:next,pieces:v.pieces,cost:v.cost,profit:totalCents-v.cost,finished,belowCost:totalCents<v.cost,gift};
}
function addProduct(state,input){
 const name=String(input.name||'').trim().replace(/\s+/g,' ');
 if(!name)return{ok:false,error:'Scrivi il nome del prodotto.'};if(name.length>160)return{ok:false,error:'Il nome è troppo lungo: accorcialo un po’.'};
 if(state.products.some(p=>normName(p.name)===normName(name)))return{ok:false,error:'C’è già un prodotto con questo nome. Vuoi usare quello?',duplicateName:true};
 const cost=parseMoney(input.cost);if(!cost.ok)return{ok:false,error:'Costo: '+cost.error};
 const sale=parseMoney(input.sale);if(!sale.ok)return{ok:false,error:'Prezzo di vendita: '+sale.error};
 if(sale.cents===0&&!input.allowZero)return{ok:false,error:'Prezzo di vendita zero: è un regalo?',needsZeroConfirm:true};
 const qty=parseQty(input.qty);if(!qty.ok)return qty;if(qty.warning&&!input.allowLarge)return{ok:false,error:qty.warning,needsLargeConfirm:true};
 const code=normCode(input.code);if(code.length>80)return{ok:false,error:'Questo codice è troppo lungo.'};
 if(code&&findByCode(state,code))return{ok:false,error:'Questo codice è già di un altro prodotto.',duplicateCode:true};
 const next=clone(state);
 const p={id:'prodotto-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),name,cost:cost.cents,detail:sale.cents,sale:sale.cents,qty:qty.n,internal:'',ean:code,group:'Prodotti'};
 next.products.push(p);next.spesoNuoviCarichi+=p.cost*p.qty;
 return{ok:true,state:next,product:p};
}
function linkCode(state,id,code){
 const c=normCode(code);if(!c)return{ok:false,error:'Codice non letto.'};if(c.length>80)return{ok:false,error:'Questo codice è troppo lungo.'};
 const existing=findByCode(state,c);
 if(existing&&existing.id!==id)return{ok:false,error:`Questo codice è già di ${existing.name}.`,duplicateCode:true,product:existing};
 const next=clone(state),p=next.products.find(x=>x.id===id);
 if(!p)return{ok:false,error:'Prodotto non trovato.'};
 if(normCode(p.internal)===c)return{ok:false,error:'Questo è già il codice del prodotto: non serve collegarlo.',alreadyInternal:true,product:p};
 if(p.ean&&normCode(p.ean)!==c&&!arguments[3])return{ok:false,error:`${p.name} ha già un codice collegato. Vuoi sostituirlo?`,needsReplaceConfirm:true,product:p};
 p.ean=c;return{ok:true,state:next,product:p};
}
function updateProduct(state,id,input){
 const next=clone(state),p=next.products.find(x=>x.id===id);
 if(!p)return{ok:false,error:'Prodotto non trovato.'};
 const name=String(input.name||'').trim().replace(/\s+/g,' ');
 if(!name)return{ok:false,error:'Scrivi il nome del prodotto.'};if(name.length>160)return{ok:false,error:'Il nome è troppo lungo: accorcialo un po’.'};
 if(next.products.some(x=>x.id!==id&&normName(x.name)===normName(name)))return{ok:false,error:'C’è già un prodotto con questo nome.'};
 const qty=String(input.qty).trim();if(!/^\d+$/.test(qty)||Number(qty)>9999)return{ok:false,error:'Quantità non giusta.'};
 const cost=parseMoney(input.cost);if(!cost.ok)return{ok:false,error:'Costo: '+cost.error};
 let sale=null;
 if(String(input.sale??'').trim()!==''){const m=parseMoney(input.sale);if(!m.ok)return{ok:false,error:'Prezzo di vendita: '+m.error};sale=m.cents;if(sale===0&&!input.allowZero)return{ok:false,error:'Prezzo di vendita zero: è un regalo?',needsZeroConfirm:true}}
 const code=normCode(input.code);if(code.length>80)return{ok:false,error:'Questo codice è troppo lungo.'};const existing=code?findByCode(next,code):null;
 if(existing&&existing.id!==id)return{ok:false,error:`Questo codice è già di ${existing.name}.`};
 if(code&&normCode(p.internal)===code)return{ok:false,error:'Questo è già il codice del prodotto: lascia vuoto il codice a barre o scrivi quello sulla confezione.'};
 p.name=name;p.qty=Number(qty);p.cost=cost.cents;p.sale=sale;if(sale!==null&&(p.detail===null||p.detail===undefined))p.detail=sale;p.ean=code;
 return{ok:true,state:next,product:p};
}
function removeProduct(state,id){
 const next=clone(state),i=next.products.findIndex(x=>x.id===id);
 if(i<0)return{ok:false,error:'Prodotto non trovato.'};if(next.products.length<=1)return{ok:false,error:'Deve restare almeno un prodotto nel magazzino.'};
 const removed=next.products.splice(i,1)[0];
 return{ok:true,state:next,product:removed};
}
function updatePromo(state,pieces,price){
 const q=parseQty(pieces);if(!q.ok)return q;if(q.n>99)return{ok:false,error:'La Promo può avere al massimo 99 prodotti.'};
 const m=parseMoney(price);if(!m.ok)return m;
 if(m.cents===0)return{ok:false,error:'Il prezzo della Promo non può essere zero.'};
 const next=clone(state);next.promoPieces=q.n;next.promoPrice=m.cents;
 return{ok:true,state:next};
}
function validEan13(code){const c=normCode(code);if(!/^\d{13}$/.test(c))return false;let sum=0;for(let i=0;i<12;i++)sum+=Number(c[i])*(i%2?3:1);return (10-(sum%10))%10===Number(c[12])}
function validateState(x){
 if(!x||x.version!==1||!Array.isArray(x.products)||!x.products.length||x.products.length>500)return{ok:false,error:'Questa copia non va bene.'};
 const ids=new Set(),codes=new Set();
 for(const p of x.products){
  if(!p||typeof p!=='object'||typeof p.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>160||ids.has(p.id))return{ok:false,error:'Questa copia non va bene.'};ids.add(p.id);
  if(![p.cost,p.qty].every(Number.isInteger)||p.cost<0||p.cost>99999999||p.qty<0||p.qty>99999)return{ok:false,error:'Questa copia ha quantità non giuste.'};
  if(!(p.sale===null||(Number.isInteger(p.sale)&&p.sale>=0&&p.sale<=99999999)))return{ok:false,error:'Questa copia ha prezzi non giusti.'};
  if(!(p.detail===null||p.detail===undefined||(Number.isInteger(p.detail)&&p.detail>=0&&p.detail<=99999999)))return{ok:false,error:'Questa copia ha prezzi non giusti.'};
  for(const c of[p.ean,p.internal]){if(c!==null&&c!==undefined&&typeof c!=='string')return{ok:false,error:'Questa copia ha codici non giusti.'};const n=normCode(c);if(n.length>80)return{ok:false,error:'Questa copia ha codici non giusti.'};if(n){if(codes.has(n))return{ok:false,error:'Questa copia ha codici doppi.'};codes.add(n);}}
  if(p.group!==undefined&&typeof p.group!=='string')return{ok:false,error:'Questa copia non va bene.'};
 }
 for(const k of['incassato','guadagnato','spesoNuoviCarichi','valoreIniziale'])if(!Number.isInteger(x[k])||Math.abs(x[k])>999999999)return{ok:false,error:'Questa copia ha conti non giusti.'};
 if(x.promoPieces!==undefined&&(!Number.isInteger(x.promoPieces)||x.promoPieces<1||x.promoPieces>99))return{ok:false,error:'Questa copia ha una Promo non giusta.'};
 if(x.promoPrice!==undefined&&(!Number.isInteger(x.promoPrice)||x.promoPrice<1||x.promoPrice>99999999))return{ok:false,error:'Questa copia ha una Promo non giusta.'};
 return{ok:true};
}
function canonicalState(x){
 if(!x||typeof x!=='object')return null;
 const products=Array.isArray(x.products)?x.products.map(p=>({
  id:String(p.id||''),
  name:String(p.name||'').trim().replace(/\s+/g,' '),
  cost:p.cost,
  detail:p.detail===undefined?null:p.detail,
  sale:p.sale===undefined?null:p.sale,
  qty:p.qty,
  internal:normCode(p.internal),
  ean:normCode(p.ean),
  group:String(p.group||'').trim().replace(/\s+/g,' ')
 })).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0):[];
 return{
  version:x.version,
  products,
  incassato:x.incassato||0,
  guadagnato:x.guadagnato||0,
  spesoNuoviCarichi:x.spesoNuoviCarichi||0,
  valoreIniziale:x.valoreIniziale||0,
  promoPieces:x.promoPieces===undefined?5:x.promoPieces,
  promoPrice:x.promoPrice===undefined?5000:x.promoPrice
 };
}
function sameState(a,b){
 const ca=canonicalState(a),cb=canonicalState(b);
 return !!ca&&!!cb&&JSON.stringify(ca)===JSON.stringify(cb);
}

const NON_PRODUCT=/(sconto|trasporto|spedizione|reso|totale|iva|imponibile|pagamento|acconto|saldo)/;
function b64urlDecode(str){
 let b=String(str).replace(/-/g,'+').replace(/_/g,'/');
 while(b.length%4)b+='=';
 let bin;
 if(typeof atob!=='undefined')bin=atob(b);
 else bin=Buffer.from(b,'base64').toString('binary');
 const bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));
 return new TextDecoder().decode(bytes);
}
function b64urlEncode(str){
 const bytes=new TextEncoder().encode(str);let bin='';
 bytes.forEach(c=>bin+=String.fromCharCode(c));
 const b=typeof btoa!=='undefined'?btoa(bin):Buffer.from(bin,'binary').toString('base64');
 return b.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function encodeLoadPayload(payload){return 'MC13.'+b64urlEncode(JSON.stringify(payload))}
function resolveProduct(state,key){
 const k=String(key||'').trim();if(!k)return null;
 return state.products.find(p=>p.id===k)||findByCode(state,k)||state.products.find(p=>normName(p.name)===normName(k))||null;
}
function parseLoadPayload(input,state){
 let text=String(input||'').trim();
 if(!text)return{ok:false,error:'Incolla il codice di carico.'};
 if(text.length>6000)return{ok:false,error:'Questo codice è troppo lungo: non lo uso.'};
 const link=text.match(/[#?&]carico=([A-Za-z0-9._-]+)/);if(link)text=link[1];
 const m=text.match(/MC13\.([A-Za-z0-9_-]+)/);if(m)text=m[1];
 let data;
 try{data=JSON.parse(b64urlDecode(text))}catch(e){return{ok:false,error:'Questo codice di carico non si legge. Chiedi un codice nuovo.'}}
 if(!data||typeof data!=='object'||Array.isArray(data)||data.v!==1||!['prodotti','fattura'].includes(data.k)||!Array.isArray(data.r)||data.r.length>100)return{ok:false,error:'Questo codice di carico non va bene. Chiedi un codice nuovo.'};
 if(data.d!==undefined&&(!Array.isArray(data.d)||data.d.length>50))return{ok:false,error:'Questo codice di carico non va bene.'};
 const rowsById=new Map(),dubbi=[];
 const addDubbio=(name,qty,reason)=>dubbi.push({name:String(name||'Prodotto da chiarire').slice(0,120),qty:Number.isInteger(qty)?qty:0,reason:reason||'Da chiarire: non viene caricato.'});
 for(const row of data.r){
  if(!Array.isArray(row)||row.length<2||row.length>4)return{ok:false,error:'Una riga del carico non va bene. Chiedi un codice nuovo.'};
  const[key,qty,costRaw,flag]=row;
  if(typeof key!=='string'||!key.trim()||key.length>160)return{ok:false,error:'Una riga del carico non va bene.'};
  if(!Number.isInteger(qty)||qty<1||qty>999)return{ok:false,error:'Una quantità del carico non va bene: deve essere da 1 a 999.'};
  let cost=null;
  if(costRaw!==undefined&&costRaw!==null&&costRaw!==''){
   if(typeof costRaw==='number'){
    if(!Number.isFinite(costRaw)||costRaw<0||costRaw>9999.99)return{ok:false,error:'Un costo del carico non va bene.'};
    cost=Math.round(costRaw*100);
   }else{
    const pm=parseMoney(costRaw);if(!pm.ok||pm.cents>999999)return{ok:false,error:'Un costo del carico non va bene.'};cost=pm.cents;
   }
  }
  if(flag!==undefined&&flag!==null&&flag!==''&&flag!=='?')return{ok:false,error:'Una riga del carico non va bene.'};
  const cleanKey=key.trim();
  if(flag==='?'||cleanKey.startsWith('?')){addDubbio(cleanKey.replace(/^\?\s*/,''),qty);continue}
  if(NON_PRODUCT.test(normName(cleanKey))){addDubbio(cleanKey,qty,'Non è un prodotto: non viene caricato.');continue}
  const prod=resolveProduct(state,cleanKey);
  if(!prod){addDubbio(cleanKey,qty,'Non è nel catalogo: non viene caricato finché non lo chiarisci.');continue}
  const unitCost=cost===null?prod.cost:cost;
  const existing=rowsById.get(prod.id);
  if(existing){existing.qty+=qty;existing.spesa+=unitCost*qty;existing.costFromPayload=existing.costFromPayload||cost!==null}
  else rowsById.set(prod.id,{id:prod.id,name:prod.name,qty,spesa:unitCost*qty,costFromPayload:cost!==null,saleMissing:prod.sale===null});
 }
 for(const row of(data.d||[])){
  if(!Array.isArray(row)||row.length<1||row.length>2||typeof row[0]!=='string'||row[0].length>160)return{ok:false,error:'Una riga da chiarire non va bene.'};
  const q=row[1]===undefined?0:row[1];
  if(!Number.isInteger(q)||q<0||q>999)return{ok:false,error:'Una quantità da chiarire non va bene.'};
  addDubbio(row[0],q);
 }
 const rows=[...rowsById.values()];
 const pieces=rows.reduce((a,r)=>a+r.qty,0),spesa=rows.reduce((a,r)=>a+r.spesa,0);
 if(pieces>9999)return{ok:false,error:'Questo carico è troppo grande: controllalo.'};
 if(!rows.length&&!dubbi.length)return{ok:false,error:'Questo codice non contiene prodotti da caricare.'};
 return{ok:true,kind:data.k,rows,dubbi,pieces,spesa};
}
function applyLoadBatch(state,rows){
 if(!Array.isArray(rows)||!rows.length)return{ok:false,error:'Nessun prodotto da caricare.'};
 const next=clone(state);let pieces=0,spesa=0;
 for(const row of rows){
  const p=next.products.find(x=>x.id===row.id);
  if(!p)return{ok:false,error:'Prodotto non trovato.'};
  if(!Number.isInteger(row.qty)||row.qty<1||row.qty>9999)return{ok:false,error:'Quantità non giusta.'};
  if(!Number.isInteger(row.spesa)||row.spesa<0||row.spesa>99999999)return{ok:false,error:'Spesa non giusta.'};
  p.qty+=row.qty;pieces+=row.qty;spesa+=row.spesa;
 }
 next.spesoNuoviCarichi+=spesa;
 return{ok:true,state:next,pieces,spesa};
}

const api={clone,ensureCatalog,entriesGift,normCode,normName,parseMoney,parseQty,totals,findByCode,selectionCost,validateSelection,applyLoad,applySale,addProduct,linkCode,updateProduct,removeProduct,updatePromo,validEan13,validateState,canonicalState,sameState,encodeLoadPayload,parseLoadPayload,applyLoadBatch,resolveProduct};
root.CARMELA_LOGIC=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
