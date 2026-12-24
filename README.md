# komutracker

Native activity tracker written in C. KomuTracker is available as a desktop tray/menu-bar application and as a command-line client. It detects AFK state and sends ActivityWatch-compatible heartbeats without enumerating background processes.

## Install dependencies

The build requires the libcurl development library, not only the `curl` command-line program.

### Ubuntu/Debian

```bash
sudo apt update
sudo apt install build-essential cmake pkg-config libcurl4-openssl-dev libglib2.0-dev libsqlite3-dev libx11-dev libxss-dev libgtk-3-dev libayatana-appindicator3-dev
```

Verify libcurl installation:

```bash
pkg-config --modversion libcurl
```

If CMake still reports `Could NOT find CURL`, remove the old build directory and configure again:

```bash
rm -rf build
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
```

### Fedora/RHEL

```bash
sudo dnf install gcc make cmake pkgconf-pkg-config libcurl-devel glib2-devel sqlite-devel libX11-devel libXScrnSaver-devel gtk3-devel libappindicator-gtk3-devel
```

### Arch Linux

```bash
sudo pacman -S --needed base-devel cmake pkgconf curl glib2 sqlite libx11 libxss gtk3 libappindicator-gtk3
```

### macOS

Install the Xcode command-line tools, CMake, pkg-config, and libcurl with Homebrew:

```bash
xcode-select --install
brew install cmake pkg-config curl
```

Homebrew installs curl as keg-only on many systems. If CMake cannot find it, configure with:

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=10.14 \
  -DCURL_ROOT="$(brew --prefix curl)"
```

For a universal app that supports Apple Silicon (`arm64`) and Intel (`x86_64`), use a separate build directory and link against the SDK libraries. Homebrew curl under `/opt/homebrew` only provides the Apple Silicon architecture.

```bash
macos_sdk_dir="$(xcrun --sdk macosx --show-sdk-path)"
cmake -S . -B build/universal -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_ARCHITECTURES="x86_64;arm64" \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=10.14 \
  -DCMAKE_OSX_SYSROOT="$macos_sdk_dir" \
  -DCURL_NO_CURL_CMAKE=ON \
  -DCURL_INCLUDE_DIR="$macos_sdk_dir/usr/include" \
  -DCURL_LIBRARY_RELEASE="$macos_sdk_dir/usr/lib/libcurl.tbd" \
  -DSQLite3_INCLUDE_DIR="$macos_sdk_dir/usr/include" \
  -DSQLite3_LIBRARY="$macos_sdk_dir/usr/lib/libsqlite3.tbd"
cmake --build build/universal --parallel
lipo -archs build/universal/KomuTracker.app/Contents/MacOS/KomuTracker
```

For a universal dev build, use `build-dev/universal` in the CMake commands and add `-DKOMUTRACKER_DEV_BUILD=ON` when configuring. The bundle is `build-dev/universal/KomuTrackerDev.app`.

### Windows

Install Visual Studio Build Tools with the **Desktop development with C++** workload and make sure CMake is available. Install libcurl and SQLite through vcpkg:

```powershell
git clone https://github.com/microsoft/vcpkg.git
.\vcpkg\bootstrap-vcpkg.bat
.\vcpkg\vcpkg.exe install curl:x64-windows sqlite3:x64-windows
```

Configure using the vcpkg toolchain from a Developer PowerShell:

```powershell
cmake -S . -B build `
  -DCMAKE_TOOLCHAIN_FILE="C:/path/to/vcpkg/scripts/buildsystems/vcpkg.cmake" `
  -DVCPKG_TARGET_TRIPLET=x64-windows
cmake --build build --config Release
```

Use a fresh build directory when switching from `x64-windows-static` to `x64-windows`.

On Linux, AFK tracking supports X11 and native Wayland sessions. Wayland uses
the session D-Bus idle API provided by Mutter (GNOME/Ubuntu/Phosh), with the
freedesktop ScreenSaver API as a fallback.

## Build

From the repository root, use the Windows commands above or run the following on macOS and Linux:

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build
```

If you configured CMake with the Unix Makefiles generator, you can also build with:

```bash
make -C build
```

The build produces both the CLI and desktop application:

- macOS: `build/KomuTracker.app` and `build/komutracker`.
- Windows (Visual Studio generator): `build/Release/KomuTracker.exe` and `build/Release/komutracker-cli.exe`.
- Ubuntu: `build/komutracker-desktop` and `build/komutracker`.

The desktop application only shows a tray/menu-bar icon. Use its menu to log in,
log out, open the dashboard, inspect connection status and locally tracked
non-AFK time for the current day, or quit.

### Build the dev client

Set `KOMUTRACKER_DEV_BUILD=ON` to build the desktop app and CLI with the local test configuration. Both clients default to `http://127.0.0.1:5666` and use the OAuth callback `http://localhost:5666/api/0/auth/callback`. Run the API server on port 5666 and configure the same callback for the test Mezon OAuth client. The desktop app uses the colored dev logo for both its app and tray icons. The dev clients use `komutracker-dev` directories for credentials, the event journal, and the instance lock.

