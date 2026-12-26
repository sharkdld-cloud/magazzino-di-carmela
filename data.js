(function(root){
const P=(id,name,cost,detail,sale,qty,internal,ean,group)=>({id,name,cost,detail,sale,qty,internal:internal||'',ean:ean||'',group:group||'Prodotti'});
const PRODUCTS=[
P('adibrill-floreale','Adibrill Floreale',745,1490,1100,3,'AHC21','8056666292176'),
P('adibrill-golden-sugar','Adibrill Golden Sugar',795,1595,1100,0,'AHC23',''),
P('adibrill-vaniglia-cannella','Adibrill Vaniglia e Cannella',745,1300,1100,0,'AHC22',''),
P('adibrill-white-milk','Adibrill White Milk',795,1595,1100,1,'AHC24','8056666292220'),
P('ammorbidente','Ammorbidente Ametista Teraphy',691,1380,1100,1,'HC17','8056666290653'),
P('brillantante','Brillantante Stoviglie e Bicchieri',745,1490,1100,1,'HC18','8056666290752'),
P('essenza-hipnotic','Essenza Ambiente Hipnotic',691,1380,1100,1,'HC05','8056666290042'),
P('essenza-ocra','Essenza Ambiente Ocra',691,1380,1100,0,'HC20','8056666290950'),
P('essenza-malyka','Essenza Ambiente Malyka',691,1380,1100,1,'HC13','8056666290615'),
P('forno-grill','Forno e Grill',745,1490,1100,3,'HC07','8056666290066'),
P('gel-bagno','Gel Bagno',691,1380,1100,4,'HC08','8056666290073'),
P('igienizzante-multiuso','Igienizzante Multiuso',691,1380,1100,0,'HC15',''),
P('inox','Inox Anti Calk',691,1380,1100,2,'HC10','8056666290097'),
P('lavapavimenti','Lavapavimenti Ammoniaca',691,1380,1100,2,'HC06','8056666290059'),
P('lavastoviglie','Lavastoviglie Liquido Concentrato',745,1490,1100,1,'HC19','8056666290745'),
P('lavatrice-active','Lavatrice Active con Bicarbonato',691,1380,1100,1,'HC14','8056666290622'),
P('legnovivo','Legnovivo',745,1490,1100,2,'HC12','8056666290608'),
P('panno-microfibra','Panno in Micro Fibra',120,1380,1100,0,'HC28','','Accessori'),
P('piatti-carboni','Piatti Splendenti ai Carboni Attivi',691,1380,1100,0,'HC16',''),
P('polvere-magica','Polvere Magica',930,1860,1800,1,'1AHC26','8056666290516'),
P('senza-macchia','Senza Macchia',691,1380,1100,3,'HC09','8056666290080'),
P('sgrassatore','Sgrassatore agli Agrumi',691,1380,1100,2,'HC03','8056666290028'),
P('spruzzino','Spruzzino',126,126,0,11,'HC02','','Accessori'),
P('vetri-splendenti','Vetri Splendenti',691,1380,1100,2,'HC11','8056666290103'),
P('wc-gel','WC Gel Disincrostante',691,1380,1100,3,'HC04','8056666290035'),
P('misurino-50-ml','Misurino 50 ml',76,0,0,0,'HC00','','Accessori'),
P('tappo-salvagoccia','Tappo Salvagoccia',76,0,0,0,'HC01','','Accessori'),
P('adibrill-solar','Adibrill Solar',795,null,null,0,'AHC25',''),
P('pack3-vaniglia','PACK 3 Adibrill Vaniglia e Cannella',1490,null,null,0,'1AHC22TRIS','','Pacchi'),
P('pack-bath','PACK Bath',5195,null,null,0,'PKBATH','','Pacchi'),
P('pack-bucato','PACK Bucato',2250,null,null,0,'PKBUC','','Pacchi'),
P('pack-daily','PACK Daily',5800,null,null,0,'PKDAILY','','Pacchi'),
P('pack-daily-2','PACK Daily 2',6300,null,null,0,'PKDAILY2','','Pacchi'),
P('pack-everyday','PACK Everyday',5400,null,null,0,'PKEVERY','','Pacchi'),
P('pack-home','PACK Home',5600,null,null,0,'PKHOME','','Pacchi'),
P('pack-home-2','PACK Home 2',7200,null,null,0,'PKHOME2','','Pacchi'),
P('pack-home-3','PACK Home 3',9100,null,null,0,'PKHOME3','','Pacchi'),
P('pack-kitchen','PACK Kitchen',5795,null,null,0,'PKKITCHEN','','Pacchi'),
P('pack-lavastoviglie','PACK Lavastoviglie',1995,null,null,0,'PKLAVAST','','Pacchi'),
P('pack-washing','PACK Washing',6500,null,null,0,'PKWASH','','Pacchi')
];
const INITIAL={version:1,products:PRODUCTS,incassato:0,guadagnato:0,spesoNuoviCarichi:0,valoreIniziale:25763,promoPieces:5,promoPrice:5000,lastMessage:'',updatedAt:null};
root.CARMELA_DATA={PRODUCTS,INITIAL};
if(typeof module!=='undefined')module.exports=root.CARMELA_DATA;
})(typeof window!=='undefined'?window:globalThis);
