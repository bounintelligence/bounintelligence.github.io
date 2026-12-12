# BOUN Intelligence

**Site:** https://bounintelligence.github.io

**Yapan:** Ömer Cem Batırel

Boğaziçi için tek dosyalık yardımcı: boş derslikler (final programı dahil), derslik ve hoca programları (ofis, e-posta),
dersler ve finaller, çıkmış sorular (Bounot, NoteKnock), ders planlayıcı (çakışma kontrolü, saat filtresi, taslak program üreticisi),
Erasmus/Exchange rehberi ve resmi duyurular, akademik takvim.

Her şey `index.html` içinde: arayüz, veri ve veriyi yenileyen Python betiği. Sunucu yok.

- Veri: registration.boun.edu.tr herkese açık ders programı.
- Yenileme: `.github/workflows/refresh.yml` her sabah veriyi tazeler, pazartesi syllabus linklerini de tarar,
  duyuruları iki saatte bir yeniler. Ayrıntılar ve elle yenileme: [nasil-yapildi.md](nasil-yapildi.md).
- Resmi değildir; kesin bilgi için OBİKAS'ı kontrol et.

## Teşekkür

- **Ders planlayıcı:** arayüzü ve temel mantığı Ömer Faruk Fidan'ın "Ders Planlayıcı" taslağından uyarlanmıştır.
- **Boş derslik ve veri:** ayrıştırma mantığı [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik) projesinden uyarlanmıştır.
