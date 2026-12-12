# Development

Start with a local Git checkout. Open [console/index.html](../console/index.html) directly in a modern browser for a quick edit and refresh cycle. Use a file URL for local work. Serving the files over plain HTTP without `?demo=` makes the console look for a router API.

## Repository map

| Path | Edit here for |
| --- | --- |
| [console/](../console/) | HTML, CSS, browser logic, fonts, icons and the photo |
| [router/rd08-ui-en/](../router/rd08-ui-en/) | Sign-in template, web routes, startup, recovery and the files installed under `v1/` |
| [router/ssh-lan-only/](../router/ssh-lan-only/) | LAN access policy and Telnet shutdown on the router |
| [rd08-live/](../rd08-live/) | Rust service and pinned cross-compilation settings |
| [translations/](../translations/) | English LuCI strings and firmware error codes |
| [tests/](../tests/) | Playwright suites, Telnet policy tests, dependencies and local fixtures |
| [tools/](../tools/) | Catalog compiler, screenshot capture and minification |
| [tools/ssh-access/](../tools/ssh-access/) | Standalone SSH setup utility and its vendored dependency. See [Preparation](../README.md#preparation). |
| [docs/](./) | User guides, design notes and demo screenshots |
| [deploy](../deploy) | Packaging on macOS and Linux, plus the shared on-router installer |
| [deploy.ps1](../deploy.ps1) and [deploy_windows.py](../tools/deploy_windows.py) | PowerShell entry point and Windows packaging |

The [third-party notices](../THIRD_PARTY.md) record the source revision and license of `tools/ssh-access/miwifi/`. Building and testing the console requires no SSH access.

## Test Windows packaging

Run `py -3 tests\windows_deploy.py` on Windows or `python3 tests/windows_deploy.py` on macOS and Linux. The tests use a temporary Git repository and a simulated SSH transfer. They require no router. The Windows packager includes tracked working files. Use `git add` for new assets and `git update-index --chmod=+x` for new executable scripts before testing a deployment.

## Test Telnet shutdown

Run `python3 tests/telnet.py` on macOS or Linux. The tests use a temporary directory and simulated router commands to check installation, startup, scheduled repairs and the read-only status check. They require Python and a POSIX shell. For a live reboot, follow the [post-boot checks](../README.md#checking-ssh-after-a-reboot).

## Run browser tests

Use Python 3.11 or newer. From the repository root on Windows, run these PowerShell commands. Calling the virtual environment’s Python directly works without activating a script.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r tests\requirements.txt
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe tests\run.py
```

On macOS or Linux, create a virtual environment and install Chromium once.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
```

On Linux, Playwright can also install Chromium’s system dependencies with `python -m playwright install --with-deps chromium`.

```sh
python tests/run.py
python tests/run.py modes wizard
python tests/run.py --minified
```

The runner uses at most four browsers at a time. Use `-j 1` on a small machine or to isolate a timing failure. Pass `--console PATH` to test another copy of the console. The wizard suite intercepts calls to a simulated router and supplies a local CryptoJS fixture. The other suites exercise the file-based demo. These tests need no router or credentials.

The `--minified` run requires a POSIX shell, Node.js and `npx`. It copies the console to a temporary directory, runs [tools/minify](../tools/minify) there and tests the result. The first run may download esbuild 0.25.0. The regular browser suite tests the files shipped by the Windows installer.

## Edit the interface

[The console guide](console.md#source-files) maps each script to the page it controls. The scripts share a classic browser scope. Keep the script order in the HTML and check for global name collisions. Change both [the demo sign-in page](../console/login.html) and [the LuCI template](../router/rd08-ui-en/views/sysauth.htm) when their shared markup changes.

For new settings, cover validation, saves, cancellations and mode restrictions in the demo. Check the live integrations separately. Mark unavailable controls clearly until the firmware supports them.

## Building rd08-live

The checkout includes a stripped Linux AArch64 executable. Rebuilding is useful when changing Rust code or verifying the binary. Install [rustup](https://rustup.rs/) and run Cargo **inside** the crate so it picks up the [toolchain](../rd08-live/rust-toolchain.toml) and [target configuration](../rd08-live/.cargo/config.toml).

```sh
cd rd08-live
cargo fmt --check
cargo build --release --locked
cmp target/aarch64-unknown-linux-musl/release/rd08-live ../router/rd08-ui-en/live/rd08-live
```

The pinned nightly builds the standard library from `rust-src` and uses `rust-lld`. The first build downloads the toolchain components and dependencies. A successful `cmp` prints nothing. If the source changed intentionally, review the result and update the shipped copy from the same directory.

```sh
cp target/aarch64-unknown-linux-musl/release/rd08-live ../router/rd08-ui-en/live/rd08-live
cd ..
```

Keep the executable bit and commit the source with the rebuilt binary. Deployment uses the copy in `router/` directly.

## Update the English catalog

[translations/en.tsv](../translations/en.tsv) contains project-authored English text. Each row has an eight-digit hexadecimal LuCI lookup key, an optional decimal firmware error code, and the English text. The error code identifies a message for people reading the table. The firmware looks up the key. Several codes can share a message, so the file lists the first observed code for each distinct message.

Edit the English column, preserving placeholders and spacing. Run these commands from the repository root.

```sh
python3 tools/build_catalog.py
python3 tools/build_catalog.py --check
```

The compiler checks for duplicate keys, invalid error codes and missing text. It writes the [binary catalog](../router/rd08-ui-en/catalog/base.en.lmo) with a sorted index. The second command compares the generated bytes with the shipped file without changing it. Include both files in a translation change.

## Refresh screenshots

With the Python environment active, capture every page or pass individual names.

```sh
python tools/screenshots.py
python tools/screenshots.py overview monitor phone
```

The tool writes WebP files to [docs/images/](images/) from local demo pages. Other names are `settings`, `health`, `setup` and `sign-in`. Review the images before committing. Keep screenshots from real networks and private logs out of the repository.

## Before submitting a change

Run the relevant suites and the catalog check. For console changes, test the minified copy too. Describe the mode, screen size and steps you tested. Distinguish results from the demo, the simulated router and actual hardware. Include a small regression test when fixing a bug.
