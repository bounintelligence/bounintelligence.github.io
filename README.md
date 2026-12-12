# BOUN Intelligence

https://bounintelligence.github.io

BOUN Intelligence, Boğaziçi öğrencilerinin ihtiyaç duyduğu birçok hizmeti tek bir sitede toplayan açık kaynak bir projedir.

**Yapan:** Ömer Cem Batırel

## Neler var

**Boş Derslikler:** Bu sayfa, seçilen gün ve saatte hangi dersliklerin boş olduğunu gösterir. Dönem içinde haftalık ders programına, final döneminde ise final programına göre çalışır ve sınav olan derslikleri o saatlerde dolu sayar. Dönemin ne zaman başlayıp bittiğini akademik takvimden kendisi anlar. (Ders programı ve final programı her sabah güncellenir.)

**Derslikler:** Bu sayfada bir dersliği seçerek o derslikte hangi derslerin işlendiğini haftalık program olarak görebilirsiniz. (Her sabah güncellenir.)

**Hocalar:** Bu sayfada bir hocanın 2019–20'den bu yana hangi dönemlerde hangi dersleri verdiğini, bu dönem verdiği dersleri, haftalık programını, e-posta adresini ve ofis numarasını görebilirsiniz. Hocanın Boğaziçi Çim sayfasına da tek tıkla gidebilirsiniz. (Dersler her sabah, e-posta ve ofis bilgileri dönem başlarında güncellenir.)

**Dersler:** Arama güz ve bahar dönemlerinin ikisinde birden yapılır ve her dersin hangi dönemde açıldığı etiketle gösterilir. Her dersin katalog açıklaması ve 2019–20'den bu yana dönem dönem hangi hocaların verdiği de listelenir; hoca adları hocanın sayfasına gider. Bu sayfa her ders için final tarihini, saatini ve dersliğini, syllabusu, şubeleri ve dersi veren hocaları gösterir. Dersin ön koşulları ve o dersi geçince alınabilen dersler de burada yer alır. Bounot ve NoteKnock'ta çıkmış sorusu ya da ders notu bulunan derslerde bu dosyalar dersin altında listelenir. Syllabuslar registration'daki "Desc." sayfasındaki dosyalara, hoca isimleri ve ders kodları ise Boğaziçi Çim'deki sayfalara bağlanır. (Dersler, final programı ve ön koşullar her sabah, syllabus linkleri her pazartesi, Bounot notları her gün güncellenir. NoteKnock listesi elle güncellenir.)

**Ders Planlayıcı:** Planlayıcıda gün ve saat seçerek o aralığa uyan dersleri bulabilir, çakışmaları kontrol edebilir ve çakışmasız taslak programlar oluşturabilirsiniz. Her dersin hangi kampüste olduğu takvimde görünür; arka arkaya iki ders farklı kampüsteyse planlayıcı uyarır. Her dersin syllabusu, ön koşulları ve çıkmış soruları da planlayıcının içinden açılabilir. Planlayıcı, Ömer Faruk Fidan'ın hazırladığı planlayıcının üzerine geliştirilmiştir. (Ders listesi her sabah güncellenir.)

**GNO Hesaplayıcı:** registration.bogazici.edu.tr'deki (OBİKAS) Academic Records sayfası kopyalanıp yapıştırıldığında ya da ekran görüntüsü yüklendiğinde hesaplayıcı bütün dönemleri, dersleri, kredileri ve notları kendisi okur. Dönem ortalamalarını ve genel not ortalamasını okulun yönetmeliğine göre hesaplar: tekrar edilen derslerde son not geçerlidir, P (geçer) notu alınan derslerin kredisi tamamlanır ama ortalamaya girmez. Notları değiştirerek farklı sonuçları deneyebilirsiniz. Bu dönem ve sonraki dönemler için dersleri tek tek ya da bölümünüzün hazır dönem programından seçerek ekleyebilir, beklediğiniz notlara göre her dönemin sonundaki GNO'nuzu ve hedeflediğiniz GNO için gereken ortalamayı görebilirsiniz. Transkript yalnızca kullanıcının tarayıcısında kalır ve hiçbir yere gönderilmez.

**Ring Saatleri:** Bu sayfada bir kampüs seçtiğinizde oradan kalkan ringlerin bütün saatlerini ve sıradaki ringin kaç dakika sonra kalktığını görebilirsiniz. (Saatler her sabah mekik sitesinden güncellenir.)

**Takvim ve Duyurular:** Bu sayfa akademik takvimi aylık takvim olarak gösterir ve üniversitenin farklı birimlerinin duyurularını tek bir listede toplar. Bütün duyurular Boğaziçi'nin resmi sitelerindeki asıl sayfalarına bağlanır. (Duyurular iki saatte bir, akademik takvim her sabah güncellenir.)

**ÇAP, Yan Dal ve Yatay Geçiş:** Bu sayfa güncel ÇAP, yan dal ve yatay geçiş başvurularını başvuru tarihleri ve okulun yayımladığı resmi PDF'lerle birlikte listeler. Okulun kontenjan ve başvuru koşulları PDF'lerini okuyup ÇAP, yan dal ve kurum içi yatay geçiş için program program tablo hâline getirir. Ana dalınızı seçtiğinizde başvurabileceğiniz ÇAP programlarını, GNO'nuzu girdiğinizde de şartını karşıladığınız programları gösterir. (Duyurular iki saatte bir kontrol edilir; yeni PDF yayımlanınca tablo kendiliğinden güncellenir.)

