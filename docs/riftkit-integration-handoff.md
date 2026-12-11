# 上号与峡谷工具箱的发布接口

上号与[峡谷工具箱](https://github.com/soberbw-hash/ShangHao-RiftKit/releases/latest)各自发版。只要新版工具沿用以下安装和联动接口，已有上号客户端就能继续安装、启动和更新它。

## 安装与更新

- 峡谷工具箱正式 Release 同时提供 `first-install.json`、`ShangHao-RiftKit-<版本>-x64-setup.exe`、`latest.json` 和工具自己的升级产物。上号用前两项首装及在工具空闲时后台升级，工具运行时从 `latest.json` 检查并暂存自己的升级。
- `first-install.json` 沿用签名格式 2，`productId` 为 `com.shanghao.riftkit`，`arch` 为 `x86_64`。Ed25519 签名内容为 `productId|version|arch|artifactName|sha256`。稳定入口为 `releases/latest/download/first-install.json`。先核对发行资产，再发布正式 Release。
- 上号固定发布者公钥，校验安装包来源、文件名、签名、字节数和 SHA-256。GitHub API 不可用时仍可从稳定入口取得签名清单。后续若需更换公钥或改变签名格式，需保留旧客户端可读的入口和经过验证的迁移路径。
- 保留每用户 NSIS 安装方式、`HKCU\Software\ShangHao-RiftKit\InstallDir`、入口 `ShangHao-RiftKit.exe` 和卸载项。`/S` 更新应保留设置及数据，并登记安装版本。

## 宿主联动

- 管道 `\\.\pipe\ShangHao.Toolbox.LoL.v1` 使用协议 `1.0`，先以配对令牌完成 `hello`。上号根据 `capabilities` 选择可用的打开窗口、同步主题、检查更新、读取状态和退出命令。
- 新能力可以加入能力列表。变更原有能力时，需要用旧宿主和新工具共同验证。接口细节以[峡谷工具箱管道协议](https://github.com/soberbw-hash/ShangHao-RiftKit/blob/v0.7.0/docs/HOST_PROTOCOL.md)为准。
- 发版时验证旧上号的后台安装、新工具的独立运行、现有实例聚焦和主题同步。保持配对令牌及工具用户数据，联动仍限于窗口、主题、版本和更新。
