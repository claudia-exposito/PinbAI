# PinbAI: abre el juego en Chrome (o Edge) con un perfil propio y pone el bot a jugar, sin pegar nada en la consola.
#   PinbAI.ps1                        una ventana, juego normal a 2x
#   PinbAI.ps1 -Ventanas 3 -Rapido    3 ventanas en simulacion rapida, aprendiendo juntas (aprendizaje compartido)
#   PinbAI.ps1 -Ventanas 11 -Rapido   11 ventanas: 9 jugando en cuadricula y, a la derecha, 2 que juegan y muestran el panel
#                                     (puntuacion por partida y Top 50). Con -Rapido se abren silenciadas.
#   PinbAI.ps1 -Reiniciar ...         empezar de cero: cierra el navegador de PinbAI, manda el aprendizaje actual a la
#                                     papelera de reciclaje y el bot arranca sin aprendizaje (conserva estilo y pesos)
#   PinbAI.ps1 -Conectar              conectar este PC con la web (Suite Adanoter); ver suite.ps1
# El navegador se abre con un perfil propio (%LOCALAPPDATA%\PinbAI\navegador): su aprendizaje no se mezcla con el de tu
# navegador normal. Lo aprendido se guarda en la carpeta aprendizaje\ (aprendizaje.json, cada 5 minutos). La primera
# vez, sin ese archivo, el bot empieza de cero.
param([int]$Ventanas = 1, [switch]$Rapido, [switch]$Reiniciar, [double]$VigMin = 10, [switch]$Conectar) # VigMin: minutos entre revisiones del vigilante
$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$datos = Join-Path $aqui 'aprendizaje'
New-Item -ItemType Directory -Force $datos | Out-Null
$haySuite = Test-Path (Join-Path $aqui 'suite.ps1')
if ($haySuite) { . (Join-Path $aqui 'suite.ps1') } # conexion con la web, apagada de serie
if ($Conectar) { try { Set-Suite } catch { Write-Host "Error: $_" -ForegroundColor Red }; Read-Host 'Pulsa Enter para cerrar'; exit }
# registro de lo que pasa (para ver por que falla, si falla)
try { Start-Transcript -Path (Join-Path $datos 'registro.txt') -Force | Out-Null } catch { }
# las conexiones al navegador no deben pasar por el proxy de Windows
[System.Net.WebRequest]::DefaultWebProxy = New-Object System.Net.WebProxy
trap { Write-Host "Error: $_" -ForegroundColor Red; try { Stop-Transcript | Out-Null } catch { }; Read-Host 'Pulsa Enter para cerrar'; exit 1 }
$url = 'https://online-pinball.com/play/space-cadet-pinball/'
$puerto = 9333
$perfil = Join-Path $env:LOCALAPPDATA 'PinbAI\navegador'

function Salir([string]$texto) { Write-Host $texto -ForegroundColor Red; Read-Host 'Pulsa Enter para cerrar'; exit 1 }

$nav = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $nav) { Salir 'No encuentro Google Chrome ni Microsoft Edge.' }
$botFile = Join-Path $aqui 'pinbai-consola.js'
if (-not (Test-Path $botFile)) { Salir "Falta $botFile" }
$bot = [IO.File]::ReadAllText($botFile, [Text.Encoding]::UTF8)
$nucleos = [Environment]::ProcessorCount
if ($Ventanas -lt 1) { $Ventanas = 1 }
if ($Ventanas -gt $nucleos) { Write-Host "Aviso: $Ventanas ventanas con $nucleos procesadores; iran mas lentas cada una." -ForegroundColor Yellow }

