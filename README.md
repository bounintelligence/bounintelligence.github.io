# BOUN Intelligence

https://bounintelligence.github.io

Boğaziçi öğrencilerinin ihtiyaç duyduğu birçok hizmeti tek bir sitede toplayan açık kaynak bir proje.

**Yapan:** Ömer Cem Batırel

## Neler var

**Boş Derslikler:** Hangi dersliğin ne zaman boş olduğunu gösterir. Final döneminde final programına göre çalışır, sınav olan derslikleri o saatlerde dolu sayar. Dönemin başladığını ve bittiğini akademik takvimden kendisi anlar. (Ders ve final programı her sabah güncellenir.)

**Derslikler:** Bir derslikte hangi derslerin olduğunu haftalık program olarak gösterir. (Her sabah güncellenir.)

**Hocalar:** Hocanın verdiği dersler, haftalık programı, e-posta adresi ve ofis numarası. Hocanın Boğaziçi Çim sayfasına tek tıkla gidilir. (Dersler her sabah, e-posta ve ofis bilgileri dönem başlarında güncellenir.)

**Dersler:** Dersin final tarihi, saati ve dersliği, syllabusu, şubeleri, hocası, ön koşulları ve açtığı dersler. Her dersin altında Bounot ve NoteKnock'taki çıkmış sorular ve ders notları var. Syllabuslar registration'daki "Desc." kısmına, hoca isimleri ve ders kodları Boğaziçi Çim'e linklidir. (Dersler, final programı ve ön koşullar her sabah, syllabus linkleri her pazartesi, Bounot notları her gün güncellenir. NoteKnock listesi elle güncellenir.)

**Ders Planlayıcı:** Gün ve saat seçip o aralıktaki dersleri bulma, çakışma kontrolü, çakışmasız taslak program önerisi, syllabus, ön koşul ve çıkmış sorular. Ömer Faruk Fidan'ın hazırladığı planlayıcının üstüne geliştirildi. (Ders listesi her sabah güncellenir.)

**GNO Hesaplayıcı:** OBİKAS'taki transkript sayfası kopyalanıp yapıştırılınca ya da ekran görüntüsü verilince bütün dönemleri, dersleri, kredileri ve notları kendisi okur. Dönem ve genel GNO'yu hesaplar, tekrar edilen derslerde son notu sayar. Notlar değiştirilip denenebilir. Bu dönemin dersleri (ya da planlayıcıdaki plan) ve beklenen notlar girilince yeni GNO'yu ve hedef GNO için gereken ortalamayı gösterir. Transkript sadece kullanıcının tarayıcısında kalır.

**Ring Saatleri:** Kampüs seçince oradan kalkan ringlerin bütün saatleri ve sıradaki ringin kaç dakika sonra kalktığı. (Her sabah mekik sitesinden güncellenir.)

**Takvim ve Duyurular:** Akademik takvim aylık takvim olarak, birimlerin duyuruları tek listede. Duyurular Boğaziçi'nin resmi sitelerine linklidir. (Duyurular iki saatte bir, takvim her sabah güncellenir.)

**Erasmus/Exchange:** Uluslararası İlişkiler Ofisi duyuruları, Exchange ve Erasmus partner okulları. Dünya sıralaması, ülke, bölüm ve dil filtreleri. Okulların yurt imkânı, yaşam maliyeti ve önceki yıllarda kaç puanla gidildiği. BOUN Passport'ta hikâyesi olan okullarda hikâyenin kısa özeti ve linki. (Ofis duyuruları iki saatte bir, okul bilgileri her yıl yeni liste çıkınca güncellenir.)

## Nasıl çalışıyor

Her şey tek bir `index.html` dosyasında: arayüz, veri ve veriyi yenileyen Python betiği. Sunucu yok. Betik GitHub Actions'ta çalışıp veriyi okulun sitelerinden çeker. Ayrıntılar ve elle yenileme için [nasil-yapildi.md](nasil-yapildi.md).

Resmi bir site değildir. Kesin bilgi için OBİKAS'a ve ilgili resmi sayfaya bak.

## Kaynaklar ve kaldırma talepleri

Veriler okulun herkese açık sayfalarından gelir: registration, akademik takvim, birimlerin duyuru sayfaları, mekik sitesi, bölüm sayfaları ve AVESİS. Çıkmış sorularda Bounot ve NoteKnock'taki notların sadece başlığı, ders kodu ve linki tutulur. Dosyalar indirilmez ve burada barındırılmaz. Erasmus/Exchange hikâyeleri BOUN Passport'tan kısaca özetlenmiştir. Siteye girenlerden kişisel veri toplanmaz, sadece çerezsiz ziyaret sayısı tutulur (Cloudflare Web Analytics).

Bir bilginin kaldırılmasını ya da düzeltilmesini istiyorsanız [GitHub Issues](https://github.com/bounintelligence/bounintelligence.github.io/issues) üzerinden yazın, kaldırılır.

## Teşekkür

- Ders planlayıcı: Ömer Faruk Fidan'ın "Ders Planlayıcı" taslağı üzerine geliştirildi.
- Boş derslik ve veri çekme: [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik) üzerine geliştirildi.
- Erasmus/Exchange hikâyeleri: [BOUN Passport](https://www.bounpassport.com).
