"""CLI entrypoint for training BengüCRNN on the SQLite handwriting dataset."""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bengu_ml.application.trainer import run_training


def main() -> None:
    """Configure UTF-8 output streams and start the training pipeline."""
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    run_training()


if __name__ == "__main__":
    main()
