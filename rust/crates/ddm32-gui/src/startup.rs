// SPDX-License-Identifier: GPL-3.0-or-later
//! The window's start: which renderer, and what happens when the window cannot come up.
//!
//! The release program has no console (`windows_subsystem = "windows"`), so an error from `AppWindow::new()` or
//! `ui.run()`, or a panic, used to end the program without a word. Slint's winit backend makes the OpenGL context
//! of its default renderer (FemtoVG) only inside the event loop (`resume()`), where its own fallback to another
//! renderer no longer applies: a PC without a usable OpenGL 2/3 driver (old or missing GPU driver, some remote
//! desktops and virtual machines) gets an error from `ui.run()`. This module:
//!
//! 1. picks the renderer: the **software renderer** (no GPU needed, slower) when `SLINT_BACKEND` already names a
//!    software renderer, when `DDM32_RENDERER_RETRY` says this is the relaunch below, when the marker file
//!    `<data folder>/logs/software-renderer` exists, or when `logs/renderer-probe` is left from the last start.
//!    The probe is written before a default-renderer window is made and removed 3 s after its event loop runs (or
//!    when it returns); a probe that is still there means the last start died in its first seconds, for example a
//!    hard crash inside a GPU driver that no Rust code can catch. A probe turns into the marker, so the choice
//!    stays. The probe holds its program's process id: a probe whose program still runs (a second start within the
//!    first one's 3 s, e.g. a double double-click) is not a crash and is ignored. Otherwise the default renderer
//!    (FemtoVG on OpenGL).
//! 2. when the default renderer fails before its window was up (an error, or a panic, before the 3 s above): writes
//!    the error to
//!    `logs/startup.log`, writes the marker and starts this program again with the same arguments and
//!    `SLINT_BACKEND=winit-software` + `DDM32_RENDERER_RETRY=1`. The relaunch always uses the software renderer, and
//!    only a default-renderer start relaunches, so it can never loop.
//! 3. when the software renderer fails too (or the relaunch cannot start): logs it and shows a native message box
//!    (Turkish and English: the language setting may be unreadable then) with the log file's full path; non-zero
//!    exit code.
//! 4. panics: a hook appends every panic (thread, place, text) to `logs/crash.log` and then calls the previous hook.
//!    It shows nothing, because worker threads catch their panics on purpose (`worker::caught`). A panic that
//!    reaches the main thread shows the box with crash.log's path.
//!
//! When the logs folder cannot be written, the files go to the system's temp folder (`ddm32plus-startup.log`,
//! `ddm32plus-crash.log`) and the box names that path.
//!
//! **Back to the GPU renderer:** delete `logs/software-renderer` in the data folder (the program's folder on
//! Windows). If the default renderer still fails, the next start goes back to software by itself.
//!
//! The software renderer is chosen with `slint::BackendSelector` (winit + "software"), not by setting
//! `SLINT_BACKEND` in this process: changing the environment of a running process is unsound once threads exist
//! (`set_var` is `unsafe` in edition 2024), and the selector returns an error when the renderer is missing instead
//! of Slint's silent "fallback to default" for an unknown `SLINT_BACKEND`. The relaunched child gets the variable
//! through `Command::env`, which is safe.

use ddm32_core::app_info;
use std::io;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

/// `logs/software-renderer`: always start with the software renderer (delete it to go back to the GPU).
pub const SOFTWARE_MARKER: &str = "software-renderer";
/// `logs/renderer-probe`: a default-renderer start that has not drawn its window yet.
pub const PROBE: &str = "renderer-probe";
pub const STARTUP_LOG: &str = "startup.log";
pub const CRASH_LOG: &str = "crash.log";
/// The prefix of the log files in the temp folder when the logs folder cannot be written.
pub const TEMP_PREFIX: &str = "ddm32plus-";
/// Set (to 1) in the relaunched child: it uses the software renderer and never relaunches.
pub const RETRY_ENV: &str = "DDM32_RENDERER_RETRY";
pub const BACKEND_ENV: &str = "SLINT_BACKEND";
pub const SOFTWARE_BACKEND: &str = "winit-software";
/// How long after the event loop starts the probe is removed: the window has drawn by then.
pub const PROBE_CLEAR_DELAY: Duration = Duration::from_secs(3);
/// Exit code of a start that failed for good (a box was shown).
pub const EXIT_FAILED: i32 = 1;
/// Exit code after an uncaught main-thread panic (Rust's own code for a panic).
pub const EXIT_PANIC: i32 = 101;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Renderer {
    /// Slint's default for this build: FemtoVG on OpenGL.
    Default,
    Software,
}

