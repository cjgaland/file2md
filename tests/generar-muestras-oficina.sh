#!/bin/bash
# Genera las muestras de oficina de tests/muestras/ (doc, rtf, odt, xlsx, ods, pptx).
# Requiere macOS (textutil), LibreOffice y python3 del sistema. Uso: bash tests/generar-muestras-oficina.sh
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"
M="$AQUI/muestras"; F="$M/fuente"
SOFFICE=/Applications/LibreOffice.app/Contents/MacOS/soffice
mkdir -p "$M"

for fmt in doc rtf odt; do
  /usr/bin/textutil -convert "$fmt" "$F/protocolo.html" -output "$M/protocolo.$fmt"
done

# Hojas de cálculo: CSV ficticio -> xlsx y ods con LibreOffice
"$SOFFICE" --headless --convert-to xlsx --outdir "$M" "$F/actividad.csv" >/dev/null 2>&1
"$SOFFICE" --headless --convert-to xls --outdir "$M" "$F/actividad.csv" >/dev/null 2>&1  # .xls antiguo: prueba de error en doc.js
"$SOFFICE" --headless --convert-to ods --outdir "$M" "$F/actividad.csv" >/dev/null 2>&1

# PowerPoint mínimo construido a mano
python3 -I "$AQUI/generar-pptx.py" "$M/sesion_clinica.pptx"
# .doc sintéticos (campos, tablas, UTF-16) y contenedor «cifrado»
python3 -I "$AQUI/generar-doc-sintetico.py" "$M"
echo "Muestras generadas en $M"
