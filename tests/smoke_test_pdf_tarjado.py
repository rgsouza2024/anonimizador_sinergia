"""Smoke test do PDF tarjado (endpoint /api/v1/pdf-tarjado de app.py)."""

import sys
from pathlib import Path

import fitz  # PyMuPDF
from starlette.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import app  # noqa: E402

client = TestClient(app.fastapi_app)


def _pdf_de_teste():
    documento = fitz.open()
    pagina = documento.new_page()
    pagina.insert_text((72, 72), "AUTOR: JOAO PEDRO KOWALCZYK", fontsize=11)
    pagina.insert_text((72, 90), "CPF 926.511.422-72, telefone (62) 99876-5432.", fontsize=11)
    pagina.insert_textbox(
        fitz.Rect(72, 110, 420, 300),
        "Maria Aparecida Souza, residente na Rua Goiás, 45, Centro, requer o benefício assistencial "
        "à pessoa com deficiência em face do INSS, conforme a Lei 8.742/93. O autor Kowalczyk junta documentos.",
        fontsize=11,
        align=fitz.TEXT_ALIGN_JUSTIFY,
    )
    segunda = documento.new_page()
    segunda.insert_text((72, 72), "Página dois: testemunha Joana Wosniak compareceu.", fontsize=11)
    documento.set_metadata({
        "author": "JOAO PEDRO KOWALCZYK",
        "title": "Processo de Joao Pedro Kowalczyk",
        # Assuntos do PJe vêm no campo keywords e não são nomes de pessoa.
        "keywords": "DIREITO ASSISTENCIAL (12734) | Pessoa com Deficiência (11946)",
    })
    conteudo = documento.tobytes()
    documento.close()
    return conteudo


def test_pdf_tarjado():
    resposta = client.post(
        "/api/v1/pdf-tarjado",
        files={"file": ("peticao.pdf", _pdf_de_teste(), "application/pdf")},
    )
    assert resposta.status_code == 200, resposta.text
    assert resposta.headers["content-type"] == "application/pdf"
    assert "peticao_tarjado.pdf" in resposta.headers["content-disposition"]

    with fitz.open(stream=resposta.content, filetype="pdf") as tarjado:
        texto = "".join(pagina.get_text() for pagina in tarjado)
        metadados = tarjado.metadata
        assert tarjado.page_count == 2

    print("Texto que restou no PDF tarjado:\n" + texto)
    for sigiloso in ["KOWALCZYK", "Kowalczyk", "926.511.422-72", "5432", "Maria", "Aparecida", "Souza", "Goiás, 45", "Wosniak"]:
        assert sigiloso not in texto, f"'{sigiloso}' continua no PDF tarjado"
    for publico in ["AUTOR:", "residente na", "benefício assistencial", "pessoa com deficiência", "INSS", "Lei 8.742/93", "Página dois", "compareceu"]:
        assert publico in texto, f"'{publico}' foi tarjado sem necessidade"
    assert not metadados.get("author") and not metadados.get("title"), metadados
    print("[OK] PDF tarjado: dados retirados, texto público preservado, metadados apagados.")


def test_pdf_tarjado_com_revisao():
    resposta = client.post(
        "/api/v1/pdf-tarjado",
        files={"file": ("peticao.pdf", _pdf_de_teste(), "application/pdf")},
        data={"nomes_manuais": ["INSS"], "nao_tarjar": ["Wosniak", "926.511.422-72"]},
    )
    assert resposta.status_code == 200, resposta.text
    with fitz.open(stream=resposta.content, filetype="pdf") as tarjado:
        texto = "".join(pagina.get_text() for pagina in tarjado)
    assert "INSS" not in texto, "Nome manual continua no PDF tarjado"
    assert "Wosniak" in texto and "926.511.422-72" in texto, "Trecho marcado como 'nao_tarjar' foi tarjado"
    assert "KOWALCZYK" not in texto, "O restante deixou de ser tarjado"
    print("[OK] PDF tarjado respeita nomes_manuais e nao_tarjar.")


