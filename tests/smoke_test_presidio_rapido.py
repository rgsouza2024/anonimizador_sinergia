"""Compara core/presidio_rapido.py com o Presidio instalado, em entradas aleatórias."""

import random
import sys
from importlib.metadata import version
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from presidio_analyzer import EntityRecognizer, RecognizerResult
from presidio_anonymizer import AnonymizerEngine

remover_original = EntityRecognizer.remove_duplicates  # antes que o módulo o substitua

from core.presidio_rapido import AnonymizerEngineRapido

# Versões em que as funções substituídas são idênticas (conferido em 2026-12-25).
VERSOES_CONFERIDAS = {"2.2.359", "2.2.361"}
CASOS = 5000


def copia(entidades):
    return [RecognizerResult(e.entity_type, e.start, e.end, e.score) for e in entidades]


def chaves(entidades):
    return sorted((e.entity_type, e.start, e.end, e.score) for e in entidades)


def main():
    for pacote in ("presidio-analyzer", "presidio-anonymizer"):
        assert version(pacote) in VERSOES_CONFERIDAS, (
            f"{pacote} {version(pacote)}: conferir core/presidio_rapido.py "
            "(a partir da 2.2.365 ele deve ser apagado)."
        )

    original, rapido = AnonymizerEngine(), AnonymizerEngineRapido()
    removidas = 0
    for semente in range(CASOS):
        sorteio = random.Random(semente)
        # Larguras pequenas forçam muita sobreposição e empate.
        largura = sorteio.choice([30, 80, 600, 3000])
        texto = "".join(sorteio.choice("abc  ") for _ in range(largura + 30))
        entidades = []
        for _ in range(sorteio.randint(0, 60)):
            inicio = sorteio.randrange(largura)
            entidades.append(RecognizerResult(
                sorteio.choice("ABCD"), inicio, inicio + sorteio.randint(1, 25),
                sorteio.choice([0, 0.4, 0.6, 0.85, 1.0]),
            ))

        esperado = remover_original(copia(entidades))
        obtido = EntityRecognizer.remove_duplicates(copia(entidades))
        assert chaves(esperado) == chaves(obtido), f"remove_duplicates difere na semente {semente}"

        # A mesma ordem nos dois motores: no original, a ordem dos empates varia entre execuções.
        a = original.anonymize(text=texto, analyzer_results=copia(esperado))
        b = rapido.anonymize(text=texto, analyzer_results=copia(esperado))
        assert a.text == b.text, f"texto anonimizado difere na semente {semente}"
        assert [(i.entity_type, i.start, i.end) for i in a.items] == [
            (i.entity_type, i.start, i.end) for i in b.items
        ], f"itens diferem na semente {semente}"
        removidas += len(entidades) - len(a.items)

    print(f"[OK] {CASOS} casos aleatórios, {removidas} entidades removidas ou fundidas: resultado idêntico.")


if __name__ == "__main__":
    main()
