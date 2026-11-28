# Construye un .pptx mínimo (sesión clínica ficticia). Uso: python3 generar-pptx.py salida.pptx
import sys, zipfile
NS = ('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"')

def sp(id, nombre, tipo, parrafos, x=0, y=0):
    ph = f'<p:ph type="{tipo}"/>' if tipo else ''
    ps = ''.join(f'<a:p><a:pPr lvl="{l}"/><a:r><a:t>{t}</a:t></a:r></a:p>' for l, t in parrafos)
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{id}" name="{nombre}"/><p:cNvSpPr/><p:nvPr>{ph}</p:nvPr></p:nvSpPr>'
            f'<p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr>'
            f'<p:txBody><a:bodyPr/><a:p/>{ps}</p:txBody></p:sp>')

def diapo(formas):
    return f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld {NS}><p:cSld><p:spTree>{"".join(formas)}</p:spTree></p:cSld></p:sld>'

tabla = ('<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="9" name="Tabla"/></p:nvGraphicFramePr><a:graphic><a:graphicData><a:tbl>'
         + ''.join('<a:tr>' + ''.join(f'<a:tc><a:txBody><a:p><a:r><a:t>{c}</a:t></a:r></a:p></a:txBody></a:tc>' for c in f) + '</a:tr>'
                   for f in [["Indicador", "Valor"], ["Tiempo a triaje", "8 min"], ["Reingresos", "3 %"]])
         + '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>')
imagen = '<p:pic><p:nvPicPr><p:cNvPr id="8" name="Img" descr="Gráfico de reingresos"/></p:nvPicPr></p:pic>'

s1 = diapo([sp(2, "Título", "ctrTitle", [(0, "Sesión clínica: hipoglucemia en Urgencias")]),
            sp(3, "Sub", "subTitle", [(0, "Unidad de Calidad · Hospital Comarcal de la Sierra Sur")])])
s2 = diapo([sp(4, "Cuerpo", "body", [(0, "Medir glucemia capilar"), (1, "Repetir a los 15 minutos"), (0, "¿Hay vía venosa? ¡Actuar!")], 0, 500),
            sp(2, "Título", "title", [(0, "Actuación inicial")], 0, 0)])
s3 = diapo([sp(2, "Título", "title", [(0, "Resultados")]), tabla, imagen])
notas = f'<?xml version="1.0" encoding="UTF-8"?><p:notes {NS}><p:cSld><p:spTree>' + \
        sp(2, "Imagen", "sldImg", []) + sp(3, "Notas", "body", [(0, "Recordar el caso del año pasado")]) + '</p:spTree></p:cSld></p:notes>'

REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
def rels(items):
    return ('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + ''.join(f'<Relationship Id="{i}" Type="{REL}/{t}" Target="{d}"/>' for i, t, d in items) + '</Relationships>')

# Orden real distinto del orden de archivos: slide3.xml va en 2.ª posición en presentation.xml
pres = (f'<?xml version="1.0" encoding="UTF-8"?><p:presentation {NS}><p:sldIdLst>'
        '<p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/><p:sldId id="258" r:id="rId3"/></p:sldIdLst></p:presentation>')
core = ('<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Sesión clínica de hipoglucemia</dc:title></cp:coreProperties>')
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
    z.writestr("ppt/presentation.xml", pres)
    z.writestr("ppt/_rels/presentation.xml.rels", rels([("rId1", "slide", "slides/slide1.xml"), ("rId2", "slide", "slides/slide3.xml"), ("rId3", "slide", "slides/slide2.xml")]))
    z.writestr("ppt/slides/slide1.xml", s1)
    z.writestr("ppt/slides/slide2.xml", s2)
    z.writestr("ppt/slides/slide3.xml", s3)
    z.writestr("ppt/slides/_rels/slide2.xml.rels", rels([("rId1", "notesSlide", "../notesSlides/notesSlide1.xml")]))
    z.writestr("ppt/notesSlides/notesSlide1.xml", notas)
    z.writestr("docProps/core.xml", core)