def _pdf_fatiado():
    """Página gravada em 3 recortes verticais sobrepostos, como em petições geradas por certos editores."""
    origem = fitz.open()
    pagina_origem = origem.new_page()
    linhas = [
        "AUTOR: JOAO PEDRO KOWALCZYK",
        "brasileiro, solteiro, portador do CPF 926.511.422-72, residente na cidade de Goiânia,",
        "a presente ação em face do INSS, conforme os fatos a seguir narrados.",
        "O autor Kowalczyk trabalhou como eletricista por vinte anos seguidos.",
        "A perícia médica constatou a incapacidade total para o trabalho.",
        "Requer a concessão do benefício desde a data do requerimento.",
    ]
    for i, linha in enumerate(linhas):
        pagina_origem.insert_text((72, 100 + 20 * i), linha, fontsize=11)
    documento = fitz.open()
    pagina = documento.new_page()
    largura = pagina.rect.width
    for x0, x1 in ((0, 220), (214, 390), (384, largura)):
        recorte = fitz.Rect(x0, 0, x1, pagina.rect.height)
        pagina.show_pdf_page(recorte, origem, 0, clip=recorte)
    conteudo = documento.tobytes()
    documento.close()
    origem.close()
    return conteudo


def test_pdf_fatiado():
    from core.pdf_texto import texto_da_pagina

    conteudo = _pdf_fatiado()
    with fitz.open(stream=conteudo, filetype="pdf") as documento:
        assert "portador do CPF 926.511.422-72" not in documento[0].get_text(), "O PDF de teste não ficou fatiado"
        texto, _ = texto_da_pagina(documento[0])
    assert "AUTOR: JOAO PEDRO KOWALCZYK\n" in texto, texto
    assert "brasileiro, solteiro, portador do CPF 926.511.422-72, residente" in texto, texto

    resposta = client.post("/api/v1/pdf-tarjado", files={"file": ("fatiado.pdf", conteudo, "application/pdf")})
    assert resposta.status_code == 200, resposta.text
    with fitz.open(stream=resposta.content, filetype="pdf") as tarjado:
        texto_tarjado, _ = texto_da_pagina(tarjado[0])
    for sigiloso in ["KOWALCZYK", "Kowalczyk", "926.511", "422-72"]:
        assert sigiloso not in texto_tarjado, f"'{sigiloso}' continua no PDF fatiado tarjado"
    for publico in ["brasileiro", "INSS", "eletricista", "perícia"]:
        assert publico in texto_tarjado, f"'{publico}' foi tarjado sem necessidade"
    print("[OK] PDF fatiado em recortes: texto remontado e tarjado no lugar certo.")


def _pdf_com_paginas_nao_tarjaveis():
    """Página 1 normal; 2 digitalizada (imagem com rodapé); 3 com texto ilegível (códigos de controle,
    como as telas do registro civil gravadas com fonte sem tabela de caracteres)."""
    documento = fitz.open()
    normal = documento.new_page()
    normal.insert_text((72, 72), "AUTOR: JOAO PEDRO KOWALCZYK", fontsize=11)
    normal.insert_text((72, 90), "O autor requer o benefício.", fontsize=11)
    digitalizada = documento.new_page()
    imagem = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 60, 80), False)
    imagem.clear_with(200)
    digitalizada.insert_image(fitz.Rect(40, 60, 560, 700), pixmap=imagem)
    digitalizada.insert_text((40, 780), "Num. 2269495045 - Pág. 1", fontsize=8)
    ilegivel = documento.new_page()
    ilegivel.insert_text((72, 72), "".join(chr(i) for i in range(1, 31)) * 2, fontsize=11)
    conteudo = documento.tobytes()
    documento.close()
    return conteudo


def test_paginas_nao_tarjaveis():
    conteudo = _pdf_com_paginas_nao_tarjaveis()
    resposta = client.post("/api/v1/anonimizar-arquivo", files={"file": ("processo.pdf", conteudo, "application/pdf")})
    assert resposta.status_code == 200, resposta.text
    assert resposta.json()["paginas_nao_tarjaveis"] == {"texto_ilegivel": [3], "imagem": [2]}, resposta.json()

    sem_cobrir = client.post("/api/v1/pdf-tarjado", files={"file": ("processo.pdf", conteudo, "application/pdf")})
    assert sem_cobrir.headers["x-paginas-nao-tarjadas"] == "2,3"
    with fitz.open(stream=sem_cobrir.content, filetype="pdf") as tarjado:
        assert len(tarjado[1].get_images()) == 1, "Sem a opção, a página digitalizada deveria ficar como está"

    coberto = client.post(
        "/api/v1/pdf-tarjado",
        files={"file": ("processo.pdf", conteudo, "application/pdf")},
        data={"cobrir_paginas_nao_tarjaveis": "true"},
    )
    assert coberto.headers["x-paginas-nao-tarjadas"] == ""
    with fitz.open(stream=coberto.content, filetype="pdf") as tarjado:
        assert "requer o benefício" in tarjado[0].get_text() and "KOWALCZYK" not in tarjado[0].get_text()
        for indice, motivo in ((1, "é uma imagem (foto ou documento digitalizado)"), (2, "usa uma fonte que o anonimizador não consegue ler")):
            pagina = tarjado[indice]
            texto = " ".join(pagina.get_text().split())
            assert not pagina.get_images(), "Imagem continua na página coberta"
            assert texto.startswith("Página ocultada para proteger dados pessoais."), texto
            assert motivo in texto and texto.endswith("Consulte o documento original, se necessário."), texto
    print("[OK] Páginas de imagem e de texto ilegível: informadas e, a pedido, cobertas por inteiro.")


