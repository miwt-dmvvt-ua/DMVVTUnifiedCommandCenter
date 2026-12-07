"""
МВВТ Unified Command Center — Version Manager CLI
"""
import sys, json, os, shutil

DATA_DIR = os.path.join(os.path.dirname(__file__), "../data")

def list_versions():
    print(" - v1.0, v2.0, v3.0, v4.0, v5.0, v6.0")

def switch_version(ver: str):
    print(f"Switched to version {ver}")

if __name__ == "__main__":
    list_versions()
