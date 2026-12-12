# Third-party notices

The [project license](LICENSE) covers original RD08 Console work. The following components retain their own licenses and copyright notices.

| Component | Purpose and source | License |
| --- | --- | --- |
| [Lucide 0.468.0](https://github.com/lucide-icons/lucide/tree/0.468.0) | Icons in the console, including portions derived from Feather | [ISC and attribution](console/LICENSE-lucide) |
| [DM Sans](https://github.com/googlefonts/dm-fonts) | Latin web font served locally by the router | [SIL Open Font License 1.1](console/assets/DM-Sans-LICENSE.txt) |
| [CryptoJS 4.2.0](https://github.com/brix/crypto-js/tree/4.2.0) | Minified test fixture for the simulated router in the setup suite. The live page uses scripts supplied by MiWiFi. | [MIT](tests/fixtures/crypto-js/LICENSE) and notices in the [fixture](tests/fixtures/crypto-js/crypto-js.js) |
| miwifi-ssh-unlock by m1racle1217 | Unmodified upstream tree at `4f627baa1c87623343a9a045656621aff033079f` in `tools/ssh-access/miwifi/` | [MIT](tools/ssh-access/miwifi/LICENSE) |

## Rust executable

The [shipped binary](router/rd08-ui-en/live/rd08-live) is built using the [pinned Rust toolchain](rd08-live/rust-toolchain.toml) and the [crate lockfile](rd08-live/Cargo.lock). Relevant notices for the static build include the following.

- [Rust standard library](https://github.com/rust-lang/rust/tree/fd7ed57dfd3bdebb745a1d8158638727b0e7047a/library), libc and supporting crates, [MIT terms](rd08-live/licenses/rust.txt). Copyrights are retained by the Rust Project Developers and individual contributors. The toolchain includes detailed notices in `share/doc/rust/COPYRIGHT-library.html`.
- [Compiler builtins](rd08-live/licenses/compiler-builtins.txt), MIT and Apache 2.0 with the LLVM exception.
- [musl 1.2.5](rd08-live/licenses/musl.txt), MIT and the accompanying component notices.

## Localization

Earlier private builds used part of the [XMiR English localization](https://github.com/openwrt-xiaomi/xmir-patcher/blob/16a46e350e3de2cb3415ab2cb652df53783998dc/data/base.en.po). The current [catalog](translations/en.tsv) contains project-authored labels and firmware error translations. It uses numeric lookup keys for compatibility. The XMiR dictionary and Xiaomi’s original panel templates are excluded.

The router photo is the project author’s own. The firmware and the original MiWiFi web application are supplied by Xiaomi on the device.