def test_pdf_tarjado_texto_girado():
    # Extrato do CNIS impresso de lado: as linhas correm de baixo para cima numa página em pé.
    documento = fitz.open()
    pagina = documento.new_page()
    pagina.insert_text((72, 72), "Extrato previdenciário anexado aos autos.", fontsize=11)
    for x, linha in ((120, "CPF: 529.982.247-25"), (140, "Nome: JOAO PEDRO KOWALCZYK")):
        pagina.insert_text((x, 700), linha, fontsize=10, rotate=90)
    conteudo = documento.tobytes()

    resposta = client.post("/api/v1/pdf-tarjado", files={"file": ("cnis.pdf", conteudo, "application/pdf")})
    assert resposta.status_code == 200, resposta.text
    with fitz.open(stream=resposta.content, filetype="pdf") as tarjado:
        texto = tarjado[0].get_text()
    assert "Extrato previdenciário anexado aos autos." in texto, texto
    for dado in ("529.982", "247-25", "JOAO PEDRO", "KOWALCZYK"):
        assert dado not in texto, f"{dado} continua no PDF tarjado: {texto!r}"
    print("[OK] Texto girado: a tarja segue a direção da linha.")


def test_pdf_tarjado_recusa_outro_formato():
    resposta = client.post("/api/v1/pdf-tarjado", files={"file": ("peca.docx", b"x", "application/octet-stream")})
    assert resposta.status_code == 400
    print("[OK] Formato diferente de PDF recusado com 400.")


_DADOS_FORA_DA_PAGINA = ("KOWALCZYK", "926.511.422-72")


def _pagina_com_autor(rotacao=0):
    documento = fitz.open()
    pagina = documento.new_page()
    pagina.insert_text((72, 72), "AUTOR: JOAO PEDRO KOWALCZYK", fontsize=11)
    pagina.set_rotation(rotacao)
    return documento, pagina


def _campo(pagina, nome, valor, y, **atributos):
    campo = fitz.Widget()
    campo.field_name, campo.field_type, campo.field_value = nome, fitz.PDF_WIDGET_TYPE_TEXT, valor
    campo.rect = fitz.Rect(72, y, 420, y + 24)
    for atributo, valor_atributo in atributos.items():
        setattr(campo, atributo, valor_atributo)
    pagina.add_widget(campo)


def _tarjar(conteudo, **dados):
    resposta = client.post("/api/v1/pdf-tarjado", files={"file": ("peca.pdf", conteudo, "application/pdf")}, data=dados)
    assert resposta.status_code == 200, resposta.text
    return resposta.content


def _sobras(conteudo, termos=_DADOS_FORA_DA_PAGINA):
    """Termos que continuam em qualquer objeto do arquivo (não só no texto visível das páginas)."""
    with fitz.open(stream=conteudo, filetype="pdf") as documento:
        partes = ["".join(pagina.get_text() for pagina in documento).encode()]
        for xref in range(1, documento.xref_length()):
            partes.append(documento.xref_object(xref).encode())
            if documento.xref_is_stream(xref):
                partes.append(documento.xref_stream(xref) or b"")
    bruto = b"\n".join(partes)
    # O texto também pode estar gravado em hexadecimal (<4B4F...>).
    return [t for t in termos if t.encode() in bruto or t.encode().hex().encode() in bruto.lower()]


def _texto(conteudo):
    with fitz.open(stream=conteudo, filetype="pdf") as documento:
        return "".join(pagina.get_text() for pagina in documento)


