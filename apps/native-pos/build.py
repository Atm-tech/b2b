"""Build the small internal APK using official Android SDK build tools."""
from pathlib import Path
import shutil
import subprocess
import zipfile

root = Path(__file__).resolve().parent
workspace = root.parent.parent
tools = workspace / '.debug-tools/android-sdk/build-fast/android-15'
android = workspace / '.debug-tools/android-sdk/platform/android-35/android.jar'
output = root / 'build'
for name in ('classes', 'dex'):
    (output / name).mkdir(parents=True, exist_ok=True)

def run(*args):
    subprocess.run([str(x) for x in args], check=True)

run(shutil.which('javac'), '--release', '8', '-classpath', android, '-d', output/'classes', root/'src/com/aapoorti/pos/MainActivity.java')
run(shutil.which('jar'), 'cf', output/'classes.jar', '-C', output/'classes', '.')
run(tools/'aapt2.exe', 'link', '-I', android, '--manifest', root/'AndroidManifest.xml', '-o', output/'base.apk')
run(shutil.which('java'), '-cp', tools/'lib/d8.jar', 'com.android.tools.r8.D8', '--lib', android, '--min-api', '26', '--output', output/'dex', output/'classes.jar')
with zipfile.ZipFile(output/'base.apk', 'a') as archive:
    archive.write(output/'dex/classes.dex', 'classes.dex')
run(tools/'zipalign.exe', '-f', '4', output/'base.apk', output/'aligned.apk')
key = output/'debug.keystore'
if not key.exists():
    run(Path(shutil.which('java')).parent/'keytool.exe', '-genkeypair', '-keystore', key, '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey', '-dname', 'CN=Aapoorti POS Internal', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '3650')
run(shutil.which('java'), '-jar', tools/'lib/apksigner.jar', 'sign', '--ks', key, '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', output/'aapoorti-pos.apk', output/'aligned.apk')
run(shutil.which('java'), '-jar', tools/'lib/apksigner.jar', 'verify', output/'aapoorti-pos.apk')
print(f'APK: {output / "aapoorti-pos.apk"} ({(output / "aapoorti-pos.apk").stat().st_size:,} bytes)')
