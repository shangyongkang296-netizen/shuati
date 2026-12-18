# 第三方组件说明

## mammoth.js 1.8.0

- 项目：https://github.com/mwilliamson/mammoth.js
- 包：https://www.npmjs.com/package/mammoth/v/1.8.0
- 本地文件：`js/vendor/mammoth.browser.min.js`（官方浏览器压缩包，通过 unpkg 获取）
- SHA-256：`DEB07BF230D1CB3E190BC5ADC6743F35C6531B6571D1E5469B24F452A7F0F4AB`
- 许可：BSD-2-Clause

```text
Copyright (c) 2013, Michael Williamson
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

`mammoth.browser.min.js` 是官方打包文件，内部同时包含 mammoth 的依赖（如 JSZip 等）。这些依赖的版权与许可见 mammoth 的 npm 包及其上游仓库；本项目的其他代码不包含这些依赖的独立副本。
