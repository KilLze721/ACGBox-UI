// 点击事件可能被浏览器派发给按下和松手位置的共同祖先。
// 只有在遮罩本身按下并松手才关闭，保留跨出抽屉的文字拖选。
export function useBackdropClose(close: () => void) {
  let pointerId: number | undefined
  let releasedOnBackdrop = false

  function reset() {
    pointerId = undefined
    releasedOnBackdrop = false
  }

  return {
    pointerdownCapture(event: PointerEvent) {
      if (event.button !== 0) return
      reset()
      if (event.target === event.currentTarget) pointerId = event.pointerId
    },
    pointerupCapture(event: PointerEvent) {
      if (event.pointerId === pointerId) releasedOnBackdrop = event.target === event.currentTarget
    },
    pointercancelCapture: reset,
    click(event: MouseEvent) {
      const shouldClose = releasedOnBackdrop && event.target === event.currentTarget && event.detail > 0
      reset()
      if (shouldClose) close()
    },
  }
}
