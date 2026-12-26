# Magazzino di Carmela

App installabile per Domenico e Carmela: Carica, Venduto, Rimanenza e Promo.

## Uso normale
- Tocca **Carica** quando arrivano prodotti.
- Tocca **Venduto** quando vendi.
- Tocca **Rimanenza** per vedere cosa resta e i conti.
- Tocca **Promo** per vendere i prodotti dell’offerta.
- In **Carica** e **Venduto**, inquadra il codice sul retro e aspetta un attimo: l’app lo riconosce da sola. Se non lo legge, puoi toccare **Scatta la foto** oppure scegliere dall’elenco.
- Dopo ogni conferma l’app si aggiorna da sola. Non serve ricaricare.
- Se sbagli, usa **Annulla**.

## Telefoni collegati
Il magazzino condiviso si sincronizza automaticamente quando Domenico ha collegato i due telefoni una volta sola. Il codice privato va incollato direttamente nell’app su ogni telefono: mai in chat e mai in un link. Le copie manuali servono solo in emergenza.

## Aggiornamenti
Le correzioni future arrivano allo stesso link, senza reinstallare e senza perdere i dati.

## Carica con foto prodotti o foto fattura

In **Carica** ci sono quattro scelte: **Inquadra codice**, **Foto prodotti**, **Foto fattura**, **Scegli elenco**.

- Foto prodotti: prodotti in fila, etichette davanti, senza coprirsi.
- Foto fattura: pagina intera, dritta e leggibile; si possono coprire i dati che non servono.
- La foto si invia al Muse di Carmela con la condivisione del telefono. Se la condivisione non è disponibile, si salva la foto e la si manda nella chat **Magazzino Carmela**.
- La foto non viene salvata nell'app né nel magazzino condiviso.
- Il Muse di Carmela prepara un **codice di carico**. Carmela lo incolla in **Carica**, controlla righe e quantità con **+ / −**, poi tocca **Conferma carico**. Senza conferma non entra niente.
- Se la foto è sfocata, tagliata o con etichette nascoste, il Muse deve chiedere una foto nuova: non deve indovinare.

### Formato codice di carico per il Muse di Carmela

Codice breve: `MC13.` seguito da JSON codificato base64url senza padding. Link equivalente: `https://sharkdld-cloud.github.io/magazzino-di-carmela/#carico=MC13....`

JSON:
```json
{"v":1,"k":"fattura","r":[["HC08",2,6.50],["gel-bagno",1]],"d":[["Bottiglia rosa",1]]}
```

- `v`: sempre `1`.
- `k`: `prodotti` oppure `fattura`.
- `r`: righe `[prodotto, quantità, costo_unitario_euro_facoltativo]`. Prodotto = codice interno, id catalogo, EAN o nome esatto. Quantità intera 1–999. Costo in euro, mai negativo; se manca, l'app usa il costo catalogo per la spesa.
- `d`: righe da chiarire `[nome, quantità]`: restano fuori dal carico.
- Dubbio su una riga `r`: aggiungi `"?"` come quarto elemento oppure mettila in `d`.
- Non mettere nel codice dati personali della fattura, sconti, trasporto, resi, totali o IVA: solo prodotti, quantità e costi confermabili. Sconto/trasporto/reso, se presenti, vanno detti in chat separatamente, non caricati.
- Doppioni dello stesso prodotto: l'app li somma. Prodotti non in catalogo: mettili in `d`, non inventare codici.
- Pacchi del catalogo (es. `PKHOME`) contano come un pacco unico, salvo diversa decisione di Domenico/Carmela.

Codici catalogo: AHC21=Adibrill Floreale; AHC23=Adibrill Golden Sugar; AHC22=Adibrill Vaniglia e Cannella; AHC24=Adibrill White Milk; HC17=Ammorbidente Ametista Teraphy; HC18=Brillantante Stoviglie e Bicchieri; HC05=Essenza Ambiente Hipnotic; HC20=Essenza Ambiente Ocra; HC13=Essenza Ambiente Malyka; HC07=Forno e Grill; HC08=Gel Bagno; HC15=Igienizzante Multiuso; HC10=Inox Anti Calk; HC06=Lavapavimenti Ammoniaca; HC19=Lavastoviglie Liquido Concentrato; HC14=Lavatrice Active con Bicarbonato; HC12=Legnovivo; HC28=Panno in Micro Fibra; HC16=Piatti Splendenti ai Carboni Attivi; 1AHC26=Polvere Magica; HC09=Senza Macchia; HC03=Sgrassatore agli Agrumi; HC02=Spruzzino; HC00=Misurino 50 ml; HC01=Tappo Salvagoccia; HC11=Vetri Splendenti; HC04=WC Gel Disincrostante; AHC25=Adibrill Solar; 1AHC22TRIS=PACK 3 Adibrill Vaniglia e Cannella; PKBATH=PACK Bath; PKBUC=PACK Bucato; PKDAILY=PACK Daily; PKDAILY2=PACK Daily 2; PKEVERY=PACK Everyday; PKHOME=PACK Home; PKHOME2=PACK Home 2; PKHOME3=PACK Home 3; PKKITCHEN=PACK Kitchen; PKLAVAST=PACK Lavastoviglie; PKWASH=PACK Washing.

Misurino 50 ml (HC00) e Tappo Salvagoccia (HC01) costano 0,76 € e di solito si danno in omaggio: prezzo di vendita 0 €, incasso 0, costo registrato al carico.
