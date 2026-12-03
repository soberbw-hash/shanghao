# Third-party notices

## HarmonyOS Sans SC Medium

- Typeface: HarmonyOS Sans, Huawei Device Co., Ltd.
- Font assets already present in the project; the AI welcome card embeds Medium.
- License: HarmonyOS Sans Fonts License Agreement.
- License source: https://github.com/openharmony/utils_system_resources/blob/master/LICENSE_Fonts

The font license is included under `resources/licenses/HarmonyOS-Sans.txt`.
The original character artwork supplied by the user remains separate from this font.

## Assistant motion references

Motion (https://github.com/motiondivision/motion) and react-spring
(https://github.com/pmndrs/react-spring) were reviewed for spring interaction
patterns. The implementation uses the project's existing Framer Motion dependency;
no third-party mascot artwork or animation assets are copied.

## Phone microphone pairing QR codes

- Package: `qrcode` `1.5.4`
- Source: https://github.com/soldair/node-qrcode
- License: MIT
- Purpose: renders one-time phone pairing URLs in the desktop connection dialog.

MicYou (https://github.com/LanRhyme/MicYou) was reviewed as an architectural
reference. No MicYou source code, models, or assets are bundled or copied into
ShangHao. Android SDK Platform-Tools is a separately installed developer tool,
not redistributed with the app.

## DeepFilterNet 3 noise suppression

- Package: `deepfilternet3-noise-filter` `1.2.1`
- Package source: https://github.com/mezonai/mezon-noise-suppression
- Model source: https://github.com/Rikorose/DeepFilterNet
- License: Apache License 2.0 or MIT

ShangHao uses the Apache License 2.0 option. The package license text is included
with the packaged application under `resources/licenses/`. The matching
DeepFilterNet 3 WebAssembly runtime and ONNX model are distributed locally with
the application. Microphone samples are processed on the user's computer and are
not uploaded to a noise-suppression service.

## Noto Sans SC Variable

- Package: `@fontsource-variable/noto-sans-sc` `5.2.10`
- Typeface: Noto Sans SC, Google Inc.
- Packaging: Fontsource
- License: SIL Open Font License 1.1

The complete license text is included with the packaged application under
`resources/licenses/NotoSansSC-OFL-1.1.txt`.

## Game identification artwork

ShangHao bundles small official-site or official-store artwork solely to identify
a locally detected game on a member's workstation monitor. Game names, logos,
trademarks, and artwork remain the property of their respective publishers and
are not used to imply sponsorship or endorsement. Source details are recorded in
`apps/desktop/src/renderer/src/assets/games/SOURCES.md`.

## Traditional almanac

- Package: `lunar-typescript` `1.8.7`
- Source: https://github.com/6tail/lunar-typescript
- Purpose: computes lunar dates, solar terms and traditional almanac entries locally.

```text
MIT License

Copyright (c) 2020 6tail

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Local live dictation

- [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/tree/v2.0.3), version 2.0.3,
  runs streaming speech recognition on the Windows desktop. See `sherpa-onnx-Apache-2.0.txt`.
- Its Windows binaries include ONNX Runtime 1.28.2. See `ONNXRuntime-MIT.txt`
  and `ONNXRuntime-ThirdPartyNotices.txt`.
- The desktop downloads the [Zipformer bilingual weights](https://huggingface.co/csukuangfj/k2fsa-zipformer-bilingual-zh-en-t/tree/e2382758de9a0219b4efe682b95af30b399db3b8)
  and the [Paraformer bilingual weights](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-paraformer-bilingual-zh-en/tree/8e40c43232a1c5c66c82111efc5820d3accca11b)
  separately from the install package.