# ---------- Chrome DevTools Protocol (una orden por conexion) ----------
$script:cdpId = 0
function Invoke-Cdp([string]$ws, [string]$method, $params = @{}, [int]$espera = 30000) {
  $ws = $ws -replace '//localhost:', '//127.0.0.1:' # localhost tarda ~2 s (prueba IPv6 primero)
  $c = New-Object System.Net.WebSockets.ClientWebSocket
  $c.Options.Proxy = $null
  $tok = [Threading.CancellationToken]::None
  if (-not $ws) { throw "${method}: la ventana no tiene conexion de control (quiza la usa otra herramienta)" }
  try { if (-not $c.ConnectAsync([Uri]$ws, $tok).Wait(10000)) { throw 'sin respuesta en 10 s' } } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; throw "$method ($ws): $($e.Message)" }
  $script:cdpId++; $id = $script:cdpId
  $msg = @{ id = $id; method = $method; params = $params } | ConvertTo-Json -Depth 10 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
  $c.SendAsync((New-Object 'ArraySegment[byte]' (, $bytes)), [Net.WebSockets.WebSocketMessageType]::Text, $true, $tok).Wait()
  $buf = New-Object byte[] 262144
  # si la pagina se cuelga no contesta nunca: a los 30 s se abandona (antes el lanzador se quedaba esperando y dejaba de guardar)
  while ($true) {
    $sb = New-Object Text.StringBuilder
    do {
      $tk = $c.ReceiveAsync((New-Object 'ArraySegment[byte]' (, $buf)), $tok)
      if (-not $tk.Wait($espera)) { try { $c.Abort() } catch { }; throw "${method}: la pagina no contesta ($([int]($espera / 1000)) s)" }
      $r = $tk.Result
      [void]$sb.Append([Text.Encoding]::UTF8.GetString($buf, 0, $r.Count))
    } while (-not $r.EndOfMessage)
    $o = $sb.ToString() | ConvertFrom-Json
    if ($o.id -eq $id) { break }
  }
  try { $c.CloseAsync([Net.WebSockets.WebSocketCloseStatus]::NormalClosure, '', $tok).Wait() } catch { }
  return $o
}
# consultas al puerto de control: 127.0.0.1 directo (sin proxy) y hasta 8 s, porque con el juego en marcha el
# navegador a veces tarda en contestar (con 2 s el lanzador creia que estaba cerrado y abria otra ventana)
function Get-Json([string]$ruta) {
  $rq = [Net.HttpWebRequest]::Create("http://127.0.0.1:$puerto$ruta"); $rq.Proxy = $null; $rq.Timeout = 8000
  $rs = $rq.GetResponse(); try { $o = (New-Object IO.StreamReader($rs.GetResponseStream())).ReadToEnd() | ConvertFrom-Json } finally { $rs.Close() }
  foreach ($x in $o) { $x } # PowerShell 5.1 devuelve una lista JSON como un solo objeto: se separa elemento a elemento
}
function Get-Paginas { @(Get-Json '/json/list' | Where-Object { $_.type -eq 'page' -and $_.url -like 'https://online-pinball.com/play/space-cadet-pinball*' }) }
function Test-Puerto { try { Get-Json '/json/version' | Out-Null; $true } catch { $false } }
function Test-Abierto { [bool](Get-CimInstance Win32_Process -Filter "Name='msedge.exe' or Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$perfil*" }) }