On macOS and Linux, run:

```bash
cmake -S . -B build-dev -DCMAKE_BUILD_TYPE=Release -DKOMUTRACKER_DEV_BUILD=ON
cmake --build build-dev --parallel
```

On Windows, run these commands from a Developer PowerShell after installing the dependencies above:

```powershell
cmake -S . -B build-dev `
  -DKOMUTRACKER_DEV_BUILD=ON `
  -DCMAKE_TOOLCHAIN_FILE="C:/path/to/vcpkg/scripts/buildsystems/vcpkg.cmake" `
  -DVCPKG_TARGET_TRIPLET=x64-windows
cmake --build build-dev --config Release --parallel
```

The dev desktop outputs are `build-dev/KomuTrackerDev.app` on macOS, `build-dev/Release/KomuTrackerDev.exe` with the Visual Studio generator on Windows, and `build-dev/komutracker-dev-desktop` on Linux. The CLI is `komutracker-dev` on macOS and Linux and `komutracker-dev-cli.exe` on Windows.

`--testing` is a runtime flag for the CLI. `BUILD_TESTING` controls whether CMake builds the test executables.

## Package a release

Build packages on their native operating system after a Release build:

```bash
cpack --config build/CPackConfig.cmake -B dist
```

With MacOS Universal build:

```bash
cpack --config build/universal/CPackConfig.cmake -B dist/universal
```

With the Visual Studio generator, add `-C Release` to the `cpack` command.
For dev packages, use `build-dev/CPackConfig.cmake`.

Generated artifacts are:

- Windows: a ZIP containing the GUI and CLI executables alongside their runtime DLLs, including `libcurl.dll` and the zlib DLL used by that build.
- macOS: a DMG containing `KomuTracker.app`.
- Ubuntu: a DEB that installs the executable, AppIndicator launcher, desktop entry, and icons.

Public macOS and Windows releases should be code-signed. The generated local DMG and
ZIP are otherwise complete but operating-system security prompts may identify them as
coming from an unknown developer.

On Ubuntu, install and launch the package with:

```bash
sudo apt install ./dist/komutracker-*-ubuntu-amd64.deb
komutracker-desktop
```

The desktop entry uses `Terminal=false`, so launching KomuTracker from the Ubuntu
application menu does not display a terminal. Git tags matching `v*` run the GitHub
Actions workflow and attach all three platform packages to the release.

## Test

```bash
ctest --test-dir build --output-on-failure
```

With the Visual Studio generator, add `-C Release` to the `ctest` command. With Unix Makefiles, you can also run:

```bash
make -C build test
```

## Login and run

The API server defaults to `https://tracker.komu.vn`. The OAuth callback is `https://tracker.komu.vn/api/0/auth/callback`, matching the URL registered for the Mezon OAuth client.

For normal desktop use, launch `KomuTracker.app`, `KomuTracker.exe`, or KomuTracker
from Ubuntu's application menu. Select **Log In** from the tray menu; the browser opens
for OAuth and the tray changes to the authenticated user's name when login completes.
Selecting **Log Out** stops tracking and removes the saved credentials without closing
the tray application.

On first run, the CLI creates a device ID, opens the Mezon login page in the default browser, and waits for authentication. After login completes in the browser, control returns to the CLI and the token is saved for future runs.

```bash
./build/komutracker
```

If the browser cannot open or the machine is headless, print the login URL without launching a browser:

```bash
./build/komutracker --no-browser
```

Force a new login and exit after showing the authenticated user:

```bash
./build/komutracker --login
```

Check the current login. This starts authentication if the saved token is missing or rejected:

```bash
./build/komutracker --status
```

Clear the saved credentials and request server logout:

```bash
./build/komutracker --logout
```

The login waits for up to five minutes by default. Change the timeout with `--auth-timeout`, or cancel with `Ctrl+C`:

```bash
./build/komutracker --auth-timeout 600
```

Manual credentials remain supported for automation:

```bash
./build/komutracker \
  --server https://tracker.komu.vn \
  --token "YOUR_TOKEN" \
  --device-id "YOUR_DEVICE_ID"
```

Configure AFK timeout and polling:

```bash
./build/komutracker \
  --timeout 180 \
  --poll-time 10 \
  --verbose
```

The CLI's `--testing` flag uses a 20-second timeout, polls every second, and defaults to `http://127.0.0.1:5666`. OAuth settings come from the build configuration or explicit CLI overrides:

```bash
./build/komutracker --testing --verbose
```

Stop the tracker with `Ctrl+C`.

### Run as a daemon

On Linux and macOS, pass `-d` or `--daemon` to detach the process and keep tracking in the background:

```bash
./build/komutracker --daemon
```

