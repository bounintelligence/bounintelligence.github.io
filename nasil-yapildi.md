# Nasıl yapıldı

**Site:** https://bounintelligence.github.io · **Tasarlayan ve geliştiren:** Ömer Cem Batırel

BOUN Intelligence sunucusuz, statik bir sitedir: `index.html` (sayfa yapısı, CSS ve gömülü veri), `app.js` (arayüz kodu), `veri/` (ders açıklamaları ve hoca geçmişi) ve bunları yenileyen Python betiği `boun_refresh.py`.
Sunucu, API ya da veritabanı yok; hangi derslik ne zaman boş, hoca nerede, ders hangi saatte gibi bütün sorgular tarayıcıda, gömülü veriden hesaplanır.
Site bu depodan GitHub Pages ile yayınlanır; veri GitHub Actions ile kendiliğinden yenilenir.

## Mimari

| Parça | Ne yapar |
|---|---|
| `registration.boun.edu.tr` | Herkese açık ders programı sayfaları (Latin-5 HTML) |
| `boun_refresh.py` | Python yenileyici (deponun kökünde): bölüm sayfalarını çeker, satırları ayrıştırır, diğer kaynakları ekler ve `index.html` ile `veri/` dosyalarını günceller |
| `index.html` → `<script id="bi-data">` | Verinin büyük kısmı bu JSON bloğunda; yenileyici sadece bu bloğu değiştirir |
| `app.js` | Arayüzün bütün JavaScript kodu (sayfalar, arama, planlayıcı, GNO, takvim…). `index.html` en sonda `app.js?v=<sürüm>` olarak yükler; `app.js` değişince bu sürüm (dosyanın SHA-1 özetinin ilk 10 hanesi) de güncellenir ki tarayıcılar eski kopyayı kullanmasın |
| `veri/dersler/<BÖLÜM>.json`, `veri/hocalar.json` | Ders açıklamaları ve 2019–20'den bu yana dönem dönem hoca geçmişi. Gömülmez; ders ya da hoca sayfası açılınca sadece gereken dosya iner |
| Tarayıcı | JSON'dan derslik / hoca / ders / planlayıcı indekslerini kurar |

Sekmeler: Boş derslik, Derslikler, Hocalar, Dersler, Ders planlayıcı, GNO hesaplayıcı, Ring saatleri, Takvim ve duyurular, ÇAP / Yan Dal / Yatay, Erasmus/Exchange. Telefonda altta dört sayfa ve "Tümü" menüsü vardır.
Erasmus/Exchange rehberi ayrı hazırlanmış bir sayfadır; dosyanın içinde `<script id="exchange-src">` bloğunda saklanır ve yalıtılmış bir çerçevede açılır.

## Otomatik yenileme

`.github/workflows/refresh.yml`:

| Ne zaman | Ne yapar |
|---|---|
| Her gün 07:00 (İstanbul) | Ders programı, ön koşullar, akademik takvim, final programı, ring saatleri, yeni Bounot notları, duyurular |
| Pazartesi 07:30 | Yukarıdakiler + şubelerin syllabus linkleri + bütün Bounot notları baştan |
| İki saatte bir | Sadece resmi duyurular (`--only-news`); değişmediyse commit atılmaz |

Commit mesajı her zaman sadece `BOUN Intelligence`. Elle çalıştırmak için Actions sekmesinde **Run workflow**.

## Elle yenilemek

Depoyu indir; yenileyici kökteki `boun_refresh.py`. Test et ve çalıştır (Python 3.8+; ÇAP/yan dal PDF tabloları için `pip install pdfplumber`):

```bash
python3 boun_refresh.py --test
```

```bash
python3 boun_refresh.py index.html
```

Dönem verilmezse BUIS ders programı sayfasındaki listeden alınır: kayda açık (seçili) dönem ve ondan bir önceki.
Dosya yerinde güncellenir, `index.html.bak` yedeği bırakılır.

