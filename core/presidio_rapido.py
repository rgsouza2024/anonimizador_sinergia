"""Resolução de entidades repetidas e sobrepostas do Presidio 2.2.366 sobre a versão instalada.

Até a 2.2.364 o Presidio compara cada entidade com todas as outras, o que domina o tempo em documento
grande. As três funções de varredura abaixo são cópias da 2.2.366; o resultado é o mesmo. Atualizar a
biblioteca exige atualizar também o Gradio (conflito de versão do pydantic). Quando o Presidio for
atualizado para 2.2.365 ou posterior, apagar este módulo.
"""

# Trechos copiados do Presidio 2.2.366 (https://github.com/data-privacy-stack/presidio):
#
# The MIT License (MIT)
#
# Copyright (c) Presidio Contributors.
#
# Permission is hereby granted, free of charge, to any person obtaining a copy
# of this software and associated documentation files (the "Software"), to deal
# in the Software without restriction, including without limitation the rights
# to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
# copies of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
#
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
# FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
# AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
# LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.

from itertools import groupby
from typing import Dict, List, Optional, Set, Tuple

from presidio_analyzer import EntityRecognizer, RecognizerResult
from presidio_anonymizer import AnonymizerEngine
from presidio_anonymizer.entities import ConflictResolutionStrategy


def remove_duplicates(results: List[RecognizerResult]) -> List[RecognizerResult]:
    """
    Remove duplicate, zero-score, and contained results.

    Results with a score of zero are removed. A result is also removed if another
    result of the same type fully contains it and has an equal or higher score.
    :param results: List[RecognizerResult]
    :return: List[RecognizerResult]
    """
    results = list(set(results))
    results = sorted(
        results,
        key=lambda x: (
            str(x.entity_type),
            x.start,
            -(x.end - x.start),
            -x.score,
        ),
    )
    filtered_results = []

    for _, entity_results in groupby(
        results, key=lambda result: result.entity_type
    ):
        active_results = []

        for result in entity_results:
            if result.score == 0:
                continue

            # Only overlapping results can contain the current result.
            active_results = [
                filtered
                for filtered in active_results
                if filtered.end >= result.start
            ]

            to_keep = True
            for filtered in active_results:
                # If result is contained in one of the other results
                if result.contained_in(filtered) and result.score <= filtered.score:
                    to_keep = False
                    break

            if to_keep:
                filtered_results.append(result)
                active_results.append(result)

    # Restore the existing score-first result order.
    return sorted(
        filtered_results,
        key=lambda x: (-x.score, x.start, -(x.end - x.start)),
    )


class AnonymizerEngineRapido(AnonymizerEngine):
    """AnonymizerEngine com a resolução de conflitos em varredura."""

    def _remove_conflicts_and_get_text_manipulation_data(self, analyzer_results, conflict_resolution):
        if conflict_resolution != ConflictResolutionStrategy.MERGE_SIMILAR_OR_CONTAINED:
            return super()._remove_conflicts_and_get_text_manipulation_data(analyzer_results, conflict_resolution)
        return self._remove_contained_results(self._merge_same_entity_type_intersections(analyzer_results))

    def _merge_same_entity_type_intersections(
        self, analyzer_results: List[RecognizerResult]
    ) -> List[RecognizerResult]:
        """
        Merge intersecting results of the same entity type into one result.

        One sorted sweep per entity type replaces the pairwise scan, which was
        quadratic in the number of results. A merged result keeps the union of
        the spans and the highest score, and takes the position of the last
        input it absorbed, so the order of the remaining results is unchanged.
        """
        by_entity_type: Dict[str, List[Tuple[int, RecognizerResult]]] = {}
        for position, result in enumerate(analyzer_results):
            by_entity_type.setdefault(result.entity_type, []).append((position, result))

        kept: List[Tuple[int, RecognizerResult]] = []
        for positioned_results in by_entity_type.values():
            positioned_results.sort(key=lambda item: (item[1].start, item[1].end))
            position, current = positioned_results[0]
            for next_position, result in positioned_results[1:]:
                if current.intersects(result) == 0:
                    kept.append((position, current))
                    position, current = next_position, result
                    continue
                self.logger.debug(
                    f"removing element {result} from results list due to merge"
                )
                current.start = min(current.start, result.start)
                current.end = max(current.end, result.end)
                current.score = max(current.score, result.score)
                position = max(position, next_position)
            kept.append((position, current))

        kept.sort(key=lambda item: item[0])
        return [result for _, result in kept]

    def _remove_contained_results(
        self, analyzer_results: List[RecognizerResult]
    ) -> List[RecognizerResult]:
        """
        Drop every result that has a conflict with another result.

        A result contained in another result is dropped. Of results with equal
        indices the highest score survives, the last one on a tie, which is what
        the pairwise comparison with has_conflict produced. Sorted by start and
        then by the longer span first, every result that can contain the current
        one has already been seen, so the largest end seen so far decides.
        """
        order = sorted(
            range(len(analyzer_results)),
            key=lambda index: (
                analyzer_results[index].start,
                -analyzer_results[index].end,
            ),
        )
        dropped: Set[int] = set()
        largest_end_seen: Optional[int] = None
        group_start = 0
        while group_start < len(order):
            first = analyzer_results[order[group_start]]
            group_end = group_start
            while group_end < len(order) and analyzer_results[
                order[group_end]
            ].equal_indices(first):
                group_end += 1
            group = order[group_start:group_end]
            if largest_end_seen is not None and largest_end_seen >= first.end:
                dropped.update(group)
            else:
                survivor = max(
                    group, key=lambda index: (analyzer_results[index].score, index)
                )
                dropped.update(index for index in group if index != survivor)
            if largest_end_seen is None or first.end > largest_end_seen:
                largest_end_seen = first.end
            group_start = group_end

        for index in sorted(dropped):
            self.logger.debug(
                f"removing element {analyzer_results[index]} "
                f"from results list due to conflict"
            )
        return [
            result
            for index, result in enumerate(analyzer_results)
            if index not in dropped
        ]


# O Presidio chama EntityRecognizer.remove_duplicates direto pela classe: só dá para trocar assim.
EntityRecognizer.remove_duplicates = staticmethod(remove_duplicates)