/// Why the software renderer was chosen.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reason {
    /// `SLINT_BACKEND` already names a software renderer (set by the user): Slint reads it itself.
    Env,
    /// `DDM32_RENDERER_RETRY`: this is the relaunch after the default renderer failed.
    Retry,
    /// `logs/software-renderer` exists.
    Marker,
    /// `logs/renderer-probe` was left by the last start.
    Probe,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Choice {
    pub renderer: Renderer,
    pub reason: Option<Reason>,
}

impl Choice {
    /// Selected with `BackendSelector` (all software reasons but `Env`, which Slint reads itself).
    pub fn selects_software(&self) -> bool {
        self.renderer == Renderer::Software && self.reason != Some(Reason::Env)
    }

    pub fn label(&self) -> String {
        match (self.renderer, self.reason) {
            (Renderer::Default, _) => "default".into(),
            (Renderer::Software, Some(r)) => format!("software ({})", format!("{r:?}").to_lowercase()),
            (Renderer::Software, None) => "software".into(),
        }
    }
}

/// Where the window failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Failure {
    /// "renderer selection", "window", "event loop" or "panic".
    pub stage: &'static str,
    pub error: String,
}

impl Failure {
    pub fn new(stage: &'static str, error: impl ToString) -> Failure {
        Failure { stage, error: error.to_string() }
    }
}

/// Everything the start touches outside this module (tests pass a fake).
pub trait Host {
    fn env(&self, name: &str) -> Option<String>;
    fn exists(&self, path: &Path) -> bool;
    fn create_dir(&mut self, path: &Path) -> io::Result<()>;
    fn write(&mut self, path: &Path, text: &str) -> io::Result<()>;
    fn append(&mut self, path: &Path, text: &str) -> io::Result<()>;
    fn remove(&mut self, path: &Path);
    fn temp_dir(&self) -> PathBuf;
    fn now_utc(&self) -> String;
    /// Makes the software renderer Slint's platform (before any window exists).
    fn select_software(&mut self) -> Result<(), String>;
    /// Starts this program again with `args` and the extra environment; does not wait.
    fn relaunch(&mut self, args: &[String], env: &[(&str, &str)]) -> io::Result<()>;
    fn message_box(&mut self, title: &str, text: &str);
    /// The file's text (None when it cannot be read).
    fn read(&self, path: &Path) -> Option<String>;
    /// This process's id.
    fn pid(&self) -> u32;
    /// Whether another process with this id runs (best effort; false when unknown).
    fn process_alive(&self, pid: u32) -> bool;
    /// True once the window has been up PROBE_CLEAR_DELAY (set by `arm_probe_clear`): a later failure is not the
    /// renderer's start, so it neither relaunches nor keeps the software renderer.
    fn window_up(&self) -> bool;
}

/// True when a `SLINT_BACKEND` value names the software renderer (`software`, `sw`, `winit-software`, `winit-sw`).
pub fn is_software_backend(value: &str) -> bool {
    let v = value.trim().to_lowercase();
    let renderer = v.split_once('-').map_or(v.as_str(), |(_, r)| r);
    matches!(renderer, "software" | "sw")
}

fn env_set(host: &dyn Host, name: &str) -> bool {
    host.env(name).is_some_and(|v| !v.trim().is_empty() && v.trim() != "0")
}

/// The renderer for this start (see the module text).
pub fn choose(host: &dyn Host, logs: &Path) -> Choice {
    let software = |reason| Choice { renderer: Renderer::Software, reason: Some(reason) };
    if host.env(BACKEND_ENV).is_some_and(|v| is_software_backend(&v)) {
        software(Reason::Env)
    } else if env_set(host, RETRY_ENV) {
        software(Reason::Retry)
    } else if host.exists(&logs.join(SOFTWARE_MARKER)) {
        software(Reason::Marker)
    } else if host.exists(&logs.join(PROBE)) && !probe_owner_runs(host, &logs.join(PROBE)) {
        software(Reason::Probe)
    } else {
        Choice { renderer: Renderer::Default, reason: None }
    }
}

/// The probe text: "<version> pid=<id>".
pub fn probe_text(host: &dyn Host) -> String {
    format!("{} pid={}", app_info::VERSION, host.pid())
}

/// True when the probe's program (another process) still runs: a parallel start, not a crash.
fn probe_owner_runs(host: &dyn Host, probe: &Path) -> bool {
    let pid = host.read(probe).and_then(|t| t.split_once("pid=").and_then(|(_, p)| p.trim().parse::<u32>().ok()));
    pid.is_some_and(|p| p != host.pid() && host.process_alive(p))
}

