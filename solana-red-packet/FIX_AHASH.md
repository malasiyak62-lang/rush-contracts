# 修复 ahash stdsimd 问题

由于 Solana 工具链的 Rust 版本（1.84.1-dev）不支持 `stdsimd` 特性，而 `ahash 0.8.5` 需要它，导致编译失败。

## 根本解决方案

**更新 Solana 工具链**（推荐）：
```bash
./fix-build.sh
# 或
solana-install update
```

## 临时解决方案

如果无法更新工具链，需要手动修复 `ahash` 源代码：

1. **找到 ahash 源代码**：
   ```bash
   find ~/.cargo/registry/src -name "ahash-0.8.5" -type d
   ```

2. **编辑 `src/lib.rs` 第99行**：
   - 原始内容：`#![cfg_attr(feature = "stdsimd", feature(stdsimd))]`
   - 修改为：`// Removed: #![cfg_attr(feature = "stdsimd", feature(stdsimd))]`

3. **检查是否有其他地方使用 stdsimd**：
   ```bash
   grep -n "stdsimd" ~/.cargo/registry/src/*/ahash-0.8.5/src/lib.rs
   ```

4. **重新构建**：
   ```bash
   cargo clean
   cargo build-sbf
   ```

## 注意事项

- 修改 Cargo 缓存中的源代码是临时方案
- 每次 `cargo update` 或清理缓存后需要重新修复
- 最佳方案仍然是更新 Solana 工具链
