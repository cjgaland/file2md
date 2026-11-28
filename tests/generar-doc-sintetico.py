# Construye .doc sintéticos (contenedor OLE mínimo) para probar casos que Word/textutil no generan:
# campos, celdas, guiones especiales, texto UTF-16, y un contenedor «cifrado».
# Uso: python3 generar-doc-sintetico.py carpeta_salida
import struct, sys, os

SEC = 512
FIN, FAT_SECT, LIBRE = 0xFFFFFFFE, 0xFFFFFFFD, 0xFFFFFFFF

def entrada(nombre, tipo, inicio, tam):
    b = nombre.encode("utf-16-le")
    e = bytearray(128)
    e[0:len(b)] = b
    struct.pack_into("<H", e, 0x40, len(b) + 2)
    e[0x42] = tipo
    struct.pack_into("<I", e, 0x44, LIBRE); struct.pack_into("<I", e, 0x48, LIBRE); struct.pack_into("<I", e, 0x4C, LIBRE)
    struct.pack_into("<I", e, 0x74, inicio); struct.pack_into("<I", e, 0x78, tam)
    return bytes(e)

def cfb(flujos):
    # Cada flujo se rellena hasta 4096 bytes para que no vaya al mini stream
    datos = [(n, d + b"\0" * (4096 - len(d))) for n, d in flujos]
    sectores_por = [len(d) // SEC for _, d in datos]
    fat = [FAT_SECT, FIN]  # sector 0 = FAT, sector 1 = directorio
    inicios = []
    for k in sectores_por:
        ini = len(fat); inicios.append(ini)
        fat.extend(range(ini + 1, ini + k)); fat.append(FIN)
    fat += [LIBRE] * (128 - len(fat))
    cab = bytearray(SEC)
    cab[0:8] = bytes([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])
    struct.pack_into("<HHHHH", cab, 0x18, 0x3E, 3, 0xFFFE, 9, 6)
    struct.pack_into("<I", cab, 0x2C, 1); struct.pack_into("<I", cab, 0x30, 1); struct.pack_into("<I", cab, 0x38, 4096)
    struct.pack_into("<I", cab, 0x3C, FIN); struct.pack_into("<I", cab, 0x44, FIN)
    for i in range(109): struct.pack_into("<I", cab, 0x4C + 4 * i, LIBRE)
    struct.pack_into("<I", cab, 0x4C, 0)
    dir_ = entrada("Root Entry", 5, FIN, 0) + b"".join(entrada(n, 2, ini, len(d)) for (n, d), ini in zip(datos, inicios))
    dir_ += b"\0" * (SEC - len(dir_))
    return bytes(cab) + struct.pack("<128I", *fat) + dir_ + b"".join(d for _, d in datos)

def word(piezas_texto, ccp):
    # piezas: lista de (texto, comprimido). El texto vive desde el offset 0x800 del flujo WordDocument
    cuerpo = b""; plc_cp = [0]; pcd = b""
    for texto, comp in piezas_texto:
        b = texto.encode("cp1252") if comp else texto.encode("utf-16-le")
        fc = 0x800 + len(cuerpo)
        pcd += struct.pack("<HIH", 0, ((fc * 2) | 0x40000000) if comp else fc, 0)
        plc_cp.append(plc_cp[-1] + len(texto)); cuerpo += b
    wd = bytearray(0x800) + cuerpo
    struct.pack_into("<H", wd, 0, 0xA5EC); struct.pack_into("<H", wd, 0x0A, 0x0200)
    struct.pack_into("<H", wd, 0x20, 0); struct.pack_into("<H", wd, 0x22, 22)
    struct.pack_into("<I", wd, 0x24 + 12, ccp)
    struct.pack_into("<H", wd, 0x24 + 88, 93)
    plc = struct.pack("<%dI" % len(plc_cp), *plc_cp) + pcd
    clx = b"\x01" + struct.pack("<H", 2) + b"\0\0" + b"\x02" + struct.pack("<I", len(plc)) + plc
    struct.pack_into("<II", wd, 0x7E + 33 * 8, 0, len(clx))
    return bytes(wd), clx

if __name__ == "__main__":
    salida = sys.argv[1]
    p1 = ("PROTOCOLO URGENTE\rTexto con campo \x13 HYPERLINK \"x\" \x14enlace\x15 final y\x1eguion\r"
          "Fármaco\x07Dosis\x07\x07Glucosa\x07 25 ml\x07\x07\r• Primera\r1. Segundo\rPárrafo\x0bcon salto\r\x01\r")
    p2 = "Ñandú ¿qué? ¡hola!\r"
    p3 = "TEXTO DE PIE\r"
    ccp = len(p1) + len(p2)
    wd, clx = word([(p1, True), (p2, False), (p3, True)], ccp)
    with open(os.path.join(salida, "sintetico.doc"), "wb") as f:
        f.write(cfb([("WordDocument", wd), ("1Table", clx)]))
    with open(os.path.join(salida, "sintetico_cifrado.doc"), "wb") as f:
        f.write(cfb([("EncryptionInfo", b"x"), ("EncryptedPackage", b"y")]))
