"""Verifies the release artifact set before it is published.

Five files go out together ([ADR 0043](../docs/adr/0043-versioned-releases-and-silent-self-update.md)):
the portable archive, the standalone executable, its minisign signature, the
per-user installer, and the checksums covering all four. A release missing one
of them is a release the user cannot verify or cannot update with, so this runs
between the build and `gh release create` and fails the pipeline on any gap.
"""

import base64
import hashlib
import json
import os
import sys
import zipfile

PORTABLE_ASSET = "Aniplayer-portable.zip"
PORTABLE_EXE = "Aniplayer-portable.exe"
PORTABLE_SIG = "Aniplayer-portable.exe.sig"
INSTALLER_ASSET = "Aniplayer-setup.exe"
SUMS_ASSET = "SHA256SUMS.txt"
CHECKSUMMED = (PORTABLE_ASSET, PORTABLE_EXE, PORTABLE_SIG, INSTALLER_ASSET)

# The archive is the executable and an empty data/ folder. A media runtime or a shader chain
# would mean playback left the webview again ([ADR 0014](../docs/adr/0014-webview-is-the-only-playback-backend.md)).
FORBIDDEN_PREFIXES = ("mpv/", "shaders/")

# Both the NSIS installer and the bare executable are multi-megabyte builds;
# anything smaller is a stub or a truncated copy.
MINIMUM_INSTALLER_BYTES = 1_000_000
MINIMUM_EXE_BYTES = 1_000_000

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def report(problems):
    for problem in problems:
        print(f"[ERROR] {problem}")
    if problems:
        return 1
    print(
        f"\n[SUCCESS] Release set verified: {', '.join(CHECKSUMMED)}, {SUMS_ASSET}"
    )
    return 0


def check_files_exist(problems):
    """The artifacts actually on disk; every later check needs its own file present to say anything."""
    present = set()
    for name in (*CHECKSUMMED, SUMS_ASSET):
        path = os.path.join(ROOT_DIR, name)
        if not os.path.isfile(path):
            problems.append(
                f"{name} is missing; run the build and checksum steps first"
            )
            continue
        present.add(name)
        print(f"[OK] {name} = {os.path.getsize(path):,} bytes")
    return present


def check_archive(problems):
    path = os.path.join(ROOT_DIR, PORTABLE_ASSET)
    with zipfile.ZipFile(path) as archive:
        entries = [info.filename.replace("\\", "/") for info in archive.infolist()]
    if "aniplayer.exe" not in entries:
        problems.append(f"{PORTABLE_ASSET} has no aniplayer.exe at its root: {entries}")
    if "data/" not in entries:
        problems.append(f"{PORTABLE_ASSET} has no empty data/ folder: {entries}")
    offenders = [e for e in entries if e.startswith(FORBIDDEN_PREFIXES)]
    if offenders:
        problems.append(
            f"{PORTABLE_ASSET} carries a media runtime or a shader chain: {offenders}"
        )
    leaked = [e for e in entries if e.startswith("downloads/")]
    if leaked:
        problems.append(f"{PORTABLE_ASSET} carries someone's downloads: {leaked[:5]}")
    if not offenders and not leaked:
        print(
            "[OK] archive = aniplayer.exe + empty data/, no runtime, no shaders, no user data"
        )


def check_portable_exe(problems):
    path = os.path.join(ROOT_DIR, PORTABLE_EXE)
    with open(path, "rb") as handle:
        header = handle.read(2)
    size = os.path.getsize(path)
    if size < MINIMUM_EXE_BYTES or header != b"MZ":
        problems.append(
            f"{PORTABLE_EXE} is not a Windows executable ({size:,} bytes, header {header!r})"
        )
    else:
        print(f"[OK] portable executable is a {size:,} byte PE image")


def check_signature(problems):
    path = os.path.join(ROOT_DIR, PORTABLE_SIG)
    with open(path, encoding="ascii") as handle:
        encoded = handle.read().strip()
    try:
        text = base64.b64decode(encoded, validate=True).decode("utf-8")
    except (ValueError, UnicodeDecodeError) as error:
        problems.append(f"{PORTABLE_SIG} is not a base64 minisign signature: {error}")
        return
    if not text.startswith("untrusted comment: ") or "trusted comment: " not in text:
        problems.append(f"{PORTABLE_SIG} is not a minisign signature")
        return
    config_path = os.path.join(ROOT_DIR, "src-tauri", "tauri.conf.json")
    with open(config_path, encoding="utf-8") as handle:
        version = json.load(handle)["version"]
    if f"version:{version}" not in text:
        problems.append(
            f"{PORTABLE_SIG} is not bound to version {version} from tauri.conf.json"
        )
    else:
        print(f"[OK] minisign signature is bound to version {version}")


def check_installer(problems):
    path = os.path.join(ROOT_DIR, INSTALLER_ASSET)
    size = os.path.getsize(path)
    if size < MINIMUM_INSTALLER_BYTES:
        problems.append(
            f"{INSTALLER_ASSET} is {size:,} bytes, under the {MINIMUM_INSTALLER_BYTES:,} "
            "floor a real NSIS build clears"
        )
    else:
        print(f"[OK] installer is a {size:,} byte NSIS package")


def check_sums(problems):
    path = os.path.join(ROOT_DIR, SUMS_ASSET)
    with open(path, encoding="ascii") as handle:
        lines = [line for line in handle.read().splitlines() if line.strip()]

    listed = {}
    for line in lines:
        # The portable format `sha256sum` writes: hex, two spaces for text mode, then the name.
        digest, _, name = line.partition("  ")
        if len(digest) != 64 or not name:
            problems.append(f"{SUMS_ASSET} line is not `sha256sum` format: {line!r}")
            continue
        listed[name] = digest.lower()

    if set(listed) != set(CHECKSUMMED):
        problems.append(
            f"{SUMS_ASSET} must cover exactly {list(CHECKSUMMED)}, got {sorted(listed)}"
        )

    for name, digest in sorted(listed.items()):
        artifact = os.path.join(ROOT_DIR, name)
        if not os.path.isfile(artifact):
            continue
        actual = sha256(artifact)
        if actual != digest:
            problems.append(f"{name} does not match {SUMS_ASSET}: {actual} != {digest}")
        else:
            print(f"[OK] {name} matches its recorded digest")


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_release():
    print("=== Verifying the Aniplayer release artifact set ===")
    problems = []
    present = check_files_exist(problems)
    if PORTABLE_ASSET in present:
        check_archive(problems)
    if PORTABLE_EXE in present:
        check_portable_exe(problems)
    if PORTABLE_SIG in present:
        check_signature(problems)
    if INSTALLER_ASSET in present:
        check_installer(problems)
    if SUMS_ASSET in present:
        check_sums(problems)
    return report(problems)


if __name__ == "__main__":
    sys.exit(verify_release())
