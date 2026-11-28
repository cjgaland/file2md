#!/bin/bash
# Genera las muestras PDF y DOCX ficticias a partir de tests/muestras/fuente/*.html
# Requiere Google Chrome y LibreOffice instalados en /Applications.
set -e
cd "$(dirname "$0")/muestras/fuente"
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SO="/Applications/LibreOffice.app/Contents/MacOS/soffice"
TMP="$(mktemp -d)"
"$CH" --headless=new --disable-gpu --user-data-dir="$TMP/perfil" --print-to-pdf="$PWD/../guia_sepsis_chrome.pdf" "file://$PWD/guia_sepsis.html"
"$CH" --headless=new --disable-gpu --user-data-dir="$TMP/perfil" --no-pdf-header-footer --print-to-pdf="$PWD/../articulo_dos_columnas.pdf" "file://$PWD/articulo_dos_columnas.html"
"$SO" --headless --convert-to "docx:MS Word 2007 XML" --outdir "$TMP" guia_sepsis_word.html >/dev/null
mv "$TMP/guia_sepsis_word.docx" ../guia_sepsis.docx
"$SO" --headless --convert-to pdf --outdir "$TMP" ../guia_sepsis.docx >/dev/null
mv "$TMP/guia_sepsis.pdf" ../guia_sepsis_word.pdf
cp ../guia_sepsis_chrome.pdf ../../../ejemplos/ejemplo_guia_sepsis.pdf
rm -rf "$TMP"
echo "Muestras PDF y DOCX regeneradas."
