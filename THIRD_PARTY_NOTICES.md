# 第三方来源与许可

本文记录 codex-pet 使用的主要第三方来源与许可边界，由项目维护者随依赖和分发方式更新。适用范围为本仓库及其运行时准备流程，核对日期为 2026-11-14。

根目录 [LICENSE](LICENSE) 只适用于本项目自有代码与文档，不替代第三方软件、角色或素材的许可。安装依赖、公开源代码与分发成品时，都应保留所用第三方内容要求的版权和许可说明。

## dsh-pet 代码

- 原仓库：[PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)
- 本项目使用版本为 `package-lock.json` 锁定的 npm 包 `dsh-pet@0.4.9`。
- 上游自有代码许可：[MIT](https://github.com/PC2005-cloud/dsh-pet/blob/main/LICENSE)。
- 本项目保留原角色、动画播放、物理互动和菜单实现，增加 Codex 与 WorkBuddy 宿主、事件聚合、Codex 额度和 CLI 聊天、通知及兼容性检查。`scripts/prepare-runtime.mjs` 对已安装的固定版本生成适配入口和局部补丁。

2026-10-30 从上游 [1f191657](https://github.com/PC2005-cloud/dsh-pet/commit/1f1916573b4cca13299aabcff5e748e4f9c6ba2a) 择取隐藏角色的自动碎念门控，未引入同次提交的语音协议。该代码沿用上游 MIT 许可与版权署名；角色、动画及提示词仍按下文各自条款处理。

2026-11-01 从上游 [8ad3d957](https://github.com/PC2005-cloud/dsh-pet/commit/8ad3d957f83052d332f0d0f09e90993e9756d2ec) 适配启动缓存可写性检查与 DPI 异常保护，从 [c58f018](https://github.com/PC2005-cloud/dsh-pet/commit/c58f0187957cd969047239e5433fb30ed999299a) 适配 Harness 网页拖拽松手保护。固定依赖不变，代码沿用上游 MIT 与版权署名；未导入本次上游新增功能或美术素材。

2026-11-02 升级到固定 npm `0.4.0`，按实际模块重新适配；保留原来的默认配置和运行沙箱。已审上游 main 至 [485ee3b8](https://github.com/PC2005-cloud/dsh-pet/commit/485ee3b8f3e34b3623e512b1d2c2899e731a1f9d)，未移植与本项目无关的单进程 EXE 修复及未发布的设置页重构。

2026-11-12 适配上游的子菜单收起、桌面画布定位和悬浮提示修复。代码沿用上游 MIT 许可和署名。素材及其许可见下文。[子菜单 b7abd740](https://github.com/PC2005-cloud/dsh-pet/commit/b7abd740fd09a6def0428c797941026cc822aaa6) · [画布 7f6cc57c](https://github.com/PC2005-cloud/dsh-pet/commit/7f6cc57c68e2106f5aaf08dfd51dace6559b32c6) · [悬浮提示 c7ea8b28](https://github.com/PC2005-cloud/dsh-pet/commit/c7ea8b28e2a8b04a495a3b472a871dff6969ccca)

2026-11-28 从上游 [6d2dc949](https://github.com/PC2005-cloud/dsh-pet/commit/6d2dc949b2dc78c0a73247112971f90359a91c69) 移植峰/谷余额气泡的左对齐与宽度修复，应用于固定 0.4.9 的网页和桌面渲染。代码沿用上游 MIT 与版权署名；本次提交没有素材或依赖许可变更。

2026-11-29 从上游 [2e458272](https://github.com/PC2005-cloud/dsh-pet/commit/2e458272a84bdf4d02c095649cf9fb2854f6db2a) 移植 Harness 0.4.9 的工作状态优先级与终态清理修复，代码沿用原 MIT 与版权署名；未引入后续托盘开机自启或新增素材。

2026-11-30 在固定 0.4.9 上择取 [83e2caea](https://github.com/PC2005-cloud/dsh-pet/commit/83e2caea923b96d821ceef212ed9296a6745832d) 与 [750ce23f](https://github.com/PC2005-cloud/dsh-pet/commit/750ce23fdd64f2a47557f6c4675f88492b479b72) 的原生活动完成检查，以及 [c6ca3e3a](https://github.com/PC2005-cloud/dsh-pet/commit/c6ca3e3aa3569107ded454cf17f8d3264d938df5) 的聊天滚动、草稿长度和定位修复。代码保留上游 MIT 与版权署名；本轮未新增或复制角色素材，也未变更依赖许可证。

2026-12-01 从 [857bb688](https://github.com/PC2005-cloud/dsh-pet/commit/857bb688a87336db288793fd2381e8e3cb9cbb35) 择取整帧抛掷碰撞归约及既有落地挤压修复，沿用上游 MIT 与版权署名。未引入新随机撞击动画、开关或随其新增的 GIF、WebM；本项目角色素材清单和各自许可保持原样。

同日从 [c493e76f](https://github.com/PC2005-cloud/dsh-pet/commit/c493e76febcfe2fa2e49b8bdd12c821308341166) 与 [e314a33e](https://github.com/PC2005-cloud/dsh-pet/commit/e314a33e09d1ccab5ae9a0186c4919b5e1c686eb) 适配 Harness 原生通知的桌面唤起，保留原 MIT 与版权署名。本项目另在真实请求入口使用 Harness 公开认证接口，未向独立宿主增加裸唤起路由。

上游 MIT 许可全文如下，版权归属保持原样：

```text
MIT License

Copyright (c) 2026 PC2005-cloud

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

## Edge TTS 语音依赖

dsh-pet 0.4.0 新增的 `@andresaya/edge-tts` 在本项目锁定为 **1.9.1**，作者为 **Andres Aya**，采用 **GPL-3.0-only**。依赖通过官方 npm 下载，源代码对应 [v1.9.1 提交 93f6dbc](https://github.com/andresayac/edge-tts/tree/93f6dbc5905293402ebf4b6dc162d31f7e61136e)；[原 LICENSE](https://github.com/andresayac/edge-tts/blob/93f6dbc5905293402ebf4b6dc162d31f7e61136e/LICENSE) 全文保留在 [licenses/edge-tts-GPL-3.0.txt](licenses/edge-tts-GPL-3.0.txt)。

0.4.8 发布包的 `lib/dist-DpF6qLoG.js` 与 0.4.7 摘要相同，仍内联该库 1.9.1。其对应 TypeScript 源码及构建文件可从上述固定提交取得。

0.4.9 的 Edge TTS 内联文件与 0.4.8 摘要一致，继续使用上述许可证和源码链接。

该依赖不属于本项目自有代码的 MIT 授权。当前仓库分发源代码、锁文件与安装脚本，不包含该库代码或打包运行时；语音默认关闭。若另行分发含该库的运行时或安装包，须核对 GPL 对组合程序、相应源代码及安装信息的要求，不能仅保留本页链接便按 MIT 发布整包。

## 固定发布包内联的 MIT 组件

`lib/chat-panel.js` 内联 React 18.2.0、React DOM 18.2.0 和 Scheduler 0.23.2；三者采用 MIT，版权为 `Copyright (c) Facebook, Inc. and its affiliates.`，全文保留在 [licenses/react-MIT.txt](licenses/react-MIT.txt)。精确源码对应 [React v18.2.0](https://github.com/facebook/react/tree/be229c5655074642ee664f532f2e7411dd7dccc7)；它们的包许可与本项目自有代码许可分别保留。

`lib/dist-DpF6qLoG.js` 同时内联 ws 8.22.0，采用 MIT；Einar Otto Stangvik、Arnout Kazemier 和 Luigi Pinca 等作者的原版权及全文保留在 [licenses/ws-MIT.txt](licenses/ws-MIT.txt)，官方版本来源为 [ws 8.22.0](https://registry.npmjs.org/ws/8.22.0)。这些内联组件由上游发布包提供，不能将整个发布包统一视为上游自有 MIT 代码。

## dsh-pet 动画、提示词与源视频

固定 0.4.6 发布包的 [README](https://github.com/PC2005-cloud/dsh-pet/blob/7d0f385158877a916ce3b7da37654ca8b0f68d6b/dsh-pet/README.md) 将代码与素材分开：代码采用 MIT，素材禁止商用，公开二创须注明上游来源。本项目保留该声明，不将素材归入自有代码的 MIT 许可。

0.4.7 官方发布包的 README、LICENSE 和媒体文件与 0.4.6 逐文件摘要一致，素材目录只修改了语音配置模板。[0.4.7 发布元数据](https://registry.npmjs.org/dsh-pet/0.4.7)

0.4.8 的 `assets/`、README 和 LICENSE 与 0.4.7 逐文件摘要一致，本项目没有新增素材或修改角色许可。[0.4.8 发布元数据](https://registry.npmjs.org/dsh-pet/0.4.8)

0.4.9 的素材目录只调整默认配置模板，README、LICENSE 和媒体文件摘要一致。[0.4.9 发布元数据](https://registry.npmjs.org/dsh-pet/0.4.9)

2026-11-08 上游 main 的 [6a5e1caf](https://github.com/PC2005-cloud/dsh-pet/commit/6a5e1caf051f3a882a510dd5b85097d085fe52f7) 将素材说明改为参照角色原型和形象的使用许可；角色 CC BY-NC-SA 4.0 与公开二创署名要求仍保留。本项目按固定发布包及各素材已有条款处理，不由这次表述变化推定商用或重新授权范围。

原素材通过 npm 依赖取得；本仓库不直接提交 `node_modules/` 或另行打包、重新授权原素材。若后续制作含第三方素材的安装包或其他分发形式，仍须保留原来源与适用条件，不能因它们来自依赖包而省略许可说明。

0.4.5 相比 0.4.3 新增“吃白饭”玩法的 3 张 PNG 和 5 段 WebM，来源为[对应发布源码 ada5aecb](https://github.com/PC2005-cloud/dsh-pet/tree/ada5aecbf8ab01577ad515b40d16b03e5066c8cb)。它们仅随原 npm 依赖取得，没有复制到本项目角色包；不属于白龙娘或卷卷的新动作。新增 PNG 没有单独授权说明，本项目不据此推定其为 MIT 或可商用素材，继续保留上游素材与角色各自的许可边界。

0.4.6 另新增 `assets/main-character.png` 角色参考图，既有素材摘要未变。该图仅随官方依赖取得，没有复制到本项目自有角色包，也未取得单独授权的证据；继续保留上游角色许可与署名，不将其标为 MIT。

## 蓝色大肥鱼角色形象

| 内容 | 来源 |
| --- | --- |
| 原型“溟月” | [上善无形](https://space.bilibili.com/4456176) |
| DeepSeek 版女仆鲸鱼娘设计 | [ZipZipPipe](https://space.bilibili.com/4168597) |
| 桌宠动画与运行实现 | [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) |
| Codex 接入与本项目适配 | codex-pet contributors |

上游 README 标明角色为社区二创形象，并链接了 ZipZipPipe 于 2026-09-20 发布的[形象使用声明](https://www.bilibili.com/opus/1247156596114456581)。该声明采用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)：署名、非商业、相同方式共享。使用或改编角色材料时，应提供适当署名和协议链接，注明修改，并按该协议要求分享改编材料。

角色形象的 CC 许可与上游素材的非商用说明分别保留；本项目不据此推定其他第三方内容也适用同一协议，也不代表原作者或 DeepSeek 为本项目背书。

## 白龙娘角色与动画

角色参考图署名为小红书号 **233534463**。原作者已同意本项目使用白龙娘形象并公开发布。内置的 23 段 Q 版视频由本项目使用 MiniMax H3 生成，再完成剪辑、循环处理和透明抠像；其中 10 段覆盖核心动作，另有整理龙翼、抱尾小憩、掌心微光、害羞卷尾、叉腰得意、吃星形饼干、扇翼纳凉、招手眨眼、怕痒缩肩、振翼踏步、坐垫歇息、抱书阅读和护住小宝石。工作与结果状态共用打字视频。护宝石片的盘尾以同片正确首帧做局部视频合成，保留原手部、宝石与眼神动作。

角色及素材许可与项目代码的 MIT 许可分开，详见 [assets/white-dragon/NOTICE.md](assets/white-dragon/NOTICE.md)。本项目的 Codex 桌宠和 DeepSeek Harness 角色插件使用同一套 Q 版素材，并保留该说明。

姐姐形象用于独立启动电影；新的关键画面由本项目根据获授权的形象生成，再经 MiniMax H3 制作连续角色镜头。软件窗口、揭幕和声音由本项目合成，不使用参考项目的视频或音轨。电影素材的单独说明见 [assets/startup/NOTICE.md](assets/startup/NOTICE.md)。桌宠角色仍为 Q 版。

## 卷卷小羊角色与动画

卷卷小羊 Curly 的 AI 参考图由 **Wxy545** 提供，并已授权本项目使用和公开分发。角色和动作参考图使用 OpenAI 图像生成工具制作，视频使用 MiniMax H3 生成，再剪辑并抠成透明动画。

内置 7 段透明动画：待机、侧向行走、开心回应、思考、打字工作、等待和招呼。出错与低额度状态共用思考视频。素材许可与代码的 MIT 许可分开，见 [assets/curly-sheep/NOTICE.md](assets/curly-sheep/NOTICE.md)。

## WorkBuddy 接入

WorkBuddy 接入使用用户本机 Windows 客户端提供的插件与 Hook 接口，目前适配 5.9.3。仓库提供桌宠侧接入代码与事件插件，安装方法及接口资料来源见 [workbuddy/README.md](workbuddy/README.md)。

积分查询的调查参考了 [zhujiaowo-sudo/workbuddy-desktop-pet](https://github.com/zhujiaowo-sudo/workbuddy-desktop-pet/tree/30749c66a28ffd2f52d03d6b416a4540d4e8486a) 和 [pigeon189/zcode-fox-widget 的 workbuddy 分支](https://github.com/pigeon189/zcode-fox-widget/tree/5456f05a9f9f887cfed01e3859c0f94f508874e3)。前者没有授予代码开源许可，本项目未复制其实现；后者代码采用 MIT，其记录的单次消耗和上下文余量不能当作 WorkBuddy 剩余积分。

本项目另行核对用户本机 WorkBuddy 5.9.3 的 WBIPC 和账单响应，独立实现固定的本机只读查询。仅在 WorkBuddy 模式使用本机通道票据完成双向认证，不读取或导出账号访问令牌。该通道随客户端版本变化，不视为腾讯提供了稳定的公开余额 API。

## QQ、OneBot 与 NapCat 接入

QQ 官方机器人连接使用用户申请的 QQ 开放平台机器人。普通 QQ 小号连接由本项目独立实现 [OneBot 11 正向 WebSocket 协议](https://github.com/botuniverse/onebot-11/blob/master/communication/ws.md)及其[鉴权约定](https://github.com/botuniverse/onebot-11/blob/master/communication/authorization.md)。OneBot 是协议，无需另外安装同名软件。

小号运行时来自 [NapNeko/NapCatQQ v4.18.42](https://github.com/NapNeko/NapCatQQ/tree/v4.18.42)，作者版权为 **Copyright © 2024 Mlikiowa**。本项目从[官方发布地址](https://github.com/NapNeko/NapCatQQ/releases/download/v4.18.42/NapCat.Shell.Windows.Node.zip)原样下载 `NapCat.Shell.Windows.Node.zip`，核对大小 `124162399` 字节和 SHA256 `77397ac38d66f46383e48f08f35d5f9d37ec575c22069f62d6c600e73b4521ed`，运行时保留来源清单与完整许可证。扫码接入方式参考了[官方创建机器人指南](https://napneko.github.io/NapCatQQ-Desktop/docs/first-bot/)。

NapCat 采用 [Limited Redistribution License for NapCat](https://github.com/NapNeko/NapCatQQ/blob/v4.18.42/LICENSE)，禁止商用，要求再分发时保留完整许可、来源与版权，且修改后的代码不得公开发布。本仓库只提供独立的协议适配与本机准备代码；NapCat 官方运行时在用户端另行下载，未纳入本项目的 MIT 授权，也不作为 MIT 安装包重新分发。包内 QQ、Node 及其他第三方组件仍遵循各自条款。

NapCat 许可证全文：

```text
Limited Redistribution License for NapCat

Copyright © 2024 Mlikiowa

1. Usage and Reproduction:
   - Unauthorized use, reproduction, modification, or distribution of this code is prohibited without explicit permission from the main author of the NapCat repository.

2. Redistribution:
   - Redistribution of this code is permitted, provided that the full text of this license is included, and the source and copyright information is clearly stated.
   - Minor modifications and extensions are allowed for redistribution purposes, but the modified code must not be publicly released.

3. Non-Commercial Use:
   - This code is not to be used for any commercial purposes.

4. Additional Permissions:
   - Any rights not explicitly addressed in this license must be requested from and granted by the main author of the NapCat repository.

5. Disclaimer:
   - This code is provided "as is," without any express or implied warranties, including but not limited to the implied warranties of merchantability and fitness for a particular purpose. In no event shall the author be liable for any damages or other liability arising from, out of, or in connection with the use or distribution of this code.
```

## 启动动画实现参考

启动动画方案参考 [884048454/codex-startup-animation](https://github.com/884048454/codex-startup-animation) 的 Windows 进程监听、独立覆盖窗口和演出结束后交还应用窗口的做法。

该项目自有代码采用 [MIT](https://github.com/884048454/codex-startup-animation/blob/main/LICENSE)，版权声明为 `Copyright (c) 2026 Codex Startup Animation contributors`。纳入或修改其代码时须保留该版权声明与完整许可证；参考实现不代表原作者为本项目背书。

该项目的动画页面另基于沈宏宏的 [dsh-startup-screen](https://github.com/6shenhonghong9/dsh-startup-screen)，来源与许可见其 [NOTICE.md](https://github.com/884048454/codex-startup-animation/blob/main/NOTICE.md) 和 [DSH-LICENSE.txt](https://github.com/884048454/codex-startup-animation/blob/main/DSH-LICENSE.txt)。采用相关页面或样式时，也须保留这层上游署名与许可。

其安装器下载的第三方配音和音效不属于代码的 MIT 授权范围。本项目不会将这些声音视为已获授权的素材，新增演出使用自制或取得明确授权的声音。

启动窗口交接与本地视频导入还参考了 [yushua0808-cpu/dragon-codex-boot](https://github.com/yushua0808-cpu/dragon-codex-boot)（核对提交 `c63a203e5857e85fb3c8a9891eddb570e7a27b54`）等待真实主窗口、按目标屏幕播放和结束后交还焦点的做法。其代码采用 [MIT](https://github.com/yushua0808-cpu/dragon-codex-boot/blob/main/LICENSE)，版权声明为 `Copyright (c) 2026 Dragon Codex Boot contributors`；媒体另有说明。本项目独立实现接线与页面，不复制其代码、视频、角色或声音，不接管快捷方式。

本地视频库、解码检查、过渡与超时退出的设计参考了 [linke-e/dsh-opening-animation](https://github.com/linke-e/dsh-opening-animation)。其代码采用 [MIT](https://github.com/linke-e/dsh-opening-animation/blob/main/LICENSE)，版权声明为 `Copyright (c) 2026 dsh-opening-animation contributors`。本项目仅借鉴实现思路，视频管理、探针与播放器独立编写，未复制该项目源码或素材。用户自行导入的视频只保存在本机，不纳入本仓库分发。

桌宠交互参考 [jingh12312-rgb/bailong-desktop-pet](https://github.com/jingh12312-rgb/bailong-desktop-pet) 的公开说明及 v0.4.1 随包源码。该源码和素材没有另授开放许可，本项目仅借鉴交互思路，未纳入其代码、美术或声音；截图与新版发布说明不作为本项目已经支持某项功能的依据。

## TOML 配置解析

MCP 配置的 TOML 解析使用 [smol-toml](https://github.com/squirrelchat/smol-toml) `1.9.1`，版本及完整性固定在锁文件中。其 BSD-3-Clause 许可与版权如下：

```text
Copyright (c) Squirrel Chat et al., All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## 内容活动与主播接口参考

本项目核对了下列公开工具名、参数及协议，并独立实现内容活动、来源票据、预算、审批、账号接口与主播编排。下列执行器和 SDK 没有随本项目安装或打包，其代码、账号条件和素材许可仍分别适用。

| 参考来源 | 核对范围与许可 |
| --- | --- |
| [c1overzz/dsh-bili-scroll](https://github.com/c1overzz/dsh-bili-scroll/tree/398e4724a481b09b6383a950bcd08723c632da59) | `bili_*` MCP 工具参数，MIT |
| [kdcadmin/dsh_douyin_tools](https://github.com/kdcadmin/dsh_douyin_tools/tree/aaf9f9a862afafd45a15acf32789da97688de695) | `douyin_*` MCP 工具参数，MIT |
| [xpzouying/xiaohongshu-mcp](https://github.com/xpzouying/xiaohongshu-mcp/tree/7797fd375aba02dcd33afe143f6bee13e5870859) | 动态、详情与互动工具参数，Apache-2.0 |
| [qinyuanpei/mcp-server-weibo](https://github.com/qinyuanpei/mcp-server-weibo/tree/a98f61159004442d342e02099db5c57e4cd24755) | 用户动态、热搜、搜索和评论工具参数，MIT |
| [Tweepy](https://github.com/tweepy/tweepy/tree/c1978d643ecce491929084e4290b35f57e4921ad)、[PRAW](https://github.com/praw-dev/praw/tree/b04c9fbc872f03846b117e4a3b055cdf4e12c457) | X／Reddit 固定 API 路由；SDK 分别采用 MIT、BSD-2-Clause，本项目没有纳入 Python SDK |
| [Google YouTube Discovery](https://github.com/googleapis/google-api-python-client/blob/c1bdb24533614d6fcffeb7b9a93b2fc836c4e4e0/googleapiclient/discovery_cache/documents/youtube.v3.json)、[Pinterest OpenAPI](https://github.com/pinterest/api-description/blob/51aca009f10a90283ccdf3956d509fc995ebac23/v5/openapi.json) | 视频、字幕、直播聊天、本人／共享画板等 API 参数；没有打包生成式 SDK |
| [TikTok Display API](https://developers.tiktok.com/doc/tiktok-api-v2-video-list/)、[Instagram API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started/)、[Twitch Chat](https://dev.twitch.tv/docs/chat/send-receive-messages/) | 官方账号 API 与 EventSub 协议；接口存在不代表已取得用户授权或完成真实平台验收 |
| [OBS WebSocket](https://github.com/obsproject/obs-websocket/blob/e28f84975984340e84fc4879cfc05741cc0afde1/docs/generated/protocol.md) | 独立实现 OBS5 挑战认证、流状态与既有文字源请求，没有纳入 OBS/GPL 源码 |

RSS／Atom 读取只请求本人配置的订阅服务。本项目未复制 RSSHub 的 AGPL-3.0 路由。可选媒体采样按 [Streamlink 固定协议文档](https://github.com/streamlink/streamlink/blob/a685512a746a99a429b2678e2718c1ee85ba9f6c/docs/cli/protocols.rst)和 [FFmpeg 8.0 文档](https://github.com/FFmpeg/FFmpeg/blob/n8.0/doc/protocols.texi)编写，只调用本人另行选择的程序；本项目不下载或再分发这些二进制。Streamlink 采用 BSD-2-Clause，FFmpeg 构建的实际许可随编译选项和随包组件而异。

本机语音调用 Windows 的 `System.Speech.Synthesis.SpeechSynthesizer`。系统语音由本人机器提供，本仓库没有打包第三方语音、克隆声音或新增声音素材。

## 其他依赖

创作投稿在本人点击连接 GitHub 后，按固定大小和 SHA-256 下载 [GitHub CLI 2.103.3 官方 Windows 包](https://github.com/cli/cli/releases/tag/v2.103.3)，仅提取原版 `gh.exe` 和随包 `LICENSE`，保存在本机独立目录。GitHub CLI 采用 [MIT 许可](https://github.com/cli/cli/blob/v2.103.3/LICENSE)，不把该运行时或登录数据提交进本仓库；投稿使用本人账户创建 fork、分支与 PR，不授予本项目维护权限。

Telegram 普通账号接入使用 [teleproto](https://github.com/sanyok12345/teleproto) `1.232.1`，直接依赖版本与传递依赖摘要固定在 `package-lock.json`。其 MIT 版权包含 GramJS 与 sanyok12345，完整声明见 [licenses/teleproto-MIT.txt](licenses/teleproto-MIT.txt)，随包原文保留于依赖的 `LICENSE`。选型时核对了旧 `telegram` 包的停止维护声明与 teleproto 的[迁移说明](https://docs.teleproto.dev/migrating-from-gramjs)；项目只安装固定的 teleproto 版本。

Telegram Bot API、Discord Gateway、LINE Messaging API 与 WhatsApp Cloud API 的协议适配由本项目编写，资料入口见[海外聊天连接说明](docs/international-chat.md)。这些平台的账号和服务条件由各平台规定；实现、基础检查与真实账号验证分别记录。

传递依赖、Electron、字体及其他随依赖安装的内容，按其各自随包提供的许可使用。`package-lock.json` 记录实际依赖版本；本项目不替代这些权利人的许可，也不将它们统一重新授权为 MIT。更改依赖或制作二进制分发包时，应重新核对实际纳入的第三方内容。
