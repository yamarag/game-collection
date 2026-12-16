//! 前回の位置・大きさ・最大化を覚えて、次に開いたときに戻す。
//! プラグインは、覚えた画面がつながっていなくても大きさはそのまま戻すので、戻した後に今の画面へ収める

use tauri::{Manager, PhysicalPosition, PhysicalSize, Runtime, WebviewWindow, plugin::TauriPlugin};
use tauri_plugin_window_state::{Builder, StateFlags};

/// これ以下のはみ出し（論理ピクセル）は直さない。
/// Windows のウィンドウは見えない枠が 7px ほどあり、画面の端にそろえてもはみ出すため
const SLACK: f64 = 16.0;

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new()
        .with_state_flags(StateFlags::POSITION | StateFlags::SIZE | StateFlags::MAXIMIZED)
        .build()
}

/// ウィンドウが今の画面の作業領域からはみ出していたら、縮めてずらす
pub fn fit_to_screen<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    // 最大化のままにする。Windows では、大きさや最小の大きさを変えると最大化が解ける
    if window.is_maximized()? {
        return Ok(());
    }
    // どの画面にも重なっていなければ、メインの画面に収める
    let monitor = match window.current_monitor()? {
        Some(monitor) => Some(monitor),
        None => window.primary_monitor()?,
    };
    let Some(monitor) = monitor else {
        return Ok(());
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let area = Rect::new(area.position, area.size);
    let (outer, inner) = (window.outer_size()?, window.inner_size()?);
    // set_size と set_min_size は、枠やタイトルバーを除いた大きさを受け取る
    let frame = (
        outer.width as i32 - inner.width as i32,
        outer.height as i32 - inner.height as i32,
    );

    // Windows は最小の大きさより小さくできないので、画面の方が小さければ先に下げる
    if let Some(min) = configured_min_size(window, scale)
        && let Some((width, height)) =
            cap_min_size(min, (area.width - frame.0, area.height - frame.1))
    {
        // 表示倍率の違う画面に移しても合うよう、論理ピクセルで渡す
        window.set_min_size(Some(
            PhysicalSize::new(width, height).to_logical::<f64>(scale),
        ))?;
    }

    let current = Rect::new(window.outer_position()?, outer);
    let Some(next) = fit(current, area, (SLACK * scale) as i32) else {
        return Ok(());
    };
    if (next.width, next.height) != (current.width, current.height) {
        window.set_size(PhysicalSize::new(
            next.width - frame.0,
            next.height - frame.1,
        ))?;
    }
    window.set_position(PhysicalPosition::new(next.x, next.y))
}

/// tauri.conf.json の最小の大きさ（幅、高さ。物理ピクセル）
fn configured_min_size<R: Runtime>(window: &WebviewWindow<R>, scale: f64) -> Option<(i32, i32)> {
    let windows = &window.config().app.windows;
    let config = windows.iter().find(|w| w.label == window.label())?;
    let physical = |px: f64| (px * scale).round() as i32;
    Some((physical(config.min_width?), physical(config.min_height?)))
}

/// 位置と大きさ（物理ピクセル）
#[derive(Clone, Copy, Debug, PartialEq)]
struct Rect {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Rect {
    fn new(position: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Self {
        Self {
            x: position.x,
            y: position.y,
            width: size.width as i32,
            height: size.height as i32,
        }
    }
}

/// 最小の大きさ min（幅、高さ）が画面に入らないとき、入る大きさに下げたもの。入るなら None
fn cap_min_size(min: (i32, i32), room: (i32, i32)) -> Option<(i32, i32)> {
    let capped = (min.0.min(room.0), min.1.min(room.1));
    (capped != min).then_some(capped)
}

/// area に収まる位置と大きさ。はみ出しが slack 以下なら、直さなくてよいので None
fn fit(window: Rect, area: Rect, slack: i32) -> Option<Rect> {
    let (right, bottom) = (area.x + area.width, area.y + area.height);
    let overhang = [
        area.x - window.x,
        area.y - window.y,
        window.x + window.width - right,
        window.y + window.height - bottom,
    ];
    if overhang.into_iter().all(|px| px <= slack) {
        return None;
    }
    let width = window.width.min(area.width);
    let height = window.height.min(area.height);
    Some(Rect {
        x: window.x.clamp(area.x, right - width),
        y: window.y.clamp(area.y, bottom - height),
        width,
        height,
    })
}

#[cfg(test)]
mod tests {
    use super::{Rect, cap_min_size, fit};

    const fn rect(x: i32, y: i32, width: i32, height: i32) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }

    // メニューバーの下から始まる作業領域
    const AREA: Rect = rect(0, 30, 2048, 1250);

    #[test]
    fn keeps_a_window_inside_the_area() {
        assert_eq!(fit(rect(384, 255, 1280, 800), AREA, 16), None);
        assert_eq!(fit(AREA, AREA, 16), None);
    }

    #[test]
    fn moves_a_window_that_sticks_out() {
        assert_eq!(
            fit(rect(1000, 700, 1280, 800), AREA, 16),
            Some(rect(768, 480, 1280, 800))
        );
        assert_eq!(
            fit(rect(-300, 0, 1280, 800), AREA, 16),
            Some(rect(0, 30, 1280, 800))
        );
    }

    #[test]
    fn shrinks_a_window_larger_than_the_area() {
        assert_eq!(fit(rect(384, 255, 2800, 1400), AREA, 16), Some(AREA));
        // 幅だけ大きいときは、高さはそのまま
        assert_eq!(
            fit(rect(384, 255, 2800, 800), AREA, 16),
            Some(rect(0, 255, 2048, 800))
        );
    }

    #[test]
    fn works_on_a_screen_left_of_or_above_the_main_one() {
        let above = rect(-426, -1269, 3008, 1269);
        assert_eq!(fit(rect(-400, -1200, 1600, 968), above, 16), None);
        assert_eq!(
            fit(rect(2000, -1200, 1600, 968), above, 16),
            Some(rect(982, -1200, 1600, 968))
        );
    }

    #[test]
    fn ignores_the_invisible_border_at_the_edge() {
        // Windows のウィンドウは、画面の端にそろえると見えない枠が左右と下に 7px はみ出す
        let area = rect(0, 0, 1920, 1032);
        assert_eq!(fit(rect(-7, 0, 974, 1039), area, 16), None);
        assert_eq!(
            fit(rect(-17, 0, 974, 1032), area, 16),
            Some(rect(0, 0, 974, 1032))
        );
    }

    #[test]
    fn keeps_the_minimum_size_when_the_screen_has_room() {
        assert_eq!(cap_min_size((960, 600), (1280, 641)), None);
        assert_eq!(cap_min_size((960, 600), (960, 600)), None);
    }

    #[test]
    fn lowers_the_minimum_size_on_a_screen_smaller_than_it() {
        // 1366×768 を 125% で使う Windows（論理的な高さは、タスクバーとタイトルバーを除いて 535px ほど）
        assert_eq!(cap_min_size((960, 600), (1093, 535)), Some((960, 535)));
        assert_eq!(cap_min_size((960, 600), (800, 700)), Some((800, 600)));
    }
}