**Erasmus/Exchange:** Bu sayfa Uluslararası İlişkiler Ofisi'nin duyurularını ve Exchange ile Erasmus partner okullarını gösterir. Okulları dünya sıralamasına, ülkeye, bölüme ve dile göre filtreleyebilirsiniz. Her okul için yurt imkânı, yaşam maliyeti ve önceki yıllarda o okula kaç puanla gidildiği yer alır. BOUN Passport'ta hikâyesi olan okulların altında bu hikâyelerin kısa özetleri ve bağlantıları bulunur. (Ofis duyuruları iki saatte bir, okul bilgileri ise her yıl yeni liste açıklandığında güncellenir.)

## Nasıl çalışıyor

Sitenin sayfa yapısı ve görünümü (HTML ve CSS) `index.html` dosyasında, arayüzün bütün kodu (JavaScript) `app.js` dosyasındadır. Verinin büyük kısmı da `index.html` içinde bir JSON bloğu olarak durur. Ders açıklamaları ve geçmiş dönemlerin hoca bilgileri `veri/` klasöründe bölüm bölüm ayrı dosyalardadır; bunlar sadece ilgili sayfa açılınca indirilir. Sitenin bir sunucusu yoktur. Veriyi Python ile yazılmış `boun_refresh.py` betiği yeniler: betik GitHub Actions üzerinde her gün çalışır, okulun sitelerinden veriyi çeker ve bu dosyaları günceller. Ayrıntılar ve verinin elle nasıl yenileneceği [nasil-yapildi.md](nasil-yapildi.md) dosyasında anlatılmıştır.

BOUN Intelligence resmi bir site değildir. Kesin bilgiler için OBİKAS'a ve ilgili resmi sayfaya bakınız.

## Kaynaklar ve kaldırma talepleri

Proje, Boğaziçi Üniversitesi'nin resmi sitesi değildir ve verilerini aşağıdaki herkese açık kaynaklardan alır.

- Ders programı, derslikler ve şubeler https://registration.boun.edu.tr/scripts/schdepsel.asp adresinden alınır. Dönem dönem hoca geçmişi aynı sayfanın 2019–20'den bu yana arşivinden alınır.
- Ders açıklamaları https://bogazici.edu.tr/tr/pages/lisans-programlari/301 ve https://bogazici.edu.tr/tr/pages/lisansustu-programlari/302 adreslerindeki bölüm sayfalarının ders kataloğundan alınır. (Haftada bir güncellenir.)
- Bölümlerin dönem dönem ders programları https://bogazici.edu.tr/tr/pages/lisans-programlari/301 adresindeki lisans programı sayfalarından alınır.
- Dönem listesi https://registration.bogazici.edu.tr/buis/general/schedule.aspx adresinden alınır.
- Final programı https://registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx adresinden alınır.
- Ön koşullar https://registration.bogazici.edu.tr/requisiteframe.htm adresindeki ön koşul kontrolünden alınır.
- Syllabuslar registration'daki ders açıklama sayfalarından bulunur ve yalnızca dosyanın linki tutulur.
- Akademik takvim https://akademiktakvim.bogazici.edu.tr adresinden alınır.
- Duyurular bogazici.edu.tr ile Öğrenci İşleri, Uluslararası İlişkiler, SKS, Yurtlar, YADYOK, Kütüphane, Bilgi İşlem, Mediko ve Spor birimlerinin duyuru sayfalarından alınır. Duyuruların yalnızca başlığı, tarihi ve linki tutulur.
- ÇAP, yan dal ve yatay geçiş bilgileri https://bogazici.edu.tr/tr/announcements ve https://adaylar.bogazici.edu.tr adreslerinden alınır.
- Ring saatleri https://mekik.bogazici.edu.tr adresinden alınır.
- Hocaların e-posta ve ofis bilgileri bölüm sayfalarından, https://avesis.bogazici.edu.tr adresinden ve bogazici.edu.tr personel sayfalarından alınır.
- Çıkmış sorular ve ders notları https://www.bounot.com ve https://noteknock.com.tr adreslerinden alınır. Bu notların yalnızca başlığı, ders kodu ve linki tutulur; dosyalar indirilmez ve bu projede barındırılmaz.
- Erasmus/Exchange hikâyeleri https://www.bounpassport.com adresinden alınır ve kısa özetleri linkleriyle birlikte verilir.
- Hoca ve ders yorumları için https://bogazicicim.com adresine yalnızca link verilir, bu siteden veri çekilmez.
- Ziyaret sayısı Cloudflare Web Analytics ile tutulur. Bu araç çerez kullanmaz ve kişisel veri toplamaz.

Bir bilginin kaldırılmasını ya da düzeltilmesini istiyorsanız [GitHub Issues](https://github.com/bounintelligence/bounintelligence.github.io/issues) üzerinden yazabilirsiniz. İlgili kayıt en kısa sürede kaldırılır.

## Teşekkür

- Ders planlayıcı, Ömer Faruk Fidan'ın hazırladığı "Ders Planlayıcı" taslağının üzerine geliştirilmiştir.
- Boş derslik araması ve veri çekme yöntemi, [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik) projesinin üzerine geliştirilmiştir.
- Erasmus/Exchange hikâyeleri [BOUN Passport](https://www.bounpassport.com) sitesinden alınmıştır.
