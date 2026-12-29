#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() -> std::process::ExitCode {
    #[cfg(windows)]
    {
        let args: Vec<String> = std::env::args().collect();
        if let Some((pid, target)) = aniplayer_lib::updates::apply_update_args(&args) {
            return aniplayer_lib::updates::apply_update(pid, target);
        }
        if !cfg!(debug_assertions) && aniplayer_lib::updates::run_startup_update() {
            return std::process::ExitCode::SUCCESS;
        }
    }
    if aniplayer_lib::run().is_err() {
        return std::process::ExitCode::FAILURE;
    }
    std::process::ExitCode::SUCCESS
}
