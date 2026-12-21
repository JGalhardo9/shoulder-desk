"""Regras de segurança para anexos: nome seguro, extensões proibidas e tipo servido no download."""
import re
from urllib.parse import quote

# Extensões que executam código ou renderizam script no navegador.
EXTENSOES_PROIBIDAS = frozenset({
    "html", "htm", "xhtml", "xht", "shtml", "svg", "svgz", "xsl", "mht", "mhtml",
    "js", "mjs", "jse", "vbs", "vbe", "wsf", "wsh", "ps1", "psm1", "sh", "bash",
    "exe", "com", "bat", "cmd", "msi", "msp", "scr", "pif", "dll", "cpl", "jar", "hta", "lnk", "reg",
    "apk", "app", "dmg", "deb", "rpm", "gadget", "msc",
})

# Tipos servidos no download, deduzidos pela extensão; o que não está aqui vira octet-stream.
TIPOS_POR_EXTENSAO = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpg": "image/jpeg", "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
    "bmp": "image/bmp",
    "txt": "text/plain",
    "log": "text/plain",
    "csv": "text/csv",
    "json": "application/json",
    "xml": "application/xml",  # XML de NF-e; seguro porque o download é sempre attachment + nosniff
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "ppt": "application/vnd.ms-powerpoint",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "zip": "application/zip",
}
TIPO_PADRAO = "application/octet-stream"


def nome_seguro(nome_enviado: str | None) -> str:
    """Só o último componente do caminho (aceita / e \\), sem caracteres de controle."""
    nome = re.split(r"[\\/]", nome_enviado or "")[-1]
    nome = re.sub(r"[\x00-\x1f\x7f]", "", nome).strip().strip(".")
    return nome if nome and nome != ".." else "arquivo"


def _extensoes(nome: str) -> list[str]:
    # ignora a primeira parte (nome-base) e espaços/pontos finais, que o Windows descarta
    return [p.strip().lower() for p in nome.rstrip(". ").split(".")[1:]]


def extensao_proibida(nome: str) -> str | None:
    """Devolve a extensão perigosa encontrada em qualquer posição (cobre `x.pdf.exe`), ou None."""
    return next((e for e in _extensoes(nome) if e in EXTENSOES_PROIBIDAS), None)


def tipo_pelo_nome(nome: str) -> str:
    extensoes = _extensoes(nome)
    return TIPOS_POR_EXTENSAO.get(extensoes[-1], TIPO_PADRAO) if extensoes else TIPO_PADRAO


def cabecalhos_download(nome: str) -> dict[str, str]:
    """Content-Disposition (RFC 5987/6266) e nosniff; nome sem quebra de linha nem aspas."""
    limpo = re.sub(r'["\\\r\n]', "_", nome)
    ascii_ = limpo.encode("ascii", "replace").decode().replace("?", "_")
    return {
        "Content-Disposition": f"attachment; filename=\"{ascii_}\"; filename*=UTF-8''{quote(limpo, safe='')}",
        "X-Content-Type-Options": "nosniff",
    }