def test_campos_de_formulario():
    for rotacao in (0, 90):
        documento, pagina = _pagina_com_autor(rotacao)
        _campo(pagina, "nome", "JOAO PEDRO KOWALCZYK", 200)
        _campo(pagina, "cpf", "CPF 926.511.422-72", 240)
        _campo(pagina, "pedido", "Beneficio assistencial", 280)
        documento.new_page().insert_text((72, 72), "A testemunha Joana Wosniak compareceu.", fontsize=11)
        saida = _tarjar(documento.tobytes())
        termos = _DADOS_FORA_DA_PAGINA + ("Wosniak",)
        assert not _sobras(saida, termos), f"Rotação {rotacao}: {_sobras(saida, termos)} continua no PDF"
        assert "Beneficio assistencial" in _texto(saida), "Campo sem dado pessoal foi apagado"
        assert "compareceu" in _texto(saida), "Tarja saiu do lugar na página seguinte"
    print("[OK] Campos de formulário: dado sensível retirado, o restante continua visível.")


def test_anotacoes():
    # Anotações e campos intercalados: a ordem do texto precisa se manter para a tarja não sair do lugar.
    documento, pagina = _pagina_com_autor()
    _campo(pagina, "nome", "JOAO PEDRO KOWALCZYK", 200)
    pagina.add_freetext_annot(fitz.Rect(72, 300, 500, 330), "Primeira KOWALCZYK")
    _campo(pagina, "cpf", "CPF 926.511.422-72", 240)
    pagina.add_freetext_annot(fitz.Rect(72, 340, 500, 370), "Segunda anotacao")
    nota = pagina.add_text_annot((300, 100), "Ligar para JOAO PEDRO KOWALCZYK")
    nota.set_info(title="JOAO PEDRO KOWALCZYK")
    nota.update()
    saida = _tarjar(documento.tobytes())
    assert not _sobras(saida), f"{_sobras(saida)} continua no PDF"
    assert "Segunda anotacao" in _texto(saida), "Anotação sem dado pessoal foi apagada"
    print("[OK] Anotações e notas: conteúdo sensível retirado.")


def test_plano_alternativo_quando_incorporar_muda_o_texto():
    documento, pagina = _pagina_com_autor()
    _campo(pagina, "nome", "JOAO PEDRO KOWALCZYK", 200)
    _campo(pagina, "pedido", "Beneficio assistencial", 240)
    conteudo = documento.tobytes()

    incorporar = fitz.Document.bake

    def incorporar_mudando_o_texto(doc, **opcoes):
        incorporar(doc, **opcoes)
        doc[0].insert_text((72, 400), "texto a mais")

    fitz.Document.bake = incorporar_mudando_o_texto
    try:
        saida = _tarjar(conteudo)
    finally:
        fitz.Document.bake = incorporar
    assert not _sobras(saida), f"{_sobras(saida)} continua no PDF"
    texto = _texto(saida)
    assert "AUTOR:" in texto and "texto a mais" not in texto, texto
    assert "Beneficio assistencial" not in texto, "No plano alternativo o campo é apagado inteiro"
    print("[OK] Plano alternativo: campos apagados inteiros, sem vazamento.")


def test_campos_e_anotacoes_ocultos():
    documento, pagina = _pagina_com_autor()
    for i in range(2):
        _campo(pagina, f"oculto{i}", "RESERVADO KOWALCZYK", 200 + 40 * i, field_display=1)
        oculta = pagina.add_freetext_annot(fitz.Rect(72, 300 + 40 * i, 500, 330 + 40 * i), "RESERVADO")
        oculta.set_flags(fitz.PDF_ANNOT_IS_HIDDEN)
        oculta.update()
    saida = _tarjar(documento.tobytes())
    assert "RESERVADO" not in _texto(saida), "Conteúdo oculto passou a aparecer"
    assert not _sobras(saida), f"{_sobras(saida)} continua no PDF"
    print("[OK] Campos e anotações ocultos: retirados sem aparecer.")