| Bayrak | Ne yapar |
|---|---|
| `--term D` | Çekilecek dönem, ör. `2027/2028-1` (`-1` güz, `-2` bahar, `-3` yaz). Tekrarlanabilir. |
| `--keep` | Dosyadaki diğer dönemleri silmez. |
| `--offices` | Personel profillerinden ofisleri yeniden tarar (~20 dk). |
| `--burehber F` | `{"AD SOYAD": "BM 38"}` biçiminde elle eşlenmiş ofis listesi; profillere göre önceliklidir. |
| `--profiles F` | Profil eşleşmelerini JSON'dan alır (tarama yapmadan). |
| `--syllabus` | Her şubenin "Desc." sayfasından syllabus linkini toplar (~10–15 dk). Dosya indirilmez. |
| `--notes-all` | Bounot notlarının hepsini baştan okur (normalde sadece yeniler okunur). |
| `--no-notes` | Bounot'a hiç bakmaz. |
| `--only-news` | Sadece resmi duyuruları yeniler; ders verisine dokunmaz. |
| `--exchange F` | Yeni yılın Erasmus/Exchange rehberini gömer (veri çekmez). |
| `--test` | Ağ kullanmadan ayrıştırıcı testleri. |

Bir dönem henüz yayımlanmadıysa (ders saatleri boşsa) betik eski dolu veriyi ezmez.

## Veri nereden geliyor

### Ders programı

- `POST registration.boun.edu.tr/scripts/schdepsel.asp` (gövde `semester=2026/2027-1`) bölüm listesini verir;
  her bölüm `sch.asp?donem=…&kisaadi=CMPE&bolum=…` sayfasından paralel çekilir.
- Her `<tr class="schtd…">` bir şube ya da onun LAB/P.S. satırıdır. Kullanılan sütunlar: kod.şube, ad, kredi, AKTS, hoca, günler, saatler, odalar, final tarihi.
- Slot `n` = `(8+n):00–(8+n):50`. Saatler ayraçsız yazıldığı için (`MMT` + `111213`) `splits()` bütün okumaları dener, aynı gün+slotu tekrar etmeyeni seçer.
- `norm()` oda adlarını temizler (`TBA`, `(LAB)`, sondaki nokta).
- **Boş** demek: resmi programda o gün o slotta yazılı değil. Kulüp etkinlikleri, telafiler ve kilitli kapılar veride yoktur.

### Final programı

`registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx` (ve `?p=ex` E/mazeret). Gün, slot saati, ders, hoca (kişi) ve derslikler.
`final_rooms()` `EF106,116,206`, `BMA2,A3`, `TÜM NEW HALL` gibi yazımları derslik adlarına çevirir.
Sınavın slotun tamamını kullandığı varsayılır. Boş derslik aramasında, seçilen günün bugünden sonraki ilk tarihinde final varsa o derslikler o saatlerde dolu sayılır; ders sayfalarında finalin günü, saati ve derslikleri görünür.

**Ders var mı?** Boş derslik araması normal ders programını sadece ders döneminde sayar. Karar akademik takvimden otomatik verilir (`classesOn()`):
"Derslerin başlaması" → dersler var; "Derslerin son günü"nün ertesi günü ve "Yarıyıl sonu sınavları"nın başlangıcı → dersler bitti; "(Tatil)" günleri → ders yok.
Seçilen tarihten önceki en son sınır karar verir; YADYOK'a özel satırlar sayılmaz. Final haftasında böylece sadece final olan derslikler dolu görünür, yeni dönem başlayınca normal program kendiliğinden geri gelir.

### Akademik takvim ve duyurular

- Takvim: `akademiktakvim.bogazici.edu.tr/tr/site/events` site haritasındaki her etkinlik sayfasından başlık, başlangıç, bitiş ve tür.
  Sitede aylık takvim olarak gösterilir: birden çok gün süren etkinlikler çizgi, başlıktaki saat (ör. `(10:00)`) etikette; güne basınca o günün bütün etkinlikleri; türe göre filtre.
