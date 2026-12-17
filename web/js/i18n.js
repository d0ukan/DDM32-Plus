// SPDX-License-Identifier: GPL-3.0-or-later
// The page's texts in Turkish and English, and the error texts by FlashError.code.

const T = {
	title: { tr: "DDM32 Plus web güncelleyici (deneme)", en: "DDM32 Plus web updater (test)" },
	lang_switch: { tr: "English", en: "Türkçe" },
	round2_banner: {
		tr: "DENEME SÜRÜMÜ: bu sayfa telsize yazabilir, ama henüz gerçek bir telsizde denenmedi. Emin değilseniz Windows programını kullanın.",
		en: "TEST VERSION: this page can write to the radio, but it was not yet tried on a real radio. If in doubt, use the Windows program.",
	},
	only_plus: {
		tr: "Yalnızca DDM32 Plus çalışan bir telsiz içindir. Stok yazılımdan ilk kurulum için Windows programını kullanın.",
		en: "Only for a radio that already runs DDM32 Plus. For a first install from stock firmware use the Windows program.",
	},
	key_id: { tr: "İmza anahtarı kimliği: {id}. Bu sayfayı yalnızca resmi adresinden açın.", en: "Signing key id: {id}. Open this page only from its official address." },

	env_ok: { tr: "Tarayıcı uygun.", en: "The browser is suitable." },
	env_insecure: {
		tr: "Bu sayfa güvenli bir bağlantıda değil (https veya localhost gerekir). Seri port kullanılamaz.",
		en: "This page is not in a secure context (https or localhost is needed). The serial port cannot be used.",
	},
	env_no_serial: {
		tr: "Bu tarayıcıda Web Serial yok. Masaüstünde Chrome veya Edge kullanın (Firefox ve Safari desteklemez) ya da Windows programını kullanın.",
		en: "This browser has no Web Serial. Use Chrome or Edge on a desktop computer (Firefox and Safari do not support it), or the Windows program.",
	},
	env_no_picker: { tr: "Bu tarayıcıda dosya kaydetme penceresi yok; okuma normal indirme olarak kaydedilir.", en: "This browser has no save dialog; the read is saved as a normal download." },
	env_ed25519: { tr: "İmza denetimi: sayfanın kendi Ed25519 kodu{wc}.", en: "Signature check: the page's own Ed25519 code{wc}." },
	env_ed25519_wc: { tr: " ve tarayıcının WebCrypto Ed25519'u (ikisi de onaylamalı)", en: " and the browser's WebCrypto Ed25519 (both must accept)" },
	monitor_loaded: { tr: "RAM monitörü yüklendi, SHA-256 doğru.", en: "RAM monitor loaded, SHA-256 correct." },
	releases_loaded: { tr: "{n} imzalı sürüm listesi doğrulandı ({z} firmware dosyası sayfada).", en: "{n} signed release lists verified ({z} firmware files on the page)." },
	releases_missing: {
		tr: "Sayfada sürüm listesi yok (releases/index.json). Telsizdeki sürümü tanımak için imzalı dosyaları elle seçin.",
		en: "The page has no release list (releases/index.json). Pick the signed files by hand so the installed version can be recognised.",
	},

	step1: { tr: "1. Kabloyu bağla", en: "1. Connect the cable" },
	step1_help: {
		tr: "Programlama kablosunu bilgisayara ve telsize takın. Windows'ta Aygıt Yöneticisi > Bağlantı noktaları altında \"USB-SERIAL CH340 (COMx)\" görünmeli. Başka cihazların portunu seçmeyin. Windows programı veya başka bir sekme portu kullanıyorsa önce kapatın.",
		en: "Plug the programming cable into the computer and the radio. On Windows, Device Manager > Ports should show \"USB-SERIAL CH340 (COMx)\". Do not pick the port of another device. Close the Windows program or another tab that uses the port first.",
	},
	show_all: { tr: "Tüm portları göster (kablo listede yoksa)", en: "Show all ports (if the cable is not listed)" },
	btn_connect: { tr: "Portu seç ve aç", en: "Choose and open the port" },
	connected: { tr: "Port açık: 115200 8N1, DTR/RTS kapalı.", en: "Port open: 115200 8N1, DTR/RTS low." },

	step2: { tr: "2. Telsizi yükleyici kipine al", en: "2. Put the radio in loader mode" },
	step2_help: {
		tr: "Kablo takılıyken telsizi KAPATIN. Kapalı olduğunu onaylayın; sonra telsizi normal şekilde AÇIN (hiçbir tuşa basmadan).",
		en: "With the cable plugged in, switch the radio OFF. Confirm it is off; then switch the radio ON normally (no buttons held).",
	},
	btn_radio_off: { tr: "Telsiz kapalı: başla", en: "The radio is off: start" },
	now_power_on: { tr: "Şimdi telsizi AÇIN. Sayfa önyükleme ROM'una her 30 ms'de yanıt veriyor...", en: "Now switch the radio ON. The page answers the boot ROM every 30 ms..." },
	loading_monitor: { tr: "RAM monitörü yükleniyor: {done}/{total} blok", en: "Loading the RAM monitor: block {done}/{total}" },
	monitor_ready: { tr: "Monitör çalışıyor. Kart: DM-32UV (kart 1), saat {mhz} MHz. Program çipi {prog}, veri çipi {data}.", en: "Monitor running. Board: DM-32UV (board 1), clock {mhz} MHz. Program flash {prog}, data flash {data}." },

	step3: { tr: "3. Program belleğini iki kez oku", en: "3. Read the program flash twice" },
	step3_help: {
		tr: "1 MiB program belleği iki kez okunur ve karşılaştırılır; sonra veri çipinin 4096 sektör CRC'si okunur (içeriği okunmaz, yazılmaz). Birkaç dakika sürer: sekmeyi önde tutun.",
		en: "The 1 MiB program flash is read twice and compared; then the 4096 sector CRCs of the data chip are read (its content is neither read nor written). This takes a few minutes: keep the tab in front.",
	},
	btn_read: { tr: "İki kez oku", en: "Read twice" },
	reading: { tr: "Okuma {pass}/2: %{pct}", en: "Read {pass}/2: {pct}%" },
	data_crcs: { tr: "Veri çipi CRC'leri: %{pct}", en: "Data chip CRCs: {pct}%" },
	read_ok: { tr: "İki okuma aynı. SHA-256: {sha}", en: "Both reads are equal. SHA-256: {sha}" },
	data_ok: { tr: "Veri çipi: 4096 sektör CRC'si okundu (özet {sha}).", en: "Data chip: 4096 sector CRCs read (digest {sha})." },
	btn_save: { tr: "Okumayı dosyaya kaydet", en: "Save the read to a file" },
	saved: { tr: "Kaydedildi: {name}", en: "Saved: {name}" },
	save_private: { tr: "Bu dosya telsizinize özeldir (kalibrasyon bilgisi içerebilir): paylaşmayın.", en: "This file belongs to your radio (it can hold calibration data): do not share it." },

	step4: { tr: "4. Denetle", en: "4. Check" },
	btn_check: { tr: "Telsizdeki yazılımı denetle", en: "Check the installed firmware" },
	check_ok: { tr: "Classic düzeni, geçerli codec bölümü (etiket {tag}), imzalı DDM32 Plus sürümü {version} ({release}).", en: "Classic layout, valid codec slot (tag {tag}), signed DDM32 Plus build {version} ({release})." },

	step5: { tr: "5. Firmware seç", en: "5. Choose firmware" },
	bundled: { tr: "Sayfadaki sürümler:", en: "Releases on this page:" },
	btn_use_bundled: { tr: "Bunu kullan", en: "Use this" },
	manual: { tr: "veya dosyaları elle seçin (ddm32-plus-X.zip, ddm32-manifest.json ve .sig birlikte):", en: "or pick the files by hand (ddm32-plus-X.zip, ddm32-manifest.json and .sig together):" },
	manual_need: { tr: "Bir .zip, ddm32-manifest.json ve ddm32-manifest.json.sig seçin.", en: "Pick a .zip, ddm32-manifest.json and ddm32-manifest.json.sig." },
	manual_added: { tr: "Elle seçilen imzalı liste eklendi: {release}.", en: "Hand-picked signed list added: {release}." },
	target_ok: { tr: "Seçilen: DDM32 Plus {version} ({channel}), imza doğru, uygulama SHA-256 {sha}.", en: "Chosen: DDM32 Plus {version} ({channel}), signature valid, application SHA-256 {sha}." },
	no_bundled: { tr: "(sayfada firmware dosyası yok)", en: "(no firmware file on this page)" },

	step6: { tr: "6. Güncelleme planı", en: "6. Update plan" },
	btn_plan: { tr: "Planı hazırla", en: "Make the plan" },
	plan_fixed: {
		tr: "Plan sabitlendi: yazma adımı tam olarak bunu gönderir. Başka bir firmware seçmek için portu kapatıp 1. adımdan başlayın.",
		en: "The plan is fixed: the write step sends exactly this. To choose other firmware, close the port and start again from step 1.",
	},
	plan_none: { tr: "Telsizde zaten bu sürüm var: hiçbir sektör değişmez.", en: "The radio already holds this version: no sector changes." },
	plan_summary: {
		tr: "{n} sektör değişir (0x{first}–0x{last}). Önyükleme alanı değişmez: {boot}. Codec bölümü değişmez: {slot}. Veri çipine yazılmaz.",
		en: "{n} sectors change (0x{first}–0x{last}). Boot area unchanged: {boot}. Codec slot unchanged: {slot}. Data chip not written.",
	},
	plan_forced: { tr: "0xC000 sektörü değişmese de plana eklendi: önce silinir, en son yazılır.", en: "Sector 0xC000 was added although it does not change: it is erased first and programmed last." },
	plan_order: { tr: "Sıra: 0xC000 sil; diğer sektörleri sil + yaz; en son 0xC000 yaz.", en: "Order: erase 0xC000; erase + program the other sectors; program 0xC000 last." },
	plan_target: { tr: "Hedef program belleği SHA-256: {sha}", en: "Target program flash SHA-256: {sha}" },
	yes: { tr: "evet", en: "yes" },
	no: { tr: "hayır", en: "no" },

	step7: { tr: "7. Yaz ve doğrula", en: "7. Write and verify" },
	write_warning: {
		tr: "DİKKAT: Yazma başladıktan sonra bir hata olursa (kablo çıkar, sekme kapanır, bilgisayar uyur) telsiz yeniden kurulana kadar AÇILMAYABİLİR. Onarım her zaman mümkündür: telsizi kapatıp açın ve bu sayfayı yeniden çalıştırın ya da Windows programının \"yedeksiz kurulum\" yolunu kullanın. Yazma sırasında kabloyu çıkarmayın, sekmeyi önde tutun, bilgisayarı uyutmayın.",
		en: "WARNING: If anything fails after the writing started (cable pulled, tab closed, computer asleep) the radio may NOT start until it is reinstalled. Recovery is always possible: switch the radio off and on and run this page again, or use the Windows program's \"install without backup\" path. During the write do not unplug the cable, keep the tab in front, do not let the computer sleep.",
	},
	write_understood: { tr: "Anladım: hata olursa telsiz yeniden kurulana kadar açılmayabilir.", en: "I understand: if it fails, the radio may not start until it is reinstalled." },
	write_extra: { tr: "Eski bir sürüme dönmek istediğimi biliyorum (yukarıdaki uyarıları okudum).", en: "I know I am going back to an older version (I read the warnings above)." },
	btn_write: { tr: "Yaz", en: "Write" },
	write_confirm: {
		tr: "Son onay: DDM32 Plus {version} telsize yazılsın mı? {n} sektör değişir. Bu işlem birkaç dakika sürer; bitene kadar kabloyu çıkarmayın.",
		en: "Last confirmation: write DDM32 Plus {version} to the radio? {n} sectors change. This takes a few minutes; do not unplug the cable until it ends.",
	},
	write_cancelled: { tr: "Yazma iptal edildi. Telsize hiçbir şey yazılmadı.", en: "Writing cancelled. Nothing was written to the radio." },
	writing: { tr: "Yazılıyor: {done}/{total} komut", en: "Writing: command {done}/{total}" },
	write_ok: { tr: "Yazma bitti; her sektör geri okunup denetlendi.", en: "Writing done; every sector was read back and checked." },
	write_none: { tr: "Değişen sektör yok: hiçbir şey silinmedi ve yazılmadı.", en: "No sector changes: nothing was erased or written." },
	verify_ok: {
		tr: "Doğrulandı: 1 MiB program belleği hedefle aynı, codec bölümü değişmedi, veri çipinin 4096 sektör CRC'si değişmedi. SHA-256 {sha}",
		en: "Verified: the 1 MiB program flash equals the target, the codec slot is unchanged, the data chip's 4096 sector CRCs are unchanged. SHA-256 {sha}",
	},

	step8: { tr: "8. Telsizi yeniden başlat", en: "8. Restart the radio" },
	btn_restart: { tr: "Yeniden başlat", en: "Restart" },
	restart_ok: { tr: "Yeniden başlatma gönderildi. Telsizin açılış ekranını kontrol edin.", en: "Restart sent. Check the radio's start screen." },
	map_pack_note: {
		tr: "Harita paketinin sürümü firmware ile aynı olmalı. Farklıysa harita paketini DOTA ile veya Windows programıyla yenileyin (bu sayfa veri paketi yazmaz).",
		en: "The map pack's version must equal the firmware's. If it differs, refresh the map pack by DOTA or with the Windows program (this page does not write data packs).",
	},

	step9: { tr: "9. Bitir", en: "9. Finish" },
	btn_finish: { tr: "Portu kapat", en: "Close the port" },
	finish_text: {
		tr: "Port kapandı. Telsiz hâlâ yükleyici kipinde: kapatıp açın, normal yazılımı başlar. Telsize hiçbir şey yazılmadı.",
		en: "Port closed. The radio is still in loader mode: switch it off and on to start its firmware normally. Nothing was written to the radio.",
	},
	finish_after_restart: { tr: "Port kapandı. Güncelleme bitti.", en: "Port closed. The update is complete." },
	finish_after_verify: {
		tr: "Port kapandı. Yeni firmware yazıldı ve doğrulandı: telsizi kapatıp açın, yeni firmware başlar.",
		en: "Port closed. The new firmware was written and verified: switch the radio off and on and it starts.",
	},

	recovery_title: { tr: "Onarım", en: "Recovery" },
	recovery_written: {
		tr: "Yazma yarıda kaldı. Telsiz şu an AÇILMAYABİLİR; bu beklenen bir durumdur ve onarılabilir. Önyükleyici ve veri çipi (ayarlar, kanallar, kalibrasyon) yazılmadı. 1) Telsizi kapatın. 2) Kabloyu kontrol edin, sekmeyi önde tutun. 3) Sayfayı yenileyip baştan çalıştırın; sayfa telsizdeki yarım yazılımı tanımazsa Windows programının \"yedeksiz kurulum\" yolunu kullanın. Kaydı (log) kaydedin.",
		en: "The write stopped part way. The radio may NOT start now; this is expected and can be repaired. The bootloader and the data chip (settings, channels, calibration) were not written. 1) Switch the radio off. 2) Check the cable, keep the tab in front. 3) Reload this page and run it again; if the page does not recognise the half-written firmware, use the Windows program's \"install without backup\" path. Save the log.",
	},
	recovery_verified: {
		tr: "Yeni firmware yazıldı ve doğrulandı, ama yeniden başlatma gönderilemedi. Telsizi kapatıp açın: yeni firmware başlar.",
		en: "The new firmware was written and verified, but the restart could not be sent. Switch the radio off and on: the new firmware starts.",
	},

	log: { tr: "Kayıt", en: "Log" },
	btn_save_log: { tr: "Kaydı kaydet", en: "Save the log" },
	hidden_warning: { tr: "Sekme arka planda! Tarayıcı zamanlayıcıları yavaşlatır, işlem bozulabilir. Sekmeyi öne alın.", en: "The tab is in the background! The browser slows its timers and the run can fail. Bring the tab to the front." },
	busy_leave: { tr: "Telsizle işlem sürüyor.", en: "A radio operation is running." },
	writing_leave: { tr: "Telsize yazılıyor! Sayfadan çıkarsanız telsiz açılmayabilir.", en: "Writing to the radio! If you leave the page the radio may not start." },
	lost_text: {
		tr: "Bağlantı koptu. Telsize hiçbir şey yazılmadı: kabloyu takın, telsizi kapatıp açın ve baştan başlayın.",
		en: "The connection was lost. Nothing was written to the radio: plug the cable in, switch the radio off and on, and start again.",
	},
	error_prefix: { tr: "Durdu: ", en: "Stopped: " },
	power_cycle_after: { tr: "Telsizi kapatıp açın; sonra yeniden deneyebilirsiniz. Telsize hiçbir şey yazılmadı.", en: "Switch the radio off and on; then you can try again. Nothing was written to the radio." },

	compat_beta: { tr: "Bu bir beta sürüm: çoğu özellik henüz gerçek telsizde denenmedi.", en: "This is a beta release: most features were not yet tried on a real radio." },
	compat_unknown_current: { tr: "Telsizdeki sürüm imzalı listede yok; ayar uyumluluğu denetlenemedi.", en: "The installed version is not in the signed list; settings compatibility could not be checked." },
	compat_same: { tr: "Bu sürüm ({version}) zaten telsizde yüklü.", en: "This version ({version}) is already installed." },
	compat_downgrade: { tr: "Eski bir sürüme geçiyorsunuz ({from} → {to}).", en: "You are going back to an older version ({from} → {to})." },
	compat_settings_back: { tr: "Ayar biçimi geriye gidiyor ({from} → {to}): eski sürüm, yeni sürümde kaydedilen ayarları farklı okuyabilir.", en: "The settings format goes back ({from} → {to}): the older version can read settings saved by the newer one differently." },
	compat_codeplug_back: { tr: "Kanal biçimi geriye gidiyor ({from} → {to}): kurulumdan sonra kanallarınızı kontrol edin; gerekirse CPS ile yeniden yazın.", en: "The channel format goes back ({from} → {to}): check your channels after the install; write them again with the CPS if needed." },
	compat_min_version: { tr: "{current} sürümünün kaydettiği veriler en az {min} gerektirir; {target} bu verileri doğru okuyamayabilir.", en: "Data saved by {current} needs at least {min}; {target} may not read it correctly." },
	compat_format_up: { tr: "Yeni sürüm ayar/kanal biçimini yeniler: sonra eski bir sürüme dönmek uyarılı olur.", en: "The new version updates the settings/channel format: going back later comes with a warning." },

	// errors by FlashError.code
	err_gate_plan_fixed: { tr: "Yazma planı zaten sabit. Başka bir firmware seçmek için portu kapatıp 1. adımdan başlayın.", en: "The write plan is already fixed. To choose other firmware, close the port and start again from step 1." },
	err_install_order: { tr: "Adımlar sırasıyla yapılmalı (veya oturum durduruldu).", en: "The steps must be done in order (or the session was stopped)." },
	err_confirm_missing: { tr: "Yazmadan önce iki onay gerekli.", en: "Both confirmations are needed before writing." },
	err_confirm_downgrade: { tr: "Eski sürüme dönmek için ek onay kutusunu işaretleyin.", en: "Tick the extra box to go back to an older version." },
	err_write_refused: { tr: "Güvenlik kuralı bir flash komutunu engelledi (gönderilmedi): {detail}", en: "A safety rule blocked a flash command (not sent): {detail}" },
	err_plan_self_check: { tr: "Plan kendi denetiminden geçmedi: hiçbir şey yazılmadı.", en: "The plan failed its own check: nothing was written." },
	err_not_configured: { tr: "Monitörün DM-32UV yapılandırması doğrulanmadı: yazılmıyor.", en: "The monitor's DM-32UV configuration is not confirmed: not writing." },
	err_wel_not_set: { tr: "Flash yazmaya açılmadı ({what}, durum 0x{status}): çip yazmaya korumalı olabilir.", en: "The flash did not enable writing ({what}, status 0x{status}): the chip may be write-protected." },
	err_flash_busy: { tr: "Flash zamanında bitirmedi ({what}, durum 0x{status}).", en: "The flash did not finish in time ({what}, status 0x{status})." },
	err_readback_mismatch: { tr: "0x{addr} sektörü geri okunduğunda yanlış: durduruldu, yeniden denenmedi.", en: "Sector 0x{addr} reads back wrong: stopped, not tried again." },
	err_writes_incomplete: { tr: "Yazma planı tamamlanmadı.", en: "The write plan did not complete." },
	err_verify_program: { tr: "Son doğrulama başarısız: program belleği hedefle aynı değil (0x{addr}). Yeniden başlatma gönderilmedi.", en: "Final check failed: the program flash differs from the target (0x{addr}). No restart was sent." },
	err_verify_slot: { tr: "Son doğrulama başarısız: codec bölümü değişti. Yeniden başlatma gönderilmedi.", en: "Final check failed: the codec slot changed. No restart was sent." },
	err_verify_data: { tr: "Son doğrulama başarısız: veri çipinde 0x{addr} sektörünün CRC'si değişti. Yeniden başlatma gönderilmedi.", en: "Final check failed: the data chip's sector 0x{addr} CRC changed. No restart was sent." },
	err_lost: { tr: "Bağlantı koptu (kablo çıktı veya port kapandı).", en: "The connection was lost (cable unplugged or port closed)." },
	err_stopped: { tr: "Durduruldu.", en: "Stopped." },
	err_no_port_chosen: { tr: "Port seçilmedi.", en: "No port was chosen." },
	err_gesture: { tr: "Tarayıcı port penceresini açmadı: düğmeye yeniden tıklayın.", en: "The browser did not open the port chooser: click the button again." },
	err_security: { tr: "Tarayıcı seri porta izin vermiyor (güvenli bağlantı veya izin sorunu).", en: "The browser does not allow the serial port (secure context or permission)." },
	err_not_allowed: { tr: "Seri port izni verilmedi.", en: "Permission for the serial port was not given." },
	err_port_open_here: { tr: "Port bu sayfada zaten açık: sayfayı yenileyin.", en: "The port is already open in this page: reload the page." },
	err_port_busy: {
		tr: "Port açılamadı: başka bir program kullanıyor. DDM32 Plus Windows programını (canlı panel, CPS) veya bu sayfanın başka bir sekmesini kapatın.",
		en: "The port could not be opened: another program uses it. Close the DDM32 Plus Windows program (live panel, CPS) or another tab of this page.",
	},
	err_guard_refused: { tr: "Güvenlik kuralı bir komutu engelledi (gönderilmedi): {detail}", en: "A safety rule blocked a command (not sent): {detail}" },
	err_monitor_hash: { tr: "RAM monitörü dosyası sabitlenmiş olan değil (SHA-256 farklı). Sayfa bozuk veya değiştirilmiş.", en: "The RAM monitor file is not the pinned one (SHA-256 differs). The page is damaged or changed." },
	err_monitor_image: { tr: "RAM monitörü dosyası beklenen biçimde değil.", en: "The RAM monitor file does not have the expected layout." },
	err_rom_booted: { tr: "Telsiz kendi yazılımını başlattı (önyükleme ROM'u yükleyiciyi almadı). Telsizi kapatın, \"Telsiz kapalı\" düğmesine basın, sonra açın.", en: "The radio started its own firmware (the boot ROM did not take the loader). Switch the radio off, press \"The radio is off\", then switch it on." },
	err_rom_timeout: { tr: "Önyükleme ROM'u selam vermedi. Kablo takılı mı? Telsizi kapatıp yeniden başlayın.", en: "The boot ROM did not greet. Is the cable plugged in? Switch the radio off and start again." },
	err_rom_load: { tr: "Önyükleme ROM'u yükleyiciyi almadı ({detail}). Kabloyu ve fişi kontrol edin; bazı CH340 kablolar bu adımda başarısız olur.", en: "The boot ROM did not take the loader ({detail}). Check the cable and the plug; some CH340 cables fail at this step." },
	err_rom_late: { tr: "ROM yanıtı geç aldı. Kabloyu doğrudan bilgisayara takın (USB hub olmadan) ve yeniden deneyin.", en: "The ROM got the answer too late. Plug the cable directly into the computer (no USB hub) and try again." },
	err_monitor_silent: { tr: "Monitör başlatıldı ama yanıt vermiyor.", en: "The monitor was started but does not answer." },
	err_monitor_status: { tr: "Monitör isteği reddetti.", en: "The monitor refused a request." },
	err_monitor_no_reply: { tr: "Monitörden temiz yanıt gelmedi ({detail}).", en: "No clean reply from the monitor ({detail})." },
	err_monitor_hello: { tr: "Monitör beklenmeyen bir yanıt verdi.", en: "The monitor gave an unexpected answer." },
	err_monitor_frame: { tr: "Bozuk yanıt ({detail}).", en: "Damaged reply ({detail})." },
	err_monitor_protocol: { tr: "Monitör beklenen sürümde değil.", en: "The monitor is not the expected version." },
	err_monitor_spi: { tr: "Flash yanıtı yanlış uzunlukta.", en: "The flash reply has the wrong length." },
	err_monitor_sums: { tr: "CRC yanıtı yanlış uzunlukta.", en: "The CRC reply has the wrong length." },
	err_monitor_range: { tr: "Okuma aralığı geçersiz.", en: "Invalid read range." },
	err_timer_insane: { tr: "Telsizin saati anlamsız ({hz} Hz): yapılandırılmadı.", en: "The radio's clock makes no sense ({hz} Hz): not configured." },
	err_board_config: { tr: "Monitör DM-32UV yapılandırmasını almadı (kart {board}, bayrak {flags}). Bu bir DM-32UV mi?", en: "The monitor did not take the DM-32UV configuration (board {board}, flags {flags}). Is this a DM-32UV?" },
	err_jedec_silent: { tr: "Flash çipi kimlik komutuna yanıt vermiyor ({jedec}).", en: "A flash chip does not answer the ID command ({jedec})." },
	err_jedec_malformed: { tr: "Flash kimliği bozuk ({jedec}).", en: "Malformed flash ID ({jedec})." },
	err_jedec_density: { tr: "Bilinmeyen flash boyutu ({jedec}).", en: "Unknown flash size ({jedec})." },
	err_jedec_progmem: { tr: "Program çipi {jedec}: c84014 (1 MiB) bekleniyordu. Bu sayfa yalnızca bilinen DM-32UV'yi destekler.", en: "Program flash {jedec}: c84014 (1 MiB) expected. This page supports only the known DM-32UV." },
	err_jedec_data: { tr: "Veri çipi {jedec}: ef4018 (16 MiB) bekleniyordu.", en: "Data flash {jedec}: ef4018 (16 MiB) expected." },
	err_read_failed: { tr: "Okuma başarısız (0x{addr}): kablo bağlantısı güvenilir değil.", en: "The read failed (0x{addr}): the cable connection is not reliable." },
	err_read_crc_mismatch: { tr: "Okunan veri telsizin CRC'siyle uyuşmuyor.", en: "The read does not match the radio's CRC." },
	err_read_incomplete: { tr: "Okuma eksik.", en: "Incomplete read." },
	err_reads_differ: { tr: "İki okuma farklı: bağlantı güvenilir değil. Başka bir kablo veya USB portu deneyin.", en: "The two reads differ: the connection is not reliable. Try another cable or USB port." },
	err_read_suspicious: { tr: "Okuma boş veya iki yarısı aynı: kullanılabilir bir okuma değil.", en: "The read is blank or its two halves are equal: not a usable read." },
	err_order: { tr: "Önce önceki adımı tamamlayın.", en: "Finish the previous step first." },
	err_slot_missing: { tr: "0xE8000'de hazırlanmış codec bölümü yok: Classic düzeni değil. Windows programını kullanın.", en: "No prepared codec slot at 0xE8000: not the Classic layout. Use the Windows program." },
	err_slot_bounds: { tr: "Codec bölümü bozuk.", en: "The codec slot is damaged." },
	err_slot_crc: { tr: "Codec bölümünün CRC'si yanlış.", en: "The codec slot's CRC is wrong." },
	err_not_ddm32: { tr: "Telsizde DDM32 Plus yok ({firmware}, {layout}). Bu sayfa yalnızca kurulu DDM32 Plus'ı günceller: Windows programını kullanın.", en: "The radio does not run DDM32 Plus ({firmware}, {layout}). This page only updates an installed DDM32 Plus: use the Windows program." },
	err_build_unlisted: { tr: "Telsizdeki yazılım imzalı bir DDM32 Plus sürümü değil (yerel derleme, yarım yazılmış telsiz veya başka yazılım). Windows programını kullanın.", en: "The radio's firmware is not a signed DDM32 Plus release (a local build, a half-written radio or other firmware). Use the Windows program." },
	err_image_size: { tr: "Görüntü 1 MiB değil.", en: "The image is not 1 MiB." },
	err_app_size: { tr: "Uygulama codec bölümünden önce bitmeli.", en: "The application must end before the codec slot." },
	err_plan_slot: { tr: "Plan codec bölümüne dokunacaktı: reddedildi.", en: "The plan would touch the codec slot: refused." },
	err_plan_boot: { tr: "Plan önyükleme alanına dokunacaktı: reddedildi.", en: "The plan would touch the boot area: refused." },
	err_manifest_invalid: { tr: "İmzalı liste geçersiz ({detail}).", en: "The signed list is invalid ({detail})." },
	err_manifest_signature: { tr: "İmza geçersiz: dosya resmi DDM32 Plus anahtarıyla imzalanmamış veya değiştirilmiş.", en: "Invalid signature: the file is not signed with the official DDM32 Plus key or was changed." },
	err_version_invalid: { tr: "Sürüm geçersiz ({version}).", en: "Invalid version ({version})." },
	err_legacy_not_installable: { tr: "Bu sürüm eski DDM25 adlarını kullanıyor; bu sayfa kuramaz.", en: "This release uses the old DDM25 names; this page cannot install it." },
	err_package_not_listed: { tr: "Firmware dosyasının SHA-256'sı imzalı listedekiyle aynı değil.", en: "The firmware file's SHA-256 does not match the signed list." },
	err_package_contents: { tr: "Paket beklenen üç dosyayı içermiyor.", en: "The package does not hold the three expected files." },
	err_package_json: { tr: "Paketteki derleme bilgisi okunamadı.", en: "The build manifest in the package cannot be read." },
	err_package_build: { tr: "Paketin derleme denetimi başarısız.", en: "The package's build check failed." },
	err_package_app_mismatch: { tr: "Paketteki uygulama imzalı listedekiyle aynı değil.", en: "The application in the package is not the signed one." },
	err_zip_invalid: { tr: "Zip dosyası bozuk ({detail}).", en: "The zip file is damaged ({detail})." },
	err_index_invalid: { tr: "Sayfanın sürüm listesi bozuk.", en: "The page's release list is damaged." },
	err_fetch_failed: { tr: "Dosya alınamadı ({path}).", en: "A file could not be fetched ({path})." },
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

// The user's text for an error: by its code when known, else its English message
export function errorText(e) {
	const code = e?.code;
	const params = { ...(e?.params || {}) };
	if (typeof params.addr === "number") params.addr = params.addr.toString(16);
	if (code && has(`err_${code}`)) return t(`err_${code}`, params);
	return e?.message || String(e);
}

export const KEYS = Object.keys(T);
export const TEXTS = T;
