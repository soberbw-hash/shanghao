# ShangHao motion guidelines

ShangHao uses one shared motion vocabulary. Durations, easing curves, and spring
settings are defined in `packages/shared/src/constants/motion.ts` and exposed to
the renderer through `features/motion/motionSystem.ts`.

## Ownership

- CSS owns hover, pointer-down, focus, color, border, small shadow, and simple
  icon-state feedback.
- Framer Motion owns mount/unmount, layout reconciliation, dialog and toast
  presence, list reflow, and local crossfades.
- GSAP owns orchestrated page entrances, room transitions, knock propagation,
  and multi-stage scene timelines.
- The character state machine owns stand, turn, walk/run, approach, sit, idle,
  leave, and interrupted rerouting.

## One transform owner

The same DOM element must never have `transform`, `opacity`, `filter`,
`clip-path`, `x/y`, `scale`, or `rotate` controlled by more than one engine.
When a sequence needs both layout motion and a local performance:

1. Framer Motion controls an outer layout wrapper.
2. GSAP or CSS controls a separate inner element.
3. The character state machine updates the route wrapper only.

Do not apply CSS transform animations to a Framer `motion.*` node that also
animates `x`, `y`, `scale`, or `rotate`.

## Tokens

- `instant` 100 ms: reduced-motion fallback and immediate state cleanup.
- `fast` 150 ms: color, icon, and pointer feedback.
- `compact` 200 ms: small overlays and popovers.
- `normal` 280 ms: messages, panels, and local state changes.
- `relaxed` 360 ms: page and large-panel transitions.
- `slow` 520 ms: deliberate spatial transitions.
- `scene` 650 ms: orchestrated scene entrance only.

Use `springSoft` for avatars and lightweight layout, `springCompact` for
switches and small overlays, and `springPhysical` for drag release, character
arrival, and screen-share window settling.

## Reduced motion

Reduced motion is a correctness mode, not a second design system. Preserve
visibility, state changes, and focus movement while replacing spatial travel
with short opacity transitions. Network operations must never wait for visual
animation, with or without reduced motion.

## 浮层窗口

- 新增应用内模态窗口用 `components/base/AppDialog.tsx`。将所有关闭入口交给同一份 `open` 状态，打开和关闭都保留原生顶层、焦点约束及背景遮罩，直到退出过渡完成。确认提交中的窗口可阻止关闭。
- `AppDialog.css` 维护模糊、遮罩、圆角、阴影及文字颜色。颜色跟随房间实际呈现的光线。首选共用样式变量，业务组件只指定宽度、内容布局和需要的材质变化。黄历这类有场景来源的动画可在独立内层处理，背景仍使用共用规范。
- 首屏依赖异步数据时，先稳定地显示窗口和 `DialogPending`，必要数据就绪后用 `app-dialog-reveal` 显示内容。加载、空结果、失败和成功各有明确状态。失败有恢复入口或可用的回退内容。同步确认窗口直接显示，不加人为等待。
- 打开浮层时先固定窗口尺寸和玻璃材质，首帧到内容就绪使用同一个外框。共用浮层用淡入和小幅位移，窗口的模糊与遮罩分别保持固定材质和透明度过渡。
- 用工作流中的真实触发按钮检查浅色和深色场景、快速开关、键盘焦点、弱动效及慢加载。以后要调材质或节奏，先更新共用组件和样式，再回归现有窗口。

参考 [Apple Human Interface Guidelines · Modality](https://developer.apple.com/design/human-interface-guidelines/modality)、[Motion](https://developer.apple.com/design/human-interface-guidelines/motion) 和 [Loading](https://developer.apple.com/design/human-interface-guidelines/loading)。

## Performance

- Animate compositor properties only.
- Avoid animating `backdrop-filter` and layout-affecting properties.
- Keep the outgoing page visible below the settings overlay until it covers the view. Fade the settings section in place with a stable scroll gutter.
- Keep permanent `will-change` declarations off static elements.
- Preload character sprites before a route starts.
- Cancel or retarget in-flight character motion instead of queueing another
  route.
- Walking cadence follows route speed, while adjacent poses blend at compositor
  rate. Never increase sprite cadence to claim a higher rendering frame rate.
- Keep the head and ground shadow stable during travel; voice-level scale is
  reserved for stationary poses. Refresh measured pose offsets when artwork changes.
