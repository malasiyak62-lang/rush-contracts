# 构建问题修复指南

## 问题描述

构建时遇到错误：
```
constant_time_eq@0.4.2 requires rustc 1.85.0
rustc 1.84.1-dev is not supported
```

这是因为 Solana 工具链的 Rust 版本（1.84.1-dev）太旧，无法支持需要 Rust 1.85.0 的依赖包。

## 解决方案

### 方法 1: 使用修复脚本（推荐）

```bash
cd contracts/solana-red-packet
./fix-build.sh
```

### 方法 2: 手动更新 Solana 工具链

```bash
# 更新 Solana 工具链到最新版本
solana-install update

# 或者重新安装
sh -c "$(curl -sSfL https://release.solana.com/stable/install)"

# 重新加载环境变量
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

# 验证版本（应该 >= 1.85.0）
rustc --version
```

### 方法 2: 使用更新的 Solana 版本

如果方法1不行，尝试安装特定版本：

```bash
# 安装 Solana 1.18 或更新版本
solana-install init 1.18.0
```

### 方法 3: 手动更新 Cargo

```bash
# 更新 Rust 工具链
rustup update stable

# 验证 Cargo 版本（应该 >= 1.85）
cargo --version
```

### 方法 4: 清除缓存后重试

```bash
# 清除 Cargo 缓存
rm -rf ~/.cargo/registry/src/index.crates.io-*/
rm -rf ~/.cargo/registry/cache/*

# 清除项目缓存
cd contracts/solana-red-packet
cargo clean
rm -rf Cargo.lock

# 重新构建
cargo build-sbf
```

## 验证修复

构建成功后应该看到：
```
✅ Program compiled successfully
```