- Duyurular: üniversitenin içerik sistemindeki birimlerin `/announcements` listeleri (Boğaziçi, Öğrenci İşleri, Uluslararası İlişkiler, SKS, Yurtlar, YADYOK, Kütüphane, Bilgi İşlem, Mediko, Spor). Sadece başlık, tarih ve link saklanır; içerik için resmi sayfa açılır.
- Uluslararası İlişkiler duyuruları Erasmus/Exchange sayfasının üstünde de listelenir.
- Her birimin son 60 duyurusu tutulur: yeni gelenler eskilerin üstüne eklenir (`fetch_news()`), böylece arama zamanla geriye doğru da çalışır.
- Arama: bu sayfada üstteki arama çubuğu duyuruları ve akademik takvimi arar (`pageSearch`). Bütün kelimeler başlıkta (Türkçe harf farkı gözetmeden) geçmelidir; seçili takvim türü ya da duyuru kaynağı filtresine uyar. Takvim sonuçlarında önce yaklaşanlar gelir.

### Ön koşullar

`registration.bogazici.edu.tr/scripts/prerequisitecheck.asp` (Online Prerequisite Check) boş sorguyla bütün tabloyu tek istekte döndürüyor (`parse_requisites()`):
ön koşullar, "GPA / son sınıf / 3. sınıf / hoca onayı" şartları ve eş koşullar. Birden çok ders (ayrı satırlar ya da `;`) hepsi gerekli demek,
"OR" yazanlarda biri yeter. Ders sayfasında "Ön koşullar" ve o dersin "açtığı dersler", planlayıcı kartında kısa bir satır olarak görünür. Her gün yenilenir.

### ÇAP, yan dal ve yatay geçiş

- Duyurular: `bogazici.edu.tr/tr/announcements?Keyword=` ile "Çift Ana Dal", "Yan Dal" ve "Yatay Geçiş" aranır (`fetch_apply_news()`). Her duyurunun PDF ekleri ve "... tarihleri arasında" geçen başvuru tarihi alınır. PDF'ler sadece linklenir.
- Kontenjan PDF'leri: duyurulardaki en yeni "Kontenjan ve Başvuru Koşulları" PDF'leri (ÇAP, yan dal, kurum içi yatay geçiş) indirilip pdfplumber ile metne çevrilir (`fetch_quotas()`, `parse_quota_pdf()`). ÇAP ve yan dal PDF'lerinde her satır program, ana dal, kontenjan, GNO, açıklama ve iletişimdir; alt alta yazılmış ana dal adları `split_majors()` ile ayrılır. Yatay geçiş PDF'inde her sayfada iki program yan yana durur, satır başlıklarına göre eşlenir. Aynı PDF bir kez okunur, sonraki çalışmalarda yeniden indirilmez; okunamazsa eski tablo korunur. Bu iş iki saatte bir çalışan duyuru kontrolünün (`--only-news`) içindedir, yani yeni bir PDF en geç iki saat içinde siteye düşer.
- Kurum içi yatay geçiş tablosu (PDF okunamazsa yedek): `adaylar.bogazici.edu.tr/tr-TR/Arsiv/<Ay><Yıl>/Kurum_Ici_Yatay_Gecis/iktisat` sayfaları en yeniden geriye doğru denenir (`fetch_transfer()`), ilk dolu sayfa okunur (`parse_transfer()`): program, kontenjan, GNO, TNO, ek şart, iletişim.

### Ring (mekik) saatleri

`mekik.bogazici.edu.tr` ana sayfasındaki güzergâh listesi ve her güzergâhın `route.php?id=N` sayfası (`parse_route()`): duraklar (kalkış, ara durak, varış),
tek tek yazılmış kalkış saatleri (gün kısıtıyla) ve "08:30 ile 19:00 arası her 5 dakikada bir" gibi aralıklar. Sitede aralıklar tek tek saatlere açılır;
60 dakikadan uzun boşluklar "ara" olarak gösterilir; sıradaki servis ve kalan süre İstanbul saatine göre hesaplanır. Her gün yenilenir.

### Hoca ofisleri ve e-postaları

