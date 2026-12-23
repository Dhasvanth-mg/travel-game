"""Build the portable archive from the distribution files only."""
import argparse
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--test", action="store_true", help="Play the extracted game in Chrome")
    args = parser.parse_args()
    dist = Path("dist")
    target = dist / "StateCollege.zip"
    assets = ["index.html", "live.html", "game.js", "downtown.json", "THIRD_PARTY_LICENSES.md"]
    with TemporaryDirectory(dir=dist) as staging:
        pending = Path(staging) / target.name
        with ZipFile(pending, "w", compression=ZIP_DEFLATED) as archive:
            for name in assets:
                archive.write(dist / name, name)
            archive.write("docs/play.txt", "START HERE.txt")
        with ZipFile(pending) as archive:
            bad = archive.testzip()
            if bad is not None:
                raise ValueError(f"Bad archive member {bad}")
            if args.test:
                archive.extractall(staging)
                subprocess.run(["node", "tests/portable.js", str(Path(staging) / "index.html")], check=True)
        pending.replace(target)
    print(f"Verified {target} ({target.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