def test_links_marcadores_e_anexos():
    documento, _ = _pagina_com_autor()
    documento.new_page().insert_text((72, 72), "Pagina dois", fontsize=11)
    pagina = documento[0]
    documento.set_toc([[1, "Peticao de JOAO PEDRO KOWALCZYK", 1]])
    for y, uri in ((170, "mailto:KOWALCZYK@exemplo.com"), (195, "https://exemplo.com/KOWALCZYK")):
        pagina.insert_link({"kind": fitz.LINK_URI, "from": fitz.Rect(72, y, 200, y + 20), "uri": uri})
    pagina.insert_link({"kind": fitz.LINK_GOTO, "from": fitz.Rect(72, 230, 200, 250), "page": 1})
    documento.embfile_add("dados.txt", b"CPF 926.511.422-72 KOWALCZYK")
    pagina.add_file_annot((300, 100), b"KOWALCZYK", "KOWALCZYK.txt")
    saida = _tarjar(documento.tobytes())
    assert not _sobras(saida), f"{_sobras(saida)} continua no PDF"
    with fitz.open(stream=saida, filetype="pdf") as tarjado:
        assert tarjado.get_toc() == [], tarjado.get_toc()
        assert tarjado.embfile_count() == 0, tarjado.embfile_names()
        assert [link["kind"] for link in tarjado[0].get_links()] == [fitz.LINK_GOTO], tarjado[0].get_links()
    print("[OK] Links externos, marcadores e anexos retirados; salto entre páginas preservado.")


def test_texto_alternativo_formulario_xfa_e_miniatura():
    documento, pagina = _pagina_com_autor()
    catalogo = documento.pdf_catalog()
    estrutura = documento.get_new_xref()
    documento.update_object(
        estrutura, "<</Type/StructTreeRoot/K<</Type/StructElem/S/Figure/Alt(Foto de JOAO PEDRO KOWALCZYK)>>>>"
    )
    documento.xref_set_key(catalogo, "StructTreeRoot", f"{estrutura} 0 R")
    xfa = documento.get_new_xref()
    documento.update_object(xfa, "<<>>")
    documento.update_stream(xfa, b"<xfa><cpf>926.511.422-72</cpf></xfa>")
    documento.xref_set_key(catalogo, "AcroForm", f"<</Fields[]/XFA {xfa} 0 R>>")
    miniatura = documento.get_new_xref()
    documento.update_object(
        miniatura, "<</Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceGray/BitsPerComponent 8>>"
    )
    documento.update_stream(miniatura, b"\x00", new=1)
    documento.xref_set_key(pagina.xref, "Thumb", f"{miniatura} 0 R")
    saida = _tarjar(documento.tobytes())
    assert not _sobras(saida), f"{_sobras(saida)} continua no PDF"
    with fitz.open(stream=saida, filetype="pdf") as tarjado:
        assert tarjado.xref_get_key(tarjado[0].xref, "Thumb")[0] == "null", "Miniatura da página original continua"
    print("[OK] Texto alternativo, formulário XFA e miniatura retirados.")


def test_pagina_coberta_com_campo():
    documento, pagina = _pagina_com_autor()
    imagem = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 60, 80), False)
    imagem.clear_with(200)
    pagina.insert_image(fitz.Rect(40, 100, 560, 700), pixmap=imagem)
    _campo(pagina, "nome", "JOAO PEDRO KOWALCZYK", 720)
    saida = _tarjar(documento.tobytes(), cobrir_paginas_nao_tarjaveis="true")
    assert not _sobras(saida), f"{_sobras(saida)} continua na página coberta"
    assert _texto(saida).startswith("Página ocultada"), _texto(saida)
    print("[OK] Página coberta: campo não fica por cima da tarja.")


def test_pdf_com_restricao_de_permissoes():
    documento, pagina = _pagina_com_autor()
    _campo(pagina, "nome", "JOAO PEDRO KOWALCZYK", 200)
    saida = _tarjar(documento.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="dono", permissions=4))
    assert not _sobras(saida), f"{_sobras(saida)} continua no PDF"
    print("[OK] PDF com senha de permissões: tarjado normalmente.")


if __name__ == "__main__":
    test_pdf_tarjado()
    test_pdf_tarjado_com_revisao()
    test_pdf_fatiado()
    test_paginas_nao_tarjaveis()
    test_pdf_tarjado_texto_girado()
    test_pdf_tarjado_recusa_outro_formato()
    test_campos_de_formulario()
    test_anotacoes()
    test_plano_alternativo_quando_incorporar_muda_o_texto()
    test_campos_e_anotacoes_ocultos()
    test_links_marcadores_e_anexos()
    test_texto_alternativo_formulario_xfa_e_miniatura()
    test_pagina_coberta_com_campo()
    test_pdf_com_restricao_de_permissoes()
    print("TODOS OS TESTES DO PDF TARJADO PASSARAM COM SUCESSO!")
