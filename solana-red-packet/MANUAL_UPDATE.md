# 手动更新 Solana 工具链指南

由于网络问题无法自动更新，请按照以下步骤手动更新 Solana 工具链：

## 方法 1: 使用代理或 VPN

如果你有可用的代理或 VPN：

```bash
# 设置代理（如果需要）
export https_proxy=your_proxy_url
export http_proxy=your_proxy_url

# 更新 Solana 工具链
sh -c "$(curl -sSfL https://release.solana.com/stable/install)"
```

## 方法 2: 手动下载并安装

1. **访问 Solana 发布页面**
   - 打开浏览器访问：https://github.com/solana-labs/solana/releases
   - 下载最新版本的 `solana-release-aarch64-apple-darwin.tar.bz2` (macOS ARM) 或 `solana-release-x86_64-apple-darwin.tar.bz2` (macOS Intel)

2. **解压并安装**
   ```bash
   # 创建安装目录
   mkdir -p ~/.local/share/solana/install/releases
   
   # 解压下载的文件
   tar -xjf solana-release-*.tar.bz2 -C ~/.local/share/solana/install/releases/
   
   # 创建符号链接到 active_release
   ln -sfn ~/.local/share/solana/install/releases/solana-release ~/.local/share/solana/install/active_release
   
   # 添加到 PATH
   export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
   ```

3. **验证安装**
   ```bash
   solana --version
   rustc --version  # 应该显示 >= 1.85.0
   ```

## 方法 3: 使用国内镜像（如果有）

```bash
# 使用镜像源（需要替换为实际可用的镜像）
export SOLANA_RELEASE_URL="https://mirror.example.com/solana/release"
sh -c "$(curl -sSfL $SOLANA_RELEASE_URL/stable/install)"
```

## 方法 4: 等待网络恢复后更新

如果暂时无法更新，可以：

1. **等待网络连接恢复**
2. **运行修复脚本**：
   ```bash
   cd contracts/solana-red-packet
   ./fix-build.sh
   ```

## 验证更新

更新后，验证工具链版本：

```bash
# 检查 Solana 版本
solana --version

# 检查 Rust 版本（应该 >= 1.85.0）
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
rustc --version
```

## 重新构建

更新完成后：

```bash
cd contracts/solana-red-packet
cargo clean
cargo build-sbf
```

## 注意事项

- Solana 工具链包含自己的 Rust 编译器，与系统的 Rust 版本独立
- 更新工具链不会影响系统的 Rust 安装
- 如果遇到权限问题，可能需要使用 `sudo`（不推荐）或检查目录权限
