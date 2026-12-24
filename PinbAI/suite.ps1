# Conexion de PinbAI con la web (Suite Adanoter): panel en vivo. La usa PinbAI.ps1. Apagada hasta que se conecta el PC
# con "PinbAI - Conectar con la web.bat". Contrato: docs/integracion-homepage.md (version 1).
#   - Solo habla con la direccion guardada en aprendizaje\suite.json, por HTTPS (HTTP solo hacia este mismo PC).
#   - La clave se guarda cifrada por Windows (DPAPI): solo la puede leer este usuario en este PC. Nunca se escribe en el
#     registro.
#   - Si la web falla, el entrenamiento sigue igual y se reintenta a los 30 s.
$suiteArchivo = Join-Path $datos 'suite.json'
$suiteUrl = ''; $suiteClave = $null
$suiteDesde = $null     # fecha de la ultima partida que tiene la web (la dice ella); $null = aun no se sabe
$suiteNum = @{}         # numero de cada ventana: id -> 1, 2, 3...
$suiteRes = @{}         # resultados de ordenes por contar a la web: numero de ventana -> lista
$suiteProx = Get-Date   # no enviar antes de esta hora
$suiteAviso = ''        # ultimo aviso escrito (para no repetirlo cada 3 s)

function Test-SuiteUrl([string]$u) {
  $x = $null
  if (-not [Uri]::TryCreate($u, [UriKind]::Absolute, [ref]$x)) { return $false }
  return $x.Scheme -eq 'https' -or ($x.Scheme -eq 'http' -and $x.IsLoopback)
}

# pregunta la direccion y la clave (oculta al escribirla) y las guarda
function Set-Suite {
  Write-Host 'Conectar este PC con la web de la Suite Adanoter' -ForegroundColor Cyan
  Write-Host 'La clave la da la web al crear el equipo. Enter sin escribir la clave = desconectar este PC.'
  $u = Read-Host 'Direccion de la web (Enter = http://127.0.0.1:8001)'
  if (-not $u) { $u = 'http://127.0.0.1:8001' }
  $u = $u.Trim().TrimEnd('/')
  if (-not (Test-SuiteUrl $u)) { throw 'La direccion tiene que empezar por https://' }
  $c = Read-Host 'Clave de conexion' -AsSecureString
  Save-Suite $u $c
  Write-Host $(if ($c.Length) { 'Guardado. Al abrir Jugar o Entrenar, este PC se conectara con la web.' } else { 'Este PC queda desconectado de la web.' }) -ForegroundColor Green
}
function Save-Suite([string]$u, [Security.SecureString]$c) {
  $o = @{ url = $u; clave = $(if ($c.Length) { ConvertFrom-SecureString $c } else { '' }) }
  [IO.File]::WriteAllText($suiteArchivo, ($o | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
}

# lee la conexion guardada; $true si este PC esta conectado
function Open-Suite {
  if (-not (Test-Path $suiteArchivo)) { return $false }
  try {
    $o = [IO.File]::ReadAllText($suiteArchivo) | ConvertFrom-Json
    if (-not $o.clave) { return $false }
    if (-not (Test-SuiteUrl $o.url)) { throw 'direccion no valida' }
    $script:suiteClave = (New-Object Net.NetworkCredential('', (ConvertTo-SecureString $o.clave))).Password
    $script:suiteUrl = $o.url
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Log-Vig "Conexion con la web: $($o.url)" 'Cyan'
    return $true
  } catch { Log-Vig "La conexion guardada con la web no sirve ($_). Vuelve a conectar el PC." 'Red'; return $false }
}

function Write-Suite([string]$texto, [string]$color = 'Yellow') {
  if ($texto -ne $script:suiteAviso) { $script:suiteAviso = $texto; Log-Vig $texto $color }
}

# ejecuta algo en el bot de una ventana (a = __api) y devuelve su resultado como texto JSON; $null si no hay bot
function Invoke-Bot($p, [string]$js) {
  $e = "(() => { try { const a = document.getElementById('game-frame').contentWindow.__api; return a && a.remote ? JSON.stringify($js) : null; } catch (e) { return null; } })()"
  return (Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = $e; returnByValue = $true } 5000).result.result.value
}

# una vuelta: cada ventana cuenta su estado y recoge sus ordenes. Todas comparten el historial, asi que las partidas las
# manda solo la primera, como mucho 2000 por envio (la web admite 2,5 MB); el resto sale en las vueltas siguientes.
function Send-Suite {
  if ((Get-Date) -lt $script:suiteProx) { return }
  $ps = @(Get-Paginas)
  foreach ($id in @($suiteNum.Keys)) { if (@($ps | ForEach-Object { $_.id }) -notcontains $id) { $suiteNum.Remove($id) } }
  foreach ($p in $ps) { # la ventana relanzada ocupa el numero que quedo libre
    if (-not $suiteNum[$p.id]) { $k = 1; while ($suiteNum.Values -contains $k) { $k++ }; $suiteNum[$p.id] = $k }
  }
  $historial = $true
  foreach ($p in @($ps | Sort-Object { $suiteNum[$_.id] })) {
    $n = $suiteNum[$p.id]
    if ($n -gt 20) { break } # la web admite 20 ventanas por PC
    try {
      $desde = if ($historial -and $null -ne $script:suiteDesde) { $script:suiteDesde } else { '9999' } # 9999 = sin partidas
      $estado = Invoke-Bot $p "(r => { r.games = r.games.slice(0, 2000); return r; })(a.remote($($desde | ConvertTo-Json)))"
    } catch { continue } # ventana colgada: es cosa del vigilante
    if (-not $estado) { continue }
    $res = ConvertTo-Json @($suiteRes[$n] | Where-Object { $_ }) -Compress
    $cuerpo = [Text.Encoding]::UTF8.GetBytes("{`"ventana`":$n,`"resultados`":$res,`"estado`":$estado}")
    try {
      $r = Invoke-RestMethod "$suiteUrl/pinbai/api/estado/" -Method Post -Body $cuerpo -ContentType 'application/json; charset=utf-8' -Headers @{ Authorization = "Bearer $suiteClave" } -TimeoutSec 10 -MaximumRedirection 0
      if ($null -eq $r.desde) { throw 'respuesta desconocida' }
    } catch {
      $cod = 0; try { $cod = [int]$_.Exception.Response.StatusCode } catch { }
      if ($cod -eq 429) { continue }
      if ($cod -eq 401 -or $cod -eq 403) {
        Write-Suite 'La web no acepta la clave de este PC (anulada o sin permiso). Vuelve a conectar el PC y abre PinbAI otra vez.' 'Red'
        $script:suiteProx = [DateTime]::MaxValue; return
      }
      Write-Suite "La web no contesta: se sigue entrenando y se reintenta cada 30 s ($($_.Exception.Message))"
      $script:suiteProx = (Get-Date).AddSeconds(30); return
    }
    Write-Suite 'Conectado con la web' 'Green'
    $script:suiteDesde = [string]$r.desde
    $historial = $false
    $suiteRes[$n] = @(foreach ($o in $r.ordenes) {
      $x = $null
      try { $x = Invoke-Bot $p "a.command($(ConvertTo-Json $o.orden -Compress))" | ConvertFrom-Json } catch { }
      Log-Vig "Orden de la web para la ventana ${n}: $(ConvertTo-Json $o.orden -Compress) -> $(if ($x.ok) { 'hecha' } else { "no: $($x.error)" })" 'Cyan'
      @{ id = [long]$o.id; ok = [bool]$x.ok; error = $(if ($x) { [string]$x.error } else { 'el bot no contesta' }) }
    })
  }
}
