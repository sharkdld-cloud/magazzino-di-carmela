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
function applySale(state,sel,totalCents,opts={}){
 const v=validateSelection(state,sel,opts.exact);if(!v.ok)return v;
 if(!Number.isInteger(totalCents)||totalCents<0)return{ok:false,error:'Prezzo non giusto.'};
 if(totalCents===0&&!opts.allowZero)return{ok:false,error:'Prezzo zero: lo stai regalando?',needsZeroConfirm:true};
 const next=clone(state),finished=[];
 for(const[id,q]of Object.entries(sel)){
  if(!q)continue;const p=next.products.find(x=>x.id===id);p.qty-=q;if(p.qty===0)finished.push(p.name);
 }
 next.incassato+=totalCents;next.guadagnato+=totalCents-v.cost;
 return{ok:true,state:next,pieces:v.pieces,cost:v.cost,profit:totalCents-v.cost,finished,belowCost:totalCents<v.cost};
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
const api={clone,normCode,normName,parseMoney,parseQty,totals,findByCode,selectionCost,validateSelection,applyLoad,applySale,addProduct,linkCode,updateProduct,removeProduct,updatePromo,validEan13,validateState,canonicalState,sameState};
root.CARMELA_LOGIC=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