/// Before the window: creates the logs folder; a probe left by the last start becomes the marker (and is logged);
/// a default-renderer start writes a new probe, a software start removes a stale one.
pub fn prepare(host: &mut dyn Host, logs: &Path, choice: &Choice) {
    let _ = host.create_dir(logs);
    let probe = logs.join(PROBE);
    match choice.renderer {
        Renderer::Default => {
            let text = probe_text(host);
            let _ = host.write(&probe, &text);
        }
        Renderer::Software => {
            if choice.reason == Some(Reason::Probe) {
                let _ = host.write(&logs.join(SOFTWARE_MARKER), &marker_text(host));
                let entry = log_entry(
                    host,
                    choice,
                    "start",
                    "the last start with the default renderer ended in its first seconds",
                    "software renderer from now on (delete logs/software-renderer to go back)",
                );
                append_log(host, logs, STARTUP_LOG, &entry);
            }
            if host.exists(&probe) {
                host.remove(&probe);
            }
        }
    }
}

fn marker_text(host: &dyn Host) -> String {
    format!(
        "{} {}: the default (OpenGL) renderer failed on this PC.\nDelete this file to try the default renderer again.\n",
        host.now_utc(),
        app_info::VERSION
    )
}

/// One startup.log entry.
pub fn log_entry(host: &dyn Host, choice: &Choice, stage: &str, error: &str, action: &str) -> String {
    format!(
        "{} {} {} renderer={} {stage}: {}\n  -> {action}\n",
        host.now_utc(),
        app_info::NAME,
        app_info::VERSION,
        choice.label(),
        error.trim()
    )
}

/// Appends `text` to `logs/name`, or to `<temp>/ddm32plus-name` when that fails. The path written, or None.
pub fn append_log(host: &mut dyn Host, logs: &Path, name: &str, text: &str) -> Option<PathBuf> {
    let _ = host.create_dir(logs);
    let first = logs.join(name);
    if host.append(&first, text).is_ok() {
        return Some(first);
    }
    let temp = host.temp_dir().join(format!("{TEMP_PREFIX}{name}"));
    host.append(&temp, text).ok().map(|_| temp)
}

fn path_text(path: Option<&Path>) -> String {
    path.map_or_else(|| "(günlük yazılamadı / the log could not be written)".into(), |p| p.display().to_string())
}

/// The box after a failed start (Turkish and English).
pub fn failure_text(failure: &Failure, log: Option<&Path>) -> String {
    format!(
        "{name} penceresi açılamadı.\nThe {name} window could not be opened.\n\n{stage}: {error}\n\n\
         Ayrıntılar / Details:\n{log}",
        name = app_info::NAME,
        stage = failure.stage,
        error = failure.error.trim(),
        log = path_text(log)
    )
}

/// The box after an uncaught main-thread panic.
pub fn panic_text(message: &str, log: Option<&Path>) -> String {
    format!(
        "{name} beklenmedik bir hata yüzünden kapandı.\n{name} closed after an unexpected error.\n\n{message}\n\n\
         Ayrıntılar / Details:\n{log}",
        name = app_info::NAME,
        message = message.trim(),
        log = path_text(log)
    )
}

/// After `failure`: relaunch with the software renderer (a default-renderer start, not itself a relaunch, whose window
/// was not up yet), else log, box and EXIT_FAILED. Returns the exit code.
pub fn on_failure(host: &mut dyn Host, logs: &Path, choice: &Choice, failure: &Failure, args: &[String]) -> i32 {
    let probe = logs.join(PROBE);
    if host.exists(&probe) {
        host.remove(&probe);
    }
    if choice.renderer == Renderer::Default && !env_set(host, RETRY_ENV) && !host.window_up() {
        let marker = host.write(&logs.join(SOFTWARE_MARKER), &marker_text(host));
        let action = match &marker {
            Ok(()) => "relaunching with the software renderer (logs/software-renderer written)".to_string(),
            Err(e) => format!("relaunching with the software renderer (marker not written: {e})"),
        };
        let entry = log_entry(host, choice, failure.stage, &failure.error, &action);
        append_log(host, logs, STARTUP_LOG, &entry);
        match host.relaunch(args, &[(BACKEND_ENV, SOFTWARE_BACKEND), (RETRY_ENV, "1")]) {
            Ok(()) => return 0,
            Err(e) => {
                let relaunch = Failure::new("relaunch", format!("{e} (after {}: {})", failure.stage, failure.error));
                return give_up(host, logs, choice, &relaunch);
            }
        }
    }
    give_up(host, logs, choice, failure)
}

fn give_up(host: &mut dyn Host, logs: &Path, choice: &Choice, failure: &Failure) -> i32 {
    let entry = log_entry(host, choice, failure.stage, &failure.error, "message box, exit");
    let log = append_log(host, logs, STARTUP_LOG, &entry);
    host.message_box(app_info::NAME, &failure_text(failure, log.as_deref()));
    EXIT_FAILED
}

