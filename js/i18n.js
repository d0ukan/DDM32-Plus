// SPDX-License-Identifier: GPL-3.0-or-later
// The page's texts in Turkish and English, and the error texts by FlashError.code.
// Names used across texts (keep them equal to the buttons): step 1 "Portu seç ve aç", step 2 "Telsiz kapalı: başla",
// step 4 "Denetle", step 9 "Portu kapat"; the Windows program (the DDM32 Plus Rust programmer 3.2.x,
// rust/crates/ddm32-gui/src/i18n.rs): its "Telsizi güncelle" page (home_update), "Yeni yedek al (önerilen)" (c_new),
// "Son yedeği kullan (hızlı güncelleme)" (c_quick), "Yedeksiz kur (riskli)" (c_none) and "Canlı izleme" (home_live)
// (English: "Update the radio", "Take a new backup (recommended)", "Use the last backup (quick update)", "Install
// without a backup (risky)", "Live view").

const T = {
	title: { tr: "DDM32 Plus web güncelleyici", en: "DDM32 Plus web updater" },
	lang_switch: { tr: "English", en: "Türkçe" },
	test_banner: {
		tr: "BETA: bu sayfa telsize yazar. Okuma, aynı sürümü yazma ve 1.2.2'den 1.2.3'e güncelleme gerçek bir telsizde denendi; yazma sırasında kablo kopması henüz denenmedi. Bir şey ters giderse onarım Windows programıyladır. Emin değilseniz Windows programını kullanın.",
		en: "BETA: this page writes to the radio. Reading, rewriting the same version and updating 1.2.2 to 1.2.3 were tried on a real radio; a cable lost during a write has not been tried yet. If something goes wrong, recovery is with the Windows program. If in doubt, use the Windows program.",
	},
	only_plus: {
		tr: "Yalnızca DDM32 Plus kurulu bir telsizi günceller. Stok yazılımdan ilk kurulum, yedek, geri yükleme ve veri paketleri için Windows programını kullanın.",
		en: "It only updates a radio that already runs DDM32 Plus. For a first install from stock firmware, backups, restore and data packs use the Windows program.",
	},
	key_id: {
		tr: "İmza anahtarı kimliği: {id}. Bu sayfayı yalnızca resmi adresinden veya kendi bilgisayarınızdan açın.",
		en: "Signing key id: {id}. Open this page only from its official address or from your own computer.",
	},

	// help block (collapsed)
	help_title: { tr: "Yardım: başlamadan önce okuyun", en: "Help: read before you start" },
	help_does: {
		tr: "Ne yapar: DDM32 Plus kurulu telsizi, programlama kablosuyla imzalı başka bir DDM32 Plus sürümüne geçirir. Yalnızca değişen 4 KiB bölümleri yazar. Önyükleyiciye, codec bölümüne ve veri çipine (ayarlar, kanallar, kalibrasyon) hiç yazmaz.",
		en: "What it does: it moves a radio that runs DDM32 Plus to another signed DDM32 Plus release over the programming cable. It writes only the 4 KiB sectors that change. It never writes the bootloader, the codec slot or the data chip (settings, channels, calibration).",
	},
	help_not: {
		tr: "Ne yapmaz: stok yazılımdan ilk kurulum, yedek alma, geri yükleme ve veri paketleri (RadioID, harita, hava bandı). Bunlar Windows programındadır.",
		en: "What it does not do: a first install from stock firmware, backups, restore and data packs (RadioID, map, air band). These are in the Windows program.",
	},
	help_browser: {
		tr: "Tarayıcı: bilgisayarda Chrome veya Edge. Telefon, Firefox ve Safari olmaz.",
		en: "Browser: Chrome or Edge on a computer. Phones, Firefox and Safari do not work.",
	},
	help_port: {
		tr: "Windows'ta CH340 sürücüsü gerekir (Windows programı çalışıyorsa sürücü kuruludur). Doğru port: Aygıt Yöneticisi > Bağlantı noktaları (COM ve LPT) altında \"USB-SERIAL CH340 (COMx)\". Kabloyu çıkarınca kaybolan, takınca geri gelen port odur.",
		en: "On Windows the CH340 driver is needed (if the Windows program works, it is installed). The right port: Device Manager > Ports (COM & LPT) shows \"USB-SERIAL CH340 (COMx)\". It is the port that disappears when you unplug the cable and comes back when you plug it in.",
	},
	help_close: {
		tr: "Önce Windows programını (\"Canlı izleme\" dahil), CPS'i ve bu sayfanın başka sekmelerini kapatın: port aynı anda yalnızca bir programa açılır.",
		en: "First close the Windows program (including \"Live view\"), the CPS and other tabs of this page: the port opens for one program at a time.",
	},
	help_entry: {
		tr: "Yükleyici kipi (2. adım): kablo takılıyken telsizi kapatın, \"Telsiz kapalı: başla\" düğmesine basın, sonra telsizi normal şekilde açın (hiçbir tuşa basmadan).",
		en: "Loader mode (step 2): with the cable plugged in, switch the radio off, press \"The radio is off: start\", then switch the radio on normally (no buttons held).",
	},
	help_front: {
		tr: "Tüm işlem 6-10 dakika sürebilir. Sekmeyi önde tutun, başka sekmeye geçmeyin, bilgisayarı uyutmayın; dizüstü bilgisayarı şarja takın.",
		en: "The whole run can take 6-10 minutes. Keep the tab in front, do not switch tabs, do not let the computer sleep; plug a laptop into power.",
	},
	help_stop: {
		tr: "Yazma yarıda kalırsa telsiz açılmayabilir; bu onarılabilir, çünkü önyükleyiciye ve veri çipine yazılmaz. Günlüğü kaydedin, telsizi kapatın. Sonra Windows programının \"Telsizi güncelle\" sayfasında önce \"Son yedeği kullan (hızlı güncelleme)\" yolunu deneyin. \"Yedeksiz kur (riskli)\" telsizde DDM32 Plus arar ve yarım yazılmış bir telsizi reddedebilir; reddederse durun ve günlüğü gönderin.",
		en: "If the write stops part way, the radio may not start; this can be repaired, because the bootloader and the data chip are not written. Save the log, switch the radio off. Then in the Windows program's \"Update the radio\" page first try \"Use the last backup (quick update)\". \"Install without a backup (risky)\" looks for DDM32 Plus on the radio and may refuse a half-written radio; if it refuses, stop and send the log.",
	},
	help_map: {
		tr: "Harita paketi güncellenmez. Sürümü yeni yazılımınkinden farklıysa DOTA ile veya Windows programıyla yükleyin.",
		en: "The map pack is not updated. If its version differs from the new firmware's, load it by DOTA or with the Windows program.",
	},
	help_official: {
		tr: "Bu sayfayı yalnızca resmi adresinden veya kendi bilgisayarınızdan (127.0.0.1) açın. Başka bir sitedeki kopyası telsize her şeyi yazabilir; sayfa yalnızca yazılım dosyasının imzasını denetler, kendi kodunu değil.",
		en: "Open this page only from its official address or from your own computer (127.0.0.1). A copy on another site could write anything to the radio; the page checks the firmware file's signature, not its own code.",
	},
	footer: {
		tr: "DDM32 Plus web güncelleyici: GPL-3.0-or-later. Seri bağlantı kodunun bir kısmı ve RAM monitörü RadioFoundry'den, MIT lisansıyla. Garanti yoktur; kullanım sizin sorumluluğunuzdadır.",
		en: "DDM32 Plus web updater: GPL-3.0-or-later. Part of the serial code and the RAM monitor come from RadioFoundry, under the MIT licence. No warranty; use at your own risk.",
	},
	footer_licences: { tr: "Lisans metinleri:", en: "Licence texts:" },

	env_ok: { tr: "Tarayıcı uygun.", en: "The browser is suitable." },
	env_insecure: {
		tr: "Sayfa güvenli bir bağlantıyla açılmadı ({host} üzerinden düz http). Tarayıcı burada seri portu ve imza denetimini kapatır, sayfa hiçbir şey yapamaz. Sayfayı https ile resmi adresinden veya kendi bilgisayarınızdan 127.0.0.1 veya localhost adresiyle açın.",
		en: "The page was not opened over a secure connection (plain http on {host}). Here the browser turns off the serial port and the signature check, so the page can do nothing. Open it over https at its official address, or on your own computer at 127.0.0.1 or localhost.",
	},
	env_file: {
		tr: "Sayfa dosya olarak (file://) açılmış; tarayıcı böyle çalıştırmaz. Klasörde \"python -m http.server 8000 --bind 127.0.0.1\" çalıştırıp tarayıcıda 127.0.0.1:8000 adresini açın, ya da resmi adresi kullanın.",
		en: "The page was opened as a file (file://); the browser does not run it that way. Run \"python -m http.server 8000 --bind 127.0.0.1\" in its folder and open 127.0.0.1:8000 in the browser, or use the official address.",
	},
	env_framed: {
		tr: "Bu sayfa başka bir sitenin içinde açılmış. Güvenlik için orada çalışmaz: sayfayı doğrudan kendi adresinden açın.",
		en: "This page was opened inside another site. For safety it does not run there: open the page directly at its own address.",
	},
	env_no_serial: {
		tr: "Bu tarayıcıda Web Serial yok. Bilgisayarda Chrome veya Edge kullanın (Firefox ve Safari desteklemez) ya da Windows programını kullanın.",
		en: "This browser has no Web Serial. Use Chrome or Edge on a computer (Firefox and Safari do not support it), or the Windows program.",
	},
	env_old_serial: {
		tr: "Bu Chrome/Edge'de Web Serial yok: tarayıcı çok eski, bir telefon tarayıcısı veya Web Serial bir kuralla kapatılmış. Bilgisayarda Chrome veya Edge'i güncelleyin ya da Windows programını kullanın.",
		en: "This Chrome/Edge has no Web Serial: the browser is too old, a phone browser, or Web Serial is turned off by a policy. Update Chrome or Edge on a computer, or use the Windows program.",
	},
	env_start_failed: {
		tr: "Sayfa başlatılamadı (beklenmeyen hata; ayrıntı Günlük'te). Sayfayı yenileyin; yine olursa Günlüğü kaydedip gönderin ve Windows programını kullanın.",
		en: "The page could not start (unexpected error; details in the Log). Reload the page; if it happens again, save the Log, send it, and use the Windows program.",
	},
	env_old_browser: {
		tr: "Bu tarayıcı çok eski: sayfanın kullandığı özellikler eksik. Chrome veya Edge'i güncelleyin ya da Windows programını kullanın.",
		en: "This browser is too old: features the page uses are missing. Update Chrome or Edge, or use the Windows program.",
	},
	env_files_only: {
		tr: "Telsize bağlanılamaz; yalnızca 5. adımda dosyaların imzası denetlenebilir.",
		en: "The radio cannot be connected; only the files' signature can be checked in step 5.",
	},
	env_no_picker: { tr: "Bu tarayıcıda kaydetme penceresi yok; dosyalar İndirilenler klasörüne iner.", en: "This browser has no save dialog; files go to the Downloads folder." },
	env_ed25519_both: {
		tr: "İmza denetimi: sayfanın kendi Ed25519 kodu ve tarayıcının WebCrypto Ed25519'u (ikisi de onaylamalı).",
		en: "Signature check: the page's own Ed25519 code and the browser's WebCrypto Ed25519 (both must accept).",
	},
	env_ed25519_own: {
		tr: "İmza denetimi: sayfanın kendi Ed25519 kodu. Bu tarayıcıda WebCrypto Ed25519 yok (eski sürüm); sayfanın kendi denetimi yeterlidir.",
		en: "Signature check: the page's own Ed25519 code. This browser has no WebCrypto Ed25519 (an older version); the page's own check is enough.",
	},
	monitor_loaded: { tr: "RAM monitörü yüklendi, SHA-256 doğru.", en: "RAM monitor loaded, SHA-256 correct." },
	monitor_missing: {
		tr: "RAM monitörü dosyası (assets/ram-monitor.bin) alınamadı ({detail}). Telsiz adımları çalışamaz; dosyaların imzası yine denetlenebilir. Sayfayı yenileyin; düzelmezse sayfanın bu kopyası eksiktir.",
		en: "The RAM monitor file (assets/ram-monitor.bin) could not be fetched ({detail}). The radio steps cannot run; the files' signature can still be checked. Reload the page; if that does not help, this copy of the page is incomplete.",
	},
	monitor_bad: {
		tr: "Telsiz adımları kapatıldı.",
		en: "The radio steps are turned off.",
	},
	releases_loaded: { tr: "{n} imzalı sürüm listesi doğrulandı; sayfada {z} yazılım dosyası var.", en: "{n} signed release lists verified; {z} firmware files on the page." },
	releases_missing: {
		tr: "Sayfada sürüm listesi yok (releases/index.json). Sayfa çalışır: 5. adımda imzalı dosyaları elle seçin; telsizdeki sürüm de ancak böyle tanınır.",
		en: "The page has no release list (releases/index.json). The page still works: pick the signed files by hand in step 5; only then can the installed version be recognised.",
	},
	releases_broken: {
		tr: "Sayfanın sürüm listesi (releases/index.json) bozuk ve kullanılmadı. Sayfa çalışır: 5. adımda imzalı dosyaları elle seçin.",
		en: "The page's release list (releases/index.json) is damaged and was not used. The page still works: pick the signed files by hand in step 5.",
	},
	releases_unreachable: {
		tr: "Sürüm listesi alınamadı ({detail}). Sayfa çalışır: 5. adımda imzalı dosyaları elle seçin veya sayfayı yenileyin.",
		en: "The release list could not be fetched ({detail}). The page still works: pick the signed files by hand in step 5, or reload the page.",
	},
	releases_none_valid: {
		tr: "Sayfadaki {k} sürüm listesinin hiçbiri imza denetiminden geçmedi; hiçbiri kullanılmadı. 5. adımda imzalı dosyaları elle seçin.",
		en: "None of the {k} release lists on the page passed the signature check; none is used. Pick the signed files by hand in step 5.",
	},
	releases_empty: {
		tr: "Sayfanın sürüm listesi boş. 5. adımda imzalı dosyaları elle seçin.",
		en: "The page's release list is empty. Pick the signed files by hand in step 5.",
	},
	releases_some_skipped: {
		tr: "{k} sürüm listesi imza denetiminden geçmedi ve kullanılmadı (ayrıntı günlükte).",
		en: "{k} release lists did not pass the signature check and are not used (details in the log).",
	},
	releases_no_zips: {
		tr: "Sayfada yazılım dosyası yok: 5. adımda .zip ve iki imza dosyasını elle seçin.",
		en: "No firmware file on the page: pick the .zip and the two signature files by hand in step 5.",
	},
	level_ok: { tr: "Tamam: ", en: "OK: " },
	level_warning: { tr: "Uyarı: ", en: "Warning: " },
	level_danger: { tr: "Dikkat: ", en: "Caution: " },
	level_error: { tr: "Hata: ", en: "Error: " },
	progress_text: { tr: "%{pct}", en: "{pct}%" },

	step1: { tr: "1. Kabloyu bağla", en: "1. Connect the cable" },
	step1_help: {
		tr: "Programlama kablosunu bilgisayara ve telsize takın. Açılan pencerede \"USB-SERIAL CH340\" portunu seçin; başka cihazların portunu seçmeyin.",
		en: "Plug the programming cable into the computer and the radio. In the window that opens, pick the \"USB-SERIAL CH340\" port; do not pick the port of another device.",
	},
	show_all: { tr: "Tüm portları göster (kablo listede yoksa)", en: "Show all ports (if the cable is not listed)" },
	btn_connect: { tr: "Portu seç ve aç", en: "Choose and open the port" },
	connected: { tr: "Port açık: 115200 8N1, DTR/RTS kapalı.", en: "Port open: 115200 8N1, DTR/RTS low." },

	step2: { tr: "2. Yükleyici kipine al", en: "2. Enter loader mode" },
	step2_help: {
		tr: "Kablo takılıyken telsizi KAPATIN ve düğmeye basın. Sonra telsizi normal şekilde AÇIN (hiçbir tuşa basmadan).",
		en: "With the cable plugged in, switch the radio OFF and press the button. Then switch the radio ON normally (no buttons held).",
	},
	btn_radio_off: { tr: "Telsiz kapalı: başla", en: "The radio is off: start" },
	now_power_on: { tr: "Şimdi telsizi AÇIN. Sayfa önyükleme ROM'unu bekliyor (her 30 ms'de bir yanıt veriyor)...", en: "Now switch the radio ON. The page is waiting for the boot ROM (it answers every 30 ms)..." },
	loading_monitor: { tr: "RAM monitörü yükleniyor: {done}/{total} blok", en: "Loading the RAM monitor: block {done}/{total}" },
	monitor_ready: { tr: "Monitör çalışıyor. Kart: DM-32UV (kart 1), saat {mhz} MHz. Program çipi {prog}, veri çipi {data}.", en: "Monitor running. Board: DM-32UV (board 1), clock {mhz} MHz. Program flash {prog}, data flash {data}." },

	step3: { tr: "3. Program belleğini iki kez oku", en: "3. Read the program flash twice" },
	step3_help: {
		tr: "1 MiB program belleği iki kez okunur ve karşılaştırılır; sonra veri çipinin 4096 bölüm CRC'si okunur (veri çipinin içeriği okunmaz, ona yazılmaz). Birkaç dakika sürer: sekmeyi önde tutun.",
		en: "The 1 MiB program flash is read twice and compared; then the 4096 sector CRCs of the data chip are read (its content is neither read nor written). This takes a few minutes: keep the tab in front.",
	},
	btn_read: { tr: "İki kez oku", en: "Read twice" },
	reading: { tr: "Okuma {pass}/2: %{pct}", en: "Read {pass}/2: {pct}%" },
	data_crcs: { tr: "Veri çipi CRC'leri: %{pct}", en: "Data chip CRCs: {pct}%" },
	read_ok: { tr: "İki okuma aynı. SHA-256: {sha}", en: "Both reads are equal. SHA-256: {sha}" },
	data_ok: { tr: "Veri çipi: 4096 bölüm CRC'si okundu (özet {sha}).", en: "Data chip: 4096 sector CRCs read (digest {sha})." },
	btn_save: { tr: "Okumayı dosyaya kaydet", en: "Save the read to a file" },
	saved: { tr: "Kaydedildi: {name}", en: "Saved: {name}" },
	save_private: {
		tr: "İsteğe bağlı. Bu dosya yalnızca sizin telsizinize aittir: paylaşmayın. Tam yedek değildir (veri çipi yoktur); tam yedek Windows programındadır.",
		en: "Optional. This file belongs to your radio only: do not share it. It is not a full backup (no data chip); full backups are in the Windows program.",
	},

	step4: { tr: "4. Telsizdeki yazılımı denetle", en: "4. Check the installed firmware" },
	step4_help: {
		tr: "Telsizdeki yazılımın imzalı bir DDM32 Plus sürümü olduğu ve codec bölümünün sağlam olduğu denetlenir. Telsize yazılmaz.",
		en: "Checks that the radio runs a signed DDM32 Plus release and that its codec slot is intact. Nothing is written.",
	},
	btn_check: { tr: "Denetle", en: "Check" },
	check_ok: { tr: "Classic düzeni, geçerli codec bölümü (etiket {tag}), imzalı DDM32 Plus sürümü {version}.", en: "Classic layout, valid codec slot (tag {tag}), signed DDM32 Plus release {version}." },
	stuck_hint: {
		tr: "Telsiz yükleyici kipinde bekliyor. 9. adımda \"Portu kapat\" düğmesine basın, sonra telsizi kapatıp açın: kendi yazılımı başlar.",
		en: "The radio waits in loader mode. Press \"Close the port\" in step 9, then switch the radio off and on: its own firmware starts.",
	},

	step5: { tr: "5. Yazılım seç", en: "5. Choose the firmware" },
	bundled: { tr: "Sayfadaki sürümler:", en: "Releases on this page:" },
	btn_use_bundled: { tr: "Bunu kullan", en: "Use this" },
	manual: {
		tr: "veya dosyaları elle seçin (üçü birlikte: ddm32-plus-X.zip, ddm32-manifest.json, ddm32-manifest.json.sig):",
		en: "or pick the files by hand (all three together: ddm32-plus-X.zip, ddm32-manifest.json, ddm32-manifest.json.sig):",
	},
	manual_need: {
		tr: "Eksik dosya: ddm32-manifest.json ve ddm32-manifest.json.sig birlikte seçilmeli (yazılım için .zip de).",
		en: "Missing file: ddm32-manifest.json and ddm32-manifest.json.sig must be picked together (and the .zip for the firmware).",
	},
	manual_added: { tr: "Elle seçilen imzalı liste eklendi: {release}.", en: "Hand-picked signed list added: {release}." },
	target_ok: { tr: "Seçilen: DDM32 Plus {version} ({channel}), imza doğru, uygulama SHA-256 {sha}.", en: "Chosen: DDM32 Plus {version} ({channel}), signature valid, application SHA-256 {sha}." },
	channel_stable: { tr: "kararlı", en: "stable" },
	channel_beta: { tr: "beta", en: "beta" },
	no_bundled: { tr: "(sayfada yazılım dosyası yok)", en: "(no firmware file on this page)" },

	step6: { tr: "6. Güncelleme planı", en: "6. Update plan" },
	step6_help: {
		tr: "Seçilen yazılım ile telsizdeki arasında hangi bölümlerin değiştiği hesaplanır. Henüz bir şey yazılmaz.",
		en: "Works out which sectors differ between the chosen firmware and the radio's. Nothing is written yet.",
	},
	btn_plan: { tr: "Planı hazırla", en: "Make the plan" },
	plan_fixed: {
		tr: "Plan sabitlendi: 7. adım tam olarak bunu yazar. Başka bir yazılım seçmek için 9. adımda portu kapatıp 1. adımdan başlayın.",
		en: "The plan is fixed: step 7 writes exactly this. To choose other firmware, close the port in step 9 and start again from step 1.",
	},
	plan_none: { tr: "Telsizde zaten bu sürüm var: hiçbir bölüm değişmez.", en: "The radio already holds this version: no sector changes." },
	plan_summary: {
		tr: "{n} bölüm değişir (0x{first}–0x{last}). Önyükleme alanı değişmez: {boot}. Codec bölümü değişmez: {slot}. Veri çipine yazılmaz.",
		en: "{n} sectors change (0x{first}–0x{last}). Boot area unchanged: {boot}. Codec slot unchanged: {slot}. Data chip not written.",
	},
	plan_forced: { tr: "0xC000 bölümü değişmese de plana eklendi: önce silinir, en son yazılır.", en: "Sector 0xC000 was added although it does not change: it is erased first and programmed last." },
	plan_order: { tr: "Sıra: 0xC000'i sil; diğer bölümleri sil ve yaz; en son 0xC000'i yaz.", en: "Order: erase 0xC000; erase and program the other sectors; program 0xC000 last." },
	plan_target: { tr: "Hedef program belleği SHA-256: {sha}", en: "Target program flash SHA-256: {sha}" },
	yes: { tr: "evet", en: "yes" },
	no: { tr: "hayır", en: "no" },

	step7: { tr: "7. Yaz ve doğrula", en: "7. Write and verify" },
	write_warning: {
		tr: "DİKKAT: Yazma başladıktan sonra bir şey ters giderse (kablo çıkar, sekme kapanır, bilgisayar uyur) telsiz yeniden kurulana kadar AÇILMAYABİLİR. Onarım mümkündür: Windows programının \"Telsizi güncelle\" sayfasında \"Son yedeği kullan (hızlı güncelleme)\" ile yeniden kurun. Yazma sırasında kabloyu çıkarmayın, sekmeyi önde tutun, bilgisayarı uyutmayın.",
		en: "WARNING: If anything goes wrong after the write has started (cable pulled, tab closed, computer asleep) the radio may NOT start until it is reinstalled. Recovery is possible: reinstall in the Windows program's \"Update the radio\" page with \"Use the last backup (quick update)\". During the write do not unplug the cable, keep the tab in front, do not let the computer sleep.",
	},
	write_understood: { tr: "Anladım: bir hata olursa telsiz yeniden kurulana kadar açılmayabilir.", en: "I understand: if it fails, the radio may not start until it is reinstalled." },
	write_extra: { tr: "Eski bir sürüme döndüğümü biliyorum ve yukarıdaki uyarıları okudum.", en: "I know I am going back to an older version and I have read the warnings above." },
	btn_write: { tr: "Yaz", en: "Write" },
	write_confirm: {
		tr: "Son onay: DDM32 Plus {version} telsize yazılsın mı? {n} bölüm değişir. Birkaç dakika sürer; bitene kadar kabloyu çıkarmayın.",
		en: "Last confirmation: write DDM32 Plus {version} to the radio? {n} sectors change. This takes a few minutes; do not unplug the cable until it ends.",
	},
	write_cancelled: { tr: "Yazma iptal edildi. Telsize hiçbir şey yazılmadı.", en: "Writing cancelled. Nothing was written to the radio." },
	writing: { tr: "Yazılıyor: {done}/{total} komut", en: "Writing: command {done}/{total}" },
	write_ok: { tr: "Yazma bitti; her bölüm geri okunup denetlendi.", en: "Writing done; every sector was read back and checked." },
	write_none: { tr: "Değişen bölüm yok: hiçbir şey silinmedi ve yazılmadı.", en: "No sector changes: nothing was erased or written." },
	verify_ok: {
		tr: "Doğrulandı: 1 MiB program belleği hedefle aynı, codec bölümü değişmedi, veri çipinin 4096 bölüm CRC'si değişmedi. SHA-256 {sha}",
		en: "Verified: the 1 MiB program flash equals the target, the codec slot is unchanged, the data chip's 4096 sector CRCs are unchanged. SHA-256 {sha}",
	},

	step8: { tr: "8. Telsizi yeniden başlat", en: "8. Restart the radio" },
	btn_restart: { tr: "Yeniden başlat", en: "Restart" },
	restart_ok: { tr: "Yeniden başlatma gönderildi. Telsizin açıldığını ve Ayarlar > Hakkında'da yeni sürümü kontrol edin.", en: "Restart sent. Check that the radio starts and that Settings > About shows the new version." },
	map_pack_note: {
		tr: "Harita paketinin sürümü yazılımla aynı olmalı. Farklıysa harita paketini DOTA ile veya Windows programıyla yükleyin (bu sayfa veri paketi yazmaz).",
		en: "The map pack's version must equal the firmware's. If it differs, load the map pack by DOTA or with the Windows program (this page does not write data packs).",
	},

	step9: { tr: "9. Bitir", en: "9. Finish" },
	btn_finish: { tr: "Portu kapat", en: "Close the port" },
	finish_text: {
		tr: "Port kapandı. Telsize hiçbir şey yazılmadı. Telsiz hâlâ yükleyici kipinde olabilir: kapatıp açın, kendi yazılımı başlar.",
		en: "Port closed. Nothing was written to the radio. The radio may still be in loader mode: switch it off and on and its own firmware starts.",
	},
	finish_after_restart: { tr: "Port kapandı. Güncelleme bitti. Günlüğü kaydetmek isterseniz aşağıdaki düğmeyi kullanın.", en: "Port closed. The update is complete. To keep the log, use the button below." },
	finish_after_verify: {
		tr: "Port kapandı. Yeni yazılım yazıldı ve doğrulandı: telsizi kapatıp açın, yeni yazılım başlar.",
		en: "Port closed. The new firmware was written and verified: switch the radio off and on and it starts.",
	},

	recovery_title: { tr: "Onarım", en: "Recovery" },
	recovery_written: {
		tr: "Yazma yarıda kaldı. Telsiz şu an AÇILMAYABİLİR; bu beklenen bir durumdur ve onarılabilir. Önyükleyiciye ve veri çipine (ayarlar, kanallar, kalibrasyon) yazılmadı. 1) Aşağıdan günlüğü kaydedin. 2) Telsizi kapatın, kabloyu kontrol edin. 3) Windows programının \"Telsizi güncelle\" sayfasında önce \"Son yedeği kullan (hızlı güncelleme)\" yolunu deneyin. \"Yedeksiz kur (riskli)\" telsizde DDM32 Plus arar ve yarım yazılmış bir telsizi büyük olasılıkla reddeder; reddederse durun ve günlüğü gönderin. Bu sayfa yarım yazılmış telsizi tanımaz.",
		en: "The write stopped part way. The radio may NOT start now; this is expected and can be repaired. The bootloader and the data chip (settings, channels, calibration) were not written. 1) Save the log below. 2) Switch the radio off, check the cable. 3) In the Windows program's \"Update the radio\" page first try \"Use the last backup (quick update)\". \"Install without a backup (risky)\" looks for DDM32 Plus on the radio and will probably refuse a half-written radio; if it refuses, stop and send the log. This page does not recognise a half-written radio.",
	},
	recovery_unverified: {
		tr: "Tüm yazma komutları gönderildi ve her bölüm geri okunup doğru çıktı, ama son denetim bitmedi veya geçmedi. Burada yeniden denemeyin. 1) Aşağıdan günlüğü kaydedin. 2) Telsizi kapatıp açın. 3) Telsiz açılırsa sürümü doğrulamak için 1. adımdaki \"Portu seç ve aç\" ile başlayıp 4. adımdaki \"Denetle\"ye kadar yeniden yapın. 4) Telsiz açılmazsa Windows programının \"Telsizi güncelle\" sayfasında \"Son yedeği kullan (hızlı güncelleme)\" yolunu kullanın.",
		en: "Every write command was sent and each sector read back correctly, but the final check did not finish or did not pass. Do not try again here. 1) Save the log below. 2) Switch the radio off and on. 3) If it starts, run the steps again from \"Choose and open the port\" in step 1 to \"Check\" in step 4 to confirm the version. 4) If it does not start, use \"Use the last backup (quick update)\" in the Windows program's \"Update the radio\" page.",
	},
	recovery_verified: {
		tr: "Yeni yazılım yazıldı ve doğrulandı, ama yeniden başlatma gönderilemedi. Telsizi kapatıp açın: yeni yazılım başlar.",
		en: "The new firmware was written and verified, but the restart could not be sent. Switch the radio off and on: the new firmware starts.",
	},

	log: { tr: "Günlük", en: "Log" },
	btn_save_log: { tr: "Günlüğü kaydet", en: "Save the log" },
	hidden_warning: { tr: "Sekme arka planda! Tarayıcı zamanlayıcıları yavaşlatır, işlem bozulabilir. Bu sekmeyi hemen öne alın.", en: "The tab is in the background! The browser slows its timers and the run can fail. Bring this tab to the front now." },
	busy_leave: { tr: "Telsizle işlem sürüyor.", en: "A radio operation is running." },
	writing_leave: { tr: "Telsize yazılıyor! Sayfadan çıkarsanız telsiz açılmayabilir.", en: "Writing to the radio! If you leave the page the radio may not start." },
	lost_text: {
		tr: "Bağlantı koptu. Telsize hiçbir şey yazılmadı: kabloyu takın, telsizi kapatın ve 1. adımdan yeniden başlayın.",
		en: "The connection was lost. Nothing was written to the radio: plug the cable in, switch the radio off and start again from step 1.",
	},
	error_prefix: { tr: "Durdu: ", en: "Stopped: " },
	power_cycle_after: {
		tr: "Telsize hiçbir şey yazılmadı. Telsizi kapatın, sonra 1. adımda \"Portu seç ve aç\" ile yeniden başlayın.",
		en: "Nothing was written to the radio. Switch the radio off, then start again with \"Choose and open the port\" in step 1.",
	},

	compat_beta: { tr: "Bu bir beta sürüm: bazı özellikleri henüz gerçek telsizde denenmedi.", en: "This is a beta release: some of its features have not yet been tried on a real radio." },
	compat_unknown_current: { tr: "Telsizdeki sürüm imzalı listede yok; ayar uyumluluğu denetlenemedi.", en: "The installed version is not in the signed list; settings compatibility could not be checked." },
	compat_same: { tr: "Bu sürüm ({version}) telsizde zaten kurulu.", en: "This version ({version}) is already installed." },
	compat_downgrade: { tr: "Eski bir sürüme dönüyorsunuz ({from} → {to}). 7. adımda ek onay kutusu çıkar.", en: "You are going back to an older version ({from} → {to}). Step 7 shows an extra confirmation box." },
	compat_settings_back: { tr: "Ayar biçimi geriye gidiyor ({from} → {to}): eski sürüm, yeni sürümün kaydettiği ayarları farklı okuyabilir. Kurulumdan sonra ayarlarınızı kontrol edin.", en: "The settings format goes back ({from} → {to}): the older version can read settings saved by the newer one differently. Check your settings after the install." },
	compat_codeplug_back: { tr: "Kanal biçimi geriye gidiyor ({from} → {to}): kurulumdan sonra kanallarınızı kontrol edin; gerekirse CPS ile yeniden yazın.", en: "The channel format goes back ({from} → {to}): check your channels after the install; write them again with the CPS if needed." },
	compat_min_version: { tr: "{current} sürümünün kaydettiği veriler en az {min} ister; {target} bu verileri doğru okuyamayabilir.", en: "Data saved by {current} needs at least {min}; {target} may not read it correctly." },
	compat_format_up: { tr: "Yeni sürüm ayar/kanal biçimini yeniler: sonradan eski bir sürüme dönmek uyarılı olur.", en: "The new version updates the settings/channel format: going back later comes with a warning." },

	// errors by FlashError.code: what happened, then what to do
	err_gate_plan_fixed: { tr: "Yazma planı zaten sabit. Başka bir yazılım seçmek için 9. adımda portu kapatıp 1. adımdan başlayın.", en: "The write plan is already fixed. To choose other firmware, close the port in step 9 and start again from step 1." },
	err_install_order: { tr: "Adımlar sırasıyla yapılmalı veya oturum bir hatadan sonra kilitlendi. 9. adımda portu kapatıp 1. adımdan başlayın.", en: "The steps must be done in order, or the session locked after an error. Close the port in step 9 and start again from step 1." },
	err_confirm_missing: { tr: "Yazmadan önce iki onay gerekli: \"Anladım\" kutusu ve son onay penceresi.", en: "Both confirmations are needed before writing: the \"I understand\" box and the last confirmation window." },
	err_confirm_downgrade: { tr: "Eski sürüme dönmek için ek onay kutusunu da işaretleyin.", en: "To go back to an older version, also tick the extra box." },
	err_write_refused: { tr: "Güvenlik kuralı bir flash komutunu engelledi (gönderilmedi): {detail}. Günlüğü kaydedip gönderin; Windows programını kullanın.", en: "A safety rule blocked a flash command (not sent): {detail}. Save and send the log; use the Windows program." },
	err_plan_self_check: { tr: "Plan kendi denetiminden geçmedi; hiçbir şey yazılmadı. Günlüğü kaydedip gönderin; Windows programını kullanın.", en: "The plan failed its own check; nothing was written. Save and send the log; use the Windows program." },
	err_not_configured: { tr: "Monitörün DM-32UV yapılandırması doğrulanmadı; yazılmadı. Telsizi kapatıp 1. adımdan başlayın.", en: "The monitor's DM-32UV configuration is not confirmed; nothing was written. Switch the radio off and start again from step 1." },
	err_wel_not_set: { tr: "Flash yazmaya açılmadı ({what}, durum 0x{status}); çip yazmaya korumalı olabilir. Günlüğü kaydedin ve Onarım kutusundaki adımları izleyin.", en: "The flash did not enable writing ({what}, status 0x{status}); the chip may be write-protected. Save the log and follow the Recovery box." },
	err_flash_busy: { tr: "Flash zamanında bitirmedi ({what}, durum 0x{status}). Günlüğü kaydedin ve Onarım kutusundaki adımları izleyin.", en: "The flash did not finish in time ({what}, status 0x{status}). Save the log and follow the Recovery box." },
	err_readback_mismatch: { tr: "0x{addr} bölümü geri okunduğunda yanlış çıktı; durduruldu, yeniden denenmedi. Günlüğü kaydedin ve Onarım kutusundaki adımları izleyin.", en: "Sector 0x{addr} read back wrong; stopped, not tried again. Save the log and follow the Recovery box." },
	err_writes_incomplete: { tr: "Yazma planı tamamlanmadı. Günlüğü kaydedin ve Onarım kutusundaki adımları izleyin.", en: "The write plan did not complete. Save the log and follow the Recovery box." },
	err_verify_program: { tr: "Son doğrulama başarısız: program belleği hedefle aynı değil (0x{addr}). Yeniden başlatma gönderilmedi. Onarım kutusundaki adımları izleyin.", en: "Final check failed: the program flash differs from the target (0x{addr}). No restart was sent. Follow the Recovery box." },
	err_verify_slot: { tr: "Son doğrulama başarısız: codec bölümü değişti. Yeniden başlatma gönderilmedi. Günlüğü kaydedin; Windows programıyla yedekten kurun.", en: "Final check failed: the codec slot changed. No restart was sent. Save the log; reinstall from a backup with the Windows program." },
	err_verify_data: { tr: "Son doğrulama başarısız: veri çipinde 0x{addr} bölümünün CRC'si değişti. Yeniden başlatma gönderilmedi. Günlüğü kaydedin ve gönderin; Windows programıyla yedeğinizle karşılaştırın.", en: "Final check failed: the data chip's sector 0x{addr} CRC changed. No restart was sent. Save and send the log; compare with your backup in the Windows program." },
	err_lost: {
		tr: "Bağlantı koptu (kablo çıktı veya port kapandı). Kabloyu takın; yazma başlamadıysa sayfayı yenileyip baştan başlayın. Yazma başladıysa Onarım kutusundaki adımları izleyin.",
		en: "The connection was lost (cable unplugged or port closed). Plug the cable in; if writing had not started, reload the page and start again. If writing had started, follow the Recovery box.",
	},
	err_stopped: { tr: "Oturum durduruldu. 9. adımda portu kapatıp 1. adımdan başlayın.", en: "The session was stopped. Close the port in step 9 and start again from step 1." },
	err_no_port_chosen: { tr: "Port seçilmedi. Düğmeye yeniden basın ve \"USB-SERIAL CH340\" portunu seçin; listede yoksa \"Tüm portları göster\"i işaretleyin.", en: "No port was chosen. Press the button again and pick the \"USB-SERIAL CH340\" port; if it is not listed, tick \"Show all ports\"." },
	err_gesture: { tr: "Tarayıcı port penceresini açmadı: düğmeye yeniden tıklayın.", en: "The browser did not open the port chooser: click the button again." },
	err_security: { tr: "Tarayıcı seri porta izin vermiyor. Sayfayı https, localhost veya 127.0.0.1 adresinden açın.", en: "The browser does not allow the serial port. Open the page from https, localhost or 127.0.0.1." },
	err_not_allowed: { tr: "Seri port izni verilmedi. Düğmeye yeniden basıp portu seçin.", en: "Permission for the serial port was not given. Press the button again and pick the port." },
	err_port_open_here: { tr: "Port bu sayfada zaten açık: sayfayı yenileyin.", en: "The port is already open in this page: reload the page." },
	err_port_busy: {
		tr: "Port açılamadı: başka bir program kullanıyor. DDM32 Plus Windows programını (\"Canlı izleme\" dahil), CPS'i veya bu sayfanın başka bir sekmesini kapatıp yeniden deneyin.",
		en: "The port could not be opened: another program uses it. Close the DDM32 Plus Windows program (including \"Live view\"), the CPS or another tab of this page and try again.",
	},
	err_guard_refused: { tr: "Güvenlik kuralı bir komutu engelledi (gönderilmedi): {detail}. Telsize yazılmadı. Günlüğü kaydedip gönderin.", en: "A safety rule blocked a command (not sent): {detail}. Nothing was written. Save and send the log." },
	// the same refusal once writes had started (errorText's "written"): the radio may hold part of the new firmware
	err_guard_refused_written: { tr: "Güvenlik kuralı bir komutu engelledi (gönderilmedi): {detail}. Oturum kilitlendi; yazma başlamıştı. Günlüğü kaydedin ve Onarım kutusundaki adımları izleyin.", en: "A safety rule blocked a command (not sent): {detail}. The session is locked; writing had started. Save the log and follow the Recovery box." },
	err_monitor_hash: { tr: "RAM monitörü dosyası beklenen dosya değil (SHA-256 farklı): sayfa bozuk veya değiştirilmiş. Bu sayfayı kullanmayın.", en: "The RAM monitor file is not the expected one (SHA-256 differs): the page is damaged or changed. Do not use this page." },
	err_monitor_image: { tr: "RAM monitörü dosyası beklenen biçimde değil: sayfa bozuk. Bu sayfayı kullanmayın.", en: "The RAM monitor file does not have the expected layout: the page is damaged. Do not use this page." },
	err_rom_booted: { tr: "Telsiz kendi yazılımını başlattı (yükleyici kipine girmedi). Telsizi kapatın, \"Telsiz kapalı: başla\"ya basın, sonra açın.", en: "The radio started its own firmware (it did not enter loader mode). Switch the radio off, press \"The radio is off: start\", then switch it on." },
	err_rom_timeout: { tr: "Önyükleme ROM'u yanıt vermedi. Kablo iki uçta da tam takılı mı? Telsizi kapatın ve 1. adımdan başlayın.", en: "The boot ROM did not answer. Is the cable fully plugged in at both ends? Switch the radio off and start again from step 1." },
	err_rom_load: { tr: "Önyükleme ROM'u yükleyiciyi almadı ({detail}). Kabloyu ve fişi kontrol edin; bazı CH340 kablolar bu adımda başarısız olur. Yeniden deneyin ya da Windows programını kullanın.", en: "The boot ROM did not take the loader ({detail}). Check the cable and the plug; some CH340 cables fail at this step. Try again or use the Windows program." },
	err_rom_late: { tr: "Yanıt ROM'a geç ulaştı. Kabloyu doğrudan bilgisayara takın (USB çoklayıcı olmadan) ve yeniden deneyin.", en: "The answer reached the ROM too late. Plug the cable directly into the computer (no USB hub) and try again." },
	err_monitor_silent: { tr: "Monitör başlatıldı ama yanıt vermiyor.", en: "The monitor was started but does not answer." },
	err_monitor_status: { tr: "Monitör bir isteği reddetti.", en: "The monitor refused a request." },
	err_monitor_no_reply: { tr: "Monitörden temiz yanıt gelmedi ({detail}). Kabloyu kontrol edin.", en: "No clean reply from the monitor ({detail}). Check the cable." },
	err_monitor_hello: { tr: "Monitör beklenmeyen bir yanıt verdi.", en: "The monitor gave an unexpected answer." },
	err_monitor_frame: { tr: "Bozuk yanıt ({detail}). Kabloyu kontrol edin.", en: "Damaged reply ({detail}). Check the cable." },
	err_monitor_protocol: { tr: "Monitör beklenen sürümde değil.", en: "The monitor is not the expected version." },
	err_monitor_spi: { tr: "Flash yanıtı yanlış uzunlukta.", en: "The flash reply has the wrong length." },
	err_monitor_sums: { tr: "CRC yanıtı yanlış uzunlukta.", en: "The CRC reply has the wrong length." },
	err_monitor_range: { tr: "Okuma aralığı geçersiz.", en: "Invalid read range." },
	err_timer_insane: { tr: "Telsizin saati anlamsız ({hz} Hz); yapılandırılmadı. Telsizi kapatıp 1. adımdan başlayın.", en: "The radio's clock makes no sense ({hz} Hz); not configured. Switch the radio off and start again from step 1." },
	err_board_config: { tr: "Monitör DM-32UV yapılandırmasını almadı (kart {board}, bayrak {flags}). Bu bir DM-32UV mi? Windows programını kullanın.", en: "The monitor did not take the DM-32UV configuration (board {board}, flags {flags}). Is this a DM-32UV? Use the Windows program." },
	err_jedec_silent: { tr: "Bir flash çipi kimlik komutuna yanıt vermiyor ({jedec}). Telsizi kapatıp 1. adımdan başlayın.", en: "A flash chip does not answer the ID command ({jedec}). Switch the radio off and start again from step 1." },
	err_jedec_malformed: { tr: "Flash kimliği bozuk ({jedec}). Telsizi kapatıp 1. adımdan başlayın.", en: "Malformed flash ID ({jedec}). Switch the radio off and start again from step 1." },
	err_jedec_density: { tr: "Bilinmeyen flash boyutu ({jedec}). Windows programını kullanın.", en: "Unknown flash size ({jedec}). Use the Windows program." },
	err_jedec_progmem: { tr: "Program çipi {jedec}; c84014 (1 MiB) bekleniyordu. Bu sayfa yalnızca bilinen DM-32UV'yi destekler: Windows programını kullanın.", en: "Program flash {jedec}; c84014 (1 MiB) expected. This page supports only the known DM-32UV: use the Windows program." },
	err_jedec_data: { tr: "Veri çipi {jedec}; ef4018 (16 MiB) bekleniyordu. Windows programını kullanın.", en: "Data flash {jedec}; ef4018 (16 MiB) expected. Use the Windows program." },
	err_read_failed: { tr: "Okuma başarısız (0x{addr}): kablo bağlantısı güvenilir değil. Kabloyu doğrudan bilgisayara takıp yeniden deneyin.", en: "The read failed (0x{addr}): the cable connection is not reliable. Plug the cable directly into the computer and try again." },
	err_read_crc_mismatch: { tr: "Okunan veri telsizin CRC'siyle uyuşmuyor: bağlantı güvenilir değil.", en: "The read does not match the radio's CRC: the connection is not reliable." },
	err_read_incomplete: { tr: "Okuma eksik kaldı.", en: "The read is incomplete." },
	err_reads_differ: { tr: "İki okuma farklı: bağlantı güvenilir değil. Başka bir kablo veya USB girişi deneyin.", en: "The two reads differ: the connection is not reliable. Try another cable or USB socket." },
	err_read_suspicious: { tr: "Okuma boş veya iki yarısı aynı: kullanılabilir bir okuma değil. Windows programını kullanın.", en: "The read is blank or its two halves are equal: not a usable read. Use the Windows program." },
	err_order: { tr: "Önce önceki adımı tamamlayın.", en: "Finish the previous step first." },
	err_slot_missing: { tr: "0xE8000'de hazırlanmış codec bölümü yok: Classic düzeni değil. Windows programını kullanın.", en: "No prepared codec slot at 0xE8000: not the Classic layout. Use the Windows program." },
	err_slot_bounds: { tr: "Codec bölümü bozuk. Windows programını kullanın.", en: "The codec slot is damaged. Use the Windows program." },
	err_slot_crc: { tr: "Codec bölümünün CRC'si yanlış. Windows programını kullanın.", en: "The codec slot's CRC is wrong. Use the Windows program." },
	err_not_ddm32: { tr: "Telsizde DDM32 Plus yok ({firmware}, {layout}). Bu sayfa yalnızca kurulu DDM32 Plus'ı günceller: Windows programını kullanın.", en: "The radio does not run DDM32 Plus ({firmware}, {layout}). This page only updates an installed DDM32 Plus: use the Windows program." },
	err_build_unlisted: { tr: "Telsizdeki yazılım imzalı bir DDM32 Plus sürümü değil (yerel derleme, yarım yazılmış telsiz veya başka yazılım). Windows programını kullanın.", en: "The radio's firmware is not a signed DDM32 Plus release (a local build, a half-written radio or other firmware). Use the Windows program." },
	err_image_size: { tr: "Görüntü 1 MiB değil.", en: "The image is not 1 MiB." },
	err_app_size: { tr: "Uygulama codec bölümünden önce bitmeli; bu sürüm bu sayfayla kurulamaz.", en: "The application must end before the codec slot; this release cannot be installed by this page." },
	err_plan_slot: { tr: "Plan codec bölümüne dokunacaktı: reddedildi, hiçbir şey yazılmadı.", en: "The plan would touch the codec slot: refused, nothing was written." },
	err_plan_boot: { tr: "Plan önyükleme alanına dokunacaktı: reddedildi, hiçbir şey yazılmadı.", en: "The plan would touch the boot area: refused, nothing was written." },
	err_manifest_invalid: { tr: "İmzalı liste geçersiz ({detail}). Dosyaları sürüm sayfasından yeniden indirin.", en: "The signed list is invalid ({detail}). Download the files again from the release page." },
	err_manifest_signature: { tr: "İmza geçersiz: dosya resmi DDM32 Plus anahtarıyla imzalanmamış veya değiştirilmiş. Bu dosyayı kullanmayın.", en: "Invalid signature: the file is not signed with the official DDM32 Plus key or was changed. Do not use this file." },
	err_version_invalid: { tr: "Sürüm geçersiz ({version}).", en: "Invalid version ({version})." },
	err_legacy_not_installable: { tr: "Bu sürüm eski DDM25 adlarını kullanıyor; bu sayfa kuramaz. Daha yeni bir sürüm seçin.", en: "This release uses the old DDM25 names; this page cannot install it. Choose a newer release." },
	err_package_not_listed: { tr: "Yazılım dosyasının SHA-256'sı imzalı listedekiyle aynı değil. Dosyayı yeniden indirin.", en: "The firmware file's SHA-256 does not match the signed list. Download the file again." },
	err_package_contents: { tr: "Paket beklenen üç dosyayı içermiyor. Dosyayı yeniden indirin.", en: "The package does not hold the three expected files. Download the file again." },
	err_package_json: { tr: "Paketteki derleme bilgisi okunamadı. Dosyayı yeniden indirin.", en: "The build manifest in the package cannot be read. Download the file again." },
	err_package_build: { tr: "Paketin derleme denetimi başarısız. Başka bir sürüm seçin.", en: "The package's build check failed. Choose another release." },
	err_package_app_mismatch: { tr: "Paketteki uygulama imzalı listedekiyle aynı değil. Dosyayı yeniden indirin.", en: "The application in the package is not the signed one. Download the file again." },
	err_zip_invalid: { tr: "Zip dosyası bozuk ({detail}). Dosyayı yeniden indirin.", en: "The zip file is damaged ({detail}). Download the file again." },
	err_index_invalid: { tr: "Sayfanın sürüm listesi bozuk. Dosyaları elle seçin.", en: "The page's release list is damaged. Pick the files by hand." },
	err_fetch_failed: { tr: "Dosya alınamadı ({path}). Sayfayı yenileyin veya dosyaları elle seçin.", en: "A file could not be fetched ({path}). Reload the page or pick the files by hand." },
};

let lang = "tr";

export function setLang(l) { lang = l === "en" ? "en" : "tr"; }
export function getLang() { return lang; }

export function t(key, params = {}) {
	const e = T[key];
	if (!e) return key;
	return (e[lang] ?? e.en).replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

export const has = (key) => key in T;

// The user's text for an error: by its code when known, else its English message. written: writes had started (the
// gate's view); an err_<code>_written text then replaces one that would say nothing was written.
export function errorText(e, { written = false } = {}) {
	const code = e?.code;
	const params = { ...(e?.params || {}) };
	if (typeof params.addr === "number") params.addr = params.addr.toString(16);
	if (code && written && has(`err_${code}_written`)) return t(`err_${code}_written`, params);
	if (code && has(`err_${code}`)) return t(`err_${code}`, params);
	return e?.message || String(e);
}

export const KEYS = Object.keys(T);
export const TEXTS = T;