The process double-forks and redirects its standard streams to `/dev/null`. The PID file holds the launcher's PID, which is written before detaching. On Linux the file is `~/.cache/komutracker/tracker.pid` (or `$XDG_CACHE_HOME/komutracker/tracker.pid` when set). On macOS it is `~/Library/Caches/komutracker/tracker.pid`. To stop tracking, send `SIGTERM` to the daemon process.

The CLI and desktop app share a single instance lock. If the CLI finds the lock held when it tries to start tracking, it exits with status 1 and prints `Another komutracker instance is already running` with `--verbose`. The lock is released automatically if the process crashes.

## Options

```text
--login               Force browser authentication and exit
--logout              Revoke and remove saved credentials
--status              Print the authenticated user and exit
--no-browser          Print the login URL without opening it
--auth-timeout SEC    Browser login timeout; default: 300
--auth-url URL        OAuth provider base URL
--client-id ID        OAuth client ID
--redirect-uri URL    Remote OAuth callback URL
--testing             Use testing defaults
-v, --verbose         Print progress, the logged-in user, bucket names, and HTTP diagnostics
--version, -V         Print the komutracker version and exit
--timeout SECONDS     Idle time before AFK status
--poll-time SECONDS   AFK polling interval; default: 10
--window-poll-time SEC Accepted for compatibility while window tracking is disabled
--exclude-title        Accepted for compatibility while window tracking is disabled
-d, --daemon           Detach and run in the background (Linux and macOS)
--server URL          ActivityWatch-compatible server URL
--token TOKEN         Bearer authentication token
--device-id ID        Device-Id request header
```

Saved credentials:

- Linux device ID: `~/.local/share/komutracker/.device_id`
- Linux event journal: `~/.local/share/komutracker/events.db`
- Linux token: `~/.cache/komutracker/auth/auth.tracker`
- macOS device ID: `~/Library/Application Support/komutracker/.device_id`
- macOS event journal: `~/Library/Application Support/komutracker/events.db`
- macOS token: `~/Library/Caches/komutracker/auth/auth.tracker`
- Windows: under `%LOCALAPPDATA%\komutracker`

Token, device, and event-journal files use owner-only permissions on POSIX systems. Tokens are never printed by the CLI.

Existing SQLite journals that lack the `discarded_at` column fail to open, which prevents tracking from starting.

AFK heartbeats are merged into the current state segment in memory. That
segment is checkpointed to the SQLite event journal every five minutes, on each
AFK/non-AFK transition, and during a clean shutdown. An abrupt crash can lose
activity recorded since the last checkpoint. Pending events are replayed in
journal order when the server is reachable again. The client can also send
heartbeats directly from the in-memory segment between checkpoints.

Consecutive heartbeats with the same status and an interval gap of at most 370
seconds are merged into one local state segment, matching the default server
merge policy. Sent and pending segments remain available locally for
diagnostics and are removed five days after their last update. The tracked-time
summary reads SQLite after startup and checkpoints, then combines that cached
total with the current in-memory segment instead of querying the database on
every tray refresh.

If the server rejects an authenticated client with HTTP 401 or 403 (for
example, because the same account was activated on another device), tracking
stops immediately. The client checkpoints its final in-memory segment and
marks every unsent event for that server and device as discarded. Discarded
events remain in the five-day local journal for future diagnostics, but are
never uploaded after re-authentication and are excluded from the tray's tracked
time total. Network timeouts, DNS failures, and server errors do not discard
events.

Application defaults are defined once in `src/config.c` and shared by the desktop
and CLI clients. KomuTracker does not read application settings or credentials from
environment variables. The CLI flags above remain available for testing and automation.

## Logs

Use `-v`/`--verbose` to see progress logs. Heartbeat logs include the version and a local `[HH:MM:SS]` timestamp. For example, `komutracker 3.0.3 [14:05:23] afk heartbeat: OK`.

- **Startup** prints `komutracker 3.0.3 started for <server>`.
- **Authentication polling** prints `authentication poll attempt N pending`, `authentication poll attempt N succeeded`, or `authentication poll failed`.
- **AFK heartbeat sends** print `afk heartbeat: OK` or `afk heartbeat: FAILED`.

Verbose mode also prints the authenticated user and both bucket names at startup, including the name reserved for the disabled foreground-process bucket. It includes transport errors and HTTP status details for failed bucket creation and heartbeat requests.

```bash
./build/komutracker --verbose
```

Check the version:

```bash
./build/komutracker --version
# komutracker 3.0.3
```

## Data sent

The client sends `afk` or `not-afk` heartbeats to the `aw-watcher-afk_<username>` bucket (`afkstatus`). The username is the part of the authenticated email before `@`. If no email is available, the bucket uses the machine hostname. Foreground process and window title tracking are disabled.

## Platform backends

- Windows uses `GetLastInputInfo`.
- macOS uses `CGEventSourceSecondsSinceLastEventType`.
- Linux uses XScreenSaver on X11 and Mutter IdleMonitor or the freedesktop ScreenSaver D-Bus API on Wayland.
