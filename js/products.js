// ====== TUFU AYARLAR ======
// WhatsApp sipariş numarası (90 ile başlar, boşluksuz). Gerçek numarayı yazın.
window.TUFU_WHATSAPP = "905325511991";

// ====== ÜRÜNLER ======
// type: yelek | ceket | crop  (çizim şekli)
// images = ÜRÜN fotoğrafı (kart ve ürün sayfası): { "Renk adı": "media/dosya.jpg" }  ("*" = tüm renkler)
// models = MANKEN fotoğrafı (sadece TUFU Game + vitrin): { "Renk adı": "media/model-x.jpg" }
// video: media/<id>.mp4. Dosya yoksa otomatik olarak çizim gösterilir.
// NOT: Fiyatlar, isimler ve özellikler ÖRNEKTİR, gerçek bilgilerle değiştirin.
window.PRODUCTS = [
  { id:"bulut", name:"Bulut", sub:"RGB Beyaz Kürk Yelek", type:"yelek", price:1490, badge:"İkon",
    led:"gokkusagi", mode:"kayan", video:"media/bulut.mp4", images:{ "*":"media/bulut.jpg" },
    colors:[["Beyaz","#f7f4ef"],["Ekru","#efe6d6"],["Pudra","#f1cdd6"]], sizes:["S","M","L"],
    desc:"Kar beyazı, uzun tüylü kürk; içinde renk değiştiren RGB LED. Kapüşon ve ön hat boyunca kayan ışık.",
    feats:["RGB LED: tüm renkler tek modülde","USB şarjlı, çıkarılabilir modül","3 mod: sabit · yanıp sönen · kayan"] },
  { id:"kutup", name:"Kutup", sub:"Kapüşonlu Kürk Ceket", type:"ceket", price:1890, badge:"Yeni",
    led:"buz", mode:"kayan", video:"media/kutup.mp4", images:{ "*":"media/kutup.jpg" },
    colors:[["Ekru","#efe6d6"],["Buz","#d8e6ee"],["Gece","#2d2a33"]], sizes:["S","M","L","XL"],
    desc:"Fermuarlı, tam boy kürk ceket. Kapüşon, ön hat ve kol ağızlarında LED.",
    feats:["USB şarjlı, çıkarılabilir LED modül","Kol ağzında ışık","Gizli kablo kanalı"] },
  { id:"pamuk", name:"Pamuk", sub:"Crop Kürk Yelek", type:"crop", price:1290,
    led:"altin", mode:"yanip", video:"media/pamuk.mp4", images:{ "*":"media/pamuk.jpg" },
    colors:[["Ekru","#efe6d6"],["Pembe","#f4c2da"],["Lila","#d9ccef"]], sizes:["S","M","L"],
    desc:"Kısa kesim, kabarık yaka. Konser ve festival gecelerinin favorisi.",
    feats:["USB şarjlı, çıkarılabilir LED modül","Yakada ışık halkası","Hafif ve sıcak"] },
  { id:"yildiz", name:"Yıldız", sub:"Neon Işıklı Kürk Kaban", type:"ceket", price:2090, badge:"Sınırlı",
    led:"gokkusagi", mode:"kayan", video:"media/yildiz.mp4",
    images:{ "*":"media/yildiz.jpg" },
    models:{ "Siyah":"media/model-siyah.webp", "Beyaz":"media/model-beyaz.webp" },
    colors:[["Siyah","#1d1b21"],["Beyaz","#f7f4ef"]], sizes:["S","M","L","XL"],
    desc:"Uzun tüylü kapüşonlu kürk kaban; kapüşon, ön hat ve kol ağızlarında renk değiştiren neon LED. Karanlıkta tam bir gösteri.",
    feats:["Renk değiştiren LED","4 ışık modu","Çıkarılabilir modül"] },
  { id:"mini", name:"Mini Bulut", sub:"Çocuk Kürk Yelek", type:"yelek", price:990,
    led:"altin", mode:"sabit", video:"media/mini.mp4", images:{ "*":"media/mini.jpg" },
    colors:[["Ekru","#efe6d6"],["Vanilya","#f4e4b8"]], sizes:["4-5","6-7","8-9"],
    desc:"Çocuklar için yumuşak kenarlı, düşük voltajlı LED'li kürk yelek.",
    feats:["Düşük voltaj","Yumuşak kenarlı modül","Yıkanabilir"] },
  { id:"powerbank", name:"TUFU Power", sub:"5000 mAh Powerbank", type:"powerbank", price:399, badge:"Aksesuar",
    led:"pembe", mode:"kayan", video:"media/powerbank.mp4", images:{ "*":"media/powerbank.jpg" },
    colors:[["Beyaz","#f1ebe1"],["Siyah","#1d1b21"]], sizes:["Tek ebat"],
    desc:"Işıklı kürkünün LED modülü için cep boyu 5000 mAh yedek güç. Gece bitmesin, ışığın sönmesin.",
    feats:["5000 mAh kapasite","USB çıkış, tüm TUFU LED modülleriyle uyumlu","Cebe sığan ince gövde"] },
];