/// The text of a panic payload.
pub fn panic_message(payload: &(dyn std::any::Any + Send)) -> String {
    payload
        .downcast_ref::<&str>()
        .map(|s| s.to_string())
        .or_else(|| payload.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "unknown panic".into())
}

/// The whole start after the self-update helper check: choose, prepare, run `body` (makes the window and runs the
/// event loop) and handle its end. Returns the exit code.
pub fn run(
    host: &mut dyn Host,
    logs: &Path,
    args: &[String],
    body: impl FnOnce(&Choice) -> Result<(), Failure>,
) -> i32 {
    let choice = choose(host, logs);
    prepare(host, logs, &choice);
    if choice.selects_software() {
        if let Err(e) = host.select_software() {
            return on_failure(host, logs, &choice, &Failure::new("renderer selection", e), args);
        }
    }
    let probe = logs.join(PROBE);
    match catch_unwind(AssertUnwindSafe(|| body(&choice))) {
        Ok(Ok(())) => {
            if host.exists(&probe) {
                host.remove(&probe);
            }
            0
        }
        Ok(Err(failure)) => on_failure(host, logs, &choice, &failure, args),
        Err(payload) => {
            let message = panic_message(payload.as_ref());
            // the window never came up, so this may be the renderer (a driver that panics instead of returning an
            // error); treat it as a failed start
            if choice.renderer == Renderer::Default && !host.window_up() {
                return on_failure(host, logs, &choice, &Failure::new("panic", message), args);
            }
            let entry = log_entry(host, &choice, "panic", &message, "message box, exit");
            let startup = append_log(host, logs, STARTUP_LOG, &entry);
            let crash = last_crash_log().or(startup);
            host.message_box(app_info::NAME, &panic_text(&message, crash.as_deref()));
            EXIT_PANIC
        }
    }
}

static WINDOW_UP: AtomicBool = AtomicBool::new(false);

/// PROBE_CLEAR_DELAY after the event loop starts (call before `ui.run()`): the window is up, the probe goes.
pub fn arm_probe_clear(logs: &Path) {
    let probe = logs.join(PROBE);
    slint::Timer::single_shot(PROBE_CLEAR_DELAY, move || {
        WINDOW_UP.store(true, Ordering::SeqCst);
        let _ = std::fs::remove_file(&probe);
    });
}

// ---- panics --------------------------------------------------------------------------------------------------------

static CRASH_LOG_WRITTEN: Mutex<Option<PathBuf>> = Mutex::new(None);

/// The crash.log the panic hook wrote last (None before any panic).
pub fn last_crash_log() -> Option<PathBuf> {
    CRASH_LOG_WRITTEN.lock().ok().and_then(|g| g.clone())
}

/// One crash.log entry.
pub fn crash_entry(now: &str, thread: &str, location: &str, message: &str) -> String {
    format!(
        "{now} {} {} thread '{thread}' panicked at {location}: {}\n",
        app_info::NAME,
        app_info::VERSION,
        message.trim()
    )
}

/// Appends every panic to `logs/crash.log` (or the temp folder's), then calls the hook that was there before. Shows
/// nothing: worker threads catch their panics on purpose.
pub fn install_panic_hook(logs: PathBuf) {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let thread = std::thread::current();
        let location = info.location().map_or_else(|| "?".into(), |l| l.to_string());
        let entry = crash_entry(
            &ddm32_core::releases::client::now_utc(),
            thread.name().unwrap_or("unnamed"),
            &location,
            &panic_message(info.payload()),
        );
        let written = append_log(&mut RealHost, &logs, CRASH_LOG, &entry);
        if let (Some(path), Ok(mut last)) = (written, CRASH_LOG_WRITTEN.lock()) {
            *last = Some(path);
        }
        previous(info);
    }));
}

// ---- the real host -------------------------------------------------------------------------------------------------

/// The real files, environment, Slint selector, process start and message box.
pub struct RealHost;

