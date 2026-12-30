"""Guard the public instrument mapping against silent classifier drift."""
import json
from pathlib import Path
import unittest

from process import PROMPTS


class VocabularyTest(unittest.TestCase):
    def test_classifier_contract(self):
        path = Path(__file__).resolve().parents[2] / 'apps/web/src/instruments.json'
        taxonomy = json.loads(path.read_text(encoding='utf8'))
        self.assertEqual(taxonomy['version'], '1.2')
        self.assertEqual(taxonomy['dimensions'], PROMPTS)
        ids = [f"{key}.{label}".upper().replace(' ', '_')
               for key, labels in PROMPTS.items() for label in labels]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(len(ids), 19)
        from scanner import EXTRA, CLASSES, MULTI
        self.assertEqual(taxonomy['scannerOnly'], dict(category=list(CLASSES.values()), **EXTRA, **MULTI))
