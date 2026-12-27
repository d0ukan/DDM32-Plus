<div align="center">

<img src="images/ddm32/splash.png" alt="DDM32 Plus açılış ekranı, koyu ve açık tema" width="480">

# DDM32 Plus

**Baofeng DM-32UV için Türkçe, açık kaynak firmware.**
P25, DMR, YSF, NXDN, dPMR, APRS, çevrimdışı Türkiye haritası, uydu takibi ve daha fazlası.

**d0ukan · TA2DOU**

[![Lisans: GPL-3.0-or-later](https://img.shields.io/badge/lisans-GPL--3.0--or--later-blue)](LICENSING.md)
[![Temel: Open25-DM32](https://img.shields.io/badge/temel-Open25--DM32%20r13-6f42c1)](https://github.com/tylerwatt12/Open25-DM32)
[![Sürüm: v1.2.3](https://img.shields.io/badge/s%C3%BCr%C3%BCm-v1.2.3-green)](https://github.com/d0ukan/DDM32-Plus/releases/tag/v1.2.3)

**Türkçe** · [English](README.en.md)

</div>

> [!CAUTION]
> **Önce okuyun.** DDM32 Plus resmî olmayan, deneysel bir yazılımdır; Baofeng, RadioFoundry veya Open25-DM32 ile
> bağlantısı yoktur.
>
> - Firmware yüklemek telsizi **bozabilir**, kalibrasyonu ve kanalları silebilir, garantiyi bitirebilir.
> - Yazılım **"olduğu gibi"** verilir, hiçbir garanti yoktur. **Tüm risk ve sorumluluk sizindir.** Geliştiriciler
>   (d0ukan / TA2DOU) hiçbir arıza, hasar veya veri kaybından sorumlu değildir.
> - Yayın (TX) yalnızca **lisansla ve izinli frekanslarda** yasaldır. Acil durum haberleşmesi için bu yazılıma
>   güvenmeyin.
> - Yüklemeden önce **tam yedek** alın (programlayıcı bunu kendisi yapar).
>
> Bu yazılımı kullanan, bu koşulları kabul etmiş sayılır. Kabul etmiyorsanız kullanmayın.

## Bu nedir?

DM-32UV telsizinin içindeki yazılımın yerine geçen, baştan sona Türkçe bir firmware. Telsize P25 dahil birçok dijital
mod, harita, röle listesi, uydu takibi ve onlarca araç ekler. İngilizce arayüz de seçilebilir.

- **Son sürüm:** [v1.2.3-app3.2.1](https://github.com/d0ukan/DDM32-Plus/releases/tag/v1.2.3-app3.2.1) (2026-12-17): firmware 1.2.3, programlayıcı 3.2.1.
- **Beta:** [v1.2.4-beta.2](https://github.com/d0ukan/DDM32-Plus/releases/tag/v1.2.4-beta.2) (2026-12-28): kablodaki gürültü artık PTT'ye basamaz; yarım kalan CPS isteği reddedilir (iki hata da önceki tüm sürümlerde var; güncelleyene kadar programlama yapmadığınızda kabloyu çıkarın). Beta.1'den: Araçlar > Tarama'da çok P25 kanallı bölge düzeltmesi, Son çağrılar'da birden çok P25 çağrısını dinleme, aramada ğ ı ş. **Telsizde henüz denenmedi.**
- **Web'den güncelleme (beta):** **https://d0ukan.github.io/DDM32-Plus/**: yalnızca zaten DDM32 Plus çalışan bir
  telsizi Chrome veya Edge ile günceller. Ayrıntı aşağıda.
- **Ne kadar denendi:** v1.0.0'dan beri kararlı sürüm. Her özellik bilgisayarda testlerden geçer, ama **1.0.2'den
  sonraki birçok yenilik telsizde henüz tam denenmedi**. Hangi sürümde neyin telsizde denendiği
  [CHANGELOG.md](CHANGELOG.md) içinde; telsiz test listesi [`docs/plus-radio-test.md`](docs/plus-radio-test.md).

## Kurulum (Windows 10/11)

1. [Son sürüm sayfasından](https://github.com/d0ukan/DDM32-Plus/releases/latest) **yalnızca**
   `DDM32Plus-Setup-<sürüm>.exe` dosyasını indirip çalıştırın. Diğer dosyalar programın kendisi içindir.
   Windows "bilinmeyen yayıncı" derse: **Ek bilgi → Yine de çalıştır**.
2. Programı açın, **Türkçe** seçin.
3. Kabloyu (CH340) takın, **Telsizi güncelle**'ye basın ve adımları izleyin. Program önce yedek alır, neyin
   değişeceğini gösterir, telsizi ne zaman kapatıp açacağınızı söyler.

Yedekler programın `backups` klasöründe kalır; güncellemede ve kaldırmada silinmez. Program istenirse eski sürüme
veya telsizin orijinal yazılımına da geri döner.

Daha fazlası: programlayıcı [`rust/README.md`](rust/README.md) (kaynak: [`rust/`](rust/)), eski Windows programı
[`win/README.md`](win/README.md) ve [`win/docs/kullanim.md`](win/docs/kullanim.md), eski Python programı
[`pc/`](pc/) (yedekleri `%LOCALAPPDATA%\DDM32Plus` içinde; yeni program da bulur).

## Web'den güncelleme (beta)

[`web/`](web/) klasöründe, kurulu bir DDM32 Plus'ı tarayıcıdan güncelleyen bir sayfa var: yalnızca **zaten DDM32 Plus
çalışan** bir telsizi, bilgisayarda **Chrome veya Edge** ile (Web Serial) günceller. Stoktan ilk kurulum, yedek, geri
yükleme ve veri paketleri yine Windows programındadır.

Sayfa beta olarak yayında: **https://d0ukan.github.io/DDM32-Plus/**. Okuma, aynı sürümü yazma ve 1.2.2'den 1.2.3'e
güncelleme gerçek telsizde denendi; yazma sırasında kablo kopması henüz denenmedi. Bir şey ters giderse onarım Windows
programıyladır; emin değilseniz onu kullanın. Sayfa açılıp boş kalırsa **Ctrl+Shift+R** ile yeniden yükleyin.
Sayfa önce son kararlı sürümü seçer; 1.2.4-beta.2 listede var ama yalnızca elle seçilir. Ayrıntılar: [`web/README.md`](web/README.md).

## Neler var?

**Modlar**

| Mod | Dinleme | Konuşma | Frekans tarama |
| --- | :---: | :---: | :---: |
| FM / AM | ✅ | ✅ FM | — |
| DMR Tier I (446 MHz direkt; yasal sınır 0,5 W, firmware sınırlamaz) | ✅ | ✅ | ✅ |
| DMR Tier II | ✅ | ✅ | ✅ |
| DMR Tier III / Trunk | ✅ takip \* | — | — |
| P25 Faz 1 | ✅ | ✅ | ✅ |
| P25 Trunk (Faz 1) | ✅ takip \* | — | — |
| P25 Faz 2 (TDMA) | ❌ bu donanımda mümkün değil \*\* | — | — |
| YSF (C4FM) | ✅ | — (deneysel, yalnızca kendi derlemenizde) | ✅ |
| NXDN48 | ✅ | — | ✅ |
| dPMR | ✅ | — | 🕓 Planlandı |

\* Trunk: kontrol kanalını takip edip konuşmaları dinler (Araçlar > P25 trunk / DMR trunk). Bilgisayarda test edildi,
telsizde henüz denenmedi.

\*\* P25 Faz 2 araştırıldı: H-DQPSK 6000 sembol/s gerekiyor; bu telsizin modemi 4800 sembol/s ile sınırlı ve
ses yolu yetmiyor ([`docs/plus.md`](docs/plus.md)). Yeni bir yol bulunursa yeniden bakılır.

Frekans tarama: **P25 arama**, **DMR arama** ve P25 / DMR / YSF / NXDN'i birlikte bulan **Tüm dijital arama**
(Araçlar). Kendi aralığınızı ve adımınızı girersiniz, bulunanlar listelenir.

**Dinleme**
- 2–6 kanalı aynı anda izleme (ana ekranda A–F satırları).
- VFO'da her mod: frekansı yaz, modu seç.
- Hızlı kanal tarama, öncelikli kanal, P25 / DMR / tüm dijital arama, spektrum.
- P25'te NAC hem hex hem desimal, alınan NAC ana ekranda, RX grup listeleri.

**Harita ve konum**
- Çevrimdışı Türkiye haritası: 81 il, 973 ilçe, 252 röle, havalimanları, APRS istasyonları.
- Otomatik röle taraması ve otomatik havalimanı taraması (1.2.0).
- APRS gönderme / alma, mesaj, SOS, GPS ile hedefe gitme, Güneş ve Ay.
- Uydular ve ISS: geçiş zamanı, alarm, Doppler düzeltmeli takip, gökyüzü grafiği. ISS rölesi üzerinden konuşma
  (Araçlar > ISS, 1 tuşu ile "437.800 röle": dinle 437.800, konuş 145.990, 67 Hz; 1.2.2, telsizde henüz denenmedi).
  Röle takibinden sonra telsiz VFO'da kalır (VFO ayarlarınızın yerine röle frekansları yazılır); kanalınıza kendiniz
  dönün. Ana ekranda basılı `4` ve "ISS tepede" penceresi yalnızca 145.800'ü dinler; konuşmak için Araçlar > ISS'te
  röleyi seçip OK'e basın.

**Araçlar**
- DOTA Transfer: kanalları başka bir DDM32 Plus telsize havadan gönderme (beta).
- Çapraz bant rölesi, son çağrılar, hava bandı izleme, ton bulucu, DTMF, CW, POCSAG, ACARS, SSTV alma, MMDVM
  hotspot ve daha fazlası.
- Basılı tutma tuşları: ana ekranda bir rakamı basılı tutunca seçtiğiniz araç açılır (`4` = ISS).

Telsizde kullanım kılavuzu (Türkçe): [`docs/kullanim-telsiz.md`](docs/kullanim-telsiz.md).
Tüm teknik ayrıntılar: [`docs/plus.md`](docs/plus.md).

<details>
<summary><b>Ekran görüntüleri</b> (bilgisayar simülatöründen, uydurma verilerle, İngilizce arayüz)</summary>

| Çoklu izleme | C'de bir çağrı |
| :---: | :---: |
| ![Dört satırlı çoklu izleme](images/ddm32/multiwatch.png) | ![Çoklu izleme, C satırında çağrı](images/ddm32/multiwatch-call.png) |

| NAC'li P25 çağrısı | P25 RX grup listesi | P25 arama | Tüm dijital arama |
| :---: | :---: | :---: | :---: |
| ![P25 çağrısı](images/ddm32/home-p25-call.png) | ![RX grup listesi](images/ddm32/rx-list.png) | ![P25 arama](images/ddm32/search-p25.png) | ![Tüm dijital arama](images/ddm32/search-all.png) |

| Haritada APRS | İz | Röle seçimi |
| :---: | :---: | :---: |
| ![Haritada APRS](images/ddm32/map-aprs.png) | ![Haritada iz](images/ddm32/map-track.png) | ![Haritada röle](images/ddm32/map-repeater.png) |

| ISS sayfası | Gökyüzü grafiği | Güneş ve Ay |
| :---: | :---: | :---: |
| ![ISS sayfası](images/ddm32/iss-page.png) | ![Gökyüzü grafiği](images/ddm32/sky-plot.png) | ![Güneş ve Ay](images/ddm32/sun-moon.png) |

| Çapraz bant (DMR) | Çapraz bant (P25 / NXDN) | Bölgeden seçim | Bölümler serbest |
| :---: | :---: | :---: | :---: |
| ![Çapraz bant formu](images/ddm32/xband-dmr-sides.png) | ![Çapraz bant modları](images/ddm32/xband-modes.png) | ![Bölgeden seçim](images/ddm32/xband-pick.png) | ![Bölümler serbest](images/ddm32/xband-free.png) |

| Form (üst) | Soru | A'da dinleme | B'de gönderme |
| :---: | :---: | :---: | :---: |
| ![Form üst](images/ddm32/xband-form.png) | ![Soru](images/ddm32/xband-question.png) | ![A'da dinleme](images/ddm32/xband-home.png) | ![B'de gönderme](images/ddm32/xband-sending.png) |

| Araçlar | Araçlar, diğer simgeler | Ayarlar > Tuşlar | Basılı tutma ipucu |
| :---: | :---: | :---: | :---: |
| ![Araçlar](images/ddm32/tools.png) | ![Araçlar simgeler](images/ddm32/tools-more.png) | ![Tuşlar](images/ddm32/keys-hold.png) | ![İpucu](images/ddm32/home-holdhint.png) |

| Havalimanları | Deniz VHF |
| :---: | :---: |
| ![Havalimanları](images/ddm32/airfields.png) | ![Deniz VHF](images/ddm32/marine.png) |

| Son çağrılar | APRS istasyonu | Veri paketleri | DOTA frekansı |
| :---: | :---: | :---: | :---: |
| ![Son çağrılar](images/ddm32/lastcalls.png) | ![APRS istasyonu](images/ddm32/aprs-station.png) | ![Veri paketleri](images/ddm32/about-packs.png) | ![DOTA frekansı](images/ddm32/dota-freq.png) |

| Arama aralığı | Kanal silme | Desimal NAC |
| :---: | :---: | :---: |
| ![Arama aralığı](images/ddm32/search-range.png) | ![Kanal silme](images/ddm32/delete-channel.png) | ![Desimal NAC](images/ddm32/nac-decimal.png) |

</details>

## Gelecekte

Bunlar **plan**, söz değil; sıra ve tarih değişebilir.

- **Daha hızlı P25 arama**: P25 sinyalini yazılımla tanıyarak frekans başına bekleme süresini kısaltmak.
- **dPMR frekans tarama**.
- **Röle listesi**: NXDN röleleri, DMR rölelerinde tek slot ve renk kodu bilgisi.
- **İki telsizle testler**: DOTA Transfer ve Çapraz bant'ın gerçek iki telsiz arasında denenmesi.
- **Programlayıcı**: Linux ve macOS paketleri.
- **Gerçek telsiz fotoğrafları** ve 1.0.2'den sonraki yeniliklerin telsizde tam denenmesi.

## Nereden geliyor?

```
RadioFoundry (MIT)  ──►  Open25-DM32 Classic r13 (MIT)  ──►  DDM32 Plus (GPL-3.0-or-later)
```

DDM32 Plus bağımsız bir çatallamadır (fork); RadioFoundry veya Open25-DM32'nin resmî sürümü **değildir**. Sorunları
upstream projelere değil, [buraya](https://github.com/d0ukan/DDM32-Plus/issues) yazın. Upstream'in kendi README'si:
[`docs/UPSTREAM-README.md`](docs/UPSTREAM-README.md).

## Kendiniz derlemek isterseniz

Upstream'in [`BUILD.md`](BUILD.md) adımları (csky-elf araç zinciri), sonra:

```sh
python3 tools/build_radiofoundry.py --plus --public --stack-check --verify-rebuild
make test
```

## Lisans ve teşekkür

- Upstream dosyaları **MIT**, DDM32 Plus eklemeleri ve firmware imajı **GPL-3.0-or-later**:
  [`LICENSING.md`](LICENSING.md).
- Üçüncü taraf kod ve veriler: [`THIRD_PARTY.md`](THIRD_PARTY.md) (RadioFoundry, Open25-DM32, FreeRTOS,
  DM32-nxdn-p25, MMDVMHost, dsdcc, Natural Earth, GeoNames, OurAirports, RadioID.net, TRAC, CelesTrak).
- Bu çalışmanın temelini oluşturan RadioFoundry ve Open25-DM32 geliştiricilerine teşekkürler.