impl Host for RealHost {
    fn env(&self, name: &str) -> Option<String> {
        std::env::var(name).ok()
    }
    fn exists(&self, path: &Path) -> bool {
        path.exists()
    }
    fn create_dir(&mut self, path: &Path) -> io::Result<()> {
        std::fs::create_dir_all(path)
    }
    fn write(&mut self, path: &Path, text: &str) -> io::Result<()> {
        std::fs::write(path, text)
    }
    fn append(&mut self, path: &Path, text: &str) -> io::Result<()> {
        use std::io::Write;
        std::fs::OpenOptions::new().create(true).append(true).open(path)?.write_all(text.as_bytes())
    }
    fn remove(&mut self, path: &Path) {
        let _ = std::fs::remove_file(path);
    }
    fn temp_dir(&self) -> PathBuf {
        std::env::temp_dir()
    }
    fn now_utc(&self) -> String {
        ddm32_core::releases::client::now_utc()
    }
    fn select_software(&mut self) -> Result<(), String> {
        slint::BackendSelector::new()
            .backend_name("winit".into())
            .renderer_name("software".into())
            .select()
            .map_err(|e| e.to_string())
    }
    fn relaunch(&mut self, args: &[String], env: &[(&str, &str)]) -> io::Result<()> {
        let exe = std::env::current_exe()?;
        let mut cmd = std::process::Command::new(exe);
        cmd.args(args);
        for (k, v) in env {
            cmd.env(k, v);
        }
        cmd.spawn().map(|_| ())
    }
    fn message_box(&mut self, title: &str, text: &str) {
        show_message_box(title, text);
    }
    fn read(&self, path: &Path) -> Option<String> {
        std::fs::read_to_string(path).ok()
    }
    fn pid(&self) -> u32 {
        std::process::id()
    }
    fn process_alive(&self, pid: u32) -> bool {
        process_alive(pid)
    }
    fn window_up(&self) -> bool {
        WINDOW_UP.load(Ordering::SeqCst)
    }
}

#[cfg(windows)]
fn process_alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    // SAFETY: a plain query; the handle is checked for null and closed.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut code = 0u32;
        let ok = GetExitCodeProcess(handle, &mut code) != 0;
        CloseHandle(handle);
        ok && code == STILL_ACTIVE as u32
    }
}

/// Linux: /proc; elsewhere unknown (false: a leftover probe then always counts as a crash).
#[cfg(not(windows))]
fn process_alive(pid: u32) -> bool {
    Path::new(&format!("/proc/{pid}")).exists()
}

#[cfg(windows)]
fn show_message_box(title: &str, text: &str) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};
    let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (text, title) = (wide(text), wide(title));
    // SAFETY: both strings are NUL-terminated UTF-16 buffers that live until the call returns; no owner window.
    unsafe {
        MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_ICONERROR | MB_OK);
    }
}

