# BOUN Intelligence

**Site:** https://bounintelligence.github.io

**Yapan:** Ömer Cem Batırel

Boğaziçi için tek dosyalık yardımcı: boş derslikler (final programı dahil), derslik ve hoca programları (ofis, e-posta),
dersler ve finaller, çıkmış sorular (Bounot, NoteKnock), ders planlayıcı (çakışma kontrolü, saat filtresi, taslak program üreticisi),
ring saatleri, akademik takvim ve resmi duyurular, Erasmus/Exchange rehberi.

Her şey `index.html` içinde: arayüz, veri ve veriyi yenileyen Python betiği. Sunucu yok.

- Yenileme: `.github/workflows/refresh.yml` her sabah veriyi tazeler, pazartesi syllabus linklerini de tarar,
  duyuruları iki saatte bir yeniler. Ayrıntılar ve elle yenileme: [nasil-yapildi.md](nasil-yapildi.md).
- Resmi değildir; kesin bilgi için OBİKAS'ı ve ilgili resmi sayfayı kontrol et.

## Kaynaklar ve kaldırma talepleri

BOUN Intelligence bir öğrenci projesidir; Boğaziçi Üniversitesi'nin resmi sitesi değildir ve üniversiteyle ya da aşağıdaki sitelerle bir bağı yoktur.
Amacı, herkese açık olarak yayımlanan bilgileri tek yerde, kolay aranır hâlde göstermek ve kullanıcıyı asıl kaynağa yönlendirmektir.

| Bilgi | Kaynak | Sitede ne tutuluyor |
|---|---|---|
| Ders programı, derslikler, final programı | registration.boun.edu.tr, registration.bogazici.edu.tr | Ders, şube, saat, derslik ve sınav bilgisi |
| Syllabus | registration'daki ders açıklama sayfaları | Sadece dosyanın linki |
| Akademik takvim, duyurular | akademiktakvim.bogazici.edu.tr, birimlerin duyuru sayfaları | Başlık, tarih ve link; içerik için resmi sayfa açılır |
| Ring saatleri | mekik.bogazici.edu.tr | Duraklar ve kalkış saatleri |
| Hoca ofis ve e-postaları | bogazici.edu.tr personel ve bölüm sayfaları, AVESİS | Üniversitenin yayımladığı kurumsal iletişim bilgisi |
| Çıkmış sorular ve ders notları | Bounot, NoteKnock | Sadece başlık, ders kodu ve link; dosyalar indirilmez, kopyalanmaz, barındırılmaz. Açmak için o sitenin hesabı gerekir |
| Erasmus/Exchange öğrenci deneyimleri | BOUN Passport | Kısa, kendi cümlelerimizle yazılmış özet ve asıl yazının linki |
| Hoca ve ders yorumları | Boğaziçi Çim | Sadece link; siteden veri çekilmez |

İlkeler:

- Başkasının dosyası ya da yazısı kopyalanmaz; her kayıt asıl kaynağa link verir ve trafiği oraya yönlendirir.
- Kaynak sitelere az ve seyrek istek atılır (çoğu günde bir, duyurular iki saatte bir).
- Ziyaretçilerden kişisel veri toplanmaz. Sadece çerezsiz, kimliksiz ziyaret sayısı tutulur (Cloudflare Web Analytics); giriş, form ya da kayıt yoktur.

**Kaldırma ya da düzeltme:** Bir sitenin sahibiyseniz, bir hocaysanız ya da kendinizle veya sitenizle ilgili bir bilginin kaldırılmasını
veya düzeltilmesini istiyorsanız, lütfen [GitHub Issues](https://github.com/bounintelligence/bounintelligence.github.io/issues) üzerinden yazın.
Talepler en kısa sürede değerlendirilir ve istenen kayıt siteden kaldırılır.

## Teşekkür

- **Ders planlayıcı:** arayüzü ve temel mantığı Ömer Faruk Fidan'ın "Ders Planlayıcı" taslağından uyarlanmıştır.
- **Boş derslik ve veri:** ayrıştırma mantığı [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik) projesinden uyarlanmıştır.
- **Erasmus/Exchange hikayeleri:** öğrenci deneyimleri [BOUN Passport](https://www.bounpassport.com)'tan özetlenmiştir.
