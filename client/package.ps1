param([switch]$TestBuild)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$sdk=if($env:ANDROID_HOME){$env:ANDROID_HOME}else{"$env:LOCALAPPDATA\Android\Sdk"}
$tools=Join-Path $sdk "build-tools\36.1.0"
$platform=Join-Path $sdk 'platforms\android-36\android.jar'
$manifest=Get-Content -Raw -Encoding UTF8 android\AndroidManifest.xml
$version=([xml]$manifest).manifest.versionName
if($version -notmatch '^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$'){throw 'Expected MAJOR.MINOR.PATCH'}
$target=if($TestBuild){'Mori-test'}else{"Loopline-$version"}
$out=Join-Path $PSScriptRoot "build\$target"
function Invoke-BuildStep {
  param([string]$Tool)
  & $Tool @args
  if($LASTEXITCODE -ne 0){throw "Build failed in $Tool"}
}
New-Item -ItemType Directory -Force -Path "$out\classes","$out\assets","$out\dex" | Out-Null
Invoke-BuildStep node build.cjs $out $version
if($TestBuild){$manifest=$manifest.Replace('usesCleartextTraffic="false"','usesCleartextTraffic="true"').Replace('package="app.mori.mobile"','package="app.mori.mobile.test"').Replace('app.mori.mobile.capture','app.mori.mobile.test.capture').Replace('name=".Main"','name="app.mori.mobile.Main"')}
$manifest | Set-Content "$out\AndroidManifest.xml" -Encoding utf8
$flag=if($TestBuild){'true'}else{'false'}
"package app.mori.mobile; final class Build { static final boolean TEST=$flag; }" | Set-Content "$out\Build.java" -Encoding ascii
Invoke-BuildStep "$tools\aapt2.exe" compile --dir android\res -o "$out\res.zip"
Invoke-BuildStep "$tools\aapt2.exe" link -I $platform --manifest "$out\AndroidManifest.xml" -A "$out\assets" -o "$out\base.apk" "$out\res.zip"
$sources=(Get-ChildItem android\*.java).FullName
Invoke-BuildStep javac -encoding UTF-8 --release 11 -classpath $platform -d "$out\classes" "$out\Build.java" @sources
Invoke-BuildStep jar cf "$out\bytecode.jar" -C "$out\classes" .
Invoke-BuildStep java -cp "$tools\lib\d8.jar" com.android.tools.r8.D8 --min-api 28 --lib $platform --output "$out\dex" "$out\bytecode.jar"
Invoke-BuildStep jar uf "$out\base.apk" -C "$out\dex" classes.dex
Invoke-BuildStep "$tools\zipalign.exe" -f 4 "$out\base.apk" "$out\aligned.apk"
$dir=Join-Path $env:LOCALAPPDATA 'MoriBuild'
New-Item -ItemType Directory -Force $dir | Out-Null
$key=Join-Path $dir 'alpha.p12'
$pass=Join-Path $dir 'alpha.dpapi'
if(!(Test-Path $key)){
 $secret=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
 ConvertTo-SecureString $secret -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $pass
 $env:MORI_SIGN=$secret
 Invoke-BuildStep keytool -genkeypair -alias mori -keystore $key '-storepass:env' MORI_SIGN '-keypass:env' MORI_SIGN -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Mori Android Preview'
}
$env:MORI_SIGN=[Net.NetworkCredential]::new('',(Get-Content $pass | ConvertTo-SecureString)).Password
try{
 Invoke-BuildStep java -jar "$tools\lib\apksigner.jar" sign --ks $key --ks-pass env:MORI_SIGN --v4-signing-enabled false --out "$(if($TestBuild){$out}else{$PSScriptRoot})\$target.apk" "$out\aligned.apk"
}finally{Remove-Item Env:MORI_SIGN}
$apk=if($TestBuild){"$out\$target.apk"}else{"$PSScriptRoot\$target.apk"}
Invoke-BuildStep java -jar "$tools\lib\apksigner.jar" verify --verbose $apk
Get-Item $apk | Select-Object FullName,Length
