# MiroXcut

Видеоредактор для Windows с таймлайном, слоями эффектов и экспортом в MP4 и MOV. Текущая версия написана на JavaScript и работает на Electron. В будущем планируется переход на Rust.

## Переносимая версия

На странице [Releases](https://github.com/Gegcbr2022/MiroXcut/releases) скачай `MiroXcut-Test-5.6.8-portable.exe` и запусти файл. Сборка рассчитана на Windows x64 и включает Electron, поэтому отдельно устанавливать приложение, Node.js или npm не нужно.

## Запуск из исходников

Установи Node.js с npm. Открой PowerShell в папке проекта, где находится `package.json`, и выполни:

```powershell
npm.cmd ci
npm.cmd start
```

## Сборка EXE

После установки зависимостей запусти сборку на Windows:

```powershell
npm.cmd run dist
```

Готовый файл появится в `dist/MiroXcut-Test-5.6.8-portable.exe`.

## Лицензия

Код MiroXcut распространяется по [лицензии MIT](LICENSE). Electron и другие зависимости распространяются по своим лицензиям.
