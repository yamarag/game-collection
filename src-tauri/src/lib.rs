// WebDriver の仕組みは E2E のテスト用のビルド（--debug）だけのもの。リリースのビルドに入る道をふさぐ
#[cfg(all(feature = "webdriver", not(debug_assertions)))]
compile_error!(
    "feature \"webdriver\" は E2E のテスト用のビルドだけで使う（リリースのビルドには入れない）"
);

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // E2E のテスト用のビルドだけ、WebdriverIO がつなぐ WebDriver の仕組みを入れる
    #[cfg(feature = "webdriver")]
    let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
    builder
        .invoke_handler(tauri::generate_handler![app_version])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
    #[test]
    fn app_version_matches_package() {
        assert_eq!(super::app_version(), env!("CARGO_PKG_VERSION"));
    }
}
