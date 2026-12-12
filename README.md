# BOUN Intelligence

https://bounintelligence.github.io

Boğaziçi öğrencilerinin ihtiyaç duyduğu birçok hizmeti tek bir sitede toplayan açık kaynak bir proje.

**Yapan:** Ömer Cem Batırel

## Neler var

**Boş Derslikler:** Hangi dersliğin ne zaman boş olduğunu gösterir. Final döneminde final programına göre çalışır, sınav olan derslikleri o saatlerde dolu sayar. Dönemin başladığını ve bittiğini akademik takvimden kendisi anlar. (Ders ve final programı her sabah güncellenir.)

**Derslikler:** Bir derslikte hangi derslerin olduğunu haftalık program olarak gösterir. (Her sabah güncellenir.)

**Hocalar:** Hocanın verdiği dersler, haftalık programı, e-posta adresi ve ofis numarası. Hocanın Boğaziçi Çim sayfasına tek tıkla gidilebilir. (Dersler her sabah, e-posta ve ofis bilgileri dönem başlarında güncellenir.)

**Dersler:** Dersin final tarihi, saati ve dersliği, syllabusu, şubeleri, hocası, ön koşulları ve açtığı dersler. Mevcut olan derslerin altında Bounot ve NoteKnock'taki çıkmış sorular ve ders notları var. Syllabuslar registration'daki "Desc." sayfasındaki dosyalara, hoca isimleri ve ders kodları Boğaziçi Çim'e linklidir. (Dersler, final programı ve ön koşullar her sabah, syllabus linkleri her pazartesi, Bounot notları her gün güncellenir. NoteKnock listesi elle güncellenir.)

**Ders Planlayıcı:** Gün ve saat seçip o aralıktaki dersleri bulma, çakışma kontrolü, çakışmasız taslak program önerisi, syllabus, ön koşul ve çıkmış sorular gibi fonksiyonları tek bir arayüzde toplar. Ömer Faruk Fidan'ın hazırladığı planlayıcının üstüne geliştirildi. (Ders listesi her sabah güncellenir.)

**GNO Hesaplayıcı:** OBİKAS'taki transkript sayfası kopyalanıp yapıştırıldığında ya da ekran görüntüsü yüklendiğinde bütün dönemleri, dersleri, kredileri ve notları okur. Dönem ve genel GNO'yu hesaplar, tekrar edilen derslerde son notu sayar. Notlar değiştirilerek denenebilir. Bu dönemin dersleri ve beklenen notlar girildiğinde yeni GNO'yu ve hedef GNO için gereken ortalamayı gösterir. Transkript sadece kullanıcının tarayıcısında kalır.

**Ring Saatleri:** Kampüs seçince oradan kalkan ringlerin bütün saatleri ve sıradaki ringin kaç dakika sonra kalktığı. (Her sabah mekik sitesinden güncellenir.)

**Takvim ve Duyurular:** Akademik takvim aylık takvim olarak, birimlerin duyuruları tek listede. Tüm duyurular Boğaziçi'nin resmi sitelerine linklidir. (Duyurular iki saatte bir, takvim her sabah güncellenir.)

**ÇAP, Yan Dal ve Yatay Geçiş:** Okulun duyurularındaki güncel ÇAP, yan dal ve yatay geçiş başvuruları, başvuru tarihleri ve resmi PDF'leriyle birlikte listelenir. Kurum içi yatay geçiş için program program kontenjan, GNO şartı ve ek şartlar gösterilir. GNO girildiğinde hangi programlara yetip yetmediği işaretlenir. (Her sabah güncellenir.)

**Erasmus/Exchange:** Uluslararası İlişkiler Ofisi duyuruları, Exchange ve Erasmus partner okulları. Dünya sıralaması, ülke, bölüm ve dil filtreleri. Okulların yurt imkânı, yaşam maliyeti ve önceki yıllarda kaç puanla gidildiği. BOUN Passport'ta hikâyesi olan okullarda hikâyenin kısa özeti ve linki. (Ofis duyuruları iki saatte bir, okul bilgileri her yıl yeni liste çıkınca güncellenir.)

## Nasıl çalışıyor

Her şey tek bir `index.html` dosyasındadır: arayüz, veri ve veriyi yenileyen Python betiği. Sunucu yoktur. Betik GitHub Actions'ta çalışıp veriyi okulun sitelerinden çeker. Ayrıntılar ve elle yenileme için [nasil-yapildi.md](nasil-yapildi.md).

Resmi bir site değildir. Kesin bilgiler için OBİKAS'a ve ilgili resmi sayfaya bakınız.

## Kaynaklar ve kaldırma talepleri

Proje Boğaziçi Üniversitesi'nin resmi sitesi değildir. Veriler aşağıdaki herkese açık kaynaklardan alınır:

- **Ders programı, derslikler, şubeler:** https://registration.boun.edu.tr/scripts/schdepsel.asp
- **Dönem listesi:** https://registration.bogazici.edu.tr/buis/general/schedule.aspx
- **Final programı:** https://registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx
- **Ön koşullar:** https://registration.bogazici.edu.tr/requisiteframe.htm
- **Syllabus:** registration'daki ders açıklama sayfaları. Sadece dosyanın linki tutulur.
- **Akademik takvim:** https://akademiktakvim.bogazici.edu.tr
- **Duyurular:** bogazici.edu.tr ve birimlerin duyuru sayfaları (Öğrenci İşleri, Uluslararası İlişkiler, SKS, Yurtlar, YADYOK, Kütüphane, Bilgi İşlem, Mediko, Spor). Başlık, tarih ve link tutulur.
- **ÇAP, yan dal ve yatay geçiş:** https://bogazici.edu.tr/tr/announcements ve https://adaylar.bogazici.edu.tr
- **Ring saatleri:** https://mekik.bogazici.edu.tr
- **Hoca e-posta ve ofisleri:** bölüm sayfaları, https://avesis.bogazici.edu.tr ve bogazici.edu.tr personel sayfaları
- **Çıkmış sorular ve ders notları:** https://www.bounot.com ve https://noteknock.com.tr. Sadece başlık, ders kodu ve link tutulur. Dosyalar indirilmez ve burada barındırılmaz.
- **Erasmus/Exchange hikâyeleri:** https://www.bounpassport.com. Kısa özet ve link tutulur.
- **Hoca ve ders yorumları:** https://bogazicicim.com. Sadece link verilir, veri çekilmez.
- **Ziyaret sayısı:** Cloudflare Web Analytics kullanılır. Çerez kullanmaz, kişisel veri toplamaz.

Bir bilginin kaldırılması ya da düzeltilmesi için [GitHub Issues](https://github.com/bounintelligence/bounintelligence.github.io/issues) üzerinden yazılabilir, ilgili kayıt kaldırılır.

## Teşekkür

- Ders planlayıcı: Ömer Faruk Fidan'ın "Ders Planlayıcı" taslağı üzerine geliştirildi.
- Boş derslik ve veri çekme: [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik) üzerine geliştirildi.
- Erasmus/Exchange hikâyeleri: [BOUN Passport](https://www.bounpassport.com).
