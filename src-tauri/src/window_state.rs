//! 前回の位置・大きさ・最大化を覚えて、次に開いたときに戻す。
//! プラグインは、覚えた画面がつながっていなくても大きさはそのまま戻すので、戻した後に今の画面へ収める

use tauri::{PhysicalPosition, PhysicalSize, Runtime, WebviewWindow, plugin::TauriPlugin};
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
    if window.is_maximized()? {
        return Ok(());
    }
    let Some(monitor) = window.current_monitor()? else {
        return Ok(());
    };
    let (position, outer) = (window.outer_position()?, window.outer_size()?);
    let current = Rect::new(position, outer);
    let area = monitor.work_area();
    let slack = (SLACK * monitor.scale_factor()) as i32;
    let Some(next) = fit(current, Rect::new(area.position, area.size), slack) else {
        return Ok(());
    };

    if (next.width, next.height) != (current.width, current.height) {
        // set_size は枠やタイトルバーを除いた大きさを受け取る
        let inner = window.inner_size()?;
        window.set_size(PhysicalSize::new(
            next.width - (current.width - inner.width as i32),
            next.height - (current.height - inner.height as i32),
        ))?;
    }
    window.set_position(PhysicalPosition::new(next.x, next.y))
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
    use super::{Rect, fit};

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
}
