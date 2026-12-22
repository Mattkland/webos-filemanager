#!/usr/bin/env python3
"""
Matts Files — Build script
Packages the web app + install service into a webOS IPK.
Run: python3 build.py
"""

import os
import sys
import shutil
import tempfile
import zipfile
import tarfile

APP_DIR = os.path.dirname(os.path.abspath(__file__))
APP_ID = 'org.mattkland.webosfilemgr'
VERSION = '0.1.0'
SERVICE_ID = 'org.mattkland.webosfilemgr.service'
IPK_NAME = f'{APP_ID}_{VERSION}_all.ipk'

def log(msg):
    print(f'  {msg}')

def build():
    log(f'Building {APP_ID} v{VERSION}...')

    build_dir = tempfile.mkdtemp(prefix='matts-files-')
    log(f'Build dir: {build_dir}')

    # ============ control/ ============
    control_dir = os.path.join(build_dir, 'control')
    os.makedirs(control_dir, exist_ok=True)

    package_content = f"""Package: {APP_ID}
Version: {VERSION}
Name: Matts Files
Architecture: all
Description: A hyper-optimized file manager & IPK installer for old webOS TVs
Vendor: Mattkland
Maintainer: Mattkland
Section: Utilities
Priority: optional
"""
    with open(os.path.join(control_dir, 'package'), 'w') as f:
        f.write(package_content)

    # postinst — install the service (needs root to write /usr/palm/services)
    postinst = f"""#!/bin/sh
# Install the install/browsing service
SERVICE_DIR=/usr/palm/services/{SERVICE_ID}
mkdir -p "$SERVICE_DIR"
cp -r $PKG_DIR/service/* "$SERVICE_DIR/"
chmod +x "$SERVICE_DIR/service.js" 2>/dev/null
# Ensure the download dir exists
mkdir -p /tmp/mattsfiles
echo "Matts Files service installed."
"""
    with open(os.path.join(control_dir, 'postinst'), 'w') as f:
        f.write(postinst)
    os.chmod(os.path.join(control_dir, 'postinst'), 0o755)

    # prerm — remove the service
    prerm = f"""#!/bin/sh
# Remove the service
rm -rf /usr/palm/services/{SERVICE_ID}
rm -rf /tmp/mattsfiles
echo "Matts Files service removed."
"""
    with open(os.path.join(control_dir, 'prerm'), 'w') as f:
        f.write(prerm)
    os.chmod(os.path.join(control_dir, 'prerm'), 0o755)

    # ============ app/ (web files) ============
    app_dest = os.path.join(build_dir, 'app')
    os.makedirs(app_dest, exist_ok=True)

    skip = {'service', 'node_modules', '__pycache__', '.git', 'release',
            'build.py', 'server.py', 'LICENSE', 'README.md', 'manifest.json', 'test'}
    for item in os.listdir(APP_DIR):
        src = os.path.join(APP_DIR, item)
        if item in skip:
            continue
        dest = os.path.join(app_dest, item)
        if os.path.isfile(src):
            shutil.copy2(src, dest)
            log(f'  app/{item}')
        elif os.path.isdir(src):
            shutil.copytree(src, dest, dirs_exist_ok=True)
            log(f'  app/{item}/')

    # ============ service/ ============
    service_dest = os.path.join(build_dir, 'service')
    os.makedirs(service_dest, exist_ok=True)
    for item in os.listdir(os.path.join(APP_DIR, 'service')):
        src = os.path.join(APP_DIR, 'service', item)
        dest = os.path.join(service_dest, item)
        if os.path.isfile(src):
            shutil.copy2(src, dest)
            log(f'  service/{item}')
        elif os.path.isdir(src):
            shutil.copytree(src, dest, dirs_exist_ok=True)
            log(f'  service/{item}/')

    # ============ Package as IPK (control.tar.gz + data.tar.gz in a zip) ============
    control_tar = os.path.join(build_dir, 'control.tar.gz')
    with tarfile.open(control_tar, 'w:gz') as tf:
        tf.add(control_dir, arcname='control')

    # data.tar.gz contains BOTH app/ and service/ at the top level
    data_tar = os.path.join(build_dir, 'data.tar.gz')
    with tarfile.open(data_tar, 'w:gz') as tf:
        tf.add(app_dest, arcname='app')
        tf.add(service_dest, arcname='service')

    ipk_path = os.path.join(build_dir, IPK_NAME)
    with zipfile.ZipFile(ipk_path, 'w', zipfile.ZIP_STORED) as zf:
        zf.write(control_tar, 'control.tar.gz')
        zf.write(data_tar, 'data.tar.gz')

    # ============ Output ============
    release_dir = os.path.join(APP_DIR, 'release')
    os.makedirs(release_dir, exist_ok=True)
    final_path = os.path.join(release_dir, IPK_NAME)
    with open(ipk_path, 'rb') as src:
        with open(final_path, 'wb') as dst:
            dst.write(src.read())

    size = os.path.getsize(final_path)
    log(f'✅ IPK: {final_path}')
    log(f'   Size: {size:,} bytes ({size / 1024:.0f} KB)')

    # Print hash + size for manifest.json
    import hashlib
    h = hashlib.sha256()
    with open(final_path, 'rb') as f:
        for chunk in iter(lambda: f.read(8192), b''):
            h.update(chunk)
    log(f'   sha256: {h.hexdigest()}')

    shutil.rmtree(build_dir, ignore_errors=True)
    log('Done!')

if __name__ == '__main__':
    build()
