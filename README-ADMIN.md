# TUFU Yönetim Paneli

Adres: **https://tufucollection.com.tr/admin**

Anasayfadaki tüm yazılar, görseller, videolar, ürünler (fiyat, renk, beden, stok), bölüm sırası,
SEO, WhatsApp, pazaryerleri, alt bilgi ve yasal sayfalar panelden yönetilir.
"Kaydet ve yayınla" → değişiklik GitHub'a tek commit olarak gider → Vercel ~1 dk içinde yayına alır.

## Kurulum (bir kez) — Vercel › Project › Settings › Environment Variables

| Değişken | Değer |
|---|---|
| `ADMIN_EMAIL` | Panel giriş e-postası |
| `ADMIN_PASSWORD` | Panel şifresi (koda yazılmaz) |
| `GITHUB_TOKEN` | GitHub fine-grained token: yalnızca bu depo, **Contents: Read and write** |
| `GITHUB_REPO` | `boranbilge/tufu` (varsayılan) |
| `GITHUB_BRANCH` | `main` (varsayılan) |
| `SESSION_SECRET` | İsteğe bağlı, uzun rastgele metin |

Değişkenleri ekledikten sonra Vercel'de **Redeploy** yapın. Şifre değişince tüm açık oturumlar kapanır.

## Geliştirme

```
npm run dev          # http://localhost:3000 ve /admin (.env.local'daki bilgilerle; kayıtlar diske yazılır)
npm test             # 70 test: üretici, doğrulama, güvenlik, API, GitHub, gerçek tarayıcıyla A→Z
npm run build:pages  # content/site.json elle değişirse sayfaları yeniden üretir
```

- İçeriğin tamamı `content/site.json` içinde. `index.html`, `js/products.js`, yasal sayfalar ve
  `sitemap.xml` bu dosyadan **üretilir**; elle değiştirmeyin (bir sonraki kayıtta ezilir).
- Kod: `lib/render.js` (sayfa üretici), `lib/schema.js` (doğrulama), `lib/auth.js` (giriş),
  `lib/storage.js` (GitHub / yerel disk), `lib/admin-api.js` (API), `admin/` (panel arayüzü).

## Sonradan eklenenler
- **Firma bilgileri** (Genel ayarlar): unvan, adres, vergi, e-posta. Yasal sayfalardaki `{{unvan}}`, `{{adres}}`, `{{eposta}}` gibi etiketler kayıtta bunlarla doldurulur; boşsa "—" görünür.
- **Tamamlanması gerekenler** listesi Genel ayarların başında eksikleri gösterir.
- **Medya silme**: yalnızca içerikte ve site kodunda kullanılmayan `media/` dosyaları silinebilir.
- **404.html, robots.txt, llms.txt** de içerikten üretilir; elle düzenlemeyin.
- **Bağlantı testi** (Yardım): kaydetme çalışmazsa token'ın yazma iznini kontrol eder.