- Ofis: `bogazici.edu.tr/en/personel/x/<id>` profillerindeki "Office" alanı + BURehber'den elle eşlenmiş liste; `office_label()` yazımları derslik kodlarına çevirir.
- E-posta: bölüm sitelerinin kişi listeleri (`bogazici.edu.tr/en/sema_page?sema=<N>`), bölümlerin kendi kadro sayfaları ve AVESİS (`avesis.bogazici.edu.tr`). Sadece kesin eşleşenler (aynı ad soyad; ikinci ad farkında bölüm de tutmalı). Liste elle yenilenir.

### Çıkmış sorular ve ders notları

- Bounot: `bounot.com/sitemap.xml`'deki herkese açık not sayfaları (robots izin veriyor, istekler arası 1,2 sn). Her gün sadece yeni notlar okunur.
- NoteKnock: elle alınmış liste (site botlara kapalı); kendiliğinden yenilenmez.
- Bir not, seçildiği derse ve başlığında kodu geçen her derse bağlanır. Dosyalar indirilmez; sadece başlık ve link.

### Diğerleri

- Syllabus: registration'daki "Desc." sayfasının syllabus linki.
- Boğaziçi Çim: hoca ve ders linkleri isimden üretilir (`cimSlug()`, `cimCourseUrl()`); siteden veri çekilmez. Ana menüde Çim kısayolu yok.

## Veri biçimi (özet)

```text
{
  "v": 2, "built": "…",
  "terms": { "2026/2027-1": { "rooms", "people", "courses", "m", "depts", "ex", "syl" } },
  "offices": {...}, "offices_src": {...},
  "notes": { "note/337/slug": [başlık, ders, hoca, tarih] },
  "noteknock": [[slug, başlık, fiyat, ders, tür]],
  "emails": { "AD SOYAD": "ad.soyad@bogazici.edu.tr" },
  "cal": { "id": [başlık, başlangıç, bitiş, tür, yol] },
  "news": { "src": {anahtar: [ad, liste]}, "items": {anahtar: [[tarih, başlık, link]]} },
  "finals": { "term", "rows": [[tarih, başlangıç, bitiş, ders, hoca, derslik yazısı, [derslikler]]], "ex": […] }
}
```

## GNO hesaplayıcı

Tamamen tarayıcıda çalışır, sunucuya bir şey gitmez. `parseTranscript()` OBİKAS transkript metnini okur: her dönem "Semester : 2025/2026-1 ... GPA" satırıyla başlar, altındaki satırlar
`ders.şube, ad, not, kredi, AKTS, tip, tekrar` sütunlarıdır (sekmeli ya da boşluklu). `gpaRun()` eskiden yeniye gider, tekrar edilen dersin son notunu sayar. P (geçer) notunun kredisi tamamlanır ama ortalamaya girmez; W, I, T gibi işaretler de hesaba girmez (Lisans Eğitim-Öğretim Yönetmeliği md. 23, 27, 28). Onur ve yüksek onur rozeti GNO'ya göre gösterilir (md. 34: 3.00–3.49 onur, 3.50 ve üstü yüksek onur).
Ekran görüntüsü için Tesseract.js (İngilizce) sadece gerektiğinde jsDelivr'dan yüklenir; resim tarayıcıda okunur. Veriler `localStorage`'da `bi-gno-v2` anahtarında durur. Kutunun gri yer tutucu yazısı uydurma notlu bir OBİKAS transkripti örneğidir; hesaba girmez.

## Ders geçmişi ve açıklamaları