# ---------- empezar de cero ----------
# El navegador se cierra primero (sus ventanas volverian a guardar lo aprendido) y el archivo de aprendizaje va a la
# papelera de reciclaje (se puede recuperar de ahi).
$archivo = Join-Path $datos 'aprendizaje.json'
if ($Reiniciar) {
  if (Test-Puerto) { try { Invoke-Cdp (Get-Json '/json/version').webSocketDebuggerUrl 'Browser.close' | Out-Null } catch { } }
  for ($i = 0; $i -lt 30 -and (Test-Abierto); $i++) { Start-Sleep -Milliseconds 500 }
  if (Test-Abierto) { Salir 'No he podido cerrar el navegador de PinbAI. Cierra sus ventanas y vuelve a probar.' }
  if (Test-Path $archivo) {
    Add-Type -AssemblyName Microsoft.VisualBasic
    [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($archivo, 'OnlyErrorDialogs', 'SendToRecycleBin')
    Write-Host 'Empezando de cero. El aprendizaje anterior esta en la papelera de reciclaje.' -ForegroundColor Yellow
  } else { Write-Host 'Empezando de cero.' -ForegroundColor Yellow }
}

# ---------- abrir el navegador ----------
# sin estas opciones el navegador frena las ventanas tapadas o minimizadas y el juego va a 2 fotogramas por segundo
function Abrir-Navegador {
  $argumentos = @("--remote-debugging-port=$puerto", "--user-data-dir=`"$perfil`"", '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling', '--disable-hang-monitor',
    '--new-window', $url)
  if ($Rapido) { $argumentos = @('--mute-audio') + $argumentos } # entrenando, sin sonido (todas las ventanas)
  Start-Process -FilePath $nav -ArgumentList $argumentos
  $ok = $false
  for ($i = 0; $i -lt 60 -and -not $ok; $i++) { Start-Sleep -Milliseconds 500; $ok = Test-Puerto }
  return $ok
}
$antes = @()
$listo = Test-Puerto
if (-not $listo -and (Test-Abierto)) { # ya esta abierto: esperar a que conteste, no abrir otro
  for ($i = 0; $i -lt 10 -and -not $listo; $i++) { Start-Sleep -Seconds 1; $listo = Test-Puerto }
  if (-not $listo) { Salir 'El navegador de PinbAI esta abierto pero no contesta. Cierra sus ventanas y vuelve a probar.' }
}
if ($listo) { $antes = @(Get-Paginas | ForEach-Object { $_.id }) }
else { if (-not (Abrir-Navegador)) { Salir 'El navegador no ha abierto el puerto de control. Cierra las ventanas de PinbAI y vuelve a probar.' } }
$browserWs = (Get-Json '/json/version').webSocketDebuggerUrl

# ventanas del juego: se reutilizan las que ya esten abiertas en este perfil y se crean las que falten
$nuevas = @(Get-Paginas)
for ($i = 0; $i -lt 30 -and $nuevas.Count -eq 0; $i++) { Start-Sleep -Milliseconds 500; $nuevas = @(Get-Paginas) }
while ($nuevas.Count -lt $Ventanas) {
  $t = Invoke-Cdp $browserWs 'Target.createTarget' @{ url = $url; newWindow = $true }
  Start-Sleep -Milliseconds 300
  $nuevas += @(Get-Paginas | Where-Object { $_.id -eq $t.result.targetId })
}
# si hay mas ventanas del juego que las pedidas (de lanzamientos anteriores), se cierran las que sobran
if ($nuevas.Count -gt $Ventanas) {
  foreach ($q in $nuevas[$Ventanas..($nuevas.Count - 1)]) { try { Get-Json "/json/close/$($q.id)" | Out-Null } catch { } }
  $nuevas = @($nuevas[0..($Ventanas - 1)])
}

# cerrar lo que no sea el juego en este perfil (Edge abre a veces su pagina de bienvenida en otra ventana)
foreach ($q in @(Get-Json '/json/list' | Where-Object { $_.type -eq 'page' -and $_.url -notlike 'https://online-pinball.com/*' })) {
  try { Get-Json "/json/close/$($q.id)" | Out-Null } catch { }
}

# colocar las ventanas: con 3 o mas, las 2 ultimas van a una columna a la derecha (mitad de alto cada una) y muestran
# el panel (arriba: puntuacion por partida y misiones; abajo: Top 50); las demas, en cuadricula a la izquierda. Con 11
# en una pantalla de 2560x1440: 9 en 3x3 de 640x464 y la columna de 640 de ancho. Las del panel tambien juegan.
$hueco = @{}; $vista = @{}
if ($Ventanas -gt 1) {
  Add-Type -AssemblyName System.Windows.Forms
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $pan = if ($Ventanas -ge 3) { 2 } else { 0 }
  $g = $Ventanas - $pan
  $cols = [math]::Ceiling([math]::Sqrt($g)); $filas = [math]::Ceiling($g / $cols)
  $an = [int]($area.Width / ($cols + [math]::Sign($pan))); $al = [int]($area.Height / $filas)
  for ($i = 0; $i -lt $nuevas.Count; $i++) {
    try {
      $wnd = Invoke-Cdp $browserWs 'Browser.getWindowForTarget' @{ targetId = $nuevas[$i].id }
      if ($i -lt $g) { $b = @{ left = $area.Left + ($i % $cols) * $an; top = $area.Top + [math]::Floor($i / $cols) * $al; width = $an; height = $al; windowState = 'normal' } }
      else {
        $k = $i - $g; $alP = [int]($area.Height / 2)
        $b = @{ left = $area.Left + $cols * $an; top = $area.Top + $k * $alP; width = $area.Width - $cols * $an; height = $alP; windowState = 'normal' }
        $vista[$nuevas[$i].id] = if ($k -eq 0) { 'juego' } else { 'scores' }
      }
      $hueco[$nuevas[$i].id] = $b # el vigilante pone ahi la ventana que relance
      Invoke-Cdp $browserWs 'Browser.setWindowBounds' @{ windowId = $wnd.result.windowId; bounds = $b } | Out-Null
    } catch { }
  }
}

# ---------- poner el bot en cada ventana ----------
# El aprendizaje vive en aprendizaje\aprendizaje.json (lo guarda este lanzador cada 5 minutos mientras se juega).
# Al empezar se carga en el navegador salvo que el navegador tenga uno con mas tiempo jugado (por ejemplo, si se cerro
# el juego entre dos guardados). Sin archivo, el bot empieza de cero (nunca copia otro aprendizaje).
$fuente = if (Test-Path $archivo) { $archivo } else { $null }
$semilla = "localStorage.removeItem('pinbai_local_v1');" # copia de la version local, que el bot usaria para empezar
if ($Reiniciar) {
  # sin aprendizaje en el navegador (tampoco la copia de la version local, que el bot usaria para empezar), pero se
  # conservan los ajustes: estilo de juego y pesos de la puntuacion (pestana Pesos), que no son aprendizaje
  $semilla = "(() => { const K = 'pinbai_sim_v1'; let cfg; try { cfg = JSON.parse(localStorage.getItem(K)).cfg; } catch (e) { } localStorage.removeItem('pinbai_local_v1'); localStorage.setItem(K, JSON.stringify({ games: [], bs: {}, hits: {}, acc: {}, cfg: cfg || { style: 'objetivos' }, resetAt: new Date().toISOString() })); })();"
  Write-Host 'Aprendizaje de partida: ninguno (de cero; se conservan el estilo y los pesos)'
} elseif ($fuente) {
  $json = [IO.File]::ReadAllText($fuente, [Text.Encoding]::UTF8)
  $lit = $json | ConvertTo-Json -Compress   # el JSON como cadena de JavaScript
  # se carga si el navegador no tiene aprendizaje, o si el del archivo no es anterior a un reinicio hecho en el panel
  # (resetAt) y tiene mas tiempo jugado
  $semilla += "(() => { const K = 'pinbai_sim_v1', f = $lit, cur = localStorage.getItem(K); const P = s => { try { return JSON.parse(s); } catch (e) { return {}; } }; const a = P(cur), b = P(f), ms = o => (o.tot && o.tot.playMs) || 0; if (!cur || ((b.resetAt || '') >= (a.resetAt || '') && ms(a) <= ms(b))) localStorage.setItem(K, f); })();"
  Write-Host 'Aprendizaje de partida: aprendizaje\aprendizaje.json'
} else { Write-Host 'Aprendizaje de partida: ninguno (el bot empieza de cero)' }
# Todas las partidas del historial pasan al bot de la primera ventana (las guarda en la base de datos del navegador,
# sin limite; el panel solo muestra las posteriores al ultimo reinicio). Una linea rota se salta.
$histArch = Join-Path $datos 'historial-partidas.jsonl'
if (Test-Path $histArch) {
  $histLit = [IO.File]::ReadAllText($histArch, [Text.Encoding]::UTF8) | ConvertTo-Json -Compress
  $semilla += "`nwindow.__pinbaiHist = (s => s.split('\n').map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean))($histLit);"
}
# rest =ms de pausa tras cada tanda de fotogramas en simulacion rapida (4 = cada ventana usa ~75 % de un procesador)
$auto = if ($Rapido) { "window.__pinbaiAuto = { fast: true, speed: 2, rest: 4 };" } else { "window.__pinbaiAuto = { speed: 2 };" }
# pone el bot en una ventana del juego (espera a que cargue); conSemilla = tambien el aprendizaje de arranque
function Poner-Bot($p, [bool]$conSemilla) {
  for ($i = 0; $i -lt 60; $i++) {
    try {
      $r = Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = "document.readyState === 'complete' && !!document.getElementById('game-frame')"; returnByValue = $true } 10000
      if ($r.result.result.value -eq $true) { break }
    } catch { }
    Start-Sleep -Milliseconds 500
  }
  $expr = $auto + "`n" + $(if ($conSemilla) { $semilla } else { '' }) + "`n" + $bot
  Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = $expr; awaitPromise = $false } | Out-Null
  # una ventana que ya tenia el bot no carga otro: se pone en el modo pedido. Con -Rapido, simulacion rapida; sin el
  # ("Jugar"), juego normal a 2x (antes una ventana que venia de entrenar seguia en simulacion rapida: el juego se
  # veia a saltos, a 5 imagenes por segundo, y la velocidad del panel cambiaba sin parar)
  $modo = if ($Rapido) { "if (!w.__TB.on) w.__api.setFast(true);" } else { "if (w.__TB.on) w.__api.setFast(false); w.__api.setSpeed(2);" }
  Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = "(() => { try { const w = document.getElementById('game-frame').contentWindow; if (w.__api && w.__TB) { $modo } } catch (e) { } })()" } | Out-Null
  # entrenando: sin sonido. Ademas de abrir el navegador silenciado (--mute-audio, que no sirve si ya estaba abierto),
  # se suspende el audio del juego y se le impide volver a sonar (lo intenta cada 0,5 s durante 1 min hasta que existe)
  if ($Rapido) { Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = "(function m(k) { try { const w = document.getElementById('game-frame').contentWindow, S = w.Module && w.Module.SDL2, ac = S && S.audioContext; if (ac) { ac.resume = () => Promise.resolve(); ac.suspend(); return; } } catch (e) { } if (k < 120) setTimeout(() => m(k + 1), 500); })(0)" } | Out-Null }
  Poner-Vista $p
}
# ventanas del panel: abre la pestana del panel (juego = puntuacion por partida, scores = Top 50) y baja hasta ese cuadro
# (lo intenta cada segundo durante 1 min, hasta que el panel existe)
function Poner-Vista($p) {
  $v = $vista[$p.id]; if (-not $v) { return }
  $h = if ($v -eq 'juego') { 'Medir sobre' } else { 'Top 50' }
  $js = "(function m(k) { const r = document.getElementById('pinbai'), t = r && r.querySelector('[data-tab=$v]'); if (t) { if (!t.classList.contains('sel') && !t.classList.contains('on')) t.click(); setTimeout(() => { const e = [...r.querySelectorAll('h4, .row')].find(x => x.textContent.indexOf('$h') >= 0); if (e) e.scrollIntoView({ block: 'start' }); else if (k < 60) setTimeout(() => m(k + 1), 1000); }, 400); return; } if (k < 60) setTimeout(() => m(k + 1), 1000); })(0)"
  try { Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = $js } | Out-Null } catch { }
}
$n = 0
foreach ($p in $nuevas) {
  $n++
  try {
    Poner-Bot $p ($n -eq 1)
    Write-Host "Ventana $n de $($nuevas.Count): bot cargado$(if ($Rapido) { ' (simulacion rapida en unos segundos)' })" -ForegroundColor Green
  } catch { Write-Host "Ventana $n de $($nuevas.Count): no se pudo cargar el bot: $_" -ForegroundColor Red }
  if ($n -eq 1 -and $nuevas.Count -gt 1) { Start-Sleep -Seconds 4 } # la primera crea el aprendizaje compartido
}
# segunda pasada de la colocacion: al abrir el navegador de cero, Chrome termina de mostrar las ventanas nuevas despues
# de colocarlas y las deja en cascada (visto el 17 dic); con los bots ya cargados se vuelven a poner en su hueco
foreach ($q in $nuevas) {
  $b = $hueco[$q.id]; if (-not $b) { continue }
  try { $wnd = Invoke-Cdp $browserWs 'Browser.getWindowForTarget' @{ targetId = $q.id }; Invoke-Cdp $browserWs 'Browser.setWindowBounds' @{ windowId = $wnd.result.windowId; bounds = $b } | Out-Null } catch { }
}
# ---------- guardar el aprendizaje mientras se juega ----------
# Cada minuto se lee el aprendizaje compartido del navegador y se escribe en aprendizaje\aprendizaje.json (primero en un
# archivo temporal y luego se sustituye, para no dejar nunca un archivo a medias). Cada 15 minutos se guarda ademas una
# copia con la hora en aprendizaje\copias (se conservan las 16 ultimas = 4 horas; las mas viejas van a la papelera).
# Cada partida nueva se anade a aprendizaje\historial-partidas.jsonl (una linea por partida, nunca se borra: el
# navegador solo guarda las ultimas 3000). Termina sola cuando se cierran todas las ventanas del juego.
$copias = Join-Path $datos 'copias'
$historial = Join-Path $datos 'historial-partidas.jsonl'
$ultT = ''
if (Test-Path $historial) { try { $ultT = ((Get-Content $historial -Tail 1 -Encoding UTF8) | ConvertFrom-Json).t } catch { } }
function Save-Aprendizaje([bool]$copia) {
  $p = @(Get-Paginas)[0]; if (-not $p) { return $false }
  $r = Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = "localStorage.getItem('pinbai_sim_v1')"; returnByValue = $true }
  $txt = $r.result.result.value
  if (-not $txt -or $txt.Length -lt 100) { return $true }
  $tmp = "$archivo.tmp"
  [IO.File]::WriteAllText($tmp, $txt, (New-Object Text.UTF8Encoding($false)))
  Move-Item $tmp $archivo -Force
  if ($copia) {
    New-Item -ItemType Directory -Force $copias | Out-Null
    Copy-Item $archivo (Join-Path $copias ("aprendizaje-" + (Get-Date -Format 'yyyy-MM-dd_HHmm') + ".json")) -Force
    $viejas = @(Get-ChildItem $copias -Filter 'aprendizaje-*.json' | Sort-Object Name -Descending | Select-Object -Skip 16)
    if ($viejas.Count) { Add-Type -AssemblyName Microsoft.VisualBasic; foreach ($v in $viejas) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($v.FullName, 'OnlyErrorDialogs', 'SendToRecycleBin') } }
  }
  # partidas nuevas desde la ultima guardada en el historial (el navegador las da ya filtradas)
  $lit = $ultT | ConvertTo-Json
  $r2 = Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = "(() => { try { const g = JSON.parse(localStorage.getItem('pinbai_sim_v1')).games || []; return JSON.stringify(g.filter(x => (x.t || '') > $lit)); } catch (e) { return '[]'; } })()"; returnByValue = $true }
  $nuevasP = @(); try { $nuevasP = @(foreach ($x in ($r2.result.result.value | ConvertFrom-Json)) { $x }) } catch { }
  if ($nuevasP.Count) {
    $lineas = $nuevasP | ForEach-Object { $_ | ConvertTo-Json -Compress -Depth 5 }
    [IO.File]::AppendAllLines($historial, [string[]]$lineas, (New-Object Text.UTF8Encoding($false)))
    $script:ultT = ($nuevasP | ForEach-Object { $_.t } | Sort-Object | Select-Object -Last 1)
  }
  return $true
}
Write-Host ''
Write-Host 'Guardando el aprendizaje cada minuto en aprendizaje\aprendizaje.json (copia cada 15 min en aprendizaje\copias).' -ForegroundColor Cyan
Write-Host 'Deja esta ventana abierta (puedes minimizarla). Se cierra sola al cerrar el juego.' -ForegroundColor Cyan
# ---------- vigilante ----------
# Cada 10 minutos mira cada ventana del juego:
#   - si no contesta, lo vuelve a mirar a los 30 s; si sigue sin contestar, la cierra y abre otra con el bot en su sitio;
#   - si contesta pero la partida no ha avanzado nada desde la revision anterior (mismos puntos, misma bola, ninguna
#     partida nueva), igual. Antes se miraban los fotogramas, que en simulacion rapida siguen corriendo aunque la
#     partida este parada esperando el lanzamiento (6 dic: 8 de 9 ventanas paradas en "Awaiting Deployment" sin relanzar);
#   - si se ha quedado sin bot (la pagina se recargo sola), lo confirma a los 30 s y se lo vuelve a poner.
# Si es el navegador entero el que no contesta durante 2 minutos (pero sigue abierto), lo cierra a la fuerza y lo abre
# de nuevo con todas las ventanas. Lo aprendido no se pierde: esta en el navegador (cada 5 s) y en los archivos.
# Todo lo que hace queda en aprendizaje\vigilante.log, con un resumen del estado de cada ventana en cada revision.
$cadaVig = $VigMin # minutos entre revisiones (10 por defecto)
$logVig = Join-Path $datos 'vigilante.log'
function Log-Vig([string]$texto, [string]$color = 'Yellow') {
  $l = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $texto"
  Write-Host "  $l" -ForegroundColor $color
  try { [IO.File]::AppendAllText($logVig, "$l`r`n", (New-Object Text.UTF8Encoding($false))) } catch { }
}
$salud = "(() => { try { const w = document.getElementById('game-frame').contentWindow, a = w.__api; return JSON.stringify({ bot: !!a, on: a ? w.__bot.on : null, prog: a ? a.score() + '|' + a.ballNo() + '|' + (w.__bot.restarts || 0) : '', fin: a ? (w.__bot.restartFails || 0) : 0, sc: a ? a.score() : 0, bola: a ? a.ballNo() : 0, fast: !!(w.__TB && w.__TB.on), fps: (w.__TB && w.__TB.fps) || 0, mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, msg: a ? String(w.__bot.msg || '').slice(0, 40) : '', err: w.__err ? String(w.__err).slice(0, 80) : '' }); } catch (e) { return JSON.stringify({ fallo: String(e).slice(0, 80) }); } })()"
$est = @{}          # por ventana: progreso, desde cuando no avanza, fallos seguidos, sin bot seguidos
$navMal = 0         # comprobaciones seguidas con el navegador sin contestar
$proxVig = (Get-Date).AddMinutes($cadaVig)
$relanzadoT = $null # cuando relanzo el vigilante una ventana por ultima vez
function Relanzar-Ventana($p, [string]$motivo) {
  Log-Vig "Ventana $($p.id.Substring(0,6)) relanzada: $motivo"
  $script:relanzadoT = Get-Date
  $b = $hueco[$p.id]
  # primero se abre la ventana nueva y despues se cierra la colgada: si era la unica, cerrarla antes cerraba el
  # navegador entero (visto en la prueba del 6 dic)
  try {
    $bw = (Get-Json '/json/version').webSocketDebuggerUrl
    $t = Invoke-Cdp $bw 'Target.createTarget' @{ url = $url; newWindow = $true }
    Start-Sleep -Seconds 1
    $np = @(Get-Paginas | Where-Object { $_.id -eq $t.result.targetId })[0]
    if (-not $np) { throw 'la ventana nueva no aparece' }
    try { Get-Json "/json/close/$($p.id)" | Out-Null } catch { }
    $v = $vista[$p.id]; $est.Remove($p.id); $hueco.Remove($p.id); $vista.Remove($p.id)
    if ($v) { $vista[$np.id] = $v }
    if ($b) { try { $wnd = Invoke-Cdp $bw 'Browser.getWindowForTarget' @{ targetId = $np.id }; Invoke-Cdp $bw 'Browser.setWindowBounds' @{ windowId = $wnd.result.windowId; bounds = $b } | Out-Null; $hueco[$np.id] = $b } catch { } }
    Poner-Bot $np $false
    Log-Vig "  ventana nueva $($np.id.Substring(0,6)) con el bot: sigue entrenando" 'Green'
  } catch {
    Log-Vig "  no se pudo abrir la ventana nueva: $_" 'Red'
    try { Get-Json "/json/close/$($p.id)" | Out-Null } catch { } # la colgada se cierra igualmente
  }
}
function Relanzar-Navegador {
  Log-Vig 'El navegador no contesta desde hace 2 minutos: se cierra a la fuerza y se abre de nuevo'
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe' or Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$perfil*" } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch { } }
  Start-Sleep -Seconds 3
  if (-not (Abrir-Navegador)) { Log-Vig '  el navegador no vuelve a abrir' 'Red'; return }
  $ps = @(); for ($i = 0; $i -lt 30 -and $ps.Count -eq 0; $i++) { Start-Sleep -Milliseconds 500; $ps = @(Get-Paginas) }
  $bw = (Get-Json '/json/version').webSocketDebuggerUrl
  while ($ps.Count -lt $Ventanas) { $t = Invoke-Cdp $bw 'Target.createTarget' @{ url = $url; newWindow = $true }; Start-Sleep -Milliseconds 500; $ps += @(Get-Paginas | Where-Object { $_.id -eq $t.result.targetId }) }
  # los huecos en el orden de la pantalla (las del panel, a la derecha, al final) y cada vista con su hueco
  $script:est = @{}; $ids = @($hueco.Keys | Sort-Object { $hueco[$_].left }, { $hueco[$_].top }); $huecos = @($ids | ForEach-Object { $hueco[$_] }); $vistas = @($ids | ForEach-Object { $vista[$_] }); $script:hueco = @{}; $script:vista = @{}
  $k = 0
  foreach ($p in $ps) {
    if ($k -lt $huecos.Count) { try { $wnd = Invoke-Cdp $bw 'Browser.getWindowForTarget' @{ targetId = $p.id }; Invoke-Cdp $bw 'Browser.setWindowBounds' @{ windowId = $wnd.result.windowId; bounds = $huecos[$k] } | Out-Null; $hueco[$p.id] = $huecos[$k]; if ($vistas[$k]) { $vista[$p.id] = $vistas[$k] } } catch { } }
    try { Poner-Bot $p ($k -eq 0) } catch { Log-Vig "  ventana $($k + 1): no se pudo poner el bot: $_" 'Red' }
    if ($k -eq 0 -and $ps.Count -gt 1) { Start-Sleep -Seconds 4 }
    $k++
  }
  Log-Vig "  navegador abierto de nuevo con $($ps.Count) ventanas: sigue entrenando" 'Green'
}
# devuelve $true si algo quedo pendiente de confirmar (entonces la siguiente revision es a los 30 s)
function Vigilar {
  $ahora = Get-Date; $confirmar = $false
  foreach ($p in @(Get-Paginas)) {
    $e = $est[$p.id]; if (-not $e) { $e = @{ prog = -1; desde = $ahora; fallos = 0; sinBot = 0; ultimo = $null }; $est[$p.id] = $e }
    try {
      $r = Invoke-Cdp $p.webSocketDebuggerUrl 'Runtime.evaluate' @{ expression = $salud; returnByValue = $true } 10000
      $s = $r.result.result.value | ConvertFrom-Json
      $e.fallos = 0; $e.ultimo = $s
      if ($s.fallo -or -not $s.bot) { $e.sinBot++ } else { $e.sinBot = 0 }
      if ($e.sinBot -eq 1) { $confirmar = $true }
      # apagado a proposito (panel o web): no avanza y no esta colgado
      if ($s.on -eq $false) { $e.sc = $null; $e.desde = $ahora; continue }
      if ([string]$s.msg -match '^Fin de partida|Game Over|F2 Starts New Game') { $confirmar = $true }
      if ($e.sinBot -ge 2) {
        Log-Vig "Ventana $($p.id.Substring(0,6)) sin bot $(if ($s.fallo) { "($($s.fallo))" }): se le vuelve a poner"
        try { Poner-Bot $p $false } catch { Log-Vig "  no se pudo: $_" 'Red' }
        $e.sinBot = 0; $e.desde = $ahora; continue
      }
      # sin avance desde la revision anterior (al menos 9 min: no cuentan las confirmaciones a los 30 s)
      # 5.9.33: el progreso es de ESTA ventana (puntos, bola, reinicios). Antes incluia el numero de partidas, que se
      # comparte entre ventanas: con una sola ventana jugando, las demas parecian avanzar y 8 de 9 se quedaron 4 horas
      # paradas en "Fin de partida" (7 dic). En fin de partida se revisa cada 30 s.
      # 5.9.34: los PUNTOS de cada ventana. Jugando, los puntos cambian cada pocos segundos; los mismos puntos que en la
      # revision anterior (al menos 2 min despues) = ventana bloqueada (fin de partida sin reiniciar, bola atascada,
      # juego parado...): se relanza. Si son iguales antes de 2 min, se vuelve a mirar a los 30 s.
      if ($null -eq $e.sc -or $s.sc -ne $e.sc) { $e.sc = $s.sc; $e.scDesde = $ahora }
      else {
        $min = ($ahora - $e.scDesde).TotalMinutes
        if ($min -ge 2) { Relanzar-Ventana $p "bloqueada: los mismos puntos ($($s.sc)) desde hace $([int][Math]::Floor($min)) min (bola $($s.bola), mensaje '$($s.msg)'$(if ($s.fin) { ", reinicios fallidos $($s.fin)" })$(if ($s.err) { ", error del bot: $($s.err)" }))"; continue }
        $confirmar = $true
      }
      if ($s.prog -ne $e.prog) { $e.prog = $s.prog; $e.desde = $ahora }
      elseif (($ahora - $e.desde).TotalMinutes -ge 9) { Relanzar-Ventana $p "la partida no avanza desde hace $([int]($ahora - $e.desde).TotalMinutes) min (bola $($s.bola), puntos $($s.sc), mensaje '$($s.msg)'$(if ($s.err) { ", error del bot: $($s.err)" }))"; continue }
    } catch {
      $e.fallos++
      Log-Vig "Ventana $($p.id.Substring(0,6)) no contesta ($($e.fallos)/2): $_"
      if ($e.fallos -ge 2) { Relanzar-Ventana $p 'no contesta (colgada)' } else { $confirmar = $true }
    }
  }
  return $confirmar
}
$ultimo = $null; $proximo = (Get-Date).AddMinutes(1); $proxCopia = (Get-Date).AddMinutes(15)
Log-Vig "Vigilante en marcha ($Ventanas ventana(s)$(if ($Rapido) { ', simulacion rapida' }); revisa cada $cadaVig min)" 'Cyan'
$conSuite = $haySuite -and (Open-Suite)
while ($true) {
  if ($conSuite) { # 15 s en vueltas de 3: la web ve el juego casi en directo
    for ($v = 0; $v -lt 5; $v++) { try { Send-Suite } catch { Write-Suite "Conexion con la web: $_" }; Start-Sleep -Seconds 3 }
  } else { Start-Sleep -Seconds 15 }
  # el navegador: cerrado por ti = se termina; abierto pero sin contestar 2 minutos = se relanza
  if (-not (Test-Puerto)) {
    if (-not (Test-Abierto)) {
      # cerrado justo despues de que el vigilante relanzara una ventana = no lo cerraste tu: se abre de nuevo
      if ($relanzadoT -and ((Get-Date) - $relanzadoT).TotalSeconds -lt 120) { $relanzadoT = $null; Log-Vig 'El navegador se cerro al relanzar una ventana: se abre de nuevo'; Relanzar-Navegador; continue }
      Log-Vig 'Navegador cerrado: fin' 'Cyan'; break
    }
    $navMal++; Log-Vig "El navegador no contesta ($navMal/8)"
    if ($navMal -ge 8) { Relanzar-Navegador; $navMal = 0 }
    continue
  }
  $navMal = 0
  $cuantas = -1; try { $cuantas = @(Get-Paginas).Count } catch { } # (-1 = el navegador tardo en contestar: se mira en la siguiente vuelta)
  if ($cuantas -eq 0) { Log-Vig 'Ventanas del juego cerradas: fin' 'Cyan'; break }
  if ($cuantas -lt 0) { continue }
  if ((Get-Date) -ge $proxVig) {
    $conf = $false
    try { $conf = [bool](Vigilar) } catch { Log-Vig "El vigilante fallo en esta revision: $_" 'Red' }
    if ($conf) { $proxVig = (Get-Date).AddSeconds(30) }
    else {
      foreach ($kv in $est.GetEnumerator()) { $s = $kv.Value.ultimo; if ($s) { Log-Vig ("Estado {0}: bola {1}, puntos {2}, {3}{4}, memoria {5} MB, '{6}'" -f $kv.Key.Substring(0,6), $s.bola, $s.sc, $(if ($s.fast) { "rapido " } else { 'normal' }), $(if ($s.fast) { "$($s.fps) fps" } else { '' }), $s.mem, $s.msg) 'DarkGray' } }
      $proxVig = (Get-Date).AddMinutes($cadaVig)
    }
  }
  if ((Get-Date) -lt $proximo) { continue }
  $copia = (Get-Date) -ge $proxCopia
  try { if (Save-Aprendizaje $copia) { $ultimo = Get-Date; Write-Host "  guardado $($ultimo.ToString('HH:mm'))$(if ($copia) { ' + copia' })"; if ($copia) { $proxCopia = (Get-Date).AddMinutes(15) } } }
  catch { Write-Host "  no se pudo guardar: $_" -ForegroundColor Yellow }
  $proximo = (Get-Date).AddMinutes(1)
}
Write-Host "Juego cerrado. Ultimo guardado: $(if ($ultimo) { $ultimo.ToString('HH:mm:ss') } else { 'ninguno' })"
try { Stop-Transcript | Out-Null } catch { }
Start-Sleep -Seconds 4
