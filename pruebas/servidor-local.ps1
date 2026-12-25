# Sirve la carpeta PinbAI\ del proyecto en http://127.0.0.1:8767/ (solo este PC), para probar el bot sin subirlo.
# Solo entrega archivos .js. En la consola de la pagina del juego (online-pinball.com):
#   (0,eval)(await (await fetch('http://127.0.0.1:8767/pinbai-consola.js?'+Date.now())).text())
# Ejecutar:  powershell -ExecutionPolicy Bypass -File pruebas\servidor-local.ps1     (Ctrl+C para parar)
$root = Join-Path (Split-Path $PSScriptRoot -Parent) 'PinbAI'
$l = [System.Net.HttpListener]::new()
$l.Prefixes.Add('http://127.0.0.1:8767/')
$l.Start()
Write-Host "Sirviendo $root en http://127.0.0.1:8767/"
while ($l.IsListening) {
  $ctx = $l.GetContext()
  $name = [System.IO.Path]::GetFileName($ctx.Request.Url.LocalPath)
  $file = Join-Path $root $name
  $res = $ctx.Response
  $res.Headers.Add('Cache-Control', 'no-store')
  $res.Headers.Add('Access-Control-Allow-Origin', '*')
  $res.Headers.Add('Access-Control-Allow-Private-Network', 'true')
  if ($name -like '*.js' -and (Test-Path $file)) {
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $res.ContentType = 'text/javascript; charset=utf-8'
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
  } else { $res.StatusCode = 404 }
  $res.Close()
}
