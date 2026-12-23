# Genera PinbAI\pinbai-consola.js a partir de src\pinbai.user.js.
#   powershell -ExecutionPolicy Bypass -File src\generar-consola.ps1
# pinbai-consola.js = el cargador (su cabecera, hasta el primer 'use strict', y su final, desde la ultima linea que es
# solo "  };") con el cuerpo del bot en medio (pinbai.user.js entre su primer 'use strict' y el "})();" final).
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$salida = Join-Path $raiz 'PinbAI\pinbai-consola.js'
$user = Get-Content (Join-Path $PSScriptRoot 'pinbai.user.js') -Encoding UTF8
$cons = Get-Content $salida -Encoding UTF8
$hEnd = ($cons | Select-String -Pattern "^\s*'use strict';" | Select-Object -First 1).LineNumber
$tBeg = ($cons | Select-String -Pattern '^  \};$' | Select-Object -Last 1).LineNumber
$uBeg = ($user | Select-String -Pattern "^\s*'use strict';" | Select-Object -First 1).LineNumber
$uEnd = ($user | Select-String -Pattern '^\}\)\(\);' | Select-Object -Last 1).LineNumber
$out = @($cons[0..($hEnd - 1)]) + @($user[$uBeg..($uEnd - 2)]) + @($cons[($tBeg - 1)..($cons.Count - 1)])
[IO.File]::WriteAllText($salida, (($out -join "`n") + "`n"), (New-Object Text.UTF8Encoding($false)))
Write-Host ("pinbai-consola.js: {0} lineas" -f $out.Count)
