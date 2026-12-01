"""Compatibility entry point for building the single-file atlas."""
import argparse
import subprocess
from pathlib import Path

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, nargs='?')
    args = parser.parse_args()
    command = ['node', str(Path(__file__).with_suffix('.mjs'))]
    if args.output:
        command.append(str(args.output))
    subprocess.run(command, check=True)