- Geçmiş: registration'ın `schdepsel.asp` sayfası eski dönemleri de verir. `scan_history_term()` 2019/2020-1'den bu yana her dönemin bütün bölüm sayfalarını okur; sütunlar başlık satırından bulunur, çünkü eski dönemlerde Quota sütunu yoktur (`parse_hist()`). Bir dönemin sayfalarından biri okunamazsa o dönem yazılmaz.
- Hoca adları: aynı kişinin farklı yazımları `canon_names()` ile birleştirilir. Soyadı aynı olmalı ve adlardan biri diğerinin içinde geçmeli ("UĞUR AKDOĞAN" ve "MUSTAFA UĞUR AKDOĞAN"); birden fazla aday varsa birleştirilmez. Bu dönem ders veren hocanın registration'daki yazımı esas alınır, böylece link mevcut hoca sayfasına gider. Sitede ad, tekrar eden baş harf atılarak yazılır ("FATİH F.YILMAZ" yerine "Fatih Yılmaz").
- Açıklamalar: bölüm sayfalarındaki "COURSE DESCRIPTIONS" bölümünden (`parse_desc()`, `fetch_descriptions()`): İngilizce ad, Türkçe ad, saat, kredi, AKTS, açıklama, katalogdaki ön koşul.
- Dosyalar: `veri/dersler/<BÖLÜM>.json` her ders için `n` (ad), `d` (açıklama) ve `h` (en yeniden eskiye `["19/20-1", hoca, ...]`) tutar; `veri/hocalar.json` hoca → `[ders, dönem sırası...]`. Bölüm dosyası ortalama birkaç KB'tır. Tarayıcı dosyaları `?v=<hv>` ile ister; `hv` dosyaların özetidir ve `bi-data` içinde durur.
- Güncelleme (`update_history()`): geçmiş dönemler bir daha taranmaz. Pazartesi çalışmasında güncel dönemler yeniden taranır ve açıklamalar tazelenir; diğer günler sadece eksik bir dönem varsa (yeni dönem açıldıysa) taranır.
- Bu yıl açılmayan ders ve bu yıl ders vermeyen hoca için arşiv sayfası gösterilir.

## Ders arama

Dersler sayfası ve üstteki arama bütün dönemlerin kataloğunu birlikte tarar (`allCourses()`); her ders açıldığı dönemlerin etiketiyle listelenir. Seçili dönemde açılmayan bir derse girilince site o dersin açıldığı döneme geçer.

## Ders planlayıcı

Saat filtresi (seçime değen / tamamen içinde / seçime değmeyen), ☆ ile aday dersler ve çakışmasız taslak program üreticisi, saat çakışması ve aynı gün final uyarısı, kampüs etiketleri (dersliğin binasından) ve arka arkaya farklı kampüs uyarısı (`campusHops()`: aynı gün bir ders bitip sonraki slotta başka kampüste ders başlıyorsa; Güney–Kuzey "sıkı", diğerleri "çok zor" sayılır), syllabus ve çıkmış sorular düğmeleri.
Planlar tarayıcıda, dönem başına ayrı tutulur. Sütunlar arasındaki ayıraçlar ve alttaki tutamaç sürüklenerek panellerin genişliği ve planlayıcının yüksekliği değiştirilebilir (`bi-plsize`, çift tık varsayılana döner); çakışma olan gün, yan yana düşen ders sayısı kadar genişler.

## Bir şey bozulursa

| Belirti | Muhtemel neden | Bakılacak yer |
|---|---|---|
| 0 derslik | Dönem yanlış ya da yayımlanmadı | `--term` |
| Saatler/odalar kaymış | Sayfaya sütun eklenmiş | `parse_page()` |
| Derslik "Diğer"de | Yeni bina kodu | JS'teki `BUILDINGS` / `OTHER_CAMPUS` |
| Final derslikleri eşleşmiyor | Yeni yazım biçimi | `final_rooms()` |
| Takvim/duyuru boş | Sayfa yapısı değişmiş | `parse_event()` / `parse_announcements()` |
| Bounot notları gelmiyor | Not sayfası değişmiş | `parse_note()` |

## Teşekkür

- **Ders planlayıcı:** arayüzü ve temel mantığı Ömer Faruk Fidan'ın hazırladığı "Ders Planlayıcı" taslağından uyarlandı. BOUN Intelligence bunun üstüne gömülü ve her gün güncellenen veri, taslak program üreticisi, final çakışma uyarısı, syllabus, çıkmış sorular ve Boğaziçi Çim linkleri ekler.
- **Boş derslik ve veri:** ayrıştırma mantığı, derslik kısaltmaları ve ofis eşleme yaklaşımı [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik) projesinden ([bos-derslik.pages.dev](https://bos-derslik.pages.dev/)) uyarlandı.
- **Erasmus/Exchange hikayeleri:** öğrenci deneyimleri [BOUN Passport](https://www.bounpassport.com)'tan, kendi cümlelerimizle özetlendi.