#[cfg(not(windows))]
fn show_message_box(title: &str, text: &str) {
    eprintln!("{title}: {text}");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::{BTreeMap, BTreeSet};

    /// (arguments, extra environment) of one relaunch
    type Relaunch = (Vec<String>, Vec<(String, String)>);

    #[derive(Default)]
    struct Fake {
        env: BTreeMap<String, String>,
        files: BTreeMap<PathBuf, String>,
        /// writes under these folders fail
        read_only: BTreeSet<PathBuf>,
        select_error: Option<String>,
        selected: usize,
        relaunch_error: bool,
        relaunches: Vec<Relaunch>,
        boxes: Vec<(String, String)>,
        /// set by a body: what arm_probe_clear does once the window is up (the probe reads as gone)
        window_up: std::rc::Rc<std::cell::Cell<bool>>,
        /// other processes that run
        alive: BTreeSet<u32>,
    }

    impl Fake {
        fn blocked(&self, path: &Path) -> io::Result<()> {
            if self.read_only.iter().any(|d| path.starts_with(d)) {
                Err(io::Error::new(io::ErrorKind::PermissionDenied, "read-only"))
            } else {
                Ok(())
            }
        }
        fn file(&self, path: PathBuf) -> Option<&String> {
            self.files.get(&path)
        }
    }

    impl Host for Fake {
        fn env(&self, name: &str) -> Option<String> {
            self.env.get(name).cloned()
        }
        fn exists(&self, path: &Path) -> bool {
            if self.window_up.get() && path.ends_with(PROBE) {
                return false;
            }
            self.files.contains_key(path)
        }
        fn create_dir(&mut self, path: &Path) -> io::Result<()> {
            self.blocked(path)
        }
        fn write(&mut self, path: &Path, text: &str) -> io::Result<()> {
            self.blocked(path)?;
            self.files.insert(path.to_path_buf(), text.into());
            Ok(())
        }
        fn append(&mut self, path: &Path, text: &str) -> io::Result<()> {
            self.blocked(path)?;
            self.files.entry(path.to_path_buf()).or_default().push_str(text);
            Ok(())
        }
        fn remove(&mut self, path: &Path) {
            self.files.remove(path);
        }
        fn temp_dir(&self) -> PathBuf {
            PathBuf::from("/tmp")
        }
        fn now_utc(&self) -> String {
            "2026-12-17T10:00:00Z".into()
        }
        fn select_software(&mut self) -> Result<(), String> {
            self.selected += 1;
            self.select_error.clone().map_or(Ok(()), Err)
        }
        fn relaunch(&mut self, args: &[String], env: &[(&str, &str)]) -> io::Result<()> {
            if self.relaunch_error {
                return Err(io::Error::other("cannot start"));
            }
            let env = env.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
            self.relaunches.push((args.to_vec(), env));
            Ok(())
        }
        fn message_box(&mut self, title: &str, text: &str) {
            self.boxes.push((title.into(), text.into()));
        }
        fn read(&self, path: &Path) -> Option<String> {
            self.files.get(path).cloned()
        }
        fn pid(&self) -> u32 {
            4242
        }
        fn process_alive(&self, pid: u32) -> bool {
            self.alive.contains(&pid)
        }
        fn window_up(&self) -> bool {
            self.window_up.get()
        }
    }

    fn logs() -> PathBuf {
        PathBuf::from("/data/logs")
    }
    fn args() -> Vec<String> {
        vec!["--update-check".into(), "/data/updates/started.txt".into()]
    }
    const DEFAULT: Choice = Choice { renderer: Renderer::Default, reason: None };

    #[test]
    fn software_backend_values() {
        for v in ["winit-software", "software", "sw", "WINIT-SW", " Software "] {
            assert!(is_software_backend(v), "{v}");
        }
        for v in ["", "winit", "femtovg", "winit-femtovg", "qt", "skia"] {
            assert!(!is_software_backend(v), "{v}");
        }
    }

    #[test]
    fn choice_default_env_retry_marker_probe() {
        let mut h = Fake::default();
        assert_eq!(choose(&h, &logs()), DEFAULT);
        h.env.insert(BACKEND_ENV.into(), "winit-femtovg".into());
        assert_eq!(choose(&h, &logs()), DEFAULT, "a non-software SLINT_BACKEND is the user's own choice");
        h.files.insert(logs().join(PROBE), "3.2.0".into());
        assert_eq!(choose(&h, &logs()).reason, Some(Reason::Probe));
        h.files.insert(logs().join(SOFTWARE_MARKER), String::new());
        assert_eq!(choose(&h, &logs()).reason, Some(Reason::Marker));
        h.env.insert(RETRY_ENV.into(), "1".into());
        assert_eq!(choose(&h, &logs()).reason, Some(Reason::Retry));
        h.env.insert(BACKEND_ENV.into(), "winit-software".into());
        let c = choose(&h, &logs());
        assert_eq!((c.renderer, c.reason), (Renderer::Software, Some(Reason::Env)));
        assert!(!c.selects_software(), "Slint reads SLINT_BACKEND itself");
        h.env.insert(BACKEND_ENV.into(), "winit".into());
        h.env.insert(RETRY_ENV.into(), "0".into());
        assert_eq!(choose(&h, &logs()).reason, Some(Reason::Marker), "RETRY=0 is not set");
    }

    #[test]
    fn default_start_writes_probe_and_clean_end_removes_it() {
        let mut h = Fake::default();
        prepare(&mut h, &logs(), &DEFAULT);
        let probe = h.file(logs().join(PROBE)).unwrap();
        assert_eq!(probe, &format!("{} pid=4242", app_info::VERSION));
        let mut h = Fake::default();
        let code = run(&mut h, &logs(), &args(), |c| {
            assert_eq!(*c, DEFAULT);
            Ok(())
        });
        assert_eq!(code, 0);
        assert_eq!(h.selected, 0);
        assert!(h.files.is_empty(), "the probe is gone after a clean end: {:?}", h.files);
    }

    #[test]
    fn probe_from_last_start_becomes_marker_and_selects_software() {
        let mut h = Fake::default();
        h.files.insert(logs().join(PROBE), "3.2.0".into());
        let code = run(&mut h, &logs(), &args(), |c| {
            assert_eq!(c.reason, Some(Reason::Probe));
            Ok(())
        });
        assert_eq!(code, 0);
        assert_eq!(h.selected, 1);
        assert!(!h.exists(&logs().join(PROBE)));
        assert!(h.file(logs().join(SOFTWARE_MARKER)).unwrap().contains("Delete this file"));
        let log = h.file(logs().join(STARTUP_LOG)).unwrap();
        assert!(log.contains("renderer=software (probe)") && log.contains("first seconds"), "{log}");
    }

    #[test]
    fn probe_of_a_running_program_is_a_parallel_start_not_a_crash() {
        let mut h = Fake::default();
        h.files.insert(logs().join(PROBE), "3.2.1 pid=77".into());
        h.alive.insert(77);
        assert_eq!(choose(&h, &logs()), DEFAULT, "the first start is still in its first seconds");
        h.alive.clear();
        assert_eq!(choose(&h, &logs()).reason, Some(Reason::Probe), "its program is gone: a crash");
        h.files.insert(logs().join(PROBE), "3.2.1 pid=4242".into());
        h.alive.insert(4242);
        assert_eq!(choose(&h, &logs()).reason, Some(Reason::Probe), "our own (reused) id is not another program");
        h.files.insert(logs().join(PROBE), "3.2.0".into());
        assert_eq!(choose(&h, &logs()).reason, Some(Reason::Probe), "an old probe without an id counts");
    }

    #[test]
    fn error_after_the_window_was_up_shows_box_and_keeps_the_gpu() {
        let mut h = Fake::default();
        let up = h.window_up.clone();
        let code = run(&mut h, &logs(), &args(), |_| {
            up.set(true);
            Err(Failure::new("event loop", "device lost"))
        });
        assert_eq!(code, EXIT_FAILED);
        assert!(h.relaunches.is_empty());
        assert!(!h.exists(&logs().join(SOFTWARE_MARKER)));
        assert!(h.boxes[0].1.contains("event loop: device lost"));
    }

    #[test]
    fn marker_start_selects_software_and_writes_no_probe() {
        let mut h = Fake::default();
        h.files.insert(logs().join(SOFTWARE_MARKER), String::new());
        let c = choose(&h, &logs());
        prepare(&mut h, &logs(), &c);
        assert!(!h.exists(&logs().join(PROBE)));
        let mut h = Fake::default();
        h.files.insert(logs().join(SOFTWARE_MARKER), String::new());
        h.files.insert(logs().join(PROBE), "stale".into());
        assert_eq!(run(&mut h, &logs(), &args(), |_| Ok(())), 0);
        assert_eq!(h.selected, 1);
        assert!(!h.exists(&logs().join(PROBE)), "a stale probe is removed");
        assert!(h.exists(&logs().join(SOFTWARE_MARKER)), "the marker stays");
        assert!(h.boxes.is_empty() && h.relaunches.is_empty());
    }

    #[test]
    fn default_failure_relaunches_with_software_env_and_same_args() {
        let mut h = Fake::default();
        let code =
            run(&mut h, &logs(), &args(), |_| Err(Failure::new("event loop", "Could not create OpenGL context")));
        assert_eq!(code, 0);
        assert_eq!(h.relaunches.len(), 1);
        let (a, env) = &h.relaunches[0];
        assert_eq!(a, &args());
        assert!(env.contains(&(BACKEND_ENV.into(), SOFTWARE_BACKEND.into())));
        assert!(env.contains(&(RETRY_ENV.into(), "1".into())));
        assert!(h.exists(&logs().join(SOFTWARE_MARKER)));
        assert!(!h.exists(&logs().join(PROBE)));
        assert!(h.boxes.is_empty());
        let log = h.file(logs().join(STARTUP_LOG)).unwrap();
        for part in [
            "2026-12-17T10:00:00Z",
            app_info::VERSION,
            "renderer=default",
            "event loop: Could not create OpenGL context",
            "relaunching",
        ] {
            assert!(log.contains(part), "{part} missing in {log}");
        }
    }

    #[test]
    fn relaunched_child_is_software_and_never_relaunches() {
        let mut h = Fake::default();
        h.env.insert(BACKEND_ENV.into(), SOFTWARE_BACKEND.into());
        h.env.insert(RETRY_ENV.into(), "1".into());
        h.files.insert(logs().join(SOFTWARE_MARKER), String::new());
        let code = run(&mut h, &logs(), &args(), |c| {
            assert_eq!(c.renderer, Renderer::Software);
            Err(Failure::new("window", "no display"))
        });
        assert_eq!(code, EXIT_FAILED);
        assert!(h.relaunches.is_empty());
        assert_eq!(h.boxes.len(), 1);
        let (title, text) = &h.boxes[0];
        assert_eq!(title, app_info::NAME);
        let log_path = logs().join(STARTUP_LOG).display().to_string();
        assert!(text.contains("açılamadı") && text.contains("could not be opened"), "{text}");
        assert!(text.contains("window: no display") && text.contains(&log_path), "{text}");
        assert!(h.file(logs().join(STARTUP_LOG)).unwrap().contains("message box"));
    }

    #[test]
    fn retry_guard_even_with_default_renderer() {
        // a user's SLINT_BACKEND=winit-femtovg plus the guard: never a second relaunch
        let mut h = Fake::default();
        h.env.insert(RETRY_ENV.into(), "1".into());
        assert_eq!(on_failure(&mut h, &logs(), &DEFAULT, &Failure::new("event loop", "x"), &args()), EXIT_FAILED);
        assert!(h.relaunches.is_empty());
        assert_eq!(h.boxes.len(), 1);
    }

    #[test]
    fn software_selection_error_shows_box() {
        let mut h = Fake::default();
        h.files.insert(logs().join(SOFTWARE_MARKER), String::new());
        h.select_error = Some("renderer not built in".into());
        let mut ran = false;
        let code = run(&mut h, &logs(), &args(), |_| {
            ran = true;
            Ok(())
        });
        assert_eq!(code, EXIT_FAILED);
        assert!(!ran);
        assert!(h.boxes[0].1.contains("renderer selection: renderer not built in"));
    }

    #[test]
    fn relaunch_failure_shows_box() {
        let mut h = Fake { relaunch_error: true, ..Default::default() };
        let code = run(&mut h, &logs(), &args(), |_| Err(Failure::new("event loop", "no OpenGL")));
        assert_eq!(code, EXIT_FAILED);
        assert!(h.boxes[0].1.contains("relaunch: cannot start (after event loop: no OpenGL)"), "{:?}", h.boxes);
        assert!(h.exists(&logs().join(SOFTWARE_MARKER)), "the next start is software anyway");
    }

    #[test]
    fn unwritable_logs_fall_back_to_temp() {
        let mut h = Fake::default();
        h.read_only.insert(PathBuf::from("/data"));
        h.env.insert(RETRY_ENV.into(), "1".into());
        let code = run(&mut h, &logs(), &args(), |_| Err(Failure::new("window", "boom")));
        assert_eq!(code, EXIT_FAILED);
        let temp = PathBuf::from("/tmp").join("ddm32plus-startup.log");
        assert!(h.file(temp.clone()).unwrap().contains("window: boom"));
        assert!(h.boxes[0].1.contains(&temp.display().to_string()));
        // nothing writable at all: the box says so
        let mut h = Fake::default();
        h.read_only.insert(PathBuf::from("/"));
        h.env.insert(RETRY_ENV.into(), "1".into());
        run(&mut h, &logs(), &args(), |_| Err(Failure::new("window", "boom")));
        assert!(h.boxes[0].1.contains("could not be written"));
    }

    #[test]
    fn early_panic_with_default_renderer_relaunches_late_panic_shows_box() {
        let mut h = Fake::default();
        let code = run(&mut h, &logs(), &args(), |_| panic!("driver said no"));
        assert_eq!(code, 0);
        assert_eq!(h.relaunches.len(), 1);
        assert!(h.file(logs().join(STARTUP_LOG)).unwrap().contains("panic: driver said no"));
        // the probe was removed (the window was up, arm_probe_clear) before the panic: a bug, not the renderer
        let mut h = Fake::default();
        let up = h.window_up.clone();
        let code = run(&mut h, &logs(), &args(), |_| {
            up.set(true);
            panic!("bug after start")
        });
        assert_eq!(code, EXIT_PANIC);
        assert!(h.relaunches.is_empty());
        assert!(!h.exists(&logs().join(SOFTWARE_MARKER)));
        assert!(h.boxes[0].1.contains("bug after start"));
        let mut h = Fake::default();
        h.files.insert(logs().join(SOFTWARE_MARKER), String::new());
        let code = run(&mut h, &logs(), &args(), |_| panic!("bug in a page"));
        assert_eq!(code, EXIT_PANIC);
        assert!(h.relaunches.is_empty());
        assert!(h.boxes[0].1.contains("bug in a page") && h.boxes[0].1.contains("unexpected error"));
    }

    #[test]
    fn panic_hook_writes_crash_log_and_chains() {
        let dir = std::env::temp_dir().join(format!("ddm32-startup-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let logs = dir.join("logs");
        std::fs::create_dir_all(&logs).unwrap();
        let original = std::panic::take_hook();
        std::panic::set_hook(Box::new(|_| {})); // the "previous" hook: silent
        install_panic_hook(logs.clone());
        let r = std::thread::Builder::new().name("worker-x".into()).spawn(|| panic!("worker bug 42")).unwrap().join();
        let _ = std::panic::take_hook();
        std::panic::set_hook(original);
        assert!(r.is_err());
        let text = std::fs::read_to_string(logs.join(CRASH_LOG)).unwrap();
        assert!(text.contains("thread 'worker-x' panicked at") && text.contains("worker bug 42"), "{text}");
        assert!(text.contains(app_info::VERSION) && text.contains("startup.rs"), "{text}");
        assert_eq!(last_crash_log(), Some(logs.join(CRASH_LOG)));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn texts_are_bilingual() {
        let f = Failure::new("event loop", "x");
        let t = failure_text(&f, Some(Path::new("C:/p/logs/startup.log")));
        assert!(t.contains("Ayrıntılar / Details:\nC:/p/logs/startup.log"));
        let t = panic_text("m", None);
        assert!(t.contains("kapandı") && t.contains("could not be written"));
        assert_eq!(crash_entry("T", "main", "a.rs:1:2", " m \n").lines().count(), 1);
    }
}
