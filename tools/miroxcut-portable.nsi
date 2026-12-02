Unicode true
!include "LogicLib.nsh"
!include "x64.nsh"

!ifndef PORTABLE_OUTPUT
  !error "Use tools/windows-portable.ps1 to set the package paths."
!endif

Name "MiroXcut"
OutFile "${PORTABLE_OUTPUT}"
Icon "${APP_ICON}"
SilentInstall silent
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
VIProductVersion "${PRODUCT_FILE_VERSION}"
VIAddVersionKey "ProductName" "MiroXcut"
VIAddVersionKey "FileDescription" "MiroXcut Portable (Windows x64)"
VIAddVersionKey "FileVersion" "${PRODUCT_VERSION}"
VIAddVersionKey "ProductVersion" "${PRODUCT_VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 Gegcbr2022"

!define WEBVIEW2_CLIENT_KEY "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Для MiroXcut нужна 64-разрядная версия Windows."
    SetErrorLevel 1
    Abort
  ${EndIf}

  ; WebView2's per-machine installation is registered in the 32-bit view on x64.
  SetRegView 32
  ReadRegStr $0 HKLM "${WEBVIEW2_CLIENT_KEY}" "pv"
  ${If} $0 != ""
  ${AndIf} $0 != "0.0.0.0"
    Return
  ${EndIf}
  ReadRegStr $0 HKCU "${WEBVIEW2_CLIENT_KEY}" "pv"
  ${If} $0 != ""
  ${AndIf} $0 != "0.0.0.0"
    Return
  ${EndIf}
  SetRegView 64
  ReadRegStr $0 HKCU "${WEBVIEW2_CLIENT_KEY}" "pv"
  ${If} $0 != ""
  ${AndIf} $0 != "0.0.0.0"
    Return
  ${EndIf}

  MessageBox MB_YESNO|MB_ICONEXCLAMATION "Для запуска нужен Microsoft Edge WebView2 Runtime. Открыть страницу Microsoft?" IDNO no_webview_download
  ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/#download-section"
no_webview_download:
  SetErrorLevel 2
  Abort
FunctionEnd

Section
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  ClearErrors
  File /oname=MiroXcut.exe "${APP_EXECUTABLE}"
  File "${FFMPEG_BIN}\ffmpeg.exe"
  File "${FFMPEG_BIN}\*.dll"

  SetOutPath "$PLUGINSDIR\licenses"
  File "${FFMPEG_NOTICES}\FFmpeg-LGPLv3.txt"
  File "${FFMPEG_NOTICES}\FFmpeg-build.txt"
  File "${APP_LICENSES}\FFmpeg-NOTICE.md"
  File "${APP_LICENSES}\FFmpeg-GPLv3.txt"
  File "${APP_LICENSES}\OpenH264-BSD-2-Clause.txt"
  File "${APP_LICENSES}\Symphonia-MPL-2.0.txt"
  File "${APP_NOTICE}"
  File /oname=MiroXcut-MIT.txt "${APP_LICENSE}"
  IfErrors extract_error

  SetOutPath "$PLUGINSDIR"
  ClearErrors
  ExecWait '"$PLUGINSDIR\MiroXcut.exe"' $0
  IfErrors launch_error
  SetOutPath "$TEMP"
  SetErrorLevel $0
  Goto done

extract_error:
  SetOutPath "$TEMP"
  MessageBox MB_OK|MB_ICONSTOP "Не удалось распаковать MiroXcut. Проверьте свободное место на диске и доступ к временной папке."
  SetErrorLevel 3
  Goto done

launch_error:
  SetOutPath "$TEMP"
  MessageBox MB_OK|MB_ICONSTOP "Не удалось запустить MiroXcut."
  SetErrorLevel 4
done:
SectionEnd
