<!-- SPDX-License-Identifier: GPL-3.0-or-later -->

# DDM32 Plus web güncelleyici: telsiz testi (W1-W4b)

Web güncelleyici (`web/`) şimdiye kadar yalnızca bilgisayarda, sahte telsize karşı denendi. Bu sayfa sahibin kendi
telsizinde (DM-32UV, birim .047, CH340 kablo, COM14) yapılacak adımları anlatır. Sıra W1, W2, W3, W4a'dır; bir adım
geçmeden sonrakine geçilmez. W3b ve W4b isteğe bağlıdır.

**Her adım için sahibin sohbette ayrı onayı gerekir** (AGENTS.md kural 1: port açma, flash yazma, yeniden başlatma).
Bir adımın onayı sonrakine geçmez.

Plan ve denetim tablosu: `docs/web-flasher-plan.md`. Sayfanın kendi kullanımı: `web/README.md`.

## 0. Before you start (her adımdan önce)

| Konu | Durum |
|---|---|
| Windows programı | Bu sayfada "Windows programı" = DDM32 Plus Rust programlayıcı 3.2.x. (C# programı emekli; kullanmayın.) |
| Telsizde | W1'den önce telsizde Ayarlar > Hakkında'ya bakın ve kurulu sürümü not edin. Bu sürüm, sayfanın listesindeki **yayımlanmış imzalı** bir sürüm olmalı. Yerel veya GitHub'a gönderilmemiş bir derleme "Denetle"de reddedilir; o durumda önce Windows programıyla imzalı bir sürüm kurun. |
| Sürüm listesi | Sayfanın 5. adımında gösterilen sürüm listesini kullanın; W3 için orada en az iki sürüm olmalı. Sayfaya yalnızca en yeni 3 sürümün zip'i konur: telsizdeki sürüm bunların arasında değilse onun zip'ini (ve imzalı listesini) 5. adımda elle seçmeniz gerekir. |
| Yedek | W2'den önce Windows programında **doğrulanmış bir yedek** olmalı (AGENTS.md kural 4): "Telsizi güncelle" sihirbazında sürümü seçip "Yeni yedek al (önerilen)" ve "Yedeği başlat" (sihirbaz sonra seçilen sürümü kurar; bu kurulum da ayrı onay ister). Yedek, telsizde DDM32 Plus kuruluyken alınmış olmalı: onarım "Son yedeği kullan (hızlı güncelleme)" ile bu yedekten yapılır. |
| Tarayıcı | Bilgisayarda Chrome veya Edge (Firefox ve Safari olmaz). |
| Kablo | CH340, Aygıt Yöneticisi'nde "USB-SERIAL CH340 (COM14)". USB çoklayıcı olmadan doğrudan bilgisayara. |
| Diğer programlar | Bağlanmadan önce Windows programını kapatın ("Canlı izleme" dahil); CPS ve sayfanın başka sekmeleri de kapalı. Port aynı anda yalnızca bir programa açılır. |
| Güç | Telsizin pili dolu; dizüstü şarjda; bilgisayarın uykuya geçmesi kapalı. |
| Günlük | Her adımdan sonra (W1, W2, ... ve sayfadaki her adımda bir hata olursa hemen) "Günlüğü kaydet". |

### Start the page locally (GitHub Pages henüz açık değil)

PowerShell, `E:\GIT-REPO\open25-dm32\firmware` klasöründe:

```powershell
node web/tools/fetch_releases.mjs                     # GitHub'daki herkese açık sürümler (yalnızca indirme)
# ya da: node web/tools/fetch_releases.mjs --from-local pc/dist
cd web
python -m http.server 8000 --bind 127.0.0.1
```

Chrome veya Edge'de `http://127.0.0.1:8000/` adresini açın. Başlangıçta üstteki durum kutusunda şunlar görünmeli:
"Tarayıcı uygun.", "RAM monitörü yüklendi, SHA-256 doğru.", "... imzalı sürüm listesi doğrulandı; sayfada 3 yazılım
dosyası var." 5. adımdaki listede sürümler (ör. 1.2.3, 1.2.2, 1.2.1) görünmeli. Test bitince sunucuyu Ctrl+C ile
kapatın.

Sayfadaki adım ve düğme adları: 1 "Portu seç ve aç", 2 "Telsiz kapalı: başla", 3 "İki kez oku" (ve isteğe bağlı
"Okumayı dosyaya kaydet"), 4 "Denetle", 5 "Bunu kullan" veya dosyaları elle seçme, 6 "Planı hazırla", 7 "Anladım"
kutusu ve "Yaz", 8 "Yeniden başlat", 9 "Portu kapat"; en altta "Günlüğü kaydet".

### What to send back (her adımda)

- Kaydedilmiş günlük dosyası (`ddm32-web-log-....txt`, "Günlüğü kaydet"; her adımdan sonra bir tane).
- Aşağıdaki "Not edin" satırları.
- Bir hata olduysa ekranda görünen kırmızı metin (ekran görüntüsü yeterli).
- Okuma dosyasını (`ddm32-program-flash-....bin`) **göndermeyin**: telsize özeldir. Yalnızca SHA-256'sı günlükte zaten
  vardır.

## W1. Read only (yalnızca okuma)

Bu adım için sahibin sohbette ayrı onayı gerekir. Telsize hiçbir şey yazılmaz.

Ön koşul: bölüm 0. (Yedek bu adım için gerekmez.)

Adımlar:

1. Telsizi KAPATIN. Kabloyu takın.
2. 1. adım: "Portu seç ve aç". Açılan pencerede "USB-SERIAL CH340 (COM14)" seçin. Beklenen: "Port açık: 115200 8N1,
   DTR/RTS kapalı."
3. Telsiz kapalıyken 2. adım: "Telsiz kapalı: başla". Sonra telsizi normal açın (tuşa basmadan). Sayfa 120 saniye
   bekler. Yükleyici kipinde telsizin ekranı karanlık kalır veya donmuş görünür: bu normaldir, telsiz bozulmadı.
4. Beklenen günlük satırları (sırasıyla, aralarda başkaları da olabilir):
   - `waiting for the boot ROM: switch the radio on now`
   - `boot ROM greeting seen`
   - `boot ROM answered; loading the ...-byte monitor (... blocks)`
   - `monitor v... running`
   - `monitor configured for the DM-32UV (clock ... MHz)`
   - `program flash JEDEC c84014, data flash JEDEC ef4018`
   - ekranda: "Monitör çalışıyor. Kart: DM-32UV (kart 1) ..."
5. 3. adım: "İki kez oku". Beklenen: `read 1: SHA-256 ...`, `read 2: SHA-256 ...` (ikisi aynı), "İki okuma aynı",
   "Veri çipi: 4096 bölüm CRC'si okundu".
6. "Okumayı dosyaya kaydet": dosyayı kaydedin (kendinizde kalsın).
7. 4. adım: "Denetle". Beklenen: "Classic düzeni, geçerli codec bölümü (etiket 47), imzalı DDM32 Plus sürümü X".
8. 5. adım: telsizdeki sürümün **aynısını** seçip "Bunu kullan". 6. adım: "Planı hazırla". Beklenen: "Telsizde zaten
   bu sürüm var: hiçbir bölüm değişmez." ve günlükte `CHECKPOINT plan fixed: 0 sector(s)`.
9. 7. adıma **dokunmayın**. 9. adım: "Portu kapat". Beklenen: "Port kapandı. Telsize hiçbir şey yazılmadı ...".
10. Telsizi kapatıp açın: normal açılmalı. "Günlüğü kaydet".

Geçti sayılır: 2-8 hatasız; iki okuma aynı; denetim telsizdeki sürümü doğru tanıdı; telsiz sonra normal açıldı.

Not edin:

- Yükleyici kipine giriş **ilk denemede** oldu mu? Olmadıysa kaç denemede ve hangi hata metniyle?
- Telsizi açtıktan monitörün çalışmasına kadar geçen süre; iki okumanın ve CRC okumasının süresi (günlükteki saatlerden).
- DTR/RTS ile ilgili bir sorun: telsiz port açılınca kendiliğinden kapanıp açıldı mı, veya yükleyici kipine girmek
  yerine normal açıldı mı ("Telsiz kendi yazılımını başlattı")?
- Günlükte `the cable echoes what the page sends` satırı var mı?

## W2. Same-version reflash (aynı sürümü yeniden yazma)

Bu adım için sahibin sohbette ayrı onayı gerekir. Silme ve yazma beklenmez, ama yazma kapısı ve yeniden başlatma
ilk kez gerçek telsizde çalışır.

Ön koşul: W1 geçti; Windows programıyla alınmış doğrulanmış yedek var.

Adımlar:

1. W1'in 1-5. adımları (kaydetme isteğe bağlı), sonra 4. adım "Denetle".
2. 5. adım: telsizdeki sürümün aynısı, "Bunu kullan". 6. adım: "Planı hazırla" → "hiçbir bölüm değişmez".
3. 7. adım: "Anladım" kutusunu işaretleyin, "Yaz", son onay penceresinde (0 bölüm) Tamam.
4. Beklenen: "Değişen bölüm yok: hiçbir şey silinmedi ve yazılmadı." ve "Doğrulandı: 1 MiB program belleği hedefle aynı
   ...". Günlükte `CHECKPOINT writes started: 0 sector(s), 0 erase/program command(s)` ve `CHECKPOINT verified: ...`.
   Bu sırada 1 MiB yeniden okunur ve 4096 CRC yeniden okunur.
5. 8. adım: "Yeniden başlat". Beklenen: `CHECKPOINT restart sent (7 register writes)`; telsiz kendiliğinden açılır.
6. 9. adım: "Portu kapat". "Günlüğü kaydet".

Geçti sayılır: sıfır silme/yazma; doğrulama geçti; telsiz yeniden başlatmayla normal açıldı; ayarlar ve kanallar
yerinde.

Not edin: son doğrulamanın süresi; yeniden başlatmadan sonra telsiz kendiliğinden açıldı mı, yoksa kapatıp açmak mı
gerekti; günlükte `connection lost` satırı var mı (yeniden başlatmadan sonra beklenebilir).

## W3. Real update (iki imzalı sürüm arasında gerçek güncelleme)

Bu adım için sahibin sohbette ayrı onayı gerekir. Telsize yazılır.

İlk gerçek yazma bir **yükseltmedir** (yeni sürüme geçiş), eski sürüme dönüş değil.

Ön koşul: W2 geçti; doğrulanmış yedek var. Sürüm listesinde en az iki sürüm. Önce Windows programıyla bir önceki
sürümü (A, ör. 1.2.2) kurun ("Telsizi güncelle"); bu kurulum da ayrı onay ister. Sonra bu sayfa telsizi en yeni sürüme
(B, ör. 1.2.3) yükseltir. A ve B'nin ayar ve kanal biçimleri aynı olmalı (1 / 1); farklıysa sayfa kırmızı uyarı
gösterir, o durumda durun ve sorun.

Adımlar:

1. Telsizde Ayarlar > Hakkında: A görünmeli. W1'in 1-5. adımları, 4. adım "Denetle" (A tanınmalı).
2. 5. adım: B, "Bunu kullan". 6. adım: "Planı hazırla". Beklenen: "N bölüm değişir (0xC000–0x...)", "Önyükleme alanı
   değişmez: evet", "Codec bölümü değişmez: evet", "Sıra: 0xC000'i sil; ...". Eski sürüme dönüş uyarısı **olmamalı**.
3. 7. adım: "Anladım"; "Yaz"; son onay.
4. Yazma sırasında sekmeyi önde tutun, kabloya dokunmayın. Beklenen günlük, sırasıyla:
   - `CHECKPOINT writes started: N sector(s), ...`
   - ilk olarak `CHECKPOINT sector 0xC000 erase: read back OK`
   - değişen her bölüm için `CHECKPOINT sector 0x... erase + program: read back OK`
   - en son `CHECKPOINT sector 0xC000 program: read back OK`
   - sonra `CHECKPOINT all ... planned command(s) sent once, in order` ve `CHECKPOINT verified: ...`
5. 8. adım: "Yeniden başlat". 9. adım: "Portu kapat". "Günlüğü kaydet".
6. Telsizde Ayarlar > Hakkında: B görünmeli. Ayarlar, kanallar, kalibrasyon (ör. bilinen bir kanalda alış) yerinde.
7. Harita paketi: sayfa harita paketinin güncellenmediğini söyler. Sürüm farklıysa telsiz uyarı gösterebilir; bu
   beklenir (gerekirse DOTA veya Windows programıyla yükleyin).

Geçti sayılır: yazma ve doğrulama hatasız; telsiz açıldı; Hakkında'da B; ayarlar ve kanallar yerinde.

Not edin: bölüm sayısı; süreler ayrı ayrı (giriş, iki okuma, yazma, son doğrulama, yeniden başlatma); toplam süre.

## W3b. Downgrade (isteğe bağlı: eski sürüme dönüş)

Bu adım için sahibin sohbette ayrı onayı gerekir. Telsize yazılır.

Ön koşul: W3 geçti. Aynı yolla B'den A'ya dönün: 6. adımda "Eski bir sürüme dönüyorsunuz" uyarısı, 7. adımda ek onay
kutusu çıkar; ikisini de işaretleyin. Beklenen günlük satırları W3'teki gibi. Sonra Hakkında'da A; ayarlar ve kanallar
yerinde. "Günlüğü kaydet".

## W4a. Cable pulled during the final check (önerilen: son denetimde kabloyu çekme)

Bu adım için sahibin sohbette ayrı onayı gerekir. Telsize yazılır; kablo, bütün yazmalar bittikten sonra çekilir.

Ön koşul: W3 geçti; doğrulanmış yedek var; Windows programı hazır. Değişen bölümü olan bir yükseltme seçin (W3 gibi:
önce Windows programıyla A'yı kurun, sonra bu sayfayla B'ye).

Adımlar:

1. W3'ün 1-3. adımları: plan, "Anladım", "Yaz", son onay.
2. Günlükte `CHECKPOINT all ... planned command(s) sent once, in order` satırını bekleyin. Bu satırdan sonra, ilerleme
   çubuğu sonraki kısmındayken (son denetim okuması) USB kablosunu **bilgisayar tarafından** çekin.
3. Beklenen: sayfa hemen durur ve kilitlenir; "Durdu: Bağlantı koptu ..." ve kırmızı "Onarım" kutusunda yeni metin:
   "Tüm yazma komutları gönderildi ve her bölüm geri okunup doğru çıktı, ama son denetim bitmedi veya geçmedi ...".
   ("Yazma yarıda kaldı" metni **görünmemeli**.) Günlükte `CHECKPOINT STOPPED (after Y of Y planned frames)`.
   Yeniden başlatma **gönderilmez** (günlükte `CHECKPOINT restart sent` yok); "Yaz" ve "Yeniden başlat" kilitli kalır.
4. "Günlüğü kaydet". Kabloyu yeniden takın. Telsizi kapatıp açın.
5. Beklenen: telsiz yeni sürümle (B) açılır; Hakkında'da B.
6. Sayfayı yenileyin ve W1'i yeniden yapın (ayrı onayla): 4. adım "Denetle" B'yi tanımalı. 7. adıma dokunmayın;
   "Portu kapat". "Günlüğü kaydet".

Geçti sayılır: sayfa çekilen kabloda durdu, kilitlendi, yeniden başlatma göndermedi ve recovery_unverified metnini
gösterdi; telsiz kapatıp açınca B ile açıldı; W1 B'yi tanıdı; ayarlar ve kanallar yerinde.

Not edin: kablo çekildiğinde günlükteki son satırlar; Onarım kutusundaki metin (ekran görüntüsü).

## W4b. Cable pulled mid-write (isteğe bağlı, başka bir gün: yazma sırasında kabloyu çekme)

Bu adım için sahibin sohbette ayrı onayı gerekir. Telsiz bilerek yarım yazılmış bırakılır; onarılana kadar
açılmayabilir.

Ön koşul: W4a geçti. Onarım yolu ("Son yedeği kullan (hızlı güncelleme)") önce bu telsizde ayrıca doğrulanmış olmalı.
Taze, doğrulanmış bir yedek var (telsizde DDM32 Plus kuruluyken alınmış). İkinci geri dönüş olarak laboratuvarın kurtarma
araçları hazır (`tools/install_firstboot.py --restore-stock --use-saved-backup`, ROADMAP.md).

Adımlar:

1. W3 gibi başlayın: değişen bölümü olan bir yükseltme, plan, "Anladım", "Yaz".
2. Günlükte ilk `CHECKPOINT sector ... read back OK` satırı göründükten hemen sonra USB kablosunu bilgisayar
   tarafından çekin.
3. Beklenen: sayfa hemen durur; "Durdu: Bağlantı koptu ..." ve kırmızı "Onarım" kutusu ("Yazma yarıda kaldı ...").
   Günlükte `CHECKPOINT STOPPED (after X of Y planned frames)`. Sayfa kendiliğinden yeniden denemez.
4. "Günlüğü kaydet". Kabloyu yeniden takın. Telsizi kapatıp açın ve ne olduğunu not edin (açılmayabilir, takılabilir;
   bu beklenir).
5. Onarım (ayrı onayla): Windows programı, "Telsizi güncelle", "Son yedeği kullan (hızlı güncelleme)" ile bir sürüm
   kurun. "Yedeksiz kur (riskli)" telsizde DDM32 Plus arar ve yarım yazılmış telsizi reddedebilir; reddederse durun ve
   günlüğü gönderin.
6. Telsiz normal açılmalı; Hakkında'da kurulan sürüm; ayarlar, kanallar, kalibrasyon yerinde.

Geçti sayılır: sayfa durdu, kilitlendi, onarım metnini gösterdi ve yeniden denemedi; telsiz Windows programıyla
onarıldı ve normal açıldı; veri çipi (ayarlar, kanallar) değişmedi.

Not edin: kablo çekildiğinde günlükteki son satırlar; telsizin onarımdan önceki hali; onarımın süresi.

## Results (sonuçlar)

| Adım | Tarih | Sürümler | Sonuç | Not |
|---|---|---|---|---|
| W1 | 2026-12-21 | 1.2.2 kurulu | GEÇTİ | CH340 COM14, Chrome, yerel sunucu. Yükleyici kipine girildi; iki okuma aynı (SHA-256 fdecd11f…af1d); 4096 veri çipi CRC okundu; Denetle: Classic yerleşimi, codec etiketi 47, imzalı DDM32 Plus 1.2.2. |
| W2 | 2026-12-21 | 1.2.2 → 1.2.2 | GEÇTİ | "Değişen bölüm yok"; son denetim tamam (program = hedef, codec ve veri çipi CRC'leri değişmedi); yeniden başlatma, telsiz açıldı, Hakkında 1.2.2. |
| W3 | 2026-12-21 | 1.2.2 → 1.2.3 | GEÇTİ | Sahip: "telsize yazdı ve oldu"; Hakkında 1.2.3. Plan ekranı ve günlük kaydedilmedi, bu adımın günlüğü yok. |
| W3b | | | | |
| W4a | | | yapılmadı | |
| W4b | | | yapılmadı | |
