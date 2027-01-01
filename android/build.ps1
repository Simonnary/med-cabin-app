# MED小屋 安卓端 APK 构建脚本（不依赖 Gradle / Android Studio）
#
# 前置：
#   1) 项目根目录已执行 npm run build:h5（产物 dist/build/h5）
#   2) 本机有 JDK 17（设置 JAVA_HOME，或解压到 <仓库父目录>\.toolchain\jdk17\jdk-17.x）
#   3) 本机有 Android build-tools 34.0.0 + 任一 android-3x platform（设置 ANDROID_HOME，或放在
#      <仓库父目录>\.toolchain\android-sdk\{build-tools\34.0.0, platforms\android-35}）
# 用法（在仓库根目录）：
#   pwsh -File android/build.ps1            # 或 powershell -File android/build.ps1
# 产物：dist/android/med-cabin-android-v<version>.apk
#
# 说明：aapt2 在 Windows 上打不开带中文的路径，所以所有编译都放到 %TEMP%\medcabin-android-build（纯英文路径）里做，
#       最后把 APK 拷回 dist/android。
param(
  [string]$Jdk = $env:JAVA_HOME,
  [string]$Sdk = $env:ANDROID_HOME,
  [string]$Version = '0.4.6',
  # 正式签名（可选；缺省用仓库内 debug 证书）。也可用环境变量 MED_ANDROID_KEYSTORE / MED_ANDROID_STORE_PASS / MED_ANDROID_KEY_ALIAS / MED_ANDROID_KEY_PASS
  [string]$Keystore = $env:MED_ANDROID_KEYSTORE,
  [string]$StorePass = $env:MED_ANDROID_STORE_PASS,
  [string]$KeyAlias = $env:MED_ANDROID_KEY_ALIAS,
  [string]$KeyPass = $env:MED_ANDROID_KEY_PASS,
  # 仓库里已有正式证书 release.jks 时，防止忘了传签名参数而打出 debug 包（debug 与正式签名不一致会让已安装用户必须卸载重装才能升级）
  [switch]$AllowDebug
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$appRoot = Split-Path -Parent $here
$repoRoot = Split-Path -Parent $appRoot

if (-not $Keystore -and -not $AllowDebug -and (Test-Path (Join-Path $here 'keystore\release.jks'))) {
  throw '检测到正式签名证书 android\keystore\release.jks：请通过 -Keystore/-StorePass/-KeyAlias/-KeyPass 或 MED_ANDROID_* 环境变量使用正式证书构建（否则会打出 debug 包，已安装正式版的用户必须卸载才能升级）；仅测试用的 debug 包请显式加 -AllowDebug。'
}

# ---------- 1. 定位 JDK / Android SDK ----------
if (-not $Jdk -or -not (Test-Path (Join-Path $Jdk 'bin\javac.exe'))) {
  $cand = Join-Path $repoRoot '.toolchain\jdk17'
  if (Test-Path $cand) { $Jdk = (Get-ChildItem $cand -Directory | Select-Object -First 1).FullName }
}
if (-not $Sdk -or -not (Test-Path $Sdk)) {
  $cand = Join-Path $repoRoot '.toolchain\android-sdk'
  if (Test-Path $cand) { $Sdk = $cand }
}
if (-not $Jdk -or -not (Test-Path (Join-Path $Jdk 'bin\javac.exe'))) { throw '找不到 JDK 17：请设置 JAVA_HOME，或解压到 .toolchain\jdk17\' }
$bt = Join-Path $Sdk 'build-tools\34.0.0'
if (-not (Test-Path (Join-Path $bt 'aapt2.exe'))) { throw "找不到 Android build-tools 34.0.0：$bt" }
$androidJar = Get-ChildItem (Join-Path $Sdk 'platforms') -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending |
  ForEach-Object { Join-Path $_.FullName 'android.jar' } |
  Where-Object { Test-Path $_ } |
  Select-Object -First 1
if (-not $androidJar) { throw "找不到 platforms\android-*\android.jar：$Sdk" }

$env:JAVA_HOME = $Jdk
$env:PATH = (Join-Path $Jdk 'bin') + ';' + $env:PATH
$java = Join-Path $Jdk 'bin\java.exe'
$javac = Join-Path $Jdk 'bin\javac.exe'
$keytool = Join-Path $Jdk 'bin\keytool.exe'
$aapt2 = Join-Path $bt 'aapt2.exe'
$zipalign = Join-Path $bt 'zipalign.exe'
$d8Jar = Join-Path $bt 'lib\d8.jar'
$apksignerJar = Join-Path $bt 'lib\apksigner.jar'

# ---------- 2. 把源码与 H5 产物拷到纯英文临时目录 ----------
$h5 = Join-Path $appRoot 'dist\build\h5'
if (-not (Test-Path (Join-Path $h5 'index.html'))) { throw '缺少 dist/build/h5，请先在项目根目录执行 npm run build:h5' }
$work = Join-Path $env:TEMP 'medcabin-android-build'
if (Test-Path $work) { Remove-Item $work -Recurse -Force }
New-Item -ItemType Directory -Force -Path $work, (Join-Path $work 'res'), (Join-Path $work 'src'), (Join-Path $work 'assets\www') | Out-Null
Copy-Item (Join-Path $here 'AndroidManifest.xml') (Join-Path $work 'AndroidManifest.xml')
# 版本号以 -Version 参数为准（写入临时副本的 versionName）
$manifestText = Get-Content (Join-Path $work 'AndroidManifest.xml') -Raw -Encoding UTF8
$manifestText = $manifestText -replace 'android:versionName="[^"]*"', ('android:versionName="' + $Version + '"')
Set-Content -LiteralPath (Join-Path $work 'AndroidManifest.xml') -Value $manifestText -Encoding UTF8
# aapt2 在 Windows 上读不了带中文路径的 android.jar，拷一份到英文临时目录
Copy-Item $androidJar (Join-Path $work 'android.jar')
$androidJar = Join-Path $work 'android.jar'
Copy-Item (Join-Path $here 'res\*') (Join-Path $work 'res') -Recurse
Copy-Item (Join-Path $here 'src\*') (Join-Path $work 'src') -Recurse
Copy-Item (Join-Path $h5 '*') (Join-Path $work 'assets\www') -Recurse

# ---------- 3. 编译 ----------
foreach ($d in @('gen', 'classes', 'dex')) { New-Item -ItemType Directory -Force -Path (Join-Path $work $d) | Out-Null }

Write-Host '[1/6] aapt2 compile'
& $aapt2 compile --dir (Join-Path $work 'res') -o (Join-Path $work 'res.zip')
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile 失败' }

Write-Host '[2/6] aapt2 link'
# 注意：不用 aapt2 的 -A 参数加 assets —— aapt2 在 Windows 上会把条目名写成 assets\www\...（反斜杠），
# Android AssetManager 认不出；assets 改在下面第 5 步用 .NET ZipArchive 以正斜杠打包进去。
& $aapt2 link -o (Join-Path $work 'base.apk') -I $androidJar --manifest (Join-Path $work 'AndroidManifest.xml') -R (Join-Path $work 'res.zip') --java (Join-Path $work 'gen') --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link 失败' }

Write-Host '[3/6] javac'
$javaFiles = @()
$javaFiles += Get-ChildItem (Join-Path $work 'src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$javaFiles += Get-ChildItem (Join-Path $work 'gen') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
& $javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -classpath $androidJar -d (Join-Path $work 'classes') $javaFiles
if ($LASTEXITCODE -ne 0) { throw 'javac 失败' }

Write-Host '[4/6] d8（生成 classes.dex）'
$classFiles = Get-ChildItem (Join-Path $work 'classes') -Recurse -Filter *.class | ForEach-Object { $_.FullName }
& $java -Xmx1024m -cp $d8Jar com.android.tools.r8.D8 --release --min-api 24 --lib $androidJar --output (Join-Path $work 'dex') $classFiles
if ($LASTEXITCODE -ne 0) { throw 'd8 失败' }

Write-Host '[5/6] 把 assets/www 与 classes.dex 打进 APK 并 zipalign'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$baseApk = Join-Path $work 'base.apk'
$zip = [System.IO.Compression.ZipFile]::Open($baseApk, 'Update')
try {
  $assetsDir = Join-Path $work 'assets'
  Get-ChildItem $assetsDir -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($assetsDir.Length + 1).Replace('\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, ('assets/' + $rel), [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $work 'dex\classes.dex'), 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally {
  $zip.Dispose()
}
$aligned = Join-Path $work 'app-aligned.apk'
& $zipalign -f 4 $baseApk $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign 失败' }

Write-Host '[6/6] 签名（缺省用仓库内 debug 证书；传 -Keystore 或 MED_ANDROID_KEYSTORE 用正式证书）并校验'
$ksDir = Join-Path $here 'keystore'
if ($Keystore) {
  if (-not (Test-Path $Keystore)) { throw "找不到签名证书：$Keystore" }
  if (-not $StorePass) { throw '使用正式证书时必须提供 -StorePass 或环境变量 MED_ANDROID_STORE_PASS' }
  if (-not $KeyAlias) { $KeyAlias = 'medcabin' }
  if (-not $KeyPass) { $KeyPass = $StorePass }
  $ksWork = Join-Path $work 'release.keystore'
  Copy-Item $Keystore $ksWork
  $signArgs = @('--ks', $ksWork, '--ks-pass', ('pass:' + $StorePass), '--key-pass', ('pass:' + $KeyPass), '--ks-key-alias', $KeyAlias)
  Write-Host ('使用正式签名证书（alias=' + $KeyAlias + '）')
} else {
  $ks = Join-Path $ksDir 'debug.keystore'
  $ksWork = Join-Path $work 'debug.keystore'
  if (Test-Path $ks) { Copy-Item $ks $ksWork } else {
    New-Item -ItemType Directory -Force -Path $ksDir | Out-Null
    & $keytool -genkeypair -keystore $ksWork -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=MED Cabin, OU=MED Cabin, O=MED Cabin, L=Nanjing, C=CN'
    if ($LASTEXITCODE -ne 0) { throw 'keytool 失败' }
    Copy-Item $ksWork $ks
  }
  $signArgs = @('--ks', $ksWork, '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--ks-key-alias', 'androiddebugkey')
}
$outDir = Join-Path $appRoot 'dist\android'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outApk = Join-Path $outDir "med-cabin-android-v$Version.apk"
if (Test-Path $outApk) { Remove-Item $outApk -Force }
& $java -jar $apksignerJar sign @signArgs --out $outApk $aligned
if ($LASTEXITCODE -ne 0) { throw 'apksigner sign 失败' }
& $java -jar $apksignerJar verify --verbose --print-certs $outApk
if ($LASTEXITCODE -ne 0) { throw 'apksigner verify 失败' }
& $aapt2 dump badging $outApk | Select-Object -First 2

Write-Host ''
Write-Host ('OK APK: ' + $outApk + '  ' + [math]::Round((Get-Item $outApk).Length / 1KB, 1) + ' KB')
